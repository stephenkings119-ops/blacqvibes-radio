import test from "node:test";
import assert from "node:assert/strict";
import { selectBarLevels, smoothLevels } from "./visualizerBars.js";

test("silence produces zero levels for every bar", () => {
  assert.deepEqual(selectBarLevels(new Uint8Array(1024), 8), [0, 0, 0, 0, 0, 0, 0, 0]);
});

test("full-scale signal produces full levels", () => {
  const levels = selectBarLevels(new Uint8Array(1024).fill(255), 16);
  assert.equal(levels.length, 16);
  assert.ok(levels.every((level) => level === 1));
});

test("higher bars read higher frequency bins", () => {
  const data = new Uint8Array(1024);
  data[737] = 255;
  const levels = selectBarLevels(data, 32);
  assert.equal(levels[0], 0);
  assert.ok(Math.max(...levels) === 1);
  assert.ok(levels.slice(-4).some((level) => level === 1));
});

test("empty or missing data is handled gracefully", () => {
  assert.deepEqual(selectBarLevels([], 4), [0, 0, 0, 0]);
  assert.deepEqual(selectBarLevels(null, 3), [0, 0, 0]);
});

test("smoothing attacks faster than it releases", () => {
  const rising = smoothLevels([0], [1])[0];
  const falling = smoothLevels([1], [0])[0];
  assert.ok(rising > 0.5);
  assert.ok(falling > 0.5 && falling < 1);
  assert.ok(rising > 1 - falling);
});
