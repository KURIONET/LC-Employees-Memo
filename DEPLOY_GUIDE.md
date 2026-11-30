# LC 職員名簿 — Webブラウザ公開・投稿ガイド

本アプリは **サーバー・外部データベースを一切使わない完全静的Webアプリ（PWA対応）** として構成されています。
そのため、**無料＆長期的なサーバー保守不要** で Web ブラウザ向けに公開できます。

---

## 1. Web投稿・公開形式の仕組み

`npm run build` を実行すると、`dist/` フォルダに公開用の静的ファイル一式（HTML / JS / CSS / PWAマニフェスト / Service Worker）が出力されます。

- **相対パスビルド対応（`base: './'`）**: サブディレクトリ URL（例：`https://〇〇.github.io/EmployeesMemo/`）でもルートドメインでもそのまま動作します。
- **HTTPS 環境で全機能がフル稼働**:
  - スマホ・PCへの **PWAインストール**（ホーム画面追加・オフライン起動）
  - **共有URL（`#share=...`）** のワンクリック受け渡し
  - **データ埋め込みPNG名簿カード** の生成・読み込み
  - **Lobotomy Corporation セーブデータ** のブラウザ内直接解析（外部送信一切なし）

---

## 2. おすすめの公開・投稿先比較

| 公開形式 | 費用 | サーバー保守 | Git操作 | `#share=` 共有URL / PWA | 向いている用途 |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **① GitHub Pages（最推奨）** | 無料 | 不要 | 必要（初回のみ） | ◎ 完全対応 | 長期放置・無料運用・URL固定で安定公開したい |
| **② Cloudflare Pages** | 無料 | 不要 | 不要（Direct Upload可） | ◎ 完全対応 | **GitなしでZIP/フォルダをドロップして即公開**したい・高速配信 |
| **③ Netlify Drop** | 無料 | 不要 | 不要 | ◎ 完全対応 | まずは30秒で試用URLを発行してテストしたい |
| **④ itch.io（HTML5投稿）** | 無料 | 不要 | 不要（ZIP投稿） | △ iframe制約あり（※後述） | 創作コミュニティ・紹介ページ＋コメント欄付きで配布したい |

> **結論**:
> - **Git操作なしで今すぐ公開したい場合** → **Cloudflare Pages（Direct Upload）** が最も手軽で高機能です。
> - **更新管理や長期の無料運用を重視する場合** → **GitHub Pages**（自動デプロイ設定ファイル配置済み）が定番です。

---

## 3. 各形式の公開手順

### 方法A：Cloudflare Pages（Direct Upload / Git不要・最短）

1. プロジェクトフォルダで Web 投稿用ファイルを生成します（すでに生成済みの場合はそのまま使えます）:
   ```powershell
   npm run pack:zip
   ```
   - `dist/` フォルダ、および `release/lc-employees-memo-web.zip` が作成されます。
2. [Cloudflare Dashboard](https://dash.cloudflare.com/) にログインし、左メニューから **Workers & Pages → 作成 → Pages → Direct Upload（アセットをアップロード）** を選択します。
3. プロジェクト名（例：`lc-employees-memo`）を入力します。
4. **`dist` フォルダごと**（または `release/lc-employees-memo-web.zip`）をドラッグ＆ドロップし、「デプロイ」をクリックします。
5. 数十秒で `https://lc-employees-memo.pages.dev/` のような HTTPS URL が発行され、すぐ公開完了です。

---

### 方法B：GitHub Pages（自動デプロイ設定済み・長期運用向け）

自動公開用ワークフロー `.github/workflows/deploy-pages.yml` と `public/.nojekyll` を配置済みです。

1. GitHub で新しい公開リポジトリ（例：`lc-employees-memo`）を作成します。
2. このフォルダ（`E:\★MyFiles\創作\Webアプリ\EmployeesMemo`）を Git 初期化して `main` ブランチへ Push します:
   ```powershell
   git init -b main
   git add .
   git commit -m "Initial release: LC 職員名簿 Webアプリ"
   git remote add origin https://github.com/<あなたのID>/lc-employees-memo.git
   git push -u origin main
   ```
3. GitHub リポジトリの **Settings → Pages → Build and deployment → Source** を **「GitHub Actions」** に変更します。
4. Actions タブの `Deploy to GitHub Pages` が完了すると、`https://<あなたのID>.github.io/lc-employees-memo/` で自動公開されます。
5. 以後はコードを修正して `git push` するだけで自動更新されます。

---

### 方法C：Netlify Drop（テスト公開向け）

1. [Netlify Drop](https://app.netlify.com/drop) を開きます。
2. `npm run build` 後の **`dist` フォルダ** をそのままドラッグ＆ドロップするだけで即座に URL が発行されます。

---

### 方法D：itch.io への HTML5 アプリ投稿

1. `npm run pack:zip` を実行して `release/lc-employees-memo-web.zip` を作成します。
2. itch.io の「Upload new project」で **Kind of project: HTML** を選択し、`lc-employees-memo-web.zip` をアップロードして **「This file will be played in the browser」** にチェックを入れます。
3. **itch.io 利用時の注意点**:
   - itch.io はアプリを別ドメインの `<iframe>` 内で実行するため、**共有URL（`#share=...`）を直接踏んだ際の自動読み込み** や **PWA インストール** が制限される場合があります。
   - そのため、itch.io を使う場合でも、共有は **「PNG名簿カード」** またはアプリ内の **「共有URLを貼り付けて取り込む」** 欄を使う運用が確実です（フル機能を使いたい場合は Cloudflare Pages や GitHub Pages での公開を推奨します）。

---

## 4. 公開前の確認チェックリスト

- [x] `vite.config.ts` で相対パス（`base: './'`）と PWA 設定済み
- [x] `index.html` に説明文・OGPタグ（X / Discord 共有時のカード表示用）を設定済み
- [x] Project Moon 公式画像アセットを一切同梱していない（テキスト・独自SVGのみ）
- [x] 全データが利用者のブラウザ内（IndexedDB）のみで完結し、外部サーバーへ送信されない
- [ ] （任意）公開ページやSNS告知文に「Lobotomy Corporation 非公式二次創作支援ツール」である旨を明記する
