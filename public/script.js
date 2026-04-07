const temperatureEl = document.getElementById("temperature");
const humidityEl = document.getElementById("humidity");
const statusEl = document.getElementById("onlineStatus");
const lastUpdateEl = document.getElementById("lastUpdate");

const coreStatusCardEl = document.getElementById("coreStatusCard");
const postureLabelEl = document.getElementById("postureLabel");
const postureBadgeEl = document.getElementById("postureBadge");
const postureSummaryEl = document.getElementById("postureSummary");
const postureConfidenceEl = document.getElementById("postureConfidence");
const postureSamplesOverviewEl = document.getElementById("postureSamplesOverview");

const postureMainEl = document.getElementById("postureMain");
const postureStableEl = document.getElementById("postureStable");
const postureSamplesEl = document.getElementById("postureSamples");
const postureRawEl = document.getElementById("postureRaw");
const postureTimelineEl = document.getElementById("postureTimeline");
const postureTimelineSummaryEl = document.getElementById("postureTimelineSummary");

const homeApiSnapshotEl = document.getElementById("homeApiSnapshot");
const rangeButtonsEl = document.getElementById("rangeButtons");
const tempChartTitleEl = document.getElementById("tempChartTitle");
const humidityChartTitleEl = document.getElementById("humidityChartTitle");

const tempCanvas = document.getElementById("tempChart");
const tempCtx = tempCanvas.getContext("2d");
const humidityCanvas = document.getElementById("humidityChart");
const humidityCtx = humidityCanvas.getContext("2d");

const POSTURE_KEYS = [
  "lying_supine",
  "upright",
  "side_left",
  "side_right",
  "prone",
  "moving",
  "unknown"
];

const POSTURE_SUMMARY_MAP = {
  lying_supine: "姿態平穩，符合仰躺狀態。",
  upright: "目前為坐姿或站姿，請持續觀察活動狀態。",
  side_left: "目前呈左側身，建議持續留意是否維持過久。",
  side_right: "目前呈右側身，建議持續留意是否維持過久。",
  prone: "偵測到趴姿，屬於需要優先關注的姿態。",
  moving: "目前動作幅度較大，系統暫以移動中處理。",
  unknown: "訊號不足或姿態過渡中，暫時無法穩定判定。"
};

const state = {
  selectedRange: "4h",
  ranges: [],
  latestSensorData: null,
  postureCurrent: null,
  latestHistory: [],
  postureHistory: []
};

function toLocalString(ts) {
  if (!ts) return "--";
  return new Date(ts).toLocaleString();
}

function formatMetric(value, digits = 1) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "--";
  return num.toFixed(digits);
}

function updateOnlineStatus(timestamp) {
  if (!timestamp) {
    statusEl.textContent = "離線";
    statusEl.classList.add("offline");
    statusEl.classList.remove("online");
    return;
  }

  const diffMs = Date.now() - new Date(timestamp).getTime();
  const isOnline = diffMs <= 12000;

  statusEl.textContent = isOnline ? "在線" : "離線";
  statusEl.classList.toggle("online", isOnline);
  statusEl.classList.toggle("offline", !isOnline);
}

function drawLineChart(ctx, canvas, points, options) {
  const width = canvas.width;
  const height = canvas.height;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#f9fefd";
  ctx.fillRect(0, 0, width, height);

  if (!points.length) {
    ctx.fillStyle = "#4d6d6d";
    ctx.font = "16px Segoe UI";
    ctx.fillText(options.emptyText, 24, 40);
    return;
  }

  const padding = { left: 56, right: 16, top: 16, bottom: 34 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;

  const minX = points[0].x;
  const maxX = points[points.length - 1].x;
  const ys = points.map((p) => p.y);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const yRange = Math.max(maxY - minY, 1);

  ctx.strokeStyle = "#d4e5e1";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i += 1) {
    const y = padding.top + (plotH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(width - padding.right, y);
    ctx.stroke();
  }

  ctx.strokeStyle = options.lineColor;
  ctx.lineWidth = 2;
  ctx.beginPath();

  points.forEach((point, idx) => {
    const xRate = maxX === minX ? 0.5 : (point.x - minX) / (maxX - minX);
    const yRate = (point.y - minY) / yRange;
    const x = padding.left + xRate * plotW;
    const y = padding.top + (1 - yRate) * plotH;

    if (idx === 0) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
  });

  ctx.stroke();

  ctx.fillStyle = "#103a3a";
  ctx.font = "12px Segoe UI";
  ctx.fillText(`${maxY.toFixed(1)}${options.unit}`, 8, padding.top + 4);
  ctx.fillText(`${minY.toFixed(1)}${options.unit}`, 8, height - padding.bottom + 4);

  const startLabel = toLocalString(points[0].x).slice(11, 19);
  const endLabel = toLocalString(points[points.length - 1].x).slice(11, 19);
  ctx.fillText(startLabel, padding.left, height - 8);
  ctx.fillText(endLabel, width - padding.right - 52, height - 8);
}

function renderEnvCharts(items) {
  const tempPoints = items
    .map((item) => ({
      x: new Date(item.timestamp).getTime(),
      y: Number(item.dht22?.temperature)
    }))
    .filter((p) => Number.isFinite(p.y));

  const humidityPoints = items
    .map((item) => ({
      x: new Date(item.timestamp).getTime(),
      y: Number(item.dht22?.humidity)
    }))
    .filter((p) => Number.isFinite(p.y));

  drawLineChart(tempCtx, tempCanvas, tempPoints, {
    unit: "°C",
    lineColor: "#1f9d8d",
    emptyText: "這段時間沒有有效溫度資料"
  });

  drawLineChart(humidityCtx, humidityCanvas, humidityPoints, {
    unit: "%",
    lineColor: "#0f6f8f",
    emptyText: "這段時間沒有有效濕度資料"
  });
}

function clearPostureClasses(el) {
  if (!el) return;
  POSTURE_KEYS.forEach((key) => el.classList.remove(`posture-${key}`));
}

function applyPostureClass(el, postureKey) {
  if (!el) return;
  const key = POSTURE_KEYS.includes(postureKey) ? postureKey : "unknown";
  clearPostureClasses(el);
  el.classList.add(`posture-${key}`);
}

function renderPosture(data) {
  const postureKey = data?.posture || "unknown";
  const label = data?.postureLabel || "判定中";
  const confidence = Number(data?.confidence);
  const confidenceLabel = Number.isFinite(confidence) ? `${Math.round(confidence * 100)}%` : "--";

  postureLabelEl.textContent = label;
  postureBadgeEl.textContent = label;
  postureMainEl.textContent = label;
  postureConfidenceEl.textContent = confidenceLabel;
  postureSamplesEl.textContent = Number.isFinite(Number(data?.samplesUsed)) ? String(data.samplesUsed) : "--";
  postureSamplesOverviewEl.textContent = postureSamplesEl.textContent;
  postureStableEl.textContent = data?.stable ? "穩定" : "判定中 / 移動中";
  postureSummaryEl.textContent = POSTURE_SUMMARY_MAP[postureKey] || POSTURE_SUMMARY_MAP.unknown;

  applyPostureClass(coreStatusCardEl, postureKey);
  applyPostureClass(postureBadgeEl, postureKey);
  applyPostureClass(postureMainEl, postureKey);

  postureRawEl.textContent = JSON.stringify(data || {}, null, 2);
}

function renderPostureTimeline(items, rangeLabel) {
  postureTimelineEl.innerHTML = "";

  if (!items.length) {
    postureTimelineSummaryEl.textContent = "尚無姿態歷史資料";
    const empty = document.createElement("div");
    empty.className = "timeline-empty";
    empty.textContent = "目前尚無可視化資料";
    postureTimelineEl.appendChild(empty);
    return;
  }

  const lastItems = items.slice(-80);
  const counts = {};

  lastItems.forEach((item) => {
    const key = POSTURE_KEYS.includes(item.posture) ? item.posture : "unknown";
    counts[key] = (counts[key] || 0) + 1;

    const segment = document.createElement("div");
    segment.className = `timeline-segment posture-${key}`;
    segment.title = `${toLocalString(item.timestamp)} | ${item.postureLabel || key} | 信心 ${Math.round((Number(item.confidence) || 0) * 100)}%`;
    postureTimelineEl.appendChild(segment);
  });

  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const top = sorted[0];
  const topLabel = top ? `${top[0]}: ${top[1]}筆` : "";
  postureTimelineSummaryEl.textContent = `${rangeLabel || "最近區間"} | 共 ${lastItems.length} 筆 | 主要狀態 ${topLabel}`;
}

function renderHomeSnapshot() {
  const snapshot = {
    latestSensorData: state.latestSensorData,
    postureCurrent: state.postureCurrent,
    selectedRange: state.selectedRange,
    historyCount: state.latestHistory.length,
    postureHistoryCount: state.postureHistory.length
  };
  homeApiSnapshotEl.textContent = JSON.stringify(snapshot, null, 2);
}

function setActiveRange(rangeKey) {
  state.selectedRange = rangeKey;

  const btns = Array.from(rangeButtonsEl.querySelectorAll("button"));
  btns.forEach((btn) => {
    const isActive = btn.dataset.range === rangeKey;
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-pressed", isActive ? "true" : "false");
  });

  const selected = state.ranges.find((item) => item.key === rangeKey);
  const label = selected?.label || rangeKey;
  tempChartTitleEl.textContent = `溫度趨勢（${label}）`;
  humidityChartTitleEl.textContent = `濕度趨勢（${label}）`;
}

function renderRangeButtons(ranges) {
  rangeButtonsEl.innerHTML = "";

  ranges.forEach((range) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = range.label;
    button.dataset.range = range.key;
    button.className = "range-btn";

    button.addEventListener("click", async () => {
      if (state.selectedRange === range.key) return;
      setActiveRange(range.key);
      await Promise.all([fetchHistoryAndRender(), fetchPostureHistoryAndRender()]);
      renderHomeSnapshot();
    });

    rangeButtonsEl.appendChild(button);
  });

  setActiveRange(state.selectedRange);
}

async function fetchRangeConfig() {
  try {
    const response = await fetch("/api/history/ranges");
    const data = await response.json();

    const ranges = Array.isArray(data.ranges) ? data.ranges : [];
    if (!ranges.length) {
      throw new Error("range config is empty");
    }

    state.ranges = ranges;

    if (!ranges.some((range) => range.key === state.selectedRange)) {
      state.selectedRange = ranges[0].key;
    }

    renderRangeButtons(ranges);
  } catch (error) {
    console.error("讀取時間範圍設定失敗:", error);
    state.ranges = [{ key: "4h", label: "最近 4 小時" }];
    state.selectedRange = "4h";
    renderRangeButtons(state.ranges);
  }
}

async function fetchLatestAndRender() {
  try {
    const response = await fetch("/api/latest-sensor-data");
    const data = await response.json();
    state.latestSensorData = data;

    temperatureEl.textContent = formatMetric(data?.dht22?.temperature);
    humidityEl.textContent = formatMetric(data?.dht22?.humidity);
    lastUpdateEl.textContent = toLocalString(data?.timestamp);
    updateOnlineStatus(data?.timestamp);
  } catch (error) {
    console.error("讀取最新資料失敗:", error);
  }
}

async function fetchHistoryAndRender() {
  try {
    const response = await fetch(`/api/history?range=${encodeURIComponent(state.selectedRange)}`);
    const data = await response.json();
    state.latestHistory = Array.isArray(data.items) ? data.items : [];
    renderEnvCharts(state.latestHistory);
  } catch (error) {
    console.error("讀取歷史資料失敗:", error);
    state.latestHistory = [];
    renderEnvCharts([]);
  }
}

async function fetchPostureAndRender() {
  try {
    const response = await fetch("/api/posture/current");
    const data = await response.json();
    state.postureCurrent = data;
    renderPosture(data);
  } catch (error) {
    console.error("讀取姿態資料失敗:", error);
    state.postureCurrent = null;
    renderPosture(null);
  }
}

async function fetchPostureHistoryAndRender() {
  try {
    const response = await fetch(`/api/posture/history?range=${encodeURIComponent(state.selectedRange)}`);
    const data = await response.json();
    state.postureHistory = Array.isArray(data.items) ? data.items : [];
    renderPostureTimeline(state.postureHistory, data.label || state.selectedRange);
  } catch (error) {
    console.error("讀取姿態歷史失敗:", error);
    state.postureHistory = [];
    renderPostureTimeline([], state.selectedRange);
  }
}

function initTabs() {
  const tabButtons = Array.from(document.querySelectorAll(".tab"));
  const tabPanels = Array.from(document.querySelectorAll("[data-tab-panel]"));

  tabButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const tab = button.dataset.tab;

      tabButtons.forEach((item) => item.classList.toggle("active", item === button));
      tabPanels.forEach((panel) => {
        panel.classList.toggle("active", panel.dataset.tabPanel === tab);
      });
    });
  });
}

async function refreshAll() {
  await Promise.all([
    fetchLatestAndRender(),
    fetchPostureAndRender(),
    fetchHistoryAndRender(),
    fetchPostureHistoryAndRender()
  ]);
  renderHomeSnapshot();
}

async function bootstrap() {
  initTabs();
  await fetchRangeConfig();
  await refreshAll();

  setInterval(async () => {
    await Promise.all([fetchLatestAndRender(), fetchPostureAndRender()]);
    renderHomeSnapshot();
  }, 2000);

  setInterval(async () => {
    await Promise.all([fetchHistoryAndRender(), fetchPostureHistoryAndRender()]);
    renderHomeSnapshot();
  }, 10000);
}

bootstrap();
