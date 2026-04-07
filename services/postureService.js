const POSTURE_LABELS = {
  lying_supine: "仰躺",
  prone: "趴著",
  upright: "站 / 坐 / 側躺",
  moving: "移動中",
  unknown: "判定中"
};

const ACCEL_RAW_LSB_PER_G = 16384;
const GRAVITY_M_S2 = 9.80665;
const GYRO_RAW_LSB_PER_DPS = 131;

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

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

function detectAccelScale(rows) {
  const magnitudes = rows
    .map((row) => magnitude(row.ax, row.ay, row.az))
    .filter(Number.isFinite);

  const med = median(magnitudes);

  if (med > 2000) {
    return {
      factor: ACCEL_RAW_LSB_PER_G,
      unit: "raw_lsb_per_g"
    };
  }

  if (med > 4) {
    return {
      factor: GRAVITY_M_S2,
      unit: "m_s2_to_g"
    };
  }

  return {
    factor: 1,
    unit: "g"
  };
}

function detectGyroScale(rows, accelScaleUnit) {
  if (accelScaleUnit === "raw_lsb_per_g") {
    return {
      factor: GYRO_RAW_LSB_PER_DPS,
      unit: "raw_lsb_per_dps"
    };
  }

  const axisAbsMedians = [
    median(rows.map((row) => Math.abs(row.gx)).filter(Number.isFinite)),
    median(rows.map((row) => Math.abs(row.gy)).filter(Number.isFinite)),
    median(rows.map((row) => Math.abs(row.gz)).filter(Number.isFinite))
  ];

  const medAbsAxis = median(axisAbsMedians);

  if (medAbsAxis > 50) {
    return {
      factor: GYRO_RAW_LSB_PER_DPS,
      unit: "raw_lsb_per_dps"
    };
  }

  return {
    factor: 1,
    unit: "dps_or_raw_compatible"
  };
}

function normalizeRows(rows) {
  if (!Array.isArray(rows)) {
    return {
      samples: [],
      scaleInfo: {
        accelFactor: 1,
        accelUnit: "g",
        gyroFactor: 1,
        gyroUnit: "dps_or_raw_compatible"
      }
    };
  }

  const parsedRows = rows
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

  if (!parsedRows.length) {
    return {
      samples: [],
      scaleInfo: {
        accelFactor: 1,
        accelUnit: "g",
        gyroFactor: 1,
        gyroUnit: "dps_or_raw_compatible"
      }
    };
  }

  const accelScale = detectAccelScale(parsedRows);
  const gyroScale = detectGyroScale(parsedRows, accelScale.unit);

  const samples = parsedRows.map((row) => ({
    timestamp: row.timestamp,
    ax: row.ax / accelScale.factor,
    ay: row.ay / accelScale.factor,
    az: row.az / accelScale.factor,
    gx: row.gx / gyroScale.factor,
    gy: row.gy / gyroScale.factor,
    gz: row.gz / gyroScale.factor
  }));

  return {
    samples,
    scaleInfo: {
      accelFactor: accelScale.factor,
      accelUnit: accelScale.unit,
      gyroFactor: gyroScale.factor,
      gyroUnit: gyroScale.unit
    }
  };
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

function classifyStaticPosture(avgAx, avgAy, avgAz) {
  const absAxes = [
    { axis: "ax", value: Math.abs(avgAx), signed: avgAx },
    { axis: "ay", value: Math.abs(avgAy), signed: avgAy },
    { axis: "az", value: Math.abs(avgAz), signed: avgAz }
  ].sort((a, b) => b.value - a.value);

  const top = absAxes[0];
  const second = absAxes[1];
  const topValue = top.value;
  const dominanceGap = top.value - second.value;
  const gravityMag = magnitude(avgAx, avgAy, avgAz);

  // Unknown is rare fallback only when gravity direction is too weak.
  if (gravityMag < 0.28 || topValue < 0.24) {
    return {
      posture: "unknown",
      reason: "low_gravity_alignment",
      topAxis: top.axis,
      topValue,
      dominanceGap
    };
  }

  // Primary classification by Z axis.
  if (avgAz >= 0.52) {
    return { posture: "lying_supine", reason: "classified_z_supine", topAxis: top.axis, topValue, dominanceGap };
  }
  if (avgAz <= -0.52) {
    return { posture: "prone", reason: "classified_z_prone", topAxis: top.axis, topValue, dominanceGap };
  }

  // Borderline Z still keeps semantic intent of supine/prone.
  if (avgAz >= 0.44) {
    return { posture: "lying_supine", reason: "near_supine_threshold", topAxis: top.axis, topValue, dominanceGap };
  }
  if (avgAz <= -0.44) {
    return { posture: "prone", reason: "near_prone_threshold", topAxis: top.axis, topValue, dominanceGap };
  }

  // Everything else defaults to upright (standing/sitting/side-lying/other non-supine/non-prone).
  return { posture: "upright", reason: "default_non_z_pose", topAxis: top.axis, topValue, dominanceGap };
}

function postureConfidence(classification, motionScore) {
  if (classification.posture === "unknown") {
    const unknownBase = 0.32 + Math.min(0.12, Math.max(0, classification.topValue - 0.24) * 0.2);
    const unknownPenalty = clamp((motionScore - 0.6) * 0.15, 0, 0.1);
    return clamp(unknownBase - unknownPenalty, 0.18, 0.48);
  }

  const axisStrength = clamp((classification.topValue - 0.28) / 0.62, 0, 1);
  const gapStrength = clamp((classification.dominanceGap - 0.01) / 0.5, 0, 1);
  const base = 0.58 + axisStrength * 0.24 + gapStrength * 0.12;
  const motionPenalty = clamp((motionScore - 0.45) / 1.15, 0, 1) * 0.32;

  return clamp(base - motionPenalty, 0.3, 0.96);
}

function analyzePostureFromRows(rows) {
  const { samples, scaleInfo } = normalizeRows(rows);

  if (samples.length < 4) {
    return buildResult("unknown", 0.2, false, samples.length, samples.at(-1)?.timestamp, {
      reason: "insufficient_data",
      topAxis: null,
      topValue: 0,
      dominanceGap: 0,
      pitch: 0,
      roll: 0,
      avgAx: 0,
      avgAy: 0,
      avgAz: 0,
      avgGyro: 0,
      peakGyro: 0,
      accelStd: 0,
      gyroStd: 0,
      ...scaleInfo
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

  const pitch = Math.atan2(-avgAx, Math.sqrt(avgAy ** 2 + avgAz ** 2)) * (180 / Math.PI);
  const roll = Math.atan2(avgAy, avgAz) * (180 / Math.PI);

  const classification = classifyStaticPosture(avgAx, avgAy, avgAz);

  const motionScore = Math.max(avgGyro / 38, peakGyro / 110, gyroStd / 22, accelStd / 0.52);
  const strongMotionScore = Math.max(avgGyro / 56, peakGyro / 160, gyroStd / 30, accelStd / 0.72);

  const veryStrongMotion = strongMotionScore >= 1.1;
  if (veryStrongMotion) {
    const movingConfidence = clamp(0.62 + (strongMotionScore - 1.1) * 0.22, 0.62, 0.95);
    return buildResult("moving", movingConfidence, false, samples.length, samples.at(-1)?.timestamp, {
      reason: "moving_detected",
      topAxis: classification.topAxis || null,
      topValue: round(classification.topValue || 0),
      dominanceGap: round(classification.dominanceGap || 0),
      pitch: round(pitch, 2),
      roll: round(roll, 2),
      avgAx: round(avgAx),
      avgAy: round(avgAy),
      avgAz: round(avgAz),
      avgGyro: round(avgGyro),
      peakGyro: round(peakGyro),
      accelStd: round(accelStd),
      gyroStd: round(gyroStd),
      ...scaleInfo
    });
  }

  const confidence = postureConfidence(classification, motionScore);
  const stable = motionScore < 1.02;

  return buildResult(
    classification.posture,
    confidence,
    stable,
    samples.length,
    samples.at(-1)?.timestamp,
    {
      reason: classification.reason || "classified",
      topAxis: classification.topAxis || null,
      topValue: round(classification.topValue || 0),
      dominanceGap: round(classification.dominanceGap || 0),
      pitch: round(pitch, 2),
      roll: round(roll, 2),
      avgAx: round(avgAx),
      avgAy: round(avgAy),
      avgAz: round(avgAz),
      avgGyro: round(avgGyro),
      peakGyro: round(peakGyro),
      accelStd: round(accelStd),
      gyroStd: round(gyroStd),
      ...scaleInfo
    }
  );
}

function buildPostureHistory(rows, options = {}) {
  const { samples } = normalizeRows(rows);
  if (!samples.length) return [];

  const windowSize = Math.max(4, Number(options.windowSize) || 8);
  const stride = Math.max(1, Number(options.stride) || 4);
  const maxPoints = Math.max(10, Number(options.maxPoints) || 60);

  const output = [];

  for (let index = 0; index < samples.length; index += stride) {
    const start = Math.max(0, index - windowSize + 1);
    const windowRows = samples.slice(start, index + 1);

    if (windowRows.length < 4) continue;

    const result = analyzePostureFromRows(windowRows);
    output.push({
      timestamp: samples[index].timestamp,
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
