# drift - 学びの記録

## 2026-03-07: claude.ai DOMセレクタの実態

### セレクタ
- assistant返答: `.font-claude-response`（`.font-claude-message` ではない）
- ユーザー: `.font-user-message`（これは正しかった）

### ストリーミング検知
- `data-is-streaming` 属性は削除されず、値が変わる: `"true"` → `"false"`
- Reactが要素ごと置き換えるため、MutationObserverの属性変更検知では捕捉できない
- 解決策: 3秒定期スキャン + `[data-is-streaming="true"]` セレクタで判定

### 教訓
- DOMセレクタは推測せず、実際のサイトで必ず検証する
- Reactベースのサイトでは属性変更ではなく要素置換が行われることを前提にする
