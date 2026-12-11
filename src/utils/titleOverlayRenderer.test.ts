import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_TITLE_OVERLAY_CONFIG,
  extractTitleSuggestionFromFilename,
  formatEpisodeLabel,
  isTitleOverlayVisibleAt,
  resolveTitleConfigForBatchItem,
} from "./titleOverlayHelpers";
import { getTitleAnimationClass } from "./titleOverlayRenderer";

describe("TitleOverlayConfig & Episode helpers", () => {
  it("formats zero-padded episode labels starting at ភាគទី00", () => {
    assert.equal(formatEpisodeLabel(DEFAULT_TITLE_OVERLAY_CONFIG), "ភាគទី00");
    assert.equal(
      formatEpisodeLabel({
        ...DEFAULT_TITLE_OVERLAY_CONFIG,
        episodeNumber: 1,
      }),
      "ភាគទី01"
    );
    assert.equal(
      formatEpisodeLabel({
        ...DEFAULT_TITLE_OVERLAY_CONFIG,
        episodeNumber: 15,
      }),
      "ភាគទី15"
    );
    assert.equal(
      formatEpisodeLabel({
        ...DEFAULT_TITLE_OVERLAY_CONFIG,
        episodeCustomText: "ភាគបញ្ចប់",
      }),
      "ភាគបញ្ចប់"
    );
    assert.equal(
      formatEpisodeLabel({
        ...DEFAULT_TITLE_OVERLAY_CONFIG,
        showEpisode: false,
      }),
      ""
    );
  });

  it("evaluates visibility windows for always, intro, and range modes", () => {
    const base = { ...DEFAULT_TITLE_OVERLAY_CONFIG, enabled: true };
    assert.equal(isTitleOverlayVisibleAt({ ...base, enabled: false }, 2), false);
    assert.equal(isTitleOverlayVisibleAt(base, 5), true);

    const introCfg = { ...base, timingMode: "intro" as const, introSec: 8 };
    assert.equal(isTitleOverlayVisibleAt(introCfg, 0), true);
    assert.equal(isTitleOverlayVisibleAt(introCfg, 8), true);
    assert.equal(isTitleOverlayVisibleAt(introCfg, 8.2), false);

    const rangeCfg = {
      ...base,
      timingMode: "range" as const,
      startSec: 10,
      endSec: 20,
    };
    assert.equal(isTitleOverlayVisibleAt(rangeCfg, 9.5), false);
    assert.equal(isTitleOverlayVisibleAt(rangeCfg, 15), true);
    assert.equal(isTitleOverlayVisibleAt(rangeCfg, 21), false);
  });

  it("auto-increments episode numbers across batch items when enabled", () => {
    const cfg = {
      ...DEFAULT_TITLE_OVERLAY_CONFIG,
      enabled: true,
      episodeNumber: 1,
      autoIncrementBatch: true,
    };
    assert.equal(formatEpisodeLabel(resolveTitleConfigForBatchItem(cfg, 0)), "ភាគទី01");
    assert.equal(formatEpisodeLabel(resolveTitleConfigForBatchItem(cfg, 1)), "ភាគទី02");
    assert.equal(formatEpisodeLabel(resolveTitleConfigForBatchItem(cfg, 9)), "ភាគទី10");
  });

  it("extracts title and episode number cleanly from video filenames", () => {
    const res1 = extractTitleSuggestionFromFilename("កំពូលអ្នកប្រយុទ្ធ_EP07_1080p.mp4");
    assert.equal(res1.titleText, "កំពូលអ្នកប្រយុទ្ធ");
    assert.equal(res1.episodeNumber, 7);

    const res2 = extractTitleSuggestionFromFilename("Sword_Legend_ភាគទី12.mkv");
    assert.equal(res2.titleText, "Sword Legend");
    assert.equal(res2.episodeNumber, 12);
  });

  it("maps animation styles to CSS classes", () => {
    assert.equal(getTitleAnimationClass("fade_in"), "animate-title-fade-in");
    assert.equal(getTitleAnimationClass("slide_down"), "animate-title-slide-down");
    assert.equal(getTitleAnimationClass("float"), "animate-logo-float");
    assert.equal(getTitleAnimationClass("none"), "");
  });
});
