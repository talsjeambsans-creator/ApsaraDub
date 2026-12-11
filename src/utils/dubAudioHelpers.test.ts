import test from "node:test";
import assert from "node:assert/strict";
import type { DramaCue } from "../types/drama.ts";
import {
  collectPendingSynthesisCues,
  cueNeedsKhmerTranslation,
  findCuesToTriggerAtTime,
  isValidSynthesizedCue,
  resolveCueTextToSpeak,
} from "./dubAudioHelpers.ts";

function makeCue(overrides: Partial<DramaCue> = {}): DramaCue {
  return {
    id: "c1",
    speakerId: "spk_1",
    speakerName: "តួអង្គ ១",
    startSec: 1.0,
    endSec: 2.5,
    chineseText: "你好吗",
    khmerText: "សួស្តី តើអ្នកសុខសប្បាយជាទេ?",
    emotion: "natural",
    breathLevel: "natural",
    voiceId: "sota",
    preset: "storyteller",
    fitToCue: true,
    ...overrides,
  };
}

test("resolveCueTextToSpeak falls back cleanly when khmerText is blank or punctuation-only", () => {
  assert.equal(
    resolveCueTextToSpeak(makeCue({ khmerText: "...", chineseText: "真的吗？" })),
    "真的吗？"
  );
  assert.equal(
    resolveCueTextToSpeak(makeCue({ khmerText: "ពិតមែនឬ?", chineseText: "真的吗？" })),
    "ពិតមែនឬ?"
  );
  assert.equal(
    resolveCueTextToSpeak(makeCue({ khmerText: "...", chineseText: "..." })),
    ""
  );
});

test("isValidSynthesizedCue rejects placeholder pause audio when cue has real text", () => {
  const validB64 = "A".repeat(400);
  const pauseCue = makeCue({
    dubAudioUrl: `data:audio/wav;base64,${validB64}`,
    dubAudioBase64: validB64,
    dubEngineUsed: "apsaravox-23-pause",
  });
  assert.equal(isValidSynthesizedCue(pauseCue), false);

  const tinyCue = makeCue({
    dubAudioUrl: "data:audio/wav;base64,AAAA",
    dubAudioBase64: "AAAA",
    dubEngineUsed: "apsaravox-23-fast",
  });
  assert.equal(isValidSynthesizedCue(tinyCue), false);

  const okCue = makeCue({
    dubAudioUrl: `data:audio/wav;base64,${validB64}`,
    dubAudioBase64: validB64,
    dubEngineUsed: "apsaravox-23-fast",
  });
  assert.equal(isValidSynthesizedCue(okCue), true);
});

test("cueNeedsKhmerTranslation detects untranslated CJK cues even with punctuation in khmerText", () => {
  assert.equal(
    cueNeedsKhmerTranslation(makeCue({ khmerText: "", chineseText: "不要走" })),
    true
  );
  assert.equal(
    cueNeedsKhmerTranslation(makeCue({ khmerText: "不要走", chineseText: "不要走" })),
    true
  );
  assert.equal(
    cueNeedsKhmerTranslation(makeCue({ khmerText: "កុំទៅអី", chineseText: "不要走" })),
    false
  );
});

test("collectPendingSynthesisCues includes silent placeholder cues for re-synthesis", () => {
  const validB64 = "A".repeat(400);
  const sig = (c: DramaCue) => `${c.khmerText}::${c.voiceId}`;
  const c1 = makeCue({
    id: "c1",
    dubAudioUrl: `data:audio/wav;base64,${validB64}`,
    dubAudioBase64: validB64,
    dubEngineUsed: "apsaravox-23-fast",
  });
  c1.lastSynthKey = sig(c1);

  const c2 = makeCue({
    id: "c2",
    dubAudioUrl: `data:audio/wav;base64,${validB64}`,
    dubAudioBase64: validB64,
    dubEngineUsed: "apsaravox-23-pause",
  });
  c2.lastSynthKey = sig(c2);

  const pending = collectPendingSynthesisCues([c1, c2], sig, false);
  assert.deepEqual(
    pending.map((c) => c.id),
    ["c2"]
  );
});

test("findCuesToTriggerAtTime catches overlapping cues and swept micro-cues without skipping", () => {
  const cues: DramaCue[] = [
    makeCue({ id: "c1", startSec: 1.0, endSec: 2.2, dubAudioUrl: "data:audio/wav;base64,x" }),
    makeCue({ id: "c2", startSec: 2.25, endSec: 2.42, dubAudioUrl: "data:audio/wav;base64,y" }), // micro-cue swept between frames
    makeCue({ id: "c3", startSec: 2.35, endSec: 3.4, dubAudioUrl: "data:audio/wav;base64,z" }), // overlaps c2/curTime
  ];
  const triggered = new Set<string>(["c1"]);
  const toPlay = findCuesToTriggerAtTime(cues, 2.22, 2.5, triggered);
  assert.deepEqual(
    toPlay.map((c) => c.id),
    ["c2", "c3"]
  );
});
