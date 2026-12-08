"""Local stand-in for the Anthropic Messages API (for testing the chat without a key).
Supports plain JSON answers and streamed (SSE) answers. Usage: python3 stub_stream.py 8799"""
import json, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LOG = "/tmp/stub_requests.jsonl"

def answer_for(q):
    if "引っ越" in q:
        return ("<answer>ご家族のことで、どうしたいですか？</answer>\n<refs></refs>\n<ask>yes</ask>\n<general>no</general>\n"
                "<next>家族を世帯から外したい｜世帯ごと引っ越す｜自分が引っ越す</next>")
    if "途中" in q:
        return "<answer>① 「設定」を押す\n② 「パスワード変更」を押す\n③ 新しいパスワードを入力"
    return ("<answer>ログインは次の手順です。\n① 「組織体番号」を入力\n② 「利用者番号」を入力\n③ 「パスワード」に「利用者番号」を入力\n④ 「ログイン」を押す\n"
            "・番号は世帯代表から聞いてください\n＊ 画面が出ないときは［結ネットのアイコン］を押します。</answer>\n<refs>g04b k00a zz99</refs>\n<ask>no</ask>\n<general>no</general>\n"
            "<next>パスワードを忘れた｜番号がわからない｜機種変更したい</next>")

class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def do_POST(self):
        n = int(self.headers.get("content-length", 0))
        body = json.loads(self.rfile.read(n) or b"{}")
        open(LOG, "a").write(json.dumps({"stream": body.get("stream"), "max_tokens": body.get("max_tokens"),
            "version": self.headers.get("anthropic-version"), "n_system": len(body.get("system", [])) if isinstance(body.get("system"), list) else 1,
            "q": body["messages"][-1]["content"]}, ensure_ascii=False) + "\n")
        q = body["messages"][-1]["content"]
        if body.get("max_tokens") == 20:  # topic check
            text = "NG" if ("天気" in q or "献立" in q) else "OK"
            return self.json({"type": "message", "content": [{"type": "text", "text": text}], "stop_reason": "end_turn", "usage": {}})
        text = answer_for(q)
        if not body.get("stream"):
            return self.json({"type": "message", "content": [{"type": "thinking", "thinking": "..."}, {"type": "text", "text": text}],
                              "stop_reason": "end_turn", "usage": {"input_tokens": 100, "output_tokens": 50}})
        self.send_response(200)
        self.send_header("content-type", "text/event-stream")
        self.send_header("transfer-encoding", "chunked")
        self.end_headers()
        def ev(obj):
            data = f"event: {obj['type']}\ndata: {json.dumps(obj, ensure_ascii=False)}\n\n".encode()
            self.wfile.write(f"{len(data):x}\r\n".encode() + data + b"\r\n")
            self.wfile.flush()
        ev({"type": "message_start", "message": {"usage": {"input_tokens": 12, "cache_read_input_tokens": 30000, "output_tokens": 1}}})
        ev({"type": "content_block_start", "index": 0, "content_block": {"type": "thinking", "thinking": ""}})
        ev({"type": "content_block_delta", "index": 0, "delta": {"type": "thinking_delta", "thinking": "考え中"}})
        ev({"type": "content_block_stop", "index": 0})
        ev({"type": "content_block_start", "index": 1, "content_block": {"type": "text", "text": ""}})
        for i in range(0, len(text), 7):
            ev({"type": "content_block_delta", "index": 1, "delta": {"type": "text_delta", "text": text[i:i + 7]}})
            time.sleep(0.03)
        ev({"type": "content_block_stop", "index": 1})
        ev({"type": "message_delta", "delta": {"stop_reason": "end_turn"}, "usage": {"output_tokens": 321}})
        ev({"type": "message_stop"})
        self.wfile.write(b"0\r\n\r\n")
        self.wfile.flush()
    def json(self, obj):
        b = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(200); self.send_header("content-type", "application/json"); self.send_header("content-length", str(len(b))); self.end_headers()
        self.wfile.write(b)
    def log_message(self, *a): pass

ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
