const rawDataEl = document.getElementById("rawData");
const systemStatusEl = document.getElementById("systemStatus");
const postureCurrentEl = document.getElementById("postureCurrent");
const postureHistoryEl = document.getElementById("postureHistory");
const historyRowsEl = document.getElementById("historyRows");
const debugRefreshInfoEl = document.getElementById("debugRefreshInfo");

function renderJson(el, data) {
  el.textContent = JSON.stringify(data, null, 2);
}

function valueOrDash(v) {
  return v === null || v === undefined ? "--" : v;
}

function renderHistory(items) {
  if (!items.length) {
    historyRowsEl.innerHTML = '<tr><td colspan="6">尚無資料</td></tr>';
    return;
  }

  const latestItems = items.slice(-20).reverse();
  historyRowsEl.innerHTML = latestItems
    .map(
      (item) => `
        <tr>
          <td>${new Date(item.timestamp).toLocaleString()}</td>
          <td>${valueOrDash(item.dht22?.temperature)}</td>
          <td>${valueOrDash(item.dht22?.humidity)}</td>
          <td>${valueOrDash(item.mpu6050?.ax)}</td>
          <td>${valueOrDash(item.mpu6050?.ay)}</td>
          <td>${valueOrDash(item.mpu6050?.az)}</td>
        </tr>
      `
    )
    .join("");
}

async function refresh() {
  try {
    const [rawRes, statusRes, historyRes, postureCurrentRes, postureHistoryRes] = await Promise.all([
      fetch("/api/latest-sensor-data"),
      fetch("/api/latest-system-status"),
      fetch("/api/history?range=4h"),
      fetch("/api/posture/current"),
      fetch("/api/posture/history?range=4h")
    ]);

    const [rawData, statusData, historyData, postureCurrent, postureHistory] = await Promise.all([
      rawRes.json(),
      statusRes.json(),
      historyRes.json(),
      postureCurrentRes.json(),
      postureHistoryRes.json()
    ]);

    renderJson(rawDataEl, rawData);
    renderJson(systemStatusEl, statusData);
    renderJson(postureCurrentEl, postureCurrent);
    renderJson(postureHistoryEl, postureHistory);
    renderHistory(historyData.items || []);

    debugRefreshInfoEl.textContent = `最近刷新: ${new Date().toLocaleTimeString()}`;
    debugRefreshInfoEl.classList.remove("status-chip-warning");
  } catch (error) {
    const msg = `讀取失敗: ${error.message}`;
    rawDataEl.textContent = msg;
    systemStatusEl.textContent = msg;
    postureCurrentEl.textContent = msg;
    postureHistoryEl.textContent = msg;
    historyRowsEl.innerHTML = '<tr><td colspan="6">讀取失敗</td></tr>';

    debugRefreshInfoEl.textContent = "刷新失敗";
    debugRefreshInfoEl.classList.add("status-chip-warning");
  }
}

refresh();
setInterval(refresh, 2000);
