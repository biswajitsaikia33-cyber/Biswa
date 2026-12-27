import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Laptop,
  RefreshCw,
  Smartphone,
  Tablet,
  Wifi,
} from 'lucide-react';
import type { NetworkInfo } from '../types.ts';
import { formatRelativeTime } from '../lib/api.ts';
import { QrCodeCanvas } from './QrCodeCanvas.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface NetworkViewProps {
  networkInfo: NetworkInfo | null;
  loading: boolean;
  onRefresh: () => void;
}

const SNIPPETS = [
  {
    id: 'run-pc',
    label: 'Run LocalMesh on your PC',
    code: 'npm install\nnpm run dev',
  },
  {
    id: 'ollama-lan',
    label: 'Allow LAN access to Ollama (macOS / Linux)',
    code: 'OLLAMA_HOST=0.0.0.0:11434 OLLAMA_ORIGINS="*" ollama serve',
  },
  {
    id: 'ollama-win',
    label: 'Allow LAN access to Ollama (Windows PowerShell)',
    code: '$env:OLLAMA_HOST="0.0.0.0:11434"\n$env:OLLAMA_ORIGINS="*"\nollama serve',
  },
];

export const NetworkView: React.FC<NetworkViewProps> = ({ networkInfo, loading, onRefresh }) => {
  const [selectedUrl, setSelectedUrl] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const addresses = networkInfo?.addresses || [];
  const options = [
    ...addresses.map((a) => ({
      label: `${a.name} · ${a.ip}`,
      url: a.url,
    })),
    ...(networkInfo?.requestOrigin
      ? [{ label: 'Current browser address', url: networkInfo.requestOrigin }]
      : []),
  ];

  const activeUrl =
    selectedUrl ||
    networkInfo?.primaryLanUrl ||
    networkInfo?.requestOrigin ||
    (typeof window !== 'undefined' ? window.location.origin : '');

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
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
              Network &amp; Mobile Access
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              Run LocalMesh on your PC and connect phones or tablets over the same Wi-Fi network.
              Conversations stay synced between devices in real time.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131920] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Balanced 2-column split: QR Pairing + Connected Devices & Host */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {/* QR Pairing Card */}
          <section className="flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] p-6">
            <div>
              <h2
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Pair a phone or tablet
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Point your mobile camera at this code to open LocalMesh immediately.
              </p>

              <div className="mt-6 flex justify-center">
                <QrCodeCanvas value={activeUrl} size={208} />
              </div>
            </div>

            <div className="mt-6 space-y-3">
              {options.length > 1 && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Address to encode
                  </label>
                  <select
                    value={activeUrl}
                    onChange={(e) => setSelectedUrl(e.target.value)}
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs font-mono text-slate-800 dark:text-slate-200"
                  >
                    {options.map((opt) => (
                      <option key={opt.url} value={opt.url}>
                        {opt.label} — {opt.url}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2">
                <Wifi className="h-4 w-4 shrink-0 text-[#0F766E] dark:text-teal-400" />
                <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-800 dark:text-slate-200">
                  {activeUrl}
                </span>
                <button
                  type="button"
                  onClick={() => copyText('qr-url', activeUrl)}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedKey === 'qr-url' ? (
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
              </div>
            </div>
          </section>

          {/* Host Details & Live Connected Devices */}
          <section className="flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] p-6">
            <div>
              <h2
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Host &amp; connected devices
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Active browser sessions currently synced with this server.
              </p>

              <dl className="mt-5 divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-slate-500 dark:text-slate-400">Host name</dt>
                  <dd className="font-mono text-xs text-slate-900 dark:text-slate-100 truncate">
                    {networkInfo?.hostname || 'Loading...'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-slate-500 dark:text-slate-400">Platform</dt>
                  <dd className="text-xs text-slate-900 dark:text-slate-100 tabular-nums">
                    {networkInfo ? `${networkInfo.platform} · ${networkInfo.arch}` : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-slate-500 dark:text-slate-400">Listening port</dt>
                  <dd className="font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums">
                    {networkInfo?.port ?? 3000}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-slate-500 dark:text-slate-400">Host engine</dt>
                  <dd className="text-xs text-slate-900 dark:text-slate-100">
                    {networkInfo?.geminiConfigured ? 'Gemini ready' : 'Not configured'}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="mt-6 flex-1 border-t border-slate-100 dark:border-slate-800/80 pt-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Connected browsers
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {networkInfo?.connectedDevices.length ?? 0} active
                </span>
              </div>

              {networkInfo && networkInfo.connectedDevices.length > 0 ? (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {networkInfo.connectedDevices.map((dev) => {
                    const Icon =
                      dev.deviceType === 'mobile'
                        ? Smartphone
                        : dev.deviceType === 'tablet'
                        ? Tablet
                        : Laptop;
                    return (
                      <li key={dev.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <Icon className="h-4 w-4 shrink-0 text-[#0F766E] dark:text-teal-400" />
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {dev.accountName ? `${dev.accountName} · ${dev.accountRelation || 'Member'}` : dev.label}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                              {dev.label} · {dev.ip}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                          {formatRelativeTime(dev.connectedAt)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Open this page on your phone or another tab to see live connected devices appear here.
                </p>
              )}
            </div>
          </section>
        </div>

        {/* Downloadable launcher scripts & PC guide */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Run locally on your PC
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Download a startup script configured to bind to your local network interface so mobile devices can connect.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <a
                href="/api/scripts/unix"
                download="start-localmesh-lan.sh"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D655E] px-3.5 py-2 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                macOS / Linux (.sh)
              </a>
              <a
                href="/api/scripts/windows"
                download="start-localmesh-lan.bat"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                Windows (.bat)
              </a>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-6">
            <div>
              <div className="text-xs font-semibold text-[#0F766E] dark:text-teal-400 tabular-nums">
                01. Start the server
              </div>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                LocalMesh binds to <code className="text-xs rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5">0.0.0.0</code> on port{' '}
                <code className="text-xs rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5">{networkInfo?.port ?? 3000}</code>, printing your Wi-Fi URL in the terminal.
              </p>
            </div>
            <div>
              <div className="text-xs font-semibold text-[#0F766E] dark:text-teal-400 tabular-nums">
                02. Allow firewall traffic
              </div>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Keep your PC and phone on the same Wi-Fi network. Allow port {networkInfo?.port ?? 3000} on private networks in your OS firewall if prompted.
              </p>
            </div>
            <div>
              <div className="text-xs font-semibold text-[#0F766E] dark:text-teal-400 tabular-nums">
                03. Install on your phone
              </div>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Scan the QR code above and tap <strong className="font-medium text-slate-900 dark:text-slate-100">Install App</strong> or <strong className="font-medium text-slate-900 dark:text-slate-100">Add to Home Screen</strong> for a full-screen mobile app.
              </p>
            </div>
          </div>

          <div className="mt-6 space-y-3">
            {SNIPPETS.map((snippet) => (
              <div
                key={snippet.id}
                className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-3.5 py-2">
                  <span className="text-xs text-slate-400">{snippet.label}</span>
                  <button
                    type="button"
                    onClick={() => copyText(snippet.id, snippet.code)}
                    className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedKey === snippet.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-teal-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
                <pre className="overflow-x-auto px-3.5 py-2.5 text-xs font-mono leading-relaxed text-slate-200">
                  {snippet.code}
                </pre>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
