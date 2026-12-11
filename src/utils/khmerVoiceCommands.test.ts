import assert from "node:assert/strict";
import test from "node:test";
import {
  appendKhmerSegment,
  countKhmerWordsAndChars,
  polishKhmerDeterministic,
  processKhmerVoiceText,
  stripStrayThaiFromKhmer,
} from "./khmerVoiceCommands";

test("stripStrayThaiFromKhmer removes Thai script while preserving Khmer", () => {
  assert.equal(stripStrayThaiFromKhmer("សួស្តី สวัสดี កម្ពុជា"), "សួស្តី កម្ពុជា");
  assert.equal(stripStrayThaiFromKhmer("សួស្តីកម្ពុជា"), "សួស្តីកម្ពុជា");
});

test("processKhmerVoiceText handles voice punctuation and undo commands", () => {
  assert.deepEqual(processKhmerVoiceText("សញ្ញាខណ្ឌ", true), {
    action: "insert",
    text: "។",
  });
  assert.deepEqual(processKhmerVoiceText("លុបប្រយោគចុងក្រោយ", true), {
    action: "undo",
    text: "",
  });
  assert.deepEqual(processKhmerVoiceText("សួស្តី ខណ្ឌ", true), {
    action: "insert",
    text: "សួស្តី។",
  });
  assert.deepEqual(processKhmerVoiceText("សញ្ញាខណ្ឌ", false), {
    action: "insert",
    text: "សញ្ញាខណ្ឌ",
  });
});

test("appendKhmerSegment joins punctuation tightly and spaces phrases", () => {
  assert.equal(appendKhmerSegment("សួស្តី", "។", true), "សួស្តី។");
  assert.equal(appendKhmerSegment("សួស្តី", "កម្ពុជា", true), "សួស្តី កម្ពុជា");
  assert.equal(appendKhmerSegment("សួស្តី\n", "កម្ពុជា", true), "សួស្តី\nកម្ពុជា");
});

test("polishKhmerDeterministic normalizes CJK punctuation and spacing", () => {
  assert.equal(
    polishKhmerDeterministic("សួស្តី ，កម្ពុជា 。សុខសប្បាយទេ ？"),
    "សួស្តី, កម្ពុជា។ សុខសប្បាយទេ?"
  );
  assert.ok(countKhmerWordsAndChars("សួស្តី កម្ពុជា").words >= 2);
});
