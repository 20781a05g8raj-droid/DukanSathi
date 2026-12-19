import React, { useState } from 'react';
import { Ban, FileText, MessageCircle, Plus } from 'lucide-react';
import {
  buildBillWhatsAppText,
  buildWhatsAppUrl,
  type Language,
  type UserRole,
} from '../lib/businessRules';
import { api, type BillDTO, type ShopDTO } from '../lib/api';
import { cancelCloudBill } from '../lib/cloudBackend';
import { getTranslations } from '../lib/i18n';
import { formatNPR } from '../lib/money';
import { printBillInvoice } from '../lib/printableReports';
import { useOnlineStatus } from '../lib/pwa';
import { syncEngine } from '../lib/syncEngine';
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
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({ open, onClose, bill, cashSummary, shop, userRole, lang, onNewBill, onBillCancelled, onNotify }) => {
  const t = getTranslations(lang);
  const isOnline = useOnlineStatus();
  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  if (!bill) return null;

  const cloudCtx = syncEngine.getCloudContext();
  const isDemo = syncEngine.isLocalDemoMode();
  const isClientStandalone = Boolean(cloudCtx) || isDemo;

  const isSyncedBill = bill.id > 0;
  const todayNpt = getNptDateString();
  const canCancel =
    (isDemo || (isOnline && isSyncedBill)) &&
    userRole === 'owner' &&
    !bill.isCancelled &&
    bill.nptDate === todayNpt;
  const items = bill.items ?? [];

  const whatsappText = buildBillWhatsAppText({
    shopName: shop.name,
    shopAddress: shop.address,
    shopPhone: shop.phone,
    shopPan: shop.pan,
    billNo: bill.billNo,
    createdAt: bill.createdAt,
    customerName: bill.customerName || undefined,
    paymentType: bill.paymentType,
    totalPaisa: bill.totalPaisa,
    items: items.map((i) => ({
      productName: i.productName,
      qty: i.qty,
      unit: i.unit,
      ratePaisa: i.ratePaisa,
      amountPaisa: i.amountPaisa,
    })),
  });

  const whatsappHref = buildWhatsAppUrl(bill.customerMobile, whatsappText);
  const pdfHref = `/api/bills/${bill.id}/pdf`;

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
        updated = { ...bill, isCancelled: true, cancelReason: cancelReason.trim() };
        await syncEngine.updateLocalBillDirect(updated);
      } else if (cloudCtx) {
        updated = await cancelCloudBill(cloudCtx.shopDocId, cloudCtx.ownerUid, bill, cancelReason.trim());
        await syncEngine.updateLocalBillDirect(updated);
        void syncEngine.syncNow();
      } else {
        const res = await api.cancelBill(bill.id, cancelReason.trim());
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
    <BottomSheet open={open} onClose={onClose} title={`${t.billHeading} #${bill.billNo}`}>
      <div className="space-y-4">
        {/* Thermal Receipt Card */}
        <div className="rounded-2xl bg-[#FDFDFB] border border-black/15 p-4 text-sm">
          {/* Shop Header */}
          <div className="text-center pb-3 border-b border-dashed border-neutral-300">
            {shop.logo && (
              <img
                src={shop.logo}
                alt={shop.name}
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
              <span className="font-bold font-mono tabular-nums text-[#111814]">{bill.billNo}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#4B554E]">{t.dateLabel}:</span>
              <span className="font-medium tabular-nums text-[#111814]">
                {formatNptDateTime(bill.createdAt)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#4B554E]">{t.paymentLabel}:</span>
              <span className="font-bold text-[#14532D]">{bill.paymentType}</span>
            </div>
            {(bill.customerName || bill.customerMobile) && (
              <div className="flex justify-between">
                <span className="text-[#4B554E]">{t.customerLabel}:</span>
                <span className="font-semibold text-[#111814] text-right">
                  {[bill.customerName, bill.customerMobile].filter(Boolean).join(' · ')}
                </span>
              </div>
            )}
          </div>

          {bill.isCancelled && (
            <div className="my-3 p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2">
              <Ban className="w-4 h-4 shrink-0" />
              <span>
                {t.cancelledBadge}: {bill.cancelReason}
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
              {items.map((item) => (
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
              ))}
            </div>
          </div>

          {/* Total */}
          <div className="pt-3 flex items-center justify-between">
            <span className="font-bold text-base text-[#111814]">{t.totalLabel}</span>
            <span
              className={`text-xl font-extrabold font-mono tabular-nums ${
                bill.isCancelled ? 'line-through text-neutral-400' : 'text-[#14532D]'
              }`}
            >
              {formatNPR(bill.totalPaisa)}
            </span>
          </div>

          {cashSummary && !bill.isCancelled && (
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

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-3">
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[52px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-sm flex items-center justify-center gap-2 transition text-center"
          >
            <MessageCircle className="w-5 h-5 shrink-0" />
            <span>{t.shareWhatsApp}</span>
          </a>

          {isClientStandalone ? (
            <button
              type="button"
              onClick={() => printBillInvoice(shop, bill)}
              className="min-h-[52px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-sm flex items-center justify-center gap-2 transition text-center"
            >
              <FileText className="w-5 h-5 shrink-0" />
              <span>{t.downloadPdf}</span>
            </button>
          ) : isOnline && isSyncedBill ? (
            <a
              href={pdfHref}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[52px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-sm flex items-center justify-center gap-2 transition text-center"
            >
              <FileText className="w-5 h-5 shrink-0" />
              <span>{t.downloadPdf}</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={() => onNotify('PDF will be available once synced online.', 'error')}
              className="min-h-[52px] px-4 rounded-xl bg-neutral-200 text-neutral-600 font-bold text-sm flex items-center justify-center gap-2 text-center"
            >
              <FileText className="w-5 h-5 shrink-0" />
              <span>{t.downloadPdf}</span>
            </button>
          )}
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
