import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Package,
  ShoppingBag,
} from 'lucide-react';
import type { Language } from '../lib/businessRules';
import type { DashboardDTO, ShopDTO } from '../lib/api';
import { getTranslations } from '../lib/i18n';
import { formatNPR } from '../lib/money';
import { LoadingSkeleton, PWAInstallButton } from '../components/ui';

export type AppTab = 'home' | 'sell' | 'stock' | 'udhaar' | 'hisaab' | 'settings';

export const DashboardScreen: React.FC<{
  lang: Language;
  shop: ShopDTO;
  data: DashboardDTO | null;
  loading: boolean;
  onNavigate: (tab: AppTab) => void;
}> = ({ lang, shop, data, loading, onNavigate }) => {
  const t = getTranslations(lang);

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? t.greetingMorning : hour < 17 ? t.greetingAfternoon : t.greetingEvening;

  if (loading && !data) {
    return <LoadingSkeleton rows={4} />;
  }

  const summary = data ?? {
    nptDate: '',
    billCount: 0,
    totalSalePaisa: 0,
    totalProfitPaisa: 0,
    split: { Cash: 0, eSewa: 0, Khalti: 0, Udhaar: 0 },
    totalUdhaarOutstandingPaisa: 0,
    jamaTodayPaisa: 0,
    lowStockProducts: [],
  };

  return (
    <div className="space-y-5">
      {/* Greeting Header */}
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-[#4B554E]">{greeting}</p>
          <h1 className="text-2xl font-extrabold text-[#111814] tracking-tight">{shop.name}</h1>
        </div>
        <div className="text-xs font-medium text-[#4B554E] tabular-nums shrink-0">
          {summary.nptDate}
        </div>
      </div>

      {/* Prominent Install Prompt (renders only when installable or iOS Safari, auto-hides when installed) */}
      <PWAInstallButton label={t.installApp} />

      {/* Hero Sale & Profit Card */}
      <div className="rounded-3xl bg-gradient-to-br from-[#14532D] via-[#166534] to-[#114224] text-white p-5 sm:p-6 shadow-md">
        <div className="grid grid-cols-2 gap-3 items-start">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-emerald-100/90 uppercase tracking-wider">
              {t.todaySale} ({t.receivedSaleLabel})
            </div>
            <div
              data-testid="dashboard-today-sale"
              className="text-[clamp(1.3rem,5.4vw,2.25rem)] font-extrabold font-mono tabular-nums mt-1 tracking-tight whitespace-nowrap"
            >
              {formatNPR(summary.totalSalePaisa)}
            </div>
          </div>

          <div className="text-right min-w-0">
            <div className="text-xs font-semibold text-emerald-100/90 uppercase tracking-wider">
              {t.todayProfit}
            </div>
            <div
              data-testid="dashboard-today-profit"
              className="text-[clamp(1.3rem,5.4vw,1.875rem)] font-extrabold font-mono tabular-nums mt-1 text-emerald-200 whitespace-nowrap"
            >
              {formatNPR(summary.totalProfitPaisa)}
            </div>
          </div>
        </div>

        <div className="mt-4 pt-3.5 border-t border-white/15 flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="flex items-center gap-2">
            <span className="text-emerald-100/80">{t.billsCount}:</span>
            <span data-testid="dashboard-bill-count" className="font-bold font-mono tabular-nums">
              {summary.billCount}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-emerald-100/80">{t.totalUdhaarBaki}:</span>
            <span className="font-bold font-mono tabular-nums text-amber-300">
              {formatNPR(summary.totalUdhaarOutstandingPaisa)}
            </span>
          </div>
        </div>
      </div>

      {/* Big 4 Quick Action Tiles (Thumb-friendly) */}
      <div>
        <h2 className="text-sm font-bold text-[#4B554E] mb-2.5">{t.quickActions}</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('sell')}
            className="min-h-[76px] p-4 rounded-2xl bg-[#14532D] hover:bg-[#0F4022] text-white flex items-center gap-3 shadow-sm active:scale-[0.98] transition text-left"
          >
            <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <ShoppingBag className="w-6 h-6" />
            </div>
            <span className="font-bold text-base leading-tight">{t.actionSell}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('udhaar')}
            className="min-h-[76px] p-4 rounded-2xl bg-white hover:bg-[#F1F1EC] border border-black/10 text-[#111814] flex items-center gap-3 active:scale-[0.98] transition text-left"
          >
            <div className="w-11 h-11 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <BookOpen className="w-6 h-6" />
            </div>
            <span className="font-bold text-base leading-tight">{t.actionUdhaar}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('stock')}
            className="min-h-[76px] p-4 rounded-2xl bg-white hover:bg-[#F1F1EC] border border-black/10 text-[#111814] flex items-center gap-3 active:scale-[0.98] transition text-left"
          >
            <div className="w-11 h-11 rounded-xl bg-emerald-100 text-[#14532D] flex items-center justify-center shrink-0">
              <Package className="w-6 h-6" />
            </div>
            <span className="font-bold text-base leading-tight">{t.actionStock}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('hisaab')}
            className="min-h-[76px] p-4 rounded-2xl bg-white hover:bg-[#F1F1EC] border border-black/10 text-[#111814] flex items-center gap-3 active:scale-[0.98] transition text-left"
          >
            <div className="w-11 h-11 rounded-xl bg-neutral-100 text-[#111814] flex items-center justify-center shrink-0">
              <ClipboardList className="w-6 h-6" />
            </div>
            <span className="font-bold text-base leading-tight">{t.actionHisaab}</span>
          </button>
        </div>
      </div>

      {/* Payment Split & Low Stock Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Payment Split */}
        <div className="bg-white rounded-2xl border border-black/10 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold text-[#111814]">{t.paymentSplit}</h2>
            <span className="text-xs text-[#4B554E] font-medium tabular-nums">
              {t.jamaToday}: {formatNPR(summary.jamaTodayPaisa)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-[#F7F7F4]">
              <div className="text-xs font-semibold text-[#14532D]">{t.cash}</div>
              <div className="text-lg font-extrabold font-mono tabular-nums text-[#111814] mt-0.5">
                {formatNPR(summary.split.Cash)}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F7F7F4]">
              <div className="text-xs font-semibold text-[#3C9A25]">{t.esewa}</div>
              <div className="text-lg font-extrabold font-mono tabular-nums text-[#111814] mt-0.5">
                {formatNPR(summary.split.eSewa)}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F7F7F4]">
              <div className="text-xs font-semibold text-[#5C2D91]">{t.khalti}</div>
              <div className="text-lg font-extrabold font-mono tabular-nums text-[#111814] mt-0.5">
                {formatNPR(summary.split.Khalti)}
              </div>
            </div>
            <div className={`p-3.5 rounded-xl ${summary.split.Udhaar > 0 ? 'bg-amber-50 border border-amber-200' : 'bg-[#F7F7F4]'}`}>
              <div className="text-xs font-semibold text-amber-800">{t.udhaarBakiLabel}</div>
              <div className={`text-lg font-extrabold font-mono tabular-nums mt-0.5 ${summary.split.Udhaar > 0 ? 'text-[#DC2626]' : 'text-[#111814]'}`}>
                {formatNPR(summary.split.Udhaar)}
              </div>
            </div>
          </div>
        </div>

        {/* Low Stock Alert Card */}
        <div
          className={`rounded-2xl border p-5 ${
            summary.lowStockProducts.length > 0
              ? 'bg-red-50/70 border-red-200'
              : 'bg-white border-black/10'
          }`}
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              {summary.lowStockProducts.length > 0 ? (
                <AlertTriangle className="w-5 h-5 text-[#DC2626]" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-[#15803D]" />
              )}
              <h2 className="text-base font-bold text-[#111814]">{t.lowStockAlerts}</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="text-xs font-bold text-[#14532D] hover:underline flex items-center gap-1 min-h-[36px] px-2"
            >
              <span>{t.actionStock}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {summary.lowStockProducts.length === 0 ? (
            <p className="text-sm text-[#4B554E] py-4">{t.allStockHealthy}</p>
          ) : (
            <ul className="divide-y divide-red-200/70">
              {summary.lowStockProducts.slice(0, 5).map((p) => (
                <li key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#111814] truncate">{p.name}</div>
                    <div className="text-xs text-[#4B554E] tabular-nums">
                      {t.minLimit}: {p.lowStockLimit} {p.unit}
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono tabular-nums">
                    <span className="text-sm font-extrabold text-[#DC2626]">
                      {p.stock} {p.unit}
                    </span>
                    <div className="text-[11px] font-semibold text-[#DC2626]">{t.leftInStock}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
