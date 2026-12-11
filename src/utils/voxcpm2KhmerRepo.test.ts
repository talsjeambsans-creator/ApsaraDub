import test from "node:test";
import assert from "node:assert/strict";
import { VOICE_PRESETS } from "../data/apsaraCatalog.ts";
import {
  VOXCPM2_KHMER_DEFAULT_MODEL,
  VOXCPM2_KHMER_MODELS,
  VOXCPM2_KHMER_RAW_BASE,
  VOXCPM2_KHMER_REPO_FILES,
  VOXCPM2_KHMER_REPO_SLUG,
  VOXCPM2_KHMER_REPO_URL,
  buildVoxCpm2PromptText,
  buildVoxCpm2RawFileUrl,
  concatenateWavBuffersWithPause,
  isSupportedVoxCpm2Model,
  mergeVoxCpm2KhmerPresets,
  parseVoxCpm2KhmerScriptMeta,
  resolveVoxCpm2StyleParams,
  sanitizeVoxCpm2RepoFilePath,
  splitKhmerSentences,
} from "./voxcpm2KhmerRepo.ts";

function makeTestPcmWav(sampleRate: number, samples: number[]): Buffer {
  const pcmBytes = samples.length * 2;
  const buf = Buffer.alloc(44 + pcmBytes);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + pcmBytes, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(pcmBytes, 40);
  samples.forEach((v, idx) => buf.writeInt16LE(v, 44 + idx * 2));
  return buf;
}

test("repository constants point exclusively to chomroeun123/voxcpm2-khmer-tts-.git", () => {
  assert.equal(
    VOXCPM2_KHMER_REPO_URL,
    "https://github.com/chomroeun123/voxcpm2-khmer-tts-.git"
  );
  assert.equal(VOXCPM2_KHMER_REPO_SLUG, "chomroeun123/voxcpm2-khmer-tts-");
  assert.equal(
    VOXCPM2_KHMER_RAW_BASE,
    "https://raw.githubusercontent.com/chomroeun123/voxcpm2-khmer-tts-/main"
  );
  assert.equal(VOXCPM2_KHMER_DEFAULT_MODEL, "openbmb/VoxCPM2");
  assert.equal(VOXCPM2_KHMER_MODELS.length, 2);
  assert.equal(isSupportedVoxCpm2Model("ravuthz/VoxCPM2-khmer"), true);
  assert.equal(isSupportedVoxCpm2Model("unknown/model"), false);
});

test("sanitizeVoxCpm2RepoFilePath enforces strict allowlist and blocks traversal", () => {
  assert.equal(
    sanitizeVoxCpm2RepoFilePath("/scripts/khmer_tts.py"),
    "scripts/khmer_tts.py"
  );
  assert.equal(
    sanitizeVoxCpm2RepoFilePath("resources/voice_presets.json"),
    "resources/voice_presets.json"
  );
  assert.equal(sanitizeVoxCpm2RepoFilePath("../server.ts"), null);
  assert.equal(sanitizeVoxCpm2RepoFilePath("scripts/../../etc/passwd"), null);
  assert.equal(sanitizeVoxCpm2RepoFilePath("unknown.txt"), null);
  assert.equal(
    buildVoxCpm2RawFileUrl(VOXCPM2_KHMER_REPO_FILES[1]),
    `${VOXCPM2_KHMER_RAW_BASE}/resources/voice_presets.json`
  );
});

test("splitKhmerSentences chunks Khmer sentences respecting maxChars boundaries", () => {
  const short = "សួស្តីអ្នកទាំងអស់គ្នា។ ថ្ងៃនេះអាកាសធាតុល្អណាស់!";
  assert.deepEqual(splitKhmerSentences(short, 180), [
    "សួស្តីអ្នកទាំងអស់គ្នា។ ថ្ងៃនេះអាកាសធាតុល្អណាស់!",
  ]);

  const multi =
    "សួស្តីអ្នកទាំងអស់គ្នា។ នេះជាការសាកល្បងទីមួយ។ នេះជាការសាកល្បងទីពីរដែលវែងជាងមុនបន្តិច! តើយើងអាចបំបែកវាបានត្រឹមត្រូវឬទេ?";
  const chunks = splitKhmerSentences(multi, 55);
  assert.ok(chunks.length >= 2);
  for (const c of chunks) {
    assert.ok(c.length <= 55, `Chunk exceeded 55 chars: ${c}`);
  }
});

test("buildVoxCpm2PromptText prepends style tag without duplicating", () => {
  assert.equal(
    buildVoxCpm2PromptText("សួស្តី!", "Warm Khmer voice"),
    "(Warm Khmer voice) សួស្តី!"
  );
  assert.equal(
    buildVoxCpm2PromptText("(Already styled) សួស្តី!", "Warm Khmer voice"),
    "(Already styled) សួស្តី!"
  );
  assert.equal(buildVoxCpm2PromptText("សួស្តី!", ""), "សួស្តី!");
});

test("resolveVoxCpm2StyleParams merges synced voice_presets.json with overrides", () => {
  const resolved = resolveVoxCpm2StyleParams(undefined, "storyteller", null, null, null);
  assert.equal(resolved.cfgValue, 2.2);
  assert.equal(resolved.inferenceTimesteps, 12);
  assert.match(resolved.style || "", /Warm, expressive/);

  const overridden = resolveVoxCpm2StyleParams(
    undefined,
    "teacher",
    "Custom dramatic voice",
    2.45,
    18
  );
  assert.equal(overridden.style, "Custom dramatic voice");
  assert.equal(overridden.cfgValue, 2.45);
  assert.equal(overridden.inferenceTimesteps, 18);
});

test("mergeVoxCpm2KhmerPresets updates presets from voxcpm2-khmer-tts", () => {
  const merged = mergeVoxCpm2KhmerPresets(VOICE_PRESETS, {
    storyteller: {
      style: "Warm, expressive, gentle storytelling voice",
      cfg_value: 2.2,
      inference_timesteps: 12,
    },
  });
  assert.equal(
    merged.storyteller.style,
    "Warm, expressive, gentle storytelling voice"
  );
  assert.equal(merged.storyteller.cfg_value, 2.2);
  assert.equal(merged.storyteller.inference_timesteps, 12);
});

test("parseVoxCpm2KhmerScriptMeta extracts defaults from scripts/khmer_tts.py", () => {
  const meta = parseVoxCpm2KhmerScriptMeta(`
DEFAULT_MODEL = "openbmb/VoxCPM2"
parser.add_argument("--style")
parser.add_argument("--reference-wav")
parser.add_argument("--prompt-wav")
parser.add_argument("--max-chars", type=int, default=180)
parser.add_argument("--sentence-pause-ms", type=int, default=180)
  `);
  assert.equal(meta.defaultModel, "openbmb/VoxCPM2");
  assert.equal(meta.maxChars, 180);
  assert.equal(meta.sentencePauseMs, 180);
  assert.equal(meta.supportsVoiceDesign, true);
  assert.equal(meta.supportsZeroShotClone, true);
  assert.equal(meta.supportsContinuationClone, true);
});

test("concatenateWavBuffersWithPause merges WAV buffers with exact pause padding", () => {
  const w1 = makeTestPcmWav(1000, [100, 200]);
  const w2 = makeTestPcmWav(1000, [300, 400]);
  const combined = concatenateWavBuffersWithPause([w1, w2], 100); // 100ms @ 1000Hz = 100 zero samples = 200 bytes
  assert.equal(combined.toString("ascii", 0, 4), "RIFF");
  assert.equal(combined.readUInt32LE(40), 4 + 200 + 4);
  assert.equal(combined.readInt16LE(44), 100);
  assert.equal(combined.readInt16LE(44 + 4), 0);
  assert.equal(combined.readInt16LE(44 + 4 + 200), 300);
});
