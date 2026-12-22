import React, { useEffect, useState } from 'react';
import {
  Candy,
  Check,
  Coffee,
  Cookie,
  Copy,
  CupSoda,
  Download,
  Droplets,
  Egg,
  Flame,
  HeartPulse,
  Milk,
  Package,
  Sparkles,
  SprayCan,
  Wheat,
  WifiOff,
  X,
} from 'lucide-react';
import { getProductAvatarStyle, type ProductAvatarCategory } from '../lib/productAvatar';
import { useOnlineStatus, usePWAInstall } from '../lib/pwa';

export const BottomSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, children }) => {
  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full md:max-w-lg max-h-[90vh] flex flex-col bg-white rounded-t-3xl md:rounded-2xl shadow-2xl border border-black/10 animate-sheet-up overflow-hidden">
        <div className="md:hidden pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-neutral-300" />
        </div>
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-neutral-200 shrink-0">
          <h2 className="text-lg font-bold text-[#111814] truncate">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-neutral-600 hover:bg-neutral-100 active:scale-95 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4 pb-safe">{children}</div>
      </div>
    </div>
  );
};

function renderCategoryIcon(category: ProductAvatarCategory, className: string) {
  switch (category) {
    case 'grain':
      return <Wheat className={className} strokeWidth={1.9} />;
    case 'dairy':
      return <Milk className={className} strokeWidth={1.9} />;
    case 'oil':
      return <Droplets className={className} strokeWidth={1.9} />;
    case 'drink':
      return <CupSoda className={className} strokeWidth={1.9} />;
    case 'tea':
      return <Coffee className={className} strokeWidth={1.9} />;
    case 'snack':
      return <Cookie className={className} strokeWidth={1.9} />;
    case 'soap':
      return <SprayCan className={className} strokeWidth={1.9} />;
    case 'spice':
      return <Flame className={className} strokeWidth={1.9} />;
    case 'sweet':
      return <Candy className={className} strokeWidth={1.9} />;
    case 'health':
      return <HeartPulse className={className} strokeWidth={1.9} />;
    case 'care':
      return <Sparkles className={className} strokeWidth={1.9} />;
    case 'egg':
      return <Egg className={className} strokeWidth={1.9} />;
    default:
      return <Package className={className} strokeWidth={1.8} />;
  }
}

export const ProductThumb: React.FC<{
  src: string | null;
  alt: string;
  company?: string;
  unit?: string;
  className?: string;
}> = ({ src, alt, company, unit, className = 'w-full h-28' }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    const avatar = getProductAvatarStyle(alt, company, unit);
    const isCompact = /\bw-(1[0-9]|20)\b/.test(className);
    return (
      <div
        aria-label={`${alt} auto logo`}
        className={`${className} rounded-xl border ${avatar.bgClass} ${avatar.ringClass} ${avatar.textClass} flex flex-col items-center justify-center gap-1 select-none overflow-hidden px-1`}
      >
        <div
          className={`${
            isCompact ? 'w-8 h-8 rounded-lg' : 'w-10 h-10 rounded-xl'
          } ${avatar.iconBgClass} flex items-center justify-center shrink-0`}
        >
          {renderCategoryIcon(avatar.category, isCompact ? 'w-4 h-4' : 'w-5 h-5')}
        </div>
        <span
          className={`${
            isCompact ? 'text-[11px]' : 'text-xs'
          } font-extrabold tracking-wide leading-none opacity-90`}
        >
          {avatar.initials}
        </span>
      </div>
    );
  }

  const isSvgAsset = src.endsWith('.svg');

  return (
    <img
      src={src}
      alt={alt}
      width={64}
      height={64}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} rounded-xl ${
        isSvgAsset ? 'object-contain p-1 bg-[#F7F7F4]' : 'object-cover bg-[#F1F1EC]'
      } border border-black/5`}
    />
  );
};

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ icon, title, subtitle, actionLabel, onAction }) => (
  <div className="bg-white rounded-2xl border border-black/10 p-8 text-center flex flex-col items-center justify-center max-w-md mx-auto my-4">
    <div className="w-14 h-14 rounded-2xl bg-[#F1F1EC] text-[#14532D] flex items-center justify-center mb-4">
      {icon}
    </div>
    <h3 className="text-lg font-bold text-[#111814]">{title}</h3>
    <p className="text-sm text-[#4B554E] mt-1.5 leading-relaxed">{subtitle}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-5 min-h-[48px] px-6 py-3 rounded-xl bg-[#14532D] text-white font-semibold text-sm hover:bg-[#0F4022] active:scale-[0.98] transition whitespace-nowrap"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const LoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div className="space-y-3 animate-pulse" aria-busy="true">
    <div className="h-28 rounded-2xl bg-neutral-200/80" />
    <div className="grid grid-cols-2 gap-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-24 rounded-2xl bg-neutral-200/80" />
      ))}
    </div>
  </div>
);

export const ToastBanner: React.FC<{
  toast: { id: number; message: string; type: 'success' | 'error' } | null;
  onDismiss: () => void;
}> = ({ toast, onDismiss }) => {
  if (!toast) return null;
  const isError = toast.type === 'error';
  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed top-4 left-1/2 -translate-x-1/2 z-[60] max-w-[92vw] md:max-w-md px-4 py-3 rounded-xl shadow-lg flex items-center gap-3 text-sm font-semibold animate-fade-in ${
        isError ? 'bg-[#DC2626] text-white' : 'bg-[#14532D] text-white'
      }`}
    >
      <span className="flex-1">{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="p-1 rounded-lg hover:bg-white/15"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};

export const OfflineIndicator: React.FC<{ message: string; pendingCount?: number }> = ({
  message,
  pendingCount = 0,
}) => {
  const isOnline = useOnlineStatus();
  if (isOnline && pendingCount === 0) return null;
  return (
    <div
      data-testid="offline-banner"
      className="bg-amber-700 text-white px-4 py-2 text-xs font-semibold flex items-center justify-center gap-2"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>
        {message}
        {pendingCount > 0 ? ` (${pendingCount})` : ''}
      </span>
    </div>
  );
};

export const SyncStatusBar: React.FC<{
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  onlineSavedText: string;
  syncingText: string;
  pendingOnlineText: string;
  offlineSavedText: string;
  pendingLabel: string;
}> = ({
  isOnline,
  isSyncing,
  pendingCount,
  onlineSavedText,
  syncingText,
  pendingOnlineText,
  offlineSavedText,
  pendingLabel,
}) => {
  const stateClasses = !isOnline
    ? 'bg-amber-50 border-amber-300 text-amber-900'
    : isSyncing || pendingCount > 0
      ? 'bg-sky-50 border-sky-200 text-sky-900'
      : 'bg-emerald-50/90 border-emerald-200 text-[#14532D]';

  const dotClasses = !isOnline
    ? 'bg-amber-500'
    : isSyncing || pendingCount > 0
      ? 'bg-sky-600 animate-pulse'
      : 'bg-[#15803D]';

  const label = !isOnline
    ? offlineSavedText
    : isSyncing
      ? syncingText
      : pendingCount > 0
        ? pendingOnlineText
        : onlineSavedText;

  return (
    <div
      data-testid="sync-status-bar"
      data-online={String(isOnline)}
      data-pending={String(pendingCount)}
      role="status"
      aria-live="polite"
      className={`border-b px-4 py-1.5 text-xs font-semibold flex items-center justify-between gap-2 ${stateClasses}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className={`w-2 h-2 rounded-full shrink-0 ${dotClasses}`} />
        <span className="truncate">{label}</span>
      </div>
      {pendingCount > 0 && (
        <span
          data-testid="sync-pending-badge"
          className="shrink-0 font-mono tabular-nums font-bold px-2 py-0.5 rounded-md bg-black/10"
        >
          {pendingCount} {pendingLabel}
        </span>
      )}
    </div>
  );
};

export const PWAInstallButton: React.FC<{ label: string; compact?: boolean }> = ({
  label,
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInAppBrowser, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) return null;

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin + '/');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback: ignore if clipboard API blocked inside WebView
    }
  };

  if (isInstallable) {
    return (
      <button
        type="button"
        data-testid="pwa-install-button"
        onClick={() => void install()}
        className={
          compact
            ? 'min-h-[36px] px-3 rounded-lg bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-xs flex items-center gap-1.5 transition whitespace-nowrap'
            : 'w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-xs transition'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{label}</span>
      </button>
    );
  }

  const guideTitle = isInAppBrowser
    ? 'Open in Browser to Install'
    : isIOS
      ? 'Install on iPhone / iPad'
      : 'Install DukaanSathi App';

  return (
    <>
      <button
        type="button"
        data-testid="pwa-install-button"
        onClick={() => setShowGuide(true)}
        className={
          compact
            ? 'min-h-[36px] px-3 rounded-lg bg-[#F1F1EC] hover:bg-emerald-50 border border-[#14532D]/20 text-[#14532D] font-bold text-xs flex items-center gap-1.5 transition whitespace-nowrap'
            : 'w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#F1F1EC] hover:bg-emerald-50 border border-[#14532D]/20 text-[#14532D] font-bold text-sm flex items-center justify-center gap-2 transition'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{label}</span>
      </button>
      <BottomSheet open={showGuide} onClose={() => setShowGuide(false)} title={guideTitle}>
        <div className="space-y-4">
          {isInAppBrowser ? (
            <div className="space-y-3 text-sm text-[#111814]">
              <p className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-amber-950 font-medium leading-relaxed">
                You opened this link inside WhatsApp / Facebook / Instagram. Install option only works in{' '}
                <strong>{isIOS ? 'Safari' : 'Chrome'}</strong>.
              </p>
              <ol className="space-y-2.5 list-decimal pl-5 leading-relaxed">
                <li>
                  Tap the <strong>⋮ (3 dots)</strong> or Share icon at the corner.
                </li>
                <li>
                  Select <strong>&ldquo;{isIOS ? 'Open in Safari' : 'Open in Chrome / Browser'}&rdquo;</strong>.
                </li>
                <li>
                  Then tap <strong>Install App</strong> (or <strong>Add to Home Screen</strong>).
                </li>
              </ol>
            </div>
          ) : isIOS ? (
            <ol className="space-y-3 text-sm text-[#111814] list-decimal pl-5 leading-relaxed">
              <li>
                Open this link in <strong>Safari</strong> browser.
              </li>
              <li>
                Tap the <strong>Share (↑)</strong> icon at the bottom toolbar.
              </li>
              <li>
                Scroll down and tap <strong>&ldquo;Add to Home Screen&rdquo;</strong> → <strong>Add</strong>.
              </li>
            </ol>
          ) : isAndroid ? (
            <ol className="space-y-3 text-sm text-[#111814] list-decimal pl-5 leading-relaxed">
              <li>
                Tap the <strong>⋮ (3 dots) menu</strong> at the top-right of Chrome / your browser.
              </li>
              <li>
                Tap <strong>&ldquo;Install app&rdquo;</strong> or <strong>&ldquo;Add to Home screen&rdquo;</strong>.
              </li>
              <li>
                Tap <strong>Install / Add</strong> — DukaanSathi icon will appear on your phone.
              </li>
            </ol>
          ) : (
            <ol className="space-y-3 text-sm text-[#111814] list-decimal pl-5 leading-relaxed">
              <li>
                Open the browser menu (<strong>⋮</strong>) or address bar install icon.
              </li>
              <li>
                Select <strong>&ldquo;Install DukaanSathi&rdquo;</strong> or <strong>&ldquo;Add to Home screen&rdquo;</strong>.
              </li>
            </ol>
          )}

          <button
            type="button"
            onClick={() => void handleCopyUrl()}
            className="w-full min-h-[46px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-sm flex items-center justify-center gap-2 transition"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Link Copied!' : 'Copy App Link'}</span>
          </button>
        </div>
      </BottomSheet>
    </>
  );
};

