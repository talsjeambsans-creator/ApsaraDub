export type PrebuiltGeminiVoice = "Kore" | "Zephyr" | "Puck" | "Charon" | "Fenrir";

export type EmotionKey =
  | "natural"
  | "happy_laugh"
  | "sad_tearful"
  | "crying_sobbing"
  | "angry_intense"
  | "surprised_gasp"
  | "whisper_secret"
  | "empathetic_comfort"
  | "singing_sweet";

export type BreathLevel = "subtle" | "natural" | "expressive";

export interface EmotionMode {
  key: EmotionKey;
  label: string;
  khmerLabel: string;
  vocalDirection: string;
  voxcpmTag: string;
  cfgDelta: number;
  defaultCueHint: string;
}

export const EMOTION_MODES: Record<EmotionKey, EmotionMode> = {
  natural: {
    key: "natural",
    label: "Natural Chat",
    khmerLabel: "ធម្មជាតិ កក់ក្តៅ",
    vocalDirection:
      "Speak in a relaxed, genuine everyday conversational tone with warm human presence, natural pitch melody, and soft audible breaths between phrases",
    voxcpmTag: "warm natural conversational tone, soft audible breaths",
    cfgDelta: 0,
    defaultCueHint: "<breath>",
  },
  happy_laugh: {
    key: "happy_laugh",
    label: "Happy & Laughing",
    khmerLabel: "សើចសប្បាយ រីករាយ",
    vocalDirection:
      "Speak with genuine joy, a bright audible smile in the voice, cheerful upbeat warmth, and natural light chuckles or laughter (<laugh>) woven effortlessly into the speech",
    voxcpmTag: "joyful smiling voice, cheerful upbeat laughter, bright warm energy",
    cfgDelta: 0.1,
    defaultCueHint: "<laugh>",
  },
  sad_tearful: {
    key: "sad_tearful",
    label: "Sad & Heartbroken",
    khmerLabel: "សោកសៅ ស្រងូតស្រងាត់",
    vocalDirection:
      "Speak with genuine deep sadness and heartache, low tender trembling tone, heavy audible sighs (<sigh>), slow fragile pauses, and quiet emotional vulnerability",
    voxcpmTag: "sad trembling low voice, heavy emotional sighs, fragile slow cadence",
    cfgDelta: 0.15,
    defaultCueHint: "<sigh>",
  },
  crying_sobbing: {
    key: "crying_sobbing",
    label: "Crying / Tearful",
    khmerLabel: "យំ ខ្សឹកខ្សួល",
    vocalDirection:
      "Speak with a breaking, tear-filled voice as if actively crying or fighting back sobs—quivering pitch, wet choked-up breath catches (<breath>), trembling pauses, and raw heartfelt grief",
    voxcpmTag: "tearful crying breaking voice, trembling sobbing breaths, choked emotion",
    cfgDelta: 0.25,
    defaultCueHint: "<breath>",
  },
  angry_intense: {
    key: "angry_intense",
    label: "Angry & Stern",
    khmerLabel: "ខឹង តឹងសរសៃក",
    vocalDirection:
      "Speak with sharp, intense genuine anger and frustration—tense forceful delivery, sharp audible exhales (<breath>), urgent firm emphasis, and heightened emotional edge",
    voxcpmTag: "angry intense forceful voice, sharp tense breathing, firm stressed tone",
    cfgDelta: 0.2,
    defaultCueHint: "<breath>",
  },
  surprised_gasp: {
    key: "surprised_gasp",
    label: "Surprised / Gasping",
    khmerLabel: "ភ្ញាក់ផ្អើល តក់ស្លុត",
    vocalDirection:
      "Speak with sudden genuine astonishment—quick audible gasp (<gasp>), lifted expressive pitch, spontaneous breathless reaction, and lively disbelief",
    voxcpmTag: "surprised astonished voice, sudden audible gasp, animated high inflection",
    cfgDelta: 0.15,
    defaultCueHint: "<gasp>",
  },
  whisper_secret: {
    key: "whisper_secret",
    label: "Soft Whisper",
    khmerLabel: "ខ្សឹបខ្សៀវ ជិតស្និទ្ធ",
    vocalDirection:
      "Speak in a close-mic, airy, breathy whisper as if sharing a secret right beside the listener—soft delicate consonants, gentle audible breathiness (<breath>), and hushed intimacy",
    voxcpmTag: "soft airy intimate whisper, delicate breathy voice, close microphone",
    cfgDelta: 0.1,
    defaultCueHint: "<breath>",
  },
  empathetic_comfort: {
    key: "empathetic_comfort",
    label: "Comforting & Caring",
    khmerLabel: "លួងលោម អាណិតអាសូរ",
    vocalDirection:
      "Speak with deep tenderness, gentle compassion, and soothing reassurance as if comforting a close friend in distress—soft warm breaths (<breath>) and heartfelt caring cadence",
    voxcpmTag: "tender comforting compassionate voice, soothing warm breaths",
    cfgDelta: 0.05,
    defaultCueHint: "<breath>",
  },
  singing_sweet: {
    key: "singing_sweet",
    label: "Sweet Melodic Singing",
    khmerLabel: "ច្រៀងស្រទន់ ផ្អែមល្ហែម",
    vocalDirection:
      "Sing softly and melodiously in a sweet, gentle, lyrical singing voice—flowing musical pitch contour, delicate sustained vowel vibrato, tender romantic warmth, and soft poetic breaths (<breath>) between lyrics",
    voxcpmTag:
      "melodious sweet gentle singing voice, soft lyrical vibrato, smooth poetic melody, soothing warm musical phrasing",
    cfgDelta: 0.15,
    defaultCueHint: "<breath>",
  },
};

export const BREATH_DIRECTIONS: Record<BreathLevel, string> = {
  subtle:
    "Include light, subtle natural breathing between sentences so speech sounds organic without heavy breaths.",
  natural:
    "Include realistic, clearly audible human breathing—soft inhales before phrases, natural breath transitions, and micro-pauses just like a real person talking.",
  expressive:
    "Make human breath sounds vivid and emotionally expressive—audible inhales, sighs, breath catches, vocal airiness, and realistic throat/breath texture like intimate live conversation.",
};

export type VoiceAgeGroup = "adult" | "child" | "teen" | "senior" | "singer";

export interface ApsaraVoice {
  id: string;
  name: string;
  language: "Khmer" | "English" | "Chinese";
  gender: "female" | "male";
  category: string;
  format: "mp3" | "wav";
  filePath: string;
  sampleUrl: string;
  refText: string;
  recommendedPreset: PresetKey;
  khmerRole: string;
  conversationalPersona: string;
  conversationalSample: string;
  prebuiltVoice: PrebuiltGeminiVoice;
  ageGroup?: VoiceAgeGroup;
  ageYears?: number;
  ageLabel?: string;
  origin?: "apsara" | "youth_design" | "senior_design" | "singer_design" | "custom_clone";
  referenceVoiceName?: string;
  referenceFilePath?: string;
  referenceRefText?: string;
  isCustomClone?: boolean;
  durationSec?: number;
  pitchHz?: number;
  waveformPeaks?: number[];
  createdAt?: string;
}

export type PresetKey =
  | "news_anchor"
  | "storyteller"
  | "short_reel"
  | "teacher"
  | "singing";

export interface VoicePreset {
  key: PresetKey;
  label: string;
  khmerLabel: string;
  style: string;
  conversationalCue: string;
  cfg_value: number;
  inference_timesteps: number;
  sentence_pause_ms: number;
}

export type SynthesisEngine = "voxcpm2" | "gguf";

export interface StoryboardScene {
  id: string;
  media: string;
  text: string;
  voice: string;
  preset: PresetKey;
  emotion?: EmotionKey;
  breath_level?: BreathLevel;
  clone_mode: "continuation" | "zeroshot" | "style_only";
  pause_ms: number;
  ken_burns: boolean;
  conversational?: boolean;
  customStyle?: string;
  localMediaUrl?: string;
  localMediaType?: "image" | "video";
  localAudioUrl?: string;
  measuredDurationSec?: number;
}

export interface StoryboardProject {
  title: string;
  resolution: string;
  fps: number;
  device: "auto" | "cuda" | "cpu";
  model: string;
  default_preset: PresetKey;
  default_voice: string;
  voices_manifest: string;
  reference_dir: string;
  bgm_path: string;
  bgm_volume: number;
  burn_subtitles: boolean;
  scenes: StoryboardScene[];
}

export const VOICE_PRESETS: Record<PresetKey, VoicePreset> = {
  news_anchor: {
    key: "news_anchor",
    label: "Podcast & Broadcast Host",
    khmerLabel: "ពិធីករផតខាស & សន្ទនាស៊ីជម្រៅ",
    style:
      "Warm, articulate, engaging conversational podcast host speaking natural Khmer with clear dynamic intonation, audible natural breathing between thoughts, and expressive human emphasis",
    conversationalCue:
      "Speak like a warm, attentive Cambodian podcast host having a thoughtful conversation with natural audible breathing, varied pitch, and human presence.",
    cfg_value: 1.85,
    inference_timesteps: 15,
    sentence_pause_ms: 135,
  },
  storyteller: {
    key: "storyteller",
    label: "Emotional Storyteller",
    khmerLabel: "អ្នកនិទាន & សន្ទនាមានទឹកដម",
    style:
      "Deeply expressive Khmer conversational storyteller with rich emotional range—capable of warm smiles, tender sorrow, trembling tearful moments, audible soft breaths and sighs, and lifelike face-to-face intimacy",
    conversationalCue:
      "Speak as if sitting face-to-face sharing an emotional story in natural Cambodian Khmer—expressive feelings, soft sighs, audible breaths, and heartfelt warmth.",
    cfg_value: 1.9,
    inference_timesteps: 16,
    sentence_pause_ms: 155,
  },
  short_reel: {
    key: "short_reel",
    label: "Lively Everyday Chat",
    khmerLabel: "សន្ទនារស់រវើក សើចសប្បាយ",
    style:
      "Spontaneous, lively, animated everyday Khmer conversation with bright smiles, natural light laughter, quick expressive reactions, audible breaths, and energetic friendly inflection",
    conversationalCue:
      "Speak like an expressive, smiling young Cambodian chatting naturally with a close friend—lively laughter, spontaneous gasps, and everyday Khmer cadence.",
    cfg_value: 1.8,
    inference_timesteps: 15,
    sentence_pause_ms: 105,
  },
  teacher: {
    key: "teacher",
    label: "Empathetic Mentor",
    khmerLabel: "គ្រូសន្ទនា កក់ក្តៅ & លួងលោម",
    style:
      "Kind, empathetic, gentle Khmer conversational mentor with comforting warmth, soft reassuring breaths, calm patient cadence, and sincere human emotion",
    conversationalCue:
      "Speak like a kind, deeply caring Cambodian mentor talking one-on-one—warm, reassuring, with soft audible breaths and gentle emotional empathy.",
    cfg_value: 1.85,
    inference_timesteps: 15,
    sentence_pause_ms: 145,
  },
  singing: {
    key: "singing",
    label: "Sweet Melodic Singing",
    khmerLabel: "ច្រៀងចំរៀង ពិរោះ ស្រទន់ ផ្អែមល្ហែម",
    style:
      "Melodious, gentle, sweet Cambodian singing voice with smooth flowing musical pitch contour, delicate sustained vowel vibrato, tender poetic lyric phrasing, airy warm breaths between verses, and serene heartfelt beauty",
    conversationalCue:
      "Sing gently and melodiously in a sweet, soothing, emotionally expressive lyrical tone—smooth flowing melody, soft sustained notes, and tender breaths between lyric lines.",
    cfg_value: 2.0,
    inference_timesteps: 18,
    sentence_pause_ms: 240,
  },
};

export const APSARA_BASE_VOICES: ApsaraVoice[] = [
  {
    id: "91",
    name: "Maly",
    language: "Khmer",
    gender: "female",
    category: "Standard",
    format: "mp3",
    filePath: "Maly.mp3",
    sampleUrl: "/assets/aistudio/Maly_bc7fab0a.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ដែលស័ក្តិសមបំផុតសម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "storyteller",
    khmerRole: "នារីនិទានរឿងទន់ភ្លន់ មានមនោសញ្ចេតនា",
    conversationalPersona:
      "Soft, lyrical Cambodian woman in her late 20s with rich emotional sensitivity—warm smiling laughter, tender sorrow, and gentle audible breaths",
    conversationalSample:
      "អូ៎ សួស្តីបង! <laugh> <breath> ថ្ងៃនេះម៉េចដែរ សុខសប្បាយជាទេ? ខ្ញុំទើបតែរកឃើញរឿងល្អមួយ ចង់និយាយប្រាប់បងណា៎!",
    prebuiltVoice: "Zephyr",
    pitchHz: 186,
  },
  {
    id: "93",
    name: "Arun",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "Arun.mp3",
    sampleUrl: "/assets/aistudio/Arun_60bc7182.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍ នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ ដែលស័ក្តិសមបំផុត សម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "news_anchor",
    khmerRole: "ពិធីករប្រុសសំឡេងធ្ងន់កក់ក្តៅ",
    conversationalPersona:
      "Grounded, resonant Cambodian male host in his 30s with dynamic emotional weight—warm camaraderie, firm sternness when serious, and natural audible breaths",
    conversationalSample:
      "បាទ សួស្តីអ្នកទាំងអស់គ្នា! <breath> ថ្ងៃនេះយើងមកជជែកគ្នាលេងបន្តិចអំពីបច្ចេកវិទ្យាថ្មីៗ ដែលជួយការងារប្រចាំថ្ងៃរបស់យើងណា៎។",
    prebuiltVoice: "Charon",
    pitchHz: 118,
  },
  {
    id: "94",
    name: "Bora",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "Bora.mp3",
    sampleUrl: "/assets/aistudio/Bora_642cc570.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសម្លេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសម្លេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធដែលមានគុណភាពខ្ពស់ ដែលស័ក្តិសមបំផុតសម្រាប់សៀវភៅសម្លេង ការបញ្ចូលសម្លេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "teacher",
    khmerRole: "បងប្រុសណែនាំចិត្តល្អ រួសរាយ",
    conversationalPersona:
      "Friendly, approachable older-brother Cambodian voice with patient reassuring breaths, warm chuckles, and empathetic comfort",
    conversationalSample:
      "បាទ កុំបារម្ភអី! <breath> តាមពិតទៅរឿងនេះងាយយល់ណាស់ ចាំខ្ញុំជួយពន្យល់មួយជំហានម្តងៗឱ្យស្តាប់ណា៎។",
    prebuiltVoice: "Charon",
    pitchHz: 108,
  },
  {
    id: "36",
    name: "Borey",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "Borey.mp3",
    sampleUrl: "/assets/aistudio/Borey_24516e01.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសម្លេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសម្លេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលធ្វើឱ្យអ្នកស្តាប់ងាយស្រួលយល់ និងមានអារម្មណ៍ជឿជាក់ទៅលើបច្ចេកវិទ្យាថ្មីមួយនេះ។",
    recommendedPreset: "news_anchor",
    khmerRole: "បុរសសន្ទនាច្បាស់លាស់ គួរឱ្យទុកចិត្ត",
    conversationalPersona:
      "Crisp, expressive Cambodian male conversationalist with natural vocal intensity, audible breaths, and authentic emotional shifts",
    conversationalSample:
      "មែនហើយបង! <breath> បើតាមខ្ញុំសាកល្បងផ្ទាល់ សំឡេងនេះស្តាប់ទៅពិតជាមានជីវិត ហើយដូចមនុស្សជជែកគ្នាពិតៗមែនទែន។",
    prebuiltVoice: "Fenrir",
    pitchHz: 128,
  },
  {
    id: "40",
    name: "Bosba",
    language: "Khmer",
    gender: "female",
    category: "Standard",
    format: "mp3",
    filePath: "Bosba.mp3",
    sampleUrl: "/assets/aistudio/Bosba_2118e624.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសម្លេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសម្លេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលធ្វើឱ្យអ្នកស្តាប់ងាយស្រួលយល់ និងមានអារម្មណ៍ជឿជាក់ទៅលើបច្ចេកវិទ្យាថ្មីមួយនេះ។",
    recommendedPreset: "short_reel",
    khmerRole: "នារីវ័យក្មេងសើចសប្បាយ រស់រវើក",
    conversationalPersona:
      "Bright, youthful Phnom Penh woman with sparkling playful energy, spontaneous laughter, quick gasps, and expressive conversational breaths",
    conversationalSample:
      "ហ៊ើយ និយាយមែនណា៎! <laugh> <breath> ថ្ងៃនេះអាកាសធាតុស្រស់ស្រាយមែនទែន តោះយើងទៅញ៉ាំកាហ្វេជជែកគ្នាលេងអត់?",
    prebuiltVoice: "Zephyr",
    pitchHz: 188,
  },
  {
    id: "95",
    name: "Chanda",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "Chanda.mp3",
    sampleUrl: "/assets/aistudio/Chanda_6cbbcda0.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសម្លេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសម្លេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ដែលសាកសមបំផុតសម្រាប់សៀវភៅសម្លេង ការបញ្ចូលសម្លេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "teacher",
    khmerRole: "គ្រូសន្ទនាសុភាព លួងលោមចិត្ត",
    conversationalPersona:
      "Gentle, caring Cambodian man with tender comforting warmth, soft empathetic sighs, and sincere calm breathing",
    conversationalSample:
      "ចំណុចនេះល្អណាស់ប្អូន! <breath> កុំអស់សង្ឃឹមអីណា៎ ពេលយើងព្យាយាមម្តងទៀត អ្វីៗនឹងកាន់តែប្រសើរឡើង។",
    prebuiltVoice: "Charon",
    pitchHz: 136,
  },
  {
    id: "16985",
    name: "Dara",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "Dara.mp3",
    sampleUrl: "/assets/aistudio/Dara_a7cf3c93.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ដែលស័ក្តិសមបំផុតសម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "short_reel",
    khmerRole: "មិត្តភក្តិប្រុសស្វាហាប់ សើចរីករាយ",
    conversationalPersona:
      "Energetic, charismatic young Cambodian man with lively humor, natural laughs, excited gasps, and candid everyday breathing",
    conversationalSample:
      "អូយ បងប្រុស! <laugh> <breath> កុំភ្លេចសាកមុខងារថ្មីនេះណា៎ សំឡេងនិយាយឆ្លើយឆ្លងគ្នាដូចមនុស្សពិតៗអ៊ីចឹង!",
    prebuiltVoice: "Puck",
    pitchHz: 151,
  },
  {
    id: "18355",
    name: "Emma",
    language: "English",
    gender: "female",
    category: "Standard",
    format: "mp3",
    filePath: "Emma.mp3",
    sampleUrl: "/assets/aistudio/Emma_5b72ef2e.mp3",
    refText:
      "This is an example of how this voice speaks English, with high-quality, accurate pronunciation that is well suited for audiobooks, video voiceovers, advertisements, and many other projects.",
    recommendedPreset: "teacher",
    khmerRole: "សំឡេងអង់គ្លេសនារីសន្ទនាសុភាព",
    conversationalPersona:
      "Warm, natural English-speaking female mentor with relaxed conversational breathing, warm chuckles, and deep emotional empathy",
    conversationalSample:
      "Hey there! <breath> It is so good to see you—tell me, how have you really been feeling this week?",
    prebuiltVoice: "Kore",
    pitchHz: 168,
  },
  {
    id: "18353",
    name: "Ethan",
    language: "English",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "Ethan.mp3",
    sampleUrl: "/assets/aistudio/Ethan_959e95e5.mp3",
    refText:
      "This is an example of how this voice speaks English, with high-quality, accurate pronunciation that is well suited for audiobooks, video voiceovers, advertisements, and many other projects.",
    recommendedPreset: "news_anchor",
    khmerRole: "សំឡេងអង់គ្លេសពិធីករផតខាស",
    conversationalPersona:
      "Articulate, expressive male English podcast host with natural audible breaths, lively reactions, and dynamic emotional range",
    conversationalSample:
      "Wait, really? <gasp> <breath> You know, that actually changes everything we just talked about!",
    prebuiltVoice: "Fenrir",
    pitchHz: 108,
  },
  {
    id: "18354",
    name: "James",
    language: "English",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "James.mp3",
    sampleUrl: "/assets/aistudio/James_a8b73e8f.mp3",
    refText:
      "This is an example of how this voice speaks English, with high-quality, accurate pronunciation that is well suited for audiobooks, video voiceovers, advertisements, and many other projects.",
    recommendedPreset: "storyteller",
    khmerRole: "សំឡេងអង់គ្លេសនិទានរឿងកក់ក្តៅ",
    conversationalPersona:
      "Deep, warm English storyteller with unhurried intimate breaths, emotional sighs, and rich dramatic presence",
    conversationalSample:
      "Listen closely for a second... <breath> because I never thought I would tell anyone what happened that night.",
    prebuiltVoice: "Charon",
    pitchHz: 91,
  },
  {
    id: "16987",
    name: "Mey",
    language: "Khmer",
    gender: "female",
    category: "Standard",
    format: "wav",
    filePath: "Mey.wav",
    sampleUrl: "/assets/aistudio/Mey_04d94724.wav",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ដែលស័ក្តិសមបំផុតសម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "teacher",
    khmerRole: "បងស្រីកក់ក្តៅ លួងលោម & រួសរាយ",
    conversationalPersona:
      "Warm, caring Cambodian older-sister voice with soothing maternal comfort, soft comforting breaths, and heartfelt warmth",
    conversationalSample:
      "ចាស អត់អីទេអូន! <breath> កុំយំអីណា៎ មានបងនៅទីនេះហើយ ចាំបងជួយមើលថែអូន។",
    prebuiltVoice: "Kore",
    pitchHz: 229,
  },
  {
    id: "90",
    name: "Neary",
    language: "Khmer",
    gender: "female",
    category: "Standard",
    format: "mp3",
    filePath: "Neary.mp3",
    sampleUrl: "/assets/aistudio/Neary_0948d00c.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសម្លេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសម្លេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធដែលមានគុណភាពខ្ពស់ ដែលសាកសមបំផុតសម្រាប់សៀវភៅសម្លេង ការបញ្ចូលសម្លេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងទម្រង់ផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "news_anchor",
    khmerRole: "ពិធីការិនីសន្ទនាសុភាព ឆ្លាតវៃ",
    conversationalPersona:
      "Poised, expressive Cambodian female host with natural conversational breaths, warm engaging smiles, and crisp emotional articulation",
    conversationalSample:
      "ចាស សូមស្វាគមន៍មកកាន់កម្មវិធីជជែកកម្សាន្តរបស់យើង! <breath> ថ្ងៃនេះយើងមានរឿងរ៉ាវពិតៗជាច្រើនចង់ចែករំលែក។",
    prebuiltVoice: "Kore",
    pitchHz: 182,
  },
  {
    id: "12966",
    name: "Nita",
    language: "Khmer",
    gender: "female",
    category: "Standard",
    format: "wav",
    filePath: "Nita.wav",
    sampleUrl: "/assets/aistudio/Nita_486062b5.wav",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសម្លេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសម្លេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធដែលមានគុណភាពខ្ពស់ ដែលស័ក្តិសមបំផុតសម្រាប់សៀវភៅសម្លេង ការបញ្ចូលសម្លេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "short_reel",
    khmerRole: "នារីរួសរាយ សើចសប្បាយ & ភ្ញាក់ផ្អើល",
    conversationalPersona:
      "Lively, sweet-toned young Cambodian woman with expressive gasps, cheerful giggles, emotional vulnerability, and nimble natural breaths",
    conversationalSample:
      "អូយ ពិតមែនហ្អីបង? <gasp> <breath> ខ្ញុំស្មានមិនដល់សោះថាអាចធ្វើបានលឿនហើយធម្មជាតិបែបនេះ!",
    prebuiltVoice: "Zephyr",
    pitchHz: 232,
  },
  {
    id: "18356",
    name: "Olivia",
    language: "English",
    gender: "female",
    category: "Standard",
    format: "mp3",
    filePath: "Olivia.mp3",
    sampleUrl: "/assets/aistudio/Olivia_bd0ee0cf.mp3",
    refText:
      "This is an example of how this voice speaks English, with high-quality, accurate pronunciation that is well suited for audiobooks, video voiceovers, advertisements, and many other projects.",
    recommendedPreset: "short_reel",
    khmerRole: "សំឡេងអង់គ្លេសនារីរស់រវើក",
    conversationalPersona:
      "Upbeat, conversational young English speaker with sparkling laughter, audible breaths, and playful emotional warmth",
    conversationalSample:
      "Oh, wait—are you serious right now?! <laugh> <breath> That sounds way more human than I ever expected!",
    prebuiltVoice: "Zephyr",
    pitchHz: 229,
  },
  {
    id: "89",
    name: "Oudom",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "Oudom.mp3",
    sampleUrl: "/assets/aistudio/Oudom_b71f48d6.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍ នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ ដែលស័ក្តិសមបំផុតសម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "news_anchor",
    khmerRole: "សុភាពបុរសមានទឹកដម ស៊ីជម្រៅ",
    conversationalPersona:
      "Composed, mature Cambodian male voice with deep emotional resonance, serious authoritative power when angry, and warm conversational breaths",
    conversationalSample:
      "បាទ ត្រូវហើយ! <breath> នៅពេលដែលសំឡេងមានដង្ហើម និងមនោសញ្ចេតនាពិត អ្នកស្តាប់នឹងមានអារម្មណ៍ស្និទ្ធស្នាលភ្លាម។",
    prebuiltVoice: "Fenrir",
    pitchHz: 133,
  },
  {
    id: "88",
    name: "Phanin",
    language: "Khmer",
    gender: "female",
    category: "Standard",
    format: "mp3",
    filePath: "Phanin.mp3",
    sampleUrl: "/assets/aistudio/Phanin_eaa3e58b.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍ នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ ដែលសាកសមបំផុតសម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "teacher",
    khmerRole: "នារីពន្យល់ច្បាស់លាស់ ទន់ភ្លន់",
    conversationalPersona:
      "Gentle, clear, empathetic Cambodian woman with soft breathy phrasing, heartfelt compassion, and authentic conversational warmth",
    conversationalSample:
      "ចាស ដំបូងយើងគ្រាន់តែដកដង្ហើមឱ្យស្រួលសិន <breath> រួចសឹមនិយាយចេញពីចិត្តណា៎។",
    prebuiltVoice: "Kore",
    pitchHz: 200,
  },
  {
    id: "87",
    name: "Rithy",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "Rithy.mp3",
    sampleUrl: "/assets/aistudio/Rithy_f3851cf5.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ ដែលសាកសមបំផុតសម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "news_anchor",
    khmerRole: "ពិធីករប្រុសរហ័សរហួន ស្វាហាប់",
    conversationalPersona:
      "Crisp, expressive Cambodian male speaker with agile emotional shifts—playful banter, sharp urgency when frustrated, and audible breaths",
    conversationalSample:
      "ហ្នឹងហើយបង! <breath> បើយើងនិយាយបែបធម្មតាៗអ៊ីចឹង ស្តាប់ទៅដូចមិត្តភក្តិជជែកគ្នានៅហាងកាហ្វេអ៊ីចឹងណា៎!",
    prebuiltVoice: "Puck",
    pitchHz: 114,
  },
  {
    id: "16989",
    name: "Seth",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "wav",
    filePath: "Seth.wav",
    sampleUrl: "/assets/aistudio/Seth_98eeb13e.wav",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ដែលស័ក្តិសមបំផុតសម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "teacher",
    khmerRole: "បុរសសន្ទនាសុភាព ស្ងប់ស្ងាត់",
    conversationalPersona:
      "Calm, heartfelt Cambodian male speaker with tender emotional depth, quiet sighs, and soothing unhurried breath",
    conversationalSample:
      "បាទ... <sigh> ខ្ញុំយល់ពីអារម្មណ៍អូនច្បាស់ណាស់ កុំគិតច្រើនពេកណា៎ គ្រប់យ៉ាងនឹងល្អប្រសើរវិញទេ។",
    prebuiltVoice: "Charon",
    pitchHz: 132,
  },
  {
    id: "86",
    name: "Setha",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "Setha.mp3",
    sampleUrl: "/assets/aistudio/Setha_0b5b6acd.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធដែលមានគុណភាពខ្ពស់ ដែលស័ក្តិសមបំផុតសម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត",
    recommendedPreset: "short_reel",
    khmerRole: "មិត្តប្រុសសន្ទនាសើចសប្បាយ",
    conversationalPersona:
      "Cheerful, spontaneous Cambodian young man with infectious laughter, animated gasps, and lively friendly breathing",
    conversationalSample:
      "អូហូ! <laugh> <breath> ពិតមែនតើ! ឮសំឡេងបែបនេះហើយ ដូចមានមនុស្សនៅក្បែរនិយាយជាមួយអ៊ីចឹង!",
    prebuiltVoice: "Puck",
    pitchHz: 122,
  },
  {
    id: "16991",
    name: "Soklin",
    language: "Khmer",
    gender: "female",
    category: "Standard",
    format: "wav",
    filePath: "Soklin.wav",
    sampleUrl: "/assets/aistudio/Soklin_01316a42.wav",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ដែលស័ក្តិសមបំផុតសម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "news_anchor",
    khmerRole: "ពិធីការិនីសន្ទនាច្បាស់លាស់ ទាក់ទាញ",
    conversationalPersona:
      "Clear, confident Cambodian female conversationalist with expressive warmth, crisp emotional reactions, and natural studio breathing",
    conversationalSample:
      "ចាស អ្នកទាំងអស់គ្នាប្រហែលជាធ្លាប់ជួបរឿងនេះហើយមែនទេ? <breath> តោះ ថ្ងៃនេះយើងមកជជែករកដំណោះស្រាយទាំងអស់គ្នា!",
    prebuiltVoice: "Kore",
    pitchHz: 186,
  },
  {
    id: "16993",
    name: "Sophon",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "wav",
    filePath: "Sophon.wav",
    sampleUrl: "/assets/aistudio/Sophon_784c3ae1.wav",
    refText:
      "នេះគឺជាគំរូសំឡេងនិទានរឿងជាភាសាខ្មែរ ដែលមានការបញ្ចេញសំឡេងច្បាស់លាស់ ត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ និងមានទឹកដមសំឡេងពីរោះ ទន់ភ្លន់ ប្រកបដោយមនោសញ្ចេតនា។ សំឡេងនេះអាចបង្ហាញពីអារម្មណ៍ និងបង្កើតភាពរស់រវើកក្នុងសាច់រឿង ធ្វើឱ្យអ្នកស្តាប់មានអារម្មណ៍ដូចជាកំពុងស្ថិតនៅក្នុងហេតុការណ៍ពិតៗ។",
    recommendedPreset: "storyteller",
    khmerRole: "អ្នកនិទាន & សន្ទនាមនោសញ្ចេតនាជ្រាលជ្រៅ",
    conversationalPersona:
      "Deeply expressive, soulful Cambodian male storyteller with extraordinary emotional acting range—heartbroken sighs, trembling sorrow, warm joyful chuckles, stern anger, and rich audible breathing",
    conversationalSample:
      "បាទ... <sigh> <breath> ពេលខ្លះរឿងតូចតាចនៅក្នុងជីវិតប្រចាំថ្ងៃ បែរជាធ្វើឱ្យយើងរំភើប និងកក់ក្តៅបំផុតនៅក្នុងចិត្តណា៎។",
    prebuiltVoice: "Charon",
    pitchHz: 127,
  },
  {
    id: "16994",
    name: "Sota",
    language: "Khmer",
    gender: "female",
    category: "Standard",
    format: "wav",
    filePath: "Sota.wav",
    sampleUrl: "/assets/aistudio/Sota_ecba1938.wav",
    refText:
      "នេះគឺជាគំរូសំឡេងនិទានរឿងជាភាសាខ្មែរ ដែលមានការបញ្ចេញសំឡេងច្បាស់លាស់ ត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ និងមានទឹកដមសំឡេងពីរោះ ទន់ភ្លន់ ប្រកបដោយមនោសញ្ចេតនា។ សំឡេងនេះអាចបង្ហាញពីអារម្មណ៍ និងបង្កើតភាពរស់រវើកក្នុងសាច់រឿង ធ្វើឱ្យអ្នកស្តាប់មានអារម្មណ៍ដូចជាកំពុងស្ថិតនៅក្នុងហេតុការណ៍ពិតៗ។",
    recommendedPreset: "storyteller",
    khmerRole: "នារីនិទាន & សន្ទនាមនោសញ្ចេតនាទន់ភ្លន់",
    conversationalPersona:
      "Tender, emotionally expressive Cambodian female actress & storyteller capable of radiant laughter, heartbreaking tearful crying, whispered intimacy, and lifelike audible breaths",
    conversationalSample:
      "ចាស... <breath> និយាយតាមត្រង់ទៅ ពេលបានស្តាប់សំឡេងនិយាយមានដង្ហើម និងអារម្មណ៍បែបនេះ ខ្ញុំរំភើបចិត្តមែនទែនណា៎!",
    prebuiltVoice: "Zephyr",
    pitchHz: 188,
  },
  {
    id: "85",
    name: "Theary",
    language: "Khmer",
    gender: "female",
    category: "Standard",
    format: "mp3",
    filePath: "Theary.mp3",
    sampleUrl: "/assets/aistudio/Theary_3f7de0ed.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសម្លេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសម្លេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធដែលមានគុណភាពខ្ពស់ ដែលសាកសមបំផុតសម្រាប់សៀវភៅសម្លេង ការបញ្ចូលសម្លេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "teacher",
    khmerRole: "អ្នកគ្រូសន្ទនាស្លូតបូត កក់ក្តៅ",
    conversationalPersona:
      "Gentle, warm, patient Cambodian female teacher with soft reassuring breaths, tender sorrowful empathy, and encouraging warm smiles",
    conversationalSample:
      "ចាស ល្អណាស់ប្អូន! <breath> ការនិយាយដោយមានការដកដង្ហើម និងអារម្មណ៍ពិត ធ្វើឱ្យភាសាខ្មែរយើងកាន់តែមានជីវិត។",
    prebuiltVoice: "Kore",
    pitchHz: 180,
  },
];

export const APSARA_VOICES: ApsaraVoice[] = [...APSARA_BASE_VOICES];
