import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpenText,
  Calendar,
  Check,
  MessageCircle,
  Minus,
  NotebookPen,
  Plus,
  Search,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { buildWhatsAppUrl, type Language, type PaymentType } from '../lib/businessRules';
import type { ProductDTO, ShopDTO } from '../lib/api';
import { getTranslations } from '../lib/i18n';
import { formatNPR, paisaToRupeesNumber, rupeesToPaisa } from '../lib/money';
import {
  addNotebookEntry,
  buildNotebookWhatsAppText,
  computeNotebookMetrics,
  deleteNotebookEntry,
  matchProductByName,
  summarizeNotebookEntries,
  useSalesNotebook,
  type SalesNotebookEntry,
} from '../lib/salesNotebook';
import { formatNptShortDate, formatNptTimeOnly, getNptDateString } from '../lib/timezone';
import { EmptyState } from '../components/ui';

/** Subtle ruled-notebook paper surface matching DukaanSathi's warm palette */
const NOTEBOOK_PAPER_STYLE: React.CSSProperties = {
  backgroundColor: '#FFFEF8',
  backgroundImage:
    'repeating-linear-gradient(to bottom, transparent 0px, transparent 35px, rgba(20, 83, 45, 0.08) 35px, rgba(20, 83, 45, 0.08) 36px)',
};

const PAYMENT_OPTIONS: Array<{ type: PaymentType; activeClass: string }> = [
  { type: 'Cash', activeClass: 'bg-[#14532D] text-white border-[#14532D]' },
  { type: 'eSewa', activeClass: 'bg-[#60BB46] text-white border-[#60BB46]' },
  { type: 'Khalti', activeClass: 'bg-[#5C2D91] text-white border-[#5C2D91]' },
  { type: 'Udhaar', activeClass: 'bg-[#B45309] text-white border-[#B45309]' },
];

const NotebookEntryRow: React.FC<{
  entry: SalesNotebookEntry;
  lang: Language;
  showDate?: boolean;
  onDelete: (id: string) => void;
}> = ({ entry, lang, showDate = false, onDelete }) => {
  const t = getTranslations(lang);
  const [confirming, setConfirming] = useState(false);

  return (
    <div
      data-testid="notebook-entry-row"
      className="px-4 py-3 flex items-start justify-between gap-3 border-b border-emerald-900/10 last:border-b-0 hover:bg-amber-50/40 transition"
    >
      <div className="min-w-0 flex-1 pl-3 border-l-2 border-rose-300/80">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-extrabold text-[15px] text-[#111814] leading-snug">
            {entry.productName}
          </span>
          {entry.company && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-[#14532D] border border-emerald-200/70">
              {entry.company}
            </span>
          )}
          <span className="text-[11px] font-semibold text-[#4B554E] tabular-nums">
            {entry.qty} {entry.unit}
          </span>
          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-black/5 text-[#4B554E]">
            {entry.paymentType}
          </span>
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono tabular-nums">
          {entry.listedTotalPaisa !== null && (
            <span className="text-[#4B554E]">
              {t.notebookListedTotalLabel}: {formatNPR(entry.listedTotalPaisa)}
            </span>
          )}
          {entry.profitPaisa !== null ? (
            <span
              className={`inline-flex items-center gap-1 font-bold px-1.5 py-0.5 rounded-md ${
                entry.profitPaisa >= 0
                  ? 'bg-emerald-50 text-[#15803D] border border-emerald-200/80'
                  : 'bg-red-50 text-[#DC2626] border border-red-200/80'
              }`}
            >
              {entry.profitPaisa >= 0 ? (
                <TrendingUp className="w-3 h-3" />
              ) : (
                <TrendingDown className="w-3 h-3" />
              )}
              {entry.profitPaisa >= 0 ? t.notebookProfitLabel : t.notebookLossLabel}:{' '}
              {entry.profitPaisa >= 0 ? '+' : ''}
              {formatNPR(entry.profitPaisa)}
            </span>
          ) : (
            <span className="text-[11px] font-sans text-[#4B554E]/80 italic">
              {t.notebookNoCostHint}
            </span>
          )}

          {entry.shortfallPaisa > 0 && (
            <span className="inline-flex items-center gap-1 font-bold px-1.5 py-0.5 rounded-md bg-amber-50 text-[#B45309] border border-amber-200">
              {t.notebookShortfallLabel}: {formatNPR(entry.shortfallPaisa)}
            </span>
          )}

          {entry.extraPaisa > 0 && (
            <span className="inline-flex items-center gap-1 font-bold px-1.5 py-0.5 rounded-md bg-sky-50 text-sky-800 border border-sky-200">
              {t.notebookExtraLabel}: +{formatNPR(entry.extraPaisa)}
            </span>
          )}
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-[#4B554E]">
          <span>
            {showDate ? `${formatNptShortDate(entry.nptDate)} · ` : ''}
            {formatNptTimeOnly(entry.createdAt)}
          </span>
          {entry.note && <span className="italic text-[#111814]/75">· “{entry.note}”</span>}
        </div>
      </div>

      <div className="shrink-0 flex flex-col items-end gap-1.5">
        <div className="font-extrabold font-mono tabular-nums text-base text-[#111814] whitespace-nowrap">
          {formatNPR(entry.soldTotalPaisa)}
        </div>
        {confirming ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onDelete(entry.id);
                setConfirming(false);
              }}
              aria-label="Confirm delete"
              className="min-h-[28px] px-2 rounded-lg bg-[#DC2626] text-white text-[11px] font-bold"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="min-h-[28px] px-2 rounded-lg bg-black/10 text-[#111814] text-[11px] font-bold"
            >
              ×
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            aria-label="Delete record"
            className="min-h-[28px] min-w-[28px] rounded-lg text-[#4B554E] hover:text-[#DC2626] hover:bg-red-50 flex items-center justify-center transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};

/**
 * Quick Sales Notebook Writer (embedded inside SellScreen as a mode tab).
 * Lets the shopkeeper type a product name + sold amount directly without hunting through cards,
 * automatically computes profit and shortfall ("kam paisa aaya") against the product list,
 * and saves straight to the Sales Notebook.
 */
export const SalesNotebookWriter: React.FC<{
  lang: Language;
  shop: ShopDTO;
  products: ProductDTO[];
  onOpenRecords: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({ lang, shop, products, onOpenRecords, onNotify }) => {
  const t = getTranslations(lang);
  const todayNpt = getNptDateString();
  const allEntries = useSalesNotebook(shop.id);
  const todayEntries = useMemo(
    () => allEntries.filter((e) => e.nptDate === todayNpt),
    [allEntries, todayNpt]
  );
  const todaySummary = useMemo(() => summarizeNotebookEntries(todayEntries), [todayEntries]);

  const activeProducts = useMemo(() => products.filter((p) => p.isActive !== false), [products]);

  const [itemName, setItemName] = useState('');
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [qty, setQty] = useState('1');
  const [soldAmount, setSoldAmount] = useState('');
  const [manualCost, setManualCost] = useState('');
  const [paymentType, setPaymentType] = useState<PaymentType>('Cash');
  const [note, setNote] = useState('');

  const matchedProduct = useMemo(() => {
    if (selectedProductId !== null) {
      const byId = activeProducts.find((p) => p.id === selectedProductId);
      if (byId && byId.name.trim().toLowerCase() === itemName.trim().toLowerCase()) {
        return byId;
      }
    }
    return matchProductByName(itemName, activeProducts);
  }, [activeProducts, itemName, selectedProductId]);

  const suggestions = useMemo(() => {
    const q = itemName.trim().toLowerCase();
    if (!q) return activeProducts.slice(0, 6);
    return activeProducts
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.company || '').toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [activeProducts, itemName]);

  const parsedQty = useMemo(() => {
    const n = Number(qty);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }, [qty]);

  const hasSoldInput = soldAmount.trim() !== '' && Number.isFinite(Number(soldAmount)) && Number(soldAmount) >= 0;
  const soldTotalPaisa = hasSoldInput ? rupeesToPaisa(Number(soldAmount)) : 0;

  const costUnitPricePaisa = useMemo(() => {
    if (matchedProduct) return matchedProduct.costPricePaisa;
    if (manualCost.trim() !== '' && Number.isFinite(Number(manualCost)) && Number(manualCost) >= 0) {
      return rupeesToPaisa(Number(manualCost));
    }
    return null;
  }, [matchedProduct, manualCost]);

  const listedUnitPricePaisa = matchedProduct ? matchedProduct.sellPricePaisa : null;

  const liveMetrics = useMemo(
    () =>
      computeNotebookMetrics({
        qty: parsedQty,
        soldTotalPaisa,
        listedUnitPricePaisa,
        costUnitPricePaisa,
      }),
    [parsedQty, soldTotalPaisa, listedUnitPricePaisa, costUnitPricePaisa]
  );

  const handleSelectProduct = (p: ProductDTO) => {
    setItemName(p.name);
    setSelectedProductId(p.id);
    setShowSuggestions(false);
    const currentQty = Number(qty);
    const safeQty = Number.isFinite(currentQty) && currentQty > 0 ? currentQty : 1;
    setSoldAmount(String(paisaToRupeesNumber(Math.round(safeQty * p.sellPricePaisa))));
    setManualCost('');
  };

  const handleQtyChange = (nextRaw: string) => {
    setQty(nextRaw);
    const n = Number(nextRaw);
    if (matchedProduct && Number.isFinite(n) && n > 0) {
      // Only auto-update sold amount if it still matched the old listed total
      const oldListed = Math.round(parsedQty * matchedProduct.sellPricePaisa);
      if (!soldAmount.trim() || rupeesToPaisa(Number(soldAmount)) === oldListed) {
        setSoldAmount(String(paisaToRupeesNumber(Math.round(n * matchedProduct.sellPricePaisa))));
      }
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = itemName.trim();
    if (!cleanName) {
      onNotify(lang === 'ne' ? 'कृपया सामानको नाम लेख्नुहोस्।' : 'Please enter item name.', 'error');
      return;
    }
    if (!hasSoldInput) {
      onNotify(
        lang === 'ne' ? 'कृपया कतिमा बिक्री भयो लेख्नुहोस्।' : 'Please enter the sold amount.',
        'error'
      );
      return;
    }

    const saved = addNotebookEntry({
      shopId: shop.id,
      productId: matchedProduct?.id ?? null,
      productName: matchedProduct?.name ?? cleanName,
      company: matchedProduct?.company ?? '',
      unit: matchedProduct?.unit ?? 'piece',
      qty: parsedQty,
      listedUnitPricePaisa,
      costUnitPricePaisa,
      soldTotalPaisa,
      paymentType,
      note,
      nptDate: todayNpt,
    });

    setItemName('');
    setSelectedProductId(null);
    setQty('1');
    setSoldAmount('');
    setManualCost('');
    setPaymentType('Cash');
    setNote('');
    setShowSuggestions(false);

    const bits = [`${t.notebookSavedToast} ${formatNPR(saved.soldTotalPaisa)}`];
    if (saved.profitPaisa !== null) {
      bits.push(`${saved.profitPaisa >= 0 ? '+' : ''}${formatNPR(saved.profitPaisa)}`);
    }
    if (saved.shortfallPaisa > 0) {
      bits.push(`${t.notebookShortfallLabel}: ${formatNPR(saved.shortfallPaisa)}`);
    }
    onNotify(bits.join(' · '));
  };

  const handleDelete = (id: string) => {
    deleteNotebookEntry(shop.id, id);
    onNotify(t.notebookDeletedToast);
  };

  const paymentLabels: Record<PaymentType, string> = {
    Cash: t.cash,
    eSewa: t.esewa,
    Khalti: t.khalti,
    Udhaar: t.udhaar,
  };

  return (
    <div className="space-y-4">
      {/* Notebook Entry Pad */}
      <form
        onSubmit={handleSave}
        style={NOTEBOOK_PAPER_STYLE}
        className="rounded-3xl border border-amber-900/15 shadow-sm overflow-visible"
      >
        {/* Notebook Spiral / Header Bar */}
        <div className="px-5 py-4 rounded-t-3xl bg-[#14532D] text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <NotebookPen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-extrabold text-base leading-tight truncate">{t.notebookTitle}</h2>
              <p className="text-[11px] text-emerald-100/90 truncate">{t.notebookSubtitle}</p>
            </div>
          </div>
          <span className="text-xs font-mono font-bold tabular-nums px-2.5 py-1 rounded-full bg-white/15 whitespace-nowrap">
            {todayNpt}
          </span>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {/* Item Name with smart product-list autocomplete */}
          <div className="relative">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="nb-item-name"
                className="text-xs font-extrabold uppercase tracking-wider text-[#14532D]"
              >
                {t.notebookItemLabel} *
              </label>
              {matchedProduct ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-[#14532D]">
                  <Sparkles className="w-3 h-3" />
                  {t.notebookMatchedBadge}
                </span>
              ) : (
                itemName.trim().length > 0 && (
                  <span className="text-[11px] font-medium text-[#4B554E]">
                    {t.notebookUnlistedHint}
                  </span>
                )
              )}
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-[#4B554E] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="nb-item-name"
                data-testid="notebook-item-input"
                type="text"
                autoComplete="off"
                value={itemName}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => window.setTimeout(() => setShowSuggestions(false), 160)}
                onChange={(e) => {
                  setItemName(e.target.value);
                  setSelectedProductId(null);
                  setShowSuggestions(true);
                }}
                placeholder={t.notebookItemPlaceholder}
                className="w-full min-h-[50px] pl-10 pr-4 rounded-xl bg-white/95 border border-black/15 text-[15px] font-semibold text-[#111814] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
              />
            </div>

            {/* Smart Autocomplete Dropdown */}
            {showSuggestions && suggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-2xl bg-white border border-black/15 shadow-lg overflow-hidden max-h-64 overflow-y-auto">
                {suggestions.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectProduct(p);
                    }}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-emerald-50 text-left border-b border-black/5 last:border-b-0 transition"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-[#111814] truncate">{p.name}</div>
                      <div className="text-[11px] text-[#4B554E] truncate">
                        {p.company ? `${p.company} · ` : ''}
                        {t.inStock}: {p.stock} {p.unit}
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div className="text-xs font-extrabold text-[#14532D]">
                        {formatNPR(p.sellPricePaisa)}
                      </div>
                      <div className="text-[10px] text-[#4B554E]">
                        Cost: {formatNPR(p.costPricePaisa)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* Matched Product Reference Strip */}
            {matchedProduct && (
              <div className="mt-2 px-3 py-2 rounded-xl bg-emerald-50/90 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                <span className="font-sans font-bold text-[#14532D] truncate">
                  {matchedProduct.name}
                  {matchedProduct.company ? ` (${matchedProduct.company})` : ''}
                </span>
                <div className="flex items-center gap-2.5 text-[#111814]">
                  <span>
                    List: <strong>{formatNPR(matchedProduct.sellPricePaisa)}</strong>
                  </span>
                  <span className="text-[#4B554E]">
                    Cost: {formatNPR(matchedProduct.costPricePaisa)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Qty + Sold Price Row */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5">
              <label
                htmlFor="nb-qty"
                className="block text-xs font-extrabold uppercase tracking-wider text-[#14532D] mb-1.5"
              >
                {t.notebookQtyLabel} {matchedProduct ? `(${matchedProduct.unit})` : ''}
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleQtyChange(String(Math.max(1, Number((parsedQty - 1).toFixed(3)))))}
                  aria-label="Decrease quantity"
                  className="min-h-[50px] min-w-[46px] rounded-xl bg-white border border-black/15 flex items-center justify-center text-[#111814] hover:bg-[#F1F1EC]"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  id="nb-qty"
                  type="number"
                  step="any"
                  min="0.01"
                  value={qty}
                  onChange={(e) => handleQtyChange(e.target.value)}
                  className="w-full min-h-[50px] px-3 rounded-xl bg-white/95 border border-black/15 text-center font-mono font-bold tabular-nums text-base text-[#111814] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
                />
                <button
                  type="button"
                  onClick={() => handleQtyChange(String(Number((parsedQty + 1).toFixed(3))))}
                  aria-label="Increase quantity"
                  className="min-h-[50px] min-w-[46px] rounded-xl bg-white border border-black/15 flex items-center justify-center text-[#111814] hover:bg-[#F1F1EC]"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="sm:col-span-7">
              <label
                htmlFor="nb-sold-amount"
                className="block text-xs font-extrabold uppercase tracking-wider text-[#14532D] mb-1.5"
              >
                {t.notebookSoldPriceLabel} *
              </label>
              <input
                id="nb-sold-amount"
                data-testid="notebook-sold-input"
                type="number"
                step="any"
                min="0"
                value={soldAmount}
                onChange={(e) => setSoldAmount(e.target.value)}
                placeholder={t.notebookSoldPricePlaceholder}
                className="w-full min-h-[50px] px-4 rounded-xl bg-white/95 border border-black/15 font-mono font-extrabold tabular-nums text-lg text-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
              />
            </div>
          </div>

          {/* Optional Manual Cost Price when item is not in the product list */}
          {!matchedProduct && (
            <div>
              <label
                htmlFor="nb-manual-cost"
                className="block text-xs font-semibold text-[#4B554E] mb-1"
              >
                {t.notebookCostOptionalLabel}
              </label>
              <input
                id="nb-manual-cost"
                type="number"
                step="any"
                min="0"
                value={manualCost}
                onChange={(e) => setManualCost(e.target.value)}
                placeholder="e.g. 100"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/95 border border-black/15 font-mono tabular-nums text-sm text-[#111814] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
              />
            </div>
          )}

          {/* Live Profit & Shortfall (Kam Paisa Aaya) Preview Box */}
          {hasSoldInput && (
            <div
              data-testid="notebook-live-calc"
              className="rounded-2xl bg-white/95 border border-emerald-900/15 p-3.5 grid grid-cols-2 sm:grid-cols-3 gap-2.5"
            >
              <div>
                <div className="text-[11px] font-semibold text-[#4B554E]">
                  {t.notebookProfitLabel}
                </div>
                {liveMetrics.profitPaisa !== null ? (
                  <div
                    className={`text-lg font-extrabold font-mono tabular-nums ${
                      liveMetrics.profitPaisa >= 0 ? 'text-[#15803D]' : 'text-[#DC2626]'
                    }`}
                  >
                    {liveMetrics.profitPaisa >= 0 ? '+' : ''}
                    {formatNPR(liveMetrics.profitPaisa)}
                  </div>
                ) : (
                  <div className="text-xs text-[#4B554E] italic mt-1">{t.notebookNoCostHint}</div>
                )}
              </div>

              <div>
                <div className="text-[11px] font-semibold text-[#4B554E]">
                  {liveMetrics.extraPaisa > 0 ? t.notebookExtraLabel : t.notebookShortfallLabel}
                </div>
                {liveMetrics.listedTotalPaisa === null ? (
                  <div className="text-sm font-bold font-mono text-[#4B554E] mt-0.5">—</div>
                ) : liveMetrics.extraPaisa > 0 ? (
                  <div className="text-lg font-extrabold font-mono tabular-nums text-sky-700">
                    +{formatNPR(liveMetrics.extraPaisa)}
                  </div>
                ) : liveMetrics.shortfallPaisa > 0 ? (
                  <div className="text-lg font-extrabold font-mono tabular-nums text-[#B45309]">
                    {formatNPR(liveMetrics.shortfallPaisa)}
                  </div>
                ) : (
                  <div className="text-sm font-bold text-[#15803D] mt-1">
                    {t.notebookExactPriceBadge}
                  </div>
                )}
              </div>

              {liveMetrics.listedTotalPaisa !== null && (
                <div className="col-span-2 sm:col-span-1 sm:text-right border-t sm:border-t-0 pt-2 sm:pt-0 border-black/5">
                  <div className="text-[11px] font-semibold text-[#4B554E]">
                    {t.notebookListedTotalLabel}
                  </div>
                  <div className="text-base font-bold font-mono tabular-nums text-[#111814]">
                    {formatNPR(liveMetrics.listedTotalPaisa)}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Payment Type + Optional Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="text-xs font-semibold text-[#4B554E] mb-1.5">{t.paymentTypeLabel}</div>
              <div className="grid grid-cols-4 gap-1.5">
                {PAYMENT_OPTIONS.map((opt) => {
                  const active = paymentType === opt.type;
                  return (
                    <button
                      key={opt.type}
                      type="button"
                      onClick={() => setPaymentType(opt.type)}
                      className={`min-h-[40px] px-1 rounded-xl border text-xs font-bold transition truncate ${
                        active
                          ? opt.activeClass
                          : 'bg-white text-[#111814] border-black/10 hover:bg-[#F1F1EC]'
                      }`}
                    >
                      {paymentLabels[opt.type]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="nb-note" className="block text-xs font-semibold text-[#4B554E] mb-1.5">
                {t.notebookNoteLabel}
              </label>
              <input
                id="nb-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t.notebookNotePlaceholder}
                className="w-full min-h-[40px] px-3.5 rounded-xl bg-white/95 border border-black/15 text-sm text-[#111814] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
            <p className="text-[11px] text-[#4B554E]">{t.notebookRecordOnlyHint}</p>
            <button
              type="submit"
              data-testid="notebook-save-btn"
              className="min-h-[50px] px-6 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition whitespace-nowrap"
            >
              <NotebookPen className="w-4 h-4" />
              <span>{t.notebookSaveBtn}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Today's Notebook Preview Page */}
      <div className="rounded-3xl border border-amber-900/15 bg-[#FFFEF8] overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-emerald-900/10 bg-amber-50/60 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-extrabold text-sm text-[#111814] flex items-center gap-1.5">
              <BookOpenText className="w-4 h-4 text-[#14532D]" />
              <span>
                {t.notebookTodayRecords} ({todaySummary.entryCount})
              </span>
            </h3>
            {todaySummary.entryCount > 0 && (
              <div className="text-[11px] font-mono tabular-nums text-[#4B554E] flex flex-wrap gap-x-2.5 mt-0.5">
                <span>
                  {t.notebookTotalSold}: <strong className="text-[#111814]">{formatNPR(todaySummary.totalSoldPaisa)}</strong>
                </span>
                {todaySummary.profitKnownCount > 0 && (
                  <span className="text-[#15803D] font-bold">
                    {t.notebookProfitLabel}: {todaySummary.totalProfitPaisa >= 0 ? '+' : ''}
                    {formatNPR(todaySummary.totalProfitPaisa)}
                  </span>
                )}
                {todaySummary.totalShortfallPaisa > 0 && (
                  <span className="text-[#B45309] font-bold">
                    {t.notebookShortfallLabel}: {formatNPR(todaySummary.totalShortfallPaisa)}
                  </span>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenRecords}
            className="min-h-[36px] px-3 rounded-xl bg-white border border-black/10 hover:bg-emerald-50 text-[#14532D] font-bold text-xs flex items-center gap-1 whitespace-nowrap transition"
          >
            <span>{t.notebookViewAllRecords}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {todayEntries.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <p className="text-sm font-bold text-[#111814]">{t.notebookEmptyTitle}</p>
            <p className="text-xs text-[#4B554E] mt-1">{t.notebookEmptySub}</p>
          </div>
        ) : (
          <div>
            {todayEntries.slice(0, 8).map((entry) => (
              <NotebookEntryRow key={entry.id} entry={entry} lang={lang} onDelete={handleDelete} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * Full Sales Notebook Records Viewer (inside HisaabScreen).
 * Shows daily or all-time notebook records with totals for Sold, Profit, and Kam Paisa Aaya (shortfall),
 * search, date filter, delete, and 1-tap WhatsApp summary sharing.
 */
export const SalesNotebookViewer: React.FC<{
  lang: Language;
  shop: ShopDTO;
  onWriteNew: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({ lang, shop, onWriteNew, onNotify }) => {
  const t = getTranslations(lang);
  const todayNpt = getNptDateString();
  const entries = useSalesNotebook(shop.id);

  const [scope, setScope] = useState<'today' | 'date' | 'all'>('today');
  const [selectedDate, setSelectedDate] = useState(todayNpt);
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (scope === 'today' && e.nptDate !== todayNpt) return false;
      if (scope === 'date' && e.nptDate !== selectedDate) return false;
      if (!q) return true;
      return (
        e.productName.toLowerCase().includes(q) ||
        e.company.toLowerCase().includes(q) ||
        e.note.toLowerCase().includes(q) ||
        e.paymentType.toLowerCase().includes(q)
      );
    });
  }, [entries, scope, todayNpt, selectedDate, search]);

  const summary = useMemo(() => summarizeNotebookEntries(filtered), [filtered]);

  const periodLabel =
    scope === 'today'
      ? `${todayNpt} (Today)`
      : scope === 'date'
        ? selectedDate
        : 'All Records';

  const whatsappText = useMemo(
    () => buildNotebookWhatsAppText({ shopName: shop.name, label: periodLabel, entries: filtered }),
    [shop.name, periodLabel, filtered]
  );

  const handleDelete = (id: string) => {
    deleteNotebookEntry(shop.id, id);
    onNotify(t.notebookDeletedToast);
  };

  return (
    <div className="space-y-4">
      {/* Scope & Search Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setScope('today')}
            className={`min-h-[42px] px-4 rounded-xl text-sm font-bold transition whitespace-nowrap ${
              scope === 'today'
                ? 'bg-[#14532D] text-white'
                : 'bg-white border border-black/10 text-[#111814]'
            }`}
          >
            {t.todayBtn}
          </button>
          <button
            type="button"
            onClick={() => setScope('all')}
            className={`min-h-[42px] px-4 rounded-xl text-sm font-bold transition whitespace-nowrap ${
              scope === 'all'
                ? 'bg-[#14532D] text-white'
                : 'bg-white border border-black/10 text-[#111814]'
            }`}
          >
            {t.notebookFilterAll} ({entries.length})
          </button>
          <label
            className={`min-h-[42px] flex items-center rounded-xl px-3 gap-2 text-sm font-semibold border cursor-pointer ${
              scope === 'date'
                ? 'bg-emerald-50 border-[#14532D] text-[#14532D]'
                : 'bg-white border-black/10 text-[#111814]'
            }`}
          >
            <Calendar className="w-4 h-4 shrink-0" />
            <input
              type="date"
              aria-label={t.pickDate}
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) {
                  setSelectedDate(e.target.value);
                  setScope('date');
                }
              }}
              className="bg-transparent text-sm font-mono tabular-nums focus:outline-none"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={onWriteNew}
          className="min-h-[42px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-sm flex items-center gap-1.5 whitespace-nowrap shadow-xs transition"
        >
          <NotebookPen className="w-4 h-4" />
          <span>{t.notebookQuickWriteCta}</span>
        </button>
      </div>

      {/* Totals Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-2xl bg-white border border-black/10 p-3.5">
          <div className="text-[11px] font-semibold text-[#4B554E]">{t.notebookEntriesCount}</div>
          <div
            data-testid="notebook-summary-count"
            className="text-xl font-extrabold font-mono tabular-nums text-[#111814] mt-0.5"
          >
            {summary.entryCount}
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-black/10 p-3.5">
          <div className="text-[11px] font-semibold text-[#4B554E]">{t.notebookTotalSold}</div>
          <div
            data-testid="notebook-summary-sold"
            className="text-xl font-extrabold font-mono tabular-nums text-[#111814] mt-0.5 whitespace-nowrap"
          >
            {formatNPR(summary.totalSoldPaisa)}
          </div>
        </div>
        <div className="rounded-2xl bg-emerald-50/80 border border-emerald-200 p-3.5">
          <div className="text-[11px] font-semibold text-[#14532D]">{t.notebookTotalProfit}</div>
          <div
            data-testid="notebook-summary-profit"
            className={`text-xl font-extrabold font-mono tabular-nums mt-0.5 whitespace-nowrap ${
              summary.totalProfitPaisa >= 0 ? 'text-[#15803D]' : 'text-[#DC2626]'
            }`}
          >
            {summary.profitKnownCount > 0
              ? `${summary.totalProfitPaisa >= 0 ? '+' : ''}${formatNPR(summary.totalProfitPaisa)}`
              : '—'}
          </div>
        </div>
        <div
          className={`rounded-2xl border p-3.5 ${
            summary.totalShortfallPaisa > 0
              ? 'bg-amber-50 border-amber-300'
              : 'bg-white border-black/10'
          }`}
        >
          <div className="text-[11px] font-semibold text-[#92400E]">{t.notebookTotalShortfall}</div>
          <div
            data-testid="notebook-summary-shortfall"
            className={`text-xl font-extrabold font-mono tabular-nums mt-0.5 whitespace-nowrap ${
              summary.totalShortfallPaisa > 0 ? 'text-[#B45309]' : 'text-[#111814]'
            }`}
          >
            {formatNPR(summary.totalShortfallPaisa)}
          </div>
        </div>
      </div>

      {/* Search + WhatsApp Share */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#4B554E] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.notebookSearchPlaceholder}
            className="w-full min-h-[46px] pl-10 pr-4 rounded-xl bg-white border border-black/15 text-sm text-[#111814] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
          />
        </div>

        {filtered.length > 0 && (
          <a
            href={buildWhatsAppUrl(null, whatsappText)}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[46px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-sm flex items-center justify-center gap-2 whitespace-nowrap transition"
          >
            <MessageCircle className="w-4 h-4" />
            <span>{t.notebookShareWhatsApp}</span>
          </a>
        )}
      </div>

      {/* Notebook Ledger Page */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<BookOpenText className="w-7 h-7" />}
          title={t.notebookEmptyTitle}
          subtitle={t.notebookEmptySub}
          actionLabel={t.notebookQuickWriteCta}
          onAction={onWriteNew}
        />
      ) : (
        <div
          style={NOTEBOOK_PAPER_STYLE}
          className="rounded-3xl border border-amber-900/20 shadow-sm overflow-hidden"
        >
          <div className="px-4 py-3 bg-[#14532D] text-white flex items-center justify-between gap-2 text-xs font-bold">
            <span className="flex items-center gap-1.5">
              <BookOpenText className="w-4 h-4" />
              {t.notebookAllRecords} · {periodLabel}
            </span>
            <span className="font-mono tabular-nums">
              {summary.entryCount} {t.itemsCountUnit}
            </span>
          </div>
          <div>
            {filtered.map((entry) => (
              <NotebookEntryRow
                key={entry.id}
                entry={entry}
                lang={lang}
                showDate={scope === 'all'}
                onDelete={handleDelete}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
