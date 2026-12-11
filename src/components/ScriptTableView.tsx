import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Download,
  Languages,
  Loader2,
  Lock,
  Mic,
  Play,
  Plus,
  Search,
  Upload,
  Volume2,
} from "lucide-react";
import { APSARA_VOICES, EMOTION_MODES, type ApsaraVoice } from "../data/apsaraCatalog";
import {
  SCRIPT_TRANSLATION_LANGUAGES,
  type CharacterProfile,
  type DramaCue,
  type ScriptTranslationLangCode,
} from "../types/drama";
import { exportCuesToSrt, formatTimecode } from "../utils/audioMedia";
import { saveDownloadedFile } from "../utils/downloadFolder";

interface ScriptTableViewProps {
  cues: DramaCue[];
  characters: CharacterProfile[];
  voices?: ApsaraVoice[];
  isBatchTranslating: boolean;
  isBatchSynthesizing: boolean;
  allowKhmerTranslation?: boolean;
  onUpdateCue: (id: string, patch: Partial<DramaCue>) => void;
  onSelectCueInStudio: (id: string, startSec: number) => void;
  onBatchTranslate: () => void;
  onTranslateToLanguage?: (targetLang: ScriptTranslationLangCode) => void;
  onBatchSynthesize: () => void;
  onImportSrtText: (text: string) => void;
  onAddCue: () => void;
  onOpenVoiceTyping?: () => void;
}

const SCRIPT_ACTIVE_LANG_KEY = "apsaradub_script_active_lang_v1";

export const ScriptTableView: React.FC<ScriptTableViewProps> = ({
  cues,
  characters,
  voices = APSARA_VOICES,
  isBatchTranslating,
  isBatchSynthesizing,
  allowKhmerTranslation = true,
  onUpdateCue,
  onSelectCueInStudio,
  onBatchTranslate,
  onTranslateToLanguage,
  onBatchSynthesize,
  onImportSrtText,
  onAddCue,
  onOpenVoiceTyping,
}) => {
  const [search, setSearch] = useState("");
  const [pasteSrtOpen, setPasteSrtOpen] = useState(false);
  const [srtDraft, setSrtDraft] = useState("");
  const [activeTargetLang, setActiveTargetLang] = useState<ScriptTranslationLangCode>(() => {
    try {
      const saved = localStorage.getItem(SCRIPT_ACTIVE_LANG_KEY) as ScriptTranslationLangCode | null;
      if (saved && SCRIPT_TRANSLATION_LANGUAGES.some((l) => l.code === saved)) {
        return saved;
      }
    } catch {
      // ignore
    }
    return "km";
  });

  useEffect(() => {
    try {
      localStorage.setItem(SCRIPT_ACTIVE_LANG_KEY, activeTargetLang);
    } catch {
      // ignore
    }
  }, [activeTargetLang]);

  const activeLangMeta = useMemo(
    () =>
      SCRIPT_TRANSLATION_LANGUAGES.find((l) => l.code === activeTargetLang) ||
      SCRIPT_TRANSLATION_LANGUAGES[0],
    [activeTargetLang]
  );

  const populatedLangCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const lang of SCRIPT_TRANSLATION_LANGUAGES) {
      let cCount = 0;
      for (const cue of cues) {
        const val =
          lang.code === "km"
            ? cue.khmerText.trim() || cue.translations?.km?.trim() || ""
            : cue.translations?.[lang.code]?.trim() || "";
        if (val) cCount++;
      }
      counts[lang.code] = cCount;
    }
    return counts;
  }, [cues]);

  const filtered = cues.filter((c) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    const extraTranslations = Object.values(c.translations ?? {}).join(" ").toLowerCase();
    return (
      c.chineseText.toLowerCase().includes(q) ||
      c.khmerText.toLowerCase().includes(q) ||
      c.speakerName.toLowerCase().includes(q) ||
      extraTranslations.includes(q)
    );
  });

  const handleDownloadSrt = (mode: "active" | "bilingual") => {
    const srtMode = mode === "bilingual" ? "bilingual" : activeTargetLang;
    const content = exportCuesToSrt(cues, srtMode);
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const filename =
      mode === "bilingual"
        ? "drama-bilingual.srt"
        : activeTargetLang === "km"
        ? "drama-khmer.srt"
        : `drama-${activeTargetLang}.srt`;
    void saveDownloadedFile(blob, filename);
  };

  const handleTranslateClick = () => {
    if (activeTargetLang === "km") {
      if (cues.some((c) => c.chineseText.trim()) && onTranslateToLanguage) {
        onTranslateToLanguage("km");
      } else {
        onBatchTranslate();
      }
      return;
    }
    if (onTranslateToLanguage) {
      onTranslateToLanguage(activeTargetLang);
    }
  };

  const getCueTranslationValue = (cue: DramaCue, lang: ScriptTranslationLangCode): string => {
    if (lang === "km") {
      return cue.khmerText;
    }
    return cue.translations?.[lang] ?? "";
  };

  const updateCueTranslationValue = (
    cue: DramaCue,
    lang: ScriptTranslationLangCode,
    value: string
  ) => {
    const nextTranslations = {
      ...(cue.translations ?? {}),
      [lang]: value,
    };
    if (lang === "km") {
      onUpdateCue(cue.id, {
        khmerText: value,
        translations: nextTranslations,
      });
    } else {
      onUpdateCue(cue.id, {
        translations: nextTranslations,
      });
    }
  };

  return (
    <div className="w-full min-w-0 px-2 sm:px-3 md:px-4 pt-6 pb-5 space-y-4">
      {/* Toolbar */}
      <div className="min-w-0 bg-[#121722] border border-white/10 rounded-lg p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full lg:w-auto">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ស្វែងរកអត្ថបទដើម ឬបកប្រែ..."
                className="w-full pl-9 pr-3 py-1.5 rounded bg-[#0B0E14] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-500/60"
              />
            </div>

            <button
              type="button"
              onClick={onAddCue}
              className="px-3 py-1.5 rounded border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-amber-400" />
              <span>បន្ថែមជួរថ្មី</span>
            </button>

            <button
              type="button"
              onClick={() => setPasteSrtOpen((o) => !o)}
              className="px-3 py-1.5 rounded border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>បញ្ចូលអត្ថបទ SRT</span>
            </button>

            {onOpenVoiceTyping && (
              <button
                type="button"
                onClick={onOpenVoiceTyping}
                className="px-3 py-1.5 rounded border border-emerald-500/35 bg-emerald-500/15 hover:bg-emerald-500/25 text-xs font-medium text-emerald-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Mic className="w-3.5 h-3.5 text-emerald-300" />
                <span>ចាប់យកតាម Voice Typing</span>
              </button>
            )}

            <span className="text-xs font-mono-tabular text-slate-400">
              {cues.length} ឃ្លា
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTranslateClick}
              disabled={isBatchTranslating || cues.length === 0}
              title={`បកប្រែឃ្លាទាំងអស់ទៅជាភាសា${activeLangMeta.labelKh}ឱ្យខ្លី តែរក្សាអត្ថន័យដើមទាំងស្រុង`}
              className="px-3.5 py-1.5 rounded bg-white/10 hover:bg-white/15 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {isBatchTranslating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Languages className="w-3.5 h-3.5 text-amber-400" />
              )}
              <span>
                {activeTargetLang === "km"
                  ? "បកប្រែខ្លី → ខ្មែរទាំងអស់"
                  : `បកប្រែខ្លី → ${activeLangMeta.labelKh} (${activeLangMeta.shortTag})`}
              </span>
            </button>

            <button
              type="button"
              onClick={onBatchSynthesize}
              disabled={!allowKhmerTranslation || isBatchSynthesizing || cues.length === 0}
              title={
                allowKhmerTranslation
                  ? "បង្កើតសំឡេងខ្មែរទាំងអស់"
                  : "ផ្ទាំង «អត្ថបទខ្មែរ (អូស/បន្លាយ)» កំពុងបិទ (ហាមសំឡេងរួម) — ជួរតួអង្គផ្សេងៗបកប្រែ និងបង្កើតសំឡេងដោយស្វ័យប្រវត្តិ"
              }
              className={`px-3.5 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                !allowKhmerTranslation
                  ? "bg-rose-500/15 border border-rose-500/35 text-rose-200 opacity-75 cursor-not-allowed"
                  : "bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950"
              }`}
            >
              {!allowKhmerTranslation ? (
                <Lock className="w-3.5 h-3.5 text-rose-300" />
              ) : isBatchSynthesizing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
              <span>
                {!allowKhmerTranslation
                  ? "ហាមបង្កើតសំឡេងរួម"
                  : "បង្កើតសំឡេងខ្មែរទាំងអស់"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleDownloadSrt("active")}
              className="px-3 py-1.5 rounded border border-white/10 bg-white/5 hover:bg-white/10 text-xs text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>SRT {activeLangMeta.labelKh}</span>
            </button>
          </div>
        </div>

        {/* 11-Language Target Selector Bar */}
        <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-400 mr-1 flex items-center gap-1 shrink-0">
            <Languages className="w-3.5 h-3.5 text-amber-400" />
            ភាសាបកប្រែ (១១ ភាសា)៖
          </span>
          {SCRIPT_TRANSLATION_LANGUAGES.map((lang) => {
            const isActive = activeTargetLang === lang.code;
            const hasContent = (populatedLangCounts[lang.code] ?? 0) > 0;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => setActiveTargetLang(lang.code)}
                aria-pressed={isActive}
                title={`${lang.labelKh} (${lang.nativeLabel})`}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? "border-amber-400/70 bg-amber-500/20 text-amber-200 shadow-sm shadow-amber-500/10"
                    : "border-white/10 bg-[#0B0E14] text-slate-300 hover:border-white/25 hover:bg-white/5"
                }`}
              >
                <span>{lang.labelKh}</span>
                <span className="text-[10px] font-mono opacity-75">{lang.shortTag}</span>
                {hasContent && (
                  <Check
                    className={`w-3 h-3 ${
                      isActive ? "text-amber-300" : "text-emerald-400"
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Optional SRT Paste Box */}
      {pasteSrtOpen && (
        <div className="bg-[#121722] border border-amber-500/40 rounded-lg p-4 space-y-3">
          <p className="text-xs text-slate-300">
            បិទភ្ជាប់ខ្លឹមសារ SRT / VTT ភាសាចិនខាងក្រោម រួចចុច «នាំចូល» ដើម្បីបម្លែងជាជួរអត្ថបទ និងបកប្រែជាខ្មែរ៖
          </p>
          <textarea
            rows={5}
            value={srtDraft}
            onChange={(e) => setSrtDraft(e.target.value)}
            placeholder={"1\n00:00:01,000 --> 00:00:04,500\n你终于回来了。"}
            className="w-full px-3 py-2 rounded bg-[#0B0E14] border border-white/10 font-mono-tabular text-xs text-slate-200 focus:outline-none focus:border-amber-500/60"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setPasteSrtOpen(false)}
              className="px-3 py-1.5 rounded border border-white/10 text-xs text-slate-300 hover:bg-white/5"
            >
              បោះបង់
            </button>
            <button
              type="button"
              onClick={() => {
                if (srtDraft.trim()) {
                  onImportSrtText(srtDraft);
                  setSrtDraft("");
                  setPasteSrtOpen(false);
                }
              }}
              className="px-4 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold"
            >
              នាំចូល SRT
            </button>
          </div>
        </div>
      )}

      {/* High-Density Script Table */}
      <div className="min-w-0 bg-[#121722] border border-white/10 rounded-lg overflow-hidden">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 bg-[#0F141E] text-[11px] font-medium text-slate-400">
                <th className="py-2.5 px-3 w-10">#</th>
                <th className="py-2.5 px-3 min-w-[130px] w-36">ពេលវេលា</th>
                <th className="py-2.5 px-3 min-w-[155px] w-40">តួអង្គ & សំឡេង</th>
                <th className="py-2.5 px-3 min-w-[220px]">អត្ថបទដើម (ចិន / សំឡេង)</th>
                <th className="py-2.5 px-3 min-w-[260px]">
                  {activeTargetLang === "km"
                    ? "បកប្រែភាសាខ្មែរ (ខ្លី រក្សាអត្ថន័យដើម)"
                    : `បកប្រែជាភាសា${activeLangMeta.labelKh} (${activeLangMeta.nativeLabel}) · ខ្លី រក្សាអត្ថន័យដើម`}
                </th>
                <th className="py-2.5 px-3 min-w-[145px] w-36">អារម្មណ៍</th>
                <th className="py-2.5 px-3 min-w-[100px] w-28 text-right">ស្ថានភាព</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    មិនមានឃ្លាអត្ថបទត្រូវនឹងការស្វែងរកទេ។
                  </td>
                </tr>
              ) : (
                filtered.map((cue, idx) => {
                  const voice =
                    voices.find((v) => v.id === cue.voiceId) || voices[0];
                  const activeValue = getCueTranslationValue(cue, activeTargetLang);
                  const savedLangTags = SCRIPT_TRANSLATION_LANGUAGES.filter((l) => {
                    const v =
                      l.code === "km"
                        ? cue.khmerText.trim() || cue.translations?.km?.trim()
                        : cue.translations?.[l.code]?.trim();
                    return Boolean(v);
                  });

                  return (
                    <tr
                      key={cue.id}
                      className="hover:bg-white/[0.03] transition-colors align-top"
                    >
                      <td className="py-2.5 px-3 font-mono-tabular text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => onSelectCueInStudio(cue.id, cue.startSec)}
                          className="font-mono-tabular text-amber-300 hover:underline flex items-center gap-1"
                        >
                          <Play className="w-3 h-3 shrink-0" />
                          <span>
                            {formatTimecode(cue.startSec)}–{formatTimecode(cue.endSec)}
                          </span>
                        </button>
                        <div className="font-mono-tabular text-[11px] text-slate-500 mt-0.5">
                          {(cue.endSec - cue.startSec).toFixed(2)}s
                        </div>
                      </td>
                      <td className="py-2.5 px-3 space-y-1">
                        <select
                          value={cue.speakerId}
                          onChange={(e) => {
                            const char = characters.find((c) => c.id === e.target.value);
                            if (char) {
                              onUpdateCue(cue.id, {
                                speakerId: char.id,
                                speakerName: char.name,
                                voiceId: char.defaultVoiceId,
                              });
                            }
                          }}
                          className="w-full px-2 py-1 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-200"
                        >
                          {characters.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        <div className="text-[11px] text-slate-400">
                          សំឡេង៖ {voice.name}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <textarea
                          rows={2}
                          value={cue.chineseText}
                          onChange={(e) =>
                            onUpdateCue(cue.id, { chineseText: e.target.value })
                          }
                          className="w-full px-2 py-1 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-300 resize-none focus:outline-none focus:border-amber-500/60"
                        />
                      </td>
                      <td className="py-2.5 px-3 space-y-1.5">
                        <textarea
                          rows={2}
                          aria-label={`បកប្រែជាភាសា${activeLangMeta.labelKh} ជួរ ${idx + 1}`}
                          value={activeValue}
                          placeholder={
                            activeTargetLang === "km"
                              ? "វាយ ឬចុច «បកប្រែខ្លី → ខ្មែរទាំងអស់» ដើម្បីបកប្រែខ្លី រក្សាអត្ថន័យដើម..."
                              : `វាយ ឬចុច «បកប្រែខ្លី → ${activeLangMeta.labelKh}» ដើម្បីបកប្រែខ្លីជា ${activeLangMeta.nativeLabel}...`
                          }
                          onChange={(e) =>
                            updateCueTranslationValue(cue, activeTargetLang, e.target.value)
                          }
                          className="w-full px-2 py-1 rounded bg-[#0B0E14] border border-white/10 text-xs text-white placeholder-slate-500 resize-none focus:outline-none focus:border-amber-500/60"
                        />
                        {activeTargetLang !== "km" && cue.khmerText.trim() && (
                          <div className="text-[11px] text-slate-400 line-clamp-1">
                            ខ្មែរ៖ {cue.khmerText}
                          </div>
                        )}
                        {savedLangTags.length > 1 && (
                          <div className="flex flex-wrap items-center gap-1">
                            {savedLangTags.map((lt) => (
                              <button
                                key={lt.code}
                                type="button"
                                onClick={() => setActiveTargetLang(lt.code)}
                                className={`rounded px-1.5 py-0.5 text-[10px] font-mono transition-colors ${
                                  lt.code === activeTargetLang
                                    ? "bg-amber-500/25 text-amber-200 border border-amber-400/40"
                                    : "bg-white/5 text-slate-400 hover:bg-white/10"
                                }`}
                              >
                                {lt.shortTag}
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          value={cue.emotion}
                          onChange={(e) =>
                            onUpdateCue(cue.id, {
                              emotion: e.target.value as DramaCue["emotion"],
                            })
                          }
                          className="w-full px-2 py-1 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-200"
                        >
                          {Object.values(EMOTION_MODES).map((em) => (
                            <option key={em.key} value={em.key}>
                              {em.khmerLabel}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular">
                        {cue.isSynthesizing ? (
                          <span className="text-amber-300">កំពុងបង្កើត...</span>
                        ) : cue.dubAudioBase64 ? (
                          <span className="text-emerald-400">
                            រួចរាល់ ({cue.dubDurationSec?.toFixed(1)}s)
                          </span>
                        ) : (
                          <span className="text-slate-500">មិនទាន់មាន</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
