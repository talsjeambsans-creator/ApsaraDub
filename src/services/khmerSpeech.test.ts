import assert from "node:assert/strict";
import test from "node:test";
import {
  createMicVadState,
  flushMicVadRemaining,
  stepMicVadFrame,
} from "./khmerSpeech";

function makeConstantFrame(amplitude: number, samples = 4096): Float32Array {
  const arr = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    arr[i] = amplitude * Math.sin((2 * Math.PI * 220 * i) / 16000);
  }
  return arr;
}

test("mic VAD keeps pre-roll onset and flushes only after a real trailing pause", () => {
  const state = createMicVadState();
  const quiet = makeConstantFrame(0.001);
  const loud = makeConstantFrame(0.08);

  // 2 quiet frames go into preRoll without opening utterance
  assert.equal(stepMicVadFrame(state, quiet, 16000).flushedChunks, null);
  assert.equal(stepMicVadFrame(state, quiet, 16000).flushedChunks, null);
  assert.equal(state.active, false);
  assert.equal(state.preRoll.length, 2);

  // Speech starts -> preRoll is prepended automatically
  assert.equal(stepMicVadFrame(state, loud, 16000).flushedChunks, null);
  assert.equal(state.active, true);
  assert.equal(state.utteranceChunks.length, 3);

  // Second speech frame keeps accumulating
  assert.equal(stepMicVadFrame(state, loud, 16000).flushedChunks, null);

  // Brief 1-2 quiet frames do NOT cut mid-word
  assert.equal(stepMicVadFrame(state, quiet, 16000).flushedChunks, null);
  assert.equal(stepMicVadFrame(state, quiet, 16000).flushedChunks, null);
  assert.equal(state.active, true);

  // 3rd consecutive quiet frame (~768ms pause) flushes complete utterance with pre-roll
  const pauseFlush = stepMicVadFrame(state, quiet, 16000);
  assert.equal(pauseFlush.reason, "pause");
  assert.ok(pauseFlush.flushedChunks);
  assert.equal(pauseFlush.flushedChunks!.length, 7);
  assert.equal(state.active, false);
});

test("mic VAD enforces max duration and flushes remaining audio on manual stop", () => {
  const state = createMicVadState();
  const loud = makeConstantFrame(0.08, 4096);

  // With 0.9s maxUtteranceSec and 4096 samples (~0.256s/frame), 4 frames exceed 0.9s
  let maxFlushed: Float32Array[] | null = null;
  for (let i = 0; i < 5; i++) {
    const res = stepMicVadFrame(state, loud, 16000, { maxUtteranceSec: 0.9 });
    if (res.flushedChunks) {
      maxFlushed = res.flushedChunks;
      assert.equal(res.reason, "max-duration");
      break;
    }
  }
  assert.ok(maxFlushed && maxFlushed.length >= 4);

  // New speech started then user hits Stop before trailing pause
  stepMicVadFrame(state, loud, 16000);
  stepMicVadFrame(state, loud, 16000);
  const remaining = flushMicVadRemaining(state, 16000);
  assert.ok(remaining);
  assert.equal(remaining!.length, 2);
  assert.equal(state.active, false);
});
