import json, os, sys
from http.server import BaseHTTPRequestHandler, HTTPServer
LOG = "/tmp/stub_requests.jsonl"
FAIL_FIRST = os.environ.get("STUB_FAIL_FIRST") == "1"
class H(BaseHTTPRequestHandler):
    def do_POST(self):
        n = int(self.headers.get("content-length", 0))
        body = json.loads(self.rfile.read(n) or b"{}")
        rec = {"path": self.path, "version": self.headers.get("anthropic-version"), "key": self.headers.get("x-api-key"),
               "model": body.get("model"), "max_tokens": body.get("max_tokens"), "output_config": body.get("output_config"),
               "thinking": body.get("thinking"), "n_system": len(body.get("system", [])),
               "cache": [b.get("cache_control") for b in body.get("system", [])],
               "sys_chars": sum(len(b.get("text", "")) for b in body.get("system", [])),
               "messages": body.get("messages")}
        open(LOG, "a").write(json.dumps(rec, ensure_ascii=False) + "\n")
        if FAIL_FIRST and body.get("thinking"):
            self.send_response(400); self.send_header("content-type", "application/json"); self.end_headers()
            self.wfile.write(json.dumps({"type": "error", "error": {"type": "invalid_request_error", "message": "test 400"}}).encode()); return
        q = body["messages"][-1]["content"]
        text = ("<answer>家族を結ネットの世帯から外したいですか？</answer>\n<refs></refs>\n<ask>yes</ask>\n<general>no</general>\n<next>家族を世帯から外したい｜世帯ごと引っ越す｜自分が引っ越す</next>") if "引っ越" in str(q) else ("<answer>ログインは次の手順です。\n① 「組織体番号」を入力\n② 「利用者番号」を入力\n③ 「パスワード」に「利用者番号」を入力\n④ 「ログイン」を押す\n"
                "＊ 画面が出ないときは［結ネットのアイコン］を押します。</answer>\n<refs>g04b g07a zz99</refs>\n<next>パスワードを忘れた｜番号がわからない｜機種変更したい</next>")
        resp = {"id": "msg_test", "type": "message", "role": "assistant", "model": body.get("model"),
                "content": [{"type": "thinking", "thinking": "..."}, {"type": "text", "text": text}],
                "stop_reason": "end_turn", "usage": {"input_tokens": 100, "output_tokens": 50}}
        self.send_response(200); self.send_header("content-type", "application/json"); self.end_headers()
        self.wfile.write(json.dumps(resp, ensure_ascii=False).encode())
    def log_message(self, *a): pass
HTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
