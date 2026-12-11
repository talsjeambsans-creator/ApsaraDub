import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTranslationSystemInstruction,
  condenseTranslationPreserveMeaning,
} from "./conciseTranslation";

test("buildTranslationSystemInstruction embeds concise + preserve-meaning directives when concise", () => {
  const enPrompt = buildTranslationSystemInstruction({
    targetLangCode: "en",
    targetLangDesc: "natural expressive English",
    isKhmerTarget: false,
    genreGuide: "Palace genre",
    toneStyle: "concise",
  });
  assert.match(enPrompt, /CONCISE FAITHFUL MODE/);
  assert.match(enPrompt, /100% of the ORIGINAL MEANING/);
  assert.match(enPrompt, /"tr"/);

  const kmPrompt = buildTranslationSystemInstruction({
    targetLangCode: "km",
    targetLangDesc: "Khmer",
    isKhmerTarget: true,
    genreGuide: "Palace genre",
    toneStyle: "concise",
  });
  assert.match(kmPrompt, /CONCISE FAITHFUL MODE/);
  assert.match(kmPrompt, /"km"/);

  const naturalPrompt = buildTranslationSystemInstruction({
    targetLangCode: "en",
    targetLangDesc: "English",
    isKhmerTarget: false,
    genreGuide: "Palace genre",
    toneStyle: "natural",
  });
  assert.doesNotMatch(naturalPrompt, /CONCISE FAITHFUL MODE/);
});

test("condenseTranslationPreserveMeaning shortens verbose wrappers without losing meaning", () => {
  assert.equal(
    condenseTranslationPreserveMeaning(
      "In order to protect you, I am not afraid at this moment in time.",
      "en"
    ),
    "To protect you, I am not afraid now."
  );
  assert.equal(
    condenseTranslationPreserveMeaning(
      "Due to the fact that she is able to go, we must stay.",
      "en"
    ),
    "Because she can go, we must stay."
  );
  assert.equal(
    condenseTranslationPreserveMeaning(
      "ដោយសារតែមូលហេតុថា នៅក្នុងពេលបច្ចុប្បន្ននេះ ខ្ញុំមិនអាចថយបានទេ។",
      "km"
    ),
    "ដោយសារ ឥឡូវនេះ ខ្ញុំមិនអាចថយបានទេ។"
  );
  // Leaves negations, questions, and short lines untouched
  assert.equal(
    condenseTranslationPreserveMeaning("Why are you still here?", "en"),
    "Why are you still here?"
  );
});
