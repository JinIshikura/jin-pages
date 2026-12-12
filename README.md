# jin-pages

小さな作成物をまとめて置く場所です。Cloudflare Pages で `public/` を公開します。

- `public/outing/` … おでかけのタイムラインページ（日付ごとのフォルダ）
- `public/yuinet/` … 結ネット 使い方サポート（健康村自治会向けのチャット）
- `functions/yuinet/api/ask.js` … チャットのAI回答（Cloudflare Pages Functions。シークレット `ANTHROPIC_API_KEY` を使用）
- `public/naiken/` … 内見チェックリスト（物件ごとのチェック・地図で比べる・写真。誰でも見て編集できる共有ページ。地図は国土地理院、Leaflet は `vendor/` に同梱）
- `functions/naiken/api/board.js` … 内見チェックリストの保存先（D1 の `DB` に `naiken_board` と変更履歴 `naiken_hist` を作成）
- `functions/naiken/api/photo.js` … 物件の写真の保存先（D1 の `DB` に `naiken_photo` を作成）
- `tools/yuinet/` … マニュアルPDFからチャットのデータと画像を作るスクリプト
