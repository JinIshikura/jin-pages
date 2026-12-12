// Cloudflare Pages Function: /naiken/api/board
// The shared board behind /naiken/ (内見チェックリスト). Anyone who opens the page can read and edit it.
// Needs the D1 binding "DB" (the same database the yuinet log uses; this file adds its own tables).
//
// GET  /naiken/api/board?id=ID[&ver=N]      -> { ok, ver, data } / { ok, same: true } / 404
// GET  /naiken/api/board?id=ID&hist=list    -> { ok, items: [{ ver, saved }] }  (newest first)
// GET  /naiken/api/board?id=ID&hist=VER     -> { ok, ver, data }  (the board as it was in that version)
// POST /naiken/api/board  { id, ver, data } -> { ok, ver } / 409 { ok:false, reason:"conflict", ver, data }
//   ver 0 creates the board. Any other ver must match the stored one, so two people saving at once never
//   overwrite each other silently: the second gets 409 with the latest board and re-applies its change.
//   Every update keeps the previous version in naiken_hist (the last KEEP versions), so anything an
//   editor removes by mistake can be brought back from the page.

const DDL = [
  "CREATE TABLE IF NOT EXISTS naiken_board (id TEXT PRIMARY KEY, data TEXT NOT NULL, ver INTEGER NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS naiken_hist (id TEXT NOT NULL, ver INTEGER NOT NULL, data TEXT NOT NULL, saved TEXT NOT NULL, PRIMARY KEY (id, ver))",
];
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const MAX_BYTES = 400000;
const KEEP = 300;
let ready = false;

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow",
    },
  });

async function init(db) {
  if (!ready) {
    await db.batch(DDL.map((s) => db.prepare(s)));
    ready = true;
  }
}

function parse(text) {
  try { return JSON.parse(text); } catch { return null; }
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ ok: false, reason: "not_configured" }, 503);
  const url = new URL(request.url);
  const id = url.searchParams.get("id") || "";
  if (!ID_RE.test(id)) return json({ ok: false, reason: "bad_id" }, 400);
  const db = env.DB;
  await init(db);

  const hist = url.searchParams.get("hist");
  if (hist === "list") {
    const { results } = await db
      .prepare("SELECT ver, saved FROM naiken_hist WHERE id = ? ORDER BY ver DESC LIMIT 100")
      .bind(id)
      .all();
    return json({ ok: true, items: results });
  }
  if (hist) {
    const v = parseInt(hist, 10);
    const row = await db.prepare("SELECT ver, data FROM naiken_hist WHERE id = ? AND ver = ?").bind(id, v).first();
    if (!row) return json({ ok: false, reason: "not_found" }, 404);
    return json({ ok: true, ver: row.ver, data: parse(row.data) });
  }

  const row = await db.prepare("SELECT data, ver FROM naiken_board WHERE id = ?").bind(id).first();
  if (!row) return json({ ok: false, reason: "not_found" }, 404);
  const have = parseInt(url.searchParams.get("ver") || "", 10);
  if (have === row.ver) return json({ ok: true, same: true, ver: row.ver });
  const data = parse(row.data);
  if (!data) return json({ ok: false, reason: "broken" }, 500);
  return json({ ok: true, ver: row.ver, data });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ ok: false, reason: "not_configured" }, 503);
  const origin = request.headers.get("Origin");
  if (origin) {
    try {
      if (new URL(origin).host !== new URL(request.url).host) return json({ ok: false, reason: "origin" }, 403);
    } catch {
      return json({ ok: false, reason: "origin" }, 403);
    }
  }
  const raw = await request.text();
  if (raw.length > MAX_BYTES + 2000) return json({ ok: false, reason: "too_large" }, 413);
  const b = parse(raw);
  if (!b) return json({ ok: false, reason: "bad_request" }, 400);
  const id = String(b.id || "");
  const ver = Number.isInteger(b.ver) ? b.ver : -1;
  if (!ID_RE.test(id) || ver < 0 || !b.data || typeof b.data !== "object" || Array.isArray(b.data)) {
    return json({ ok: false, reason: "bad_request" }, 400);
  }
  const text = JSON.stringify(b.data);
  if (text.length > MAX_BYTES) return json({ ok: false, reason: "too_large" }, 413);
  const db = env.DB;
  await init(db);
  const now = new Date().toISOString();

  if (ver === 0) {
    const r = await db
      .prepare("INSERT INTO naiken_board (id, data, ver, created, updated) VALUES (?, ?, 1, ?, ?) ON CONFLICT(id) DO NOTHING")
      .bind(id, text, now, now)
      .run();
    if (r.meta && r.meta.changes === 1) return json({ ok: true, ver: 1 });
  } else {
    const [, upd] = await db.batch([
      db
        .prepare("INSERT OR IGNORE INTO naiken_hist (id, ver, data, saved) SELECT id, ver, data, updated FROM naiken_board WHERE id = ? AND ver = ?")
        .bind(id, ver),
      db
        .prepare("UPDATE naiken_board SET data = ?, ver = ver + 1, updated = ? WHERE id = ? AND ver = ?")
        .bind(text, now, id, ver),
      db.prepare("DELETE FROM naiken_hist WHERE id = ? AND ver <= ?").bind(id, ver - KEEP),
    ]);
    if (upd.meta && upd.meta.changes === 1) return json({ ok: true, ver: ver + 1 });
  }
  const row = await db.prepare("SELECT data, ver FROM naiken_board WHERE id = ?").bind(id).first();
  if (!row) return json({ ok: false, reason: "not_found" }, 404);
  return json({ ok: false, reason: "conflict", ver: row.ver, data: parse(row.data) }, 409);
}
