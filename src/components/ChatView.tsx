import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  CalendarDays,
  Check,
  Copy,
  Globe,
  ImagePlus,
  Loader2,
  Mic,
  RefreshCw,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AccountProfile,
  BackendProfile,
  ChatMessage,
  Conversation,
  MessageAttachment,
  ThinkingLevel,
} from '../types.ts';
import { SYSTEM_PROMPT_PRESETS } from '../types.ts';
import {
  formatAccountRelation,
  synthesizeSpeech,
  transcribeVoiceAudio,
} from '../lib/api.ts';
import {
  FOCUS_LANGUAGE_CODES,
  INDIAN_LANGUAGES,
  MULTILINGUAL_STARTERS,
  REPLY_SCRIPT_OPTIONS,
  detectTextDirection,
  detectTtsLanguageCode,
  getLanguageByCode,
  type ReplyScriptMode,
} from '../lib/languages.ts';
import { getDualCalendarNow, type DualCalendarDate } from '../lib/assameseCalendar.ts';
import { MarkdownMessage } from './MarkdownMessage.tsx';

interface ChatViewProps {
  conversation: Conversation | null;
  currentAccount: AccountProfile;
  activeBackend: BackendProfile;
  activeModel: string;
  thinkingLevel: ThinkingLevel;
  defaultSystemPrompt: string;
  languageCode: string;
  replyScript: ReplyScriptMode;
  isStreaming: boolean;
  onSendMessage: (text: string, attachments: MessageAttachment[]) => void;
  onStopStreaming: () => void;
  onRegenerate: () => void;
  onUpdateSystemPrompt: (prompt: string) => void;
  onUpdateThinkingLevel: (level: ThinkingLevel) => void;
  onUpdateLanguagePrefs: (languageCode: string, replyScript: ReplyScriptMode) => void;
  onToggleShare?: (shared: boolean) => void;
  onOpenModels: () => void;
  onOpenCalendar?: () => void;
}

function formatElapsed(ms?: number): string {
  if (!ms || ms <= 0) return '';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const ChatView: React.FC<ChatViewProps> = ({
  conversation,
  currentAccount,
  activeBackend,
  activeModel,
  thinkingLevel,
  defaultSystemPrompt,
  languageCode,
  replyScript,
  isStreaming,
  onSendMessage,
  onStopStreaming,
  onRegenerate,
  onUpdateSystemPrompt,
  onUpdateThinkingLevel,
  onUpdateLanguagePrefs,
  onToggleShare,
  onOpenModels,
  onOpenCalendar,
}) => {
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<MessageAttachment[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showPromptPanel, setShowPromptPanel] = useState(false);
  const [showLangPanel, setShowLangPanel] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [dualNow, setDualNow] = useState<DualCalendarDate>(() => getDualCalendarNow());

  useEffect(() => {
    const t = setInterval(() => setDualNow(getDualCalendarNow()), 30000);
    return () => clearInterval(t);
  }, []);

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordCanceledRef = useRef(false);

  // Text-to-speech playback state
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const messages = conversation?.messages || [];
  const effectiveSystemPrompt = conversation?.systemPrompt ?? defaultSystemPrompt;
  const currentLang = getLanguageByCode(languageCode);
  const inputDir = draft ? detectTextDirection(draft) : currentLang.dir || 'ltr';

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (stickToBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, messages[messages.length - 1]?.content, isStreaming]);

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 180)}px`;
  }, [draft]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      recordStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioElRef.current?.pause();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceFromBottom < 120;
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isStreaming || isRecording || isTranscribing) return;
    const trimmed = draft.trim();
    if (!trimmed && attachments.length === 0) return;
    stickToBottomRef.current = true;
    onSendMessage(trimmed || 'Describe this image.', attachments);
    setDraft('');
    setAttachments([]);
    setInlineError(null);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setInlineError(null);

    for (const file of files.slice(0, 3 - attachments.length)) {
      if (!file.type.startsWith('image/')) {
        setInlineError('Only image attachments are supported right now.');
        continue;
      }
      if (file.size > 6 * 1024 * 1024) {
        setInlineError('Images must be under 6 MB.');
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = result.indexOf(',');
        const dataBase64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : '';
        if (!dataBase64) return;
        setAttachments((prev) => [
          ...prev,
          {
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            mimeType: file.type,
            dataBase64,
            previewUrl: result,
          },
        ]);
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  // Voice recording (MediaRecorder -> Gemini transcribe with browser SpeechRecognition fallback)
  const startBrowserSpeechFallback = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setInlineError('Microphone recording is not supported in this browser.');
      return;
    }

    try {
      const rec = new SpeechRec() as {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
      rec.lang = currentLang.speechCode;
      rec.interimResults = false;
      setIsRecording(true);
      rec.onresult = (evt) => {
        const text = evt.results?.[0]?.[0]?.transcript || '';
        if (text.trim()) setDraft((prev) => (prev ? `${prev} ${text.trim()}` : text.trim()));
      };
      rec.onerror = () => {
        setInlineError('Could not capture speech. Check microphone permission.');
        setIsRecording(false);
      };
      rec.onend = () => setIsRecording(false);
      rec.start();
    } catch {
      setInlineError('Could not start voice input.');
      setIsRecording(false);
    }
  };

  const handleStartRecording = async () => {
    setInlineError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      startBrowserSpeechFallback();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;
      mediaChunksRef.current = [];
      recordCanceledRef.current = false;

      const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) mediaChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        if (recordTimerRef.current) clearInterval(recordTimerRef.current);
        recordStreamRef.current?.getTracks().forEach((t) => t.stop());
        recordStreamRef.current = null;
        setIsRecording(false);
        setRecordingSec(0);

        if (recordCanceledRef.current) return;
        const blobType = recorder.mimeType || chosenMime || 'audio/webm';
        const blob = new Blob(mediaChunksRef.current, { type: blobType });
        if (blob.size < 200) return;

        setIsTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => {
              const s = typeof r.result === 'string' ? r.result : '';
              const i = s.indexOf(',');
              resolve(i >= 0 ? s.slice(i + 1) : '');
            };
            r.onerror = () => reject(new Error('Failed to read audio clip.'));
            r.readAsDataURL(blob);
          });

          const text = await transcribeVoiceAudio({
            audioBase64: base64,
            mimeType: blobType,
            languageName: currentLang.name,
            replyScript,
          });
          if (text) {
            setDraft((prev) => (prev ? `${prev} ${text}` : text));
            textareaRef.current?.focus();
          } else {
            setInlineError('No speech detected. Try speaking clearly and closer to the mic.');
          }
        } catch (err) {
          setInlineError(err instanceof Error ? err.message : 'Voice transcription failed.');
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSec(0);
      recordTimerRef.current = setInterval(() => setRecordingSec((s) => s + 1), 1000);
    } catch {
      setInlineError('Microphone permission denied. Allow microphone access in your browser settings.');
    }
  };

  const handleStopRecording = (cancel = false) => {
    recordCanceledRef.current = cancel;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      setIsRecording(false);
      setRecordingSec(0);
    }
  };

  // Text-to-speech playback (Gemini TTS WAV with browser speechSynthesis fallback)
  const stopSpeaking = () => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
    setLoadingTtsId(null);
  };

  const speakWithBrowserFallback = (msg: ChatMessage) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setInlineError('Speech playback is unavailable on this device.');
      return;
    }
    const clean = msg.content.replace(/```[\s\S]*?```/g, '').replace(/[#*_`>~]/g, '');
    const utter = new SpeechSynthesisUtterance(clean);
    const ttsLang = languageCode === 'auto' ? detectTtsLanguageCode(clean, 'en-IN') : currentLang.ttsCode;
    utter.lang = ttsLang;
    const voices = window.speechSynthesis.getVoices();
    const match = voices.find((v) => v.lang.toLowerCase().startsWith(ttsLang.slice(0, 2).toLowerCase()));
    if (match) utter.voice = match;
    utter.onend = () => setSpeakingMsgId(null);
    utter.onerror = () => setSpeakingMsgId(null);
    setSpeakingMsgId(msg.id);
    window.speechSynthesis.speak(utter);
  };

  const handleToggleSpeak = async (msg: ChatMessage) => {
    if (speakingMsgId === msg.id || loadingTtsId === msg.id) {
      stopSpeaking();
      return;
    }
    stopSpeaking();
    setInlineError(null);
    setLoadingTtsId(msg.id);

    const ttsLang = languageCode === 'auto' ? detectTtsLanguageCode(msg.content, 'en-IN') : currentLang.ttsCode;

    try {
      const { audioBase64, mimeType } = await synthesizeSpeech({
        text: msg.content,
        language: ttsLang,
      });
      const audio = new Audio(`data:${mimeType};base64,${audioBase64}`);
      audioElRef.current = audio;
      audio.onended = () => {
        setSpeakingMsgId(null);
        audioElRef.current = null;
      };
      audio.onerror = () => {
        setSpeakingMsgId(null);
        audioElRef.current = null;
      };
      setLoadingTtsId(null);
      setSpeakingMsgId(msg.id);
      await audio.play();
    } catch {
      setLoadingTtsId(null);
      speakWithBrowserFallback(msg);
    }
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  const scriptLabel =
    replyScript === 'match'
      ? 'Match typing'
      : replyScript === 'native'
      ? 'Native script'
      : replyScript === 'roman'
      ? 'English letters'
      : 'English';

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Message scroll viewport */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 min-h-0 overflow-y-auto mesh-scroll px-4 sm:px-6 lg:px-10"
      >
        {messages.length === 0 ? (
          <div className="mx-auto flex min-h-full max-w-2xl flex-col justify-center py-8 sm:py-14">
            <div className="mb-5 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#0F766E]/10 dark:bg-teal-400/12 text-[#0F766E] dark:text-teal-300">
              <svg viewBox="0 0 28 28" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.1">
                <path d="M7 20L14 7L21 20H7Z" strokeLinejoin="round" />
                <path d="M14 7V15.5" strokeLinecap="round" />
                <circle cx="14" cy="7" r="2.2" fill="currentColor" stroke="none" />
                <circle cx="7" cy="20" r="2" fill="currentColor" stroke="none" />
                <circle cx="21" cy="20" r="2" fill="currentColor" stroke="none" />
              </svg>
            </div>

            <h1
              className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-slate-100"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Welcome back, {currentAccount.name}
            </h1>
            <p className="mt-2.5 text-[15px] leading-relaxed text-slate-600 dark:text-slate-400 max-w-xl">
              Verified as{' '}
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {formatAccountRelation(currentAccount)}
              </span>{' '}
              on {currentAccount.deviceLabel}. Type or speak with Bitu in any Indian language—native
              script or English letters (Hinglish, Roman Assamese, Punjabi, and more).
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span>{currentLang.name}</span>
              <span aria-hidden="true">·</span>
              <span>{scriptLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-700 dark:text-slate-300">{activeModel}</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={onOpenModels}
                className="font-medium text-[#0F766E] dark:text-teal-400 hover:underline cursor-pointer"
              >
                Switch backend
              </button>
            </div>

            {onOpenCalendar && (
              <button
                type="button"
                onClick={onOpenCalendar}
                className="mt-2.5 inline-flex w-fit flex-wrap items-center gap-x-2 gap-y-0.5 text-left text-xs text-slate-600 dark:text-slate-300 hover:text-[#0F766E] dark:hover:text-teal-300 transition-colors cursor-pointer"
              >
                <CalendarDays className="h-3.5 w-3.5 shrink-0 text-[#0F766E] dark:text-teal-400" />
                <span className="tabular-nums">{dualNow.gregorian.shortFormatted}</span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span>{dualNow.assamese.shortFormatted}</span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {dualNow.gregorian.time12Short} IST
                </span>
              </button>
            )}

            <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {MULTILINGUAL_STARTERS.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => {
                    stickToBottomRef.current = true;
                    onSendMessage(item.prompt, []);
                  }}
                  className="group text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer"
                >
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 group-hover:text-[#0F766E] dark:group-hover:text-teal-300 transition-colors">
                    {item.title}
                  </div>
                  <div className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400 line-clamp-2">
                    {item.prompt}
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-6 py-6 sm:py-8">
            {messages.map((msg, idx) => {
              const isLast = idx === messages.length - 1;
              const isUser = msg.role === 'user';
              const isAssistantStreaming = !isUser && isLast && isStreaming;
              const msgDir = detectTextDirection(msg.content);

              if (isUser) {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[88%] sm:max-w-[78%] space-y-2">
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className="flex flex-wrap justify-end gap-2">
                          {msg.attachments.map((att) =>
                            att.previewUrl ? (
                              <img
                                key={att.id}
                                src={att.previewUrl}
                                alt={att.name}
                                className="max-h-48 max-w-xs rounded-xl border border-slate-200 dark:border-slate-700 object-cover"
                              />
                            ) : (
                              <div
                                key={att.id}
                                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300"
                              >
                                {att.name}
                              </div>
                            )
                          )}
                        </div>
                      )}
                      <div
                        dir={msgDir}
                        className="rounded-2xl rounded-br-sm bg-slate-900 dark:bg-slate-200 px-4 py-3 text-[15px] leading-relaxed text-white dark:text-slate-900 whitespace-pre-wrap break-words"
                      >
                        {msg.content}
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="space-y-2" dir={msgDir}>
                  {msg.meta?.error ? (
                    <div className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 p-3.5 text-sm text-red-800 dark:text-red-200">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1 break-words">{msg.content}</div>
                    </div>
                  ) : (
                    <MarkdownMessage content={msg.content || ''} streaming={isAssistantStreaming} />
                  )}

                  {!isAssistantStreaming && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1" dir="ltr">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className="font-mono">{msg.meta?.model || activeModel}</span>
                        {msg.meta?.elapsedMs ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{formatElapsed(msg.meta.elapsedMs)}</span>
                          </>
                        ) : null}
                        {msg.meta?.wordCount ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{msg.meta.wordCount} words</span>
                          </>
                        ) : null}
                        {msg.meta?.tokensEval ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{msg.meta.tokensEval} tokens</span>
                          </>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-1">
                        {!msg.meta?.error && msg.content.trim() && (
                          <button
                            type="button"
                            onClick={() => void handleToggleSpeak(msg)}
                            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2 text-xs text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
                          >
                            {loadingTtsId === msg.id ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                Loading
                              </>
                            ) : speakingMsgId === msg.id ? (
                              <>
                                <VolumeX className="h-3.5 w-3.5 text-[#0F766E] dark:text-teal-400" />
                                Stop
                              </>
                            ) : (
                              <>
                                <Volume2 className="h-3.5 w-3.5" />
                                Listen
                              </>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopyMessage(msg)}
                          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2 text-xs text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-[#0F766E] dark:text-teal-400" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copy
                            </>
                          )}
                        </button>
                        {isLast && (
                          <button
                            type="button"
                            onClick={onRegenerate}
                            disabled={isStreaming}
                            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2 text-xs text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors disabled:opacity-40 cursor-pointer"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Retry
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Composer area */}
      <div className="shrink-0 border-t border-slate-200/70 dark:border-slate-800/80 bg-[#F7F8FA] dark:bg-[#0B0F13] px-3 sm:px-6 lg:px-10 py-3">
        <div className="mx-auto max-w-3xl">
          {/* Indian Language & Reply Script selector panel */}
          {showLangPanel && (
            <div className="mb-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Indian language &amp; voice settings
                </span>
                <button
                  type="button"
                  onClick={() => setShowLangPanel(false)}
                  aria-label="Close language settings"
                  className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Focus languages
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {FOCUS_LANGUAGE_CODES.map((code) => {
                    const active = languageCode === code;
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => onUpdateLanguagePrefs(code, replyScript)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-[#0F766E] text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        {code === 'auto'
                          ? 'Auto'
                          : code === 'as-IN'
                          ? 'Assamese · অসমীয়া'
                          : code === 'hi-IN'
                          ? 'Hindi · हिन्दी'
                          : 'English'}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    All Indian languages
                  </label>
                  <select
                    value={languageCode}
                    onChange={(e) => onUpdateLanguagePrefs(e.target.value, replyScript)}
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <optgroup label="Focus languages">
                      {INDIAN_LANGUAGES.filter((l) =>
                        (FOCUS_LANGUAGE_CODES as readonly string[]).includes(l.code)
                      ).map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.name} — {lang.nativeName}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Other Indian languages">
                      {INDIAN_LANGUAGES.filter(
                        (l) => !(FOCUS_LANGUAGE_CODES as readonly string[]).includes(l.code)
                      ).map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.name} — {lang.nativeName}
                          {lang.romanLabel ? ` (${lang.romanLabel})` : ''}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    AI reply style
                  </label>
                  <select
                    value={replyScript}
                    onChange={(e) => onUpdateLanguagePrefs(languageCode, e.target.value as ReplyScriptMode)}
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {REPLY_SCRIPT_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {REPLY_SCRIPT_OPTIONS.find((o) => o.id === replyScript)?.description}. Saved to{' '}
                {currentAccount.name}’s profile so every family member keeps their own language.
              </p>
            </div>
          )}

          {/* Collapsible system prompt / reasoning controls */}
          {showPromptPanel && (
            <div className="mb-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Response style &amp; system prompt
                </span>
                <button
                  type="button"
                  onClick={() => setShowPromptPanel(false)}
                  aria-label="Close prompt settings"
                  className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SYSTEM_PROMPT_PRESETS.map((preset) => {
                  const active = effectiveSystemPrompt.trim() === preset.prompt.trim();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onUpdateSystemPrompt(preset.prompt)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#0F766E] text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {preset.name}
                    </button>
                  );
                })}
              </div>

              <textarea
                value={effectiveSystemPrompt}
                onChange={(e) => onUpdateSystemPrompt(e.target.value)}
                rows={2}
                placeholder="Instructions for how the model should reply..."
                className="w-full resize-none rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-800 dark:text-slate-200 focus:border-[#0F766E] focus:outline-none"
              />

              {activeBackend.engine === 'gemini' && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Reasoning depth
                  </span>
                  <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
                    {(['minimal', 'low', 'medium', 'high'] as ThinkingLevel[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => onUpdateThinkingLevel(lvl)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors cursor-pointer ${
                          thinkingLevel === lvl
                            ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {conversation && currentAccount.relationshipType === 'family' && onToggleShare && (
                <label className="flex items-center gap-2 pt-1 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(conversation.sharedWithFamily)}
                    onChange={(e) => onToggleShare(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#0F766E] rounded"
                  />
                  Share this conversation with verified family members
                </label>
              )}
            </div>
          )}

          {inlineError && (
            <div className="mb-2 flex items-center gap-2 text-xs text-red-600 dark:text-red-400">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{inlineError}</span>
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-slate-200 dark:border-slate-700/90 bg-white dark:bg-[#131920] focus-within:border-[#0F766E] dark:focus-within:border-teal-500 transition-colors"
          >
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 px-3 pt-3">
                {attachments.map((att) => (
                  <div key={att.id} className="relative">
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      className="h-14 w-14 rounded-lg border border-slate-200 dark:border-slate-700 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((p) => p.id !== att.id))}
                      aria-label={`Remove ${att.name}`}
                      className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-white hover:bg-red-600 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {isRecording ? (
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="flex items-center gap-2.5 text-sm text-slate-900 dark:text-slate-100">
                  <Mic className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0" />
                  <span className="font-medium">Listening ({currentLang.name})</span>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatTimer(recordingSec)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleStopRecording(true)}
                    className="min-h-[36px] rounded-lg px-3 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStopRecording(false)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D655E] px-3 text-xs font-medium text-white cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Done
                  </button>
                </div>
              </div>
            ) : isTranscribing ? (
              <div className="flex items-center gap-2.5 px-4 py-3.5 text-sm text-slate-600 dark:text-slate-300">
                <Loader2 className="h-4 w-4 animate-spin text-[#0F766E] dark:text-teal-400" />
                <span>Transcribing voice in {currentLang.name}...</span>
              </div>
            ) : (
              <div className="flex items-end gap-1 p-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={attachments.length >= 3 || isStreaming}
                  aria-label="Attach image"
                  title="Attach image"
                  className="inline-flex h-10 w-10 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <ImagePlus className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowLangPanel((v) => !v);
                    setShowPromptPanel(false);
                  }}
                  aria-label="Indian language settings"
                  title={`Language: ${currentLang.name} (${scriptLabel})`}
                  className={`inline-flex h-10 w-10 sm:h-9 sm:w-auto sm:px-2.5 shrink-0 items-center justify-center gap-1 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    showLangPanel
                      ? 'bg-[#0F766E]/10 dark:bg-teal-400/15 text-[#0F766E] dark:text-teal-300'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Globe className="h-4 w-4 shrink-0" />
                  <span className="hidden sm:inline whitespace-nowrap">
                    {languageCode === 'auto' ? 'Auto' : currentLang.name.split(' ')[0]}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowPromptPanel((v) => !v);
                    setShowLangPanel(false);
                  }}
                  aria-label="Response style and system prompt"
                  title="Response style"
                  className={`inline-flex h-10 w-10 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                    showPromptPanel
                      ? 'bg-[#0F766E]/10 dark:bg-teal-400/15 text-[#0F766E] dark:text-teal-300'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <SlidersHorizontal className="h-4 w-4" />
                </button>

                <textarea
                  ref={textareaRef}
                  value={draft}
                  dir={inputDir}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={handleKeyDown}
                  rows={1}
                  placeholder={
                    languageCode === 'auto'
                      ? 'Message Bitu in English, Hinglish, Assamese, or Hindi...'
                      : `Message Bitu in ${currentLang.name}${
                          currentLang.romanLabel ? ` / ${currentLang.romanLabel}` : ''
                        }...`
                  }
                  className="max-h-44 min-h-[40px] sm:min-h-[36px] flex-1 resize-none bg-transparent py-2 px-1 text-[15px] leading-snug text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none mesh-scroll"
                />

                <button
                  type="button"
                  onClick={() => void handleStartRecording()}
                  disabled={isStreaming}
                  aria-label="Speak message"
                  title={`Voice input (${currentLang.name})`}
                  className="inline-flex h-10 w-10 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-[#0F766E] dark:hover:text-teal-300 disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <Mic className="h-4 w-4" />
                </button>

                {isStreaming ? (
                  <button
                    type="button"
                    onClick={onStopStreaming}
                    aria-label="Stop generating"
                    title="Stop"
                    className="inline-flex h-10 w-10 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!draft.trim() && attachments.length === 0}
                    aria-label="Send message"
                    title="Send"
                    className="inline-flex h-10 w-10 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-[#0F766E] text-white hover:bg-[#0D655E] disabled:opacity-35 disabled:hover:bg-[#0F766E] transition-colors cursor-pointer"
                  >
                    <ArrowUp className="h-4.5 w-4.5" />
                  </button>
                )}
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
