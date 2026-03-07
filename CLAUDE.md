# drift - プロジェクト CLAUDE.md

## プロジェクト概要

drift = AI会話の思考パターンを可視化するChrome拡張機能。
「あなたの思考の川を、静かに見守る」がコアコンセプト。

## 技術スタック

| カテゴリ | 技術 | 備考 |
|---------|------|------|
| 拡張機能規格 | Chrome Manifest V3 | 最新規格・長期サポート |
| UI・ロジック | Vanilla JS | フレームワーク依存ゼロ。5年後も動く |
| 可視化 | Canvas API | 川の描画。外部ライブラリ不要 |
| ストレージ | chrome.storage.local | デバイス内永続保存 |
| ベクトル計算 | TF-IDF（自前実装） | 軽量・オフライン・100行程度 |
| 配布 | Chrome Web Store | $5一回 |
| ソース公開 | GitHub（MITライセンス） | 信頼性担保 |

## ディレクトリ構造

```
drift/
├── manifest.json           # Manifest V3 定義
├── src/
│   ├── background/         # Background Script（タブ監視）
│   │   └── background.js
│   ├── content/            # Content Script（DOM監視・会話抽出）
│   │   ├── content.js
│   │   └── selectors.js    # サービス別DOMセレクタ（集約管理）
│   ├── panel/              # Side Panel UI
│   │   ├── panel.html
│   │   └── panel.js
│   ├── engine/             # 処理エンジン
│   │   └── engine.js       # TF-IDF・類似度計算・統計処理
│   └── utils/              # 共通ユーティリティ
├── assets/                 # アイコン等の静的リソース
├── tasks/                  # タスク管理
├── docs/                   # 要件定義書等
└── .claude/                # Claude Code設定
    └── rules/              # コード規約
```

## コア機能（3つ）

1. **River（今日の川）** — 当日のAI会話を川の流れとして描画
2. **Echo（繰り返す思考）** — TF-IDF+コサイン類似度で過去会話との類似検出
3. **Fingerprint（思考の指紋）** — 3ヶ月分の統計から思考パターンを表示

## 対応AIサービス

| サービス | URL | Phase | 色 |
|---------|-----|-------|-----|
| Claude | claude.ai | Phase 0（最優先） | #2563EB |
| ChatGPT | chatgpt.com | Phase 2 | #10B981 |
| Gemini | gemini.google.com | Phase 2 | #F59E0B |
| Perplexity | perplexity.ai | Phase 3 | #A855F7 |

## 開発フェーズ

| Phase | 内容 |
|-------|------|
| 0 | Claudeの会話をchrome.storage.localに保存する検証 |
| 1 | Riverビュー完成 |
| 2 | ChatGPT/Gemini対応 + Echo実装 |
| 3 | Historyビュー + Chrome Web Store公開 |
| 4 | Fingerprint本格稼働 |

## 設計原則

- **完全ローカル**: サーバーなし・外部API通信ゼロ・データはデバイス内のみ
- **静かなUX**: 会話中にUI・通知・バッジを一切表示しない
- **プライバシー第一**: ソースコード全公開・データエクスポート/全削除可能
- **DOMセレクタ管理**: `selectors.js` に集約。壊れたらこのファイルだけ更新

## コード規約

- Vanilla JS（フレームワーク・トランスパイラ不使用）
- ES Modules形式（import/export）
- セミコロンあり
- シングルクォート
- インデント: スペース2つ
- Content Script例外: content scriptではES Modulesが使えないため、グローバル変数パターンを使用する（selectors.js → content.jsの順でロード）
