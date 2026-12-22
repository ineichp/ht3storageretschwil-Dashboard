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

async function powerHandler(env, respond, method = "PUT") {
  let cloudCalls = 0;
  let writes = 0;
  const writeItems = [];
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
              writeItems.push(command.input);
            }
            return command instanceof GetCommand ? { Item: { output: false, apower: 7.2, updatedAt: "2026-12-20T13:23:17.447Z", cloudConnected: true } } : {};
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
  const response = await module.namespace.handler({
    requestContext: { http: { method } },
    queryStringParameters: { device: "all" },
    body: method === "PUT" ? JSON.stringify({ device: "dehumidifier", on: true }) : undefined
  });
  return { response, cloudCalls, writes, writeItems };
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

test("stale dashboard power status cannot be interpreted as a running state", () => {
  const context = dashboardContext();
  assert.equal(vm.runInContext("isCurrentCloudState({updatedAt: '2026-12-20T13:00:00Z', cloudConnected: true})", context), false);
  assert.equal(vm.runInContext("isCurrentCloudState({updatedAt: new Date().toISOString(), statusStale: true})", context), false);
  assert.equal(vm.runInContext("isCurrentCloudState({updatedAt: new Date().toISOString(), cloudConnected: true})", context), true);
});

test("cloud authorization failure returns stale status and expires only the refresh lock", async () => {
  const result = await powerHandler({
    SHELLY_CLOUD_SERVER: "https://shelly.invalid",
    SHELLY_CLOUD_AUTH_KEY: "test-only",
    SHELLY_CLOUD_DEVICE_ID: "test-plug"
  }, () => ({ ok: false, status: 401, json: async () => ({errors: {code: "UNAUTHORIZED"}}) }), "GET");
  assert.equal(result.response.statusCode, 200);
  const data = JSON.parse(result.response.body);
  assert.equal(data.power.statusStale, true);
  assert.equal(data.power.cloudConnected, false);
  assert.match(data.power.statusError, /authorization failed/);
  assert.equal(data.dehumidifier.statusStale, true);
  assert.equal(result.writes, 2);
  const release = result.writeItems[1];
  assert.equal(release.Item.configKey, "shellyCloudStatusRefreshLock");
  assert.equal(release.Item.lockUntilEpochMs, 0);
  assert.equal(release.ConditionExpression, "ownerToken = :ownerToken");
});
