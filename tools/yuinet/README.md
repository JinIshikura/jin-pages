# 結ネット 使い方サポート（/yuinet/）の作り直し方

マニュアルPDFから、回答データ（`public/yuinet/kb.json`）と画像を作るスクリプトです。

1. 作業用フォルダに `src/guide.pdf`（利用者ガイド）と `src/disaster.pdf`（災害モードマニュアル）を置く
2. 次を順に実行する（Python 3、`pip install pymupdf pillow`）
   - `python3 extract.py` … 見出し・本文・画面図を取り出す（`build/` に出力）
   - `python3 sections.py` … 項目に分けてIDをつける
   - `python3 build_kb.py ../../public/yuinet` … `kb.json` と画像を出力
3. 見出しの言いかえ、検索キーワード、分野、アイコン名は `curate.py` で直す

AIの回答は `functions/yuinet/api/ask.js` が行います。Cloudflare Pages のシークレット `ANTHROPIC_API_KEY` が無いときは、画面はキーワード検索で答えます。

## しくみ（2026年12月の改善後）

- **回答を少しずつ表示**：画面は `stream: true` で質問を送り、`ask.js` が Claude の回答を server-sent events（`delta` → `done`）で中継します。古い画面からの質問には、これまでどおり JSON で答えます。
- **言い換え辞書**：`curate.py` の `SYNONYMS`（例：「字が小さい」→「文字サイズを変える」）を `kb.json` の `syn` に入れ、画面のキーワード検索と、AIに渡す追加資料の選び方の両方で使います。
- **関係ない質問のチェック**：結ネットに関係する言葉が入った質問は、チェック用の呼び出しを省いて速く答えます。
- **回答の見本**：`ask.js` のルールに、手順・使っていない機能・確認の質問・マニュアル外の4つの回答例を入れています。
- **使いやすさ**：文字の大きさ（標準／大きく）、声での入力（対応ブラウザのみ）、回答の読み上げ、班長などに送る相談文の作成。

## 回答の品質チェック

`eval/questions.json` の質問を公開中のチャットに順番に送り、`eval/score.js` の `score()` で採点します（ブラウザの開発者ツールなどで実行。1分8回の上限があるので、8秒おきに送ります）。手元で試すときは `stub_stream.py`（APIの代わり）と `wrangler pages dev` を使います。
