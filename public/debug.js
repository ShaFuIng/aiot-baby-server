const rawDataEl = document.getElementById("rawData");
const systemStatusEl = document.getElementById("systemStatus");
const historyRowsEl = document.getElementById("historyRows");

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
    const [rawRes, statusRes, historyRes] = await Promise.all([
      fetch("/api/latest-sensor-data"),
      fetch("/api/latest-system-status"),
      fetch("/api/history?hours=4")
    ]);

    const [rawData, statusData, historyData] = await Promise.all([
      rawRes.json(),
      statusRes.json(),
      historyRes.json()
    ]);

    renderJson(rawDataEl, rawData);
    renderJson(systemStatusEl, statusData);
    renderHistory(historyData.items || []);
  } catch (error) {
    rawDataEl.textContent = `讀取失敗: ${error.message}`;
    systemStatusEl.textContent = `讀取失敗: ${error.message}`;
    historyRowsEl.innerHTML = '<tr><td colspan="6">讀取失敗</td></tr>';
  }
}

refresh();
setInterval(refresh, 2000);
