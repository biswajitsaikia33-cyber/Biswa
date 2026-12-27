export type EngineType = 'gemini' | 'ollama' | 'openai';

export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

export type RelationshipType = 'family' | 'guest';

export type FamilyRelation =
  | 'Host'
  | 'Father'
  | 'Mother'
  | 'Spouse'
  | 'Son'
  | 'Daughter'
  | 'Brother'
  | 'Sister'
  | 'Grandfather'
  | 'Grandmother'
  | 'Uncle'
  | 'Aunt'
  | 'Cousin'
  | 'Other Family';

export const FAMILY_RELATIONS: FamilyRelation[] = [
  'Father',
  'Mother',
  'Spouse',
  'Son',
  'Daughter',
  'Brother',
  'Sister',
  'Grandfather',
  'Grandmother',
  'Uncle',
  'Aunt',
  'Cousin',
  'Other Family',
];

export type MaritalStatus = 'single' | 'married' | 'divorced' | 'widowed' | 'prefer_not_to_say';

export type VerificationStatus = 'verified' | 'pending' | 'rejected';

export interface ChildInfo {
  id: string;
  name: string;
  birthYear?: string;
}

export interface AccountProfile {
  id: string;
  name: string;
  username: string;
  isHost: boolean;
  relationshipType: RelationshipType;
  familyRelation?: FamilyRelation;
  guestNote?: string;
  dateOfBirth?: string;
  maritalStatus?: MaritalStatus;
  hasChildren?: boolean;
  children?: ChildInfo[];
  parentIds?: string[];
  spouseId?: string;
  deviceLabel: string;
  preferredLanguage?: string;
  replyScript?: 'match' | 'native' | 'roman' | 'english';
  verificationStatus: VerificationStatus;
  createdAt: string;
  lastSeenAt: string;
  lastDeviceIp?: string;
}

export interface DirectoryEntry {
  id: string;
  name: string;
  username: string;
  relationshipType: RelationshipType;
  familyRelation?: FamilyRelation;
  isHost: boolean;
}

export interface AuthStatus {
  hasAccounts: boolean;
  requiresClaim: boolean;
  accountCount: number;
}

export interface BackendProfile {
  id: string;
  name: string;
  engine: EngineType;
  baseUrl: string;
  model: string;
  isPreset?: boolean;
  lastCheckedAt?: string;
  lastStatus?: 'online' | 'offline' | 'untested';
  lastError?: string;
  discoveredModels?: DiscoveredModel[];
}

export interface DiscoveredModel {
  id: string;
  name: string;
  sizeBytes?: number;
  parameterSize?: string;
  family?: string;
}

export interface MessageAttachment {
  id: string;
  name: string;
  mimeType: string;
  dataBase64: string;
  previewUrl?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  attachments?: MessageAttachment[];
  meta?: {
    engine: EngineType;
    backendName?: string;
    model: string;
    elapsedMs?: number;
    wordCount?: number;
    tokensEval?: number;
    error?: boolean;
  };
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  systemPrompt: string;
  backendId: string;
  modelOverride?: string;
  thinkingLevel?: ThinkingLevel;
  ownerAccountId?: string;
  ownerName?: string;
  ownerRelation?: string;
  sharedWithFamily?: boolean;
  messages: ChatMessage[];
}

export interface NetworkAddress {
  name: string;
  ip: string;
  url: string;
  isPrivate: boolean;
}

export interface ConnectedDevice {
  id: string;
  accountId?: string;
  accountName?: string;
  accountRelation?: string;
  label: string;
  deviceType: 'desktop' | 'mobile' | 'tablet';
  ip: string;
  connectedAt: string;
}

export interface NetworkInfo {
  hostname: string;
  platform: string;
  arch: string;
  port: number;
  addresses: NetworkAddress[];
  primaryLanUrl: string | null;
  requestOrigin: string;
  geminiConfigured: boolean;
  connectedDevices: ConnectedDevice[];
}

export interface WorkspaceConfig {
  activeBackendId: string;
  defaultSystemPrompt: string;
  thinkingLevel: ThinkingLevel;
  syncAcrossLan: boolean;
  autoVerifyGuests?: boolean;
  backends: BackendProfile[];
}

export interface SystemPromptPreset {
  id: string;
  name: string;
  description: string;
  prompt: string;
}

export const SYSTEM_PROMPT_PRESETS: SystemPromptPreset[] = [
  {
    id: 'general',
    name: 'Everyday Assistant',
    description: 'Clear, direct answers across writing, research, and planning.',
    prompt:
      'You are Bitu, a warm, clear, practical, and concise AI assistant running in this local-first PC and mobile household workspace. Answer directly with well-structured markdown when helpful.',
  },
  {
    id: 'coding',
    name: 'Software Engineer',
    description: 'Practical code reviews, debugging steps, and clean implementations.',
    prompt:
      'You are a senior software engineer. Provide clean, idiomatic, secure code with brief explanations of key decisions and edge cases. Use fenced code blocks with accurate language tags.',
  },
  {
    id: 'concise',
    name: 'Mobile Brief',
    description: 'Short scannable responses designed for phone screens.',
    prompt:
      'Respond concisely for quick reading on a mobile screen. Lead with the direct answer in 1–2 sentences, followed by short bullet points only when genuinely useful.',
  },
  {
    id: 'writer',
    name: 'Editor & Writer',
    description: 'Sharp drafting, rewriting, and tone refinement without fluff.',
    prompt:
      'You are a thoughtful editor. Help draft, clarify, and tighten prose while preserving the user’s authentic voice. Avoid filler adjectives and unnecessary preamble.',
  },
];

export const DEFAULT_BACKENDS: BackendProfile[] = [
  {
    id: 'gemini-host',
    name: 'Host Engine (Gemini)',
    engine: 'gemini',
    baseUrl: 'server://gemini',
    model: 'gemini-3.5-flash-lite',
    isPreset: true,
    lastStatus: 'untested',
    discoveredModels: [
      { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash Lite (Fast & Reliable)', family: 'Gemini' },
      { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen (Stronger Reasoning)', family: 'Gemini' },
    ],
  },
  {
    id: 'ollama-local',
    name: 'Ollama (Local PC)',
    engine: 'ollama',
    baseUrl: 'http://127.0.0.1:11434',
    model: 'llama3.2',
    isPreset: true,
    lastStatus: 'untested',
  },
  {
    id: 'lmstudio-local',
    name: 'LM Studio (Local PC)',
    engine: 'openai',
    baseUrl: 'http://127.0.0.1:1234',
    model: 'local-model',
    isPreset: true,
    lastStatus: 'untested',
  },
  {
    id: 'llamacpp-local',
    name: 'llama.cpp Server',
    engine: 'openai',
    baseUrl: 'http://127.0.0.1:8080',
    model: 'default',
    isPreset: true,
    lastStatus: 'untested',
  },
];

export const DEFAULT_CONFIG: WorkspaceConfig = {
  activeBackendId: 'gemini-host',
  defaultSystemPrompt: SYSTEM_PROMPT_PRESETS[0].prompt,
  thinkingLevel: 'low',
  syncAcrossLan: true,
  autoVerifyGuests: false,
  backends: DEFAULT_BACKENDS,
};
