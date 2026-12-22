import React, { useEffect, useMemo, useState } from 'react';
import { Ban, CheckCircle2, FileText, MessageCircle, MessageSquareText, Phone, Plus, Wallet } from 'lucide-react';
import {
  buildBillWhatsAppText,
  buildSmsUrl,
  buildWhatsAppUrl,
  isValidNepaliMobile,
  normalizeNepaliMobile,
  type Language,
  type PaymentType,
  type UserRole,
} from '../lib/businessRules';
import { api, type BillDTO, type ShopDTO } from '../lib/api';
import { cancelCloudBill, fetchCloudBillItems } from '../lib/cloudBackend';
import { getTranslations } from '../lib/i18n';
import { formatNPR, paisaToRupeesNumber, resolveBillPaymentState } from '../lib/money';
import { printBillInvoice } from '../lib/printableReports';
import { useOnlineStatus } from '../lib/pwa';
import { syncEngine, useSyncSnapshot } from '../lib/syncEngine';
import { formatNptDateTime, getNptDateString } from '../lib/timezone';
import { BottomSheet } from '../components/ui';

export const BillModal: React.FC<{
  open: boolean;
  onClose: () => void;
  bill: BillDTO | null;
  cashSummary?: { receivedPaisa: number; changePaisa: number } | null;
  shop: ShopDTO;
  userRole: UserRole;
  lang: Language;
  onNewBill?: () => void;
  onBillCancelled: (updatedBill: BillDTO) => void;
  onBillUpdated?: (updatedBill: BillDTO) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({
  open,
  onClose,
  bill,
  cashSummary,
  shop,
  userRole,
  lang,
  onNewBill,
  onBillCancelled,
  onBillUpdated,
  onNotify,
}) => {
  const t = getTranslations(lang);
  const isOnline = useOnlineStatus();
  const { snapshot } = useSyncSnapshot();
  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [showPayForm, setShowPayForm] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<Exclude<PaymentType, 'Udhaar'>>('Cash');
  const [payNote, setPayNote] = useState('');
  const [savingPay, setSavingPay] = useState(false);
  const [loadingItems, setLoadingItems] = useState(false);
  const [sendMobile, setSendMobile] = useState('');

  const liveBill = useMemo(() => {
    if (!bill) return null;
    return snapshot.bills.find((b) => b.id === bill.id || b.billNo === bill.billNo) ?? bill;
  }, [bill, snapshot.bills]);

  useEffect(() => {
    setSendMobile(liveBill?.customerMobile ?? '');
  }, [liveBill?.id, liveBill?.customerMobile, open]);

  useEffect(() => {
    if (!open || !liveBill || !isOnline || liveBill.id <= 0) return;
    if (liveBill.items && liveBill.items.length > 0) return;
    const ctx = syncEngine.getCloudContext();
    if (!ctx) return;
    let cancelled = false;
    setLoadingItems(true);
    fetchCloudBillItems({
      shopDocId: ctx.shopDocId,
      ownerUid: ctx.ownerUid,
      billLocalId: liveBill.id,
    })
      .then((fetched) => {
        if (cancelled || fetched.length === 0) return;
        void syncEngine.updateLocalBillDirect({ ...liveBill, items: fetched });
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingItems(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, liveBill?.id, liveBill?.items?.length, isOnline]);

  const billPayments = useMemo(() => {
    if (!liveBill) return [];
    return snapshot.udhaarEntries
      .filter(
        (e) =>
          e.type === 'jama' &&
          ((liveBill.id && e.billId === liveBill.id) || (liveBill.billNo && e.billNo === liveBill.billNo))
      )
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }, [liveBill, snapshot.udhaarEntries]);

  if (!liveBill) return null;
  const currentBill = liveBill;
  const paymentState = resolveBillPaymentState(currentBill);

  const cloudCtx = syncEngine.getCloudContext();
  const isDemo = syncEngine.isLocalDemoMode();
  const isClientStandalone = Boolean(cloudCtx) || isDemo;

  const isSyncedBill = currentBill.id > 0;
  const todayNpt = getNptDateString();
  const canCancel =
    (isDemo || (isOnline && isSyncedBill)) &&
    userRole === 'owner' &&
    !currentBill.isCancelled &&
    currentBill.nptDate === todayNpt;
  const canSettle =
    userRole === 'owner' && !currentBill.isCancelled && paymentState.duePaisa > 0;
  const items = currentBill.items ?? [];

  const whatsappText = buildBillWhatsAppText({
    shopName: shop.name,
    shopAddress: shop.address,
    shopPhone: shop.phone,
    shopPan: shop.pan,
    billNo: currentBill.billNo,
    createdAt: currentBill.createdAt,
    customerName: currentBill.customerName || undefined,
    paymentType: currentBill.paymentType,
    totalPaisa: currentBill.totalPaisa,
    paidPaisa: paymentState.hasPartialHistory ? paymentState.paidPaisa : undefined,
    duePaisa: paymentState.hasPartialHistory ? paymentState.duePaisa : undefined,
    paidPaymentType: paymentState.hasPartialHistory ? paymentState.paidVia : undefined,
    items: items.map((i) => ({
      productName: i.productName,
      qty: i.qty,
      unit: i.unit,
      ratePaisa: i.ratePaisa,
      amountPaisa: i.amountPaisa,
    })),
  });

  const normalizedTargetMobile = sendMobile.trim() ? normalizeNepaliMobile(sendMobile) : '';
  const hasValidTargetMobile = isValidNepaliMobile(normalizedTargetMobile);
  const whatsappHref = buildWhatsAppUrl(normalizedTargetMobile || currentBill.customerMobile, whatsappText);
  const smsHref = buildSmsUrl(normalizedTargetMobile || currentBill.customerMobile, whatsappText);
  const pdfHref = `/api/bills/${currentBill.id}/pdf`;

  const handleSettleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingPay) return;
    setSavingPay(true);
    try {
      const res = await syncEngine.settleBillPaymentOfflineFirst(currentBill, {
        amount: Number(payAmount),
        paymentType: payMethod,
        note: payNote.trim(),
      });
      setShowPayForm(false);
      setPayAmount('');
      setPayNote('');
      onBillUpdated?.(res.bill);
      onNotify(
        (res.bill.duePaisa ?? 0) === 0
          ? `Bill #${currentBill.billNo} settled in full!`
          : `Payment added to Bill #${currentBill.billNo}.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save payment.', 'error');
    } finally {
      setSavingPay(false);
    }
  };

  const handleCancelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cancelReason.trim().length < 3) {
      onNotify('Please enter a reason (min 3 characters).', 'error');
      return;
    }
    setCancelling(true);
    try {
      let updated: BillDTO;
      if (isDemo) {
        updated = { ...currentBill, isCancelled: true, cancelReason: cancelReason.trim() };
        await syncEngine.updateLocalBillDirect(updated);
      } else if (cloudCtx) {
        updated = await cancelCloudBill(cloudCtx.shopDocId, cloudCtx.ownerUid, currentBill, cancelReason.trim());
        await syncEngine.updateLocalBillDirect(updated);
        void syncEngine.syncNow();
      } else {
        const res = await api.cancelBill(currentBill.id, cancelReason.trim());
        updated = res.bill;
        void syncEngine.syncNow();
      }
      setShowCancelForm(false);
      setCancelReason('');
      onBillCancelled(updated);
      onNotify('Bill cancelled and stock restored.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to cancel bill.', 'error');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={`${t.billHeading} #${currentBill.billNo}`}>
      <div className="space-y-4">
        {/* Thermal Receipt Card */}
        <div className="rounded-2xl bg-[#FDFDFB] border border-black/15 p-4 text-sm">
          {/* Shop Header */}
          <div className="text-center pb-3 border-b border-dashed border-neutral-300">
            {shop.logo && (
              <img
                src={shop.logo}
                alt={shop.name}
                width={48}
                height={48}
                loading="lazy"
                decoding="async"
                className="w-12 h-12 object-contain mx-auto mb-1.5 rounded-lg"
              />
            )}
            <div className="font-extrabold text-base text-[#111814]">{shop.name}</div>
            {shop.address && <div className="text-xs text-[#4B554E]">{shop.address}</div>}
            <div className="text-xs text-[#4B554E] mt-0.5 tabular-nums">
              {[shop.phone ? `Tel: ${shop.phone}` : '', shop.pan ? `PAN: ${shop.pan}` : '']
                .filter(Boolean)
                .join(' · ')}
            </div>
          </div>

          {/* Bill Meta */}
          <div className="py-2.5 border-b border-dashed border-neutral-300 space-y-1 text-xs">
            <div className="flex justify-between">
              <span className="text-[#4B554E]">{t.billNo}:</span>
              <span className="font-bold font-mono tabular-nums text-[#111814]">{currentBill.billNo}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#4B554E]">{t.dateLabel}:</span>
              <span className="font-medium tabular-nums text-[#111814]">
                {formatNptDateTime(currentBill.createdAt)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#4B554E]">{t.paymentLabel}:</span>
              <span className="font-bold text-[#14532D]">{currentBill.paymentType}</span>
            </div>
            {(currentBill.customerName || currentBill.customerMobile) && (
              <div className="flex justify-between">
                <span className="text-[#4B554E]">{t.customerLabel}:</span>
                <span className="font-semibold text-[#111814] text-right">
                  {[currentBill.customerName, currentBill.customerMobile].filter(Boolean).join(' · ')}
                </span>
              </div>
            )}
          </div>

          {currentBill.isCancelled && (
            <div className="my-3 p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2">
              <Ban className="w-4 h-4 shrink-0" />
              <span>
                {t.cancelledBadge}: {currentBill.cancelReason}
              </span>
            </div>
          )}

          {/* Items Table */}
          <div className="py-2.5 border-b border-dashed border-neutral-300">
            <div className="grid grid-cols-12 text-[11px] font-bold text-[#4B554E] uppercase pb-1.5">
              <div className="col-span-6">{t.itemCol}</div>
              <div className="col-span-2 text-right">{t.qtyCol}</div>
              <div className="col-span-2 text-right">{t.rateCol}</div>
              <div className="col-span-2 text-right">{t.amountCol}</div>
            </div>
            <div className="space-y-2">
              {loadingItems && items.length === 0 ? (
                <div className="text-xs text-[#4B554E] py-2 text-center">Loading items...</div>
              ) : (
                items.map((item) => (
                  <div key={item.id} className="grid grid-cols-12 items-start text-xs gap-1">
                    <div className="col-span-6 font-medium text-[#111814] leading-snug">
                      {item.productName}
                    </div>
                    <div className="col-span-2 text-right font-mono tabular-nums text-[#4B554E]">
                      {item.qty}
                    </div>
                    <div className="col-span-2 text-right font-mono tabular-nums text-[#4B554E]">
                      {formatNPR(item.ratePaisa, false)}
                    </div>
                    <div className="col-span-2 text-right font-mono tabular-nums font-bold text-[#111814]">
                      {formatNPR(item.amountPaisa, false)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Total */}
          <div className="pt-3 flex items-center justify-between">
            <span className="font-bold text-base text-[#111814]">{t.totalLabel}</span>
            <span
              className={`text-xl font-extrabold font-mono tabular-nums ${
                currentBill.isCancelled ? 'line-through text-neutral-400' : 'text-[#14532D]'
              }`}
            >
              {formatNPR(currentBill.totalPaisa)}
            </span>
          </div>

          {paymentState.hasPartialHistory && !currentBill.isCancelled && (
            <div className="mt-2.5 pt-2.5 border-t border-dashed border-neutral-300 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#4B554E] font-medium">
                  {t.paidLabel} ({paymentState.paidVia}):
                </span>
                <span className="font-bold font-mono tabular-nums text-[#14532D]">
                  {formatNPR(paymentState.paidPaisa)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#111814]">{t.udhaarBakiLabel}:</span>
                {paymentState.duePaisa > 0 ? (
                  <span className="font-extrabold font-mono tabular-nums text-sm text-[#DC2626]">
                    {formatNPR(paymentState.duePaisa)}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-bold text-[#15803D]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{t.paidBadge}</span>
                  </span>
                )}
              </div>
              {billPayments.length > 0 && (
                <div className="pt-2 border-t border-neutral-200/70 space-y-1">
                  <div className="text-[11px] font-bold text-[#4B554E] uppercase tracking-wide">
                    {t.billPaymentHistory}
                  </div>
                  {billPayments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between text-[11px]">
                      <span className="text-[#4B554E] tabular-nums">
                        {formatNptDateTime(p.createdAt)} · {p.paymentType}
                      </span>
                      <span className="font-bold font-mono tabular-nums text-[#15803D]">
                        +{formatNPR(p.amountPaisa)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {cashSummary && !currentBill.isCancelled && (
            <div className="mt-2.5 pt-2.5 border-t border-dashed border-neutral-300 space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-[#4B554E]">{t.cashReceivedLabel}:</span>
                <span className="font-bold font-mono tabular-nums text-[#111814]">
                  {formatNPR(cashSummary.receivedPaisa)}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="font-bold text-[#14532D]">{t.changeToReturnLabel}:</span>
                <span className="font-extrabold font-mono tabular-nums text-[#14532D]">
                  {formatNPR(cashSummary.changePaisa)}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Add Remaining Payment / Settle Bill */}
        {canSettle && !showPayForm && (
          <button
            type="button"
            data-testid="bill-pay-remaining-btn"
            onClick={() => {
              setPayAmount(String(paisaToRupeesNumber(paymentState.duePaisa)));
              setPayMethod('Cash');
              setPayNote('');
              setShowPayForm(true);
            }}
            className="w-full min-h-[50px] rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-[#92400E] font-bold text-sm flex items-center justify-center gap-2 transition"
          >
            <Wallet className="w-4 h-4" />
            <span>
              {t.payRemainingBtn} ({formatNPR(paymentState.duePaisa)})
            </span>
          </button>
        )}

        {canSettle && showPayForm && (
          <form
            onSubmit={handleSettleSubmit}
            className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#92400E]">
                {t.payRemainingBtn} ({t.udhaarBakiLabel}: {formatNPR(paymentState.duePaisa)})
              </span>
            </div>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              max={String(paisaToRupeesNumber(paymentState.duePaisa))}
              required
              data-testid="bill-settle-amount"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              placeholder={t.jamaAmount}
              className="w-full min-h-[46px] px-3.5 rounded-lg bg-white border border-amber-300 font-extrabold font-mono tabular-nums text-base text-[#111814]"
            />
            <div className="grid grid-cols-3 gap-2">
              {(['Cash', 'eSewa', 'Khalti'] as Array<Exclude<PaymentType, 'Udhaar'>>).map((pt) => (
                <button
                  key={pt}
                  type="button"
                  onClick={() => setPayMethod(pt)}
                  className={`min-h-[40px] rounded-lg border text-xs font-bold transition ${
                    payMethod === pt
                      ? 'bg-[#14532D] text-white border-[#14532D]'
                      : 'bg-white text-[#111814] border-black/10'
                  }`}
                >
                  {pt}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={payNote}
              onChange={(e) => setPayNote(e.target.value)}
              placeholder={t.jamaNote}
              className="w-full min-h-[42px] px-3 rounded-lg bg-white border border-black/15 text-sm"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowPayForm(false)}
                className="flex-1 min-h-[44px] rounded-lg bg-white border border-neutral-300 text-sm font-semibold text-[#111814]"
              >
                {t.close}
              </button>
              <button
                type="submit"
                disabled={savingPay}
                data-testid="bill-settle-submit"
                className="flex-1 min-h-[44px] rounded-lg bg-[#14532D] text-white text-sm font-bold disabled:opacity-60"
              >
                {t.saveJama}
              </button>
            </div>
          </form>
        )}

        {/* Direct Customer Receipt Send Number */}
        <div className="rounded-xl bg-[#F7F7F4] border border-black/10 px-3 py-2.5 space-y-1.5">
          <label
            htmlFor="bill-send-mobile"
            className="text-[11px] font-bold text-[#4B554E] flex items-center justify-between gap-2"
          >
            <span>
              {lang === 'ne'
                ? 'रसिद पठाउने मोबाइल नम्बर (WhatsApp / SMS)'
                : 'Send Receipt To (WhatsApp / SMS Number)'}
            </span>
            {hasValidTargetMobile && (
              <span className="text-[#15803D] font-mono tabular-nums">
                +977 {normalizedTargetMobile}
              </span>
            )}
          </label>
          <div className="relative">
            <Phone className="w-4 h-4 text-[#4B554E] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="bill-send-mobile"
              type="tel"
              inputMode="tel"
              value={sendMobile}
              onChange={(e) => setSendMobile(e.target.value)}
              placeholder={lang === 'ne' ? '98XXXXXXXX राख्नुहोस्' : 'Enter 10-digit mobile (98XXXXXXXX)'}
              className="w-full min-h-[42px] pl-9 pr-3 rounded-lg bg-white border border-black/15 text-sm font-mono tabular-nums text-[#111814] focus:outline-none focus:ring-2 focus:ring-[#16A34A]"
            />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-2.5">
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[52px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-sm flex items-center justify-center gap-2 transition text-center"
          >
            <MessageCircle className="w-5 h-5 shrink-0" />
            <span>
              {hasValidTargetMobile
                ? `${lang === 'ne' ? 'WhatsApp मा पठाउनुहोस्' : 'Send on WhatsApp'} (${normalizedTargetMobile})`
                : t.shareWhatsApp}
            </span>
          </a>

          <div className="grid grid-cols-2 gap-3">
            <a
              href={smsHref}
              className="min-h-[48px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm flex items-center justify-center gap-2 transition text-center"
            >
              <MessageSquareText className="w-4 h-4 shrink-0" />
              <span>{hasValidTargetMobile ? `SMS (${normalizedTargetMobile.slice(-4)})` : 'SMS'}</span>
            </a>

          {isClientStandalone ? (
            <button
              type="button"
              onClick={() => printBillInvoice(shop, currentBill)}
              className="min-h-[48px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-sm flex items-center justify-center gap-2 transition text-center"
            >
              <FileText className="w-5 h-5 shrink-0" />
              <span>{t.downloadPdf}</span>
            </button>
          ) : isOnline && isSyncedBill ? (
            <a
              href={pdfHref}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[48px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-sm flex items-center justify-center gap-2 transition text-center"
            >
              <FileText className="w-5 h-5 shrink-0" />
              <span>{t.downloadPdf}</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={() => onNotify('PDF will be available once synced online.', 'error')}
              className="min-h-[48px] px-4 rounded-xl bg-neutral-200 text-neutral-600 font-bold text-sm flex items-center justify-center gap-2 text-center"
            >
              <FileText className="w-5 h-5 shrink-0" />
              <span>{t.downloadPdf}</span>
            </button>
          )}
          </div>
        </div>

        {onNewBill && (
          <button
            type="button"
            onClick={onNewBill}
            className="w-full min-h-[52px] rounded-xl bg-[#F1F1EC] hover:bg-neutral-200 text-[#111814] font-bold text-sm flex items-center justify-center gap-2 transition"
          >
            <Plus className="w-5 h-5" />
            <span>{t.newBill}</span>
          </button>
        )}

        {/* Owner Same-Day Bill Cancellation */}
        {canCancel && !showCancelForm && (
          <button
            type="button"
            onClick={() => setShowCancelForm(true)}
            className="w-full min-h-[44px] rounded-xl border border-red-200 text-[#DC2626] hover:bg-red-50 font-semibold text-sm flex items-center justify-center gap-2 transition"
          >
            <Ban className="w-4 h-4" />
            <span>{t.cancelBill}</span>
          </button>
        )}

        {canCancel && showCancelForm && (
          <form onSubmit={handleCancelSubmit} className="p-3.5 rounded-xl bg-red-50 border border-red-200 space-y-3">
            <label htmlFor="cancel-reason" className="block text-xs font-bold text-red-900">
              {t.cancelReasonLabel}
            </label>
            <input
              id="cancel-reason"
              type="text"
              required
              placeholder={t.cancelReasonPlaceholder}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-lg bg-white border border-red-300 text-sm text-[#111814] focus:outline-none focus:ring-2 focus:ring-red-600"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowCancelForm(false)}
                className="flex-1 min-h-[44px] rounded-lg bg-white border border-neutral-300 text-sm font-semibold text-[#111814]"
              >
                {t.close}
              </button>
              <button
                type="submit"
                disabled={cancelling}
                className="flex-1 min-h-[44px] rounded-lg bg-[#DC2626] text-white text-sm font-bold disabled:opacity-60"
              >
                {t.confirmCancelBill}
              </button>
            </div>
          </form>
        )}
      </div>
    </BottomSheet>
  );
};
