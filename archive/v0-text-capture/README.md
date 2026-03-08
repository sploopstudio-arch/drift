# archive/v0-text-capture

## 概要

Phase 0〜2-A（2026-03-07〜03-08）で作成したcontent.jsのアーカイブ。
MutationObserverによる自動テキストキャプチャ方式の実装。

## アーカイブ理由

AIプラットフォーム各社の利用規約を調査した結果、自動テキスト抽出方式に規約リスクがあると判断。
「デュアルモード設計」（自動=メタデータのみ / 手動=テキスト保存）に方針転換した。

### 規約上の問題点
- OpenAI: 「自動的またはプログラム的にデータやOutputを抽出することを禁止」
- Anthropic: 「スクリプト等の自動的手段によるサービスへのアクセスを禁止」
- Google: 一般利用規約で自動アクセス禁止

### 方針転換の内容
- 自動監視 → メタデータのみ保存（role, charCount, timestamp, service）
- テキスト保存 → ユーザーの明示的ボタン操作時のみ
- これにより「Output抽出」「自動的なデータ抽出」への該当を回避

## このコードの状態

動作する実装。以下のバグ修正が適用済み:
- Extension context invalidated対応（isContextValid/cleanup）
- Gemini innerText undefined対応
- Geminiセレクタ重複保存対応（findMessageElements プライマリ優先）
- ストリーミング途中キャプチャの3秒定期スキャン方式

## 含まれるファイル
- `content.js` — MutationObserver自動テキストキャプチャ版
