import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const frontend = readFileSync(new URL("../../app.js", import.meta.url), "utf8");
const backend = readFileSync(new URL("./storageretschwilPowerIoT/index.mjs", import.meta.url), "utf8");

function dashboardContext() {
  const context = vm.createContext({ window: { StorageRetschwilAuth: { bootstrap() {} } }, console });
  vm.runInContext(frontend, context);
  return context;
}

test("missing wattage is unknown rather than zero", () => {
  const context = dashboardContext();
  assert.equal(vm.runInContext("positivePowerWatts(null)", context), null);
  assert.equal(vm.runInContext("positivePowerWatts(-250)", context), 250);
});

test("the dashboard rejects an unsuccessful command acknowledgement", async () => {
  const context = dashboardContext();
  await assert.rejects(vm.runInContext("readControlCommand({ok: true, json: async () => ({cloudCommandSent: false})})", context), /did not confirm/);
  await assert.rejects(vm.runInContext("readControlCommand({ok: false, status: 500, json: async () => ({message: 'Shelly Cloud control is not configured for this device.'})})", context), /not configured/);
  const state = await vm.runInContext("readControlCommand({ok: true, json: async () => ({cloudCommandSent: true})})", context);
  assert.equal(state.cloudCommandSent, true);
});

async function powerHandler(env, respond, options = {}) {
  let cloudCalls = 0;
  let writes = 0;
  const items = new Map(options.items || []);
  class Command {
    constructor(input) { this.input = input; }
  }
  class GetCommand extends Command {}
  class PutCommand extends Command {}
  const context = vm.createContext({
    process: { env },
    console: { log() {}, warn() {}, error() {} },
    URL,
    fetch: async () => { cloudCalls++; return respond(); },
    setTimeout
  });
  const sdk = {
    "@aws-sdk/client-dynamodb": { DynamoDBClient: class {} },
    "@aws-sdk/lib-dynamodb": {
      DeleteCommand: Command, GetCommand, PutCommand,
      DynamoDBDocumentClient: {
        from() {
          return { send: async command => {
            if (command instanceof PutCommand) {
              writes++;
              items.set(command.input.Item.configKey, command.input.Item);
            }
            if (command instanceof GetCommand) {
              const key = command.input.Key.configKey;
              const item = items.get(key);
              return item ? { Item: item } : key === "dehumidifierAutomationSettings" ? {} : { Item: { output: false } };
            }
            return {};
          } };
        }
      }
    }
  };
  const module = new vm.SourceTextModule(backend, { context });
  await module.link(async name => {
    const exports = sdk[name];
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
    }, { context });
  });
  await module.evaluate();
  const responses = [];
  for (const event of options.events || [{
    requestContext: { http: { method: "PUT" } },
    body: JSON.stringify({ device: "dehumidifier", on: true })
  }]) {
    responses.push(await module.namespace.handler(event));
  }
  return { response: responses[0], responses, cloudCalls, writes };
}

test("missing Shelly credentials cannot falsely accept a control command", async () => {
  const result = await powerHandler({}, () => { throw new Error("unexpected fetch"); });
  assert.equal(result.response.statusCode, 500);
  assert.match(JSON.parse(result.response.body).message, /not configured/);
  assert.equal(result.cloudCalls, 0);
  assert.equal(result.writes, 0);
});

test("successful cloud acknowledgement returns 202 and records the command", async () => {
  const result = await powerHandler({
    SHELLY_CLOUD_SERVER: "https://shelly.invalid",
    SHELLY_CLOUD_AUTH_KEY: "test-only"
  }, () => ({ ok: true, json: async () => ({isok: true}) }));
  assert.equal(result.response.statusCode, 202);
  assert.equal(JSON.parse(result.response.body).cloudCommandSent, true);
  assert.equal(result.cloudCalls, 1);
  assert.equal(result.writes, 1);
});


function automationRequest(method, body) {
  return {
    requestContext: { http: { method } },
    queryStringParameters: { device: "dehumidifier-automation" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  };
}

test("automation defaults to enabled, persists both states, and never sends a Shelly command", async () => {
  const result = await powerHandler({}, () => { throw new Error("unexpected cloud call"); }, {
    events: [
      automationRequest("GET"),
      automationRequest("PUT", { enabled: false }),
      automationRequest("GET"),
      automationRequest("PUT", { enabled: true }),
      automationRequest("GET"),
      automationRequest("PUT", { enabled: "false" })
    ]
  });
  assert.deepEqual(result.responses.map(r => r.statusCode), [200, 200, 200, 200, 200, 400]);
  assert.deepEqual(result.responses.slice(0, 5).map(r => JSON.parse(r.body).enabled), [true, false, false, true, true]);
  assert.equal(result.writes, 2);
  assert.equal(result.cloudCalls, 0);
});

test("disabled automation blocks automatic toggle but permits manual device control", async () => {
  const event = automation => ({
    requestContext: { http: { method: "PUT" } },
    body: JSON.stringify({ device: "dehumidifier", on: true, automation })
  });
  const result = await powerHandler({
    SHELLY_CLOUD_SERVER: "https://shelly.invalid",
    SHELLY_CLOUD_AUTH_KEY: "test-only"
  }, () => ({ ok: true, json: async () => ({ isok: true }) }), {
    items: [["dehumidifierAutomationSettings", { enabled: false }]],
    events: [event(true), event(false)]
  });
  assert.deepEqual(result.responses.map(r => r.statusCode), [409, 202]);
  assert.equal(result.cloudCalls, 1);
});

test("dashboard icon exposes enabled, disabled, and unavailable states", () => {
  const context = dashboardContext();
  vm.runInContext(`
    const attributes = {};
    const element = { setAttribute(k, v) { attributes[k] = v; } };
    const document = { getElementById() { return element; } };
    function snapshot(enabled, saving = false) {
      dehumidifierAutomationEnabled = enabled;
      dehumidifierAutomationSaving = saving;
      renderDehumidifierAutomationToggle();
      return [element.className, element.disabled, attributes["aria-pressed"]];
    }
  `, context);
  assert.equal(JSON.stringify(vm.runInContext("snapshot(true)", context)), JSON.stringify(["automation-toggle on", false, "true"]));
  assert.equal(JSON.stringify(vm.runInContext("snapshot(false)", context)), JSON.stringify(["automation-toggle off", false, "false"]));
  assert.equal(JSON.stringify(vm.runInContext("snapshot(null)", context)), JSON.stringify(["automation-toggle unknown", true, "false"]));
  assert.equal(JSON.stringify(vm.runInContext("snapshot(true, true)", context)), JSON.stringify(["automation-toggle on", true, "true"]));
});

test("humidity checker skips switching without calling power Lambda when automation is disabled", async () => {
  const source = readFileSync(new URL("./ht3storageretschwilAlertChecker/index.mjs", import.meta.url), "utf8");
  const context = vm.createContext({ process: { env: {} }, console, Buffer });
  class Command { constructor(input) { this.input = input; } }
  const forbidden = () => { throw new Error("unexpected invocation"); };
  const sdk = {
    "@aws-sdk/client-dynamodb": { DynamoDBClient: class {} },
    "@aws-sdk/lib-dynamodb": {
      GetCommand: Command, PutCommand: Command,
      DynamoDBDocumentClient: { from: () => ({
        send: async command => {
          assert.equal(command.input.Key.configKey, "dehumidifierAutomationSettings");
          assert.equal(command.input.ConsistentRead, true);
          return { Item: { enabled: false } };
        }
      }) }
    },
    "@aws-sdk/client-lambda": { LambdaClient: class { send() { forbidden(); } }, InvokeCommand: Command },
    "@aws-sdk/client-secrets-manager": { SecretsManagerClient: class {}, GetSecretValueCommand: Command },
    "node:crypto": { createSign: forbidden },
    "./automation-logic.mjs": { getDehumidifierAutomationDecision: forbidden, getDehumidifierFailureAlert: forbidden, getMeasurementAlertCycle: forbidden }
  };
  const module = new vm.SourceTextModule(source + "\nexport { controlDehumidifierByHumidity };", { context });
  await module.link(async name => {
    const exports = sdk[name];
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
    }, { context });
  });
  await module.evaluate();
  const result = await module.namespace.controlDehumidifierByHumidity(68, { maxHumidity: 60 });
  assert.equal(result.skipped, true);
  assert.equal(result.reason, "automation disabled");
});

test("dashboard never interprets stale or disconnected power as a running state", () => {
  const context = dashboardContext();
  assert.equal(vm.runInContext("latestPowerIotState = {apower: 250, statusStale: true, updatedAt: new Date().toISOString()}; getDehumidifierPowerState()", context), null);
  assert.equal(vm.runInContext("latestPowerIotState = {apower: 250, cloudConnected: false, updatedAt: new Date().toISOString()}; getDehumidifierPowerState()", context), null);
  assert.equal(vm.runInContext("latestPowerIotState = {apower: 175, cloudConnected: true, updatedAt: new Date().toISOString()}; getDehumidifierPowerState()", context), true);
});
