import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Smartphone, X } from 'lucide-react';
import type { NetworkInfo } from '../types.ts';
import { QrCodeCanvas } from './QrCodeCanvas.tsx';

interface ConnectQrModalProps {
  open: boolean;
  onClose: () => void;
  networkInfo: NetworkInfo | null;
  onOpenNetworkTab: () => void;
}

export const ConnectQrModal: React.FC<ConnectQrModalProps> = ({
  open,
  onClose,
  networkInfo,
  onOpenNetworkTab,
}) => {
  const [selectedUrl, setSelectedUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const availableUrls = [
    ...(networkInfo?.addresses.map((a) => ({ label: `${a.name} (${a.ip})`, url: a.url })) || []),
    ...(networkInfo?.requestOrigin
      ? [{ label: 'Current browser URL', url: networkInfo.requestOrigin }]
      : []),
  ];

  const activeUrl =
    selectedUrl ||
    networkInfo?.primaryLanUrl ||
    networkInfo?.requestOrigin ||
    (typeof window !== 'undefined' ? window.location.origin : '');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
    >
      <div
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] p-6 pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="qr-modal-title"
              className="text-lg font-semibold text-slate-900 dark:text-slate-100"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Open on a mobile device
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Scan with your phone camera on the same Wi-Fi network. Conversations stay in sync.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close mobile pairing dialog"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex flex-col items-center">
          <QrCodeCanvas value={activeUrl} size={200} />

          {availableUrls.length > 1 && (
            <div className="mt-4 w-full">
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Network address
              </label>
              <select
                value={activeUrl}
                onChange={(e) => setSelectedUrl(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs font-mono text-slate-800 dark:text-slate-200"
              >
                {availableUrls.map((entry) => (
                  <option key={entry.url} value={entry.url}>
                    {entry.label} — {entry.url}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="mt-4 flex w-full items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2">
            <Smartphone className="h-4 w-4 shrink-0 text-[#0F766E] dark:text-teal-400" />
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-800 dark:text-slate-200">
              {activeUrl}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[#0F766E] dark:text-teal-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div className="mt-4 flex w-full items-center justify-between gap-3 pt-1">
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {networkInfo?.connectedDevices.length ?? 1} connected
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenNetworkTab();
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F766E] dark:text-teal-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Network setup &amp; scripts
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
