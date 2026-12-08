// Cloudflare Pages Function: /yuinet/api/event
// Records which manual sections people open and what they search for without AI (D1 binding "DB").
// Does nothing when the binding is missing.

const DDL = [
  "CREATE TABLE IF NOT EXISTS elog (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, type TEXT NOT NULL, sec TEXT, q TEXT, via TEXT, device TEXT, visitor TEXT)",
  "CREATE INDEX IF NOT EXISTS elog_ts ON elog(ts)",
];
let ready = false;
const hits = new Map();
const D = "[0-9０-９]";
const mask = (s) => String(s || "")
  .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "＊＊＊")
  .replace(/(パスワード|暗証番号|password|pw)(\s*[はがを:：=]?\s*)([!-~]{4,})/gi, "$1$2＊＊＊")
  .replace(new RegExp(`${D}[0-9０-９\\-‐－ー\\s]{6,}${D}`, "g"), "＊＊＊")
  .replace(new RegExp(`${D}{5,}`, "g"), "＊＊＊");
const deviceOf = (ua) => /iPhone|iPad|iPod/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : /Windows|Macintosh|CrOS|Linux/.test(ua) ? "PC" : "その他";

async function visitorOf(env, ip) {
  try {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey("raw", enc.encode(env.LOG_SALT || env.ANTHROPIC_API_KEY || "yuinet"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const sig = await crypto.subtle.sign("HMAC", key, enc.encode(ip + "|" + day));
    return [...new Uint8Array(sig)].slice(0, 6).map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return "";
  }
}

function allow(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  if (list.length >= 60) return false;
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return true;
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const none = new Response(null, { status: 204 });
  if (!env.DB) return none;
  const origin = request.headers.get("Origin");
  if (origin) {
    try { if (new URL(origin).host !== new URL(request.url).host) return new Response(null, { status: 403 }); } catch { return new Response(null, { status: 403 }); }
  }
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (!allow(ip)) return none;
  let b;
  try { b = await request.json(); } catch { return none; }
  const type = ["view", "search"].includes(b && b.type) ? b.type : null;
  if (!type) return none;
  const sec = typeof b.sec === "string" && /^[a-z][a-z0-9]{2,9}$/.test(b.sec) ? b.sec : null;
  const q = type === "search" ? mask(String(b.q || "").slice(0, 200)) : null;
  const via = typeof b.via === "string" && /^[a-z]{2,12}$/.test(b.via) ? b.via : null;
  if (type === "view" && !sec) return none;
  if (type === "search" && !q) return none;
  const work = (async () => {
    try {
      if (!ready) { await env.DB.batch(DDL.map((s) => env.DB.prepare(s))); ready = true; }
      await env.DB.prepare("INSERT INTO elog (ts,type,sec,q,via,device,visitor) VALUES (?,?,?,?,?,?,?)")
        .bind(new Date().toISOString(), type, sec, q, via, deviceOf(request.headers.get("User-Agent") || ""), await visitorOf(env, ip))
        .run();
    } catch (e) {
      console.log("elog failed", String(e).slice(0, 200));
    }
  })();
  try { context.waitUntil(work); } catch { await work; }
  return none;
}
