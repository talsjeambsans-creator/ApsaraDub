import test from "node:test";
import assert from "node:assert/strict";
import { APSARA_BASE_VOICES } from "../data/apsaraCatalog.ts";
import {
  APSARA_23_ACOUSTIC_PROFILES,
  analyzePcm16kAcoustics,
  buildAcousticClonePlan,
  hasAudibleWavSignal,
  lookupBuiltinApsara23Profile,
  normalizeWavVoiceClarity,
  type PcmAcousticStats,
} from "./apsaraAcousticProfile.ts";

const SAMPLE_FEMALE_SRC: PcmAcousticStats = {
  name: "GoogleTranslateKM",
  gender: "female",
  f0Hz: 230,
  centroidHz: 525,
  sylRate: 6.65,
  relDb: [0.2, 11.6, 12.5, 6.9, 0.5, -7.2, -24.2],
  voicedFrames: 42,
};

test("APSARA_23_ACOUSTIC_PROFILES covers all 23 base voices accurately", () => {
  assert.equal(APSARA_BASE_VOICES.length, 23);
  for (const voice of APSARA_BASE_VOICES) {
    const profile = lookupBuiltinApsara23Profile(voice.name);
    assert.ok(profile, `Missing measured profile for ${voice.name}`);
    assert.equal(profile.gender, voice.gender);
    assert.equal(profile.f0Hz, voice.pitchHz);
    assert.equal(profile.relDb.length, 7);
  }
  assert.equal(Object.keys(APSARA_23_ACOUSTIC_PROFILES).length, 23);
});

test("buildAcousticClonePlan produces distinct male/female pitch, formant, and EQ curves", () => {
  const james = buildAcousticClonePlan({
    source: SAMPLE_FEMALE_SRC,
    target: APSARA_23_ACOUSTIC_PROFILES.James,
  });
  const dara = buildAcousticClonePlan({
    source: SAMPLE_FEMALE_SRC,
    target: APSARA_23_ACOUSTIC_PROFILES.Dara,
  });
  const sota = buildAcousticClonePlan({
    source: SAMPLE_FEMALE_SRC,
    target: APSARA_23_ACOUSTIC_PROFILES.Sota,
  });
  const mey = buildAcousticClonePlan({
    source: SAMPLE_FEMALE_SRC,
    target: APSARA_23_ACOUSTIC_PROFILES.Mey,
  });

  assert.equal(james.targetF0Hz, 91);
  assert.equal(dara.targetF0Hz, 151);
  assert.equal(sota.targetF0Hz, 188);
  assert.equal(mey.targetF0Hz, 229);

  assert.ok(james.formantFactor < 0.9, "Male formant should lengthen vocal tract");
  assert.ok(dara.formantFactor < 0.95 && dara.formantFactor > james.formantFactor);
  assert.ok(mey.formantFactor > sota.formantFactor, "Bright Mey should have shorter tract than warm Sota");

  assert.notEqual(
    sota.eqEntries.join(";"),
    mey.eqEntries.join(";"),
    "Sota and Mey should produce distinct spectral EQ envelopes"
  );
  assert.match(james.ffmpegFilterGraph, /rubberband=/);
  assert.match(james.ffmpegFilterGraph, /firequalizer=/);
});

test("ageGroup and emotion modulate F0 and filter chain safely", () => {
  const child = buildAcousticClonePlan({
    source: SAMPLE_FEMALE_SRC,
    target: APSARA_23_ACOUSTIC_PROFILES.Nita,
    ageGroup: "child",
    emotion: "happy_laugh",
  });
  const senior = buildAcousticClonePlan({
    source: SAMPLE_FEMALE_SRC,
    target: APSARA_23_ACOUSTIC_PROFILES.Arun,
    ageGroup: "senior",
    emotion: "sad_tearful",
  });

  assert.ok(child.targetF0Hz > 260);
  assert.ok(child.formantFactor > 1.05);
  assert.ok(senior.targetF0Hz < 110);
  assert.match(senior.ffmpegFilterGraph, /lowpass=f=5400/);
  assert.match(senior.ffmpegFilterGraph, /highpass=f=75/);
});

test("analyzePcm16kAcoustics estimates pitch accurately on harmonic test signal", () => {
  const sr = 16000;
  const f0 = 140;
  const buf = new Float32Array(sr); // 1 second
  for (let i = 0; i < buf.length; i++) {
    const t = i / sr;
    buf[i] =
      0.35 * Math.sin(2 * Math.PI * f0 * t) +
      0.22 * Math.sin(2 * Math.PI * 2 * f0 * t) +
      0.12 * Math.sin(2 * Math.PI * 3 * f0 * t);
  }
  const stats = analyzePcm16kAcoustics(buf, "male", "Test140");
  assert.ok(
    Math.abs(stats.f0Hz - f0) <= 4,
    `Expected ~${f0}Hz, got ${stats.f0Hz}Hz`
  );
  assert.ok(stats.voicedFrames > 20);
});

function makeTest16kWav(samples: Float32Array, sampleRate = 16000): Buffer {
  const dataBytes = samples.length * 2;
  const out = Buffer.alloc(44 + dataBytes);
  out.write("RIFF", 0, "ascii");
  out.writeUInt32LE(36 + dataBytes, 4);
  out.write("WAVE", 8, "ascii");
  out.write("fmt ", 12, "ascii");
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(sampleRate, 24);
  out.writeUInt32LE(sampleRate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36, "ascii");
  out.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    out.writeInt16LE(
      clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767),
      44 + i * 2
    );
  }
  return out;
}

test("hasAudibleWavSignal distinguishes silent vs audible PCM WAV buffers", () => {
  const silent = makeTest16kWav(new Float32Array(4000));
  assert.equal(hasAudibleWavSignal(silent), false);

  const quietVoice = new Float32Array(4000);
  for (let i = 0; i < quietVoice.length; i++) {
    quietVoice[i] = 0.04 * Math.sin((2 * Math.PI * 190 * i) / 16000);
  }
  const audible = makeTest16kWav(quietVoice);
  assert.equal(hasAudibleWavSignal(audible), true);
});

test("normalizeWavVoiceClarity boosts quiet voice clearly without clipping", () => {
  const samples = new Float32Array(8000);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = 0.05 * Math.sin((2 * Math.PI * 210 * i) / 16000);
  }
  const quietWav = makeTest16kWav(samples);
  const boostedWav = normalizeWavVoiceClarity(quietWav);

  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.abs(boostedWav.readInt16LE(44 + i * 2) / 32768);
    sumSq += s * s;
    if (s > peak) peak = s;
  }
  const rms = Math.sqrt(sumSq / samples.length);
  assert.ok(rms > 0.16 && rms < 0.3, `Expected strong clear RMS ~0.21, got ${rms.toFixed(3)}`);
  assert.ok(peak <= 0.95, `Expected no clipping, got peak ${peak.toFixed(3)}`);
});
