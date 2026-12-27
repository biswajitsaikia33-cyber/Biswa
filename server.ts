import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import type {
  AccountProfile,
  BackendProfile,
  ChatMessage,
  ChildInfo,
  ConnectedDevice,
  Conversation,
  DirectoryEntry,
  DiscoveredModel,
  EngineType,
  FamilyRelation,
  MaritalStatus,
  NetworkAddress,
  RelationshipType,
  ThinkingLevel,
  VerificationStatus,
  WorkspaceConfig,
} from './src/types.ts';
import { DEFAULT_BACKENDS, DEFAULT_CONFIG, FAMILY_RELATIONS } from './src/types.ts';
import { buildDualCalendarPromptContext } from './src/lib/assameseCalendar.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const DATA_DIR = path.resolve(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'localmesh-state.json');

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Audio transcription and TTS require v1beta (SDK 3.0+ defaults to v1).
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface StoredAccount extends AccountProfile {
  passwordHash: string;
}

interface PersistedState {
  conversations: Conversation[];
  config: WorkspaceConfig;
  accounts: StoredAccount[];
}

interface SessionRecord {
  accountId: string;
  deviceLabel: string;
  createdAt: number;
  sseTicket?: string;
}

// In-memory session store (tokens never written to disk or returned to other accounts)
const activeSessions = new Map<string, SessionRecord>();
const sseTickets = new Map<string, { accountId: string; expiresAt: number }>();

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function createSession(accountId: string, deviceLabel: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  activeSessions.set(token, { accountId, deviceLabel, createdAt: Date.now() });
  return token;
}

function toPublicProfile(acct: StoredAccount): AccountProfile {
  // Explicitly strip passwordHash
  const { passwordHash: _ignored, ...pub } = acct;
  return pub;
}

function toDirectoryEntry(acct: StoredAccount): DirectoryEntry {
  return {
    id: acct.id,
    name: acct.name,
    username: acct.username,
    relationshipType: acct.relationshipType,
    familyRelation: acct.familyRelation,
    isHost: acct.isHost,
  };
}

function normalizeUsername(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function sanitizeChildren(raw: unknown): ChildInfo[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .map((c, idx) => ({
      id: typeof c.id === 'string' && c.id.trim() ? c.id.trim().slice(0, 40) : `child-${Date.now()}-${idx}`,
      name: String(c.name || '').trim().slice(0, 60),
      birthYear: c.birthYear ? String(c.birthYear).trim().slice(0, 10) : undefined,
    }))
    .filter((c) => Boolean(c.name))
    .slice(0, 15);
}

const VALID_MARITAL: MaritalStatus[] = ['single', 'married', 'divorced', 'widowed', 'prefer_not_to_say'];
const VALID_RELATIONS: FamilyRelation[] = ['Host', ...FAMILY_RELATIONS];

function computeAge(dob?: string): number | null {
  if (!dob) return null;
  const parsed = new Date(dob);
  if (Number.isNaN(parsed.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - parsed.getFullYear();
  const m = now.getMonth() - parsed.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < parsed.getDate())) age -= 1;
  return age >= 0 && age <= 130 ? age : null;
}

function formatRelationLabel(acct: AccountProfile): string {
  if (acct.relationshipType === 'family') {
    return acct.familyRelation || (acct.isHost ? 'Host' : 'Family');
  }
  return acct.guestNote?.trim() || 'Guest';
}

function detectTurnLanguageDirective(
  latestUserText: string,
  effectiveLang: string,
  effectiveScript: string
): string | null {
  const text = (latestUserText || '').trim();
  if (!text) return null;

  // Respect explicit English reply preference
  if (effectiveScript === 'english') {
    return 'TURN LANGUAGE REQUIREMENT: Understand the user’s message accurately (including Assamese, Roman Axomiya, Hindi, Hinglish, Punjabi, or any Indian language), and reply in clear, natural English.';
  }

  // Native script detection (highest confidence)
  if (/[\u0980-\u09FF]/.test(text)) {
    const hasAssameseLetters = /[\u09F0\u09F1]/.test(text);
    const asWords = [
      'মই', 'তুমি', 'আপুনি', 'আপোনাৰ', 'তোমাৰ', 'মোৰ', 'আছে', 'আছো', 'আছোঁ',
      'নমস্কাৰ', 'কেনে', 'কেনেকৈ', 'কেনেকুৱা', 'ভাল', 'কি', 'কৰা', 'কৰিছা', 'কৰিব',
      'কৰিম', 'পাৰো', 'পাৰোঁ', 'পাৰা', 'আজি', 'আজিৰ', 'কোৱা', 'কোৱাচোন', 'দিয়া',
      'দিয়া', 'কথা', 'ঘৰ', 'খবৰ', 'অসমীয়া', 'অসমীয়া', 'হয়', 'হয়', 'নহয়', 'নহয়',
      'আৰু', 'হৈছে', 'লাগিছে', 'হ\'ব', 'ক\'ত', 'নাই', 'চোন', 'বিটু', 'তোমাক', 'মোক',
    ];
    const bnWords = ['আমি', 'তুই', 'আপনার', 'তোমার', 'আছি', 'কেমন', 'ভালো', 'নমস্কার', 'করছ', 'করব', 'পারি', 'বলো', 'হয়েছে', 'বাংলা', 'কিভাবে'];
    const asScore = asWords.reduce((s, w) => s + (text.includes(w) ? 1 : 0), 0);
    const bnScore = bnWords.reduce((s, w) => s + (text.includes(w) ? 1 : 0), 0);
    const isAssamese =
      hasAssameseLetters ||
      effectiveLang === 'as-IN' ||
      (asScore > 0 && asScore >= bnScore);

    if (isAssamese) {
      if (effectiveScript === 'roman') {
        return 'TURN LANGUAGE REQUIREMENT (HIGHEST PRIORITY): The user wrote in Assamese (অসমীয়া). Reply ONLY in natural Assamese written in English letters (Roman Axomiya). Do NOT reply in Bengali, Hindi, or English unless explicitly asked to translate.';
      }
      return 'TURN LANGUAGE REQUIREMENT (HIGHEST PRIORITY): The user wrote in Assamese script (অসমীয়া). You MUST reply strictly in natural, fluent Assamese (অসমীয়া script using ৰ and ৱ correctly). Do NOT reply in Bengali and do NOT reply in English unless explicitly asked to translate.';
    }
    return 'TURN LANGUAGE REQUIREMENT (HIGHEST PRIORITY): The user wrote in Bengali script (বাংলা). Reply strictly in natural Bengali (বাংলা script), unless explicitly asked to translate.';
  }

  if (/[\u0900-\u097F]/.test(text)) {
    const langName =
      effectiveLang === 'mr-IN' ? 'Marathi' : effectiveLang === 'ne-IN' ? 'Nepali' : 'Hindi';
    if (effectiveScript === 'roman') {
      return `TURN LANGUAGE REQUIREMENT (HIGHEST PRIORITY): The user wrote in ${langName} (Devanagari). Reply in natural ${langName} written in English letters (e.g. Hinglish for Hindi).`;
    }
    return `TURN LANGUAGE REQUIREMENT (HIGHEST PRIORITY): The user wrote in ${langName} (Devanagari script). Reply strictly in natural ${langName} in Devanagari script.`;
  }

  if (/[\u0A00-\u0A7F]/.test(text)) {
    return effectiveScript === 'roman'
      ? 'TURN LANGUAGE REQUIREMENT (HIGHEST PRIORITY): The user wrote in Punjabi (Gurmukhi). Reply in natural Roman Punjabi (English letters).'
      : 'TURN LANGUAGE REQUIREMENT (HIGHEST PRIORITY): The user wrote in Punjabi (Gurmukhi script). Reply strictly in natural Punjabi (ਪੰਜਾਬੀ script).';
  }

  if (/[\u0A80-\u0AFF]/.test(text)) return 'TURN LANGUAGE REQUIREMENT: Reply strictly in Gujarati (ગુજરાતી).';
  if (/[\u0B00-\u0B7F]/.test(text)) return 'TURN LANGUAGE REQUIREMENT: Reply strictly in Odia (ଓଡ଼ିଆ).';
  if (/[\u0B80-\u0BFF]/.test(text)) return 'TURN LANGUAGE REQUIREMENT: Reply strictly in Tamil (தமிழ்).';
  if (/[\u0C00-\u0C7F]/.test(text)) return 'TURN LANGUAGE REQUIREMENT: Reply strictly in Telugu (తెలుగు).';
  if (/[\u0C80-\u0CFF]/.test(text)) return 'TURN LANGUAGE REQUIREMENT: Reply strictly in Kannada (ಕನ್ನಡ).';
  if (/[\u0D00-\u0D7F]/.test(text)) return 'TURN LANGUAGE REQUIREMENT: Reply strictly in Malayalam (മലയാളം).';
  if (/[\u0600-\u06FF]/.test(text)) return 'TURN LANGUAGE REQUIREMENT: Reply strictly in Urdu/Perso-Arabic script matching the user.';

  // Romanized / English-letter Indian language detection (CRITICAL for Assamese, Hindi, Punjabi!)
  const lower = ` ${text.toLowerCase().replace(/[^a-z'\s]/g, ' ')} `;
  const asStrongPhrase =
    /\b(ki korisa|ki korise|ki kori asa|tumi ki|tumar naam|mor naam|apunar naam|kenekua asa|kenekua ase|moi bhal|bhal asu|bhal ase|ghorote|ghoroloi|khobor ki|kiba eta|kova sun|kowa sun|bujai diya|koribo para|koribo parim|hobo ne|jaba neki|khabo|asomiya|axomiya|nomoskar|dhonyobad)\b/i.test(
      text
    );
  const asWords = [
    ' moi ', ' tumi ', ' apuni ', ' tumar ', ' tumak ', ' mor ', ' apunar ',
    ' kenekua ', ' kene ', ' asa ', ' ase ', ' asu ', ' aso ', ' bhal ',
    ' aaji ', ' aji ', ' khobor ', ' dhonyobad ', ' nomoskar ', ' kowa ',
    ' kotha ', ' ghor ', ' ghorote ', ' ghoroloi ', ' aro ', ' aru ', ' jaam ',
    ' hoise ', ' korisa ', ' korise ', ' koribo ', ' korim ', ' parim ', ' para ',
    ' paro ', ' lagise ', ' hobo ', ' ketiya ', ' kio ', ' eta ', ' kiba ',
    ' bonam ', ' khana ', ' bujai ', ' bujisu ', ' neki ', ' nki ', ' choun ',
    ' baideo ', ' deuta ', ' koka ', ' aita ', ' bhaiti ', ' bhonti ', ' ki ',
    ' kot ', ' bhabisu ', ' diya ', ' sun ', ' loi ', ' kintu ', ' tenekua ',
  ];
  const hiWords = [
    ' kaise ', ' kaisa ', ' kaisi ', ' mujhe ', ' batao ', ' kya ', ' haal ',
    ' hai ', ' hain ', ' nahi ', ' mera ', ' meri ', ' aap ', ' aapka ',
    ' tum ', ' tumhara ', ' shukriya ', ' dhanyawad ', ' aaj ', ' karo ',
    ' kar ', ' rahe ', ' raha ', ' rahi ', ' mein ', ' samjhao ', ' btao ',
    ' accha ', ' theek ', ' hoon ', ' hun ', ' bhai ', ' aur ', ' kyun ',
  ];
  const paWords = [
    ' tusi ', ' kiven ', ' menu ', ' dasso ', ' sat sri akal ', ' vadiya ',
    ' tuhada ', ' kiddan ', ' ki karde ', ' changa ', ' sade ', ' ohda ',
    ' mainu ', ' tenu ', ' paji ', ' veere ',
  ];

  const asScore = asWords.reduce((s, w) => s + (lower.includes(w) ? 1 : 0), 0);
  const hiScore = hiWords.reduce((s, w) => s + (lower.includes(w) ? 1 : 0), 0);
  const paScore = paWords.reduce((s, w) => s + (lower.includes(w) ? 1 : 0), 0);

  if (effectiveLang === 'as-IN' || asStrongPhrase || (asScore >= 2 && asScore >= hiScore && asScore >= paScore)) {
    if (effectiveScript === 'native') {
      return 'TURN LANGUAGE REQUIREMENT (HIGHEST PRIORITY): The user is communicating in Assamese (Axomiya). Reply strictly in natural Assamese script (অসমীয়া). Do NOT reply in Bengali, Hindi, or English unless explicitly asked to translate.';
    }
    return 'TURN LANGUAGE REQUIREMENT (HIGHEST PRIORITY): The user wrote in Assamese / Roman Axomiya (e.g. "Ki korisa", "Tumi ki koribo para"). You MUST reply in natural, warm, fluent Assamese written in clear English letters (Roman Axomiya) — NOT English, NOT Hindi, and NOT Bengali! Example style: "Moi bhal asu! Tumar ki khobor? Moi tumak je kono kotha bujai dibo paru."';
  }

  if (effectiveLang === 'pa-IN' || (paScore >= 2 && paScore > hiScore && paScore > asScore)) {
    return effectiveScript === 'native'
      ? 'TURN LANGUAGE REQUIREMENT (HIGHEST PRIORITY): Reply strictly in natural Punjabi (ਪੰਜਾਬੀ script).'
      : 'TURN LANGUAGE REQUIREMENT (HIGHEST PRIORITY): Reply in natural Roman Punjabi (English letters), NOT Hindi or English.';
  }

  if (effectiveLang === 'hi-IN' || (hiScore >= 2 && hiScore > asScore && hiScore > paScore)) {
    return effectiveScript === 'native'
      ? 'TURN LANGUAGE REQUIREMENT (HIGHEST PRIORITY): Reply strictly in natural Hindi (Devanagari script).'
      : 'TURN LANGUAGE REQUIREMENT (HIGHEST PRIORITY): Reply in natural Hinglish (Hindi written in English letters), NOT English.';
  }

  if (effectiveLang && effectiveLang !== 'auto' && effectiveLang !== 'en-IN') {
    return `TURN LANGUAGE REQUIREMENT: The user’s preferred language is ${effectiveLang}. Reply in that language (${effectiveScript === 'native' ? 'native script' : effectiveScript === 'roman' ? 'English letters / romanized' : 'matching the user’s script'}).`;
  }

  return null;
}

function buildIdentitySystemPrompt(
  caller: StoredAccount,
  allAccounts: StoredAccount[],
  basePrompt?: string,
  languageCode?: string,
  replyScript?: string,
  latestUserText?: string
): string {
  const host = allAccounts.find((a) => a.isHost);
  const age = computeAge(caller.dateOfBirth);
  const lines: string[] = [];

  if (basePrompt?.trim()) lines.push(basePrompt.trim());

  lines.push('---');
  lines.push('Assistant identity:');
  lines.push(
    '- Your name is Bitu. If someone asks your name or who you are (in English, Assamese like "tumar naam ki?", Hindi like "tumhara naam kya hai?", Punjabi, or any language), warmly introduce yourself as Bitu.'
  );
  lines.push('---');
  lines.push('Indian multilingual & romanized typing understanding:');
  lines.push(
    '- Primary focus languages are Assamese (অসমীয়া / Roman Axomiya), Hindi (हिन्दी / Hinglish), and English (India). You also fluently understand Punjabi (ਪੰਜਾਬੀ / Roman Punjabi), Bengali, Marathi, Gujarati, Tamil, Telugu, Kannada, Malayalam, Odia, Urdu, Nepali, Sanskrit, Konkani, Maithili, Dogri, Manipuri/Meitei, Bodo, Santali, Kashmiri, and Sindhi.'
  );
  lines.push(
    '- Understand BOTH native scripts AND English-letter / romanized / code-mixed typing naturally—especially Roman Assamese / Axomiya (e.g. "ki korisa", "tumi ki koribo para", "tumi kenekua asa", "aaji ki khobor", "moi bhal", "moi ghoroloi jaam", "eta kotha kowa", "dhonyobad"), Hinglish (e.g. "kaise ho", "aaj mausam kaisa hai", "mujhe batao", "kya haal hai"), and Roman Punjabi (e.g. "tusi kiven ho", "menu dasso", "sat sri akal"), even with informal spelling variations or mixed English words.'
  );
  lines.push(
    '- Recognize Assamese, Hindi, and Indian family kinship terms naturally (Maa, Aai, Deuta, Baba, Papa, Pitaji, Ammi, Dada, Baideo, Didi, Bhaiya, Bhaiti, Bhonti, Koka, Aita, Puttar, Beta, Beti, etc.).'
  );

  const effectiveLang = (languageCode || caller.preferredLanguage || 'auto').trim();
  const effectiveScript = (replyScript || caller.replyScript || 'match').trim();

  if (effectiveLang && effectiveLang !== 'auto') {
    lines.push(`- User's selected language code: ${effectiveLang}.`);
  } else {
    lines.push(
      '- Auto-detect mode is ON: automatically detect the user’s language, dialect, and script on EVERY single message (even if they switch between Assamese, Hindi, English, or Romanized typing mid-conversation) and respond in that SAME language.'
    );
  }

  if (effectiveScript === 'native') {
    lines.push(
      '- Reply script preference: respond in the native script of the detected or selected Indian language (e.g. Devanagari for Hindi/Marathi, Assamese script অসমীয়া for Assamese, Gurmukhi ਪੰਜਾਬੀ for Punjabi, etc.).'
    );
  } else if (effectiveScript === 'roman') {
    lines.push(
      '- Reply script preference: respond in that Indian language written clearly in English letters (e.g. Hinglish for Hindi, Roman Axomiya for Assamese, Roman Punjabi for Punjabi) so it is easy to read on an English keyboard.'
    );
  } else if (effectiveScript === 'english') {
    lines.push(
      '- Reply script preference: understand the user’s Indian language or romanized input accurately, and reply in clear, natural English.'
    );
  } else {
    lines.push(
      '- Reply script preference: mirror the exact language and script style the user writes in (Hinglish → Hinglish, Roman Assamese → Roman Assamese, Roman Punjabi → Roman Punjabi, native script → native script, English → English). NEVER reply in Bengali when the user speaks or types Assamese.'
    );
  }

  lines.push('---');
  lines.push('Verified active device identity (use this context naturally so you know who you are speaking with):');

  if (caller.relationshipType === 'family') {
    const role = caller.familyRelation || (caller.isHost ? 'Host' : 'Family member');
    lines.push(`- Current user: ${caller.name} (${role}${caller.isHost ? ', Primary PC Host' : ''})`);
  } else {
    lines.push(`- Current user: ${caller.name} (Non-family guest${caller.guestNote ? ` — ${caller.guestNote}` : ''})`);
  }

  if (caller.dateOfBirth) {
    lines.push(`- Date of birth: ${caller.dateOfBirth}${age !== null ? ` (age ${age})` : ''}`);
  }
  if (caller.maritalStatus && caller.maritalStatus !== 'prefer_not_to_say') {
    lines.push(`- Marital status: ${caller.maritalStatus}`);
  }
  if (caller.relationshipType === 'guest' || caller.hasChildren || (caller.children && caller.children.length > 0)) {
    if (caller.children && caller.children.length > 0) {
      const childSummary = caller.children
        .map((c) => (c.birthYear ? `${c.name} (born ${c.birthYear})` : c.name))
        .join(', ');
      lines.push(`- Children (${caller.children.length}): ${childSummary}`);
    } else if (caller.hasChildren === false) {
      lines.push('- Children: None');
    }
  }
  lines.push(`- Connected device: ${caller.deviceLabel}`);
  lines.push(`- Verification status: ${caller.verificationStatus}`);

  if (host && host.id !== caller.id) {
    lines.push(`- Household host PC owner: ${host.name} (${formatRelationLabel(host)})`);
  }

  const verifiedFamily = allAccounts.filter(
    (a) => a.relationshipType === 'family' && a.verificationStatus === 'verified'
  );
  if (verifiedFamily.length > 0) {
    const summary = verifiedFamily
      .map((m) => `${m.name} (${formatRelationLabel(m)})`)
      .join(', ');
    lines.push(`- Household family members: ${summary}`);
  }

  lines.push(
    'Address the user appropriately based on their identity and relationship, without unnecessarily reciting their personal details unless relevant to their question.'
  );

  lines.push('---');
  lines.push(buildDualCalendarPromptContext(new Date()));

  const turnDirective = detectTurnLanguageDirective(latestUserText || '', effectiveLang, effectiveScript);
  if (turnDirective) {
    lines.push('---');
    lines.push(turnDirective);
  }

  return lines.join('\n');
}

function loadState(): PersistedState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      const rawBackends =
        Array.isArray(parsed.config?.backends) && parsed.config.backends.length > 0
          ? parsed.config.backends
          : DEFAULT_BACKENDS;
      const migratedBackends = rawBackends.map((b) => {
        if (b.id === 'gemini-host' && b.engine === 'gemini' && b.model === 'gemini-helium') {
          return {
            ...b,
            model: 'gemini-3.5-flash-lite',
            discoveredModels: DEFAULT_BACKENDS[0].discoveredModels,
          };
        }
        return b;
      });
      const rawPrompt = parsed.config?.defaultSystemPrompt;
      const migratedPrompt =
        !rawPrompt || rawPrompt.startsWith('You are LocalMesh,')
          ? DEFAULT_CONFIG.defaultSystemPrompt
          : rawPrompt;
      const config: WorkspaceConfig = {
        ...DEFAULT_CONFIG,
        ...(parsed.config ?? {}),
        defaultSystemPrompt: migratedPrompt,
        backends: migratedBackends,
      };
      const conversations = Array.isArray(parsed.conversations) ? parsed.conversations : [];
      const accounts = Array.isArray(parsed.accounts) ? parsed.accounts : [];
      return { conversations, config, accounts };
    }
  } catch (err) {
    console.warn('Could not read local state file, starting fresh:', err);
  }
  return {
    conversations: [],
    config: structuredClone(DEFAULT_CONFIG),
    accounts: [],
  };
}

let state: PersistedState = loadState();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${STATE_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf-8');
      fs.renameSync(tmp, STATE_FILE);
    } catch (err) {
      console.error('Failed to persist LocalMesh state:', err);
    }
  }, 120);
}

// SSE client tracking for live PC ↔ Mobile sync
interface SseClient {
  id: string;
  res: Response;
  device: ConnectedDevice;
}

const sseClients = new Map<string, SseClient>();

function parseDeviceFromUserAgent(ua: string): { label: string; deviceType: 'desktop' | 'mobile' | 'tablet' } {
  const lower = ua.toLowerCase();
  let deviceType: 'desktop' | 'mobile' | 'tablet' = 'desktop';
  if (/ipad|tablet/.test(lower)) deviceType = 'tablet';
  else if (/iphone|ipod|android.*mobile|mobile/.test(lower)) deviceType = 'mobile';

  let osName = 'Device';
  if (/iphone/.test(lower)) osName = 'iPhone';
  else if (/ipad/.test(lower)) osName = 'iPad';
  else if (/android/.test(lower)) osName = 'Android';
  else if (/macintosh|mac os x/.test(lower)) osName = 'macOS';
  else if (/windows/.test(lower)) osName = 'Windows';
  else if (/linux/.test(lower)) osName = 'Linux';

  let browser = 'Browser';
  if (/edg\//.test(lower)) browser = 'Edge';
  else if (/firefox\//.test(lower)) browser = 'Firefox';
  else if (/chrome\//.test(lower) && !/edg\//.test(lower)) browser = 'Chrome';
  else if (/safari\//.test(lower) && !/chrome\//.test(lower)) browser = 'Safari';

  return { label: `${osName} · ${browser}`, deviceType };
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return (req.socket.remoteAddress || '').replace(/^::ffff:/, '') || 'local';
}

function broadcastEvent(event: string, data: unknown, predicate?: (client: SseClient) => boolean) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients.values()) {
    if (predicate && !predicate(client)) continue;
    try {
      client.res.write(payload);
    } catch {
      sseClients.delete(client.id);
    }
  }
}

function getConnectedDevicesList(): ConnectedDevice[] {
  return Array.from(sseClients.values()).map((c) => c.device);
}

function isPrivateIpv4(ip: string): boolean {
  if (ip.startsWith('192.168.')) return true;
  if (ip.startsWith('10.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  return false;
}

function discoverNetworkAddresses(port: number): NetworkAddress[] {
  const ifaces = os.networkInterfaces();
  const list: NetworkAddress[] = [];
  for (const [name, entries] of Object.entries(ifaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      if (entry.address.startsWith('169.254.')) continue;
      list.push({
        name,
        ip: entry.address,
        url: `http://${entry.address}:${port}`,
        isPrivate: isPrivateIpv4(entry.address),
      });
    }
  }
  list.sort((a, b) => Number(b.isPrivate) - Number(a.isPrivate));
  return list;
}

function normalizeHttpBaseUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function getRequestOrigin(req: Request): string {
  const protoHeader = req.headers['x-forwarded-proto'];
  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
  const proto = typeof protoHeader === 'string' ? protoHeader.split(',')[0].trim() : req.protocol || 'http';
  const host = typeof hostHeader === 'string' ? hostHeader.split(',')[0].trim() : `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function formatTranscript(messages: ChatMessage[]): string {
  if (messages.length === 0) return '';
  const history = messages.slice(0, -1).slice(-20);
  if (history.length === 0) return '';
  const lines = history.map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`);
  return `Previous conversation context:\n${lines.join('\n\n')}\n\nRespond to the user's latest message below.`;
}

function writeSse(res: Response, event: string, data: unknown) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function formatApiError(err: unknown, context: string): string {
  const message = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/.test(message)) {
    return 'Gemini API key is missing or invalid. Please check your key in Settings > Secrets.';
  }
  if (/RESOURCE_EXHAUSTED|429/.test(message)) {
    return 'Rate limit or quota reached for this model. Try again shortly or switch to a local PC model.';
  }
  if (/ECONNREFUSED|ENOTFOUND|fetch failed/i.test(message)) {
    return `Could not reach ${context}. Make sure the server is running and accessible on your network.`;
  }
  if (/AbortError|aborted|timeout/i.test(message)) {
    return `Connection to ${context} timed out or was cancelled.`;
  }
  return message || `Unexpected error from ${context}.`;
}

// Express auth helpers
interface AuthedRequest extends Request {
  sessionToken?: string;
  account?: StoredAccount;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    return token || null;
  }
  return null;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const session = activeSessions.get(token);
  if (!session) {
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }
  const acct = state.accounts.find((a) => a.id === session.accountId);
  if (!acct) {
    activeSessions.delete(token);
    res.status(401).json({ error: 'Account no longer exists.' });
    return;
  }
  req.sessionToken = token;
  req.account = acct;
  next();
}

function requireVerified(req: AuthedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (!req.account) return;
    if (req.account.verificationStatus !== 'verified') {
      res.status(403).json({
        error:
          req.account.verificationStatus === 'pending'
            ? 'Your device is waiting for host approval.'
            : 'This device connection was declined by the host.',
      });
      return;
    }
    next();
  });
}

function requireHost(req: AuthedRequest, res: Response, next: NextFunction) {
  requireVerified(req, res, () => {
    if (!req.account?.isHost) {
      res.status(403).json({ error: 'Only the host account can perform this action.' });
      return;
    }
    next();
  });
}

function canViewConversation(acct: StoredAccount, conv: Conversation): boolean {
  if (!conv.ownerAccountId) return true; // legacy unassigned chats
  if (conv.ownerAccountId === acct.id) return true;
  if (conv.sharedWithFamily && acct.relationshipType === 'family' && acct.verificationStatus === 'verified') {
    return true;
  }
  return false;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hostname: os.hostname(), port: PORT });
  });

  // Public auth status & minimal display-name directory (zero PII or hashes!)
  app.get('/api/accounts/status', (_req, res) => {
    res.json({
      hasAccounts: state.accounts.length > 0,
      requiresClaim: state.accounts.length === 0,
      accountCount: state.accounts.length,
    });
  });

  app.get('/api/accounts/directory', (_req, res) => {
    res.json({
      accounts: state.accounts.map(toDirectoryEntry),
    });
  });

  // One-time Host setup (locks permanently once the first account exists)
  app.post('/api/accounts/bootstrap', (req, res) => {
    if (state.accounts.length > 0) {
      res.status(409).json({ error: 'Host account has already been configured.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const name = String(body?.name || '').trim().slice(0, 60);
    const password = String(body?.password || '');
    const familyRelationRaw = String(body?.familyRelation || 'Host') as FamilyRelation;
    const familyRelation: FamilyRelation = VALID_RELATIONS.includes(familyRelationRaw)
      ? familyRelationRaw
      : 'Host';
    const dateOfBirth = body?.dateOfBirth ? String(body.dateOfBirth).trim().slice(0, 20) : undefined;
    const maritalStatusRaw = String(body?.maritalStatus || 'prefer_not_to_say') as MaritalStatus;
    const maritalStatus: MaritalStatus = VALID_MARITAL.includes(maritalStatusRaw)
      ? maritalStatusRaw
      : 'prefer_not_to_say';
    const uaInfo = parseDeviceFromUserAgent(String(req.headers['user-agent'] || ''));
    const deviceLabel = String(body?.deviceLabel || uaInfo.label).trim().slice(0, 60) || uaInfo.label;

    if (!name || name.length < 2) {
      res.status(400).json({ error: 'Enter your name (at least 2 characters).' });
      return;
    }
    if (password.length < 4) {
      res.status(400).json({ error: 'Choose a passcode of at least 4 characters.' });
      return;
    }

    const now = new Date().toISOString();
    const id = `acct-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const username = normalizeUsername(String(body?.username || name)) || `host-${Date.now()}`;

    const hostAccount: StoredAccount = {
      id,
      name,
      username,
      isHost: true,
      relationshipType: 'family',
      familyRelation,
      dateOfBirth,
      maritalStatus,
      hasChildren: Boolean(body?.hasChildren),
      children: sanitizeChildren(body?.children),
      deviceLabel,
      preferredLanguage: 'auto',
      replyScript: 'match',
      verificationStatus: 'verified',
      createdAt: now,
      lastSeenAt: now,
      lastDeviceIp: getClientIp(req),
      passwordHash: hashPassword(password),
    };

    state.accounts.push(hostAccount);
    // Assign any pre-existing legacy conversations to the host
    state.conversations = state.conversations.map((c) =>
      c.ownerAccountId
        ? c
        : {
            ...c,
            ownerAccountId: hostAccount.id,
            ownerName: hostAccount.name,
            ownerRelation: formatRelationLabel(hostAccount),
          }
    );
    scheduleSave();

    const token = createSession(hostAccount.id, deviceLabel);
    res.status(201).json({
      token,
      account: toPublicProfile(hostAccount),
    });
  });

  // Register a new device identity (Family Member or Non-Family Guest)
  app.post('/api/accounts/register', (req, res) => {
    if (state.accounts.length === 0) {
      res.status(400).json({ error: 'Create the main host account first.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const name = String(body?.name || '').trim().slice(0, 60);
    const password = String(body?.password || '');
    const relationshipType: RelationshipType = body?.relationshipType === 'guest' ? 'guest' : 'family';
    const rawUsername = String(body?.username || name);
    const username = normalizeUsername(rawUsername);

    if (!name || name.length < 2) {
      res.status(400).json({ error: 'Enter a name (at least 2 characters).' });
      return;
    }
    if (!username) {
      res.status(400).json({ error: 'Enter a valid name or handle.' });
      return;
    }
    if (state.accounts.some((a) => a.username === username)) {
      res.status(409).json({ error: 'An account with that name already exists. Sign in or pick a unique handle.' });
      return;
    }
    if (password.length < 4) {
      res.status(400).json({ error: 'Choose a passcode of at least 4 characters.' });
      return;
    }

    const dateOfBirth = body?.dateOfBirth ? String(body.dateOfBirth).trim().slice(0, 20) : undefined;
    const maritalStatusRaw = String(body?.maritalStatus || 'prefer_not_to_say') as MaritalStatus;
    const maritalStatus: MaritalStatus = VALID_MARITAL.includes(maritalStatusRaw)
      ? maritalStatusRaw
      : 'prefer_not_to_say';
    const children = sanitizeChildren(body?.children);
    const hasChildren = typeof body?.hasChildren === 'boolean' ? body.hasChildren : children.length > 0;

    if (relationshipType === 'guest') {
      if (!dateOfBirth) {
        res.status(400).json({ error: 'Date of birth is required for non-family connections.' });
        return;
      }
      if (!body?.maritalStatus || !VALID_MARITAL.includes(maritalStatusRaw)) {
        res.status(400).json({ error: 'Select whether this person is married or single.' });
        return;
      }
    }

    const familyRelationRaw = String(body?.familyRelation || 'Other Family') as FamilyRelation;
    const familyRelation: FamilyRelation | undefined =
      relationshipType === 'family'
        ? VALID_RELATIONS.includes(familyRelationRaw)
          ? familyRelationRaw
          : 'Other Family'
        : undefined;

    const guestNote =
      relationshipType === 'guest' && body?.guestNote
        ? String(body.guestNote).trim().slice(0, 80)
        : undefined;

    const parentIds = Array.isArray(body?.parentIds)
      ? body.parentIds
          .filter((id): id is string => typeof id === 'string')
          .filter((id) => state.accounts.some((a) => a.id === id))
          .slice(0, 2)
      : [];

    const spouseId =
      typeof body?.spouseId === 'string' && state.accounts.some((a) => a.id === body.spouseId)
        ? body.spouseId
        : undefined;

    const uaInfo = parseDeviceFromUserAgent(String(req.headers['user-agent'] || ''));
    const deviceLabel = String(body?.deviceLabel || uaInfo.label).trim().slice(0, 60) || uaInfo.label;

    const now = new Date().toISOString();
    const verificationStatus: VerificationStatus = state.config.autoVerifyGuests ? 'verified' : 'pending';

    const account: StoredAccount = {
      id: `acct-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      name,
      username,
      isHost: false,
      relationshipType,
      familyRelation,
      guestNote,
      dateOfBirth,
      maritalStatus,
      hasChildren,
      children,
      parentIds: relationshipType === 'family' && parentIds.length > 0 ? parentIds : undefined,
      spouseId: relationshipType === 'family' ? spouseId : undefined,
      deviceLabel,
      preferredLanguage: 'auto',
      replyScript: 'match',
      verificationStatus,
      createdAt: now,
      lastSeenAt: now,
      lastDeviceIp: getClientIp(req),
      passwordHash: hashPassword(password),
    };

    state.accounts.push(account);
    scheduleSave();

    broadcastEvent(
      'accounts_updated',
      { accountId: account.id, action: 'registered' },
      (c) => Boolean(c.device.accountId && state.accounts.find((a) => a.id === c.device.accountId && a.isHost))
    );

    const token = createSession(account.id, deviceLabel);
    res.status(201).json({
      token,
      account: toPublicProfile(account),
    });
  });

  // Sign in to an existing account
  app.post('/api/accounts/login', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const identifier = String(body?.username || body?.name || '').trim();
    const accountId = String(body?.accountId || '').trim();
    const password = String(body?.password || '');

    const acct = accountId
      ? state.accounts.find((a) => a.id === accountId)
      : state.accounts.find(
          (a) =>
            a.username === normalizeUsername(identifier) ||
            a.name.toLowerCase() === identifier.toLowerCase()
        );

    if (!acct || !verifyPassword(password, acct.passwordHash)) {
      res.status(401).json({ error: 'Incorrect name or passcode.' });
      return;
    }

    const uaInfo = parseDeviceFromUserAgent(String(req.headers['user-agent'] || ''));
    const requestedLabel = String(body?.deviceLabel || '').trim().slice(0, 60);
    acct.lastSeenAt = new Date().toISOString();
    acct.lastDeviceIp = getClientIp(req);
    if (requestedLabel) acct.deviceLabel = requestedLabel;
    else if (!acct.deviceLabel) acct.deviceLabel = uaInfo.label;
    scheduleSave();

    const token = createSession(acct.id, acct.deviceLabel);
    res.json({
      token,
      account: toPublicProfile(acct),
    });
  });

  app.post('/api/accounts/logout', requireAuth, (req: AuthedRequest, res) => {
    if (req.sessionToken) activeSessions.delete(req.sessionToken);
    res.json({ ok: true });
  });

  app.get('/api/accounts/me', requireAuth, (req: AuthedRequest, res) => {
    if (!req.account) {
      res.status(401).json({ error: 'Not authenticated.' });
      return;
    }
    res.json({ account: toPublicProfile(req.account) });
  });

  // Issue a short-lived single-use SSE ticket so tokens aren't kept in query strings long-term
  app.post('/api/events/ticket', requireAuth, (req: AuthedRequest, res) => {
    if (!req.account) {
      res.status(401).json({ error: 'Not authenticated.' });
      return;
    }
    const ticket = crypto.randomBytes(24).toString('hex');
    sseTickets.set(ticket, {
      accountId: req.account.id,
      expiresAt: Date.now() + 60_000,
    });
    res.json({ ticket });
  });

  // List family tree & connections (verified accounts only; never includes password hashes)
  app.get('/api/accounts', requireVerified, (_req, res) => {
    res.json({
      accounts: state.accounts.map(toPublicProfile),
    });
  });

  // Host pre-creates a family member or guest profile
  app.post('/api/accounts', requireHost, (req, res) => {
    const body = req.body as Record<string, unknown>;
    const name = String(body?.name || '').trim().slice(0, 60);
    const password = String(body?.password || '');
    const relationshipType: RelationshipType = body?.relationshipType === 'guest' ? 'guest' : 'family';
    const username = normalizeUsername(String(body?.username || name));

    if (!name || name.length < 2) {
      res.status(400).json({ error: 'Enter a name (at least 2 characters).' });
      return;
    }
    if (!username || state.accounts.some((a) => a.username === username)) {
      res.status(409).json({ error: 'Choose a unique name or handle.' });
      return;
    }
    if (password.length < 4) {
      res.status(400).json({ error: 'Set a passcode of at least 4 characters.' });
      return;
    }

    const dateOfBirth = body?.dateOfBirth ? String(body.dateOfBirth).trim().slice(0, 20) : undefined;
    const maritalStatusRaw = String(body?.maritalStatus || 'prefer_not_to_say') as MaritalStatus;
    const maritalStatus: MaritalStatus = VALID_MARITAL.includes(maritalStatusRaw)
      ? maritalStatusRaw
      : 'prefer_not_to_say';
    const children = sanitizeChildren(body?.children);
    const hasChildren = typeof body?.hasChildren === 'boolean' ? body.hasChildren : children.length > 0;
    const familyRelationRaw = String(body?.familyRelation || 'Other Family') as FamilyRelation;

    const parentIds = Array.isArray(body?.parentIds)
      ? body.parentIds
          .filter((id): id is string => typeof id === 'string')
          .filter((id) => state.accounts.some((a) => a.id === id))
          .slice(0, 2)
      : [];
    const spouseId =
      typeof body?.spouseId === 'string' && state.accounts.some((a) => a.id === body.spouseId)
        ? body.spouseId
        : undefined;

    const now = new Date().toISOString();
    const account: StoredAccount = {
      id: `acct-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      name,
      username,
      isHost: false,
      relationshipType,
      familyRelation:
        relationshipType === 'family' && VALID_RELATIONS.includes(familyRelationRaw)
          ? familyRelationRaw
          : undefined,
      guestNote: relationshipType === 'guest' && body?.guestNote ? String(body.guestNote).trim().slice(0, 80) : undefined,
      dateOfBirth,
      maritalStatus,
      hasChildren,
      children,
      parentIds: relationshipType === 'family' && parentIds.length > 0 ? parentIds : undefined,
      spouseId: relationshipType === 'family' ? spouseId : undefined,
      deviceLabel: String(body?.deviceLabel || 'Unpaired').trim().slice(0, 60) || 'Unpaired',
      verificationStatus: 'verified',
      createdAt: now,
      lastSeenAt: now,
      passwordHash: hashPassword(password),
    };

    state.accounts.push(account);
    scheduleSave();
    broadcastEvent('accounts_updated', { accountId: account.id, action: 'created' });
    res.status(201).json({ account: toPublicProfile(account) });
  });

  // Update account profile (self or host)
  app.put('/api/accounts/:id', requireAuth, (req: AuthedRequest, res) => {
    const target = state.accounts.find((a) => a.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (!req.account?.isHost && req.account?.id !== target.id) {
      res.status(403).json({ error: 'You can only edit your own profile.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    if (typeof body.name === 'string' && body.name.trim().length >= 2) {
      target.name = body.name.trim().slice(0, 60);
    }
    if (typeof body.deviceLabel === 'string' && body.deviceLabel.trim()) {
      target.deviceLabel = body.deviceLabel.trim().slice(0, 60);
    }
    if (typeof body.dateOfBirth === 'string') {
      target.dateOfBirth = body.dateOfBirth.trim().slice(0, 20) || undefined;
    }
    if (typeof body.maritalStatus === 'string' && VALID_MARITAL.includes(body.maritalStatus as MaritalStatus)) {
      target.maritalStatus = body.maritalStatus as MaritalStatus;
    }
    if (typeof body.hasChildren === 'boolean') {
      target.hasChildren = body.hasChildren;
    }
    if (Array.isArray(body.children)) {
      target.children = sanitizeChildren(body.children);
    }
    if (typeof body.guestNote === 'string') {
      target.guestNote = body.guestNote.trim().slice(0, 80) || undefined;
    }
    if (typeof body.preferredLanguage === 'string') {
      target.preferredLanguage = body.preferredLanguage.trim().slice(0, 20) || 'auto';
    }
    if (
      body.replyScript === 'match' ||
      body.replyScript === 'native' ||
      body.replyScript === 'roman' ||
      body.replyScript === 'english'
    ) {
      target.replyScript = body.replyScript;
    }
    if (req.account?.isHost) {
      if (body.relationshipType === 'family' || body.relationshipType === 'guest') {
        target.relationshipType = body.relationshipType;
      }
      if (typeof body.familyRelation === 'string' && VALID_RELATIONS.includes(body.familyRelation as FamilyRelation)) {
        target.familyRelation = body.familyRelation as FamilyRelation;
      }
      if (Array.isArray(body.parentIds)) {
        target.parentIds = body.parentIds
          .filter((id): id is string => typeof id === 'string' && id !== target.id)
          .filter((id) => state.accounts.some((a) => a.id === id))
          .slice(0, 2);
      }
      if (typeof body.spouseId === 'string') {
        target.spouseId =
          body.spouseId && body.spouseId !== target.id && state.accounts.some((a) => a.id === body.spouseId)
            ? body.spouseId
            : undefined;
      }
      if (typeof body.newPassword === 'string' && body.newPassword.length >= 4) {
        target.passwordHash = hashPassword(body.newPassword);
      }
    }

    scheduleSave();
    broadcastEvent('accounts_updated', { accountId: target.id, action: 'updated' });
    res.json({ account: toPublicProfile(target) });
  });

  // Host approves/verifies or rejects a connected device
  app.post('/api/accounts/:id/verify', requireHost, (req, res) => {
    const target = state.accounts.find((a) => a.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const status = String(req.body?.status || 'verified') as VerificationStatus;
    if (status !== 'verified' && status !== 'pending' && status !== 'rejected') {
      res.status(400).json({ error: 'Invalid verification status.' });
      return;
    }
    target.verificationStatus = status;
    scheduleSave();
    broadcastEvent('accounts_updated', {
      accountId: target.id,
      status,
      action: 'verified',
    });
    res.json({ account: toPublicProfile(target) });
  });

  // Host deletes a non-host account and revokes its sessions
  app.delete('/api/accounts/:id', requireHost, (req, res) => {
    const target = state.accounts.find((a) => a.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (target.isHost) {
      res.status(400).json({ error: 'The main host account cannot be removed.' });
      return;
    }
    state.accounts = state.accounts.filter((a) => a.id !== target.id);
    for (const [tok, sess] of activeSessions.entries()) {
      if (sess.accountId === target.id) activeSessions.delete(tok);
    }
    scheduleSave();
    broadcastEvent('accounts_updated', { accountId: target.id, action: 'deleted' });
    res.json({ ok: true });
  });

  // Real LAN network info for mobile QR pairing
  app.get('/api/network/info', requireVerified, (req, res) => {
    const addresses = discoverNetworkAddresses(PORT);
    res.json({
      hostname: os.hostname(),
      platform: os.platform(),
      arch: os.arch(),
      port: PORT,
      addresses,
      primaryLanUrl: addresses[0]?.url ?? null,
      requestOrigin: getRequestOrigin(req),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
      connectedDevices: getConnectedDevicesList(),
    });
  });

  // Live SSE sync stream (ticket-authenticated so pending devices can receive instant approval too)
  app.get('/api/events', (req, res) => {
    const ticket = typeof req.query.ticket === 'string' ? req.query.ticket : '';
    const entry = sseTickets.get(ticket);
    if (!entry || entry.expiresAt < Date.now()) {
      res.status(401).json({ error: 'Invalid or expired event stream ticket.' });
      return;
    }
    sseTickets.delete(ticket);

    const acct = state.accounts.find((a) => a.id === entry.accountId);
    if (!acct) {
      res.status(401).json({ error: 'Account not found.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(': open\n\n');

    const id = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const ua = String(req.headers['user-agent'] || '');
    const { deviceType } = parseDeviceFromUserAgent(ua);
    const device: ConnectedDevice = {
      id,
      accountId: acct.id,
      accountName: acct.name,
      accountRelation: formatRelationLabel(acct),
      label: acct.deviceLabel || parseDeviceFromUserAgent(ua).label,
      deviceType,
      ip: getClientIp(req),
      connectedAt: new Date().toISOString(),
    };

    sseClients.set(id, { id, res, device });
    if (acct.verificationStatus === 'verified') {
      writeSse(res, 'devices', { devices: getConnectedDevicesList() });
    }
    broadcastEvent(
      'devices',
      { devices: getConnectedDevicesList() },
      (c) => {
        const a = state.accounts.find((x) => x.id === c.device.accountId);
        return Boolean(a && a.verificationStatus === 'verified');
      }
    );

    const keepAlive = setInterval(() => {
      if (!res.writableEnded && !res.destroyed) {
        res.write(': ping\n\n');
      }
    }, 25000);

    res.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(id);
      broadcastEvent(
        'devices',
        { devices: getConnectedDevicesList() },
        (c) => {
          const a = state.accounts.find((x) => x.id === c.device.accountId);
          return Boolean(a && a.verificationStatus === 'verified');
        }
      );
    });
  });

  // Shared workspace config
  app.get('/api/config', requireVerified, (_req, res) => {
    res.json(state.config);
  });

  app.put('/api/config', requireHost, (req, res) => {
    const incoming = req.body as Partial<WorkspaceConfig>;
    if (!incoming || typeof incoming !== 'object') {
      res.status(400).json({ error: 'Invalid configuration payload.' });
      return;
    }
    const sanitizedBackends: BackendProfile[] = Array.isArray(incoming.backends)
      ? incoming.backends
          .filter((b): b is BackendProfile => Boolean(b && typeof b.id === 'string' && typeof b.name === 'string'))
          .map((b) => ({
            id: b.id.slice(0, 80),
            name: b.name.slice(0, 80),
            engine: b.engine === 'ollama' || b.engine === 'openai' ? b.engine : 'gemini',
            baseUrl: String(b.baseUrl || '').slice(0, 300),
            model: String(b.model || '').slice(0, 160),
            isPreset: Boolean(b.isPreset),
            lastCheckedAt: b.lastCheckedAt,
            lastStatus: b.lastStatus,
            lastError: b.lastError,
            discoveredModels: Array.isArray(b.discoveredModels) ? b.discoveredModels.slice(0, 100) : undefined,
          }))
      : state.config.backends;

    const validThinking: ThinkingLevel[] = ['minimal', 'low', 'medium', 'high'];
    const thinkingLevel =
      incoming.thinkingLevel && validThinking.includes(incoming.thinkingLevel)
        ? incoming.thinkingLevel
        : state.config.thinkingLevel;

    state.config = {
      activeBackendId:
        typeof incoming.activeBackendId === 'string' ? incoming.activeBackendId : state.config.activeBackendId,
      defaultSystemPrompt:
        typeof incoming.defaultSystemPrompt === 'string'
          ? incoming.defaultSystemPrompt.slice(0, 8000)
          : state.config.defaultSystemPrompt,
      thinkingLevel,
      syncAcrossLan: typeof incoming.syncAcrossLan === 'boolean' ? incoming.syncAcrossLan : state.config.syncAcrossLan,
      autoVerifyGuests:
        typeof incoming.autoVerifyGuests === 'boolean' ? incoming.autoVerifyGuests : state.config.autoVerifyGuests,
      backends: sanitizedBackends.length > 0 ? sanitizedBackends : DEFAULT_BACKENDS,
    };

    scheduleSave();
    broadcastEvent('config', { config: state.config, sourceId: req.headers['x-client-id'] || null });
    res.json(state.config);
  });

  // Per-account conversations (plus optional family sharing)
  app.get('/api/conversations', requireVerified, (req: AuthedRequest, res) => {
    const acct = req.account!;
    const sorted = state.conversations
      .filter((c) => canViewConversation(acct, c))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    res.json({ conversations: sorted });
  });

  app.put('/api/conversations/:id', requireVerified, (req: AuthedRequest, res) => {
    const acct = req.account!;
    const id = req.params.id;
    const body = req.body as Partial<Conversation>;
    if (!id || !body || !Array.isArray(body.messages)) {
      res.status(400).json({ error: 'Invalid conversation payload.' });
      return;
    }

    const existing = state.conversations.find((c) => c.id === id);
    if (existing && existing.ownerAccountId && existing.ownerAccountId !== acct.id && !canViewConversation(acct, existing)) {
      res.status(403).json({ error: 'You do not have access to this conversation.' });
      return;
    }

    const ownerAccountId = existing?.ownerAccountId || acct.id;
    const ownerAcct = state.accounts.find((a) => a.id === ownerAccountId) || acct;

    const updated: Conversation = {
      id,
      title: typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 120) : 'New Chat',
      createdAt: existing?.createdAt || (typeof body.createdAt === 'string' ? body.createdAt : new Date().toISOString()),
      updatedAt: new Date().toISOString(),
      systemPrompt: typeof body.systemPrompt === 'string' ? body.systemPrompt.slice(0, 8000) : '',
      backendId: typeof body.backendId === 'string' ? body.backendId : state.config.activeBackendId,
      modelOverride: typeof body.modelOverride === 'string' ? body.modelOverride : undefined,
      thinkingLevel: body.thinkingLevel,
      ownerAccountId,
      ownerName: ownerAcct.name,
      ownerRelation: formatRelationLabel(ownerAcct),
      sharedWithFamily:
        typeof body.sharedWithFamily === 'boolean' ? body.sharedWithFamily : Boolean(existing?.sharedWithFamily),
      messages: body.messages.map((m) => ({
        ...m,
        attachments: m.attachments?.map((a) => ({
          id: a.id,
          name: a.name,
          mimeType: a.mimeType,
          dataBase64: '',
        })),
      })),
    };

    const idx = state.conversations.findIndex((c) => c.id === id);
    if (idx >= 0) state.conversations[idx] = updated;
    else state.conversations.unshift(updated);

    if (state.conversations.length > 150) {
      state.conversations = state.conversations.slice(0, 150);
    }

    scheduleSave();
    broadcastEvent(
      'conversation_updated',
      { conversation: updated, sourceId: req.headers['x-client-id'] || null },
      (c) => {
        const viewer = state.accounts.find((a) => a.id === c.device.accountId);
        return Boolean(viewer && canViewConversation(viewer, updated));
      }
    );
    res.json({ conversation: updated });
  });

  app.delete('/api/conversations/:id', requireVerified, (req: AuthedRequest, res) => {
    const acct = req.account!;
    const id = req.params.id;
    const existing = state.conversations.find((c) => c.id === id);
    if (existing && existing.ownerAccountId && existing.ownerAccountId !== acct.id && !acct.isHost) {
      res.status(403).json({ error: 'Only the owner or host can delete this conversation.' });
      return;
    }
    state.conversations = state.conversations.filter((c) => c.id !== id);
    scheduleSave();
    broadcastEvent('conversation_deleted', {
      id,
      sourceId: req.headers['x-client-id'] || null,
    });
    res.json({ ok: true });
  });

  // Real local backend probe & model discovery
  app.post('/api/backends/test', requireVerified, async (req, res) => {
    const { engine, baseUrl } = req.body as { engine?: EngineType; baseUrl?: string };
    if (engine === 'gemini') {
      const configured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
      res.json({
        ok: configured,
        models: [
          { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash Lite (Fast & Reliable)', family: 'Gemini' },
          { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen (Stronger Reasoning)', family: 'Gemini' },
        ] satisfies DiscoveredModel[],
        latencyMs: 0,
        error: configured ? undefined : 'GEMINI_API_KEY is not configured in Settings > Secrets.',
      });
      return;
    }

    const normalized = normalizeHttpBaseUrl(String(baseUrl || ''));
    if (!normalized) {
      res.status(400).json({ ok: false, models: [], error: 'Enter a valid http:// or https:// server URL.' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const start = Date.now();

    try {
      if (engine === 'ollama') {
        const resp = await fetch(`${normalized}/api/tags`, { signal: controller.signal });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${resp.statusText}`);
        const data = (await resp.json()) as {
          models?: Array<{ name?: string; model?: string; size?: number; details?: { parameter_size?: string; family?: string } }>;
        };
        const models: DiscoveredModel[] = (data.models || [])
          .map((m) => ({
            id: m.name || m.model || '',
            name: m.name || m.model || '',
            sizeBytes: m.size,
            parameterSize: m.details?.parameter_size,
            family: m.details?.family,
          }))
          .filter((m) => Boolean(m.id));
        res.json({ ok: true, models, latencyMs: Date.now() - start, endpoint: normalized });
      } else {
        const resp = await fetch(`${normalized}/v1/models`, { signal: controller.signal });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${resp.statusText}`);
        const data = (await resp.json()) as { data?: Array<{ id?: string; owned_by?: string }> };
        const models: DiscoveredModel[] = (data.data || [])
          .map((m) => ({ id: m.id || '', name: m.id || '', family: m.owned_by }))
          .filter((m) => Boolean(m.id));
        res.json({ ok: true, models, latencyMs: Date.now() - start, endpoint: normalized });
      }
    } catch (err) {
      res.status(200).json({
        ok: false,
        models: [],
        latencyMs: Date.now() - start,
        error: formatApiError(err, normalized),
      });
    } finally {
      clearTimeout(timer);
    }
  });

  // Downloadable local PC LAN launcher scripts
  app.get('/api/scripts/:type', (req, res) => {
    const type = req.params.type;
    if (type === 'unix') {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="start-localmesh-lan.sh"');
      res.send(`#!/usr/bin/env bash
set -euo pipefail

export OLLAMA_HOST="0.0.0.0:11434"
export OLLAMA_ORIGINS="*"
export PORT="${PORT}"

echo "Starting LocalMesh on port $PORT..."
if [ ! -d node_modules ]; then
  npm install
fi

npm run dev
`);
      return;
    }

    if (type === 'windows') {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="start-localmesh-lan.bat"');
      res.send(`@echo off
title LocalMesh LAN Server
set OLLAMA_HOST=0.0.0.0:11434
set OLLAMA_ORIGINS=*
set PORT=${PORT}

echo Starting LocalMesh on port %PORT%...
if not exist node_modules (
  call npm install
)
call npm run dev
pause
`);
      return;
    }

    res.status(404).json({ error: 'Unknown script type.' });
  });

  // Voice input transcription for all Indian languages & code-mixed speech
  app.post('/api/voice/transcribe', requireVerified, async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_API_KEY.trim()) {
        res.status(503).json({ error: 'Gemini API key is not configured in Settings > Secrets.' });
        return;
      }

      const { audioBase64, mimeType, languageName, replyScript } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        languageName?: string;
        replyScript?: string;
      };

      if (!audioBase64 || typeof audioBase64 !== 'string') {
        res.status(400).json({ error: 'Audio data is required.' });
        return;
      }
      if (audioBase64.length > 14_000_000) {
        res.status(413).json({ error: 'Audio clip is too large. Keep voice messages under 10 MB.' });
        return;
      }

      const cleanMime = String(mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
      const allowedMimes = ['audio/webm', 'audio/mp4', 'audio/m4a', 'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/ogg', 'audio/x-wav'];
      const finalMime = allowedMimes.includes(cleanMime) ? cleanMime : 'audio/webm';

      const langHint =
        languageName && languageName !== 'Auto-detect'
          ? `The speaker may be speaking ${languageName} (possibly mixed with English).`
          : 'The speaker may be speaking any Indian language (Hindi, Assamese, Punjabi, Bengali, Marathi, Gujarati, Tamil, Telugu, Kannada, Malayalam, Odia, Urdu, Nepali, etc.) or Indian English, possibly code-mixed.';

      const scriptHint =
        replyScript === 'roman'
          ? 'If it is an Indian language, transcribe it clearly in English letters (Romanized, e.g. Hinglish / Roman Assamese / Roman Punjabi).'
          : 'Transcribe it faithfully in its natural spoken script (or English letters if mostly English).';

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: finalMime,
          },
          {
            type: 'text',
            text: `Transcribe this voice message accurately with proper punctuation. ${langHint} ${scriptHint} Return only the transcript text.`,
          },
        ],
        store: false,
      });

      const text = (interaction.output_text || '').trim();
      res.json({ text });
    } catch (err) {
      console.error('Voice transcription error:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: formatApiError(err, 'voice transcription') });
    }
  });

  // Multilingual Text-to-Speech (WAV 24kHz) for Indian languages & English
  app.post('/api/voice/tts', requireVerified, async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_API_KEY.trim()) {
        res.status(503).json({ error: 'Gemini API key is not configured in Settings > Secrets.' });
        return;
      }

      const { text, language } = req.body as { text?: string; language?: string };
      const cleaned = String(text || '')
        .replace(/```[\s\S]*?```/g, ' [code omitted] ')
        .replace(/[#*_`>~]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 2200);

      if (!cleaned) {
        res.status(400).json({ error: 'Text is required for speech playback.' });
        return;
      }

      const safeLang = typeof language === 'string' && /^[a-z]{2,3}-[A-Z]{2}$/.test(language) ? language : 'en-IN';

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: cleaned,
            annotations: [
              {
                type: 'speech_metadata',
                style: 'Warm, clear, natural Indian multilingual assistant voice',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: safeLang,
              voice: 'Kore',
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'No audio returned from speech model.' });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
      });
    } catch (err) {
      console.error('Text-to-speech error:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: formatApiError(err, 'text-to-speech') });
    }
  });

  // Unified Streaming LLM Chat Endpoint with verified family/guest identity awareness
  app.post('/api/chat', requireVerified, async (req: AuthedRequest, res) => {
    const caller = req.account!;
    caller.lastSeenAt = new Date().toISOString();
    caller.lastDeviceIp = getClientIp(req);

    const { engine, baseUrl, model, messages, systemPrompt, thinkingLevel, languageCode, replyScript } = req.body as {
      engine: EngineType;
      baseUrl?: string;
      model: string;
      messages: ChatMessage[];
      systemPrompt?: string;
      thinkingLevel?: ThinkingLevel;
      languageCode?: string;
      replyScript?: string;
    };

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'At least one message is required.' });
      return;
    }

    const latestMessageText = String(messages[messages.length - 1]?.content || '');
    const identitySystemPrompt = buildIdentitySystemPrompt(
      caller,
      state.accounts,
      systemPrompt,
      languageCode,
      replyScript,
      latestMessageText
    );

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(': open\n\n');

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const startTime = Date.now();
    let fullText = '';

    try {
      if (engine === 'gemini') {
        if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_API_KEY.trim()) {
          throw new Error('GEMINI_API_KEY is not configured. Please check Settings > Secrets.');
        }

        const safeModel =
          model === 'gemini-3.5-flash-lite' || model === 'gemini-4-hydrogen' || model === 'gemini-helium'
            ? model
            : 'gemini-3.5-flash-lite';

        const latest = messages[messages.length - 1];
        const transcript = formatTranscript(messages);
        const combinedPrompt = transcript ? `${transcript}\n\nUser: ${latest.content}` : latest.content;

        const validAttachments = (latest.attachments || []).filter(
          (a) => a.dataBase64 && a.mimeType && /^(image|audio|video)\//.test(a.mimeType)
        );

        const inputPayload =
          validAttachments.length > 0
            ? [
                ...validAttachments.map((a) => ({
                  type: (a.mimeType.startsWith('image/')
                    ? 'image'
                    : a.mimeType.startsWith('audio/')
                    ? 'audio'
                    : 'video') as 'image' | 'audio' | 'video',
                  mime_type: a.mimeType,
                  data: a.dataBase64,
                })),
                { type: 'text' as const, text: combinedPrompt },
              ]
            : combinedPrompt;

        const allowedThinking: ThinkingLevel[] = ['minimal', 'low', 'medium', 'high'];
        let chosenThinking: ThinkingLevel =
          thinkingLevel && allowedThinking.includes(thinkingLevel) ? thinkingLevel : 'low';
        // gemini-4-hydrogen does not support 'minimal' (returns HTTP 400)
        if (safeModel === 'gemini-4-hydrogen' && chosenThinking === 'minimal') {
          chosenThinking = 'low';
        }

        const timeoutMs = 25000;
        let raceTimer: ReturnType<typeof setTimeout> | undefined;
        const timeoutTimer = setTimeout(() => {
          if (!fullText && !abortController.signal.aborted) {
            abortController.abort(new Error(`Timeout waiting for ${safeModel} response.`));
          }
        }, timeoutMs);

        try {
          const stream = await Promise.race([
            ai.interactions.create({
              model: safeModel,
              input: inputPayload,
              system_instruction: identitySystemPrompt,
              generation_config: { thinking_level: chosenThinking },
              stream: true,
              store: false,
            }),
            new Promise<never>((_, reject) => {
              raceTimer = setTimeout(
                () => reject(new Error(`Connection to ${safeModel} timed out.`)),
                timeoutMs
              );
            }),
          ]);
          if (raceTimer) clearTimeout(raceTimer);

          for await (const event of stream) {
            if (abortController.signal.aborted) break;
            if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
              fullText += event.delta.text;
              writeSse(res, 'delta', { text: event.delta.text });
            }
          }
        } finally {
          clearTimeout(timeoutTimer);
          if (raceTimer) clearTimeout(raceTimer);
        }

        if (abortController.signal.aborted && !fullText && !res.writableEnded) {
          throw new Error(`Request to ${safeModel} timed out. Try retrying or switching to gemini-3.5-flash-lite.`);
        }

        if (!fullText.trim() && !res.writableEnded) {
          throw new Error(`No response received from ${safeModel}. Please retry.`);
        }

        const wordCount = fullText.trim() ? fullText.trim().split(/\s+/).length : 0;
        writeSse(res, 'done', {
          elapsedMs: Date.now() - startTime,
          wordCount,
          model: safeModel,
          engine: 'gemini',
        });
        res.end();
        return;
      }

      const normalized = normalizeHttpBaseUrl(String(baseUrl || ''));
      if (!normalized) {
        throw new Error('Invalid local backend URL. Use http:// or https://.');
      }

      if (engine === 'ollama') {
        const ollamaMessages = [
          { role: 'system', content: identitySystemPrompt },
          ...messages.map((m) => {
            const imgs = (m.attachments || [])
              .filter((a) => a.dataBase64 && a.mimeType.startsWith('image/'))
              .map((a) => a.dataBase64);
            return {
              role: m.role,
              content: m.content,
              ...(imgs.length > 0 ? { images: imgs } : {}),
            };
          }),
        ];

        const upstream = await fetch(`${normalized}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, messages: ollamaMessages, stream: true }),
          signal: abortController.signal,
        });

        if (!upstream.ok || !upstream.body) {
          const errText = await upstream.text().catch(() => upstream.statusText);
          throw new Error(`Ollama returned HTTP ${upstream.status}: ${errText}`);
        }

        const reader = upstream.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let tokensEval: number | undefined;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            try {
              const json = JSON.parse(trimmed) as {
                message?: { content?: string };
                eval_count?: number;
                error?: string;
              };
              if (json.error) throw new Error(json.error);
              if (json.message?.content) {
                fullText += json.message.content;
                writeSse(res, 'delta', { text: json.message.content });
              }
              if (typeof json.eval_count === 'number') tokensEval = json.eval_count;
            } catch (e) {
              if (e instanceof SyntaxError) continue;
              throw e;
            }
          }
        }

        const wordCount = fullText.trim() ? fullText.trim().split(/\s+/).length : 0;
        writeSse(res, 'done', {
          elapsedMs: Date.now() - startTime,
          wordCount,
          tokensEval,
          model,
          engine: 'ollama',
        });
        res.end();
        return;
      }

      // OpenAI-compatible (LM Studio, llama.cpp, vLLM, LocalAI)
      const openAiMessages = [
        { role: 'system', content: identitySystemPrompt },
        ...messages.map((m) => {
          const imgs = (m.attachments || []).filter((a) => a.dataBase64 && a.mimeType.startsWith('image/'));
          if (imgs.length > 0 && m.role === 'user') {
            return {
              role: 'user',
              content: [
                { type: 'text', text: m.content },
                ...imgs.map((img) => ({
                  type: 'image_url',
                  image_url: { url: `data:${img.mimeType};base64,${img.dataBase64}` },
                })),
              ],
            };
          }
          return { role: m.role, content: m.content };
        }),
      ];

      const upstream = await fetch(`${normalized}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages: openAiMessages, stream: true }),
        signal: abortController.signal,
      });

      if (!upstream.ok || !upstream.body) {
        const errText = await upstream.text().catch(() => upstream.statusText);
        throw new Error(`Local server returned HTTP ${upstream.status}: ${errText}`);
      }

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const payload = trimmed.slice(5).trim();
          if (payload === '[DONE]') continue;
          try {
            const json = JSON.parse(payload) as {
              choices?: Array<{ delta?: { content?: string } }>;
            };
            const piece = json.choices?.[0]?.delta?.content;
            if (piece) {
              fullText += piece;
              writeSse(res, 'delta', { text: piece });
            }
          } catch {
            // Skip malformed partial chunk
          }
        }
      }

      const wordCount = fullText.trim() ? fullText.trim().split(/\s+/).length : 0;
      writeSse(res, 'done', {
        elapsedMs: Date.now() - startTime,
        wordCount,
        model,
        engine: 'openai',
      });
      res.end();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.error('Chat streaming error:', errMsg);
      if (!res.writableEnded) {
        const msg = formatApiError(err, engine === 'gemini' ? 'Gemini Host Engine' : baseUrl || 'local backend');
        writeSse(res, 'error', { message: msg });
        res.end();
      }
    }
  });

  const httpServer = http.createServer(app);

  if (IS_PROD) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    const addrs = discoverNetworkAddresses(PORT);
    console.log(`\nLocalMesh server listening on http://localhost:${PORT}`);
    if (addrs.length > 0) {
      console.log(`LAN mobile access: ${addrs.map((a) => a.url).join('  |  ')}`);
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start LocalMesh server:', err);
  process.exit(1);
});
