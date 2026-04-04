const express = require("express");
const path = require("path");
const fs = require("fs");
const Database = require("better-sqlite3");
const { analyzePostureFromRows, buildPostureHistory } = require("./services/postureService");

const app = express();
const PORT = 3000;

const HISTORY_RANGES = {
  "5m": { key: "5m", label: "最近 5 分鐘", minutes: 5 },
  "15m": { key: "15m", label: "最近 15 分鐘", minutes: 15 },
  "30m": { key: "30m", label: "最近 30 分鐘", minutes: 30 },
  "1h": { key: "1h", label: "最近 1 小時", minutes: 60 },
  "4h": { key: "4h", label: "最近 4 小時", minutes: 240 }
};

const HISTORY_RANGE_LIST = Object.values(HISTORY_RANGES);

app.use(express.json());
app.use(express.static("public"));

const dbFilePath = process.env.SQLITE_DB_PATH
  ? path.resolve(process.env.SQLITE_DB_PATH)
  : path.join(__dirname, "data", "esp32-history.db");

function openDatabase() {
  try {
    fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });

    const journalPath = `${dbFilePath}-journal`;
    if (fs.existsSync(journalPath)) {
      try {
        fs.unlinkSync(journalPath);
      } catch (error) {
        console.warn(`Could not remove stale journal file: ${error.message}`);
      }
    }

    const fileDb = new Database(dbFilePath);
    fileDb.pragma("journal_mode = WAL");
    return { db: fileDb, location: dbFilePath };
  } catch (error) {
    console.warn(
      `SQLite file DB unavailable, fallback to in-memory DB: ${error.message}`
    );
    return { db: new Database(":memory:"), location: ":memory:" };
  }
}

let { db, location: dbLocation } = openDatabase();

const createSensorHistoryTableSQL = `
  CREATE TABLE IF NOT EXISTS sensor_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    temperature REAL,
    humidity REAL,
    ax REAL,
    ay REAL,
    az REAL,
    gx REAL,
    gy REAL,
    gz REAL
  )
`;

try {
  db.exec(createSensorHistoryTableSQL);
} catch (error) {
  if (dbLocation !== ":memory:") {
    console.warn(
      `SQLite file DB init failed, fallback to in-memory DB: ${error.message}`
    );
    db = new Database(":memory:");
    dbLocation = ":memory:";
    db.exec(createSensorHistoryTableSQL);
  } else {
    throw error;
  }
}

const insertSensorHistoryStmt = db.prepare(`
  INSERT INTO sensor_history (
    timestamp,
    temperature,
    humidity,
    ax,
    ay,
    az,
    gx,
    gy,
    gz
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const pruneOldHistoryStmt = db.prepare(`
  DELETE FROM sensor_history
  WHERE datetime(timestamp) < datetime('now', '-72 hours')
`);

const getHistoryByOffsetStmt = db.prepare(`
  SELECT
    timestamp,
    temperature,
    humidity,
    ax,
    ay,
    az,
    gx,
    gy,
    gz
  FROM sensor_history
  WHERE datetime(timestamp) >= datetime('now', ?)
  ORDER BY datetime(timestamp) ASC
`);

const getRecentSensorRowsStmt = db.prepare(`
  SELECT
    timestamp,
    temperature,
    humidity,
    ax,
    ay,
    az,
    gx,
    gy,
    gz
  FROM sensor_history
  ORDER BY datetime(timestamp) DESC
  LIMIT ?
`);

function rowToHistoryItem(row) {
  return {
    timestamp: row.timestamp,
    dht22: {
      temperature: row.temperature,
      humidity: row.humidity
    },
    mpu6050: {
      ax: row.ax,
      ay: row.ay,
      az: row.az,
      gx: row.gx,
      gy: row.gy,
      gz: row.gz
    }
  };
}

function resolveHistoryRange(query) {
  const range = typeof query.range === "string" ? query.range.trim() : "";
  if (HISTORY_RANGES[range]) {
    return HISTORY_RANGES[range];
  }

  const rawMinutes = Number(query.minutes);
  if (Number.isFinite(rawMinutes) && rawMinutes > 0) {
    const minutes = Math.min(Math.round(rawMinutes), 72 * 60);
    return {
      key: `${minutes}m`,
      label: `最近 ${minutes} 分鐘`,
      minutes
    };
  }

  const rawHours = Number(query.hours);
  if (Number.isFinite(rawHours) && rawHours > 0) {
    const minutes = Math.min(Math.round(rawHours * 60), 72 * 60);
    return {
      key: `${rawHours}h`,
      label: `最近 ${rawHours} 小時`,
      minutes
    };
  }

  return HISTORY_RANGES["4h"];
}

function toOffsetByMinutes(minutes) {
  const safeMinutes = Math.max(1, Math.min(Number(minutes) || 240, 72 * 60));
  return `-${safeMinutes} minutes`;
}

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
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.get("/debug", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "debug.html"));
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

  insertSensorHistoryStmt.run(
    latestSensorData.timestamp,
    latestSensorData.dht22.temperature,
    latestSensorData.dht22.humidity,
    latestSensorData.mpu6050.ax,
    latestSensorData.mpu6050.ay,
    latestSensorData.mpu6050.az,
    latestSensorData.mpu6050.gx,
    latestSensorData.mpu6050.gy,
    latestSensorData.mpu6050.gz
  );
  pruneOldHistoryStmt.run();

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

app.get("/api/history/ranges", (req, res) => {
  res.json({
    defaultRange: "4h",
    ranges: HISTORY_RANGE_LIST
  });
});

app.get("/api/history", (req, res) => {
  const resolved = resolveHistoryRange(req.query);
  const rows = getHistoryByOffsetStmt.all(toOffsetByMinutes(resolved.minutes));
  const items = rows.map(rowToHistoryItem);

  res.json({
    range: resolved.key,
    label: resolved.label,
    minutes: resolved.minutes,
    count: items.length,
    items
  });
});

app.get("/api/posture/current", (req, res) => {
  const requestedWindow = Number(req.query.window);
  const windowSize = Number.isFinite(requestedWindow)
    ? Math.max(4, Math.min(Math.round(requestedWindow), 60))
    : 12;

  const rows = getRecentSensorRowsStmt.all(windowSize).reverse();
  const result = analyzePostureFromRows(rows);

  res.json(result);
});

app.get("/api/posture/history", (req, res) => {
  const resolved = resolveHistoryRange(req.query);
  const rows = getHistoryByOffsetStmt.all(toOffsetByMinutes(resolved.minutes));
  const items = buildPostureHistory(rows, {
    windowSize: 8,
    stride: 3,
    maxPoints: 80
  });

  res.json({
    range: resolved.key,
    label: resolved.label,
    minutes: resolved.minutes,
    count: items.length,
    items
  });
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
  console.log(`SQLite DB: ${dbLocation}`);
});
