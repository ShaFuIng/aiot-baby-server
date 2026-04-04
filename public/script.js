const temperatureEl = document.getElementById("temperature");
const statusEl = document.getElementById("onlineStatus");
const lastUpdateEl = document.getElementById("lastUpdate");
const canvas = document.getElementById("tempChart");
const ctx = canvas.getContext("2d");

function toLocalString(ts) {
  if (!ts) return "--";
  return new Date(ts).toLocaleString();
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

function drawTemperatureChart(items) {
  const width = canvas.width;
  const height = canvas.height;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#fcfffe";
  ctx.fillRect(0, 0, width, height);

  if (!items.length) {
    ctx.fillStyle = "#4d6d6d";
    ctx.font = "16px Segoe UI";
    ctx.fillText("尚無歷史資料", 24, 40);
    return;
  }

  const points = items
    .map((item) => ({
      x: new Date(item.timestamp).getTime(),
      y: Number(item.dht22?.temperature)
    }))
    .filter((p) => Number.isFinite(p.y));

  if (!points.length) {
    ctx.fillStyle = "#4d6d6d";
    ctx.font = "16px Segoe UI";
    ctx.fillText("歷史資料中沒有有效溫度值", 24, 40);
    return;
  }

  const padding = { left: 56, right: 16, top: 16, bottom: 32 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;

  const minX = points[0].x;
  const maxX = points[points.length - 1].x;
  const minY = Math.min(...points.map((p) => p.y));
  const maxY = Math.max(...points.map((p) => p.y));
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

  ctx.strokeStyle = "#1f9d8d";
  ctx.lineWidth = 2;
  ctx.beginPath();

  points.forEach((p, idx) => {
    const xRate = maxX === minX ? 0.5 : (p.x - minX) / (maxX - minX);
    const yRate = (p.y - minY) / yRange;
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
  ctx.fillText(`${maxY.toFixed(1)}°C`, 8, padding.top + 4);
  ctx.fillText(`${minY.toFixed(1)}°C`, 8, height - padding.bottom + 4);

  const startLabel = toLocalString(points[0].x).slice(11, 19);
  const endLabel = toLocalString(points[points.length - 1].x).slice(11, 19);
  ctx.fillText(startLabel, padding.left, height - 8);
  ctx.fillText(endLabel, width - padding.right - 50, height - 8);
}

async function fetchLatestAndRender() {
  try {
    const response = await fetch("/api/latest-sensor-data");
    const data = await response.json();

    const temperature = data.dht22?.temperature;
    temperatureEl.textContent = Number.isFinite(Number(temperature))
      ? Number(temperature).toFixed(1)
      : "--";

    lastUpdateEl.textContent = toLocalString(data.timestamp);
    updateOnlineStatus(data.timestamp);
  } catch (error) {
    console.error("讀取最新資料失敗:", error);
  }
}

async function fetchHistoryAndRender() {
  try {
    const response = await fetch("/api/history?hours=4");
    const data = await response.json();
    drawTemperatureChart(data.items || []);
  } catch (error) {
    console.error("讀取歷史資料失敗:", error);
    drawTemperatureChart([]);
  }
}

async function refresh() {
  await Promise.all([fetchLatestAndRender(), fetchHistoryAndRender()]);
}

refresh();
setInterval(fetchLatestAndRender, 2000);
setInterval(fetchHistoryAndRender, 10000);
