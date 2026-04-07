# 智慧奶嘴 AIOT 專案改動摘要（給 ChatGPT 接手用）

> 這份文件整理了目前已完成的姿態系統改動，方便後續模型快速理解現況。

## 1) 這次做了哪些改動

### A. 修正核心 bug：`目前姿態永遠是判定中`
- 問題根因：
  - 原本規則門檻用的是接近 `g` 尺度（例如 `avgAz >= 0.35`）
  - 但 SQLite 內的 `ax/ay/az` 實際是 MPU6050 raw（例如 `az` 約 `16000+`）
  - 導致穩定性與姿態判斷常常不匹配
- 修正方式：
  - 在 `postureService.js` 內加入尺度偵測與正規化
  - accel raw -> 除以 `16384` 轉為 `g`
  - gyro raw -> 除以 `131` 轉為 `dps`

### B. 擴充姿態分類（胸前配戴前提）
目前支援：
- `lying_supine`（仰躺）
- `prone`（趴著）
- `side_left`（左側身）
- `side_right`（右側身）
- `upright`（坐 / 站姿）
- `moving`（移動中）
- `unknown`（判定中）

### C. 前端 Dashboard 升級
- 新增「核心姿態狀態」大卡（主狀態更明顯）
- 依姿態套用顏色
  - 綠：`lying_supine`, `upright`
  - 黃：`side_left`, `side_right`
  - 紅：`prone`
  - 藍：`moving`
  - 灰：`unknown`
- 新增 posture history timeline（狀態條圖）

### D. API 目前狀態
- `GET /api/posture/current`
  - 會回傳新分類結果（包含 postureLabel / confidence / stable / samplesUsed）
- `GET /api/posture/history?range=...`
  - 回傳姿態歷史資料，前端已可畫 timeline

---

## 2) 「樣本數」到底是什麼？（重點）

### 欄位名稱
- `samplesUsed`

### 定義
- 指「這次姿態判斷時，實際拿來分析的感測資料筆數」。
- 這些資料來自 `sensor_history`（SQLite），每筆包含 `ax/ay/az/gx/gy/gz/timestamp`。

### 在目前系統中的用途
1. `/api/posture/current`
- 從最近資料抓一段 window（預設 12 筆，可由 query `window` 調整，範圍 4~60）
- `samplesUsed` 就是這個 window 內可用資料筆數

2. `/api/posture/history`
- 用滑動窗口做每個時間點的姿態估計
- 每個 history 點在內部也會用最近一段樣本（預設 windowSize=8）

### 為什麼需要樣本數
- 避免單筆噪音造成誤判
- 明確反映判斷可信度背景
- 若 `samplesUsed` 太少（例如 <4），系統會傾向 `unknown`

### 如何解讀
- `samplesUsed` 高（例如 12）+ `stable: true`：判斷通常較可靠
- `samplesUsed` 低或 `stable: false`：較可能是過渡狀態、移動中、或資料不足

---

## 3) 目前姿態判斷流程（簡版）

1. 讀取最近 N 筆資料
2. 自動做尺度正規化（raw -> g / dps）
3. 計算運動強度（avgGyro / peakGyro / gyroStd / accelStd）
4. 若移動強度高 -> `moving`
5. 若不穩定 -> `unknown`
6. 穩定時，依重力主軸判斷：
   - `az` 主導且正向 -> `lying_supine`
   - `az` 主導且負向 -> `prone`
   - `ay` 主導且正向 -> `side_left`
   - `ay` 主導且負向 -> `side_right`
   - `ax` 主導 -> `upright`
   - 其餘 -> `unknown`

---

## 4) 這次有改到的檔案

- `services/postureService.js`
- `public/index.html`
- `public/script.js`
- `public/style.css`

---

## 5) 後續可優化方向

1. 針對實機安裝方向做一次「左右方向校準」
2. 將 `window` / 門檻值做設定檔化（方便調參）
3. 在 timeline 增加 tooltip（顯示 posture + confidence + timestamp）
4. 加入 posture 持續時間統計（例如趴著持續超過 X 分鐘警示）
