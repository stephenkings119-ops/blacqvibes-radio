import test from "node:test";
import assert from "node:assert/strict";
import {
  SNOOZE_STORAGE_KEY,
  UPDATE_SNOOZE_MS,
  checkForServiceWorkerUpdate,
  isUpdateSnoozed,
  selectWaitingWorker,
  shouldReloadAfterControllerChange,
  snoozeUpdatePrompt,
} from "./updateDetection.js";

function memoryStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
  };
}

test("a waiting worker is only an available update when an older worker still controls the page", () => {
  const waiting = { state: "waiting" };
  assert.equal(selectWaitingWorker({ waiting }, { scriptURL: "sw.js" }), waiting);
  assert.equal(selectWaitingWorker({ waiting }, null), null);
  assert.equal(selectWaitingWorker({ waiting: null }, { scriptURL: "sw.js" }), null);
  assert.equal(selectWaitingWorker(null, { scriptURL: "sw.js" }), null);
});

test("LATER snoozes the prompt and the prompt is offered again after the snooze expires", () => {
  const storage = memoryStorage();
  const now = 1000000;
  assert.equal(isUpdateSnoozed(storage, now), false);
  snoozeUpdatePrompt(storage, now);
  assert.equal(storage.getItem(SNOOZE_STORAGE_KEY), String(now + UPDATE_SNOOZE_MS));
  assert.equal(isUpdateSnoozed(storage, now + 1000), true);
  assert.equal(isUpdateSnoozed(storage, now + UPDATE_SNOOZE_MS + 1), false);
});

test("throwing storage never breaks update detection", () => {
  const storage = {
    getItem() { throw new Error("denied"); },
    setItem() { throw new Error("denied"); },
  };
  assert.equal(isUpdateSnoozed(storage, Date.now()), false);
  snoozeUpdatePrompt(storage, Date.now());
});

test("controllerchange only reloads after an explicit UPDATE NOW tap, and only once", () => {
  assert.equal(shouldReloadAfterControllerChange({ userInitiated: true, alreadyReloaded: false }), true);
  assert.equal(shouldReloadAfterControllerChange({ userInitiated: false, alreadyReloaded: false }), false);
  assert.equal(shouldReloadAfterControllerChange({ userInitiated: true, alreadyReloaded: true }), false);
});

test("offline or failing update checks fail gracefully without throwing", async () => {
  let calls = 0;
  const registration = {
    async update() { calls += 1; },
  };
  assert.equal(await checkForServiceWorkerUpdate(registration, { isOnline: false }), false);
  assert.equal(calls, 0);
  assert.equal(await checkForServiceWorkerUpdate(registration, { isOnline: true }), true);
  assert.equal(calls, 1);
  const failing = {
    async update() { throw new Error("offline"); },
  };
  assert.equal(await checkForServiceWorkerUpdate(failing, { isOnline: true }), false);
  assert.equal(await checkForServiceWorkerUpdate(null, { isOnline: true }), false);
});
