import React, { useMemo, useState } from 'react';
import { Minus, Package, Plus, Search, ShoppingCart, Trash2 } from 'lucide-react';
import type { BillRecordType, Language, PaymentType, UserRole } from '../lib/businessRules';
import type { BillDTO, ProductDTO, ShopDTO } from '../lib/api';
import { getTranslations } from '../lib/i18n';
import {
  computeCashChangePaisa,
  formatNPR,
  getQuickCashAmounts,
  paisaToRupeesNumber,
  rupeesToPaisa,
} from '../lib/money';
import { syncEngine } from '../lib/syncEngine';
import { BottomSheet, EmptyState, LoadingSkeleton, ProductThumb } from '../components/ui';
import { BillModal } from './BillModal';

interface CartEntry {
  product: ProductDTO;
  qty: number;
  customRatePaisa?: number;
  rateDraft?: string;
}

export const SellScreen: React.FC<{
  lang: Language;
  shop: ShopDTO;
  userRole: UserRole;
  products: ProductDTO[];
  loading: boolean;
  onGoToStock: () => void;
  onSaleCompleted: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({ lang, shop, userRole, products, loading, onGoToStock, onSaleCompleted, onNotify }) => {
  const t = getTranslations(lang);
  const [search, setSearch] = useState('');
  const [selectedCompany, setSelectedCompany] = useState<string>('ALL');
  const [cart, setCart] = useState<Record<number, CartEntry>>({});
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [paymentType, setPaymentType] = useState<PaymentType>('Cash');
  const [cashReceived, setCashReceived] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [saving, setSaving] = useState(false);
  const [createdBill, setCreatedBill] = useState<BillDTO | null>(null);
  const [lastCashSummary, setLastCashSummary] = useState<{
    receivedPaisa: number;
    changePaisa: number;
  } | null>(null);

  const companies = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of products) {
      const c = (p.company || '').trim();
      if (c && !map.has(c.toLowerCase())) {
        map.set(c.toLowerCase(), c);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (
        selectedCompany !== 'ALL' &&
        (p.company || '').trim().toLowerCase() !== selectedCompany.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.company || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, selectedCompany]);

  const cartList = useMemo(() => Object.values(cart), [cart]);

  const cartTotalCount = useMemo(
    () => cartList.reduce((acc, item) => acc + item.qty, 0),
    [cartList]
  );

  const cartStandardTotalPaisa = useMemo(
    () => cartList.reduce((acc, item) => acc + Math.round(item.qty * item.product.sellPricePaisa), 0),
    [cartList]
  );

  const cartTotalPaisa = useMemo(
    () =>
      cartList.reduce(
        (acc, item) =>
          acc + Math.round(item.qty * (item.customRatePaisa ?? item.product.sellPricePaisa)),
        0
      ),
    [cartList]
  );

  const cartDiscountPaisa = Math.max(0, cartStandardTotalPaisa - cartTotalPaisa);
  const cashCalc = useMemo(
    () => computeCashChangePaisa(cartTotalPaisa, cashReceived),
    [cartTotalPaisa, cashReceived]
  );
  const quickCashAmounts = useMemo(
    () => getQuickCashAmounts(cartTotalPaisa),
    [cartTotalPaisa]
  );

  const setProductQty = (product: ProductDTO, nextQty: number) => {
    if (nextQty <= 0) {
      setCart((prev) => {
        const copy = { ...prev };
        delete copy[product.id];
        return copy;
      });
      return;
    }

    if (nextQty > product.stock) {
      onNotify(
        `Only ${product.stock} ${product.unit} available for ${product.name}.`,
        'error'
      );
      return;
    }

    setCart((prev) => {
      const existing = prev[product.id];
      return {
        ...prev,
        [product.id]: {
          product,
          qty: Number(nextQty.toFixed(3)),
          customRatePaisa: existing?.customRatePaisa,
          rateDraft: existing?.rateDraft,
        },
      };
    });
  };

  const setProductRateDraft = (productId: number, raw: string) => {
    setCart((prev) => {
      const existing = prev[productId];
      if (!existing) return prev;
      const trimmed = raw.trim();
      if (!trimmed) {
        return {
          ...prev,
          [productId]: {
            ...existing,
            customRatePaisa: undefined,
            rateDraft: '',
          },
        };
      }
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed) || parsed < 0) {
        return {
          ...prev,
          [productId]: { ...existing, rateDraft: raw },
        };
      }
      const nextPaisa = rupeesToPaisa(parsed);
      return {
        ...prev,
        [productId]: {
          ...existing,
          customRatePaisa: nextPaisa === existing.product.sellPricePaisa ? undefined : nextPaisa,
          rateDraft: raw,
        },
      };
    });
  };

  const handleRateBlur = (productId: number) => {
    setCart((prev) => {
      const existing = prev[productId];
      if (!existing) return prev;
      const draft = (existing.rateDraft ?? '').trim();
      if (!draft || !Number.isFinite(Number(draft)) || Number(draft) < 0) {
        return {
          ...prev,
          [productId]: {
            ...existing,
            customRatePaisa: undefined,
            rateDraft: undefined,
          },
        };
      }
      const effectivePaisa = existing.customRatePaisa ?? existing.product.sellPricePaisa;
      return {
        ...prev,
        [productId]: {
          ...existing,
          rateDraft: String(paisaToRupeesNumber(effectivePaisa)),
        },
      };
    });
  };

  const submitSale = async (recordType: BillRecordType) => {
    if (cartList.length === 0 || saving) return;

    if (paymentType === 'Udhaar') {
      if (!customerName.trim() || !customerMobile.trim()) {
        onNotify('Customer name and 10-digit mobile are required for Udhaar.', 'error');
        return;
      }
    }

    setSaving(true);
    try {
      const bill = await syncEngine.createBillOfflineFirst({
        items: cartList.map((c) => ({
          productId: c.product.id,
          qty: c.qty,
          ...(c.customRatePaisa !== undefined ? { ratePaisa: c.customRatePaisa } : {}),
        })),
        paymentType,
        recordType,
        customerName: customerName.trim(),
        customerMobile: customerMobile.trim(),
      });
      const nextCashSummary =
        paymentType === 'Cash' && cashCalc.hasInput && cashCalc.shortPaisa === 0
          ? { receivedPaisa: cashCalc.receivedPaisa, changePaisa: cashCalc.changePaisa }
          : null;
      setCart({});
      setCustomerName('');
      setCustomerMobile('');
      setCashReceived('');
      setPaymentType('Cash');
      setCheckoutOpen(false);
      if (recordType === 'bill') {
        setLastCashSummary(nextCashSummary);
        setCreatedBill(bill);
        onNotify(`Bill #${bill.billNo} saved!`);
      } else {
        setLastCashSummary(null);
        onNotify(`${t.recordSavedToast} (#${bill.billNo})`);
      }
      onSaleCompleted();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save bill.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitSale('bill');
  };

  const paymentOptions: Array<{
    type: PaymentType;
    label: string;
    activeClass: string;
  }> = [
    {
      type: 'Cash',
      label: t.cash,
      activeClass: 'bg-[#14532D] text-white border-[#14532D]',
    },
    {
      type: 'eSewa',
      label: t.esewa,
      activeClass: 'bg-[#60BB46] text-white border-[#60BB46]',
    },
    {
      type: 'Khalti',
      label: t.khalti,
      activeClass: 'bg-[#5C2D91] text-white border-[#5C2D91]',
    },
    {
      type: 'Udhaar',
      label: t.udhaar,
      activeClass: 'bg-[#B45309] text-white border-[#B45309]',
    },
  ];

  if (loading && products.length === 0) {
    return <LoadingSkeleton rows={6} />;
  }

  return (
    <div className={cartList.length > 0 ? 'pb-24' : ''}>
      {/* Sticky Search + Company Filter Header */}
      <div className="sticky top-0 z-20 bg-[#F7F7F4]/95 backdrop-blur-sm pb-3 pt-1 space-y-2.5">
        <div className="relative">
          <Search className="w-5 h-5 text-[#4B554E] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label={t.searchProductsSkuCompany}
            placeholder={t.searchProductsSkuCompany}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full min-h-[48px] pl-11 pr-4 rounded-2xl bg-white border border-black/15 text-[15px] text-[#111814] shadow-xs focus:outline-none focus:ring-2 focus:ring-[#14532D]"
          />
        </div>

        {companies.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedCompany('ALL')}
              className={`min-h-[36px] px-3 rounded-xl text-xs font-bold whitespace-nowrap border transition ${
                selectedCompany === 'ALL'
                  ? 'bg-[#14532D] text-white border-[#14532D]'
                  : 'bg-white text-[#4B554E] border-black/10 hover:bg-[#F1F1EC]'
              }`}
            >
              {t.allCompanies}
            </button>
            {companies.map((company) => {
              const active = selectedCompany.toLowerCase() === company.toLowerCase();
              return (
                <button
                  key={company}
                  type="button"
                  onClick={() => setSelectedCompany(company)}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-bold whitespace-nowrap border transition ${
                    active
                      ? 'bg-[#14532D] text-white border-[#14532D]'
                      : 'bg-white text-[#111814] border-black/10 hover:bg-[#F1F1EC]'
                  }`}
                >
                  {company}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Product Grid */}
      {filteredProducts.length === 0 ? (
        <EmptyState
          icon={<Package className="w-7 h-7" />}
          title={t.noProductsYet}
          subtitle={t.noProductsSub}
          actionLabel={userRole === 'owner' ? t.addFirstProduct : undefined}
          onAction={userRole === 'owner' ? onGoToStock : undefined}
        />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {filteredProducts.map((product) => {
            const inCart = cart[product.id];
            const outOfStock = product.stock <= 0;

            return (
              <div
                key={product.id}
                className={`rounded-2xl bg-white border p-3 flex flex-col justify-between transition ${
                  inCart ? 'border-[#14532D] ring-2 ring-[#14532D]/20' : 'border-black/10'
                } ${outOfStock ? 'opacity-65' : ''}`}
              >
                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={() => setProductQty(product, (inCart?.qty ?? 0) + 1)}
                  className="text-left focus:outline-none group"
                >
                  <ProductThumb
                    src={product.photo}
                    alt={product.name}
                    className="w-full h-24 sm:h-28 mb-2.5"
                  />
                  <div className="font-bold text-sm text-[#111814] leading-snug line-clamp-2 min-h-[2.5rem]">
                    {product.name}
                  </div>
                  {(product.company || product.sku) && (
                    <div className="mt-0.5 text-[11px] font-semibold text-[#4B554E] truncate font-mono">
                      {[product.company, product.sku].filter(Boolean).join(' · ')}
                    </div>
                  )}
                  <div className="mt-1.5 flex items-baseline justify-between gap-1">
                    <span className="font-extrabold font-mono tabular-nums text-base text-[#14532D]">
                      {formatNPR(product.sellPricePaisa)}
                    </span>
                    <span className="text-[11px] text-[#4B554E] font-medium">/{product.unit}</span>
                  </div>
                  <div
                    className={`mt-1 text-xs font-semibold tabular-nums ${
                      outOfStock || product.isLowStock ? 'text-[#DC2626]' : 'text-[#4B554E]'
                    }`}
                  >
                    {outOfStock
                      ? t.outOfStock
                      : `${t.inStock}: ${product.stock} ${product.unit}`}
                  </div>
                </button>

                {/* Quantity Stepper or Add CTA */}
                <div className="mt-3">
                  {inCart ? (
                    <div className="flex items-center justify-between gap-1 bg-[#F1F1EC] rounded-xl p-1">
                      <button
                        type="button"
                        aria-label={`Decrease ${product.name}`}
                        onClick={() => setProductQty(product, inCart.qty - 1)}
                        className="min-w-[40px] min-h-[40px] rounded-lg bg-white border border-black/10 flex items-center justify-center text-[#111814] active:scale-95"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="font-extrabold font-mono tabular-nums text-sm text-[#111814] px-1">
                        {inCart.qty}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase ${product.name}`}
                        onClick={() => setProductQty(product, inCart.qty + 1)}
                        className="min-w-[40px] min-h-[40px] rounded-lg bg-[#14532D] text-white flex items-center justify-center active:scale-95"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={outOfStock}
                      onClick={() => setProductQty(product, 1)}
                      className="w-full min-h-[44px] rounded-xl bg-[#F1F1EC] hover:bg-emerald-50 disabled:opacity-50 text-[#14532D] font-bold text-sm flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{t.addToCart}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Sticky Thumb-Zone Cart Summary Bar */}
      {cartList.length > 0 && (
        <div className="fixed bottom-[70px] lg:bottom-4 left-0 right-0 lg:left-[260px] z-30 px-3 sm:px-6 pointer-events-none">
          <div className="max-w-3xl mx-auto pointer-events-auto rounded-2xl bg-[#14532D] text-white shadow-xl border border-white/10 p-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 pl-1">
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <ShoppingCart className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-emerald-100 font-medium tabular-nums">
                  {cartTotalCount} {t.itemsSelected}
                </div>
                <div
                  data-testid="sell-cart-total"
                  className="text-lg font-extrabold font-mono tabular-nums leading-tight"
                >
                  {formatNPR(cartTotalPaisa)}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                aria-label={t.clearCart}
                onClick={() => setCart({})}
                className="min-h-[48px] min-w-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCheckoutOpen(true)}
                className="min-h-[48px] px-5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#111814] font-extrabold text-sm whitespace-nowrap active:scale-[0.98] transition"
              >
                {t.viewCartBill}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Checkout Bottom Sheet */}
      <BottomSheet
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        title={t.checkoutTitle}
      >
        <form onSubmit={handleCheckout} className="space-y-5">
          {/* Cart Items Review */}
          <div className="divide-y divide-neutral-200 max-h-60 overflow-y-auto pr-1">
            {cartList.map((entry) => {
              const effectiveRatePaisa = entry.customRatePaisa ?? entry.product.sellPricePaisa;
              const defaultRateRupees = paisaToRupeesNumber(entry.product.sellPricePaisa);
              const lineAmountPaisa = Math.round(entry.qty * effectiveRatePaisa);
              const lineDiscountPaisa = Math.round(
                entry.qty * (entry.product.sellPricePaisa - effectiveRatePaisa)
              );

              return (
                <div key={entry.product.id} className="py-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-[#111814] truncate">
                        {entry.product.name}
                      </div>
                      <div className="text-xs text-[#4B554E] font-mono tabular-nums flex flex-wrap items-center gap-1.5 mt-0.5">
                        {lineDiscountPaisa > 0 && (
                          <span className="line-through text-neutral-400">
                            {formatNPR(entry.product.sellPricePaisa)}
                          </span>
                        )}
                        <span>
                          {formatNPR(effectiveRatePaisa)} x {entry.qty} {entry.product.unit}
                        </span>
                        {lineDiscountPaisa > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-[#14532D] font-bold text-[11px]">
                            -{formatNPR(lineDiscountPaisa)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right font-extrabold font-mono tabular-nums text-sm text-[#111814] shrink-0">
                      {formatNPR(lineAmountPaisa)}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <label
                        htmlFor={`checkout-price-${entry.product.id}`}
                        className="text-xs font-semibold text-[#4B554E] whitespace-nowrap"
                      >
                        {t.priceInputLabel}
                      </label>
                      <input
                        id={`checkout-price-${entry.product.id}`}
                        data-testid={`checkout-price-${entry.product.id}`}
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        placeholder={String(defaultRateRupees)}
                        value={entry.rateDraft ?? String(defaultRateRupees)}
                        onChange={(e) => setProductRateDraft(entry.product.id, e.target.value)}
                        onBlur={() => handleRateBlur(entry.product.id)}
                        className="w-24 min-h-[40px] px-2.5 rounded-lg bg-[#F7F7F4] border border-black/15 font-mono tabular-nums text-sm font-bold text-[#111814] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
                      />
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-label={`Remove one ${entry.product.name}`}
                        onClick={() => setProductQty(entry.product, entry.qty - 1)}
                        className="min-w-[40px] min-h-[40px] rounded-lg bg-[#F1F1EC] flex items-center justify-center"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="w-8 text-center font-mono tabular-nums font-bold text-sm">
                        {entry.qty}
                      </span>
                      <button
                        type="button"
                        aria-label={`Add one ${entry.product.name}`}
                        onClick={() => setProductQty(entry.product, entry.qty + 1)}
                        className="min-w-[40px] min-h-[40px] rounded-lg bg-[#F1F1EC] flex items-center justify-center"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Payment Type Selector */}
          <div>
            <div className="text-sm font-bold text-[#111814] mb-2">{t.paymentTypeLabel}</div>
            <div className="grid grid-cols-2 gap-2.5">
              {paymentOptions.map((opt) => {
                const active = paymentType === opt.type;
                return (
                  <button
                    key={opt.type}
                    type="button"
                    onClick={() => setPaymentType(opt.type)}
                    className={`min-h-[52px] px-3 rounded-xl border-2 font-bold text-sm transition active:scale-[0.98] ${
                      active
                        ? opt.activeClass
                        : 'bg-[#F7F7F4] border-black/10 text-[#111814] hover:bg-neutral-200/70'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Customer Name & Mobile */}
          <div className="space-y-3 pt-1">
            <div
              className={`text-xs font-bold ${
                paymentType === 'Udhaar' ? 'text-[#B45309]' : 'text-[#4B554E]'
              }`}
            >
              {paymentType === 'Udhaar' ? t.customerDetailsRequired : t.customerDetailsOptional}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="sell-cust-name" className="sr-only">
                  {t.customerName}
                </label>
                <input
                  id="sell-cust-name"
                  type="text"
                  required={paymentType === 'Udhaar'}
                  placeholder={t.customerName}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] text-[#111814] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
                />
              </div>
              <div>
                <label htmlFor="sell-cust-mobile" className="sr-only">
                  {t.customerMobile}
                </label>
                <input
                  id="sell-cust-mobile"
                  type="tel"
                  inputMode="tel"
                  required={paymentType === 'Udhaar'}
                  placeholder={t.customerMobile}
                  value={customerMobile}
                  onChange={(e) => setCustomerMobile(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] font-mono tabular-nums text-[#111814] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
                />
              </div>
            </div>
          </div>

          {/* Total + Save CTA */}
          <div className="pt-2 border-t border-neutral-200 space-y-3">
            {cartDiscountPaisa > 0 && (
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold text-[#14532D]">{t.discountLabel}</span>
                <span className="font-bold font-mono tabular-nums text-[#14532D]">
                  -{formatNPR(cartDiscountPaisa)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="font-bold text-base text-[#4B554E]">{t.totalLabel}</span>
              <span
                data-testid="checkout-total"
                className="text-2xl font-extrabold font-mono tabular-nums text-[#14532D]"
              >
                {formatNPR(cartTotalPaisa)}
              </span>
            </div>

            {paymentType === 'Cash' && (
              <div className="p-3.5 rounded-2xl bg-[#F7F7F4] border border-black/10 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="sell-cash-received"
                    className="text-xs sm:text-sm font-bold text-[#111814]"
                  >
                    {t.cashReceivedLabel}
                  </label>
                  {cashReceived && (
                    <button
                      type="button"
                      onClick={() => setCashReceived('')}
                      className="text-xs font-semibold text-[#4B554E] hover:text-[#111814]"
                    >
                      {t.close}
                    </button>
                  )}
                </div>

                <input
                  id="sell-cash-received"
                  data-testid="sell-cash-received"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  placeholder={t.cashReceivedPlaceholder}
                  value={cashReceived}
                  onChange={(e) => setCashReceived(e.target.value)}
                  className="w-full min-h-[50px] px-3.5 rounded-xl bg-white border border-black/15 text-lg font-extrabold font-mono tabular-nums text-[#111814] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
                />

                {quickCashAmounts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {quickCashAmounts.map((amt, idx) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setCashReceived(String(amt))}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-bold font-mono tabular-nums border transition ${
                          Number(cashReceived) === amt
                            ? 'bg-[#14532D] text-white border-[#14532D]'
                            : 'bg-white text-[#111814] border-black/10 hover:bg-emerald-50'
                        }`}
                      >
                        {idx === 0 ? `${t.exactAmountLabel} (${amt})` : `Rs. ${amt}`}
                      </button>
                    ))}
                  </div>
                )}

                {cashCalc.hasInput && (
                  <div
                    data-testid="sell-cash-result"
                    className={`rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 border ${
                      cashCalc.shortPaisa > 0
                        ? 'bg-red-50 border-red-200 text-[#DC2626]'
                        : 'bg-emerald-50 border-emerald-200 text-[#14532D]'
                    }`}
                  >
                    <span className="text-xs sm:text-sm font-bold">
                      {cashCalc.shortPaisa > 0 ? t.remainingShortLabel : t.changeToReturnLabel}
                    </span>
                    <span className="text-xl font-extrabold font-mono tabular-nums">
                      {formatNPR(
                        cashCalc.shortPaisa > 0 ? cashCalc.shortPaisa : cashCalc.changePaisa
                      )}
                    </span>
                  </div>
                )}
              </div>
            )}
            <button
              type="submit"
              data-testid="save-and-receipt-btn"
              disabled={saving}
              className="w-full min-h-[54px] rounded-xl bg-[#14532D] hover:bg-[#0F4022] disabled:opacity-60 text-white font-extrabold text-base shadow-sm active:scale-[0.99] transition"
            >
              {saving ? t.creatingBill : t.saveAndReceipt}
            </button>
            <button
              type="button"
              data-testid="save-as-record-btn"
              disabled={saving}
              onClick={() => void submitSale('record')}
              className="w-full min-h-[48px] rounded-xl bg-[#F1F1EC] hover:bg-emerald-50 disabled:opacity-60 border border-[#14532D]/25 text-[#14532D] font-bold text-sm active:scale-[0.99] transition"
            >
              {t.saveAsRecord}
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Created Bill Modal */}
      <BillModal
        open={Boolean(createdBill)}
        onClose={() => {
          setCreatedBill(null);
          setLastCashSummary(null);
        }}
        bill={createdBill}
        cashSummary={lastCashSummary}
        shop={shop}
        userRole={userRole}
        lang={lang}
        onNewBill={() => {
          setCreatedBill(null);
          setLastCashSummary(null);
          setCart({});
        }}
        onBillCancelled={(updated) => {
          setCreatedBill(updated);
          onSaleCompleted();
        }}
        onNotify={onNotify}
      />
    </div>
  );
};
