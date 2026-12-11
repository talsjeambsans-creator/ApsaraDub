import assert from "node:assert/strict";
import test from "node:test";
import { createPlaybackClock } from "./playbackClock.ts";

test("createPlaybackClock notifies subscribers immediately and on updates without duplicates after unsubscribe", () => {
  const clock = createPlaybackClock(1.25);
  assert.equal(clock.getTime(), 1.25);

  const seen: number[] = [];
  const unsubscribe = clock.subscribe((t) => {
    seen.push(t);
  });
  assert.deepEqual(seen, [1.25]);

  clock.setTime(2.5);
  clock.setTime(4.0);
  assert.equal(clock.getTime(), 4.0);
  assert.deepEqual(seen, [1.25, 2.5, 4.0]);

  unsubscribe();
  clock.setTime(9.5);
  assert.equal(clock.getTime(), 9.5);
  assert.deepEqual(seen, [1.25, 2.5, 4.0]);
});
