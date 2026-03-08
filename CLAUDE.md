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
│   ├── content/            # Content Script（DOM読み取り）
│   │   ├── content.js      # 自動: メタデータ収集 / 手動: テキスト一括取得
│   │   └── selectors.js    # サービス別DOMセレクタ（集約管理）
│   ├── panel/              # Side Panel UI
│   │   ├── panel.html
│   │   └── panel.js
│   ├── engine/             # 処理エンジン
│   │   └── engine.js       # セグメント分割・統計処理
│   └── utils/              # 共通ユーティリティ
├── assets/                 # アイコン等の静的リソース
├── tasks/                  # タスク管理
├── docs/                   # 要件定義書等
└── .claude/                # Claude Code設定
    └── rules/              # コード規約
```

## データ戦略（デュアルモード）

driftは2つのデータ収集モードを持つ。規約リスクとUXのバランスを取る設計。

| モード | トリガー | 保存内容 | 用途 |
|--------|---------|---------|------|
| **自動** | MutationObserver | メタデータのみ（role, charCount, timestamp, service） | River・Fingerprint |
| **手動** | ユーザーがボタン押下 | テキスト内容（キーワード抽出用） | キーワードグルーピング |

### 規約対応の根拠
- 自動監視: テキスト内容を保存しない → 「OutputやDataの抽出」に該当しにくい
- 手動保存: ユーザーの明示的アクション → 「自動的/プログラム的」に該当しにくい
- 両モード共通: 完全ローカル保存・外部通信ゼロ

## コア機能（3つ）

1. **River（今日の川）** — 当日のAI会話を川の流れとして描画（自動・メタデータのみ）
2. **Keywords（思考の地図）** — 手動保存した会話からキーワード抽出・折りたたみグループ表示
3. **Fingerprint（思考の指紋）** — 長期統計から思考パターンを表示（量ベース + キーワード傾向）

## 対応AIサービス

| サービス | URL | 色 |
|---------|-----|-----|
| Claude | claude.ai | #2563EB |
| ChatGPT | chatgpt.com | #10B981 |
| Gemini | gemini.google.com | #F59E0B |
| Perplexity | perplexity.ai | #A855F7 |

## 開発フェーズ

| Phase | 内容 |
|-------|------|
| 0 | 自動メタデータ保存（テキスト非保存）+ 3サービス対応 |
| 1 | Riverビュー（メタデータベース） |
| 2 | 「この会話を保存」ボタン + テキスト保存（手動） |
| 3 | キーワード抽出（TF-IDF）+ 折りたたみグループ表示 |
| 4 | Fingerprint + Chrome Web Store公開 |

## 設計原則

- **完全ローカル**: サーバーなし・外部API通信ゼロ・データはデバイス内のみ
- **テキスト非保存（自動時）**: 自動監視ではメタデータのみ保存。テキスト内容はユーザー操作時のみ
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
