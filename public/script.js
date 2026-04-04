async function fetchLatestSensorData() {
  try {
    const response = await fetch("/api/latest-sensor-data");
    const data = await response.json();

    document.getElementById("temperature").textContent = data.dht22.temperature ?? "--";
    document.getElementById("humidity").textContent = data.dht22.humidity ?? "--";

    document.getElementById("ax").textContent = data.mpu6050.ax ?? "--";
    document.getElementById("ay").textContent = data.mpu6050.ay ?? "--";
    document.getElementById("az").textContent = data.mpu6050.az ?? "--";

    document.getElementById("gx").textContent = data.mpu6050.gx ?? "--";
    document.getElementById("gy").textContent = data.mpu6050.gy ?? "--";
    document.getElementById("gz").textContent = data.mpu6050.gz ?? "--";

    document.getElementById("timestamp").textContent = data.timestamp ?? "--";
  } catch (error) {
    console.error("讀取感測資料失敗：", error);
  }
}

fetchLatestSensorData();
setInterval(fetchLatestSensorData, 1000);
