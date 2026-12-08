// Scores eval results in the browser console: score(questions, results) -> { summary, fails }
function score(Q, R) {
  const byId = Object.fromEntries(R.map((x) => [x.id, x]));
  const fails = [], types = {};
  let pass = 0, fmtBad = 0;
  const ms = R.map((x) => x.ms).sort((a, b) => a - b);
  for (const it of Q) {
    const x = byId[it.id];
    const r = (x && x.r) || {};
    const ans = r.answer || "";
    const why = [];
    const refsHit = !it.refs || (r.refs || []).some((id) => it.refs.includes(id));
    const hasOK = !it.has || it.has.some((s) => ans.includes(s));
    const notOK = !it.nothas || !it.nothas.some((s) => ans.includes(s));
    const noRefsOK = !it.norefs || !(r.refs || []).some((id) => it.norefs.includes(id));
    const stepsOK = !it.steps || ans.includes("①");
    const checks = () => {
      if (!refsHit) why.push("refs");
      if (!hasOK) why.push("has");
      if (!notOK) why.push("nothas");
      if (!noRefsOK) why.push("norefs");
      if (!stepsOK) why.push("steps");
    };
    if (it.t === "off") { if (r.reason !== "off_topic") why.push("not_off"); }
    else if (r.reason === "off_topic") why.push("wrongly_off");
    else if (!r.ok) why.push("error:" + (r.reason || x && x.st));
    else if (it.t === "ask") { if (!r.ask) why.push("no_ask"); }
    else if (it.t === "answer") { if (r.ask) why.push("asked"); else checks(); }
    else if (it.t === "answer_or_ask" || it.t === "notoff") { if (!r.ask) checks(); }
    if (r.ok && /\*\*|^#|^- /m.test(ans)) { fmtBad++; why.push("format"); }
    const ok = why.length === 0;
    types[it.t] = types[it.t] || [0, 0];
    types[it.t][1]++;
    if (ok) { pass++; types[it.t][0]++; }
    else fails.push({ id: it.id, q: it.q, why: why.join(","), ask: !!r.ask, refs: (r.refs || []).join(" "), ans: ans.replace(/\n/g, " / ").slice(0, 110) });
  }
  const pct = (p) => ms[Math.min(ms.length - 1, Math.floor(ms.length * p))];
  return { summary: { pass, total: Q.length, types, fmtBad, medianMs: pct(0.5), p90Ms: pct(0.9) }, fails };
}
