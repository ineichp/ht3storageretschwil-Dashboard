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

async function powerHandler(env, respond) {
  let cloudCalls = 0;
  let writes = 0;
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
            if (command instanceof PutCommand) writes++;
            return command instanceof GetCommand ? { Item: { output: false } } : {};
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
    requestContext: { http: { method: "PUT" } },
    body: JSON.stringify({ device: "dehumidifier", on: true })
  });
  return { response, cloudCalls, writes };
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
