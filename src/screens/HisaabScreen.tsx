import React, { useEffect, useMemo, useState } from 'react';
import { BookOpenText, Calendar, ChevronRight, ClipboardList, FileText, MessageCircle } from 'lucide-react';
import {
  buildDailyReportWhatsAppText,
  buildMonthlyReportWhatsAppText,
  buildWhatsAppUrl,
  type Language,
  type UserRole,
} from '../lib/businessRules';
import { api, type BillDTO, type ShopDTO } from '../lib/api';
import { getTranslations } from '../lib/i18n';
import { computeLocalDailyReport, computeLocalMonthlyReport } from '../lib/localReports';
import { formatNPR, resolveBillPaymentState } from '../lib/money';
import { printDailyReport, printMonthlyReport } from '../lib/printableReports';
import { syncEngine, useSyncSnapshot } from '../lib/syncEngine';
import {
  formatNptMonthLabel,
  formatNptShortDate,
  formatNptTimeOnly,
  getNptDateString,
  getNptMonthString,
  getNptPrevMonthString,
  getNptYesterdayString,
} from '../lib/timezone';
import { EmptyState } from '../components/ui';
import { BillModal } from './BillModal';
import { SalesNotebookViewer } from './SalesNotebook';

export type HisaabMode = 'daily' | 'monthly' | 'notebook';

export const HisaabScreen: React.FC<{
  lang: Language;
  shop: ShopDTO;
  userRole: UserRole;
  initialMode?: HisaabMode;
  onModeChange?: (mode: HisaabMode) => void;
  onWriteNotebook?: () => void;
  onReportMutated: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({
  lang,
  shop,
  userRole,
  initialMode = 'daily',
  onModeChange,
  onWriteNotebook,
  onReportMutated,
  onNotify,
}) => {
  const t = getTranslations(lang);
  const todayNpt = getNptDateString();
  const yesterdayNpt = getNptYesterdayString();
  const thisMonthNpt = getNptMonthString();
  const lastMonthNpt = getNptPrevMonthString();

  const [mode, setMode] = useState<HisaabMode>(initialMode);
  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);
  const switchMode = (next: HisaabMode) => {
    setMode(next);
    onModeChange?.(next);
  };
  const [selectedDate, setSelectedDate] = useState(todayNpt);
  const [selectedMonth, setSelectedMonth] = useState(thisMonthNpt);
  const [activeBill, setActiveBill] = useState<BillDTO | null>(null);

  const { status: syncStatus, snapshot } = useSyncSnapshot();
  const isStandalone = Boolean(syncEngine.getCloudContext()) || syncEngine.isLocalDemoMode();

  const r = useMemo(
    () =>
      computeLocalDailyReport({
        nptDate: selectedDate,
        bills: snapshot.bills,
        customers: snapshot.customers,
        udhaarEntries: snapshot.udhaarEntries,
      }),
    [selectedDate, snapshot.bills, snapshot.customers, snapshot.udhaarEntries]
  );

  const m = useMemo(
    () =>
      computeLocalMonthlyReport({
        nptMonth: selectedMonth,
        bills: snapshot.bills,
        customers: snapshot.customers,
        udhaarEntries: snapshot.udhaarEntries,
      }),
    [selectedMonth, snapshot.bills, snapshot.customers, snapshot.udhaarEntries]
  );

  const handleOpenBill = async (billId: number) => {
    const localBill = snapshot.bills.find((b) => b.id === billId);
    if (localBill) {
      setActiveBill(localBill);
      return;
    }
    try {
      const res = await api.getBill(billId);
      setActiveBill(res.bill);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not load bill.', 'error');
    }
  };

  const dayWhatsAppText = buildDailyReportWhatsAppText({
    shopName: shop.name,
    nptDate: selectedDate,
    totalSalePaisa: r.totalSalePaisa,
    totalProfitPaisa: r.totalProfitPaisa,
    billCount: r.billCount,
    cashPaisa: r.split.Cash,
    esewaPaisa: r.split.eSewa,
    khaltiPaisa: r.split.Khalti,
    udhaarPaisa: r.split.Udhaar,
    totalUdhaarOutstandingPaisa: r.totalUdhaarOutstandingPaisa,
  });

  const monthWhatsAppText = buildMonthlyReportWhatsAppText({
    shopName: shop.name,
    nptMonth: selectedMonth,
    totalSalePaisa: m.totalSalePaisa,
    totalProfitPaisa: m.totalProfitPaisa,
    billCount: m.billCount,
    cashPaisa: m.split.Cash,
    esewaPaisa: m.split.eSewa,
    khaltiPaisa: m.split.Khalti,
    udhaarPaisa: m.split.Udhaar,
    jamaMonthPaisa: m.jamaMonthPaisa,
    totalUdhaarOutstandingPaisa: m.totalUdhaarOutstandingPaisa,
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-extrabold text-[#111814]">{t.hisaabTitle}</h1>

        {/* Daily / Monthly / Notebook Switch */}
        <div className="grid grid-cols-3 p-1 rounded-2xl bg-[#EBEBE5] border border-black/10">
          <button
            type="button"
            onClick={() => switchMode('daily')}
            className={`min-h-[40px] px-3 sm:px-4 rounded-xl text-xs sm:text-sm font-bold transition whitespace-nowrap ${
              mode === 'daily' ? 'bg-[#14532D] text-white' : 'text-[#4B554E]'
            }`}
          >
            {t.dailyTab}
          </button>
          <button
            type="button"
            onClick={() => switchMode('monthly')}
            className={`min-h-[40px] px-3 sm:px-4 rounded-xl text-xs sm:text-sm font-bold transition whitespace-nowrap ${
              mode === 'monthly' ? 'bg-[#14532D] text-white' : 'text-[#4B554E]'
            }`}
          >
            {t.monthlyTab}
          </button>
          <button
            type="button"
            data-testid="hisaab-notebook-tab"
            onClick={() => switchMode('notebook')}
            className={`min-h-[40px] px-3 sm:px-4 rounded-xl text-xs sm:text-sm font-bold transition whitespace-nowrap flex items-center justify-center gap-1 ${
              mode === 'notebook' ? 'bg-[#14532D] text-white' : 'text-[#4B554E]'
            }`}
          >
            <BookOpenText className="w-3.5 h-3.5 hidden sm:block" />
            <span>{t.notebookModeTab}</span>
          </button>
        </div>
      </div>

      {mode === 'notebook' ? (
        <SalesNotebookViewer
          lang={lang}
          shop={shop}
          onWriteNew={() => onWriteNotebook?.()}
          onNotify={onNotify}
        />
      ) : mode === 'daily' ? (
        <>
          {/* Date Filter Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedDate(todayNpt)}
              className={`min-h-[44px] px-4 rounded-xl text-sm font-bold transition whitespace-nowrap ${
                selectedDate === todayNpt
                  ? 'bg-[#14532D] text-white'
                  : 'bg-white border border-black/10 text-[#111814]'
              }`}
            >
              {t.todayBtn}
            </button>

            <button
              type="button"
              onClick={() => setSelectedDate(yesterdayNpt)}
              className={`min-h-[44px] px-4 rounded-xl text-sm font-bold transition whitespace-nowrap ${
                selectedDate === yesterdayNpt
                  ? 'bg-[#14532D] text-white'
                  : 'bg-white border border-black/10 text-[#111814]'
              }`}
            >
              {t.yesterdayBtn}
            </button>

            <label className="relative min-h-[44px] flex items-center bg-white border border-black/10 rounded-xl px-3 gap-2 text-sm font-semibold text-[#111814]">
              <Calendar className="w-4 h-4 text-[#4B554E] shrink-0" />
              <input
                type="date"
                aria-label={t.pickDate}
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                className="bg-transparent text-sm font-mono tabular-nums focus:outline-none"
              />
            </label>
          </div>

          {/* Daily Summary Card */}
          <div className="bg-white rounded-3xl border border-black/10 p-5 space-y-4">
            <div className="flex items-center justify-between text-xs font-semibold text-[#4B554E]">
              <span>{formatNptShortDate(selectedDate)}</span>
              <span className="tabular-nums">
                {r.billCount} {t.billsCount}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-xs font-semibold text-[#4B554E]">
                  {t.todaySale} ({t.receivedSaleLabel})
                </div>
                <div className="text-[clamp(1.25rem,5vw,1.875rem)] font-extrabold font-mono tabular-nums text-[#111814] mt-0.5 whitespace-nowrap">
                  {formatNPR(r.totalSalePaisa)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs font-semibold text-[#4B554E]">{t.profitLabel}</div>
                <div className="text-[clamp(1.25rem,5vw,1.875rem)] font-extrabold font-mono tabular-nums text-[#15803D] mt-0.5 whitespace-nowrap">
                  {formatNPR(r.totalProfitPaisa)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-black/5 text-xs">
              <div className="p-2.5 rounded-xl bg-[#F7F7F4]">
                <div className="text-[#4B554E] font-medium">{t.cash}</div>
                <div className="font-bold font-mono tabular-nums text-sm mt-0.5 whitespace-nowrap">
                  {formatNPR(r.split.Cash)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F7F7F4]">
                <div className="text-[#4B554E] font-medium">{t.esewa}</div>
                <div className="font-bold font-mono tabular-nums text-sm mt-0.5 whitespace-nowrap">
                  {formatNPR(r.split.eSewa)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F7F7F4]">
                <div className="text-[#4B554E] font-medium">{t.khalti}</div>
                <div className="font-bold font-mono tabular-nums text-sm mt-0.5 whitespace-nowrap">
                  {formatNPR(r.split.Khalti)}
                </div>
              </div>
              <div className={`p-2.5 rounded-xl ${r.split.Udhaar > 0 ? 'bg-amber-50 border border-amber-200' : 'bg-[#F7F7F4]'}`}>
                <div className="text-[#92400E] font-medium">{t.udhaarBakiLabel}</div>
                <div className={`font-bold font-mono tabular-nums text-sm mt-0.5 whitespace-nowrap ${r.split.Udhaar > 0 ? 'text-[#DC2626]' : ''}`}>
                  {formatNPR(r.split.Udhaar)}
                </div>
              </div>
            </div>

            {/* Daily PDF + WhatsApp Report Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {isStandalone ? (
                <button
                  type="button"
                  onClick={() => printDailyReport(shop, r)}
                  className="min-h-[52px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-sm flex items-center justify-center gap-2 transition"
                >
                  <FileText className="w-5 h-5" />
                  <span>{t.dailyPdfBtn}</span>
                </button>
              ) : syncStatus.isOnline ? (
                <a
                  href={`/api/reports/daily/pdf?date=${encodeURIComponent(selectedDate)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[52px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-sm flex items-center justify-center gap-2 transition"
                >
                  <FileText className="w-5 h-5" />
                  <span>{t.dailyPdfBtn}</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => onNotify('Connect to internet to download PDF report.', 'error')}
                  className="min-h-[52px] px-4 rounded-xl bg-neutral-200 text-neutral-600 font-bold text-sm flex items-center justify-center gap-2"
                >
                  <FileText className="w-5 h-5" />
                  <span>{t.dailyPdfBtn}</span>
                </button>
              )}

              <a
                href={buildWhatsAppUrl(null, dayWhatsAppText)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[52px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-sm flex items-center justify-center gap-2 transition"
              >
                <MessageCircle className="w-5 h-5" />
                <span>{t.shareDayReport}</span>
              </a>
            </div>
          </div>

          {/* Bills List */}
          <div>
            <h2 className="text-base font-bold text-[#111814] mb-2.5">{t.billsOfDay}</h2>
            {r.bills.length === 0 ? (
              <EmptyState
                icon={<ClipboardList className="w-7 h-7" />}
                title={t.noBillsDay}
                subtitle={t.noBillsDaySub}
              />
            ) : (
              <div className="bg-white rounded-2xl border border-black/10 divide-y divide-black/5 overflow-hidden">
                {r.bills.map((bill) => (
                  <button
                    key={bill.id}
                    type="button"
                    onClick={() => void handleOpenBill(bill.id)}
                    className="w-full min-h-[64px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F7F7F4] text-left transition"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold font-mono tabular-nums text-sm text-[#111814]">
                          #{bill.billNo}
                        </span>
                        <span className="text-xs text-[#4B554E]">· {bill.paymentType}</span>
                        {bill.recordType === 'record' && (
                          <span
                            data-testid="record-badge"
                            className="px-1.5 py-0.5 rounded bg-amber-50 text-[#B45309] border border-amber-200 text-[11px] font-bold"
                          >
                            {t.recordOnlyBadge}
                          </span>
                        )}
                        {!bill.isCancelled && (() => {
                          const ps = resolveBillPaymentState(bill);
                          if (!ps.hasPartialHistory) return null;
                          if (ps.duePaisa === 0) {
                            return (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-[#15803D] border border-emerald-200 text-[11px] font-bold">
                                {t.paidBadge}
                              </span>
                            );
                          }
                          if (ps.status === 'partial') {
                            return (
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 text-[#B45309] border border-amber-200 text-[11px] font-bold tabular-nums">
                                {t.partialBadge} · {formatNPR(ps.duePaisa)}
                              </span>
                            );
                          }
                          return (
                            <span className="px-1.5 py-0.5 rounded bg-red-50 text-[#DC2626] border border-red-200 text-[11px] font-bold tabular-nums">
                              {t.udhaarBakiLabel}: {formatNPR(ps.duePaisa)}
                            </span>
                          );
                        })()}
                        {bill.isCancelled && (
                          <span className="text-xs font-bold text-[#DC2626]">
                            · {t.cancelledBadge}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#4B554E] mt-0.5 truncate">
                        {formatNptTimeOnly(bill.createdAt)}
                        {bill.customerName ? ` · ${bill.customerName}` : ''}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`font-extrabold font-mono tabular-nums text-base whitespace-nowrap ${
                          bill.isCancelled ? 'line-through text-neutral-400' : 'text-[#111814]'
                        }`}
                      >
                        {formatNPR(bill.totalPaisa)}
                      </div>
                      {!bill.isCancelled && (
                        <div className="text-[11px] font-semibold font-mono tabular-nums text-[#15803D] whitespace-nowrap">
                          +{formatNPR(bill.profitPaisa)}
                        </div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          {/* Month Filter Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedMonth(thisMonthNpt)}
              className={`min-h-[44px] px-4 rounded-xl text-sm font-bold transition whitespace-nowrap ${
                selectedMonth === thisMonthNpt
                  ? 'bg-[#14532D] text-white'
                  : 'bg-white border border-black/10 text-[#111814]'
              }`}
            >
              {t.thisMonthBtn}
            </button>

            <button
              type="button"
              onClick={() => setSelectedMonth(lastMonthNpt)}
              className={`min-h-[44px] px-4 rounded-xl text-sm font-bold transition whitespace-nowrap ${
                selectedMonth === lastMonthNpt
                  ? 'bg-[#14532D] text-white'
                  : 'bg-white border border-black/10 text-[#111814]'
              }`}
            >
              {t.lastMonthBtn}
            </button>

            <label className="relative min-h-[44px] flex items-center bg-white border border-black/10 rounded-xl px-3 gap-2 text-sm font-semibold text-[#111814]">
              <Calendar className="w-4 h-4 text-[#4B554E] shrink-0" />
              <input
                type="month"
                aria-label={t.pickMonth}
                value={selectedMonth}
                onChange={(e) => {
                  if (e.target.value) setSelectedMonth(e.target.value);
                }}
                className="bg-transparent text-sm font-mono tabular-nums focus:outline-none"
              />
            </label>
          </div>

          {/* Monthly Summary Card */}
          <div className="bg-white rounded-3xl border border-black/10 p-5 space-y-4">
            <div className="flex items-center justify-between text-xs font-semibold text-[#4B554E]">
              <span>{formatNptMonthLabel(selectedMonth)}</span>
              <span className="tabular-nums">
                {m.billCount} {t.billsCount}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-xs font-semibold text-[#4B554E]">
                  {t.monthlySale} ({t.receivedSaleLabel})
                </div>
                <div className="text-[clamp(1.25rem,5vw,1.875rem)] font-extrabold font-mono tabular-nums text-[#111814] mt-0.5 whitespace-nowrap">
                  {formatNPR(m.totalSalePaisa)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs font-semibold text-[#4B554E]">{t.monthlyProfit}</div>
                <div className="text-[clamp(1.25rem,5vw,1.875rem)] font-extrabold font-mono tabular-nums text-[#15803D] mt-0.5 whitespace-nowrap">
                  {formatNPR(m.totalProfitPaisa)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-black/5 text-xs">
              <div className="p-2.5 rounded-xl bg-[#F7F7F4]">
                <div className="text-[#4B554E] font-medium">{t.cash}</div>
                <div className="font-bold font-mono tabular-nums text-sm mt-0.5 whitespace-nowrap">
                  {formatNPR(m.split.Cash)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F7F7F4]">
                <div className="text-[#4B554E] font-medium">{t.esewa}</div>
                <div className="font-bold font-mono tabular-nums text-sm mt-0.5 whitespace-nowrap">
                  {formatNPR(m.split.eSewa)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F7F7F4]">
                <div className="text-[#4B554E] font-medium">{t.khalti}</div>
                <div className="font-bold font-mono tabular-nums text-sm mt-0.5 whitespace-nowrap">
                  {formatNPR(m.split.Khalti)}
                </div>
              </div>
              <div className={`p-2.5 rounded-xl ${m.split.Udhaar > 0 ? 'bg-amber-50 border border-amber-200' : 'bg-[#F7F7F4]'}`}>
                <div className="text-[#92400E] font-medium">{t.udhaarBakiLabel}</div>
                <div className={`font-bold font-mono tabular-nums text-sm mt-0.5 whitespace-nowrap ${m.split.Udhaar > 0 ? 'text-[#DC2626]' : ''}`}>
                  {formatNPR(m.split.Udhaar)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/5 text-xs">
              <div>
                <span className="text-[#4B554E]">{t.jamaMonth}: </span>
                <strong className="font-mono tabular-nums text-[#15803D]">
                  {formatNPR(m.jamaMonthPaisa)}
                </strong>
              </div>
              <div>
                <span className="text-[#4B554E]">{t.totalUdhaarBaki}: </span>
                <strong className="font-mono tabular-nums text-[#DC2626]">
                  {formatNPR(m.totalUdhaarOutstandingPaisa)}
                </strong>
              </div>
            </div>

            {/* Monthly PDF + WhatsApp Report Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {isStandalone ? (
                <button
                  type="button"
                  onClick={() => printMonthlyReport(shop, m)}
                  className="min-h-[52px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-sm flex items-center justify-center gap-2 transition"
                >
                  <FileText className="w-5 h-5" />
                  <span>{t.monthlyPdfBtn}</span>
                </button>
              ) : syncStatus.isOnline ? (
                <a
                  href={`/api/reports/monthly/pdf?month=${encodeURIComponent(selectedMonth)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[52px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-sm flex items-center justify-center gap-2 transition"
                >
                  <FileText className="w-5 h-5" />
                  <span>{t.monthlyPdfBtn}</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => onNotify('Connect to internet to download PDF report.', 'error')}
                  className="min-h-[52px] px-4 rounded-xl bg-neutral-200 text-neutral-600 font-bold text-sm flex items-center justify-center gap-2"
                >
                  <FileText className="w-5 h-5" />
                  <span>{t.monthlyPdfBtn}</span>
                </button>
              )}

              <a
                href={buildWhatsAppUrl(null, monthWhatsAppText)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[52px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-sm flex items-center justify-center gap-2 transition"
              >
                <MessageCircle className="w-5 h-5" />
                <span>{t.shareMonthReport}</span>
              </a>
            </div>
          </div>

          {/* Day-by-Day Breakdown inside the month */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <h2 className="text-base font-bold text-[#111814]">{t.dailyBreakdownTitle}</h2>
              {m.dailyBreakdown.length > 0 && (
                <span className="text-xs text-[#4B554E]">{t.tapDayHint}</span>
              )}
            </div>

            {m.dailyBreakdown.length === 0 ? (
              <EmptyState
                icon={<ClipboardList className="w-7 h-7" />}
                title={t.noBillsMonth}
                subtitle={t.noBillsMonthSub}
              />
            ) : (
              <div className="bg-white rounded-2xl border border-black/10 divide-y divide-black/5 overflow-hidden">
                {m.dailyBreakdown.map((day) => (
                  <button
                    key={day.nptDate}
                    type="button"
                    onClick={() => {
                      setSelectedDate(day.nptDate);
                      setMode('daily');
                    }}
                    className="w-full min-h-[64px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F7F7F4] text-left transition"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-[#111814] whitespace-nowrap">
                        {formatNptShortDate(day.nptDate)}
                      </div>
                      <div className="text-xs text-[#4B554E] mt-0.5 tabular-nums">
                        {day.billCount} {t.billsCount} · {t.cash}: {formatNPR(day.cashPaisa)}
                        {day.esewaPaisa + day.khaltiPaisa > 0
                          ? ` · Digital: ${formatNPR(day.esewaPaisa + day.khaltiPaisa)}`
                          : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div className="font-extrabold font-mono tabular-nums text-base text-[#111814] whitespace-nowrap">
                          {formatNPR(day.totalSalePaisa)}
                        </div>
                        <div className="text-[11px] font-semibold font-mono tabular-nums text-[#15803D] whitespace-nowrap">
                          +{formatNPR(day.totalProfitPaisa)}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#4B554E]" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      <BillModal
        open={Boolean(activeBill)}
        onClose={() => setActiveBill(null)}
        bill={activeBill}
        shop={shop}
        userRole={userRole}
        lang={lang}
        onBillCancelled={(updated) => {
          setActiveBill(updated);
          void syncEngine.syncNow();
          onReportMutated();
        }}
        onBillUpdated={(updated) => {
          setActiveBill(updated);
          onReportMutated();
        }}
        onNotify={onNotify}
      />
    </div>
  );
};

