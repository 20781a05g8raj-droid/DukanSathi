import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Clock,
  MessageCircle,
  PlusCircle,
  Search,
} from 'lucide-react';
import {
  buildUdhaarReminderWhatsAppText,
  buildWhatsAppUrl,
  type Language,
  type PaymentType,
} from '../lib/businessRules';
import type { ShopDTO } from '../lib/api';
import { getTranslations } from '../lib/i18n';
import { computeLocalCustomerHistory, computeLocalUdhaarSummary } from '../lib/localReports';
import { formatNPR, paisaToRupeesNumber } from '../lib/money';
import { syncEngine, useSyncSnapshot } from '../lib/syncEngine';
import { formatNptDateTime, formatNptShortDate } from '../lib/timezone';
import { BottomSheet, EmptyState } from '../components/ui';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

export const UdhaarScreen: React.FC<{
  lang: Language;
  shop: ShopDTO;
  onGoToSell: () => void;
  onUdhaarUpdated: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({ lang, shop, onGoToSell, onUdhaarUpdated, onNotify }) => {
  const t = getTranslations(lang);
  const { snapshot } = useSyncSnapshot();
  const [search, setSearch] = useState('');

  // Customer detail selection
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);

  // Jama Bottom Sheet
  const [jamaOpen, setJamaOpen] = useState(false);
  const [jamaAmount, setJamaAmount] = useState('');
  const [jamaPayment, setJamaPayment] = useState<PaymentType>('Cash');
  const [jamaNote, setJamaNote] = useState('');
  const [savingJama, setSavingJama] = useState(false);

  const { totalOutstandingPaisa, customers } = useMemo(
    () =>
      computeLocalUdhaarSummary({
        customers: snapshot.customers,
        udhaarEntries: snapshot.udhaarEntries,
      }),
    [snapshot.customers, snapshot.udhaarEntries]
  );

  const detail = useMemo(() => {
    if (selectedCustomerId === null) return null;
    return computeLocalCustomerHistory({
      customerId: selectedCustomerId,
      customers: snapshot.customers,
      udhaarEntries: snapshot.udhaarEntries,
    });
  }, [selectedCustomerId, snapshot.customers, snapshot.udhaarEntries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) => c.name.toLowerCase().includes(q) || c.mobile.includes(q)
    );
  }, [customers, search]);

  const handleOpenJama = () => {
    if (!detail) return;
    setJamaAmount(
      detail.customer.balancePaisa > 0
        ? String(paisaToRupeesNumber(detail.customer.balancePaisa))
        : ''
    );
    setJamaPayment('Cash');
    setJamaNote('');
    setJamaOpen(true);
  };

  const handleSaveJama = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSavingJama(true);
    try {
      await syncEngine.recordJamaOfflineFirst(detail.customer.id, {
        amount: Number(jamaAmount),
        paymentType: jamaPayment,
        note: jamaNote.trim(),
      });
      setJamaOpen(false);
      onUdhaarUpdated();
      onNotify('Jama repayment recorded.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save Jama.', 'error');
    } finally {
      setSavingJama(false);
    }
  };

  // Detail View
  if (selectedCustomerId !== null && detail) {
    const cust = detail.customer;
    const entries = detail.entries;

    const reminderText = buildUdhaarReminderWhatsAppText({
      shopName: shop.name,
      shopPhone: shop.phone,
      customerName: cust.name,
      balancePaisa: Math.max(0, cust.balancePaisa),
    });
    const reminderHref = buildWhatsAppUrl(cust.mobile, reminderText);

    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setSelectedCustomerId(null)}
          className="min-h-[44px] px-3 -ml-2 rounded-xl text-[#14532D] font-bold text-sm flex items-center gap-2 hover:bg-emerald-50"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>{t.back}</span>
        </button>

        {/* Customer Balance Card */}
        <div className="rounded-3xl bg-white border border-black/10 p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-[#14532D] text-white font-bold text-base flex items-center justify-center shrink-0">
                {getInitials(cust.name)}
              </div>
              <div className="min-w-0">
                <h1 className="text-xl font-extrabold text-[#111814] truncate">{cust.name}</h1>
                <div className="text-sm text-[#4B554E] font-mono tabular-nums">{cust.mobile}</div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-xs font-semibold text-[#4B554E]">{t.udhaar}</div>
              <div
                data-testid="customer-udhaar-balance"
                className={`text-2xl font-extrabold font-mono tabular-nums ${
                  cust.balancePaisa > 0 ? 'text-[#DC2626]' : 'text-[#15803D]'
                }`}
              >
                {formatNPR(cust.balancePaisa)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={handleOpenJama}
              className="min-h-[52px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-sm flex items-center justify-center gap-2 transition"
            >
              <PlusCircle className="w-5 h-5" />
              <span>{t.recordJama}</span>
            </button>

            <a
              href={reminderHref}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[52px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-sm flex items-center justify-center gap-2 transition text-center"
            >
              <MessageCircle className="w-5 h-5" />
              <span>{t.remindWhatsApp}</span>
            </a>
          </div>
        </div>

        {/* History Timeline */}
        <div className="bg-white rounded-2xl border border-black/10 p-5">
          <h2 className="text-base font-bold text-[#111814] mb-3">{t.khataHistory}</h2>
          {entries.length === 0 ? (
            <p className="text-sm text-[#4B554E] py-4">{t.noUdhaarTitle}</p>
          ) : (
            <ul className="divide-y divide-black/5">
              {entries.map((entry) => {
                const isLiya = entry.type === 'liya';
                return (
                  <li key={entry.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-sm font-bold ${
                            isLiya ? 'text-[#DC2626]' : 'text-[#15803D]'
                          }`}
                        >
                          {isLiya ? t.liyaLabel : t.jamaLabel}
                        </span>
                        <span className="text-xs text-[#4B554E]">· {entry.paymentType}</span>
                      </div>
                      <div className="text-xs text-[#4B554E] mt-0.5 tabular-nums">
                        {formatNptDateTime(entry.createdAt)}
                        {entry.note ? ` · ${entry.note}` : ''}
                      </div>
                    </div>
                    <div
                      className={`font-extrabold font-mono tabular-nums text-base shrink-0 ${
                        isLiya ? 'text-[#DC2626]' : 'text-[#15803D]'
                      }`}
                    >
                      {isLiya ? '+' : '-'}
                      {formatNPR(entry.amountPaisa)}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Jama Bottom Sheet */}
        <BottomSheet
          open={jamaOpen}
          onClose={() => setJamaOpen(false)}
          title={`${t.recordJama} — ${cust.name}`}
        >
          <form onSubmit={handleSaveJama} className="space-y-4">
            <div>
              <label htmlFor="jama-amount" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.jamaAmount}
              </label>
              <input
                id="jama-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                value={jamaAmount}
                onChange={(e) => setJamaAmount(e.target.value)}
                className="w-full min-h-[52px] px-4 rounded-xl bg-[#F7F7F4] border border-black/15 text-lg font-extrabold font-mono tabular-nums text-[#111814]"
              />
            </div>

            <div>
              <div className="text-sm font-semibold text-[#111814] mb-2">{t.paymentTypeLabel}</div>
              <div className="grid grid-cols-3 gap-2">
                {(['Cash', 'eSewa', 'Khalti'] as PaymentType[]).map((pt) => (
                  <button
                    key={pt}
                    type="button"
                    onClick={() => setJamaPayment(pt)}
                    className={`min-h-[48px] rounded-xl border-2 font-bold text-sm transition ${
                      jamaPayment === pt
                        ? 'bg-[#14532D] text-white border-[#14532D]'
                        : 'bg-[#F7F7F4] border-black/10 text-[#111814]'
                    }`}
                  >
                    {pt}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="jama-note" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.jamaNote}
              </label>
              <input
                id="jama-note"
                type="text"
                value={jamaNote}
                onChange={(e) => setJamaNote(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px]"
              />
            </div>

            <button
              type="submit"
              disabled={savingJama}
              className="w-full min-h-[56px] rounded-xl bg-[#14532D] hover:bg-[#0F4022] disabled:opacity-60 text-white font-bold text-base"
            >
              {t.saveJama}
            </button>
          </form>
        </BottomSheet>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-white border border-black/10 p-5 flex items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold text-[#4B554E] uppercase tracking-wide">
            {t.totalMarketBaki}
          </div>
          <div
            data-testid="udhaar-total-outstanding"
            className="text-3xl font-extrabold font-mono tabular-nums text-[#DC2626] mt-1"
          >
            {formatNPR(totalOutstandingPaisa)}
          </div>
        </div>
      </div>

      <div className="relative">
        <Search className="w-5 h-5 text-[#4B554E] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          aria-label={t.searchCustomers}
          placeholder={t.searchCustomers}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full min-h-[48px] pl-11 pr-4 rounded-2xl bg-white border border-black/15 text-[15px] text-[#111814] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="w-7 h-7" />}
          title={t.noUdhaarTitle}
          subtitle={t.noUdhaarSub}
          actionLabel={t.goToSell}
          onAction={onGoToSell}
        />
      ) : (
        <div className="bg-white rounded-2xl border border-black/10 divide-y divide-black/5 overflow-hidden">
          {filtered.map((cust) => (
            <button
              key={cust.id}
              type="button"
              onClick={() => setSelectedCustomerId(cust.id)}
              className="w-full min-h-[68px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F7F7F4] text-left transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-[#F1F1EC] text-[#14532D] font-bold text-sm flex items-center justify-center shrink-0">
                  {getInitials(cust.name)}
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-[15px] text-[#111814] truncate">{cust.name}</div>
                  <div className="text-xs text-[#4B554E] font-mono tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <span className="whitespace-nowrap">{cust.mobile}</span>
                    {cust.lastEntryDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="whitespace-nowrap">{formatNptShortDate(cust.lastEntryDate)}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="text-right shrink-0">
                <div
                  className={`font-extrabold font-mono tabular-nums text-base ${
                    cust.balancePaisa > 0 ? 'text-[#DC2626]' : 'text-[#15803D]'
                  }`}
                >
                  {formatNPR(cust.balancePaisa)}
                </div>
                {cust.isOverdue ? (
                  <div className="inline-flex items-center gap-1 text-[11px] font-bold text-[#DC2626]">
                    <Clock className="w-3 h-3" />
                    <span>{t.overdueLabel}</span>
                  </div>
                ) : cust.balancePaisa <= 0 ? (
                  <div className="text-[11px] font-semibold text-[#15803D]">{t.settledLabel}</div>
                ) : null}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
