import test from "node:test";
import assert from "node:assert/strict";
import type { DramaCue } from "../types/drama";
import { exportCuesToSrt } from "./audioMedia";
import { SCRIPT_TRANSLATION_LANGUAGES } from "./scriptTranslationCatalog";

test("SCRIPT_TRANSLATION_LANGUAGES includes all 11 requested languages in order", () => {
  const codes = SCRIPT_TRANSLATION_LANGUAGES.map((l) => l.code);
  assert.deepEqual(codes, [
    "km",
    "en",
    "zh",
    "ja",
    "th",
    "ko",
    "vi",
    "tl",
    "id",
    "ms",
    "hi",
  ]);
  assert.equal(SCRIPT_TRANSLATION_LANGUAGES.length, 11);
});

test("exportCuesToSrt exports active language translations with clean fallback", () => {
  const cues: DramaCue[] = [
    {
      id: "c1",
      startSec: 0,
      endSec: 2.5,
      speakerId: "s1",
      speakerName: "រាជិនី",
      chineseText: "你们都退下吧。",
      khmerText: "អ្នកទាំងអស់គ្នាថយចេញទៅ។",
      translations: {
        km: "អ្នកទាំងអស់គ្នាថយចេញទៅ។",
        en: "All of you, step back.",
        ja: "皆、下がりなさい。",
        tl: "Umalis kayong lahat.",
        id: "Kalian semua mundurlah.",
        ms: "Kamu semua berundurlah.",
        hi: "तुम सब पीछे हट जाओ।",
      },
      voiceId: "km-KH-PisethNeural",
      emotion: "angry_intense",
      breathLevel: "natural",
      preset: "storyteller",
      fitToCue: true,
    },
  ];

  assert.match(exportCuesToSrt(cues, "en"), /All of you, step back\./);
  assert.match(exportCuesToSrt(cues, "ja"), /皆、下がりなさい。/);
  assert.match(exportCuesToSrt(cues, "tl"), /Umalis kayong lahat\./);
  assert.match(exportCuesToSrt(cues, "id"), /Kalian semua mundurlah\./);
  assert.match(exportCuesToSrt(cues, "ms"), /Kamu semua berundurlah\./);
  assert.match(exportCuesToSrt(cues, "hi"), /तुम सब पीछे हट जाओ।/);
  // Missing target language falls back to Khmer text
  assert.match(exportCuesToSrt(cues, "ko"), /អ្នកទាំងអស់គ្នាថយចេញទៅ។/);
  // Bilingual includes Khmer + Chinese
  assert.match(
    exportCuesToSrt(cues, "bilingual"),
    /អ្នកទាំងអស់គ្នាថយចេញទៅ។\n你们都退下吧。/
  );
});
