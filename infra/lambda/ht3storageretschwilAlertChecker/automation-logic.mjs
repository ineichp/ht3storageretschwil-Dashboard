export function getDehumidifierAutomationDecision({
  humidity,
  targetHumidity,
  isRunning,
  automationActive,
  hysteresisPercent = 1
}) {
  const stopHumidity = targetHumidity - hysteresisPercent;
  const shouldRun = isRunning === true && automationActive === true
    ? humidity > stopHumidity
    : humidity > targetHumidity;

  return { targetHumidity, stopHumidity, shouldRun };
}

export function getDehumidifierFailureAlert({
  humidity,
  targetHumidity,
  isRunning,
  automationActive,
  automationActiveSince,
  nowMs = Date.now(),
  graceMs = 60_000
}) {
  const automationStartedAt = Date.parse(automationActiveSince || "");
  if (
    !Number.isFinite(humidity) ||
    !Number.isFinite(targetHumidity) ||
    humidity <= targetHumidity ||
    automationActive !== true ||
    isRunning !== false ||
    !Number.isFinite(automationStartedAt) ||
    nowMs - automationStartedAt < graceMs
  ) {
    return null;
  }

  return {
    signature: "dehumidifier-not-running",
    line: `Dehumidifier not running: ${humidity} % > ${targetHumidity} %`
  };
}

export function getMeasurementAlertCycle({
  temperature,
  humidity,
  thresholds,
  previousActiveSignatures = [],
  hysteresisPercent = 1
}) {
  const previous = new Set(previousActiveSignatures);
  const alerts = [];
  const activeAlerts = [];

  if (Number.isFinite(temperature)) {
    if (temperature > thresholds.maxTemperature) {
      const line = `Temperature too high: ${temperature} °C > ${thresholds.maxTemperature} °C`;
      alerts.push(line);
      activeAlerts.push({ signature: "temperature-high", line });
    }

    if (temperature < thresholds.minTemperature) {
      const line = `Temperature too low: ${temperature} °C < ${thresholds.minTemperature} °C`;
      alerts.push(line);
      activeAlerts.push({ signature: "temperature-low", line });
    }
  }

  if (Number.isFinite(humidity)) {
    const stopHumidity = thresholds.maxHumidity - hysteresisPercent;
    if (humidity > thresholds.maxHumidity) {
      const line = `Humidity too high: ${humidity} % > ${thresholds.maxHumidity} %`;
      alerts.push(line);
      activeAlerts.push({ signature: "humidity-high", line });
    } else if (humidity > stopHumidity && previous.has("humidity-high")) {
      activeAlerts.push({
        signature: "humidity-high",
        line: `Humidity automation active until ${stopHumidity} %`
      });
    }

    if (humidity < thresholds.minHumidity) {
      const line = `Humidity too low: ${humidity} % < ${thresholds.minHumidity} %`;
      alerts.push(line);
      activeAlerts.push({ signature: "humidity-low", line });
    }
  }

  const activeSignatures = activeAlerts.map(alert => alert.signature).sort();
  const newlyActiveAlerts = activeAlerts.filter(alert => !previous.has(alert.signature));

  return { alerts, activeAlerts, activeSignatures, newlyActiveAlerts };
}
