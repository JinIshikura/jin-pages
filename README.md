# jin-pages

小さな作成物をまとめて置く場所です。Cloudflare Pages で `public/` を公開します。

- `public/outing/` … おでかけのタイムラインページ（日付ごとのフォルダ）
- `public/naiken/` … 内見チェックリスト（物件ごとの確認項目・地図・写真。合言葉で開く）
- `functions/naiken/api/` … 内見チェックリストの保存先（D1 `DB` の `naiken_*` テーブル。シークレット `NAIKEN_PASS` が合言葉）
- `public/yuinet/` … 結ネット 使い方サポート（健康村自治会向けのチャット）
- `functions/yuinet/api/ask.js` … チャットのAI回答（Cloudflare Pages Functions。シークレット `ANTHROPIC_API_KEY` を使用）
- `tools/yuinet/` … マニュアルPDFからチャットのデータと画像を作るスクリプト
