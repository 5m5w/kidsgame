# 幼兒益智遊戲

`games/` 裡每個 HTML 檔都是一個可以離線玩的遊戲，直接用瀏覽器打開就能玩。

## 用 Claude Code 繼續開發

1. 在這個資料夾裡開啟 Claude Code。
2. Claude Code 會自動讀 `CLAUDE.md`，裡面有專案規則和目前的進度。
3. 直接說要做什麼，例如「做垃圾分類的遊戲」、「熊熊數學中班再難一點」。
4. 做完請它「用 reviewer 審查」，`.claude/agents/reviewer.md` 是審查清單。
5. 測試：第一次先執行 `npm install` 和 `npx playwright install chromium`，之後執行 `npm test`。

## 資料夾

- `index.html`：網站首頁（依分類選遊戲）
- `games/`：遊戲檔
- `assets/sounds/`：猜猜誰在叫用的音檔（已處理過，已經嵌進遊戲裡，這裡留一份方便之後替換）
- `tests/`：自動測試
- `.claude/agents/`：審查子代理
