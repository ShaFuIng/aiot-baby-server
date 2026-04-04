const POSTURE_LABELS = {
  lying_supine: "仰躺",
  prone: "趴著",
  moving: "移動中",
  unknown: "判定中"
};

function toFiniteNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function mean(values) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function stdDev(values) {
  if (values.length < 2) return 0;
  const avg = mean(values);
  const variance = values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function magnitude(x, y, z) {
  return Math.sqrt(x ** 2 + y ** 2 + z ** 2);
}

function round(value, digits = 3) {
  if (!Number.isFinite(value)) return 0;
  const base = 10 ** digits;
  return Math.round(value * base) / base;
}

function normalizeRows(rows) {
  if (!Array.isArray(rows)) return [];

  return rows
    .map((row) => ({
      timestamp: row.timestamp || null,
      ax: toFiniteNumber(row.ax),
      ay: toFiniteNumber(row.ay),
      az: toFiniteNumber(row.az),
      gx: toFiniteNumber(row.gx),
      gy: toFiniteNumber(row.gy),
      gz: toFiniteNumber(row.gz)
    }))
    .filter((row) => [row.ax, row.ay, row.az, row.gx, row.gy, row.gz].every((value) => value !== null))
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
}

function buildResult(posture, confidence, stable, samples, timestamp, metrics) {
  return {
    posture,
    postureLabel: POSTURE_LABELS[posture] || POSTURE_LABELS.unknown,
    confidence: round(clamp(confidence, 0, 0.99), 2),
    stable,
    samplesUsed: samples,
    timestamp: timestamp || new Date().toISOString(),
    metrics
  };
}

function analyzePostureFromRows(rows) {
  const samples = normalizeRows(rows);

  if (samples.length < 4) {
    return buildResult("unknown", 0.2, false, samples.length, samples.at(-1)?.timestamp, {
      reason: "insufficient_data"
    });
  }

  const accelMagnitudes = samples.map((item) => magnitude(item.ax, item.ay, item.az));
  const gyroMagnitudes = samples.map((item) => magnitude(item.gx, item.gy, item.gz));

  const avgAx = mean(samples.map((item) => item.ax));
  const avgAy = mean(samples.map((item) => item.ay));
  const avgAz = mean(samples.map((item) => item.az));
  const avgGyro = mean(gyroMagnitudes);
  const peakGyro = Math.max(...gyroMagnitudes);
  const gyroStd = stdDev(gyroMagnitudes);
  const accelStd = stdDev(accelMagnitudes);

  const movingScore = Math.max(avgGyro / 35, peakGyro / 70, gyroStd / 20);
  if (movingScore >= 1) {
    const confidence = clamp(0.58 + (movingScore - 1) * 0.18, 0.58, 0.95);
    return buildResult("moving", confidence, false, samples.length, samples.at(-1)?.timestamp, {
      avgAx: round(avgAx),
      avgAy: round(avgAy),
      avgAz: round(avgAz),
      avgGyro: round(avgGyro),
      peakGyro: round(peakGyro),
      accelStd: round(accelStd),
      gyroStd: round(gyroStd)
    });
  }

  const stable = accelStd < 0.22 && avgGyro < 18;
  if (!stable) {
    return buildResult("unknown", 0.36, false, samples.length, samples.at(-1)?.timestamp, {
      reason: "unstable_signal",
      avgAx: round(avgAx),
      avgAy: round(avgAy),
      avgAz: round(avgAz),
      avgGyro: round(avgGyro),
      accelStd: round(accelStd),
      gyroStd: round(gyroStd)
    });
  }

  const pitch = Math.atan2(-avgAx, Math.sqrt(avgAy ** 2 + avgAz ** 2)) * (180 / Math.PI);
  const absPitch = Math.abs(pitch);

  if (avgAz >= 0.35 && absPitch < 55) {
    const postureConfidence = clamp(0.62 + Math.min(0.3, (avgAz - 0.35) * 0.22), 0.62, 0.94);
    return buildResult("lying_supine", postureConfidence, true, samples.length, samples.at(-1)?.timestamp, {
      pitch: round(pitch, 2),
      avgAx: round(avgAx),
      avgAy: round(avgAy),
      avgAz: round(avgAz),
      avgGyro: round(avgGyro),
      accelStd: round(accelStd),
      gyroStd: round(gyroStd)
    });
  }

  if (avgAz <= -0.35 && absPitch < 55) {
    const postureConfidence = clamp(0.62 + Math.min(0.3, Math.abs(avgAz + 0.35) * 0.22), 0.62, 0.94);
    return buildResult("prone", postureConfidence, true, samples.length, samples.at(-1)?.timestamp, {
      pitch: round(pitch, 2),
      avgAx: round(avgAx),
      avgAy: round(avgAy),
      avgAz: round(avgAz),
      avgGyro: round(avgGyro),
      accelStd: round(accelStd),
      gyroStd: round(gyroStd)
    });
  }

  return buildResult("unknown", 0.48, true, samples.length, samples.at(-1)?.timestamp, {
    reason: "orientation_not_clear",
    pitch: round(pitch, 2),
    avgAx: round(avgAx),
    avgAy: round(avgAy),
    avgAz: round(avgAz),
    avgGyro: round(avgGyro),
    accelStd: round(accelStd),
    gyroStd: round(gyroStd)
  });
}

function buildPostureHistory(rows, options = {}) {
  const normalized = normalizeRows(rows);
  if (!normalized.length) return [];

  const windowSize = Math.max(4, Number(options.windowSize) || 8);
  const stride = Math.max(1, Number(options.stride) || 4);
  const maxPoints = Math.max(10, Number(options.maxPoints) || 60);

  const output = [];

  for (let index = 0; index < normalized.length; index += stride) {
    const start = Math.max(0, index - windowSize + 1);
    const windowRows = normalized.slice(start, index + 1);

    if (windowRows.length < 4) continue;

    const result = analyzePostureFromRows(windowRows);
    output.push({
      timestamp: normalized[index].timestamp,
      posture: result.posture,
      postureLabel: result.postureLabel,
      confidence: result.confidence,
      stable: result.stable
    });
  }

  return output.slice(-maxPoints);
}

module.exports = {
  POSTURE_LABELS,
  analyzePostureFromRows,
  buildPostureHistory
};
