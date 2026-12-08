// Cloudflare Pages Function: /yuinet/api/log
// Returns the question log for the admin page (summary as JSON, or all rows as CSV).
// Needs the D1 binding "DB" and the secret "ADMIN_PASS". The password is sent in the POST body.

const DDL = [
  "CREATE TABLE IF NOT EXISTS qlog (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, q TEXT NOT NULL, prev_q TEXT, via TEXT, outcome TEXT NOT NULL, refs TEXT, general INTEGER, partial INTEGER, answer TEXT, ms INTEGER, tok_in INTEGER, tok_cache INTEGER, tok_out INTEGER, device TEXT, visitor TEXT)",
  "CREATE INDEX IF NOT EXISTS qlog_ts ON qlog(ts)",
  "CREATE TABLE IF NOT EXISTS elog (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, type TEXT NOT NULL, sec TEXT, q TEXT, via TEXT, device TEXT, visitor TEXT)",
  "CREATE INDEX IF NOT EXISTS elog_ts ON elog(ts)",
];
let ready = false;
const fails = new Map();
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const JST = "datetime(ts,'+9 hours')";

function samePass(a, b) {
  a = String(a || ""); b = String(b || "");
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
function tooMany(ip) {
  const now = Date.now();
  const list = (fails.get(ip) || []).filter((t) => now - t < 600000);
  fails.set(ip, list);
  return list.length >= 8;
}

export async function onRequestPost({ request, env }) {
  if (!env.DB || !env.ADMIN_PASS) return json({ ok: false, reason: "not_configured", db: Boolean(env.DB), pass: Boolean(env.ADMIN_PASS) }, 503);
  const origin = request.headers.get("Origin");
  if (origin) {
    try { if (new URL(origin).host !== new URL(request.url).host) return json({ ok: false, reason: "origin" }, 403); } catch { return json({ ok: false, reason: "origin" }, 403); }
  }
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (tooMany(ip)) return json({ ok: false, reason: "locked" }, 429);
  let b;
  try { b = await request.json(); } catch { return json({ ok: false, reason: "bad_request" }, 400); }
  if (!samePass(b.pass, env.ADMIN_PASS)) {
    fails.get(ip).push(Date.now());
    return json({ ok: false, reason: "wrong_pass" }, 401);
  }
  const db = env.DB;
  if (!ready) { await db.batch(DDL.map((s) => db.prepare(s))); ready = true; }
  const days = Math.min(400, Math.max(1, parseInt(b.days, 10) || 30));
  const since = new Date(Date.now() - days * 86400e3).toISOString();

  if (b.format === "csv") {
    const { results } = await db.prepare(`SELECT id, ${JST} AS jst, q, prev_q, via, outcome, refs, general, partial, answer, ms, tok_in, tok_cache, tok_out, device, visitor FROM qlog WHERE ts >= ? ORDER BY id`).bind(since).all();
    const head = ["番号", "日時", "質問", "直前の質問", "入力方法", "結果", "参照した項目", "マニュアル外の手順", "途中で切れた", "回答", "かかった時間(ms)", "入力トークン", "キャッシュ", "出力トークン", "端末", "利用者(日ごと匿名)"];
    const cell = (v) => {
      const s = v == null ? "" : String(v);
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const lines = [head.join(",")].concat(results.map((r) => [r.id, r.jst, r.q, r.prev_q, r.via, r.outcome, r.refs, r.general, r.partial, r.answer, r.ms, r.tok_in, r.tok_cache, r.tok_out, r.device, r.visitor].map(cell).join(",")));
    return new Response("﻿" + lines.join("\r\n"), {
      headers: { "content-type": "text/csv; charset=utf-8", "cache-control": "no-store", "content-disposition": `attachment; filename="yuinet-questions-${days}days.csv"` },
    });
  }

  const one = (sql, ...args) => db.prepare(sql).bind(...args);
  const [tot, byDay, byOutcome, refRows, recent, tokens, devices, views, searches, viaRows] = await db.batch([
    one("SELECT COUNT(*) AS n, COUNT(DISTINCT visitor || substr(" + JST + ",1,10)) AS people FROM qlog WHERE ts >= ?", since),
    one(`SELECT substr(${JST},1,10) AS d, COUNT(*) AS n, COUNT(DISTINCT visitor) AS people FROM qlog WHERE ts >= ? GROUP BY d ORDER BY d`, since),
    one("SELECT outcome, COUNT(*) AS n FROM qlog WHERE ts >= ? GROUP BY outcome ORDER BY n DESC", since),
    one("SELECT refs FROM qlog WHERE ts >= ? AND refs IS NOT NULL AND refs != ''", since),
    one(`SELECT id, ${JST} AS jst, q, prev_q, via, outcome, refs, general, partial, substr(answer,1,400) AS answer, ms, device FROM qlog WHERE ts >= ? ORDER BY id DESC LIMIT 300`, since),
    one("SELECT SUM(tok_in) AS tin, SUM(tok_cache) AS tcache, SUM(tok_out) AS tout, AVG(ms) AS ms FROM qlog WHERE ts >= ? AND outcome IN ('answer','ask')", since),
    one("SELECT device, COUNT(*) AS n FROM qlog WHERE ts >= ? GROUP BY device ORDER BY n DESC", since),
    one("SELECT sec, COUNT(*) AS n FROM elog WHERE ts >= ? AND type = 'view' GROUP BY sec ORDER BY n DESC LIMIT 20", since),
    one(`SELECT ${JST} AS jst, q FROM elog WHERE ts >= ? AND type = 'search' ORDER BY id DESC LIMIT 100`, since),
    one("SELECT via, COUNT(*) AS n FROM qlog WHERE ts >= ? GROUP BY via", since),
  ]);
  const refCount = {};
  for (const r of refRows.results) for (const id of String(r.refs).split(/\s+/)) if (id) refCount[id] = (refCount[id] || 0) + 1;
  const topRefs = Object.entries(refCount).sort((a, b) => b[1] - a[1]).slice(0, 20);
  return json({
    ok: true, days,
    total: tot.results[0].n, people: tot.results[0].people,
    byDay: byDay.results, byOutcome: byOutcome.results, topRefs, recent: recent.results,
    tokens: tokens.results[0], devices: devices.results, views: views.results, searches: searches.results, via: viaRows.results,
  });
}
