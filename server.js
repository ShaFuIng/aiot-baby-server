const express = require("express");

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static("public"));

// ESP32 最新感測資料
let latestSensorData = {
  mpu6050: {
    ax: null,
    ay: null,
    az: null,
    gx: null,
    gy: null,
    gz: null
  },
  dht22: {
    temperature: null,
    humidity: null
  },
  timestamp: null
};

// ESP32 最新系統狀態
let latestSystemStatus = {
  level: "info",
  message: "system init",
  wifiConnected: null,
  httpFailCount: 0,
  dhtFailCount: 0,
  lastSendSuccessMs: 0,
  freeHeap: null,
  restartReason: null,
  ip: null,
  timestamp: null
};

// 最近一次收到感測資料的時間
let lastSensorDataReceivedAt = Date.now();

app.get("/", (req, res) => {
  res.send("ESP32 本地伺服器運作中");
});

app.post("/api/sensor-data", (req, res) => {
  const data = req.body;

  console.log("\n========== 收到感測資料 ==========");
  console.log(JSON.stringify(data, null, 2));
  console.log("=========================================");

  latestSensorData = {
    mpu6050: {
      ax: data.mpu6050?.ax ?? null,
      ay: data.mpu6050?.ay ?? null,
      az: data.mpu6050?.az ?? null,
      gx: data.mpu6050?.gx ?? null,
      gy: data.mpu6050?.gy ?? null,
      gz: data.mpu6050?.gz ?? null
    },
    dht22: {
      temperature: data.dht22?.temperature ?? null,
      humidity: data.dht22?.humidity ?? null
    },
    timestamp: new Date().toISOString()
  };

  lastSensorDataReceivedAt = Date.now();

  res.json({
    success: true,
    message: "感測資料接收成功",
    latestSensorData
  });
});

app.get("/api/latest-sensor-data", (req, res) => {
  res.json(latestSensorData);
});

app.post("/api/system-status", (req, res) => {
  const data = req.body;

  latestSystemStatus = {
    level: data.level ?? "info",
    message: data.message ?? "",
    wifiConnected: data.wifiConnected ?? null,
    httpFailCount: data.httpFailCount ?? 0,
    dhtFailCount: data.dhtFailCount ?? 0,
    lastSendSuccessMs: data.lastSendSuccessMs ?? 0,
    freeHeap: data.freeHeap ?? null,
    restartReason: data.restartReason ?? null,
    ip: data.ip ?? null,
    timestamp: new Date().toISOString()
  };

  console.log("\n========== 收到系統狀態 ==========");
  console.log("level           :", latestSystemStatus.level);
  console.log("message         :", latestSystemStatus.message);
  console.log("wifiConnected   :", latestSystemStatus.wifiConnected);
  console.log("httpFailCount   :", latestSystemStatus.httpFailCount);
  console.log("dhtFailCount    :", latestSystemStatus.dhtFailCount);
  console.log("lastSendSuccess :", latestSystemStatus.lastSendSuccessMs);
  console.log("freeHeap        :", latestSystemStatus.freeHeap);
  console.log("restartReason   :", latestSystemStatus.restartReason);
  console.log("ip              :", latestSystemStatus.ip);
  console.log("timestamp       :", latestSystemStatus.timestamp);
  console.log("===========================================");

  res.json({
    success: true,
    message: "system status received",
    latestSystemStatus
  });
});

app.get("/api/latest-system-status", (req, res) => {
  res.json(latestSystemStatus);
});

// 超過 10 秒未收到感測資料時輸出警告
setInterval(() => {
  const now = Date.now();
  const diff = now - lastSensorDataReceivedAt;

  if (diff > 10000) {
    console.log("\n********** 警告 **********");
    console.log(`已 ${diff} ms 未收到 sensor-data`);
    console.log("ESP32 可能離線、重啟，或 HTTP 傳送失敗");
    console.log("*****************************");
  }
}, 5000);

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on port ${PORT}`);
});
