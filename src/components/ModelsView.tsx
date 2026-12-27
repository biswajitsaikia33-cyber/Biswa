import React, { useState } from 'react';
import {
  Check,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  BackendProfile,
  EngineType,
  WorkspaceConfig,
} from '../types.ts';
import { SYSTEM_PROMPT_PRESETS } from '../types.ts';
import { formatBytes, testBackendConnection } from '../lib/api.ts';

interface ModelsViewProps {
  config: WorkspaceConfig;
  onUpdateConfig: (next: WorkspaceConfig) => void;
}

export const ModelsView: React.FC<ModelsViewProps> = ({ config, onUpdateConfig }) => {
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testMessages, setTestMessages] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [showAddForm, setShowAddForm] = useState(false);

  const [newName, setNewName] = useState('');
  const [newEngine, setNewEngine] = useState<EngineType>('ollama');
  const [newUrl, setNewUrl] = useState('http://127.0.0.1:11434');
  const [newModel, setNewModel] = useState('');

  const handleSetActive = (backendId: string) => {
    onUpdateConfig({ ...config, activeBackendId: backendId });
  };

  const handleUpdateBackend = (id: string, patch: Partial<BackendProfile>) => {
    onUpdateConfig({
      ...config,
      backends: config.backends.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    });
  };

  const handleDeleteBackend = (id: string) => {
    const remaining = config.backends.filter((b) => b.id !== id);
    if (remaining.length === 0) return;
    onUpdateConfig({
      ...config,
      backends: remaining,
      activeBackendId: config.activeBackendId === id ? remaining[0].id : config.activeBackendId,
    });
  };

  const handleTest = async (backend: BackendProfile) => {
    setTestingId(backend.id);
    setTestMessages((prev) => ({ ...prev, [backend.id]: { ok: true, text: 'Checking server...' } }));
    try {
      const result = await testBackendConnection(backend.engine, backend.baseUrl);
      if (result.ok) {
        const count = result.models.length;
        const firstModel = result.models[0]?.id;
        const shouldReplaceModel =
          Boolean(firstModel) &&
          (!backend.model || !result.models.some((m) => m.id === backend.model));

        handleUpdateBackend(backend.id, {
          lastStatus: 'online',
          lastCheckedAt: new Date().toISOString(),
          lastError: undefined,
          discoveredModels: result.models,
          ...(shouldReplaceModel ? { model: firstModel } : {}),
        });
        setTestMessages((prev) => ({
          ...prev,
          [backend.id]: {
            ok: true,
            text:
              count > 0
                ? `Connected · ${count} model${count === 1 ? '' : 's'} found${
                    result.latencyMs ? ` · ${result.latencyMs} ms` : ''
                  }`
                : 'Connected, but no models are loaded on this server yet.',
          },
        }));
      } else {
        handleUpdateBackend(backend.id, {
          lastStatus: 'offline',
          lastCheckedAt: new Date().toISOString(),
          lastError: result.error || 'Could not reach server.',
        });
        setTestMessages((prev) => ({
          ...prev,
          [backend.id]: {
            ok: false,
            text: result.error || 'Could not reach server.',
          },
        }));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Probe failed.';
      setTestMessages((prev) => ({ ...prev, [backend.id]: { ok: false, text: msg } }));
    } finally {
      setTestingId(null);
    }
  };

  const handleAddBackend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newUrl.trim()) return;
    const id = `custom-${Date.now()}`;
    const created: BackendProfile = {
      id,
      name: newName.trim(),
      engine: newEngine,
      baseUrl: newUrl.trim().replace(/\/+$/, ''),
      model: newModel.trim() || (newEngine === 'ollama' ? 'llama3.2' : 'local-model'),
      lastStatus: 'untested',
    };
    onUpdateConfig({
      ...config,
      backends: [...config.backends, created],
      activeBackendId: id,
    });
    setNewName('');
    setNewModel('');
    setShowAddForm(false);
  };

  return (
    <div className="h-full overflow-y-auto mesh-scroll px-4 sm:px-6 lg:px-10 py-6 sm:py-8">
      <div className="mx-auto max-w-5xl space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <h1
              className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Models &amp; Backends
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              Use the built-in host engine instantly, or connect Ollama, LM Studio, llama.cpp,
              or any OpenAI-compatible server running on your PC or local network.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D655E] px-3.5 py-2 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Add local server
          </button>
        </div>

        {/* Inline Add Server Form */}
        {showAddForm && (
          <form
            onSubmit={handleAddBackend}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] p-5 space-y-4"
          >
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Add custom local or LAN server
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Display name
                </label>
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Office GPU PC"
                  required
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Protocol
                </label>
                <select
                  value={newEngine}
                  onChange={(e) => {
                    const next = e.target.value as EngineType;
                    setNewEngine(next);
                    if (next === 'ollama') setNewUrl('http://192.168.1.100:11434');
                    else setNewUrl('http://192.168.1.100:1234');
                  }}
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="ollama">Ollama API</option>
                  <option value="openai">OpenAI-compatible (LM Studio / llama.cpp)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Server URL
                </label>
                <input
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder="http://127.0.0.1:11434"
                  required
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Default model
                </label>
                <input
                  value={newModel}
                  onChange={(e) => setNewModel(e.target.value)}
                  placeholder="llama3.2"
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="min-h-[38px] rounded-lg px-3.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[38px] rounded-lg bg-[#0F766E] hover:bg-[#0D655E] px-4 text-xs font-medium text-white cursor-pointer"
              >
                Save server
              </button>
            </div>
          </form>
        )}

        {/* Backend list */}
        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920]">
          {config.backends.map((backend) => {
            const isActive = backend.id === config.activeBackendId;
            const statusMsg = testMessages[backend.id];
            const isTesting = testingId === backend.id;

            return (
              <div key={backend.id} className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <h2
                        className="text-base font-semibold text-slate-900 dark:text-slate-100"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        {backend.name}
                      </h2>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {backend.engine === 'gemini'
                          ? 'Built-in cloud host'
                          : backend.engine === 'ollama'
                          ? 'Ollama protocol'
                          : 'OpenAI-compatible'}
                      </span>
                      {backend.lastStatus === 'online' && (
                        <>
                          <span aria-hidden="true" className="text-xs text-slate-300 dark:text-slate-600">·</span>
                          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Reachable</span>
                        </>
                      )}
                      {backend.lastStatus === 'offline' && (
                        <>
                          <span aria-hidden="true" className="text-xs text-slate-300 dark:text-slate-600">·</span>
                          <span className="text-xs font-medium text-red-700 dark:text-red-400">Unreachable</span>
                        </>
                      )}
                    </div>
                    {statusMsg && (
                      <p
                        className={`mt-1 text-xs ${
                          statusMsg.ok
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {statusMsg.text}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleTest(backend)}
                      disabled={isTesting}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isTesting ? 'animate-spin' : ''}`} />
                      {backend.engine === 'gemini' ? 'Check status' : 'Test & discover'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSetActive(backend.id)}
                      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-[#0F766E] text-white'
                          : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {isActive && <Check className="h-3.5 w-3.5" />}
                      {isActive ? 'Active' : 'Use backend'}
                    </button>

                    {!backend.isPreset && (
                      <button
                        type="button"
                        onClick={() => handleDeleteBackend(backend.id)}
                        aria-label={`Remove ${backend.name}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {backend.engine !== 'gemini' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Endpoint URL
                      </label>
                      <input
                        value={backend.baseUrl}
                        onChange={(e) => handleUpdateBackend(backend.id, { baseUrl: e.target.value })}
                        placeholder="http://127.0.0.1:11434"
                        className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs font-mono text-slate-800 dark:text-slate-200"
                      />
                    </div>
                  )}

                  <div className={backend.engine === 'gemini' ? 'sm:col-span-2' : ''}>
                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Model
                    </label>
                    {backend.discoveredModels && backend.discoveredModels.length > 0 ? (
                      <div className="flex gap-2">
                        <select
                          value={backend.model}
                          onChange={(e) => handleUpdateBackend(backend.id, { model: e.target.value })}
                          className="min-h-[40px] flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs font-mono text-slate-800 dark:text-slate-200"
                        >
                          {backend.discoveredModels.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                              {m.parameterSize ? ` (${m.parameterSize})` : ''}
                              {m.sizeBytes ? ` · ${formatBytes(m.sizeBytes)}` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <input
                        value={backend.model}
                        onChange={(e) => handleUpdateBackend(backend.id, { model: e.target.value })}
                        placeholder="e.g. llama3.2, qwen2.5:7b, mistral"
                        className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs font-mono text-slate-800 dark:text-slate-200"
                      />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Default system prompt & LAN sync preferences */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Default instructions &amp; sync
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Applied to new conversations started from either PC or mobile.
              </p>
            </div>
            <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={config.syncAcrossLan}
                onChange={(e) => onUpdateConfig({ ...config, syncAcrossLan: e.target.checked })}
                className="h-4 w-4 accent-[#0F766E] rounded"
              />
              Sync chats across LAN devices
            </label>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SYSTEM_PROMPT_PRESETS.map((preset) => {
              const active = config.defaultSystemPrompt.trim() === preset.prompt.trim();
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onUpdateConfig({ ...config, defaultSystemPrompt: preset.prompt })}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
            value={config.defaultSystemPrompt}
            onChange={(e) => onUpdateConfig({ ...config, defaultSystemPrompt: e.target.value })}
            rows={3}
            className="w-full resize-none rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3.5 text-sm text-slate-800 dark:text-slate-200 focus:border-[#0F766E] focus:outline-none"
          />
        </section>
      </div>
    </div>
  );
};
