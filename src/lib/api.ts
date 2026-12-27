import type {
  AccountProfile,
  AuthStatus,
  BackendProfile,
  ChatMessage,
  ChildInfo,
  Conversation,
  DirectoryEntry,
  DiscoveredModel,
  EngineType,
  FamilyRelation,
  MaritalStatus,
  NetworkInfo,
  RelationshipType,
  ThinkingLevel,
  VerificationStatus,
  WorkspaceConfig,
} from '../types.ts';

const CLIENT_ID_KEY = 'localmesh_client_id';

// Session token held strictly in JS memory (never written to localStorage or sessionStorage)
let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    'X-Client-Id': getClientId(),
    ...(extra || {}),
  };
}

export function getClientId(): string {
  try {
    let id = localStorage.getItem(CLIENT_ID_KEY);
    if (!id) {
      id = `client-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(CLIENT_ID_KEY, id);
    }
    return id;
  } catch {
    return `client-${Math.random().toString(36).slice(2, 8)}`;
  }
}

async function parseError(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string };
    if (data?.error) return data.error;
  } catch {
    // ignore
  }
  return fallback;
}

// Account & Family Tree APIs
export async function fetchAuthStatus(): Promise<AuthStatus> {
  const res = await fetch('/api/accounts/status');
  if (!res.ok) throw new Error('Failed to check account status.');
  return (await res.json()) as AuthStatus;
}

export async function fetchDirectory(): Promise<DirectoryEntry[]> {
  const res = await fetch('/api/accounts/directory');
  if (!res.ok) return [];
  const data = (await res.json()) as { accounts: DirectoryEntry[] };
  return data.accounts || [];
}

export interface BootstrapPayload {
  name: string;
  password: string;
  familyRelation: FamilyRelation;
  dateOfBirth?: string;
  maritalStatus?: MaritalStatus;
  deviceLabel?: string;
}

export async function bootstrapHost(payload: BootstrapPayload): Promise<{ token: string; account: AccountProfile }> {
  const res = await fetch('/api/accounts/bootstrap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not create host account.'));
  return (await res.json()) as { token: string; account: AccountProfile };
}

export interface RegisterPayload {
  name: string;
  password: string;
  relationshipType: RelationshipType;
  familyRelation?: FamilyRelation;
  guestNote?: string;
  dateOfBirth?: string;
  maritalStatus?: MaritalStatus;
  hasChildren?: boolean;
  children?: ChildInfo[];
  parentIds?: string[];
  spouseId?: string;
  deviceLabel?: string;
}

export async function registerDeviceAccount(
  payload: RegisterPayload
): Promise<{ token: string; account: AccountProfile }> {
  const res = await fetch('/api/accounts/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not create device account.'));
  return (await res.json()) as { token: string; account: AccountProfile };
}

export async function loginAccount(payload: {
  accountId?: string;
  name?: string;
  password: string;
  deviceLabel?: string;
}): Promise<{ token: string; account: AccountProfile }> {
  const res = await fetch('/api/accounts/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Sign-in failed.'));
  return (await res.json()) as { token: string; account: AccountProfile };
}

export async function logoutAccount(): Promise<void> {
  if (!authToken) return;
  try {
    await fetch('/api/accounts/logout', {
      method: 'POST',
      headers: authHeaders(),
    });
  } finally {
    authToken = null;
  }
}

export async function fetchCurrentAccount(): Promise<AccountProfile> {
  const res = await fetch('/api/accounts/me', { headers: authHeaders() });
  if (!res.ok) throw new Error(await parseError(res, 'Not authenticated.'));
  const data = (await res.json()) as { account: AccountProfile };
  return data.account;
}

export async function fetchSseTicket(): Promise<string> {
  const res = await fetch('/api/events/ticket', {
    method: 'POST',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Could not open live stream.');
  const data = (await res.json()) as { ticket: string };
  return data.ticket;
}

export async function fetchAccounts(): Promise<AccountProfile[]> {
  const res = await fetch('/api/accounts', { headers: authHeaders() });
  if (!res.ok) throw new Error(await parseError(res, 'Failed to load family tree.'));
  const data = (await res.json()) as { accounts: AccountProfile[] };
  return data.accounts || [];
}

export async function hostCreateAccount(payload: RegisterPayload): Promise<AccountProfile> {
  const res = await fetch('/api/accounts', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not add member.'));
  const data = (await res.json()) as { account: AccountProfile };
  return data.account;
}

export async function updateAccount(
  id: string,
  patch: Partial<AccountProfile> & { newPassword?: string }
): Promise<AccountProfile> {
  const res = await fetch(`/api/accounts/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not update profile.'));
  const data = (await res.json()) as { account: AccountProfile };
  return data.account;
}

export async function verifyAccount(id: string, status: VerificationStatus): Promise<AccountProfile> {
  const res = await fetch(`/api/accounts/${encodeURIComponent(id)}/verify`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ status }),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not update verification status.'));
  const data = (await res.json()) as { account: AccountProfile };
  return data.account;
}

export async function deleteAccount(id: string): Promise<void> {
  const res = await fetch(`/api/accounts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not remove account.'));
}

export async function fetchNetworkInfo(): Promise<NetworkInfo> {
  const res = await fetch('/api/network/info', { headers: authHeaders() });
  if (!res.ok) throw new Error(await parseError(res, 'Failed to load network information.'));
  return (await res.json()) as NetworkInfo;
}

export async function fetchServerConfig(): Promise<WorkspaceConfig> {
  const res = await fetch('/api/config', { headers: authHeaders() });
  if (!res.ok) throw new Error(await parseError(res, 'Failed to load workspace settings.'));
  return (await res.json()) as WorkspaceConfig;
}

export async function saveServerConfig(config: WorkspaceConfig): Promise<WorkspaceConfig> {
  const res = await fetch('/api/config', {
    method: 'PUT',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(config),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Failed to save workspace settings.'));
  return (await res.json()) as WorkspaceConfig;
}

export async function fetchServerConversations(): Promise<Conversation[]> {
  const res = await fetch('/api/conversations', { headers: authHeaders() });
  if (!res.ok) throw new Error(await parseError(res, 'Failed to load conversations.'));
  const data = (await res.json()) as { conversations: Conversation[] };
  return data.conversations || [];
}

export async function upsertServerConversation(conversation: Conversation): Promise<Conversation> {
  const res = await fetch(`/api/conversations/${encodeURIComponent(conversation.id)}`, {
    method: 'PUT',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(conversation),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Failed to sync conversation.'));
  const data = (await res.json()) as { conversation: Conversation };
  return data.conversation;
}

export async function deleteServerConversation(id: string): Promise<void> {
  await fetch(`/api/conversations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
}

export interface TestBackendResult {
  ok: boolean;
  models: DiscoveredModel[];
  latencyMs?: number;
  endpoint?: string;
  error?: string;
}

export async function testBackendConnection(engine: EngineType, baseUrl: string): Promise<TestBackendResult> {
  const res = await fetch('/api/backends/test', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ engine, baseUrl }),
  });
  return (await res.json()) as TestBackendResult;
}

export interface StreamChatOptions {
  backend: BackendProfile;
  model: string;
  messages: ChatMessage[];
  systemPrompt: string;
  thinkingLevel: ThinkingLevel;
  languageCode?: string;
  replyScript?: string;
  signal: AbortSignal;
  onDelta: (chunk: string) => void;
  onDone: (meta: { elapsedMs: number; wordCount: number; tokensEval?: number; model: string; engine: EngineType }) => void;
  onError: (message: string) => void;
}

export async function transcribeVoiceAudio(payload: {
  audioBase64: string;
  mimeType: string;
  languageName?: string;
  replyScript?: string;
}): Promise<string> {
  const res = await fetch('/api/voice/transcribe', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not transcribe voice message.'));
  const data = (await res.json()) as { text?: string };
  return (data.text || '').trim();
}

export async function synthesizeSpeech(payload: {
  text: string;
  language?: string;
}): Promise<{ audioBase64: string; mimeType: string }> {
  const res = await fetch('/api/voice/tts', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not generate speech audio.'));
  return (await res.json()) as { audioBase64: string; mimeType: string };
}

export async function streamChat(opts: StreamChatOptions): Promise<void> {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      engine: opts.backend.engine,
      baseUrl: opts.backend.baseUrl,
      model: opts.model,
      messages: opts.messages.map((m) => ({
        role: m.role,
        content: m.content,
        attachments: m.attachments
          ?.filter((a) => Boolean(a.dataBase64))
          .map((a) => ({
            id: a.id,
            name: a.name,
            mimeType: a.mimeType,
            dataBase64: a.dataBase64,
          })),
      })),
      systemPrompt: opts.systemPrompt,
      thinkingLevel: opts.thinkingLevel,
      languageCode: opts.languageCode,
      replyScript: opts.replyScript,
    }),
    signal: opts.signal,
  });

  if (!res.ok || !res.body) {
    const errText = await parseError(res, `Server responded with HTTP ${res.status}`);
    opts.onError(errText);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent = 'message';
  let finished = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split('\n\n');
    buffer = blocks.pop() || '';

    for (const block of blocks) {
      const lines = block.split('\n');
      currentEvent = 'message';
      let dataStr = '';
      for (const line of lines) {
        if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataStr += line.slice(5).trim();
        }
      }
      if (!dataStr) continue;
      try {
        const payload = JSON.parse(dataStr) as Record<string, unknown>;
        if (currentEvent === 'delta' && typeof payload.text === 'string') {
          opts.onDelta(payload.text);
        } else if (currentEvent === 'done') {
          finished = true;
          opts.onDone({
            elapsedMs: Number(payload.elapsedMs || 0),
            wordCount: Number(payload.wordCount || 0),
            tokensEval: typeof payload.tokensEval === 'number' ? payload.tokensEval : undefined,
            model: String(payload.model || opts.model),
            engine: (payload.engine as EngineType) || opts.backend.engine,
          });
        } else if (currentEvent === 'error') {
          finished = true;
          opts.onError(String(payload.message || 'Streaming request failed.'));
        }
      } catch {
        // Ignore malformed SSE payload
      }
    }
  }

  if (!finished && !opts.signal.aborted) {
    opts.onDone({
      elapsedMs: 0,
      wordCount: 0,
      model: opts.model,
      engine: opts.backend.engine,
    });
  }
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(0)} MB`;
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function computeAgeFromDob(dob?: string): number | null {
  if (!dob) return null;
  const parsed = new Date(dob);
  if (Number.isNaN(parsed.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - parsed.getFullYear();
  const m = now.getMonth() - parsed.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < parsed.getDate())) age -= 1;
  return age >= 0 && age <= 130 ? age : null;
}

export function formatAccountRelation(acct: Pick<AccountProfile, 'relationshipType' | 'familyRelation' | 'guestNote' | 'isHost'>): string {
  if (acct.relationshipType === 'family') {
    return acct.familyRelation || (acct.isHost ? 'Host' : 'Family');
  }
  return acct.guestNote?.trim() || 'Guest';
}

export function deriveTitle(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return 'New Chat';
  return clean.length > 44 ? `${clean.slice(0, 44)}…` : clean;
}
