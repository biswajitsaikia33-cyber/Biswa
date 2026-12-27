import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Cpu,
  Download,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  QrCode,
  Search,
  Sun,
  Trash2,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  AccountProfile,
  AuthStatus,
  BackendProfile,
  ChatMessage,
  ConnectedDevice,
  Conversation,
  MessageAttachment,
  NetworkInfo,
  ThinkingLevel,
  WorkspaceConfig,
} from './types.ts';
import { DEFAULT_CONFIG } from './types.ts';
import {
  deleteServerConversation,
  deriveTitle,
  fetchAccounts,
  fetchAuthStatus,
  fetchCurrentAccount,
  fetchNetworkInfo,
  fetchServerConfig,
  fetchServerConversations,
  fetchSseTicket,
  formatAccountRelation,
  formatRelativeTime,
  getClientId,
  logoutAccount,
  saveServerConfig,
  setAuthToken,
  streamChat,
  updateAccount,
  upsertServerConversation,
} from './lib/api.ts';
import type { ReplyScriptMode } from './lib/languages.ts';
import { useOnlineStatus } from './hooks/useOnlineStatus.ts';
import { AuthGate } from './components/AuthGate.tsx';
import { ChatView } from './components/ChatView.tsx';
import { FamilyView } from './components/FamilyView.tsx';
import { NetworkView } from './components/NetworkView.tsx';
import { ModelsView } from './components/ModelsView.tsx';
import { CalendarView } from './components/CalendarView.tsx';
import { ConnectQrModal } from './components/ConnectQrModal.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';

type ActiveTab = 'chat' | 'calendar' | 'family' | 'network' | 'models';

const STORAGE_THEME_KEY = 'localmesh_theme_v1';

export default function App() {
  const isOnline = useOnlineStatus();
  const clientId = useMemo(() => getClientId(), []);

  const [authLoading, setAuthLoading] = useState(true);
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    hasAccounts: false,
    requiresClaim: true,
    accountCount: 0,
  });
  const [currentAccount, setCurrentAccount] = useState<AccountProfile | null>(null);
  const [accounts, setAccounts] = useState<AccountProfile[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(false);

  const [tab, setTab] = useState<ActiveTab>('chat');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_THEME_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  const [config, setConfig] = useState<WorkspaceConfig>(DEFAULT_CONFIG);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [networkLoading, setNetworkLoading] = useState(false);

  const [isStreaming, setIsStreaming] = useState(false);
  const streamAbortRef = useRef<AbortController | null>(null);

  const languageCode = currentAccount?.preferredLanguage || 'auto';
  const replyScript: ReplyScriptMode = currentAccount?.replyScript || 'match';

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [isDark]);

  // Check whether host account has been claimed on boot
  useEffect(() => {
    fetchAuthStatus()
      .then((status) => setAuthStatus(status))
      .catch(() => {
        // leave default
      })
      .finally(() => setAuthLoading(false));
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const acct = await fetchCurrentAccount();
      setCurrentAccount(acct);
    } catch {
      // session expired
      setAuthToken(null);
      setCurrentAccount(null);
    }
  }, []);

  const loadAccounts = useCallback(async () => {
    setAccountsLoading(true);
    try {
      const list = await fetchAccounts();
      setAccounts(list);
    } catch {
      // ignore if pending or offline
    } finally {
      setAccountsLoading(false);
    }
  }, []);

  const loadNetworkInfo = useCallback(async () => {
    setNetworkLoading(true);
    try {
      const info = await fetchNetworkInfo();
      setNetworkInfo(info);
    } catch {
      // ignore if pending or offline
    } finally {
      setNetworkLoading(false);
    }
  }, []);

  const isVerified = currentAccount?.verificationStatus === 'verified';

  // Load workspace data once authenticated & verified
  useEffect(() => {
    if (!currentAccount || !isVerified) return;
    void loadNetworkInfo();
    void loadAccounts();
    (async () => {
      try {
        const [srvConfig, srvConvs] = await Promise.all([
          fetchServerConfig(),
          fetchServerConversations(),
        ]);
        if (srvConfig && Array.isArray(srvConfig.backends) && srvConfig.backends.length > 0) {
          setConfig(srvConfig);
        }
        setConversations(Array.isArray(srvConvs) ? srvConvs : []);
        setActiveConvId((prev) =>
          prev && srvConvs.some((c) => c.id === prev) ? prev : srvConvs[0]?.id ?? null
        );
      } catch {
        // ignore if offline
      }
    })();
  }, [currentAccount?.id, isVerified, loadNetworkInfo, loadAccounts]);

  // Ticket-authenticated live SSE stream for instant verification & PC ↔ Mobile sync
  useEffect(() => {
    if (!isOnline || !currentAccount) return;
    let closed = false;
    let es: EventSource | null = null;

    (async () => {
      try {
        const ticket = await fetchSseTicket();
        if (closed) return;
        es = new EventSource(`/api/events?ticket=${encodeURIComponent(ticket)}`);

        es.addEventListener('devices', (evt) => {
          try {
            const data = JSON.parse((evt as MessageEvent).data) as { devices: ConnectedDevice[] };
            setNetworkInfo((prev) => (prev ? { ...prev, connectedDevices: data.devices } : prev));
          } catch {
            // ignore
          }
        });

        es.addEventListener('accounts_updated', (evt) => {
          try {
            const data = JSON.parse((evt as MessageEvent).data) as {
              accountId?: string;
              action?: string;
            };
            if (data.accountId === currentAccount.id) {
              if (data.action === 'deleted') {
                setAuthToken(null);
                setCurrentAccount(null);
                setConversations([]);
                setAccounts([]);
                return;
              }
              void refreshMe();
            }
            if (isVerified) {
              void loadAccounts();
              void loadNetworkInfo();
            }
          } catch {
            // ignore
          }
        });

        es.addEventListener('conversation_updated', (evt) => {
          try {
            const data = JSON.parse((evt as MessageEvent).data) as {
              conversation: Conversation;
              sourceId: string | null;
            };
            if (data.sourceId === clientId || !config.syncAcrossLan) return;
            setConversations((prev) => {
              const exists = prev.some((c) => c.id === data.conversation.id);
              const next = exists
                ? prev.map((c) => (c.id === data.conversation.id ? data.conversation : c))
                : [data.conversation, ...prev];
              return next.sort(
                (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
              );
            });
          } catch {
            // ignore
          }
        });

        es.addEventListener('conversation_deleted', (evt) => {
          try {
            const data = JSON.parse((evt as MessageEvent).data) as {
              id: string;
              sourceId: string | null;
            };
            if (data.sourceId === clientId || !config.syncAcrossLan) return;
            setConversations((prev) => prev.filter((c) => c.id !== data.id));
            setActiveConvId((prev) => (prev === data.id ? null : prev));
          } catch {
            // ignore
          }
        });

        es.addEventListener('config', (evt) => {
          try {
            const data = JSON.parse((evt as MessageEvent).data) as {
              config: WorkspaceConfig;
              sourceId: string | null;
            };
            if (data.sourceId === clientId || !config.syncAcrossLan) return;
            setConfig(data.config);
          } catch {
            // ignore
          }
        });
      } catch {
        // ignore SSE ticket errors
      }
    })();

    return () => {
      closed = true;
      es?.close();
    };
  }, [
    isOnline,
    currentAccount?.id,
    isVerified,
    clientId,
    config.syncAcrossLan,
    loadAccounts,
    loadNetworkInfo,
    refreshMe,
  ]);

  const handleAuthenticated = (token: string, account: AccountProfile) => {
    setAuthToken(token);
    setCurrentAccount(account);
    setAuthStatus((prev) => ({
      hasAccounts: true,
      requiresClaim: false,
      accountCount: Math.max(prev.accountCount, 1),
    }));
    setTab('chat');
  };

  const handleSignOut = async () => {
    streamAbortRef.current?.abort();
    setIsStreaming(false);
    await logoutAccount();
    setCurrentAccount(null);
    setConversations([]);
    setActiveConvId(null);
    setAccounts([]);
    setNetworkInfo(null);
    setDrawerOpen(false);
    try {
      const status = await fetchAuthStatus();
      setAuthStatus(status);
    } catch {
      // ignore
    }
  };

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConvId) || null,
    [conversations, activeConvId]
  );

  const activeBackend: BackendProfile = useMemo(() => {
    const found = config.backends.find((b) => b.id === config.activeBackendId);
    return found || config.backends[0] || DEFAULT_CONFIG.backends[0];
  }, [config]);

  const activeModel = activeConversation?.modelOverride || activeBackend.model || 'gemini-3.5-flash-lite';

  const pendingCount = useMemo(
    () => accounts.filter((a) => a.verificationStatus === 'pending').length,
    [accounts]
  );

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [conversations, searchQuery]);

  const updateConfig = useCallback(
    (next: WorkspaceConfig) => {
      setConfig(next);
      if (currentAccount?.isHost) {
        saveServerConfig(next).catch(() => {
          // ignore if offline
        });
      }
    },
    [currentAccount?.isHost]
  );

  const handleNewChat = () => {
    streamAbortRef.current?.abort();
    setIsStreaming(false);
    setActiveConvId(null);
    setTab('chat');
    setDrawerOpen(false);
  };

  const handleSelectConversation = (id: string) => {
    if (isStreaming) {
      streamAbortRef.current?.abort();
      setIsStreaming(false);
    }
    setActiveConvId(id);
    setTab('chat');
    setDrawerOpen(false);
  };

  const handleDeleteConversation = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeConvId === id) setActiveConvId(null);
    deleteServerConversation(id).catch(() => {
      // ignore if offline
    });
  };

  const persistConversation = useCallback((conv: Conversation) => {
    upsertServerConversation(conv).catch(() => {
      // ignore if offline
    });
  }, []);

  const runCompletion = useCallback(
    async (baseConv: Conversation, promptMessages: ChatMessage[], assistantMsgId: string) => {
      const controller = new AbortController();
      streamAbortRef.current = controller;
      setIsStreaming(true);

      let accumulated = '';
      const targetBackend = activeBackend;
      const targetModel = baseConv.modelOverride || targetBackend.model;
      const targetSystem = baseConv.systemPrompt || config.defaultSystemPrompt;
      const targetThinking: ThinkingLevel = baseConv.thinkingLevel || config.thinkingLevel;

      await streamChat({
        backend: targetBackend,
        model: targetModel,
        messages: promptMessages,
        systemPrompt: targetSystem,
        thinkingLevel: targetThinking,
        languageCode,
        replyScript,
        signal: controller.signal,
        onDelta: (chunk) => {
          accumulated += chunk;
          setConversations((prev) =>
            prev.map((c) =>
              c.id !== baseConv.id
                ? c
                : {
                    ...c,
                    updatedAt: new Date().toISOString(),
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId ? { ...m, content: accumulated } : m
                    ),
                  }
            )
          );
        },
        onDone: (meta) => {
          const isEmpty = !accumulated.trim() && !controller.signal.aborted;
          const finalContent = isEmpty
            ? 'No response received from the model. Please retry or switch models in the Models tab.'
            : accumulated;
          let finalConv: Conversation | null = null;
          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== baseConv.id) return c;
              const updated: Conversation = {
                ...c,
                updatedAt: new Date().toISOString(),
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        content: finalContent,
                        meta: {
                          engine: meta.engine,
                          backendName: targetBackend.name,
                          model: meta.model,
                          elapsedMs: meta.elapsedMs,
                          wordCount: meta.wordCount,
                          tokensEval: meta.tokensEval,
                          ...(isEmpty ? { error: true } : {}),
                        },
                      }
                    : m
                ),
              };
              finalConv = updated;
              return updated;
            })
          );
          if (finalConv) persistConversation(finalConv);
          setIsStreaming(false);
          streamAbortRef.current = null;
        },
        onError: (message) => {
          let finalConv: Conversation | null = null;
          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== baseConv.id) return c;
              const updated: Conversation = {
                ...c,
                updatedAt: new Date().toISOString(),
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        content: message,
                        meta: {
                          engine: targetBackend.engine,
                          backendName: targetBackend.name,
                          model: targetModel,
                          error: true,
                        },
                      }
                    : m
                ),
              };
              finalConv = updated;
              return updated;
            })
          );
          if (finalConv) persistConversation(finalConv);
          setIsStreaming(false);
          streamAbortRef.current = null;
        },
      });
    },
    [activeBackend, config.defaultSystemPrompt, config.thinkingLevel, languageCode, replyScript, persistConversation]
  );

  const handleSendMessage = async (text: string, attachments: MessageAttachment[]) => {
    if (!currentAccount) return;
    const now = new Date().toISOString();
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      content: text,
      createdAt: now,
      attachments: attachments.length > 0 ? attachments : undefined,
    };
    const assistantMsgId = `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const assistantPlaceholder: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: now,
      meta: {
        engine: activeBackend.engine,
        backendName: activeBackend.name,
        model: activeModel,
      },
    };

    let targetConv: Conversation;
    if (activeConversation) {
      targetConv = {
        ...activeConversation,
        updatedAt: now,
        messages: [...activeConversation.messages, userMsg, assistantPlaceholder],
      };
      setConversations((prev) => [targetConv, ...prev.filter((c) => c.id !== targetConv.id)]);
    } else {
      targetConv = {
        id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: deriveTitle(text),
        createdAt: now,
        updatedAt: now,
        systemPrompt: config.defaultSystemPrompt,
        backendId: activeBackend.id,
        thinkingLevel: config.thinkingLevel,
        ownerAccountId: currentAccount.id,
        ownerName: currentAccount.name,
        ownerRelation: formatAccountRelation(currentAccount),
        messages: [userMsg, assistantPlaceholder],
      };
      setConversations((prev) => [targetConv, ...prev]);
      setActiveConvId(targetConv.id);
    }

    const promptMessages = targetConv.messages.slice(0, -1);
    await runCompletion(targetConv, promptMessages, assistantMsgId);
  };

  const handleStopStreaming = () => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setIsStreaming(false);
    if (activeConversation) persistConversation(activeConversation);
  };

  const handleRegenerate = async () => {
    if (!activeConversation || isStreaming) return;
    const msgs = [...activeConversation.messages];
    if (msgs.length === 0) return;
    if (msgs[msgs.length - 1].role === 'assistant') msgs.pop();
    if (msgs.length === 0 || msgs[msgs.length - 1].role !== 'user') return;

    const assistantMsgId = `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const assistantPlaceholder: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
      meta: {
        engine: activeBackend.engine,
        backendName: activeBackend.name,
        model: activeModel,
      },
    };

    const updated: Conversation = {
      ...activeConversation,
      updatedAt: new Date().toISOString(),
      messages: [...msgs, assistantPlaceholder],
    };
    setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    await runCompletion(updated, msgs, assistantMsgId);
  };

  const handleUpdateConversationSystemPrompt = (prompt: string) => {
    if (activeConversation) {
      const updated = { ...activeConversation, systemPrompt: prompt, updatedAt: new Date().toISOString() };
      setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      persistConversation(updated);
    } else {
      updateConfig({ ...config, defaultSystemPrompt: prompt });
    }
  };

  const handleUpdateThinkingLevel = (level: ThinkingLevel) => {
    updateConfig({ ...config, thinkingLevel: level });
    if (activeConversation) {
      const updated = { ...activeConversation, thinkingLevel: level, updatedAt: new Date().toISOString() };
      setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    }
  };

  const handleToggleShare = (shared: boolean) => {
    if (!activeConversation) return;
    const updated = { ...activeConversation, sharedWithFamily: shared, updatedAt: new Date().toISOString() };
    setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    persistConversation(updated);
  };

  const handleUpdateLanguagePrefs = (nextLang: string, nextScript: ReplyScriptMode) => {
    if (!currentAccount) return;
    const optimistic = { ...currentAccount, preferredLanguage: nextLang, replyScript: nextScript };
    setCurrentAccount(optimistic);
    setAccounts((prev) => prev.map((a) => (a.id === currentAccount.id ? optimistic : a)));
    updateAccount(currentAccount.id, {
      preferredLanguage: nextLang,
      replyScript: nextScript,
    }).catch(() => {
      // keep locally if offline
    });
  };

  const handleExportHistory = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), conversations }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `localmesh-chats-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (authLoading) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-[#F7F8FA] dark:bg-[#0B0F13] text-sm text-slate-500 dark:text-slate-400">
        Loading LocalMesh...
      </div>
    );
  }

  // Gate unauthenticated or pending/declined device connections
  if (!currentAccount || !isVerified) {
    return (
      <AuthGate
        authStatus={authStatus}
        pendingAccount={currentAccount && !isVerified ? currentAccount : null}
        onAuthenticated={handleAuthenticated}
        onSignOut={() => void handleSignOut()}
        onRefreshStatus={() => void refreshMe()}
      />
    );
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white dark:bg-[#10161C] border-r border-slate-200 dark:border-slate-800/90">
      {/* Brand */}
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <button
          type="button"
          onClick={() => {
            setTab('chat');
            setDrawerOpen(false);
          }}
          className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          LocalMesh
        </button>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close navigation"
          className="inline-flex lg:hidden h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Primary actions */}
      <div className="px-3 pb-3 space-y-2.5">
        <button
          type="button"
          onClick={handleNewChat}
          className="flex w-full min-h-[40px] items-center justify-center gap-2 rounded-lg bg-[#0F766E] hover:bg-[#0D655E] px-3 text-sm font-medium text-white transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          New chat
        </button>

        <nav className="grid grid-cols-5 gap-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
          {(
            [
              { id: 'chat', label: 'Chat', icon: MessageSquare },
              { id: 'calendar', label: 'Cal', icon: CalendarDays },
              { id: 'family', label: 'Family', icon: Users },
              { id: 'network', label: 'LAN', icon: Wifi },
              { id: 'models', label: 'Models', icon: Cpu },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setDrawerOpen(false);
                }}
                className={`relative inline-flex flex-col items-center justify-center gap-0.5 rounded-md py-1.5 text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-[#182028] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {item.label}
                {item.id === 'family' && pendingCount > 0 && currentAccount.isHost && (
                  <span className="sr-only">{pendingCount} pending</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search chats..."
            className="w-full min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 pl-8 pr-3 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none"
          />
        </div>
      </div>

      {/* Conversation list */}
      <div className="flex-1 min-h-0 overflow-y-auto mesh-scroll px-2 pb-3">
        {filteredConversations.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-slate-400 dark:text-slate-500">
            {searchQuery.trim() ? 'No matching chats.' : 'Your conversations appear here.'}
          </div>
        ) : (
          <ul className="space-y-0.5">
            {filteredConversations.map((c) => {
              const selected = c.id === activeConvId && tab === 'chat';
              const isShared = c.ownerAccountId && c.ownerAccountId !== currentAccount.id;
              return (
                <li key={c.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => handleSelectConversation(c.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2.5 text-left transition-colors cursor-pointer ${
                      selected
                        ? 'bg-slate-100 dark:bg-slate-800/90 text-slate-900 dark:text-slate-100'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="min-w-0 flex-1 pr-6">
                      <div className="truncate text-[13px] font-medium">{c.title}</div>
                      <div className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums truncate">
                        {formatRelativeTime(c.updatedAt)}
                        {isShared && c.ownerName ? ` · ${c.ownerName}` : c.sharedWithFamily ? ' · Shared' : ''}
                      </div>
                    </div>
                  </button>
                  {(!isShared || currentAccount.isHost) && (
                    <button
                      type="button"
                      onClick={(e) => handleDeleteConversation(c.id, e)}
                      aria-label={`Delete ${c.title}`}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 transition-all cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Active identity & footer actions */}
      <div className="shrink-0 border-t border-slate-200 dark:border-slate-800/80 p-3 space-y-2.5 pb-safe">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              {currentAccount.name}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {formatAccountRelation(currentAccount)}
              {currentAccount.isHost ? ' · Host' : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            title="Switch account or sign out"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>

        <PWAInstallButton compact fullWidth />

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setIsDark((d) => !d)}
            className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            {isDark ? 'Light' : 'Dark'}
          </button>
          <button
            type="button"
            onClick={handleExportHistory}
            disabled={conversations.length === 0}
            title="Export chat history as JSON"
            className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 px-3 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/80 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </button>
        </div>
      </div>
    </div>
  );

  const headerTitle =
    tab === 'calendar'
      ? 'Calendar'
      : tab === 'family'
      ? 'Family Tree'
      : tab === 'network'
      ? 'Network & Mobile'
      : tab === 'models'
      ? 'Models & Backends'
      : activeConversation?.title || 'New Chat';

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#F7F8FA] dark:bg-[#0B0F13] text-[#11181C] dark:text-[#EEF2F5]">
      <aside className="hidden lg:block w-[276px] shrink-0 h-full">{sidebarContent}</aside>

      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-black/50 backdrop-blur-xs"
          onClick={() => setDrawerOpen(false)}
        >
          <div className="h-full w-[290px] max-w-[85vw]" onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col h-full">
        <header className="flex h-[52px] lg:h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800/90 bg-white/85 dark:bg-[#10161C]/90 backdrop-blur-md px-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu and chat history"
              className="inline-flex lg:hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
              {headerTitle}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {currentAccount.isHost && pendingCount > 0 && tab !== 'family' && (
              <button
                type="button"
                onClick={() => setTab('family')}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-2.5 text-xs font-medium text-amber-900 dark:text-amber-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {pendingCount} pending
              </button>
            )}

            <button
              type="button"
              onClick={() => setTab('models')}
              className="hidden sm:inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 px-3 text-xs font-mono text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="truncate max-w-[150px]">{activeModel}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                void loadNetworkInfo();
                setQrOpen(true);
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-3 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <QrCode className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Connect mobile</span>
              <span className="sm:hidden">Pair</span>
            </button>
          </div>
        </header>

        {!isOnline && (
          <div className="flex shrink-0 items-center justify-center gap-2 bg-amber-100 dark:bg-amber-950/70 px-4 py-1.5 text-xs font-medium text-amber-900 dark:text-amber-200 border-b border-amber-200 dark:border-amber-900">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>Offline — reconnect to send messages or sync devices.</span>
          </div>
        )}

        <main className="flex-1 min-h-0 overflow-hidden">
          {tab === 'chat' && (
            <ChatView
              conversation={activeConversation}
              currentAccount={currentAccount}
              activeBackend={activeBackend}
              activeModel={activeModel}
              thinkingLevel={activeConversation?.thinkingLevel || config.thinkingLevel}
              defaultSystemPrompt={config.defaultSystemPrompt}
              languageCode={languageCode}
              replyScript={replyScript}
              isStreaming={isStreaming}
              onSendMessage={handleSendMessage}
              onStopStreaming={handleStopStreaming}
              onRegenerate={handleRegenerate}
              onUpdateSystemPrompt={handleUpdateConversationSystemPrompt}
              onUpdateThinkingLevel={handleUpdateThinkingLevel}
              onUpdateLanguagePrefs={handleUpdateLanguagePrefs}
              onToggleShare={handleToggleShare}
              onOpenModels={() => setTab('models')}
              onOpenCalendar={() => setTab('calendar')}
            />
          )}
          {tab === 'calendar' && (
            <CalendarView
              onAskBitu={(prompt) => {
                setTab('chat');
                setDrawerOpen(false);
                void handleSendMessage(prompt, []);
              }}
            />
          )}
          {tab === 'family' && (
            <FamilyView
              currentAccount={currentAccount}
              accounts={accounts}
              connectedDevices={networkInfo?.connectedDevices || []}
              config={config}
              loading={accountsLoading}
              onRefresh={() => {
                void loadAccounts();
                void refreshMe();
              }}
              onUpdateConfig={updateConfig}
            />
          )}
          {tab === 'network' && (
            <NetworkView
              networkInfo={networkInfo}
              loading={networkLoading}
              onRefresh={() => void loadNetworkInfo()}
            />
          )}
          {tab === 'models' && (
            <ModelsView config={config} onUpdateConfig={updateConfig} />
          )}
        </main>

        {/* Mobile bottom navigation bar */}
        <nav
          aria-label="Primary navigation"
          className="grid lg:hidden grid-cols-5 h-[56px] shrink-0 items-center border-t border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-[#10161C]/95 backdrop-blur-md pb-safe"
        >
          {(
            [
              { id: 'chat', label: 'Chat', icon: MessageSquare },
              { id: 'calendar', label: 'Calendar', icon: CalendarDays },
              { id: 'family', label: 'Family', icon: Users },
              { id: 'network', label: 'LAN', icon: Wifi },
              { id: 'models', label: 'Models', icon: Cpu },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'text-[#0F766E] dark:text-teal-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="h-[19px] w-[19px]" />
                <span>
                  {item.label}
                  {item.id === 'family' && pendingCount > 0 && currentAccount.isHost
                    ? ` (${pendingCount})`
                    : ''}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      <ConnectQrModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        networkInfo={networkInfo}
        onOpenNetworkTab={() => setTab('network')}
      />
    </div>
  );
}
