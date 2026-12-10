# 🍱 旅遊點餐攻略（menu-guide）

出國吃飯時，快速點餐、避免語言誤會的多店菜單工具。設計風格對齊 [旅遊規劃 travel-planner](https://voyagetool.github.io/travel-planner/)（Notion 風格），可直接用手機開啟，也能加到主畫面當 App 使用。

- 線上版：<https://voyagetool.github.io/menu-guide/>
- 目前版本：`V3.0.4`（由 V2.0.0 離線版改版而來，原始檔保留在 `legacy/`）

## 主要功能

| 功能 | 說明 |
| --- | --- |
| 多店菜單 | 每間餐廳一個頁籤，分類瀏覽、搜尋（中文／日文／羅馬拼音／備註） |
| 點餐與預算 | 匯率、人數、預算上限，本店小計、全行程總計、人均、預算進度條 |
| 出示給店員 | 全螢幕大字日文點餐單（含數量 ひとつ／ふたつ…），一鍵用日文唸出來，畫面不會自動變暗 |
| 單品放大 | 每道菜都能放大給店員看並朗讀「○○をひとつください」 |
| 溝通卡 | 本店專屬句子＋14 句通用點餐句子，點一下放大、可朗讀 |
| 忌口／過敏卡 | 勾選牛、豬、海鮮、蝦蟹、生食、辣、山葵、酒精、蛋、奶、香菜等，自動產生日文說明卡；菜單會標示可能含有的品項，也可一鍵隱藏 |
| 預計造訪 | 互動月曆點選日期，24 小時制「時」「分」分開選 |
| 雲端同步 | 與旅遊規劃共用 Firebase，輸入「攻略本代碼」即可多裝置即時同步，分享連結／QR Code 給同行的人 |
| 離線可用 | PWA＋Service Worker，地下街收訊差也能打開點餐單；網站更新時會提示「立即更新」 |

## 匯入菜單的三種方式

1. **上傳 PDF**：文字型 PDF 會直接抽出文字，自動解析品名、價格與分類。
2. **Gemini 提示詞（免金鑰）**：在「Gemini 提示詞」分頁複製提示詞 → 到 Gemini 網頁上傳菜單 PDF／照片並貼上提示詞 → 把回覆的 JSON 貼回「貼上文字」分頁。
3. **Gemini API（選填金鑰）**：在「⋯ → Gemini API 金鑰設定」填入金鑰後，掃描檔 PDF 或菜單照片可一鍵自動辨識、翻譯（繁體中文＋羅馬拼音）、歸類並標示飲食標籤。金鑰只存在該裝置，不會上傳雲端。

另外也支援 Excel（`.xlsx`）、CSV、Markdown 表格、純文字與備份 JSON。解析結果會先顯示在預覽表格，可直接修改後再匯入；「自動歸類」會依菜名關鍵字分到壽司、麵類、飯類、炸物、燒肉、湯品、小菜、甜點、飲料、酒類。

匯入時可選擇：
- **新增為新餐廳**
- **更新目前餐廳**：追加並更新同名價格，或整份覆蓋（已點的數量會依菜名自動保留）

## 專案結構

```
menu-guide/
├─ index.html              主頁面
├─ manifest.webmanifest    PWA 設定
├─ sw.js                   Service Worker（離線快取、新版提示）
├─ assets/
│  ├─ style.css            Notion 風格樣式
│  ├─ app.js               主程式（點餐、溝通卡、匯入流程、雲端、備份）
│  ├─ importer.js          解析引擎（文字／表格／PDF／Excel／Gemini、自動歸類、飲食標籤）
│  ├─ cloud.js             Firebase Firestore 同步
│  └─ icon.svg
├─ data/default-shops.js   內建 4 間東京餐廳菜單
├─ tests/                  單元測試與煙霧測試（Edge headless）
└─ legacy/                 V2.0.0 離線版原始檔
```

## 雲端資料位置

- 主要路徑：Firestore `menu_guides/{攻略本代碼}`
- 若專案安全規則不允許新 collection，會自動改用 `travel_planners/menuguide__{攻略本代碼}`（不會動到旅遊規劃本身的資料）
- 建議在 Firebase 主控台的 Firestore 規則加入：

```
match /menu_guides/{boardId} {
  allow read, write: if true;
}
```

## 測試

```powershell
powershell -ExecutionPolicy Bypass -File tests\run_tests.ps1 -Work <可寫入的暫存資料夾>
```

會用 Edge headless 執行解析引擎單元測試（`tests/importer_test.html`）與主程式煙霧測試（`tests/app_smoke.js`）。

## 版本規則

依 `Vx.y.z` 進版：整體設計與視覺改變進 `x`；一次改到兩個以上頁面／主要功能分頁進 `y`；單一頁面或區塊調整進 `z`。版本號需同步修改 `assets/app.js` 的 `APP_VERSION`、`index.html` 的 `.okr-version-tag` 與資源 `?v=` 參數、`sw.js` 的 `VERSION`、`version.json`（確保使用者收到更新提示）。

## 版本紀錄

- **V3.0.4**：調整分享連結的預覽：新增 Open Graph／Twitter 卡片標題、說明與 1200×630 預覽圖（assets/og-image.png，原始版面在 tests/og_card.html），網頁標題不再顯示版本號。

- **V3.0.3**：修正按「立即更新」後仍顯示舊版的問題（GitHub Pages 有 10 分鐘的瀏覽器快取）。離線快取改為每次向伺服器確認、靜態檔加上版本參數，並新增 version.json 版本比對，偵測到舊版時提供「強制更新」（只清快取，不會刪除菜單與點餐資料）。

- **V3.0.2**：Gemini 回覆被截斷時，連寫到一半的最後一道（品名與價格已完整）也會救回；提示中斷在哪一道，並提供「複製續寫指令」按鈕；續寫內容接著貼上即可自動合併、去除重複；提示詞改為每批最多 40 道並精簡備註，降低被截斷的機會。

- **V3.0.1**：修正貼上 Gemini 回覆後解析不到菜單的問題，可以處理從網頁複製時混入的不換行空白（nbsp）、零寬字元、多餘逗號和彎引號；回覆被截斷時會救回完整的菜色並提示；分批回覆的多段 JSON 會自動合併；提示詞加上長菜單分批輸出的規則。

- **V3.0.0**：改為線上版並採用旅遊規劃的 Notion 設計風格；新增 PDF 文字擷取、Gemini 提示詞與 Gemini API 解析、自動歸類、飲食標籤與忌口卡、出示給店員大字模式、日文語音朗讀、Firebase 雲端同步與分享、PWA 離線使用。
- **V2.0.0**：離線版，多店菜單上傳與點餐預算系統。
