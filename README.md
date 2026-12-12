# jin-pages

小さな作成物をまとめて置く場所です。Cloudflare Pages で `public/` を公開します。

- `public/outing/` … おでかけのタイムラインページ（日付ごとのフォルダ）
- `public/zatsubako/` … 雑箱。こまごました物の置き場（`日付-名前/` のフォルダごとに1ページ、`index.html` が一覧）
- `public/yuinet/` … 結ネット 使い方サポート（健康村自治会向けのチャット）
- `functions/yuinet/api/ask.js` … チャットのAI回答（Cloudflare Pages Functions。シークレット `ANTHROPIC_API_KEY` を使用）
- `tools/yuinet/` … マニュアルPDFからチャットのデータと画像を作るスクリプト
