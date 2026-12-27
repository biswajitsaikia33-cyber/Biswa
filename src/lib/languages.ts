export type ReplyScriptMode = 'match' | 'native' | 'roman' | 'english';

export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  romanLabel?: string;
  scriptHint?: string;
  dir?: 'ltr' | 'rtl';
  speechCode: string;
  ttsCode: string;
}

export const FOCUS_LANGUAGE_CODES = ['auto', 'as-IN', 'hi-IN', 'en-IN'] as const;

export const REPLY_SCRIPT_OPTIONS: Array<{ id: ReplyScriptMode; label: string; description: string }> = [
  { id: 'match', label: 'Match my typing', description: 'Reply in the same language and script you use (e.g. Roman Assamese → Roman Assamese, Hinglish → Hinglish)' },
  { id: 'native', label: 'Native script', description: 'Reply in original script (অসমীয়া, हिन्दी, ਪੰਜਾਬੀ, etc.)' },
  { id: 'roman', label: 'English letters', description: 'Reply in Indian language written in English letters (Axomiya, Hinglish, etc.)' },
  { id: 'english', label: 'English', description: 'Understand Assamese, Hindi, or any Indian language, and reply in clear English' },
];

export const INDIAN_LANGUAGES: LanguageOption[] = [
  {
    code: 'auto',
    name: 'Auto-detect',
    nativeName: 'All Indian Languages',
    romanLabel: 'Hinglish · Axomiya · Punjabi · English',
    speechCode: 'en-IN',
    ttsCode: 'en-IN',
  },
  {
    code: 'en-IN',
    name: 'English (India)',
    nativeName: 'English',
    romanLabel: 'Indian English & code-mix',
    speechCode: 'en-IN',
    ttsCode: 'en-IN',
  },
  {
    code: 'hi-IN',
    name: 'Hindi',
    nativeName: 'हिन्दी',
    romanLabel: 'Hinglish',
    scriptHint: 'Devanagari',
    speechCode: 'hi-IN',
    ttsCode: 'hi-IN',
  },
  {
    code: 'as-IN',
    name: 'Assamese',
    nativeName: 'অসমীয়া',
    romanLabel: 'Axomiya (Roman)',
    scriptHint: 'Bengali-Assamese',
    speechCode: 'as-IN',
    ttsCode: 'as-IN',
  },
  {
    code: 'pa-IN',
    name: 'Punjabi',
    nativeName: 'ਪੰਜਾਬੀ',
    romanLabel: 'Roman Punjabi',
    scriptHint: 'Gurmukhi',
    speechCode: 'pa-IN',
    ttsCode: 'pa-IN',
  },
  {
    code: 'bn-IN',
    name: 'Bengali',
    nativeName: 'বাংলা',
    romanLabel: 'Banglish',
    scriptHint: 'Bengali',
    speechCode: 'bn-IN',
    ttsCode: 'bn-IN',
  },
  {
    code: 'mr-IN',
    name: 'Marathi',
    nativeName: 'मराठी',
    romanLabel: 'Roman Marathi',
    scriptHint: 'Devanagari',
    speechCode: 'mr-IN',
    ttsCode: 'mr-IN',
  },
  {
    code: 'gu-IN',
    name: 'Gujarati',
    nativeName: 'ગુજરાતી',
    romanLabel: 'Roman Gujarati',
    scriptHint: 'Gujarati',
    speechCode: 'gu-IN',
    ttsCode: 'gu-IN',
  },
  {
    code: 'ta-IN',
    name: 'Tamil',
    nativeName: 'தமிழ்',
    romanLabel: 'Tanglish',
    scriptHint: 'Tamil',
    speechCode: 'ta-IN',
    ttsCode: 'ta-IN',
  },
  {
    code: 'te-IN',
    name: 'Telugu',
    nativeName: 'తెలుగు',
    romanLabel: 'Tenglish',
    scriptHint: 'Telugu',
    speechCode: 'te-IN',
    ttsCode: 'te-IN',
  },
  {
    code: 'kn-IN',
    name: 'Kannada',
    nativeName: 'ಕನ್ನಡ',
    romanLabel: 'Kanglish',
    scriptHint: 'Kannada',
    speechCode: 'kn-IN',
    ttsCode: 'kn-IN',
  },
  {
    code: 'ml-IN',
    name: 'Malayalam',
    nativeName: 'മലയാളം',
    romanLabel: 'Manglish',
    scriptHint: 'Malayalam',
    speechCode: 'ml-IN',
    ttsCode: 'ml-IN',
  },
  {
    code: 'or-IN',
    name: 'Odia',
    nativeName: 'ଓଡ଼ିଆ',
    romanLabel: 'Roman Odia',
    scriptHint: 'Odia',
    speechCode: 'or-IN',
    ttsCode: 'or-IN',
  },
  {
    code: 'ur-IN',
    name: 'Urdu',
    nativeName: 'اردو',
    romanLabel: 'Roman Urdu',
    scriptHint: 'Nastaliq',
    dir: 'rtl',
    speechCode: 'ur-IN',
    ttsCode: 'ur-IN',
  },
  {
    code: 'ne-IN',
    name: 'Nepali',
    nativeName: 'नेपाली',
    romanLabel: 'Roman Nepali',
    scriptHint: 'Devanagari',
    speechCode: 'ne-NP',
    ttsCode: 'ne-IN',
  },
  {
    code: 'sa-IN',
    name: 'Sanskrit',
    nativeName: 'संस्कृतम्',
    romanLabel: 'IAST / Roman',
    scriptHint: 'Devanagari',
    speechCode: 'hi-IN',
    ttsCode: 'hi-IN',
  },
  {
    code: 'kok-IN',
    name: 'Konkani',
    nativeName: 'कोंकणी',
    romanLabel: 'Roman Konkani',
    scriptHint: 'Devanagari',
    speechCode: 'kok-IN',
    ttsCode: 'mr-IN',
  },
  {
    code: 'mai-IN',
    name: 'Maithili',
    nativeName: 'मैथिली',
    romanLabel: 'Roman Maithili',
    scriptHint: 'Devanagari',
    speechCode: 'hi-IN',
    ttsCode: 'hi-IN',
  },
  {
    code: 'doi-IN',
    name: 'Dogri',
    nativeName: 'डोगरी',
    romanLabel: 'Roman Dogri',
    scriptHint: 'Devanagari',
    speechCode: 'hi-IN',
    ttsCode: 'hi-IN',
  },
  {
    code: 'mni-IN',
    name: 'Manipuri (Meitei)',
    nativeName: 'মৈতৈলোন্',
    romanLabel: 'Roman Meitei',
    scriptHint: 'Bengali / Meetei Mayek',
    speechCode: 'bn-IN',
    ttsCode: 'bn-IN',
  },
  {
    code: 'brx-IN',
    name: 'Bodo',
    nativeName: 'बड़ो',
    romanLabel: 'Roman Bodo',
    scriptHint: 'Devanagari',
    speechCode: 'hi-IN',
    ttsCode: 'hi-IN',
  },
  {
    code: 'sat-IN',
    name: 'Santali',
    nativeName: 'ᱥᱟᱱᱛᱟᱲᱤ',
    romanLabel: 'Roman Santali',
    scriptHint: 'Ol Chiki',
    speechCode: 'hi-IN',
    ttsCode: 'hi-IN',
  },
  {
    code: 'ks-IN',
    name: 'Kashmiri',
    nativeName: 'کٲشُر',
    romanLabel: 'Roman Kashmiri',
    scriptHint: 'Perso-Arabic',
    dir: 'rtl',
    speechCode: 'ur-IN',
    ttsCode: 'ur-IN',
  },
  {
    code: 'sd-IN',
    name: 'Sindhi',
    nativeName: 'سنڌي',
    romanLabel: 'Roman Sindhi',
    scriptHint: 'Perso-Arabic',
    dir: 'rtl',
    speechCode: 'sd-IN',
    ttsCode: 'ur-IN',
  },
];

export function getLanguageByCode(code?: string): LanguageOption {
  return INDIAN_LANGUAGES.find((l) => l.code === code) || INDIAN_LANGUAGES[0];
}

export function detectTextDirection(text: string): 'ltr' | 'rtl' {
  // Detect Perso-Arabic script (Urdu, Kashmiri, Sindhi)
  return /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text) ? 'rtl' : 'ltr';
}

export function detectTtsLanguageCode(text: string, fallback = 'en-IN'): string {
  // Native script detection first (highest confidence)
  if (/[\u0980-\u09FF]/.test(text)) {
    // Distinguish Assamese-specific characters (ৰ U+09F0, ৱ U+09F1) and common Assamese words from Bengali
    if (/[\u09F0\u09F1]/.test(text)) return 'as-IN';
    const asNativeWords = [
      'মই', 'তুমি', 'আপুনি', 'আপোনাৰ', 'তোমাৰ', 'মোৰ', 'আছে', 'আছো', 'আছোঁ',
      'নমস্কাৰ', 'কেনে', 'কেনেকৈ', 'ভাল', 'কি', 'কৰিছা', 'কৰিব', 'কৰিম',
      'পাৰো', 'পাৰোঁ', 'পাৰা', 'আজি', 'আজিৰ', 'কোৱা', 'কোৱাচোন', 'দিয়া', 'দিয়া',
      'কথা', 'ঘৰ', 'খবৰ', 'অসমীয়া', 'অসমীয়া', 'হয়', 'হয়', 'নহয়', 'নহয়', 'আৰু',
      'হৈছে', 'লাগিছে', 'বিটু',
    ];
    const bnNativeWords = ['আমি', 'তুই', 'আপনার', 'তোমার', 'আছি', 'কেমন', 'ভালো', 'নমস্কার', 'করছ', 'করব', 'পারি', 'বলো', 'হয়েছে', 'বাংলা'];
    const asNativeScore = asNativeWords.reduce((s, w) => s + (text.includes(w) ? 1 : 0), 0);
    const bnNativeScore = bnNativeWords.reduce((s, w) => s + (text.includes(w) ? 1 : 0), 0);
    return asNativeScore >= bnNativeScore && asNativeScore > 0 ? 'as-IN' : 'bn-IN';
  }
  if (/[\u0900-\u097F]/.test(text)) return 'hi-IN'; // Devanagari (Hindi / Marathi / Nepali)
  if (/[\u0A00-\u0A7F]/.test(text)) return 'pa-IN'; // Gurmukhi (Punjabi)
  if (/[\u0A80-\u0AFF]/.test(text)) return 'gu-IN'; // Gujarati
  if (/[\u0B00-\u0B7F]/.test(text)) return 'or-IN'; // Odia
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta-IN'; // Tamil
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te-IN'; // Telugu
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn-IN'; // Kannada
  if (/[\u0D00-\u0D7F]/.test(text)) return 'ml-IN'; // Malayalam
  if (/[\u0600-\u06FF]/.test(text)) return 'ur-IN'; // Urdu / Kashmiri / Sindhi

  // Romanized / code-mixed keyword hints (Assamese, Hindi, Punjabi)
  const lower = ` ${text.toLowerCase().replace(/[^a-z\s]/g, ' ')} `;
  const asWords = [
    ' moi ', ' tumi ', ' apuni ', ' tumar ', ' tumak ', ' mor ', ' apunar ',
    ' kenekua ', ' kene ', ' asa ', ' ase ', ' asu ', ' aso ', ' bhal ',
    ' aaji ', ' aji ', ' khobor ', ' dhonyobad ', ' nomoskar ', ' kowa ',
    ' kotha ', ' ghor ', ' ghorote ', ' ghoroloi ', ' aro ', ' aru ', ' jaam ',
    ' hoise ', ' korisa ', ' korise ', ' koribo ', ' korim ', ' parim ', ' para ',
    ' paro ', ' lagise ', ' hobo ', ' ketiya ', ' kio ', ' eta ', ' kiba ',
    ' bonam ', ' khana ', ' bujai ', ' bujisu ', ' neki ', ' nki ', ' choun ',
    ' baideo ', ' deuta ', ' koka ', ' aita ', ' bhaiti ', ' bhonti ', ' axomiya ',
  ];
  const hiWords = [
    ' kaise ', ' kaisa ', ' mujhe ', ' batao ', ' kya ', ' haal ', ' hai ',
    ' nahi ', ' mera ', ' meri ', ' aap ', ' tum ', ' tumhara ', ' shukriya ',
    ' dhanyawad ', ' aaj ', ' hain ', ' kar rahe ', ' karo ', ' mera ', ' mein ',
    ' samjhao ', ' btao ', ' accha ', ' theek ',
  ];
  const paWords = [
    ' tusi ', ' kiven ', ' menu ', ' dasso ', ' sat sri akal ', ' vadiya ',
    ' ki haal ', ' tuhada ', ' kiddan ', ' ki karde ', ' changa ',
  ];

  const asScore = asWords.reduce((s, w) => s + (lower.includes(w) ? 1 : 0), 0);
  const hiScore = hiWords.reduce((s, w) => s + (lower.includes(w) ? 1 : 0), 0);
  const paScore = paWords.reduce((s, w) => s + (lower.includes(w) ? 1 : 0), 0);

  if (asScore >= 1 && (asScore >= 2 || /\b(korisa|koribo|kenekua|nomoskar|dhonyobad|ghorote|ghoroloi|bhal asu|moi bhal|tumar naam)\b/i.test(text)) && asScore >= hiScore && asScore >= paScore) {
    return 'as-IN';
  }
  if (paScore >= 2 && paScore > hiScore && paScore > asScore) return 'pa-IN';
  if (hiScore >= 2 && hiScore > asScore && hiScore > paScore) return 'hi-IN';

  return fallback;
}

export const MULTILINGUAL_STARTERS = [
  {
    title: 'Roman Assamese (Axomiya)',
    prompt: 'Aaji ghorote bhal khana bonam. Easy aro tasty Assamese recipe eta kowa sun.',
  },
  {
    title: 'অসমীয়া (Assamese script)',
    prompt: 'নমস্কাৰ! আজিৰ দিনটো কেনেকৈ ভালকৈ কটাব পাৰি, ৫টা সহজ উপায় কোৱাচোন।',
  },
  {
    title: 'Hinglish (Hindi in English)',
    prompt: 'Mujhe batao aaj ke din ko productive kaise banayein? Short points mein samjhana.',
  },
  {
    title: 'English · Hindi · Assamese',
    prompt: 'Explain in Assamese, Hindi, and English how to connect my phone to this PC over Wi-Fi.',
  },
];
