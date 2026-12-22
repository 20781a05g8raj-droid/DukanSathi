import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  ChevronRight,
  ClipboardList,
  Edit3,
  Eye,
  FileText,
  KeyRound,
  LogOut,
  Package,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Store,
  Trash2,
} from 'lucide-react';
import type { Language, ShopPlan } from '../lib/businessRules';
import {
  api,
  type AdminAccountDTO,
  type AdminPlatformSummaryDTO,
  type AdminShopDTO,
  type AdminShopOverviewDTO,
  type BillDTO,
  type CustomerSummaryDTO,
  type LocalCustomerRecord,
  type LocalUdhaarEntryRecord,
  type ProductDTO,
  type UdhaarEntryDTO,
} from '../lib/api';
import {
  adminCreateCloudShop,
  adminDeleteCloudShop,
  adminEnableCloudMobileLogin,
  adminInspectCloudShop,
  adminListCloudShops,
  adminUpdateCloudShop,
  getCloudCustomerHistoryFromRaw,
  type CloudAdminShopDTO,
} from '../lib/cloudBackend';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  changeCurrentMobilePassword,
  formatCloudAuthError,
  getCurrentCloudUser,
  isMobileAuthUser,
  signInWithGoogleOAuth,
  SUPER_ADMIN_MOBILE_ID,
} from '../lib/supabase';
import { getTranslations } from '../lib/i18n';
import { formatNPR } from '../lib/money';
import {
  printBillInvoice,
  printDailyReport,
  printMonthlyReport,
} from '../lib/printableReports';
import {
  formatNptDateTime,
  formatNptMonthLabel,
  formatNptShortDate,
  formatNptTimeOnly,
  getNptDateOffsetString,
  getNptDateString,
  getNptMonthString,
} from '../lib/timezone';
import { BottomSheet, EmptyState, LoadingSkeleton, ProductThumb } from '../components/ui';

const PLANS: ShopPlan[] = ['Demo', 'Basic', 'Standard'];
type InspectorTab = 'hisaab' | 'bills' | 'stock' | 'udhaar';

export const AdminScreen: React.FC<{
  lang: Language;
  isCloudMode?: boolean;
  adminUid?: string | null;
  onToggleLang: (lang: Language) => void;
  onLogout: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({ lang, isCloudMode = false, adminUid = null, onToggleLang, onLogout, onNotify }) => {
  const t = getTranslations(lang);
  const [shops, setShops] = useState<Array<AdminShopDTO & Partial<CloudAdminShopDTO>>>([]);
  const [platformSummary, setPlatformSummary] = useState<AdminPlatformSummaryDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [shopStatusFilter, setShopStatusFilter] = useState<'all' | 'pending' | 'active' | 'expired'>('all');

  // Selected shop for full inspection
  const [inspectShop, setInspectShop] = useState<(AdminShopDTO & Partial<CloudAdminShopDTO>) | null>(null);
  const [inspectTab, setInspectTab] = useState<InspectorTab>('hisaab');
  const [inspectDate, setInspectDate] = useState(getNptDateString());
  const [inspectMonth, setInspectMonth] = useState(getNptMonthString());
  const [inspectHisaabMode, setInspectHisaabMode] = useState<'daily' | 'monthly'>('daily');
  const [stockSearch, setStockSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'active' | 'low' | 'inactive' | 'all'>('active');

  const [overview, setOverview] = useState<AdminShopOverviewDTO | null>(null);
  const [shopProducts, setShopProducts] = useState<ProductDTO[]>([]);
  const [shopBills, setShopBills] = useState<BillDTO[]>([]);
  const [shopUdhaar, setShopUdhaar] = useState<{
    totalOutstandingPaisa: number;
    customers: CustomerSummaryDTO[];
  }>({ totalOutstandingPaisa: 0, customers: [] });
  const [cloudCustomersRaw, setCloudCustomersRaw] = useState<LocalCustomerRecord[]>([]);
  const [cloudEntriesRaw, setCloudEntriesRaw] = useState<LocalUdhaarEntryRecord[]>([]);
  const [inspectLoading, setInspectLoading] = useState(false);

  // Inspection modals
  const [activeBill, setActiveBill] = useState<BillDTO | null>(null);
  const [activeCustomer, setActiveCustomer] = useState<{
    customer: { id: number; name: string; mobile: string; balancePaisa: number };
    entries: UdhaarEntryDTO[];
  } | null>(null);

  // Create Shop Sheet
  const [createOpen, setCreateOpen] = useState(false);
  const [cName, setCName] = useState('');
  const [cAddr, setCAddr] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cPan, setCPan] = useState('');
  const [cPlan, setCPlan] = useState<ShopPlan>('Demo');
  const [cExpiry, setCExpiry] = useState(getNptDateOffsetString(7));
  const [cOwnerName, setCOwnerName] = useState('');
  const [cOwnerMobile, setCOwnerMobile] = useState('');
  const [cOwnerEmail, setCOwnerEmail] = useState('');
  const [cOwnerPass, setCOwnerPass] = useState('');
  const [savingCreate, setSavingCreate] = useState(false);

  // Edit Plan Sheet
  const [editTarget, setEditTarget] = useState<(AdminShopDTO & Partial<CloudAdminShopDTO>) | null>(null);
  const [ePlan, setEPlan] = useState<ShopPlan>('Basic');
  const [eExpiry, setEExpiry] = useState('');
  const [eOwnerEmail, setEOwnerEmail] = useState('');
  const [eResetPass, setEResetPass] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete Shop Confirmation Sheet
  const [deleteTarget, setDeleteTarget] = useState<(AdminShopDTO & Partial<CloudAdminShopDTO>) | null>(null);
  const [deletingShop, setDeletingShop] = useState(false);

  // Super Admin Account (ID & Password) Sheet
  const [accountOpen, setAccountOpen] = useState(false);
  const [adminAccount, setAdminAccount] = useState<AdminAccountDTO | null>(null);
  const [accName, setAccName] = useState('');
  const [accMobile, setAccMobile] = useState('');
  const [accCurrPass, setAccCurrPass] = useState('');
  const [accNewPass, setAccNewPass] = useState('');
  const [accGoogleToken, setAccGoogleToken] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);

  const loadShops = useCallback(async () => {
    setLoading(true);
    try {
      if (isCloudMode) {
        const res = await adminListCloudShops();
        setShops(res.shops);
        setPlatformSummary(res.platformSummary);
      } else {
        const res = await api.adminGetShops();
        setShops(res.shops);
        setPlatformSummary(res.platformSummary);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load shops.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isCloudMode, onNotify]);

  useEffect(() => {
    void loadShops();
  }, [loadShops]);

  const loadShopDetails = useCallback(
    async (shop: AdminShopDTO & Partial<CloudAdminShopDTO>, dateStr: string, monthStr: string) => {
      setInspectLoading(true);
      try {
        if (isCloudMode && shop.docId) {
          const res = await adminInspectCloudShop({
            shopDocId: shop.docId,
            localShopId: shop.id,
            dateStr,
            monthStr,
          });
          setOverview(res.overview);
          setShopProducts(res.products);
          setShopBills(res.bills);
          setShopUdhaar(res.udhaar);
          setCloudCustomersRaw(res.customersRaw);
          setCloudEntriesRaw(res.entriesRaw);
        } else {
          const [ovRes, prodRes, billRes, udhRes] = await Promise.all([
            api.adminGetShopOverview(shop.id, dateStr, monthStr),
            api.adminGetShopProducts(shop.id),
            api.adminGetShopBills(shop.id),
            api.adminGetShopUdhaar(shop.id),
          ]);
          setOverview(ovRes);
          setShopProducts(prodRes.products);
          setShopBills(billRes.bills);
          setShopUdhaar(udhRes);
        }
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Failed to load shop data.', 'error');
      } finally {
        setInspectLoading(false);
      }
    },
    [isCloudMode, onNotify]
  );

  useEffect(() => {
    if (inspectShop) {
      void loadShopDetails(inspectShop, inspectDate, inspectMonth);
    }
  }, [inspectShop, inspectDate, inspectMonth, loadShopDetails]);

  const handleOpenBill = async (shopId: number, billId: number) => {
    if (isCloudMode) {
      const local = shopBills.find((b) => b.id === billId);
      if (local) {
        setActiveBill(local);
        return;
      }
    }
    try {
      const res = await api.adminGetShopBill(shopId, billId);
      setActiveBill(res.bill);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not load bill.', 'error');
    }
  };

  const handleOpenCustomer = async (shopId: number, customerId: number) => {
    if (isCloudMode) {
      const hist = getCloudCustomerHistoryFromRaw(customerId, cloudCustomersRaw, cloudEntriesRaw);
      if (hist) {
        setActiveCustomer(hist);
        return;
      }
    }
    try {
      const res = await api.adminGetShopCustomerHistory(shopId, customerId);
      setActiveCustomer(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not load customer ledger.', 'error');
    }
  };

  const handlePlanChoiceOnCreate = (plan: ShopPlan) => {
    setCPlan(plan);
    setCExpiry(plan === 'Demo' ? getNptDateOffsetString(7) : getNptDateOffsetString(30));
  };

  const handleCreateShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCreate(true);
    try {
      if (isCloudMode) {
        if (!adminUid) throw new Error('Admin session missing. Please sign in again.');
        await adminCreateCloudShop(adminUid, {
          name: cName.trim(),
          address: cAddr.trim(),
          phone: cPhone.trim(),
          pan: cPan.trim(),
          plan: cPlan,
          planExpiry: cExpiry,
          ownerName: cOwnerName.trim(),
          ownerMobile: cOwnerMobile.trim(),
          ownerEmail: cOwnerEmail.trim(),
          ownerPassword: cOwnerPass,
        });
      } else {
        await api.adminCreateShop({
          name: cName.trim(),
          address: cAddr.trim(),
          phone: cPhone.trim(),
          pan: cPan.trim(),
          plan: cPlan,
          planExpiry: cExpiry,
          ownerName: cOwnerName.trim(),
          ownerMobile: cOwnerMobile.trim(),
          ownerPassword: cOwnerPass,
        });
      }
      setCreateOpen(false);
      setCName('');
      setCAddr('');
      setCPhone('');
      setCPan('');
      setCOwnerName('');
      setCOwnerMobile('');
      setCOwnerEmail('');
      setCOwnerPass('');
      await loadShops();
      onNotify('Shop created successfully.');
    } catch (err) {
      onNotify(formatCloudAuthError(err), 'error');
    } finally {
      setSavingCreate(false);
    }
  };

  const handleToggleActive = async (shop: AdminShopDTO & Partial<CloudAdminShopDTO>) => {
    try {
      if (isCloudMode && shop.docId) {
        await adminUpdateCloudShop(shop.docId, { isActive: !shop.isActive });
      } else {
        await api.adminUpdateShop(shop.id, { isActive: !shop.isActive });
      }
      await loadShops();
      onNotify(shop.isActive ? `${shop.name} paused.` : `${shop.name} approved & activated!`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update shop.', 'error');
    }
  };

  const handleConfirmDeleteShop = async () => {
    if (!deleteTarget) return;
    if (!isCloudMode || !deleteTarget.docId) {
      onNotify('Shop delete is only available in cloud (Supabase) mode.', 'error');
      return;
    }
    setDeletingShop(true);
    try {
      await adminDeleteCloudShop(deleteTarget.docId);
      const removedName = deleteTarget.name;
      if (inspectShop?.docId === deleteTarget.docId) {
        setInspectShop(null);
        setOverview(null);
      }
      setDeleteTarget(null);
      await loadShops();
      onNotify(`${removedName} deleted permanently.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete shop.', 'error');
    } finally {
      setDeletingShop(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setSavingEdit(true);
    try {
      if (isCloudMode && editTarget.docId) {
        await adminUpdateCloudShop(editTarget.docId, {
          plan: ePlan,
          planExpiry: eExpiry,
          ownerEmail: eOwnerEmail.trim(),
        });
      } else {
        await api.adminUpdateShop(editTarget.id, {
          plan: ePlan,
          planExpiry: eExpiry,
          ...(eResetPass ? { newOwnerPassword: eResetPass } : {}),
        });
      }
      setEditTarget(null);
      setEResetPass('');
      await loadShops();
      onNotify('Shop plan updated.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update plan.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleOpenAccountSheet = async () => {
    setAccountOpen(true);
    setAccCurrPass('');
    setAccNewPass('');
    setAccGoogleToken('');
    if (isCloudMode) {
      const currentUser = await getCurrentCloudUser();
      const mobileLoginActive = isMobileAuthUser(currentUser);
      setAdminAccount({
        id: 1,
        name: 'Raaz (Super Admin)',
        mobile: SUPER_ADMIN_MOBILE_ID,
        hasPassword: mobileLoginActive,
        envManaged: false,
        adminEmail: BOOTSTRAP_ADMIN_EMAIL,
      });
      setAccName('Raaz (Super Admin)');
      setAccMobile(SUPER_ADMIN_MOBILE_ID);
      return;
    }
    try {
      const res = await api.adminGetAccount();
      setAdminAccount(res.account);
      setAccName(res.account.name);
      setAccMobile(res.account.mobile);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load admin credentials.', 'error');
    }
  };

  const handleVerifyAccountWithGoogle = async () => {
    try {
      await signInWithGoogleOAuth('admin');
    } catch (err) {
      onNotify(formatCloudAuthError(err), 'error');
    }
  };

  const handleSaveAdminAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAccount(true);
    try {
      if (isCloudMode) {
        const currentUser = await getCurrentCloudUser();
        if (isMobileAuthUser(currentUser)) {
          await changeCurrentMobilePassword(accCurrPass, accNewPass);
        } else {
          await adminEnableCloudMobileLogin(accMobile.trim() || SUPER_ADMIN_MOBILE_ID, accNewPass);
        }
        setAccCurrPass('');
        setAccNewPass('');
        setAccountOpen(false);
        onNotify(t.adminAccountUpdated);
        return;
      }
      const res = await api.adminUpdateAccount({
        name: accName.trim(),
        mobile: accMobile.trim(),
        ...(accCurrPass ? { currentPassword: accCurrPass } : {}),
        ...(accNewPass ? { newPassword: accNewPass } : {}),
        ...(accGoogleToken ? { googleIdToken: accGoogleToken } : {}),
      });
      setAdminAccount(res.account);
      setAccName(res.account.name);
      setAccMobile(res.account.mobile);
      setAccCurrPass('');
      setAccNewPass('');
      setAccGoogleToken('');
      setAccountOpen(false);
      onNotify(t.adminAccountUpdated);
    } catch (err) {
      onNotify(formatCloudAuthError(err), 'error');
    } finally {
      setSavingAccount(false);
    }
  };

  const pendingShopsCount = useMemo(() => shops.filter((s) => !s.isActive).length, [shops]);
  const expiredShopsCount = useMemo(
    () => shops.filter((s) => s.isActive && s.isExpired).length,
    [shops]
  );

  const filteredShops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return shops.filter((s) => {
      if (shopStatusFilter === 'pending' && s.isActive) return false;
      if (shopStatusFilter === 'active' && (!s.isActive || s.isExpired)) return false;
      if (shopStatusFilter === 'expired' && !(s.isActive && s.isExpired)) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.ownerName.toLowerCase().includes(q) ||
        s.ownerMobile.includes(q) ||
        s.address.toLowerCase().includes(q)
      );
    });
  }, [shops, searchQuery, shopStatusFilter]);

  const activeCount = platformSummary?.activeShops ?? shops.filter((s) => s.isActive && !s.isExpired).length;

  return (
    <div className="min-h-screen bg-[#F7F7F4]">
      <header className="sticky top-0 z-30 bg-white border-b border-black/10 px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          {inspectShop ? (
            <button
              type="button"
              onClick={() => {
                setInspectShop(null);
                setOverview(null);
              }}
              className="min-h-[40px] px-3 rounded-xl bg-[#F1F1EC] hover:bg-neutral-200 text-[#111814] font-bold text-xs flex items-center gap-1.5 whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t.backToShops}</span>
            </button>
          ) : (
            <div className="w-9 h-9 rounded-xl bg-[#14532D] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
          )}
          <span className="font-extrabold text-base sm:text-lg text-[#111814] truncate">
            {inspectShop ? inspectShop.name : t.adminTitle}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleOpenAccountSheet()}
            className="min-h-[40px] px-3 rounded-xl bg-[#F1F1EC] hover:bg-neutral-200 text-xs font-bold text-[#111814] flex items-center gap-1.5 whitespace-nowrap"
          >
            <KeyRound className="w-4 h-4 text-[#14532D]" />
            <span className="hidden sm:inline">{t.adminAccountBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleLang(lang === 'ne' ? 'en' : 'ne')}
            className="min-h-[40px] px-3 rounded-xl bg-[#F1F1EC] text-xs font-bold text-[#14532D] whitespace-nowrap"
          >
            {lang === 'ne' ? 'EN' : 'नेपाली'}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[40px] px-3 rounded-xl border border-red-200 text-[#DC2626] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>{t.logout}</span>
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-4 sm:p-6 space-y-5">
        {!inspectShop ? (
          <>
            {/* Platform Summary Across All Registered Shops */}
            <div className="bg-white rounded-3xl border border-black/10 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-5 sm:gap-6">
                  <div>
                    <div className="text-xs font-semibold text-[#4B554E]">{t.totalShops}</div>
                    <div className="text-2xl font-extrabold font-mono tabular-nums text-[#111814]">
                      {shops.length}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-[#4B554E]">{t.activeShops}</div>
                    <div className="text-2xl font-extrabold font-mono tabular-nums text-[#15803D]">
                      {activeCount}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setShopStatusFilter(shopStatusFilter === 'pending' ? 'all' : 'pending')
                    }
                    className="text-left"
                  >
                    <div className="text-xs font-semibold text-[#B45309]">Pending Approval</div>
                    <div
                      className={`text-2xl font-extrabold font-mono tabular-nums ${
                        pendingShopsCount > 0 ? 'text-[#D97706]' : 'text-[#4B554E]'
                      }`}
                    >
                      {pendingShopsCount}
                    </div>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void loadShops()}
                    disabled={loading}
                    title="Refresh shops"
                    className="min-h-[52px] px-4 rounded-xl bg-[#F1F1EC] hover:bg-neutral-200 text-[#14532D] font-bold text-sm flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">Refresh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateOpen(true)}
                    className="min-h-[52px] px-5 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-sm flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <Plus className="w-5 h-5" />
                    <span>{t.createShop}</span>
                  </button>
                </div>
              </div>

              {platformSummary && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-black/5">
                  <div className="p-3 rounded-2xl bg-[#F7F7F4]">
                    <div className="text-xs font-semibold text-[#4B554E]">{t.todayAllSale}</div>
                    <div className="text-lg font-extrabold font-mono tabular-nums text-[#111814] mt-0.5 whitespace-nowrap">
                      {formatNPR(platformSummary.todaySalePaisa)}
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-[#F7F7F4]">
                    <div className="text-xs font-semibold text-[#4B554E]">{t.monthAllSale}</div>
                    <div className="text-lg font-extrabold font-mono tabular-nums text-[#15803D] mt-0.5 whitespace-nowrap">
                      {formatNPR(platformSummary.monthSalePaisa)}
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-[#F7F7F4]">
                    <div className="text-xs font-semibold text-[#4B554E]">{t.totalAllUdhaar}</div>
                    <div className="text-lg font-extrabold font-mono tabular-nums text-[#DC2626] mt-0.5 whitespace-nowrap">
                      {formatNPR(platformSummary.totalUdhaarOutstandingPaisa)}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Search & Filter Registered Shops */}
            <div className="space-y-2.5">
              <label className="relative block">
                <Search className="w-4 h-4 text-[#4B554E] absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.searchShopsPlaceholder}
                  className="w-full min-h-[48px] pl-11 pr-4 rounded-2xl bg-white border border-black/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#14532D]"
                />
              </label>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {(
                  [
                    { id: 'all', label: `All (${shops.length})` },
                    { id: 'pending', label: `Pending Approval (${pendingShopsCount})` },
                    { id: 'active', label: `Active (${activeCount})` },
                    { id: 'expired', label: `Expired (${expiredShopsCount})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setShopStatusFilter(f.id)}
                    className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap border transition ${
                      shopStatusFilter === f.id
                        ? f.id === 'pending'
                          ? 'bg-[#D97706] text-white border-[#D97706]'
                          : 'bg-[#14532D] text-white border-[#14532D]'
                        : f.id === 'pending' && pendingShopsCount > 0
                          ? 'bg-amber-50 text-[#B45309] border-amber-300'
                          : 'bg-white text-[#4B554E] border-black/10 hover:bg-[#F7F7F4]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {loading && shops.length === 0 ? (
              <LoadingSkeleton rows={4} />
            ) : filteredShops.length === 0 ? (
              <EmptyState
                icon={<Store className="w-7 h-7" />}
                title={t.noShopsFound}
                subtitle={t.createShop}
              />
            ) : (
              <div className="space-y-3">
                {filteredShops.map((s) => {
                  const isPending = !s.isActive;
                  const statusLabel = isPending
                    ? 'Pending Approval'
                    : s.isExpired
                    ? t.statusExpired
                    : t.statusActive;
                  const statusColor = isPending
                    ? 'text-[#B45309]'
                    : s.isExpired
                    ? 'text-[#DC2626]'
                    : 'text-[#15803D]';

                  return (
                    <div
                      key={s.id}
                      className={`bg-white rounded-2xl border p-4 sm:p-5 space-y-3 ${
                        isPending ? 'border-amber-300 bg-amber-50/20' : 'border-black/10'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <h2 className="font-extrabold text-base text-[#111814]">{s.name}</h2>
                            <span className={`text-xs font-bold ${statusColor}`}>· {statusLabel}</span>
                          </div>
                          <div className="text-xs text-[#4B554E] flex flex-wrap gap-x-2 gap-y-1 tabular-nums">
                            <span>
                              {s.ownerName || 'Owner'} ({s.ownerMobile})
                            </span>
                            {s.address && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{s.address}</span>
                              </>
                            )}
                          </div>
                          <div className="text-xs text-[#4B554E] font-mono tabular-nums flex flex-wrap gap-x-2 gap-y-1">
                            <span>
                              {t.planLabel}: <strong className="text-[#111814]">{s.plan}</strong>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {t.expiryLabel}: <strong className="text-[#111814]">{s.planExpiry}</strong>
                            </span>
                            <span aria-hidden="true">·</span>
                            <button
                              type="button"
                              onClick={() => {
                                setInspectShop(s);
                                setInspectTab('stock');
                                setStockFilter('active');
                                setStockSearch('');
                              }}
                              className="inline-flex items-center gap-1 font-bold text-[#14532D] hover:underline"
                            >
                              <Package className="w-3.5 h-3.5" />
                              <span>{s.productCount} products</span>
                            </button>
                            {s.lowStockCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-red-50 text-[#DC2626] border border-red-200 text-[10px] font-bold">
                                {s.lowStockCount} low
                              </span>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>{s.billCount} bills</span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setInspectShop(s);
                              setInspectTab('hisaab');
                            }}
                            className="min-h-[44px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-xs flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Eye className="w-4 h-4" />
                            <span>{t.viewShopData}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setEditTarget(s);
                              setEPlan(s.plan);
                              setEExpiry(s.planExpiry);
                              setEOwnerEmail(s.ownerEmail ?? '');
                              setEResetPass('');
                            }}
                            className="min-h-[44px] px-3.5 rounded-xl bg-[#F1F1EC] hover:bg-neutral-200 text-[#111814] font-bold text-xs flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Edit3 className="w-4 h-4" />
                            <span>{t.editPlan}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleToggleActive(s)}
                            className={`min-h-[44px] px-3.5 rounded-xl font-bold text-xs flex items-center gap-1.5 whitespace-nowrap border ${
                              s.isActive
                                ? 'border-red-200 bg-red-50 text-[#DC2626] hover:bg-red-100'
                                : 'border-emerald-200 bg-emerald-50 text-[#15803D] hover:bg-emerald-100'
                            }`}
                          >
                            {s.isActive ? (
                              <>
                                <PauseCircle className="w-4 h-4" />
                                <span>{t.pauseShop}</span>
                              </>
                            ) : (
                              <>
                                <PlayCircle className="w-4 h-4" />
                                <span>Approve &amp; Activate</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeleteTarget(s)}
                            aria-label={`Delete ${s.name}`}
                            title="Delete shop"
                            className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-[#DC2626] font-bold text-xs flex items-center justify-center gap-1.5 transition"
                          >
                            <Trash2 className="w-4 h-4" />
                            <span className="hidden sm:inline">Delete</span>
                          </button>
                        </div>
                      </div>

                      {/* Live shop financial snapshot visible directly to Super Admin */}
                      <div className="grid grid-cols-3 gap-2 pt-3 border-t border-black/5 text-xs">
                        <div className="p-2 rounded-xl bg-[#F7F7F4]">
                          <div className="text-[#4B554E]">{t.todaySale}</div>
                          <div className="font-bold font-mono tabular-nums text-sm text-[#111814] whitespace-nowrap">
                            {formatNPR(s.todaySalePaisa)}
                          </div>
                        </div>
                        <div className="p-2 rounded-xl bg-[#F7F7F4]">
                          <div className="text-[#4B554E]">{t.monthSaleShort}</div>
                          <div className="font-bold font-mono tabular-nums text-sm text-[#15803D] whitespace-nowrap">
                            {formatNPR(s.monthSalePaisa)}
                          </div>
                        </div>
                        <div className="p-2 rounded-xl bg-[#F7F7F4]">
                          <div className="text-[#4B554E]">{t.udhaarBakiShort}</div>
                          <div className="font-bold font-mono tabular-nums text-sm text-[#DC2626] whitespace-nowrap">
                            {formatNPR(s.udhaarOutstandingPaisa)}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          /* ================================================================
             SUPER ADMIN FULL SHOP DATA INSPECTOR
             ================================================================ */
          <div className="space-y-4">
            {/* Shop Banner */}
            <div className="bg-white rounded-2xl border border-black/10 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-extrabold text-base text-[#111814]">{inspectShop.name}</div>
                <div className="text-xs text-[#4B554E] mt-0.5 tabular-nums">
                  {inspectShop.ownerName} ({inspectShop.ownerMobile})
                  {inspectShop.address ? ` · ${inspectShop.address}` : ''}
                  {inspectShop.pan ? ` · PAN: ${inspectShop.pan}` : ''}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="text-xs font-mono tabular-nums text-[#4B554E]">
                  {t.planLabel}: <strong className="text-[#111814]">{inspectShop.plan}</strong> ·{' '}
                  {t.expiryLabel}: <strong className="text-[#111814]">{inspectShop.planExpiry}</strong>
                </div>
                <button
                  type="button"
                  onClick={() => void loadShopDetails(inspectShop, inspectDate, inspectMonth)}
                  disabled={inspectLoading}
                  title="Refresh shop data"
                  className="min-h-[38px] px-3 rounded-xl bg-[#F1F1EC] hover:bg-neutral-200 text-[#14532D] font-bold text-xs flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${inspectLoading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {/* Inspector Section Tabs */}
            <div className="grid grid-cols-4 gap-2 bg-white p-1.5 rounded-2xl border border-black/10">
              {(
                [
                  { id: 'hisaab', label: t.adminOverviewTab },
                  { id: 'bills', label: `${t.adminBillsTab} (${shopBills.length})` },
                  { id: 'stock', label: `${t.adminStockTab} (${shopProducts.filter((p) => p.isActive !== false).length})` },
                  { id: 'udhaar', label: `${t.adminUdhaarTab} (${shopUdhaar.customers.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInspectTab(tab.id)}
                  className={`min-h-[44px] px-2 rounded-xl text-xs sm:text-sm font-bold transition whitespace-nowrap ${
                    inspectTab === tab.id ? 'bg-[#14532D] text-white' : 'text-[#4B554E] hover:bg-[#F7F7F4]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {inspectLoading && !overview ? (
              <LoadingSkeleton rows={4} />
            ) : (
              <>
                {/* TAB 1: HISAAB (DAILY & MONTHLY + PDFs) */}
                {inspectTab === 'hisaab' && overview && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="grid grid-cols-2 p-1 rounded-2xl bg-[#EBEBE5] border border-black/10">
                        <button
                          type="button"
                          onClick={() => setInspectHisaabMode('daily')}
                          className={`min-h-[40px] px-4 rounded-xl text-sm font-bold whitespace-nowrap ${
                            inspectHisaabMode === 'daily' ? 'bg-[#14532D] text-white' : 'text-[#4B554E]'
                          }`}
                        >
                          {t.dailyTab}
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectHisaabMode('monthly')}
                          className={`min-h-[40px] px-4 rounded-xl text-sm font-bold whitespace-nowrap ${
                            inspectHisaabMode === 'monthly' ? 'bg-[#14532D] text-white' : 'text-[#4B554E]'
                          }`}
                        >
                          {t.monthlyTab}
                        </button>
                      </div>

                      {inspectHisaabMode === 'daily' ? (
                        <label className="min-h-[44px] flex items-center bg-white border border-black/10 rounded-xl px-3 gap-2 text-sm font-semibold">
                          <Calendar className="w-4 h-4 text-[#4B554E]" />
                          <input
                            type="date"
                            value={inspectDate}
                            onChange={(e) => {
                              if (e.target.value) setInspectDate(e.target.value);
                            }}
                            className="bg-transparent font-mono tabular-nums focus:outline-none"
                          />
                        </label>
                      ) : (
                        <label className="min-h-[44px] flex items-center bg-white border border-black/10 rounded-xl px-3 gap-2 text-sm font-semibold">
                          <Calendar className="w-4 h-4 text-[#4B554E]" />
                          <input
                            type="month"
                            value={inspectMonth}
                            onChange={(e) => {
                              if (e.target.value) setInspectMonth(e.target.value);
                            }}
                            className="bg-transparent font-mono tabular-nums focus:outline-none"
                          />
                        </label>
                      )}
                    </div>

                    {inspectHisaabMode === 'daily' ? (
                      <div className="bg-white rounded-3xl border border-black/10 p-5 space-y-4">
                        <div className="flex items-center justify-between text-xs font-semibold text-[#4B554E]">
                          <span>{formatNptShortDate(overview.dailySummary.nptDate)}</span>
                          <span className="tabular-nums">
                            {overview.dailySummary.billCount} {t.billsCount}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <div className="text-xs font-semibold text-[#4B554E]">{t.todaySale}</div>
                            <div className="text-2xl font-extrabold font-mono tabular-nums text-[#111814]">
                              {formatNPR(overview.dailySummary.totalSalePaisa)}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-xs font-semibold text-[#4B554E]">{t.profitLabel}</div>
                            <div className="text-2xl font-extrabold font-mono tabular-nums text-[#15803D]">
                              {formatNPR(overview.dailySummary.totalProfitPaisa)}
                            </div>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-black/5 text-xs">
                          <div className="p-2.5 rounded-xl bg-[#F7F7F4]">
                            <div className="text-[#4B554E]">{t.cash}</div>
                            <div className="font-bold font-mono tabular-nums">
                              {formatNPR(overview.dailySummary.split.Cash)}
                            </div>
                          </div>
                          <div className="p-2.5 rounded-xl bg-[#F7F7F4]">
                            <div className="text-[#4B554E]">{t.esewa}</div>
                            <div className="font-bold font-mono tabular-nums">
                              {formatNPR(overview.dailySummary.split.eSewa)}
                            </div>
                          </div>
                          <div className="p-2.5 rounded-xl bg-[#F7F7F4]">
                            <div className="text-[#4B554E]">{t.khalti}</div>
                            <div className="font-bold font-mono tabular-nums">
                              {formatNPR(overview.dailySummary.split.Khalti)}
                            </div>
                          </div>
                          <div className="p-2.5 rounded-xl bg-[#F7F7F4]">
                            <div className="text-[#4B554E]">{t.udhaar}</div>
                            <div className="font-bold font-mono tabular-nums">
                              {formatNPR(overview.dailySummary.split.Udhaar)}
                            </div>
                          </div>
                        </div>
                        {isCloudMode ? (
                          <button
                            type="button"
                            onClick={() => printDailyReport(overview.shop, overview.dailySummary)}
                            className="w-full min-h-[48px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-sm flex items-center justify-center gap-2"
                          >
                            <FileText className="w-4 h-4" />
                            <span>{t.dailyPdfBtn}</span>
                          </button>
                        ) : (
                          <a
                            href={`/api/admin/shops/${inspectShop.id}/reports/daily/pdf?date=${encodeURIComponent(
                              inspectDate
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full min-h-[48px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-sm flex items-center justify-center gap-2"
                          >
                            <FileText className="w-4 h-4" />
                            <span>{t.dailyPdfBtn}</span>
                          </a>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div className="bg-white rounded-3xl border border-black/10 p-5 space-y-4">
                          <div className="flex items-center justify-between text-xs font-semibold text-[#4B554E]">
                            <span>{formatNptMonthLabel(overview.monthlySummary.nptMonth)}</span>
                            <span className="tabular-nums">
                              {overview.monthlySummary.billCount} {t.billsCount}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <div className="text-xs font-semibold text-[#4B554E]">{t.monthlySale}</div>
                              <div className="text-2xl font-extrabold font-mono tabular-nums text-[#111814]">
                                {formatNPR(overview.monthlySummary.totalSalePaisa)}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-xs font-semibold text-[#4B554E]">{t.monthlyProfit}</div>
                              <div className="text-2xl font-extrabold font-mono tabular-nums text-[#15803D]">
                                {formatNPR(overview.monthlySummary.totalProfitPaisa)}
                              </div>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-black/5 text-xs">
                            <div className="p-2.5 rounded-xl bg-[#F7F7F4]">
                              <div className="text-[#4B554E]">{t.cash}</div>
                              <div className="font-bold font-mono tabular-nums">
                                {formatNPR(overview.monthlySummary.split.Cash)}
                              </div>
                            </div>
                            <div className="p-2.5 rounded-xl bg-[#F7F7F4]">
                              <div className="text-[#4B554E]">{t.esewa}</div>
                              <div className="font-bold font-mono tabular-nums">
                                {formatNPR(overview.monthlySummary.split.eSewa)}
                              </div>
                            </div>
                            <div className="p-2.5 rounded-xl bg-[#F7F7F4]">
                              <div className="text-[#4B554E]">{t.khalti}</div>
                              <div className="font-bold font-mono tabular-nums">
                                {formatNPR(overview.monthlySummary.split.Khalti)}
                              </div>
                            </div>
                            <div className="p-2.5 rounded-xl bg-[#F7F7F4]">
                              <div className="text-[#4B554E]">{t.udhaar}</div>
                              <div className="font-bold font-mono tabular-nums">
                                {formatNPR(overview.monthlySummary.split.Udhaar)}
                              </div>
                            </div>
                          </div>
                          {isCloudMode ? (
                            <button
                              type="button"
                              onClick={() => printMonthlyReport(overview.shop, overview.monthlySummary)}
                              className="w-full min-h-[48px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-sm flex items-center justify-center gap-2"
                            >
                              <FileText className="w-4 h-4" />
                              <span>{t.monthlyPdfBtn}</span>
                            </button>
                          ) : (
                            <a
                              href={`/api/admin/shops/${inspectShop.id}/reports/monthly/pdf?month=${encodeURIComponent(
                                inspectMonth
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full min-h-[48px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-sm flex items-center justify-center gap-2"
                            >
                              <FileText className="w-4 h-4" />
                              <span>{t.monthlyPdfBtn}</span>
                            </a>
                          )}
                        </div>

                        {overview.monthlySummary.dailyBreakdown.length > 0 && (
                          <div className="bg-white rounded-2xl border border-black/10 divide-y divide-black/5 overflow-hidden">
                            {overview.monthlySummary.dailyBreakdown.map((day) => (
                              <button
                                key={day.nptDate}
                                type="button"
                                onClick={() => {
                                  setInspectDate(day.nptDate);
                                  setInspectHisaabMode('daily');
                                }}
                                className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F7F7F4] text-left"
                              >
                                <div>
                                  <div className="font-bold text-sm text-[#111814]">
                                    {formatNptShortDate(day.nptDate)}
                                  </div>
                                  <div className="text-xs text-[#4B554E] tabular-nums">
                                    {day.billCount} {t.billsCount}
                                  </div>
                                </div>
                                <div className="text-right font-mono tabular-nums">
                                  <div className="font-bold text-sm text-[#111814]">
                                    {formatNPR(day.totalSalePaisa)}
                                  </div>
                                  <div className="text-[11px] font-semibold text-[#15803D]">
                                    +{formatNPR(day.totalProfitPaisa)}
                                  </div>
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: BILLS */}
                {inspectTab === 'bills' && (
                  <div className="space-y-3">
                    {shopBills.length === 0 ? (
                      <EmptyState
                        icon={<ClipboardList className="w-7 h-7" />}
                        title={t.noBillsDay}
                        subtitle={t.noBillsDaySub}
                      />
                    ) : (
                      <div className="bg-white rounded-2xl border border-black/10 divide-y divide-black/5 overflow-hidden">
                        {shopBills.map((bill) => (
                          <button
                            key={bill.id}
                            type="button"
                            onClick={() => void handleOpenBill(inspectShop.id, bill.id)}
                            className="w-full min-h-[64px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F7F7F4] text-left"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold font-mono tabular-nums text-sm text-[#111814]">
                                  #{bill.billNo}
                                </span>
                                <span className="text-xs text-[#4B554E]">· {bill.paymentType}</span>
                                {bill.recordType === 'record' && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-50 text-[#B45309] border border-amber-200 text-[11px] font-bold">
                                    {t.recordOnlyBadge}
                                  </span>
                                )}
                                {bill.isCancelled && (
                                  <span className="text-xs font-bold text-[#DC2626]">
                                    · {t.cancelledBadge}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-[#4B554E] mt-0.5 truncate">
                                {formatNptShortDate(bill.nptDate)} · {formatNptTimeOnly(bill.createdAt)}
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
                                <div className="text-[11px] font-semibold font-mono tabular-nums text-[#15803D]">
                                  +{formatNPR(bill.profitPaisa)}
                                </div>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 3: STOCK / PRODUCTS */}
                {inspectTab === 'stock' && (() => {
                  const activeList = shopProducts.filter((p) => p.isActive !== false);
                  const inactiveList = shopProducts.filter((p) => p.isActive === false);
                  const lowList = activeList.filter((p) => p.isLowStock || p.stock <= p.lowStockLimit);
                  const stockValuePaisa = activeList.reduce(
                    (sum, p) => sum + Math.round(Math.max(0, p.stock) * Math.max(0, p.costPricePaisa)),
                    0
                  );
                  const q = stockSearch.trim().toLowerCase();
                  const baseList =
                    stockFilter === 'active'
                      ? activeList
                      : stockFilter === 'low'
                        ? lowList
                        : stockFilter === 'inactive'
                          ? inactiveList
                          : shopProducts;
                  const visibleProducts = q
                    ? baseList.filter(
                        (p) =>
                          p.name.toLowerCase().includes(q) ||
                          (p.company || '').toLowerCase().includes(q) ||
                          (p.sku || '').toLowerCase().includes(q) ||
                          String(p.unit).toLowerCase().includes(q)
                      )
                    : baseList;

                  return (
                    <div className="space-y-3">
                      {/* Stock Summary Cards */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div className="bg-white rounded-2xl border border-black/10 p-3">
                          <div className="text-[11px] font-semibold text-[#4B554E]">Active Products</div>
                          <div className="text-xl font-extrabold font-mono tabular-nums text-[#111814]">
                            {activeList.length}
                          </div>
                        </div>
                        <div className="bg-white rounded-2xl border border-black/10 p-3">
                          <div className="text-[11px] font-semibold text-[#4B554E]">Low Stock</div>
                          <div className={`text-xl font-extrabold font-mono tabular-nums ${lowList.length > 0 ? 'text-[#DC2626]' : 'text-[#15803D]'}`}>
                            {lowList.length}
                          </div>
                        </div>
                        <div className="bg-white rounded-2xl border border-black/10 p-3">
                          <div className="text-[11px] font-semibold text-[#4B554E]">Stock Value (Buy)</div>
                          <div className="text-lg font-extrabold font-mono tabular-nums text-[#14532D] truncate">
                            {formatNPR(stockValuePaisa)}
                          </div>
                        </div>
                        <div className="bg-white rounded-2xl border border-black/10 p-3">
                          <div className="text-[11px] font-semibold text-[#4B554E]">Deleted / Inactive</div>
                          <div className="text-xl font-extrabold font-mono tabular-nums text-[#4B554E]">
                            {inactiveList.length}
                          </div>
                        </div>
                      </div>

                      {/* Search & Filter */}
                      <div className="flex flex-col sm:flex-row gap-2">
                        <div className="relative flex-1">
                          <Search className="w-4 h-4 text-[#4B554E] absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="search"
                            value={stockSearch}
                            onChange={(e) => setStockSearch(e.target.value)}
                            placeholder="Search product name, company, SKU, unit..."
                            className="w-full min-h-[42px] pl-10 pr-3 rounded-xl bg-white border border-black/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#14532D]"
                          />
                        </div>
                        <div className="flex items-center gap-1.5 overflow-x-auto">
                          {(
                            [
                              { id: 'active', label: `Active (${activeList.length})` },
                              { id: 'low', label: `Low (${lowList.length})` },
                              { id: 'inactive', label: `Deleted (${inactiveList.length})` },
                              { id: 'all', label: `All (${shopProducts.length})` },
                            ] as const
                          ).map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setStockFilter(f.id)}
                              className={`min-h-[40px] px-3 rounded-xl text-xs font-bold whitespace-nowrap border transition ${
                                stockFilter === f.id
                                  ? 'bg-[#14532D] text-white border-[#14532D]'
                                  : 'bg-white text-[#4B554E] border-black/10 hover:bg-[#F7F7F4]'
                              }`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {visibleProducts.length === 0 ? (
                        <EmptyState
                          icon={<Package className="w-7 h-7" />}
                          title={t.noProductsYet}
                          subtitle={t.noProductsSub}
                        />
                      ) : (
                        <div className="bg-white rounded-2xl border border-black/10 divide-y divide-black/5 overflow-hidden">
                          {visibleProducts.map((p) => {
                            const lineValPaisa = Math.round(Math.max(0, p.stock) * Math.max(0, p.costPricePaisa));
                            const isLow = p.isActive !== false && (p.isLowStock || p.stock <= p.lowStockLimit);
                            return (
                              <div key={p.id} className="p-4 flex items-center gap-3.5">
                                <ProductThumb
                                  src={p.photo}
                                  alt={p.name}
                                  company={p.company}
                                  unit={p.unit}
                                  className="w-12 h-12 shrink-0"
                                />
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-bold text-sm text-[#111814] truncate">{p.name}</span>
                                    {p.isActive === false ? (
                                      <span className="px-1.5 py-0.5 rounded bg-red-50 text-[#DC2626] border border-red-200 text-[10px] font-bold">
                                        Deleted
                                      </span>
                                    ) : isLow ? (
                                      <span className="px-1.5 py-0.5 rounded bg-amber-50 text-[#B45309] border border-amber-200 text-[10px] font-bold">
                                        Low Stock
                                      </span>
                                    ) : null}
                                  </div>
                                  {(p.company || p.sku) && (
                                    <div className="text-[11px] text-[#4B554E] font-mono truncate">
                                      {[p.company, p.sku ? `SKU: ${p.sku}` : ''].filter(Boolean).join(' · ')}
                                    </div>
                                  )}
                                  <div className="text-xs text-[#4B554E] mt-0.5 font-mono tabular-nums flex flex-wrap gap-x-2">
                                    <span>Buy: {formatNPR(p.costPricePaisa)}</span>
                                    <span>· Sell: {formatNPR(p.sellPricePaisa)}</span>
                                    <span>· Value: {formatNPR(lineValPaisa)}</span>
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  <div
                                    className={`font-extrabold font-mono tabular-nums text-base whitespace-nowrap ${
                                      isLow ? 'text-[#DC2626]' : 'text-[#14532D]'
                                    }`}
                                  >
                                    {p.stock} {p.unit}
                                  </div>
                                  <div className="text-[11px] text-[#4B554E]">
                                    {t.minLimit}: {p.lowStockLimit}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* TAB 4: UDHAAR KHATA */}
                {inspectTab === 'udhaar' && (
                  <div className="space-y-4">
                    <div className="bg-white rounded-2xl border border-black/10 p-4 flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#4B554E]">{t.totalMarketBaki}</span>
                      <span className="text-xl font-extrabold font-mono tabular-nums text-[#DC2626] whitespace-nowrap">
                        {formatNPR(shopUdhaar.totalOutstandingPaisa)}
                      </span>
                    </div>

                    {shopUdhaar.customers.length === 0 ? (
                      <EmptyState
                        icon={<BookOpen className="w-7 h-7" />}
                        title={t.noUdhaarTitle}
                        subtitle={t.noUdhaarSub}
                      />
                    ) : (
                      <div className="bg-white rounded-2xl border border-black/10 divide-y divide-black/5 overflow-hidden">
                        {shopUdhaar.customers.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => void handleOpenCustomer(inspectShop.id, c.id)}
                            className="w-full min-h-[64px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F7F7F4] text-left"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-sm text-[#111814] truncate">{c.name}</div>
                              <div className="text-xs text-[#4B554E] font-mono tabular-nums">
                                {c.mobile}
                                {c.lastEntryDate ? ` · ${formatNptShortDate(c.lastEntryDate)}` : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span
                                className={`font-extrabold font-mono tabular-nums text-base whitespace-nowrap ${
                                  c.balancePaisa > 0 ? 'text-[#DC2626]' : 'text-[#15803D]'
                                }`}
                              >
                                {formatNPR(Math.max(0, c.balancePaisa))}
                              </span>
                              <ChevronRight className="w-4 h-4 text-[#4B554E]" />
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </main>

      {/* Admin Read-Only Bill Receipt Sheet */}
      <BottomSheet
        open={Boolean(activeBill)}
        onClose={() => setActiveBill(null)}
        title={activeBill ? `${t.billHeading} #${activeBill.billNo}` : ''}
      >
        {activeBill && inspectShop && (
          <div className="space-y-4 text-sm">
            <div className="rounded-2xl bg-[#FDFDFB] border border-black/15 p-4 space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-[#4B554E]">{t.dateLabel}:</span>
                <span className="font-medium tabular-nums">{formatNptDateTime(activeBill.createdAt)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-[#4B554E]">{t.paymentLabel}:</span>
                <span className="font-bold text-[#14532D]">{activeBill.paymentType}</span>
              </div>
              {(activeBill.customerName || activeBill.customerMobile) && (
                <div className="flex justify-between text-xs">
                  <span className="text-[#4B554E]">{t.customerLabel}:</span>
                  <span className="font-semibold">
                    {[activeBill.customerName, activeBill.customerMobile].filter(Boolean).join(' · ')}
                  </span>
                </div>
              )}

              <div className="pt-2 border-t border-dashed border-neutral-300 space-y-1.5">
                {(activeBill.items ?? []).map((it) => (
                  <div key={it.id} className="flex justify-between gap-2 text-xs">
                    <span className="font-medium text-[#111814]">
                      {it.productName} ({it.qty} {it.unit})
                    </span>
                    <span className="font-bold font-mono tabular-nums whitespace-nowrap">
                      {formatNPR(it.amountPaisa)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-dashed border-neutral-300 flex justify-between items-center">
                <span className="font-bold">{t.totalLabel}</span>
                <span className="text-lg font-extrabold font-mono tabular-nums text-[#14532D]">
                  {formatNPR(activeBill.totalPaisa)}
                </span>
              </div>
            </div>

            {isCloudMode && overview ? (
              <button
                type="button"
                onClick={() => printBillInvoice(overview.shop, activeBill)}
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#14532D] text-white font-bold text-sm flex items-center justify-center gap-2"
              >
                <FileText className="w-4 h-4" />
                <span>{t.downloadPdf}</span>
              </button>
            ) : (
              <a
                href={`/api/admin/shops/${inspectShop.id}/bills/${activeBill.id}/pdf`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#14532D] text-white font-bold text-sm flex items-center justify-center gap-2"
              >
                <FileText className="w-4 h-4" />
                <span>{t.downloadPdf}</span>
              </a>
            )}
          </div>
        )}
      </BottomSheet>

      {/* Admin Read-Only Customer Udhaar Ledger Sheet */}
      <BottomSheet
        open={Boolean(activeCustomer)}
        onClose={() => setActiveCustomer(null)}
        title={activeCustomer?.customer.name ?? ''}
      >
        {activeCustomer && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-[#F7F7F4] flex items-center justify-between">
              <div>
                <div className="text-xs text-[#4B554E] font-mono">{activeCustomer.customer.mobile}</div>
                <div className="text-xs text-[#4B554E] mt-0.5">{t.udhaarBakiShort}</div>
              </div>
              <div className="text-xl font-extrabold font-mono tabular-nums text-[#DC2626]">
                {formatNPR(Math.max(0, activeCustomer.customer.balancePaisa))}
              </div>
            </div>

            <div className="divide-y divide-black/5 border border-black/10 rounded-2xl overflow-hidden">
              {activeCustomer.entries.map((entry) => (
                <div key={entry.id} className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                  <div>
                    <div className="font-bold text-[#111814]">
                      {entry.type === 'liya' ? t.liyaLabel : t.jamaLabel}
                    </div>
                    <div className="text-xs text-[#4B554E]">
                      {formatNptShortDate(entry.nptDate)} · {entry.paymentType}
                      {entry.note ? ` · ${entry.note}` : ''}
                    </div>
                  </div>
                  <div
                    className={`font-extrabold font-mono tabular-nums whitespace-nowrap ${
                      entry.type === 'liya' ? 'text-[#DC2626]' : 'text-[#15803D]'
                    }`}
                  >
                    {entry.type === 'liya' ? '+' : '-'}
                    {formatNPR(entry.amountPaisa)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Create Shop Sheet */}
      <BottomSheet open={createOpen} onClose={() => setCreateOpen(false)} title={t.createShop}>
        <form onSubmit={handleCreateShop} className="space-y-4">
          <div>
            <label htmlFor="adm-shop-name" className="block text-sm font-semibold text-[#111814] mb-1">
              {t.shopName}
            </label>
            <input
              id="adm-shop-name"
              type="text"
              required
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="adm-shop-addr" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.shopAddress}
              </label>
              <input
                id="adm-shop-addr"
                type="text"
                value={cAddr}
                onChange={(e) => setCAddr(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px]"
              />
            </div>
            <div>
              <label htmlFor="adm-shop-pan" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.shopPan}
              </label>
              <input
                id="adm-shop-pan"
                type="text"
                value={cPan}
                onChange={(e) => setCPan(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="adm-shop-plan" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.planLabel}
              </label>
              <select
                id="adm-shop-plan"
                value={cPlan}
                onChange={(e) => handlePlanChoiceOnCreate(e.target.value as ShopPlan)}
                className="w-full min-h-[48px] px-3 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px]"
              >
                {PLANS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="adm-shop-expiry" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.expiryLabel}
              </label>
              <input
                id="adm-shop-expiry"
                type="date"
                required
                value={cExpiry}
                onChange={(e) => setCExpiry(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] font-mono"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-black/10 space-y-3">
            <div>
              <label htmlFor="adm-owner-name" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.ownerName}
              </label>
              <input
                id="adm-owner-name"
                type="text"
                required
                value={cOwnerName}
                onChange={(e) => setCOwnerName(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="adm-owner-mob" className="block text-sm font-semibold text-[#111814] mb-1">
                  {t.ownerMobile}
                </label>
                <input
                  id="adm-owner-mob"
                  type="tel"
                  inputMode="tel"
                  required
                  value={cOwnerMobile}
                  onChange={(e) => setCOwnerMobile(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] font-mono"
                />
              </div>
              {isCloudMode ? (
                <div>
                  <label htmlFor="adm-owner-pass" className="block text-sm font-semibold text-[#111814] mb-1">
                    {t.ownerPasswordOptionalLabel}
                  </label>
                  <input
                    id="adm-owner-pass"
                    type="password"
                    minLength={6}
                    value={cOwnerPass}
                    onChange={(e) => setCOwnerPass(e.target.value)}
                    placeholder={t.passwordPlaceholder}
                    className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px]"
                  />
                </div>
              ) : (
                <div>
                  <label htmlFor="adm-owner-pass" className="block text-sm font-semibold text-[#111814] mb-1">
                    {t.ownerPassword}
                  </label>
                  <input
                    id="adm-owner-pass"
                    type="password"
                    minLength={6}
                    required
                    value={cOwnerPass}
                    onChange={(e) => setCOwnerPass(e.target.value)}
                    className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px]"
                  />
                </div>
              )}
            </div>

            {isCloudMode && (
              <div>
                <label htmlFor="adm-owner-email" className="block text-sm font-semibold text-[#111814] mb-1">
                  {t.ownerEmailOptionalLabel}
                </label>
                <input
                  id="adm-owner-email"
                  type="email"
                  placeholder={t.ownerEmailPlaceholder}
                  value={cOwnerEmail}
                  onChange={(e) => setCOwnerEmail(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px]"
                />
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={savingCreate}
            className="w-full min-h-[56px] rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-base"
          >
            {t.createShop}
          </button>
        </form>
      </BottomSheet>

      {/* Edit Plan Sheet */}
      <BottomSheet
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`${t.editPlan}: ${editTarget?.name ?? ''}`}
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="edit-plan" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.planLabel}
              </label>
              <select
                id="edit-plan"
                value={ePlan}
                onChange={(e) => setEPlan(e.target.value as ShopPlan)}
                className="w-full min-h-[48px] px-3 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px]"
              >
                {PLANS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="edit-expiry" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.expiryLabel}
              </label>
              <input
                id="edit-expiry"
                type="date"
                required
                value={eExpiry}
                onChange={(e) => setEExpiry(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] font-mono"
              />
            </div>
          </div>

          {isCloudMode ? (
            <div>
              <label htmlFor="edit-email" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.ownerEmailLabel}
              </label>
              <input
                id="edit-email"
                type="email"
                placeholder={t.ownerEmailPlaceholder}
                value={eOwnerEmail}
                onChange={(e) => setEOwnerEmail(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px]"
              />
            </div>
          ) : (
            <div>
              <label htmlFor="edit-pass" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.resetPasswordOptional}
              </label>
              <input
                id="edit-pass"
                type="password"
                minLength={6}
                value={eResetPass}
                onChange={(e) => setEResetPass(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px]"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={savingEdit}
            className="w-full min-h-[56px] rounded-xl bg-[#14532D] hover:bg-[#0F4022] text-white font-bold text-base"
          >
            {t.saveChanges}
          </button>
        </form>
      </BottomSheet>

      {/* Super Admin Account (ID & Password) Sheet */}
      <BottomSheet
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        title={t.adminAccountTitle}
      >
        {!adminAccount ? (
          <LoadingSkeleton rows={3} />
        ) : (
          <form onSubmit={handleSaveAdminAccount} className="space-y-4">
            {isCloudMode && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-[#14532D]">
                <div className="font-bold">{t.adminMobileSetupTitle}</div>
                <p className="mt-1 font-normal text-[#111814]/80">{t.adminMobileSetupHint}</p>
              </div>
            )}

            {!isCloudMode && adminAccount.envManaged && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900">
                {t.adminEnvManagedNote}
              </div>
            )}

            <div>
              <label htmlFor="adm-acc-name" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.yourName}
              </label>
              <input
                id="adm-acc-name"
                type="text"
                required
                disabled={isCloudMode || adminAccount.envManaged}
                value={accName}
                onChange={(e) => setAccName(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] disabled:opacity-60"
              />
            </div>

            <div>
              <label htmlFor="adm-acc-mobile" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.adminMobileIdLabel}
              </label>
              <input
                id="adm-acc-mobile"
                type="tel"
                inputMode="tel"
                required
                disabled={isCloudMode || adminAccount.envManaged}
                value={accMobile}
                onChange={(e) => setAccMobile(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] font-mono tabular-nums disabled:opacity-60"
              />
            </div>

            {!adminAccount.envManaged && (
              <>
                {adminAccount.hasPassword && !accGoogleToken && (
                  <div className="space-y-2">
                    <label htmlFor="adm-acc-curr" className="block text-sm font-semibold text-[#111814]">
                      {t.currentPassword}
                    </label>
                    <input
                      id="adm-acc-curr"
                      type="password"
                      required={isCloudMode}
                      value={accCurrPass}
                      onChange={(e) => setAccCurrPass(e.target.value)}
                      placeholder={t.passwordPlaceholder}
                      className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px]"
                    />
                    {!isCloudMode && (
                      <button
                        type="button"
                        onClick={() => void handleVerifyAccountWithGoogle()}
                        className="text-xs font-bold text-[#14532D] hover:underline"
                      >
                        {t.adminVerifyWithGoogle} ({adminAccount.adminEmail})
                      </button>
                    )}
                  </div>
                )}

                {accGoogleToken && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-[#14532D]">
                    Verified via Google ({adminAccount.adminEmail})
                  </div>
                )}

                <div>
                  <label htmlFor="adm-acc-new" className="block text-sm font-semibold text-[#111814] mb-1">
                    {adminAccount.hasPassword ? t.adminNewPasswordOptional : t.adminSetPasswordLabel}
                  </label>
                  <input
                    id="adm-acc-new"
                    type="password"
                    minLength={6}
                    required={!adminAccount.hasPassword || isCloudMode}
                    value={accNewPass}
                    onChange={(e) => setAccNewPass(e.target.value)}
                    placeholder={t.passwordPlaceholder}
                    className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingAccount}
                  className="w-full min-h-[52px] rounded-xl bg-[#14532D] hover:bg-[#0F4022] disabled:opacity-60 text-white font-bold text-base transition"
                >
                  {isCloudMode && !adminAccount.hasPassword ? t.adminMobileSetupButton : t.saveChanges}
                </button>
              </>
            )}
          </form>
        )}
      </BottomSheet>

      {/* Delete Shop Confirmation Sheet */}
      <BottomSheet
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deletingShop) setDeleteTarget(null);
        }}
        title={deleteTarget ? `Delete ${deleteTarget.name}?` : 'Delete Shop'}
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-red-50 border border-red-200 space-y-1.5 text-sm text-red-900">
              <div className="font-extrabold">
                {deleteTarget.name} ({deleteTarget.ownerMobile || deleteTarget.ownerEmail || 'Owner'})
              </div>
              <p className="text-xs leading-relaxed">
                This will permanently delete this shop along with all its{' '}
                <strong>{deleteTarget.productCount} products</strong>,{' '}
                <strong>{deleteTarget.billCount} bills</strong>, customers, and udhaar records. This action cannot be undone.
              </p>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={deletingShop}
                onClick={() => setDeleteTarget(null)}
                className="flex-1 min-h-[48px] rounded-xl bg-white border border-black/15 text-sm font-bold text-[#111814]"
              >
                {t.close}
              </button>
              <button
                type="button"
                disabled={deletingShop}
                onClick={() => void handleConfirmDeleteShop()}
                className="flex-1 min-h-[48px] rounded-xl bg-[#DC2626] hover:bg-red-700 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2"
              >
                <Trash2 className="w-4 h-4" />
                <span>{deletingShop ? 'Deleting...' : 'Delete Permanently'}</span>
              </button>
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
};
