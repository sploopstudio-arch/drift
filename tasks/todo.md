# drift - TODO

## Phase 0 改修: 自動メタデータ保存（テキスト非保存）

### content.js リファクタ
- [ ] MutationObserver: テキスト保存を削除し、メタデータのみ保存に変更
  - 保存項目: role, charCount, timestamp, service（textフィールドを除去）
- [ ] 不要コード削除: data-drift-captured属性、isContextValid/cleanup（Extension context対応は残す）
- [ ] chrome.runtime.onMessage リスナー追加（Phase 2の手動保存用の準備、スタブのみ）

### manifest.json
- [ ] "activeTab" パーミッション追加（Phase 2の手動保存で必要）

### engine.js
- [ ] processToday: messagesからtextフィールドに依存していないことを確認（現状OK）
- [ ] ストレージ形式のドキュメント化

### panel.js
- [ ] storage表示: テキスト非表示に対応（メタデータのみ表示）

### 検証
- [ ] Claude (claude.ai) でメタデータのみ保存を確認
- [ ] ChatGPT (chatgpt.com) で動作確認
- [ ] Gemini (gemini.google.com) で動作確認
- [ ] Riverビューがメタデータのみで正常描画されることを確認

## Phase 1: Riverビュー調整
- [ ] Riverビューのデータ形式がメタデータのみ対応であることを確認
- [ ] 不要なテキスト表示UIがあれば削除

## Phase 2: 手動テキスト保存
- [ ] panel.html: 「この会話を保存」ボタン追加
- [ ] panel.js: ボタン押下 → content scriptにメッセージ送信 → テキスト保存
- [ ] content.js: captureConversationアクション実装（DOM一括読み取り）
- [ ] 非対応タブでのボタンdisabled制御
- [ ] 重複防止（conversationId照合）
- [ ] 保存フィードバック（成功/ストリーミング中/エラー）

## Phase 3: キーワード抽出 + グルーピング表示
- [ ] engine.js: TF-IDFキーワード抽出
- [ ] engine.js: キーワードのグルーピング（クラスタリング）
- [ ] panel.html: Keywordsタブ追加
- [ ] panel.js: 折りたたみグループUI

## Phase 4: Fingerprint + ストア公開
- [ ] Fingerprintビュー（量ベース統計 + キーワード傾向）
- [ ] プライバシーポリシー作成
- [ ] Chrome Web Store申請

---

## 完了済み（旧Phase）

### 旧Phase 0: 会話保存検証（テキスト保存方式 — 廃止）
- [x] manifest.json 作成（Manifest V3）
- [x] content.js: ClaudeのDOM監視・会話テキスト抽出
- [x] selectors.js: サービス別DOMセレクタ定義
- [x] background.js: Side Panel有効化
- [x] panel.html + panel.js: Side Panel UI（検証用）
- [x] アイコン（プレースホルダー）
- [x] CLAUDE.md: Content Script例外ルール追記

### 旧Phase 1: Riverビュー
- [x] engine.js: セグメント分割エンジン新規作成
- [x] river.js: Canvas描画エンジン新規作成
- [x] content.js: メッセージ重複チェック追加
- [x] panel.html: タブUI + Canvas要素 + ES Modules化
- [x] panel.js: タブ切り替え + engine/river統合 + 自動更新 + リサイズ対応

### 旧Phase 2-A: ChatGPT/Gemini対応
- [x] selectors.js: ChatGPT/Geminiセレクタ追加
- [x] manifest.json: 3サービスURL統合（1エントリ）
- [x] content.js: サービス検出汎用化 + ストリーミング検知サービス別対応
- [x] engine.js: serviceフィールド追加
- [x] river.js: サービス別色分け
- [x] Gemini実サイト検証: Extension context / innerText / セレクタ重複修正済み
