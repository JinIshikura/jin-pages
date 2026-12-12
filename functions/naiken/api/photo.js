// Cloudflare Pages Function: /naiken/api/photo
// Photos for /naiken/ (flyers and viewing photos). The page shrinks each photo to a JPEG under 1.9 MB
// before sending it, and keeps the photo's id in the board. Anyone who opens the page can add photos.
// Needs the D1 binding "DB".
//
// POST /naiken/api/photo?board=ID   body: image/jpeg|png|webp bytes -> { ok, id }
// GET  /naiken/api/photo?id=PHOTO   -> the image

const DDL = [
  "CREATE TABLE IF NOT EXISTS naiken_photo (id TEXT PRIMARY KEY, board TEXT NOT NULL, type TEXT NOT NULL, data BLOB NOT NULL, created TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS naiken_photo_board ON naiken_photo(board)",
];
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 1900000;
const MAX_PER_BOARD = 600;
let ready = false;

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

async function init(db) {
  if (!ready) { await db.batch(DDL.map((s) => db.prepare(s))); ready = true; }
}
function newId() {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => (b % 36).toString(36)).join("");
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ ok: false, reason: "not_configured" }, 503);
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!ID_RE.test(id)) return json({ ok: false, reason: "bad_id" }, 400);
  await init(env.DB);
  const row = await env.DB.prepare("SELECT type, data FROM naiken_photo WHERE id = ?").bind(id).first();
  if (!row) return json({ ok: false, reason: "not_found" }, 404);
  const bytes = row.data instanceof ArrayBuffer ? new Uint8Array(row.data) : new Uint8Array(row.data);
  return new Response(bytes, {
    headers: { "content-type": row.type, "cache-control": "public, max-age=31536000, immutable", "x-robots-tag": "noindex" },
  });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ ok: false, reason: "not_configured" }, 503);
  const origin = request.headers.get("Origin");
  if (origin) {
    try { if (new URL(origin).host !== new URL(request.url).host) return json({ ok: false, reason: "origin" }, 403); } catch { return json({ ok: false, reason: "origin" }, 403); }
  }
  const board = new URL(request.url).searchParams.get("board") || "";
  if (!ID_RE.test(board)) return json({ ok: false, reason: "bad_board" }, 400);
  const type = (request.headers.get("content-type") || "").split(";")[0].trim();
  if (!TYPES.includes(type)) return json({ ok: false, reason: "bad_type" }, 415);
  const buf = await request.arrayBuffer();
  if (!buf.byteLength) return json({ ok: false, reason: "empty" }, 400);
  if (buf.byteLength > MAX_BYTES) return json({ ok: false, reason: "too_large" }, 413);
  const db = env.DB;
  await init(db);
  const n = await db.prepare("SELECT COUNT(*) AS n FROM naiken_photo WHERE board = ?").bind(board).first();
  if (n && n.n >= MAX_PER_BOARD) return json({ ok: false, reason: "too_many" }, 429);
  const id = newId();
  await db.prepare("INSERT INTO naiken_photo (id, board, type, data, created) VALUES (?, ?, ?, ?, ?)").bind(id, board, type, buf, new Date().toISOString()).run();
  return json({ ok: true, id });
}
