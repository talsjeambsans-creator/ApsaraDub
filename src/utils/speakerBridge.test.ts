import assert from "node:assert/strict";
import test from "node:test";
import { APSARA_VOICES } from "../data/apsaraCatalog";
import {
  buildDramaCuesFromDictatedText,
  buildDramaCuesFromSpeakerSegments,
  buildSinglePhraseCueFromVoiceTyping,
  containsKhmerScript,
  formatSpeakerTranslationsSubtitle,
  formatSpeakerTranslationsTxt,
  splitTextIntoSubtitleCues,
  type SpeakerSegment,
} from "./speakerBridge";

test("formatSpeakerTranslationsTxt and Subtitle produce valid TXT/SRT/VTT", () => {
  const sampleSegments: SpeakerSegment[] = [
    {
      id: "seg-1",
      speakerId: "S1",
      speakerLabel: "តួអង្គប្រុស ១",
      gender: "male",
      startSec: 0,
      endSec: 3.4,
      text: "សួស្តីអ្នកទាំងអស់គ្នា។",
      translations: { en: "Hello everyone.", zh: "大家好。" },
    },
    {
      id: "seg-2",
      speakerId: "S2",
      speakerLabel: "តួអង្គស្រី ១",
      gender: "female",
      startSec: 3.5,
      endSec: 6.2,
      text: "សូមស្វាគមន៍មកកាន់កម្ពុជា។",
      translations: { en: "Welcome to Cambodia.", zh: "欢迎来到柬埔寨。" },
    },
  ];

  const plainEn = formatSpeakerTranslationsTxt(sampleSegments, {
    langView: "en",
    mode: "plain",
  });
  assert.equal(plainEn, "Hello everyone.\nWelcome to Cambodia.");

  const enSrt = formatSpeakerTranslationsSubtitle(sampleSegments, {
    format: "srt",
    langView: "en",
  });
  assert.match(enSrt, /^1\n00:00:00,000 --> 00:00:03,400\nHello everyone\./);

  const vtt = formatSpeakerTranslationsSubtitle(sampleSegments, {
    format: "vtt",
    langView: "en",
  });
  assert.match(vtt, /^WEBVTT\n\n1\n00:00:00\.000 --> 00:00:03\.400\nHello everyone\./);
});

test("buildDramaCuesFromSpeakerSegments maps male/female speakers into DramaCue[]", () => {
  const segs: SpeakerSegment[] = [
    {
      id: "s1",
      speakerId: "S1",
      speakerLabel: "តួប្រុស ១",
      gender: "male",
      startSec: 0.5,
      endSec: 3.1,
      text: "Hello king",
      translations: { km: "សូមគោរពព្រះអង្គ" },
    },
    {
      id: "s2",
      speakerId: "S2",
      speakerLabel: "តួស្រី ១",
      gender: "female",
      startSec: 3.3,
      endSec: 5.5,
      text: "Please rise",
      translations: { km: "សូមក្រោកឡើង" },
    },
  ];

  const { cues, characters } = buildDramaCuesFromSpeakerSegments(
    segs,
    APSARA_VOICES,
    "km",
    10
  );

  assert.equal(characters.length, 2);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].speakerGender, "male");
  assert.equal(cues[0].chineseText, "Hello king");
  assert.equal(cues[0].khmerText, "សូមគោរពព្រះអង្គ");
  assert.equal(cues[0].startSec, 10.5);
  assert.equal(cues[1].speakerGender, "female");
  assert.equal(cues[1].khmerText, "សូមក្រោកឡើង");
});

test("buildDramaCuesFromSpeakerSegments leaves khmerText empty for untranslated foreign text", () => {
  const segs: SpeakerSegment[] = [
    {
      id: "s1",
      speakerId: "S1",
      speakerLabel: "តួប្រុស ១",
      gender: "male",
      startSec: 0,
      endSec: 2.5,
      text: "你终于回来了。",
    },
  ];
  const { cues } = buildDramaCuesFromSpeakerSegments(segs, APSARA_VOICES, "original", 0);
  assert.equal(cues.length, 1);
  assert.equal(cues[0].chineseText, "你终于回来了。");
  assert.equal(cues[0].khmerText, "");
});

test("splitTextIntoSubtitleCues and buildDramaCuesFromDictatedText pair original and Khmer cues", () => {
  const parts = splitTextIntoSubtitleCues("សួស្តីកម្ពុជា។ សុខសប្បាយជាទេ?");
  assert.deepEqual(parts, ["សួស្តីកម្ពុជា។", "សុខសប្បាយជាទេ?"]);

  const char = {
    id: "c1",
    name: "តួស្រី ១",
    gender: "female" as const,
    roleLabel: "តួឯកស្រី",
    defaultVoiceId: "91",
    defaultEmotion: "natural" as const,
  };

  const cues = buildDramaCuesFromDictatedText(
    "សួស្តីកម្ពុជា។ សុខសប្បាយជាទេ?",
    char,
    2,
    { originalText: "你好柬埔寨。你好吗？" }
  );
  assert.equal(cues.length, 2);
  assert.equal(cues[0].startSec, 2);
  assert.equal(cues[0].chineseText, "你好柬埔寨。");
  assert.equal(cues[0].khmerText, "សួស្តីកម្ពុជា។");
  assert.equal(cues[1].chineseText, "你好吗？");
  assert.equal(cues[1].khmerText, "សុខសប្បាយជាទេ?");
  assert.ok(cues[1].startSec > cues[0].endSec);
});

test("buildSinglePhraseCueFromVoiceTyping appends sequential phrase cue cleanly", () => {
  assert.equal(containsKhmerScript("សួស្តី"), true);
  assert.equal(containsKhmerScript("你好"), false);

  const char = {
    id: "c1",
    name: "តួស្រី ១",
    gender: "female" as const,
    roleLabel: "តួឯកស្រី",
    defaultVoiceId: "91",
    defaultEmotion: "natural" as const,
  };

  const first = buildSinglePhraseCueFromVoiceTyping({
    originalText: "请进吧。",
    khmerText: "សូមអញ្ជើញចូល។",
    defaultChar: char,
    existingCues: [],
  });
  assert.ok(first);
  assert.equal(first.startSec, 0);
  assert.equal(first.chineseText, "请进吧。");
  assert.equal(first.khmerText, "សូមអញ្ជើញចូល។");

  const second = buildSinglePhraseCueFromVoiceTyping({
    originalText: "How are you?",
    khmerText: "",
    defaultChar: char,
    existingCues: [first],
  });
  assert.ok(second);
  assert.ok(second.startSec > first.endSec);
  assert.equal(second.chineseText, "How are you?");
  assert.equal(second.khmerText, "");

  const zhOnlyCues = buildDramaCuesFromDictatedText("", char, 0, {
    originalText: "陛下，请听臣一言！我们不能再等了。",
    idPrefix: "vt_zh",
  });
  assert.equal(zhOnlyCues.length, 2);
  assert.equal(zhOnlyCues[0].chineseText, "陛下，请听臣一言！");
  assert.equal(zhOnlyCues[0].khmerText, "");
  assert.equal(zhOnlyCues[1].chineseText, "我们不能再等了。");
  assert.equal(zhOnlyCues[1].khmerText, "");
});

test("splitTextIntoSubtitleCues splits long unspaced Khmer & Chinese clauses without corrupting Khmer clusters", () => {
  const longKhmer =
    "សូមស្វាគមន៍បងប្អូនទាំងអស់គ្នាដែលបានចូលរួមទស្សនាខ្សែភាពយន្តភាគបុរាណដ៏ល្បីល្បាញប្រចាំឆ្នាំនេះជាមួយនឹងសំឡេងបញ្ចូលភាសាខ្មែរដ៏ពិរោះរណ្តំចិត្ត។";
  const kmParts = splitTextIntoSubtitleCues(longKhmer);
  assert.ok(kmParts.length >= 2, `Expected >= 2 chunks, got ${kmParts.length}`);
  assert.equal(kmParts.join(""), longKhmer);
  for (const part of kmParts) {
    assert.ok(part.length <= 96, `Khmer chunk too long: ${part.length}`);
    // Never start a split chunk with a combining Khmer sign, vowel, or coeng virama (\u17D2)
    assert.ok(!/^[\u17B6-\u17D3\u17DD]/.test(part), `Broken Khmer cluster start in: ${part}`);
  }

  const longZh =
    "皇上请息怒，这件事臣早就已经派人去彻查清楚了，绝对不会让任何奸细混入皇宫之中，请皇上放心。";
  const zhParts = splitTextIntoSubtitleCues(longZh);
  assert.ok(zhParts.length >= 2);
  for (const part of zhParts) {
    assert.ok(part.length <= 58, `Chinese chunk too long: ${part.length}`);
  }
});

test("buildDramaCuesFromDictatedText aligns mismatched original and Khmer sentence counts without blank trailing cues", () => {
  const char = {
    id: "c1",
    name: "តួប្រុស ១",
    gender: "male" as const,
    roleLabel: "សំឡេងប្រុស",
    defaultVoiceId: "2",
    defaultEmotion: "natural" as const,
  };
  const cues = buildDramaCuesFromDictatedText(
    "សួស្តីព្រះអង្គ តើទ្រង់សុខសប្បាយជាទេ? ថ្ងៃនេះអាកាសធាតុល្អណាស់។",
    char,
    0,
    {
      originalText: "陛下你好。你今天好吗？今天天气真好。",
    }
  );
  assert.equal(cues.length, 2);
  assert.ok(cues[0].chineseText.includes("陛下你好"));
  assert.ok(cues[0].khmerText.includes("សួស្តី"));
  assert.ok(cues[1].chineseText.includes("今天天气真好"));
  assert.ok(cues[1].khmerText.includes("អាកាសធាតុ"));
});

test("buildDramaCuesFromSpeakerSegments merges unknown gender into same speakerId and sub-splits long turns", () => {
  const segs: SpeakerSegment[] = [
    {
      id: "seg-a",
      speakerId: "S1",
      speakerLabel: "តួអង្គប្រុស ១",
      gender: "male",
      startSec: 0,
      endSec: 11.5,
      text: "我们必须立刻出发。不能再耽误时间了！前方危险重重，大家小心。",
      translations: {
        km: "យើងត្រូវចេញដំណើរភ្លាម។ មិនអាចពន្យារពេលទៀតបានទេ! ខាងមុខមានគ្រោះថ្នាក់ច្រើន សូមប្រុងប្រយ័ត្ន។",
      },
    },
    {
      id: "seg-b",
      speakerId: "S1",
      speakerLabel: "",
      gender: "unknown",
      startSec: 12,
      endSec: 14,
      text: "明白。",
      translations: { km: "យល់ហើយ។" },
    },
  ];
  const { cues, characters } = buildDramaCuesFromSpeakerSegments(
    segs,
    APSARA_VOICES,
    "km",
    0
  );
  assert.equal(characters.length, 1, "Same speakerId should stay 1 character");
  assert.equal(characters[0].gender, "male");
  assert.ok(cues.length >= 3, "Long multi-sentence turn should be split into phrase cues");
  assert.ok(cues.every((c) => c.speakerId === characters[0].id));
  assert.ok(cues[cues.length - 1].startSec >= 12);
});

test("buildDramaCuesFromSpeakerSegments preserves senior, child, and teen ageGroup and selects age-matched voices", () => {
  const segs: SpeakerSegment[] = [
    {
      id: "seg-elder-m",
      speakerId: "S1",
      speakerLabel: "លោកតា ១",
      gender: "male",
      ageGroup: "senior",
      startSec: 0,
      endSec: 2.4,
      text: "កូនចៅមកជុំគ្នាហើយឬនៅ?",
      translations: { km: "កូនចៅមកជុំគ្នាហើយឬនៅ?" },
    },
    {
      id: "seg-elder-f",
      speakerId: "S2",
      speakerLabel: "លោកយាយ ១",
      gender: "female",
      ageGroup: "senior",
      startSec: 2.6,
      endSec: 4.8,
      text: "ចៅតូចនៅខាងក្រៅ។",
      translations: { km: "ចៅតូចនៅខាងក្រៅ។" },
    },
    {
      id: "seg-boy",
      speakerId: "S3",
      speakerLabel: "ក្មេងប្រុស ១",
      gender: "male",
      ageGroup: "child",
      startSec: 5.0,
      endSec: 6.5,
      text: "លោកតា! ខ្ញុំមកដល់ហើយ!",
      translations: { km: "លោកតា! ខ្ញុំមកដល់ហើយ!" },
    },
    {
      id: "seg-girl",
      speakerId: "S4",
      speakerLabel: "ក្មេងស្រី ១",
      gender: "female",
      ageGroup: "child",
      startSec: 6.7,
      endSec: 8.2,
      text: "សួស្តីលោកយាយ!",
      translations: { km: "សួស្តីលោកយាយ!" },
    },
  ];

  const { cues, characters } = buildDramaCuesFromSpeakerSegments(
    segs,
    APSARA_VOICES,
    "km",
    0
  );

  assert.equal(characters.length, 4);
  assert.equal(characters[0].ageGroup, "senior");
  assert.equal(characters[0].gender, "male");
  assert.ok(["89", "95", "16989"].includes(characters[0].defaultVoiceId));
  assert.equal(cues[0].speakerAgeGroup, "senior");

  assert.equal(characters[1].ageGroup, "senior");
  assert.equal(characters[1].gender, "female");
  assert.ok(["85", "16987", "90"].includes(characters[1].defaultVoiceId));
  assert.equal(cues[1].speakerAgeGroup, "senior");

  assert.equal(characters[2].ageGroup, "child");
  assert.equal(characters[2].gender, "male");
  assert.ok(["16985", "86", "87"].includes(characters[2].defaultVoiceId));
  assert.equal(cues[2].speakerAgeGroup, "child");

  assert.equal(characters[3].ageGroup, "child");
  assert.equal(characters[3].gender, "female");
  assert.ok(["12966", "40", "91"].includes(characters[3].defaultVoiceId));
  assert.equal(cues[3].speakerAgeGroup, "child");

  const txtOut = formatSpeakerTranslationsTxt(segs, {
    langView: "km",
    mode: "timestamped",
  });
  assert.match(txtOut, /លោកតា ១ \(ប្រុស · ចាស់\)/);
  assert.match(txtOut, /ក្មេងស្រី ១ \(ស្រី · ក្មេង\)/);
});

