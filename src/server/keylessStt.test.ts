import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeWavWindowAcoustics,
  clusterSpeakersFromWindows,
  detectVadWindows,
  inferAcousticSpeakerTraits,
  splitTextByWordsLimit,
  type RawVadWindow,
} from "./keylessStt";

function synthesizeHarmonicTone(
  f0Hz: number,
  durationSec: number,
  sampleRate = 16000,
  amp = 0.25
): Float32Array {
  const n = Math.floor(durationSec * sampleRate);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    // Fundamental + 2nd + 3rd harmonic so autocorrelation & lowBandRatio behave naturally
    const env = Math.min(1, Math.min(i / 400, (n - i) / 400));
    out[i] =
      amp *
      env *
      (0.65 * Math.sin(2 * Math.PI * f0Hz * t) +
        0.25 * Math.sin(2 * Math.PI * f0Hz * 2 * t) +
        0.1 * Math.sin(2 * Math.PI * f0Hz * 3 * t));
  }
  return out;
}

function concatAudioParts(parts: Float32Array[]): Float32Array {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const merged = new Float32Array(total);
  let off = 0;
  for (const p of parts) {
    merged.set(p, off);
    off += p.length;
  }
  return merged;
}

test("detectVadWindows separates rapid male -> female turns across 0.36s pause and continuous pitch jump", () => {
  const rate = 16000;
  // Rapid turn test: Male 115Hz (1.4s) -> 0.36s silence -> Female 220Hz (1.4s)
  const audio = concatAudioParts([
    synthesizeHarmonicTone(115, 1.4, rate),
    new Float32Array(Math.floor(0.36 * rate)),
    synthesizeHarmonicTone(220, 1.4, rate),
  ]);
  const windows = detectVadWindows(audio, rate);
  assert.equal(windows.length, 2, `Expected 2 distinct speaker windows, got ${windows.length}`);
  assert.ok(windows[0].medianPitchHz > 95 && windows[0].medianPitchHz < 135);
  assert.ok(windows[1].medianPitchHz > 195 && windows[1].medianPitchHz < 245);

  const clustered = clusterSpeakersFromWindows(windows, true, false);
  assert.equal(clustered.speakers.length, 2);
  assert.equal(clustered.assignments[0].gender, "male");
  assert.equal(clustered.assignments[1].gender, "female");
});

test("clusterSpeakersFromWindows keeps expressive same-speaker lines together and separates male/female", () => {
  const windows: RawVadWindow[] = [
    { startSec: 0, endSec: 2, rms: 0.2, medianPitchHz: 112, zcr: 0.03, lowBandRatio: 0.8 },
    { startSec: 2.5, endSec: 4.5, rms: 0.2, medianPitchHz: 222, zcr: 0.09, lowBandRatio: 0.45 },
    { startSec: 5.0, endSec: 7.0, rms: 0.2, medianPitchHz: 124, zcr: 0.034, lowBandRatio: 0.78 },
  ];
  const { assignments, speakers } = clusterSpeakersFromWindows(windows, true, false);
  assert.equal(speakers.length, 2);
  assert.equal(assignments[0].id, assignments[2].id);
  assert.notEqual(assignments[0].id, assignments[1].id);
  assert.equal(assignments[0].gender, "male");
  assert.equal(assignments[1].gender, "female");
});

test("splitTextByWordsLimit splits Khmer sentences and long clauses without breaking clusters", () => {
  const mixed =
    "សួស្តីព្រះអង្គ។ ថ្ងៃនេះមានព័ត៌មានសំខាន់ណាស់ស្តីពីកិច្ចការរាជការប្រចាំខែដែលត្រូវរាយការណ៍ភ្លាម។";
  const parts = splitTextByWordsLimit(mixed, 0, 8, 8);
  assert.ok(parts.length >= 2);
  assert.equal(parts[0].text, "សួស្តីព្រះអង្គ។");
  for (const p of parts) {
    assert.ok(!/^[\u17B6-\u17D3\u17DD]/.test(p.text), `Broken Khmer cluster: ${p.text}`);
    assert.ok(p.endSec > p.startSec);
  }
});

test("inferAcousticSpeakerTraits and clusterSpeakersFromWindows classify male/female/senior/child accurately", () => {
  const windows: RawVadWindow[] = [
    // Elderly man: low pitch + jitter/slow cadence
    {
      startSec: 0,
      endSec: 2,
      rms: 0.18,
      medianPitchHz: 94,
      zcr: 0.028,
      lowBandRatio: 0.84,
      spectralCentroidHz: 290,
      pitchJitterRatio: 0.062,
      speechCadence: 4.8,
    },
    // Elderly woman: lower pitch ~156 Hz with tremor/slow cadence and lighter lowBand (must NOT misclassify as adult man)
    {
      startSec: 2.3,
      endSec: 4.3,
      rms: 0.16,
      medianPitchHz: 156,
      zcr: 0.082,
      lowBandRatio: 0.56,
      spectralCentroidHz: 460,
      pitchJitterRatio: 0.064,
      speechCadence: 5.1,
    },
    // Young boy: high pitch ~260 Hz with slightly warmer lowBand and lower centroid than child girl
    {
      startSec: 4.6,
      endSec: 6.2,
      rms: 0.2,
      medianPitchHz: 260,
      zcr: 0.088,
      lowBandRatio: 0.58,
      spectralCentroidHz: 495,
      pitchJitterRatio: 0.015,
      speechCadence: 7.4,
    },
    // Young girl: high pitch ~305 Hz + bright spectral centroid
    {
      startSec: 6.5,
      endSec: 8.1,
      rms: 0.21,
      medianPitchHz: 305,
      zcr: 0.125,
      lowBandRatio: 0.36,
      spectralCentroidHz: 670,
      pitchJitterRatio: 0.014,
      speechCadence: 7.9,
    },
  ];

  const t0 = inferAcousticSpeakerTraits(windows[0]);
  const t1 = inferAcousticSpeakerTraits(windows[1]);
  const t2 = inferAcousticSpeakerTraits(windows[2]);
  const t3 = inferAcousticSpeakerTraits(windows[3]);

  assert.equal(t0.gender, "male");
  assert.equal(t0.ageGroup, "senior");
  assert.equal(t1.gender, "female");
  assert.equal(t1.ageGroup, "senior");
  assert.equal(t2.gender, "male");
  assert.equal(t2.ageGroup, "child");
  assert.equal(t3.gender, "female");
  assert.equal(t3.ageGroup, "child");

  const clustered = clusterSpeakersFromWindows(windows, true, false);
  assert.equal(clustered.speakers.length, 4);
  assert.equal(clustered.speakers[0].name, "លោកតា ១");
  assert.equal(clustered.speakers[1].name, "លោកយាយ ១");
  assert.equal(clustered.speakers[2].name, "ក្មេងប្រុស ១");
  assert.equal(clustered.speakers[3].name, "ក្មេងស្រី ១");
});

test("analyzeWavWindowAcoustics decodes PCM WAV buffers and classifies pitch/age traits", () => {
  const rate = 16000;
  const pcm = synthesizeHarmonicTone(295, 1.2, rate, 0.3);
  const dataBytes = pcm.length * 2;
  const wav = Buffer.alloc(44 + dataBytes);
  wav.write("RIFF", 0, "ascii");
  wav.writeUInt32LE(36 + dataBytes, 4);
  wav.write("WAVE", 8, "ascii");
  wav.write("fmt ", 12, "ascii");
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // Mono
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36, "ascii");
  wav.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < pcm.length; i++) {
    wav.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(pcm[i] * 32767))), 44 + i * 2);
  }

  const res = analyzeWavWindowAcoustics(wav, 0, 1.2);
  assert.ok(res);
  assert.equal(res!.ageGroup, "child");
  assert.ok(res!.medianPitchHz > 275 && res!.medianPitchHz < 315);
});

