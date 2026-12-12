// Cloudflare Pages Function: /naiken/api/*
// Storage for the 内見チェックリスト page (public/naiken/). Uses the D1 binding "DB" and the secret "NAIKEN_PASS".
// Sign in with the passphrase once (POST login); the browser then keeps an HttpOnly cookie for 180 days.
//
//   POST   login            {pass}      -> sets the cookie
//   POST   logout                       -> clears the cookie
//   GET    state                        -> {props:[{id,...}], template}
//   PUT    prop/:id         {...}       -> saves one property (whole document)
//   DELETE prop/:id                     -> deletes a property and its photos
//   PUT    template         {secs}      -> saves the shared checklist template
//   POST   photo?prop=:id   image bytes -> {id, url}
//   GET    photo/:id                    -> the image

const DDL = [
  "CREATE TABLE IF NOT EXISTS naiken_prop (id TEXT PRIMARY KEY, data TEXT NOT NULL, ts TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS naiken_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL, ts TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS naiken_photo (id TEXT PRIMARY KEY, prop TEXT NOT NULL, type TEXT NOT NULL, data BLOB NOT NULL, ts TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS naiken_photo_prop ON naiken_photo(prop)",
];
const COOKIE = "naiken";
const MAX_DOC = 400000;
const MAX_PHOTO = 1900000;
const ID = /^[a-z0-9]{4,24}$/;
let ready = false;
const fails = new Map();

const json = (obj, status = 200, headers = {}) => new Response(JSON.stringify(obj), { status, headers: Object.assign({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }, headers) });
const now = () => new Date().toISOString();

async function token(pass) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(pass), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode("naiken-session-v1"));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function same(a, b) {
  a = String(a || ""); b = String(b || "");
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
function cookieOf(request) {
  const m = (request.headers.get("Cookie") || "").match(new RegExp("(?:^|;\\s*)" + COOKIE + "=([^;]+)"));
  return m ? m[1] : "";
}
function tooMany(ip) {
  const t = Date.now();
  const list = (fails.get(ip) || []).filter((x) => t - x < 600000);
  fails.set(ip, list);
  if (fails.size > 5000) fails.clear();
  return list.length >= 8;
}

export async function onRequest({ request, env, params }) {
  if (!env.DB || !env.NAIKEN_PASS) return json({ ok: false, reason: "not_configured", db: Boolean(env.DB), pass: Boolean(env.NAIKEN_PASS) }, 503);
  const method = request.method;
  const path = [].concat(params.path || []);
  const [what, id] = path;

  if (method !== "GET" && method !== "HEAD") {
    const origin = request.headers.get("Origin");
    if (origin) {
      try { if (new URL(origin).host !== new URL(request.url).host) return json({ ok: false, reason: "origin" }, 403); } catch { return json({ ok: false, reason: "origin" }, 403); }
    }
  }

  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  if (what === "login" && method === "POST") {
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    if (tooMany(ip)) return json({ ok: false, reason: "locked" }, 429);
    let b;
    try { b = await request.json(); } catch { return json({ ok: false, reason: "bad_request" }, 400); }
    if (!same(b && b.pass, env.NAIKEN_PASS)) { fails.get(ip).push(Date.now()); return json({ ok: false, reason: "wrong_pass" }, 401); }
    return json({ ok: true }, 200, { "set-cookie": `${COOKIE}=${await token(env.NAIKEN_PASS)}; Path=/naiken; Max-Age=15552000; HttpOnly; SameSite=Strict${secure}` });
  }
  if (what === "logout" && method === "POST") {
    return json({ ok: true }, 200, { "set-cookie": `${COOKIE}=; Path=/naiken; Max-Age=0; HttpOnly; SameSite=Strict${secure}` });
  }

  if (!same(cookieOf(request), await token(env.NAIKEN_PASS))) return json({ ok: false, reason: "login" }, 401);

  const db = env.DB;
  if (!ready) { await db.batch(DDL.map((s) => db.prepare(s))); ready = true; }

  if (what === "state" && method === "GET") {
    const [props, meta] = await db.batch([
      db.prepare("SELECT id, data FROM naiken_prop"),
      db.prepare("SELECT v FROM naiken_meta WHERE k = 'template'"),
    ]);
    const list = [];
    for (const r of props.results) { try { list.push(Object.assign(JSON.parse(r.data), { id: r.id })); } catch {} }
    let template = null;
    if (meta.results[0]) { try { template = JSON.parse(meta.results[0].v); } catch {} }
    return json({ ok: true, props: list, template });
  }

  if (what === "prop" && id && ID.test(id)) {
    if (method === "PUT") {
      const text = await request.text();
      if (text.length > MAX_DOC) return json({ ok: false, reason: "too_large" }, 413);
      let data;
      try { data = JSON.parse(text); } catch { return json({ ok: false, reason: "bad_request" }, 400); }
      if (!data || typeof data !== "object" || Array.isArray(data)) return json({ ok: false, reason: "bad_request" }, 400);
      delete data.id;
      const keep = (Array.isArray(data.photos) ? data.photos : []).map((p) => p && p.id).filter((x) => typeof x === "string" && ID.test(x));
      const hourAgo = new Date(Date.now() - 3600e3).toISOString();
      const stmts = [db.prepare("INSERT INTO naiken_prop (id, data, ts) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, ts = excluded.ts").bind(id, JSON.stringify(data), now())];
      // photos taken off this property more than an hour ago are removed (newer ones may still be on their way in)
      stmts.push(db.prepare(`DELETE FROM naiken_photo WHERE prop = ? AND ts < ?${keep.length ? ` AND id NOT IN (${keep.map(() => "?").join(",")})` : ""}`).bind(id, hourAgo, ...keep));
      await db.batch(stmts);
      return json({ ok: true });
    }
    if (method === "DELETE") {
      await db.batch([db.prepare("DELETE FROM naiken_prop WHERE id = ?").bind(id), db.prepare("DELETE FROM naiken_photo WHERE prop = ?").bind(id)]);
      return json({ ok: true });
    }
  }

  if (what === "template" && method === "PUT") {
    const text = await request.text();
    if (text.length > MAX_DOC) return json({ ok: false, reason: "too_large" }, 413);
    let b;
    try { b = JSON.parse(text); } catch { return json({ ok: false, reason: "bad_request" }, 400); }
    if (!b || !Array.isArray(b.secs)) return json({ ok: false, reason: "bad_request" }, 400);
    await db.prepare("INSERT INTO naiken_meta (k, v, ts) VALUES ('template', ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, ts = excluded.ts").bind(JSON.stringify(b.secs), now()).run();
    return json({ ok: true });
  }

  if (what === "photo") {
    if (method === "POST" && !id) {
      const prop = new URL(request.url).searchParams.get("prop") || "";
      if (!ID.test(prop)) return json({ ok: false, reason: "bad_request" }, 400);
      const type = (request.headers.get("content-type") || "").split(";")[0].trim();
      if (!/^image\/(jpeg|png|webp)$/.test(type)) return json({ ok: false, reason: "type" }, 415);
      const buf = await request.arrayBuffer();
      if (!buf.byteLength || buf.byteLength > MAX_PHOTO) return json({ ok: false, reason: "too_large" }, 413);
      const a = new Uint8Array(12);
      crypto.getRandomValues(a);
      const pid = Array.from(a, (x) => (x % 36).toString(36)).join("");
      await db.prepare("INSERT INTO naiken_photo (id, prop, type, data, ts) VALUES (?, ?, ?, ?, ?)").bind(pid, prop, type, buf, now()).run();
      return json({ ok: true, id: pid, url: "/naiken/api/photo/" + pid });
    }
    if ((method === "GET" || method === "HEAD") && id && ID.test(id)) {
      const r = await db.prepare("SELECT type, data FROM naiken_photo WHERE id = ?").bind(id).first();
      if (!r) return new Response("not found", { status: 404 });
      return new Response(method === "HEAD" ? null : new Uint8Array(r.data), { headers: { "content-type": r.type, "cache-control": "private, max-age=31536000, immutable" } });
    }
  }

  return json({ ok: false, reason: "not_found" }, 404);
}
