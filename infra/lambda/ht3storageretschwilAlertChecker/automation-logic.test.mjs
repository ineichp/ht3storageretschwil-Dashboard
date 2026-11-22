import test from "node:test";
import assert from "node:assert/strict";
import {
  getDehumidifierAutomationDecision,
  getDehumidifierFailureAlert,
  getMeasurementAlertCycle
} from "./automation-logic.mjs";

const thresholds = {
  minTemperature: 0,
  maxTemperature: 40,
  minHumidity: 0,
  maxHumidity: 60
};

test("starts automation only above the configured maximum", () => {
  assert.equal(getDehumidifierAutomationDecision({
    humidity: 60.1,
    targetHumidity: 60,
    isRunning: false,
    automationActive: false
  }).shouldRun, true);

  assert.equal(getDehumidifierAutomationDecision({
    humidity: 60,
    targetHumidity: 60,
    isRunning: false,
    automationActive: false
  }).shouldRun, false);
});

test("keeps an automated run active until one percentage point below maximum", () => {
  assert.equal(getDehumidifierAutomationDecision({
    humidity: 59.1,
    targetHumidity: 60,
    isRunning: true,
    automationActive: true
  }).shouldRun, true);

  assert.equal(getDehumidifierAutomationDecision({
    humidity: 59,
    targetHumidity: 60,
    isRunning: true,
    automationActive: true
  }).shouldRun, false);
});

test("reports a dehumidifier failure only after automation was already active", () => {
  const nowMs = Date.parse("2026-11-22T10:01:00.000Z");
  assert.equal(getDehumidifierFailureAlert({
    humidity: 61,
    targetHumidity: 60,
    isRunning: false,
    automationActive: false,
    automationActiveSince: "2026-11-22T10:00:00.000Z",
    nowMs
  }), null);

  assert.deepEqual(getDehumidifierFailureAlert({
    humidity: 61,
    targetHumidity: 60,
    isRunning: false,
    automationActive: true,
    automationActiveSince: "2026-11-22T10:00:00.000Z",
    nowMs
  }), {
    signature: "dehumidifier-not-running",
    line: "Dehumidifier not running: 61 % > 60 %"
  });
});

test("waits one minute before reporting that the dehumidifier is not running", () => {
  const automationActiveSince = "2026-11-22T10:00:00.000Z";
  assert.equal(getDehumidifierFailureAlert({
    humidity: 61,
    targetHumidity: 60,
    isRunning: false,
    automationActive: true,
    automationActiveSince,
    nowMs: Date.parse("2026-11-22T10:00:59.999Z")
  }), null);

  assert.notEqual(getDehumidifierFailureAlert({
    humidity: 61,
    targetHumidity: 60,
    isRunning: false,
    automationActive: true,
    automationActiveSince,
    nowMs: Date.parse("2026-11-22T10:01:00.000Z")
  }), null);
});

test("does not report a dehumidifier failure while power confirms it is running", () => {
  const automationActiveSince = "2026-11-22T10:00:00.000Z";
  const nowMs = Date.parse("2026-11-22T10:01:00.000Z");
  assert.equal(getDehumidifierFailureAlert({
    humidity: 61,
    targetHumidity: 60,
    isRunning: true,
    automationActive: true,
    automationActiveSince,
    nowMs
  }), null);

  assert.equal(getDehumidifierFailureAlert({
    humidity: 60,
    targetHumidity: 60,
    isRunning: false,
    automationActive: true,
    automationActiveSince,
    nowMs
  }), null);
});

test("sends high humidity once and keeps the cycle active in the hysteresis band", () => {
  const first = getMeasurementAlertCycle({
    temperature: 20,
    humidity: 60.2,
    thresholds
  });
  assert.deepEqual(first.activeSignatures, ["humidity-high"]);
  assert.equal(first.newlyActiveAlerts.length, 1);

  const changedValue = getMeasurementAlertCycle({
    temperature: 20,
    humidity: 61,
    thresholds,
    previousActiveSignatures: first.activeSignatures
  });
  assert.equal(changedValue.newlyActiveAlerts.length, 0);

  const hysteresisBand = getMeasurementAlertCycle({
    temperature: 20,
    humidity: 59.5,
    thresholds,
    previousActiveSignatures: first.activeSignatures
  });
  assert.deepEqual(hysteresisBand.activeSignatures, ["humidity-high"]);
  assert.equal(hysteresisBand.newlyActiveAlerts.length, 0);
});

test("re-arms high humidity only after reaching the stop threshold", () => {
  const reset = getMeasurementAlertCycle({
    temperature: 20,
    humidity: 59,
    thresholds,
    previousActiveSignatures: ["humidity-high"]
  });
  assert.deepEqual(reset.activeSignatures, []);

  const nextCycle = getMeasurementAlertCycle({
    temperature: 20,
    humidity: 60.2,
    thresholds,
    previousActiveSignatures: reset.activeSignatures
  });
  assert.equal(nextCycle.newlyActiveAlerts.length, 1);
});
