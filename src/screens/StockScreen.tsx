import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Edit3,
  Package,
  PackagePlus,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  formatUnitOptionLabel,
  generateProductSku,
  normalizeSku,
  PRODUCT_UNITS,
  type Language,
  type ProductUnit,
} from '../lib/businessRules';
import { api, type ProductDTO } from '../lib/api';
import { updateCloudProduct } from '../lib/cloudBackend';
import { getTranslations } from '../lib/i18n';
import { compressImageFile } from '../lib/imageCompress';
import { formatNPR, paisaToRupeesNumber, rupeesToPaisa } from '../lib/money';
import { syncEngine } from '../lib/syncEngine';
import { BottomSheet, EmptyState, LoadingSkeleton, ProductThumb } from '../components/ui';

const PRESET_COMPANIES = ['Dabur', 'Himalaya', 'Emami', 'ORYIZON', 'Local'];

export const StockScreen: React.FC<{
  lang: Language;
  products: ProductDTO[];
  loading: boolean;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({ lang, products, loading, onRefresh, onNotify }) => {
  const t = getTranslations(lang);
  const [search, setSearch] = useState('');
  const [selectedCompany, setSelectedCompany] = useState<string>('ALL');

  // Product Add/Edit Sheet
  const [productSheetOpen, setProductSheetOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductDTO | null>(null);
  const [pName, setPName] = useState('');
  const [pCompany, setPCompany] = useState('');
  const [pSku, setPSku] = useState('');
  const [pCost, setPCost] = useState('');
  const [pSell, setPSell] = useState('');
  const [pStock, setPStock] = useState('');
  const [pLimit, setPLimit] = useState('5');
  const [pUnit, setPUnit] = useState<ProductUnit>('piece');
  const [pPhoto, setPPhoto] = useState<string | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);

  // Purchase Entry Sheet (Maal Aaya)
  const [purchaseTarget, setPurchaseTarget] = useState<ProductDTO | null>(null);
  const [supName, setSupName] = useState('');
  const [purQty, setPurQty] = useState('');
  const [purCost, setPurCost] = useState('');
  const [savingPurchase, setSavingPurchase] = useState(false);

  const activeProducts = useMemo(() => products.filter((p) => p.isActive !== false), [products]);

  const lowStockCount = useMemo(
    () => activeProducts.filter((p) => p.isLowStock || p.stock <= 0 || p.stock <= p.lowStockLimit).length,
    [activeProducts]
  );

  const companyCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of activeProducts) {
      const c = (p.company || '').trim().toLowerCase();
      if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    return counts;
  }, [activeProducts]);

  const companies = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of activeProducts) {
      const c = (p.company || '').trim();
      if (c && !map.has(c.toLowerCase())) {
        map.set(c.toLowerCase(), c);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [activeProducts]);

  const suggestedCompanies = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of [...companies, ...PRESET_COMPANIES]) {
      const trimmed = c.trim();
      if (trimmed && !map.has(trimmed.toLowerCase())) {
        map.set(trimmed.toLowerCase(), trimmed);
      }
    }
    return Array.from(map.values());
  }, [companies]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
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
  }, [activeProducts, search, selectedCompany]);

  const openAddSheet = () => {
    setEditingProduct(null);
    setPName('');
    setPCompany(selectedCompany !== 'ALL' ? selectedCompany : '');
    setPSku('');
    setPCost('');
    setPSell('');
    setPStock('10');
    setPLimit('5');
    setPUnit('piece');
    setPPhoto(null);
    setConfirmDeactivate(false);
    setProductSheetOpen(true);
  };

  const openEditSheet = (p: ProductDTO) => {
    setEditingProduct(p);
    setPName(p.name);
    setPCompany(p.company || '');
    setPSku(p.sku || '');
    setPCost(String(paisaToRupeesNumber(p.costPricePaisa)));
    setPSell(String(paisaToRupeesNumber(p.sellPricePaisa)));
    setPStock(String(p.stock));
    setPLimit(String(p.lowStockLimit));
    setPUnit(p.unit);
    setPPhoto(p.photo);
    setConfirmDeactivate(false);
    setProductSheetOpen(true);
  };

  const openPurchaseSheet = (p: ProductDTO) => {
    setPurchaseTarget(p);
    setSupName('');
    setPurQty('');
    setPurCost(String(paisaToRupeesNumber(p.costPricePaisa)));
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setPPhoto(compressed);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not process photo.', 'error');
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProduct(true);
    try {
      if (editingProduct) {
        const cloudCtx = syncEngine.getCloudContext();
        const isDemo = syncEngine.isLocalDemoMode();
        if (!isDemo && (!navigator.onLine || editingProduct.id < 0)) {
          onNotify('Reconnect to internet to edit existing product details.', 'error');
          return;
        }
        const skuClean = pSku.trim() ? normalizeSku(pSku) : editingProduct.sku;
        const costP = rupeesToPaisa(Number(pCost));
        const sellP = rupeesToPaisa(Number(pSell));
        const limitNum = Number(pLimit);
        if (isDemo) {
          await syncEngine.updateLocalProductDirect({
            ...editingProduct,
            name: pName.trim(),
            company: pCompany.trim(),
            sku: skuClean,
            costPricePaisa: costP,
            sellPricePaisa: sellP,
            lowStockLimit: limitNum,
            isLowStock: editingProduct.stock <= limitNum,
            unit: pUnit,
            photo: pPhoto,
            updatedAt: new Date().toISOString(),
          });
        } else if (cloudCtx) {
          await updateCloudProduct(cloudCtx.shopDocId, cloudCtx.ownerUid, editingProduct.id, {
            name: pName.trim(),
            company: pCompany.trim(),
            sku: skuClean,
            costPrice: Number(pCost),
            sellPrice: Number(pSell),
            lowStockLimit: limitNum,
            unit: pUnit,
          });
          await syncEngine.updateLocalProductDirect({
            ...editingProduct,
            name: pName.trim(),
            company: pCompany.trim(),
            sku: skuClean,
            costPricePaisa: costP,
            sellPricePaisa: sellP,
            lowStockLimit: limitNum,
            isLowStock: editingProduct.stock <= limitNum,
            unit: pUnit,
            photo: pPhoto,
            updatedAt: new Date().toISOString(),
          });
        } else {
          await api.updateProduct(editingProduct.id, {
            name: pName.trim(),
            company: pCompany.trim(),
            sku: pSku.trim() ? normalizeSku(pSku) : '',
            costPrice: Number(pCost),
            sellPrice: Number(pSell),
            lowStockLimit: limitNum,
            unit: pUnit,
            photo: pPhoto,
          });
          onRefresh();
        }
        onNotify('Product updated.');
      } else {
        await syncEngine.createProductOfflineFirst({
          name: pName.trim(),
          company: pCompany.trim(),
          sku: pSku.trim() ? normalizeSku(pSku) : undefined,
          costPrice: Number(pCost),
          sellPrice: Number(pSell),
          stock: Number(pStock || 0),
          lowStockLimit: Number(pLimit || 5),
          unit: pUnit,
          photo: pPhoto,
        });
        onNotify('New product added.');
      }
      setProductSheetOpen(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save product.', 'error');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeactivate = async () => {
    if (!editingProduct) return;
    const cloudCtx = syncEngine.getCloudContext();
    const isDemo = syncEngine.isLocalDemoMode();
    if (!isDemo && editingProduct.id < 0) {
      setSavingProduct(true);
      try {
        await syncEngine.removePendingProductOffline(editingProduct.id);
        setProductSheetOpen(false);
        onNotify('Product deleted.');
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Could not delete product.', 'error');
      } finally {
        setSavingProduct(false);
      }
      return;
    }
    if (!isDemo && !navigator.onLine) {
      onNotify('Reconnect to internet to delete this product.', 'error');
      return;
    }
    setSavingProduct(true);
    try {
      if (isDemo) {
        await syncEngine.updateLocalProductDirect({ ...editingProduct, isActive: false });
      } else if (cloudCtx) {
        await updateCloudProduct(cloudCtx.shopDocId, cloudCtx.ownerUid, editingProduct.id, {
          isActive: false,
        });
        await syncEngine.updateLocalProductDirect({ ...editingProduct, isActive: false });
      } else {
        await api.deactivateProduct(editingProduct.id);
        onRefresh();
      }
      setProductSheetOpen(false);
      onNotify('Product deleted.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete product.', 'error');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!purchaseTarget) return;
    setSavingPurchase(true);
    try {
      await syncEngine.recordPurchaseOfflineFirst(purchaseTarget.id, {
        supplierName: supName.trim(),
        qty: Number(purQty),
        costPrice: Number(purCost),
      });
      setPurchaseTarget(null);
      onNotify('Stock added successfully.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not record purchase.', 'error');
    } finally {
      setSavingPurchase(false);
    }
  };

  if (loading && products.length === 0) {
    return <LoadingSkeleton rows={6} />;
  }

  return (
    <div className="space-y-4">
      {/* Header + Add CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-xl font-extrabold text-[#111814]">{t.stockTitle}</h1>
          <span
            data-testid="stock-header-count"
            className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-[#14532D] font-extrabold font-mono tabular-nums text-xs border border-emerald-200"
          >
            {activeProducts.length} {t.itemsCountUnit}
          </span>
        </div>
        <button
          type="button"
          onClick={openAddSheet}
          className="min-h-[48px] px-5 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition whitespace-nowrap"
        >
          <Plus className="w-5 h-5" />
          <span>{t.addProduct}</span>
        </button>
      </div>

      {/* Product Count Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        <div className="rounded-2xl bg-white border border-black/10 px-4 py-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold text-[#4B554E]">{t.totalListedProducts}</div>
            <div
              data-testid="stock-total-count"
              className="text-2xl font-extrabold font-mono tabular-nums text-[#14532D] leading-tight mt-0.5"
            >
              {activeProducts.length}
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#14532D] flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
        </div>

        <div
          className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-2 ${
            lowStockCount > 0
              ? 'bg-red-50/70 border-red-200'
              : 'bg-white border-black/10'
          }`}
        >
          <div>
            <div className="text-[11px] font-semibold text-[#4B554E]">{t.lowStockCountLabel}</div>
            <div
              data-testid="stock-low-count"
              className={`text-2xl font-extrabold font-mono tabular-nums leading-tight mt-0.5 ${
                lowStockCount > 0 ? 'text-[#DC2626]' : 'text-[#15803D]'
              }`}
            >
              {lowStockCount}
            </div>
          </div>
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              lowStockCount > 0 ? 'bg-red-100 text-[#DC2626]' : 'bg-emerald-50 text-[#15803D]'
            }`}
          >
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        <div className="col-span-2 sm:col-span-1 rounded-2xl bg-white border border-black/10 px-4 py-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold text-[#4B554E]">{t.showingCountOf}</div>
            <div
              data-testid="stock-filtered-count"
              className="text-2xl font-extrabold font-mono tabular-nums text-[#111814] leading-tight mt-0.5"
            >
              {filtered.length}
              <span className="text-sm font-semibold text-[#4B554E]"> / {activeProducts.length}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Search & Company Filter */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="w-5 h-5 text-[#4B554E] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label={t.searchProductsSkuCompany}
            placeholder={t.searchProductsSkuCompany}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full min-h-[48px] pl-11 pr-4 rounded-2xl bg-white border border-black/15 text-[15px] text-[#111814] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
          />
        </div>

        {companies.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCompany('ALL')}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap border transition ${
                selectedCompany === 'ALL'
                  ? 'bg-[#14532D] text-white border-[#14532D]'
                  : 'bg-white text-[#4B554E] border-black/10 hover:bg-[#F1F1EC]'
              }`}
            >
              {t.allCompanies} ({activeProducts.length})
            </button>
            {companies.map((company) => {
              const active = selectedCompany.toLowerCase() === company.toLowerCase();
              const count = companyCounts.get(company.toLowerCase()) ?? 0;
              return (
                <button
                  key={company}
                  type="button"
                  onClick={() => setSelectedCompany(company)}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap border transition ${
                    active
                      ? 'bg-[#14532D] text-white border-[#14532D]'
                      : 'bg-white text-[#111814] border-black/10 hover:bg-[#F1F1EC]'
                  }`}
                >
                  {company} ({count})
                </button>
              );
            })}
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Package className="w-7 h-7" />}
          title={t.noProductsYet}
          subtitle={t.noProductsSub}
          actionLabel={t.addFirstProduct}
          onAction={openAddSheet}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map((p) => (
            <div
              key={p.id}
              className="rounded-2xl bg-white border border-black/10 p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex gap-3.5 items-start">
                <ProductThumb
                  src={p.photo}
                  alt={p.name}
                  company={p.company}
                  unit={p.unit}
                  className="w-20 h-20 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-[15px] text-[#111814] leading-snug line-clamp-2">
                    {p.name}
                  </div>
                  {(p.company || p.sku) && (
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold">
                      {p.company && (
                        <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-[#14532D] border border-emerald-200/70">
                          {p.company}
                        </span>
                      )}
                      {p.sku && (
                        <span className="font-mono tabular-nums text-[#4B554E]">
                          SKU: {p.sku}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#4B554E] font-mono tabular-nums">
                    <span>
                      Sell: <strong className="text-[#14532D]">{formatNPR(p.sellPricePaisa)}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Cost: {formatNPR(p.costPricePaisa)}</span>
                  </div>
                  <div
                    className={`mt-1.5 flex items-center gap-1.5 text-xs font-bold tabular-nums ${
                      p.isLowStock || p.stock <= 0 ? 'text-[#DC2626]' : 'text-[#15803D]'
                    }`}
                  >
                    {(p.isLowStock || p.stock <= 0) && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                    <span>
                      {t.inStock}: {p.stock} {p.unit}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-black/5">
                <button
                  type="button"
                  onClick={() => openPurchaseSheet(p)}
                  className="min-h-[44px] px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#14532D] font-bold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <PackagePlus className="w-4 h-4" />
                  <span>{t.purchaseEntry}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openEditSheet(p)}
                  className="min-h-[44px] px-3 rounded-xl bg-[#F1F1EC] hover:bg-neutral-200 text-[#111814] font-bold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>{t.editProduct}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Product Bottom Sheet */}
      <BottomSheet
        open={productSheetOpen}
        onClose={() => setProductSheetOpen(false)}
        title={editingProduct ? t.editProduct : t.addProduct}
      >
        <form onSubmit={handleSaveProduct} className="space-y-4">
          {/* Photo Upload + Live Smart Auto-Logo Preview */}
          <div className="flex items-center gap-4">
            <ProductThumb
              src={pPhoto}
              alt={pName || 'Product'}
              company={pCompany}
              unit={pUnit}
              className="w-20 h-20 shrink-0"
            />
            <div className="space-y-1.5 flex-1">
              <label className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#F1F1EC] hover:bg-neutral-200 text-[#111814] font-semibold text-sm cursor-pointer transition">
                <Camera className="w-4 h-4" />
                <span>{t.uploadPhoto}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoUpload}
                  className="sr-only"
                />
              </label>
              {!pPhoto ? (
                <p className="text-[11px] font-medium text-[#4B554E] leading-snug">
                  {t.autoLogoHint}
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => setPPhoto(null)}
                  className="block text-xs font-semibold text-[#DC2626] hover:underline"
                >
                  Remove photo
                </button>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="prod-name" className="block text-sm font-semibold text-[#111814] mb-1">
              {t.productName}
            </label>
            <input
              id="prod-name"
              type="text"
              required
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="prod-company" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.companyLabel}
              </label>
              <input
                id="prod-company"
                type="text"
                list="stock-company-suggestions"
                placeholder={t.companyPlaceholder}
                value={pCompany}
                onChange={(e) => setPCompany(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
              />
              <datalist id="stock-company-suggestions">
                {suggestedCompanies.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {suggestedCompanies.slice(0, 6).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setPCompany(c)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition ${
                      pCompany.trim().toLowerCase() === c.toLowerCase()
                        ? 'bg-[#14532D] text-white border-[#14532D]'
                        : 'bg-[#F1F1EC] text-[#4B554E] border-black/5 hover:bg-neutral-200'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="prod-sku" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.skuLabel}
              </label>
              <div className="flex gap-2">
                <input
                  id="prod-sku"
                  type="text"
                  placeholder={t.skuAutoHint}
                  value={pSku}
                  onChange={(e) => setPSku(e.target.value.toUpperCase())}
                  className="flex-1 min-w-0 min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] font-mono tabular-nums uppercase focus:outline-none focus:ring-2 focus:ring-[#14532D]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const existing = products
                      .filter((x) => x.id !== editingProduct?.id)
                      .map((x) => x.sku);
                    setPSku(generateProductSku(pName, pCompany, existing));
                  }}
                  className="min-h-[48px] px-3 rounded-xl bg-[#F1F1EC] hover:bg-neutral-200 text-[#14532D] font-bold text-xs whitespace-nowrap"
                >
                  Auto
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="prod-cost" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.costPrice}
              </label>
              <input
                id="prod-cost"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                required
                value={pCost}
                onChange={(e) => setPCost(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#14532D]"
              />
            </div>
            <div>
              <label htmlFor="prod-sell" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.sellPrice}
              </label>
              <input
                id="prod-sell"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                required
                value={pSell}
                onChange={(e) => setPSell(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#14532D]"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {!editingProduct ? (
              <div>
                <label htmlFor="prod-stock" className="block text-xs font-semibold text-[#111814] mb-1">
                  {t.openingStock}
                </label>
                <input
                  id="prod-stock"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  required
                  value={pStock}
                  onChange={(e) => setPStock(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] font-mono tabular-nums"
                />
              </div>
            ) : (
              <div>
                <div className="block text-xs font-semibold text-[#4B554E] mb-1">{t.currentStock}</div>
                <div className="min-h-[48px] px-3 rounded-xl bg-[#F1F1EC] flex items-center font-mono tabular-nums font-bold text-[#111814]">
                  {editingProduct.stock}
                </div>
              </div>
            )}

            <div>
              <label htmlFor="prod-limit" className="block text-xs font-semibold text-[#111814] mb-1">
                {t.lowStockLimit}
              </label>
              <input
                id="prod-limit"
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                required
                value={pLimit}
                onChange={(e) => setPLimit(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] font-mono tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="prod-unit" className="block text-xs font-semibold text-[#111814] mb-1">
                {t.unitLabel}
              </label>
              <select
                id="prod-unit"
                value={pUnit}
                onChange={(e) => setPUnit(e.target.value as ProductUnit)}
                className="w-full min-h-[48px] px-2.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[14px] font-medium"
              >
                {PRODUCT_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {formatUnitOptionLabel(u, lang)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingProduct}
            className="w-full min-h-[56px] rounded-xl bg-[#14532D] hover:bg-[#0F4022] disabled:opacity-60 text-white font-bold text-base transition"
          >
            {t.saveProduct}
          </button>

          {editingProduct && (
            <div className="pt-2 border-t border-black/10">
              {!confirmDeactivate ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeactivate(true)}
                  className="w-full min-h-[44px] rounded-xl text-[#DC2626] hover:bg-red-50 font-semibold text-sm flex items-center justify-center gap-2"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{t.deactivateProduct}</span>
                </button>
              ) : (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 space-y-2.5">
                  <p className="text-xs font-medium text-red-900">{t.confirmDeactivate}</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeactivate(false)}
                      className="flex-1 min-h-[40px] rounded-lg bg-white border border-neutral-300 text-xs font-semibold"
                    >
                      {t.close}
                    </button>
                    <button
                      type="button"
                      onClick={handleDeactivate}
                      disabled={savingProduct}
                      className="flex-1 min-h-[40px] rounded-lg bg-[#DC2626] text-white text-xs font-bold"
                    >
                      {t.deactivateProduct}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </form>
      </BottomSheet>

      {/* Purchase Entry (Maal Aaya) Bottom Sheet */}
      <BottomSheet
        open={Boolean(purchaseTarget)}
        onClose={() => setPurchaseTarget(null)}
        title={`${t.purchaseEntry}: ${purchaseTarget?.name ?? ''}`}
      >
        <form onSubmit={handleSavePurchase} className="space-y-4">
          <div>
            <label htmlFor="pur-supplier" className="block text-sm font-semibold text-[#111814] mb-1">
              {t.supplierName}
            </label>
            <input
              id="pur-supplier"
              type="text"
              placeholder={t.supplierPlaceholder}
              value={supName}
              onChange={(e) => setSupName(e.target.value)}
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="pur-qty" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.purchaseQty} ({purchaseTarget?.unit})
              </label>
              <input
                id="pur-qty"
                type="number"
                inputMode="decimal"
                step="any"
                min="0.001"
                required
                value={purQty}
                onChange={(e) => setPurQty(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] font-mono tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="pur-cost" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.purchaseCostPrice}
              </label>
              <input
                id="pur-cost"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                required
                value={purCost}
                onChange={(e) => setPurCost(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] font-mono tabular-nums"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingPurchase}
            className="w-full min-h-[56px] rounded-xl bg-[#14532D] hover:bg-[#0F4022] disabled:opacity-60 text-white font-bold text-base transition"
          >
            {t.savePurchase}
          </button>
        </form>
      </BottomSheet>
    </div>
  );
};
