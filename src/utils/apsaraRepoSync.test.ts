import test from "node:test";
import assert from "node:assert/strict";
import { APSARA_VOICES, VOICE_PRESETS } from "../data/apsaraCatalog.ts";
import {
  APSARA_PRIMARY_RAW_BASE,
  APSARA_LEGACY_SAMPLES_RAW_BASE,
  APSARA_REPO_SLUG,
  APSARA_REPO_URL,
  buildApsaraAssetCandidateUrls,
  mergeSyncedVoicePresets,
  mergeSyncedVoicesWithCatalog,
  pickGeminiPrebuiltVoice,
  sanitizeApsaraAssetFilename,
  validateLocalVoxBridgeUrl,
} from "./apsaraRepoSync.ts";

test("repository constants point to teyvote-cloud/Khmer-Text-to-Speech.git", () => {
  assert.equal(
    APSARA_REPO_URL,
    "https://github.com/teyvote-cloud/Khmer-Text-to-Speech.git"
  );
  assert.equal(APSARA_REPO_SLUG, "teyvote-cloud/Khmer-Text-to-Speech");
  assert.equal(
    APSARA_PRIMARY_RAW_BASE,
    "https://raw.githubusercontent.com/teyvote-cloud/Khmer-Text-to-Speech/main"
  );
});

test("buildApsaraAssetCandidateUrls prioritizes Khmer-Text-to-Speech and keeps fallback", () => {
  const aistudioUrls = buildApsaraAssetCandidateUrls("aistudio", "Sophon_784c3ae1.wav?v=1");
  assert.equal(aistudioUrls.length, 2);
  assert.equal(
    aistudioUrls[0],
    `${APSARA_PRIMARY_RAW_BASE}/public/assets/aistudio/Sophon_784c3ae1.wav`
  );
  assert.equal(
    aistudioUrls[1],
    `${APSARA_LEGACY_SAMPLES_RAW_BASE}/public/assets/aistudio/Sophon_784c3ae1.wav`
  );

  const sampleUrls = buildApsaraAssetCandidateUrls("samples", "Ta Keo.wav");
  assert.equal(
    sampleUrls[0],
    `${APSARA_PRIMARY_RAW_BASE}/public/assets/samples/Ta%20Keo.wav`
  );
  assert.equal(
    sampleUrls[1],
    `${APSARA_LEGACY_SAMPLES_RAW_BASE}/public/assets/samples/Ta%20Keo.wav`
  );
});

test("sanitizeApsaraAssetFilename rejects empty or traversal names", () => {
  assert.equal(sanitizeApsaraAssetFilename("/assets/aistudio/Maly.mp3?t=123"), "Maly.mp3");
  assert.throws(() => sanitizeApsaraAssetFilename(".."));
  assert.throws(() => sanitizeApsaraAssetFilename(""));
});

test("pickGeminiPrebuiltVoice matches Khmer-Text-to-Speech preset mapping", () => {
  assert.equal(pickGeminiPrebuiltVoice("male", "short_reel"), "Puck");
  assert.equal(pickGeminiPrebuiltVoice("male", "news_anchor"), "Fenrir");
  assert.equal(pickGeminiPrebuiltVoice("male", "storyteller"), "Charon");
  assert.equal(pickGeminiPrebuiltVoice("female", "storyteller"), "Zephyr");
  assert.equal(pickGeminiPrebuiltVoice("female", "teacher"), "Kore");
});

test("validateLocalVoxBridgeUrl accepts localhost only and blocks external SSRF hosts", () => {
  assert.equal(validateLocalVoxBridgeUrl("http://127.0.0.1:8765/"), "http://127.0.0.1:8765");
  assert.equal(validateLocalVoxBridgeUrl("http://localhost:8765"), "http://localhost:8765");
  assert.equal(validateLocalVoxBridgeUrl("http://169.254.169.254/latest"), null);
  assert.equal(validateLocalVoxBridgeUrl("https://evil.example.com/tts"), null);
});

test("mergeSyncedVoicesWithCatalog preserves all 23 voices and merges updates + new voices", () => {
  assert.equal(APSARA_VOICES.length, 23);

  const res = mergeSyncedVoicesWithCatalog(APSARA_VOICES, [
    {
      id: "91",
      name: "Maly",
      language: "Khmer",
      gender: "female",
      category: "Standard",
      format: "mp3",
      filePath: "Maly.mp3",
      refText: "អត្ថបទគំរូថ្មីពី Khmer-Text-to-Speech",
    },
    {
      id: "999",
      name: "KosalTest",
      language: "Khmer",
      gender: "male",
      category: "Standard",
      format: "mp3",
      filePath: "KosalTest.mp3",
      refText: "សួស្តី កុសល",
      recommendedPreset: "news_anchor",
    },
  ]);

  assert.equal(res.updatedCount, 1);
  assert.equal(res.addedCount, 1);
  assert.equal(res.voices.length, 24);
  assert.equal(res.voices.find((v) => v.id === "91")?.refText, "អត្ថបទគំរូថ្មីពី Khmer-Text-to-Speech");
  assert.equal(res.voices.find((v) => v.id === "999")?.sampleUrl, "/assets/aistudio/KosalTest.mp3");
});

test("mergeSyncedVoicePresets updates preset parameters cleanly", () => {
  const merged = mergeSyncedVoicePresets(VOICE_PRESETS, {
    storyteller: {
      style: "Warm synced storyteller tone",
      cfg_value: 2.2,
      inference_timesteps: 12,
    },
  });
  assert.equal(merged.storyteller.style, "Warm synced storyteller tone");
  assert.equal(merged.storyteller.cfg_value, 2.2);
  assert.equal(merged.storyteller.inference_timesteps, 12);
  assert.equal(merged.news_anchor.style, VOICE_PRESETS.news_anchor.style);
});
