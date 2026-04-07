const temperatureEl = document.getElementById("temperature");
const humidityEl = document.getElementById("humidity");
const statusEl = document.getElementById("onlineStatus");
const lastUpdateEl = document.getElementById("lastUpdate");

const heroOnlineChipEl = document.getElementById("heroOnlineChip");
const heroRangeChipEl = document.getElementById("heroRangeChip");

const coreStatusCardEl = document.getElementById("coreStatusCard");
const postureLabelEl = document.getElementById("postureLabel");
const postureBadgeEl = document.getElementById("postureBadge");
const postureSummaryEl = document.getElementById("postureSummary");
const postureConfidenceEl = document.getElementById("postureConfidence");
const postureSamplesOverviewEl = document.getElementById("postureSamplesOverview");
const postureStableEl = document.getElementById("postureStable");
const postureHistoryMainEl = document.getElementById("postureHistoryMain");
const dataFlowRateEl = document.getElementById("dataFlowRate");

const confidenceRingEl = document.getElementById("confidenceRing");
const confidenceRingValueEl = document.getElementById("confidenceRingValue");

const systemLevelBadgeEl = document.getElementById("systemLevelBadge");
const systemMessageEl = document.getElementById("systemMessage");
const wifiStatusEl = document.getElementById("wifiStatus");
const httpFailCountEl = document.getElementById("httpFailCount");
const dhtFailCountEl = document.getElementById("dhtFailCount");
const freeHeapEl = document.getElementById("freeHeap");
const transmissionScoreTextEl = document.getElementById("transmissionScoreText");
const sensorScoreTextEl = document.getElementById("sensorScoreText");
const transmissionScoreBarEl = document.getElementById("transmissionScoreBar");
const sensorScoreBarEl = document.getElementById("sensorScoreBar");

const distributionTotalEl = document.getElementById("distributionTotal");
const postureDistributionEl = document.getElementById("postureDistribution");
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

const POSTURE_META = {
  lying_supine: { label: "仰躺", color: "#38c793" },
  upright: { label: "坐姿/站姿", color: "#2ebf86" },
  side_left: { label: "左側身", color: "#f0b63f" },
  side_right: { label: "右側身", color: "#e3a935" },
  prone: { label: "趴姿", color: "#f56b6b" },
  moving: { label: "移動中", color: "#4f96ff" },
  unknown: { label: "判定中", color: "#8791a8" }
};

const POSTURE_SUMMARY_MAP = {
  lying_supine: "姿態平穩，符合仰躺狀態，可視為較安全姿勢。",
  upright: "目前為坐姿或站姿，代表活動中，建議持續觀察。",
  side_left: "目前呈左側身，請留意是否長時間維持同側姿態。",
  side_right: "目前呈右側身，請留意是否長時間維持同側姿態。",
  prone: "偵測到趴姿，屬高優先關注狀態。",
  moving: "目前動作幅度較高，系統以移動中處理。",
  unknown: "訊號不足或姿態切換中，暫時無法穩定判定。"
};

const state = {
  selectedRange: "4h",
  ranges: [],
  latestSensorData: null,
  latestSystemStatus: null,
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

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function postureDisplayLabel(postureKey) {
  return POSTURE_META[postureKey]?.label || POSTURE_META.unknown.label;
}

function getCurrentRangeMeta() {
  return state.ranges.find((item) => item.key === state.selectedRange);
}

function clearPostureClasses(el) {
  if (!el) return;
  POSTURE_KEYS.forEach((key) => el.classList.remove(`posture-${key}`));
}

function applyPostureClass(el, postureKey) {
  if (!el) return;
  const safeKey = POSTURE_KEYS.includes(postureKey) ? postureKey : "unknown";
  clearPostureClasses(el);
  el.classList.add(`posture-${safeKey}`);
}

function updateOnlineStatus(timestamp) {
  if (!timestamp) {
    statusEl.textContent = "離線";
    statusEl.classList.add("offline");
    statusEl.classList.remove("online");
    heroOnlineChipEl.textContent = "資料串流中斷";
    heroOnlineChipEl.classList.add("status-chip-warning");
    return;
  }

  const diffMs = Date.now() - new Date(timestamp).getTime();
  const isOnline = diffMs <= 12000;

  statusEl.textContent = isOnline ? "在線" : "離線";
  statusEl.classList.toggle("online", isOnline);
  statusEl.classList.toggle("offline", !isOnline);

  heroOnlineChipEl.textContent = isOnline ? "資料串流正常" : "資料串流中斷";
  heroOnlineChipEl.classList.toggle("status-chip-warning", !isOnline);
}

function renderConfidenceRing(confidence) {
  const safe = Number.isFinite(confidence) ? clamp(confidence, 0, 1) : null;
  const percent = safe === null ? 0 : Math.round(safe * 100);

  confidenceRingEl.style.setProperty("--ring-value", String(percent));
  confidenceRingValueEl.textContent = safe === null ? "--" : `${percent}%`;
}

function renderPosture(data) {
  const postureKey = data?.posture || "unknown";
  const label = data?.postureLabel || postureDisplayLabel(postureKey);
  const confidence = Number(data?.confidence);
  const samples = Number(data?.samplesUsed);

  postureLabelEl.textContent = label;
  postureBadgeEl.textContent = label;
  postureSummaryEl.textContent = POSTURE_SUMMARY_MAP[postureKey] || POSTURE_SUMMARY_MAP.unknown;

  postureConfidenceEl.textContent = Number.isFinite(confidence)
    ? `${Math.round(confidence * 100)}%`
    : "--";

  postureSamplesOverviewEl.textContent = Number.isFinite(samples) ? String(samples) : "--";
  postureStableEl.textContent = data?.stable ? "穩定" : "過渡中 / 移動中";

  applyPostureClass(coreStatusCardEl, postureKey);
  applyPostureClass(postureBadgeEl, postureKey);

  renderConfidenceRing(confidence);
}

function setProgressBar(barEl, textEl, score) {
  const safeScore = clamp(Math.round(score), 0, 100);
  barEl.style.width = `${safeScore}%`;
  textEl.textContent = `${safeScore}%`;

  barEl.classList.remove("score-good", "score-mid", "score-low");
  if (safeScore >= 75) {
    barEl.classList.add("score-good");
  } else if (safeScore >= 45) {
    barEl.classList.add("score-mid");
  } else {
    barEl.classList.add("score-low");
  }
}

function renderSystemStatus(data) {
  const level = String(data?.level || "info").toUpperCase();
  const wifiConnected = data?.wifiConnected;
  const httpFailCount = Number(data?.httpFailCount || 0);
  const dhtFailCount = Number(data?.dhtFailCount || 0);
  const freeHeap = Number(data?.freeHeap);

  systemLevelBadgeEl.textContent = level;
  systemLevelBadgeEl.classList.toggle("badge-warn", level === "WARN" || level === "WARNING");
  systemLevelBadgeEl.classList.toggle("badge-danger", level === "ERROR");

  systemMessageEl.textContent = data?.message || "尚未取得 system status";
  wifiStatusEl.textContent = wifiConnected === null ? "--" : wifiConnected ? "Connected" : "Disconnected";
  httpFailCountEl.textContent = Number.isFinite(httpFailCount) ? String(httpFailCount) : "--";
  dhtFailCountEl.textContent = Number.isFinite(dhtFailCount) ? String(dhtFailCount) : "--";
  freeHeapEl.textContent = Number.isFinite(freeHeap) ? `${freeHeap.toLocaleString()} bytes` : "--";

  const transmissionScore = (wifiConnected === false ? 35 : 80) - httpFailCount * 12;
  const sensorScore = 92 - dhtFailCount * 14;

  setProgressBar(transmissionScoreBarEl, transmissionScoreTextEl, transmissionScore);
  setProgressBar(sensorScoreBarEl, sensorScoreTextEl, sensorScore);
}

function drawLineChart(ctx, canvas, points, options) {
  const width = canvas.width;
  const height = canvas.height;

  ctx.clearRect(0, 0, width, height);

  const bgGradient = ctx.createLinearGradient(0, 0, 0, height);
  bgGradient.addColorStop(0, "rgba(34, 46, 80, 0.16)");
  bgGradient.addColorStop(1, "rgba(10, 16, 30, 0.26)");
  ctx.fillStyle = bgGradient;
  ctx.fillRect(0, 0, width, height);

  if (!points.length) {
    ctx.fillStyle = "#a5b2d1";
    ctx.font = "16px 'Segoe UI'";
    ctx.fillText(options.emptyText, 22, 38);
    return;
  }

  const padding = { left: 56, right: 16, top: 18, bottom: 34 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;

  const minX = points[0].x;
  const maxX = points[points.length - 1].x;
  const ys = points.map((p) => p.y);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const yRange = Math.max(maxY - minY, 1);

  ctx.strokeStyle = "rgba(157, 177, 220, 0.24)";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i += 1) {
    const y = padding.top + (plotH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(width - padding.right, y);
    ctx.stroke();
  }

  const areaPath = new Path2D();
  const linePath = new Path2D();

  points.forEach((point, idx) => {
    const xRate = maxX === minX ? 0.5 : (point.x - minX) / (maxX - minX);
    const yRate = (point.y - minY) / yRange;
    const x = padding.left + xRate * plotW;
    const y = padding.top + (1 - yRate) * plotH;

    if (idx === 0) {
      linePath.moveTo(x, y);
      areaPath.moveTo(x, padding.top + plotH);
      areaPath.lineTo(x, y);
    } else {
      linePath.lineTo(x, y);
      areaPath.lineTo(x, y);
    }

    if (idx === points.length - 1) {
      areaPath.lineTo(x, padding.top + plotH);
      areaPath.closePath();
    }
  });

  const areaGradient = ctx.createLinearGradient(0, padding.top, 0, padding.top + plotH);
  areaGradient.addColorStop(0, options.fillColor);
  areaGradient.addColorStop(1, "rgba(80, 126, 255, 0.02)");
  ctx.fillStyle = areaGradient;
  ctx.fill(areaPath);

  ctx.strokeStyle = options.lineColor;
  ctx.lineWidth = 2.3;
  ctx.stroke(linePath);

  ctx.fillStyle = "#d4ddfa";
  ctx.font = "12px 'Segoe UI'";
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
    unit: "degC",
    lineColor: "#54e4c5",
    fillColor: "rgba(84, 228, 197, 0.24)",
    emptyText: "這段時間沒有有效溫度資料"
  });

  drawLineChart(humidityCtx, humidityCanvas, humidityPoints, {
    unit: "%",
    lineColor: "#69a7ff",
    fillColor: "rgba(105, 167, 255, 0.25)",
    emptyText: "這段時間沒有有效濕度資料"
  });
}

function renderPostureDistribution(items) {
  const counts = {};
  POSTURE_KEYS.forEach((key) => {
    counts[key] = 0;
  });

  items.forEach((item) => {
    const key = POSTURE_KEYS.includes(item.posture) ? item.posture : "unknown";
    counts[key] += 1;
  });

  const total = items.length;
  distributionTotalEl.textContent = total ? `共 ${total} 筆` : "目前無姿態歷史";

  const sorted = Object.entries(counts)
    .filter(([, value]) => value > 0)
    .sort((a, b) => b[1] - a[1]);

  if (!sorted.length) {
    postureDistributionEl.innerHTML = '<p class="muted">尚無資料可分析</p>';
    postureHistoryMainEl.textContent = "--";
    return;
  }

  postureDistributionEl.innerHTML = "";

  sorted.forEach(([key, count]) => {
    const ratio = total ? Math.round((count / total) * 100) : 0;

    const row = document.createElement("div");
    row.className = "distribution-row";

    const label = document.createElement("p");
    label.className = "distribution-label";
    label.textContent = postureDisplayLabel(key);

    const values = document.createElement("p");
    values.className = "distribution-value";
    values.textContent = `${count} (${ratio}%)`;

    const track = document.createElement("div");
    track.className = "distribution-track";

    const bar = document.createElement("div");
    bar.className = "distribution-bar";
    bar.style.width = `${ratio}%`;
    bar.style.backgroundColor = POSTURE_META[key]?.color || "#8791a8";

    track.appendChild(bar);
    row.appendChild(label);
    row.appendChild(values);
    row.appendChild(track);

    postureDistributionEl.appendChild(row);
  });

  const top = sorted[0];
  postureHistoryMainEl.textContent = `${postureDisplayLabel(top[0])} (${Math.round((top[1] / total) * 100)}%)`;
}

function renderPostureTimeline(items, rangeLabel) {
  postureTimelineEl.innerHTML = "";

  if (!items.length) {
    postureTimelineSummaryEl.textContent = "尚無姿態歷史資料";
    const empty = document.createElement("div");
    empty.className = "timeline-empty";
    empty.textContent = "目前尚無可視化資料";
    postureTimelineEl.appendChild(empty);
    renderPostureDistribution([]);
    dataFlowRateEl.textContent = "--";
    return;
  }

  const lastItems = items.slice(-80);

  lastItems.forEach((item) => {
    const key = POSTURE_KEYS.includes(item.posture) ? item.posture : "unknown";
    const segment = document.createElement("div");
    segment.className = `timeline-segment posture-${key}`;
    segment.title = `${toLocalString(item.timestamp)} | ${item.postureLabel || postureDisplayLabel(key)} | 信心 ${Math.round((Number(item.confidence) || 0) * 100)}%`;
    postureTimelineEl.appendChild(segment);
  });

  postureTimelineSummaryEl.textContent = `${rangeLabel || "最近區間"} | 共 ${lastItems.length} 筆`;
  renderPostureDistribution(lastItems);

  const rangeMeta = getCurrentRangeMeta();
  const rangeMinutes = Number(rangeMeta?.minutes) || Number(lastItems.length) || 1;
  const rate = lastItems.length / rangeMinutes;
  dataFlowRateEl.textContent = `${rate.toFixed(2)} 筆/分鐘`;
}

function renderHomeSnapshot() {
  const snapshot = {
    latestSensorData: state.latestSensorData,
    latestSystemStatus: state.latestSystemStatus,
    postureCurrent: state.postureCurrent,
    selectedRange: state.selectedRange,
    historyCount: state.latestHistory.length,
    postureHistoryCount: state.postureHistory.length,
    refreshedAt: new Date().toISOString()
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

  heroRangeChipEl.textContent = `分析區間: ${label}`;
  tempChartTitleEl.textContent = `溫度趨勢 (${label})`;
  humidityChartTitleEl.textContent = `濕度趨勢 (${label})`;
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
    state.ranges = [{ key: "4h", label: "最近 4 小時", minutes: 240 }];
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

async function fetchSystemStatusAndRender() {
  try {
    const response = await fetch("/api/latest-system-status");
    const data = await response.json();
    state.latestSystemStatus = data;
    renderSystemStatus(data);
  } catch (error) {
    console.error("讀取 system status 失敗:", error);
    state.latestSystemStatus = null;
    renderSystemStatus(null);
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

async function refreshAll() {
  await Promise.all([
    fetchLatestAndRender(),
    fetchSystemStatusAndRender(),
    fetchPostureAndRender(),
    fetchHistoryAndRender(),
    fetchPostureHistoryAndRender()
  ]);
  renderHomeSnapshot();
}

async function bootstrap() {
  await fetchRangeConfig();
  await refreshAll();

  setInterval(async () => {
    await Promise.all([
      fetchLatestAndRender(),
      fetchSystemStatusAndRender(),
      fetchPostureAndRender()
    ]);
    renderHomeSnapshot();
  }, 2000);

  setInterval(async () => {
    await Promise.all([fetchHistoryAndRender(), fetchPostureHistoryAndRender()]);
    renderHomeSnapshot();
  }, 10000);
}

bootstrap();
