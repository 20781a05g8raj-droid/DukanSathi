import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ClipboardList,
  Home,
  Package,
  Settings,
  ShoppingBag,
  Store,
} from 'lucide-react';
import type { Language } from './lib/businessRules';
import {
  api,
  type ShopDTO,
  type UserDTO,
} from './lib/api';
import {
  isBootstrapAdminUser,
  resolveCloudSession,
  updateCloudShopDetails,
} from './lib/cloudBackend';
import { DEMO_SHOP_ID } from './lib/demoSeed';
import {
  consumePendingAuthMode,
  isAuthorizedCloudUser,
  signOutCloud,
  subscribeCloudAuth,
} from './lib/supabase';
import { getTranslations } from './lib/i18n';
import { computeLocalDashboard } from './lib/localReports';
import {
  clearCachedAuthSession,
  getCachedAuthSession,
  getCachedAuthSessionSync,
  saveCachedAuthSession,
} from './lib/offlineDb';
import { registerServiceWorker } from './lib/pwa';
import { syncEngine, useSyncSnapshot } from './lib/syncEngine';
import {
  LoadingSkeleton,
  OfflineIndicator,
  PWAInstallButton,
  SyncStatusBar,
  ToastBanner,
} from './components/ui';
import { DashboardScreen, type AppTab } from './screens/DashboardScreen';
import { LoginScreen } from './screens/LoginScreen';

const AdminScreen = lazy(() => import('./screens/AdminScreen').then((m) => ({ default: m.AdminScreen })));
const HisaabScreen = lazy(() => import('./screens/HisaabScreen').then((m) => ({ default: m.HisaabScreen })));
const SellScreen = lazy(() => import('./screens/SellScreen').then((m) => ({ default: m.SellScreen })));
const SettingsScreen = lazy(() => import('./screens/SettingsScreen').then((m) => ({ default: m.SettingsScreen })));
const StockScreen = lazy(() => import('./screens/StockScreen').then((m) => ({ default: m.StockScreen })));
const UdhaarScreen = lazy(() => import('./screens/UdhaarScreen').then((m) => ({ default: m.UdhaarScreen })));

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserDTO | null>(null);
  const [shop, setShop] = useState<ShopDTO | null>(null);
  const [cloudContext, setCloudContext] = useState<{ shopDocId: string; ownerUid: string } | null>(null);
  const [isCloudSession, setIsCloudSession] = useState(false);
  const [adminClaimed, setAdminClaimed] = useState(true);
  const [supportPhone, setSupportPhone] = useState('9821863885');
  const [blockedReason, setBlockedReason] = useState<string | undefined>(undefined);

  const [lang, setLang] = useState<Language>('ne');
  const [tab, setTab] = useState<AppTab>('home');
  const [sellMode, setSellMode] = useState<'pos' | 'notebook'>('pos');
  const [hisaabMode, setHisaabMode] = useState<'daily' | 'monthly' | 'notebook'>('daily');
  const [dataLoading, setDataLoading] = useState(false);

  const { status: syncStatus, snapshot } = useSyncSnapshot();

  const [toast, setToast] = useState<{ id: number; message: string; type: 'success' | 'error' } | null>(
    null
  );

  const notify = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    const id = Date.now();
    setToast({ id, message, type });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3200);
  }, []);

  useEffect(() => {
    registerServiceWorker();
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (!user) {
      document.title = 'Shop Billing, Udhaar & Stock App for Nepal | DukaanSathi';
      return;
    }
    if (user.role === 'admin') {
      document.title = 'Super Admin | DukaanSathi';
      return;
    }
    const labels: Record<AppTab, string> = {
      home: 'Dashboard',
      sell: 'Billing',
      stock: 'Stock',
      udhaar: 'Udhaar Khata',
      hisaab: 'Hisaab Reports',
      settings: 'Settings',
    };
    document.title = `${labels[tab]} | DukaanSathi`;
  }, [user, tab]);

  useEffect(() => {
    syncEngine.setActiveShopMeta(shop);
  }, [shop]);

  const hydrateShopWorkspace = useCallback(
    async (
      shopId: number,
      options?: { cloudContext?: { shopDocId: string; ownerUid: string } | null; demoMode?: boolean }
    ) => {
      setDataLoading(true);
      try {
        await syncEngine.initShop(shopId, options);
      } catch (err) {
        if (navigator.onLine) {
          notify(err instanceof Error ? err.message : 'Failed to load shop data.', 'error');
        }
      } finally {
        setDataLoading(false);
      }
    },
    [notify]
  );

  const checkSession = useCallback(async () => {
    const syncCached = getCachedAuthSessionSync();
    const cachedAuth = syncCached ?? (await getCachedAuthSession());

    // Clear any previously cached Demo Shop session so users land cleanly on real login
    if (cachedAuth?.user && cachedAuth.shop && cachedAuth.shop.id === DEMO_SHOP_ID) {
      await clearCachedAuthSession();
    }

    const validCachedShop =
      cachedAuth?.user &&
      cachedAuth.user.role !== 'admin' &&
      cachedAuth.shop &&
      cachedAuth.shop.id !== DEMO_SHOP_ID
        ? cachedAuth
        : null;

    // Instant stale-while-revalidate boot: render shop workspace immediately from local cache
    if (validCachedShop && validCachedShop.shop) {
      setUser(validCachedShop.user);
      setShop(validCachedShop.shop);
      if (validCachedShop.shop.language) setLang(validCachedShop.shop.language);
      setBooting(false);
      // Local IndexedDB read returns instantly and does not block on network
      await hydrateShopWorkspace(validCachedShop.shop.id);
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return;
      }
    } else {
      setBooting(true);
    }

    // Revalidate Supabase Auth (in background if already showing cached shop)
    let authSettled = false;
    const unsubscribe = subscribeCloudAuth(async (cloudUser) => {
      if (authSettled) return;
      authSettled = true;
      unsubscribe();

      if (isAuthorizedCloudUser(cloudUser) && cloudUser) {
        try {
          const pendingMode = consumePendingAuthMode();
          const preferMode =
            pendingMode ??
            (cachedAuth?.user?.role === 'admin' || isBootstrapAdminUser(cloudUser) ? 'admin' : 'shop');
          const resolved = await resolveCloudSession(cloudUser, { preferMode });
          if (resolved.blockedReason) {
            await signOutCloud().catch(() => {});
            await clearCachedAuthSession().catch(() => {});
            syncEngine.clearShop();
            setBlockedReason(resolved.blockedReason);
            setUser(null);
            setShop(null);
            setCloudContext(null);
            setIsCloudSession(false);
            setBooting(false);
            return;
          }
          const nextCtx =
            resolved.shopDocId ? { shopDocId: resolved.shopDocId, ownerUid: resolved.ownerUid } : null;
          setUser(resolved.user);
          setShop(resolved.shop);
          setCloudContext(nextCtx);
          setIsCloudSession(true);
          setBlockedReason(undefined);
          if (resolved.shop?.language) setLang(resolved.shop.language);
          await saveCachedAuthSession({
            user: resolved.user,
            shop: resolved.shop,
            savedAt: new Date().toISOString(),
          });
          if (resolved.user.role !== 'admin' && resolved.shop && nextCtx) {
            if (validCachedShop?.shop?.id === resolved.shop.id) {
              syncEngine.setCloudContext(nextCtx);
              void syncEngine.syncNow();
            } else {
              await hydrateShopWorkspace(resolved.shop.id, { cloudContext: nextCtx });
            }
          }
          setBooting(false);
          return;
        } catch (err) {
          console.warn('Cloud session restore failed:', err);
          if (validCachedShop) {
            setBooting(false);
            return;
          }
        }
      }

      // If already booted from valid local shop cache and offline, keep workspace alive
      if (validCachedShop && typeof navigator !== 'undefined' && !navigator.onLine) {
        setBooting(false);
        return;
      }

      // Optional legacy local Express backend check with fast 1.5s timeout so Vercel 404 never hangs boot
      try {
        const s = await Promise.race([
          api.getSession(),
          new Promise<never>((_, reject) =>
            window.setTimeout(() => reject(new Error('Legacy session check timed out')), 1500)
          ),
        ]);
        setAdminClaimed(s.adminClaimed);
        setSupportPhone(s.supportPhone && !s.supportPhone.includes('9800000000') ? s.supportPhone : '9821863885');
        setBlockedReason(s.blockedReason);
        if (s.authenticated && s.user) {
          setUser(s.user);
          setShop(s.shop);
          setCloudContext(null);
          setIsCloudSession(false);
          if (s.shop?.language) setLang(s.shop.language);
          await saveCachedAuthSession({
            user: s.user,
            shop: s.shop,
            savedAt: new Date().toISOString(),
          });
          if (s.user.role !== 'admin' && s.shop && validCachedShop?.shop?.id !== s.shop.id) {
            await hydrateShopWorkspace(s.shop.id);
          }
        } else {
          await clearCachedAuthSession();
          syncEngine.clearShop();
          setUser(null);
          setShop(null);
          setCloudContext(null);
          setIsCloudSession(false);
        }
      } catch {
        // Static hosting (Vercel 404) or offline: keep cached shop if offline, else show LoginScreen cleanly
        if (!validCachedShop) {
          setUser(null);
          setShop(null);
          setCloudContext(null);
          setIsCloudSession(false);
        } else if (typeof navigator !== 'undefined' && navigator.onLine && !cloudUser) {
          // Signed out online with no legacy session: clear stale cache
          await clearCachedAuthSession();
          syncEngine.clearShop();
          setUser(null);
          setShop(null);
          setCloudContext(null);
          setIsCloudSession(false);
        }
      } finally {
        setBooting(false);
      }
    });
  }, [hydrateShopWorkspace]);

  useEffect(() => {
    void checkSession();
  }, [checkSession]);

  const dashboard = useMemo(
    () =>
      computeLocalDashboard({
        products: snapshot.products,
        bills: snapshot.bills,
        customers: snapshot.customers,
        udhaarEntries: snapshot.udhaarEntries,
      }),
    [snapshot]
  );

  const products = snapshot.products;

  const handleToggleLanguage = async (nextLang: Language) => {
    setLang(nextLang);
    if (shop) {
      const updatedShop = { ...shop, language: nextLang };
      setShop(updatedShop);
      if (user) {
        void saveCachedAuthSession({ user, shop: updatedShop, savedAt: new Date().toISOString() });
      }
      if (cloudContext) {
        void updateCloudShopDetails(cloudContext.shopDocId, { language: nextLang }).catch(() => {});
      } else if (shop.id !== DEMO_SHOP_ID) {
        try {
          await api.setLanguage(nextLang);
        } catch {
          // local toggle already active
        }
      }
    }
  };

  const handleLogout = async () => {
    await signOutCloud().catch(() => {});
    if (!isCloudSession && shop?.id !== DEMO_SHOP_ID) {
      await api.logout().catch(() => {});
    }
    await clearCachedAuthSession();
    syncEngine.clearShop();
    setUser(null);
    setShop(null);
    setCloudContext(null);
    setIsCloudSession(false);
    setTab('home');
    setBlockedReason(undefined);
    const s = await api.getSession().catch(() => null);
    if (s) setAdminClaimed(s.adminClaimed);
  };

  const t = getTranslations(lang);

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F7F7F4] p-4 sm:p-8 max-w-4xl mx-auto">
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <OfflineIndicator message={t.offlineBanner} pendingCount={syncStatus.pendingCount} />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
        <LoginScreen
          lang={lang}
          onToggleLang={(l) => setLang(l)}
          adminClaimed={adminClaimed}
          supportPhone={supportPhone}
          initialBlockedReason={blockedReason}
          onSuccess={(loggedUser, loggedShop, options) => {
            const nextCtx = options?.cloudContext ?? null;
            setUser(loggedUser);
            setShop(loggedShop);
            setCloudContext(nextCtx);
            setIsCloudSession(Boolean(options?.isCloud));
            setBlockedReason(undefined);
            if (loggedShop?.language) setLang(loggedShop.language);
            void saveCachedAuthSession({
              user: loggedUser,
              shop: loggedShop,
              savedAt: new Date().toISOString(),
            });
            if (loggedUser.role !== 'admin' && loggedShop) {
              setTab('home');
              void hydrateShopWorkspace(loggedShop.id, {
                cloudContext: nextCtx,
                demoMode: Boolean(options?.isDemo) || loggedShop.id === DEMO_SHOP_ID,
              });
            }
          }}
        />
      </>
    );
  }

  if (user.role === 'admin') {
    return (
      <>
        <OfflineIndicator message={t.offlineBanner} pendingCount={syncStatus.pendingCount} />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
        <Suspense fallback={<div className="min-h-screen bg-[#F7F7F4] p-4 sm:p-8 max-w-4xl mx-auto"><LoadingSkeleton rows={6} /></div>}>
          <AdminScreen
            lang={lang}
            isCloudMode={isCloudSession}
            adminUid={cloudContext?.ownerUid ?? null}
            onToggleLang={(l) => setLang(l)}
            onLogout={() => void handleLogout()}
            onNotify={notify}
          />
        </Suspense>
      </>
    );
  }

  if (!shop) return null;

  const navItems: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: t.navHome, icon: <Home className="w-5 h-5" /> },
    { id: 'sell', label: t.navSell, icon: <ShoppingBag className="w-5 h-5" /> },
    { id: 'stock', label: t.navStock, icon: <Package className="w-5 h-5" /> },
    { id: 'udhaar', label: t.navUdhaar, icon: <BookOpen className="w-5 h-5" /> },
    { id: 'hisaab', label: t.navHisaab, icon: <ClipboardList className="w-5 h-5" /> },
  ];

  return (
    <div className="min-h-screen bg-[#F7F7F4] flex flex-col lg:flex-row">
      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

      {/* Desktop Left Sidebar (260px) */}
      <aside className="hidden lg:flex lg:w-[260px] lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-black/10 z-30">
        <div className="p-5 border-b border-black/10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#14532D] text-white flex items-center justify-center shrink-0 overflow-hidden">
            {shop.logo ? (
              <img src={shop.logo} alt={shop.name} width={40} height={40} className="w-full h-full object-cover" />
            ) : (
              <Store className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="font-extrabold text-base text-[#111814] truncate">{shop.name}</div>
            <div className="text-xs text-[#4B554E] truncate">{t.appName}</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="Primary Navigation">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full min-h-[48px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-bold transition ${
                  active
                    ? 'bg-[#14532D] text-white'
                    : 'text-[#111814] hover:bg-[#F1F1EC]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setTab('settings')}
            className={`w-full min-h-[48px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-bold transition ${
              tab === 'settings'
                ? 'bg-[#14532D] text-white'
                : 'text-[#111814] hover:bg-[#F1F1EC]'
            }`}
          >
            <Settings className="w-5 h-5" />
            <span>{t.navSettings}</span>
          </button>
        </nav>

        <div className="p-4 border-t border-black/10 space-y-2.5">
          <PWAInstallButton label={t.installApp} />
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#F1F1EC] rounded-xl">
            <button
              type="button"
              onClick={() => void handleToggleLanguage('ne')}
              className={`min-h-[36px] rounded-lg text-xs font-bold transition ${
                lang === 'ne' ? 'bg-white text-[#14532D] shadow-sm' : 'text-[#4B554E]'
              }`}
            >
              नेपाली
            </button>
            <button
              type="button"
              onClick={() => void handleToggleLanguage('en')}
              className={`min-h-[36px] rounded-lg text-xs font-bold transition ${
                lang === 'en' ? 'bg-white text-[#14532D] shadow-sm' : 'text-[#4B554E]'
              }`}
            >
              English
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 lg:pl-[260px] flex flex-col min-h-screen">
        {/* Mobile Compact Top Bar (48px) */}
        <header className="lg:hidden sticky top-0 z-30 h-12 bg-white/95 backdrop-blur-sm border-b border-black/10 px-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setTab('home')}
            className="flex items-center gap-2 min-w-0 text-left"
          >
            <div className="w-7 h-7 rounded-lg bg-[#14532D] text-white flex items-center justify-center shrink-0 overflow-hidden">
              {shop.logo ? (
                <img src={shop.logo} alt={shop.name} width={28} height={28} className="w-full h-full object-cover" />
              ) : (
                <Store className="w-4 h-4" />
              )}
            </div>
            <span className="font-extrabold text-sm text-[#111814] truncate">{t.appName}</span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton label={t.installApp} compact />
            <button
              type="button"
              onClick={() => void handleToggleLanguage(lang === 'ne' ? 'en' : 'ne')}
              aria-label="Toggle Language"
              className="min-h-[38px] px-2.5 rounded-lg bg-[#F1F1EC] text-xs font-bold text-[#14532D] whitespace-nowrap"
            >
              {lang === 'ne' ? 'EN' : 'ने'}
            </button>
            <button
              type="button"
              onClick={() => setTab('settings')}
              aria-label={t.navSettings}
              className={`min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center ${
                tab === 'settings' ? 'bg-[#14532D] text-white' : 'bg-[#F1F1EC] text-[#111814]'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Sync Status Bar (Always clear: Online/Offline + Pending count) */}
        <SyncStatusBar
          isOnline={syncStatus.isOnline}
          isSyncing={syncStatus.isSyncing}
          pendingCount={syncStatus.pendingCount}
          onlineSavedText={t.syncOnlineSaved}
          syncingText={t.syncSyncing}
          pendingOnlineText={t.syncPendingOnline}
          offlineSavedText={t.syncOfflineSaved}
          pendingLabel={t.syncPendingCountLabel}
        />

        {/* Scrollable Content */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 pt-4 sm:px-6 sm:pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-8">
          <Suspense fallback={<LoadingSkeleton rows={5} />}>
          {tab === 'home' && (
            <DashboardScreen
              lang={lang}
              shop={shop}
              data={dashboard}
              productCount={products.filter((p) => p.isActive !== false).length}
              loading={dataLoading && products.length === 0}
              onNavigate={(nextTab) => setTab(nextTab)}
              onOpenNotebookWriter={() => {
                setSellMode('notebook');
                setTab('sell');
              }}
              onOpenNotebookRecords={() => {
                setHisaabMode('notebook');
                setTab('hisaab');
              }}
            />
          )}

          {tab === 'sell' && (
            <SellScreen
              lang={lang}
              shop={shop}
              userRole={user.role}
              products={products}
              loading={dataLoading && products.length === 0}
              initialMode={sellMode}
              onModeChange={setSellMode}
              onOpenNotebookRecords={() => {
                setHisaabMode('notebook');
                setTab('hisaab');
              }}
              onGoToStock={() => setTab('stock')}
              onSaleCompleted={() => {}}
              onNotify={notify}
            />
          )}

          {tab === 'stock' && (
            <StockScreen
              lang={lang}
              products={products}
              loading={dataLoading && products.length === 0}
              onRefresh={() => void syncEngine.syncNow()}
              onNotify={notify}
            />
          )}

          {tab === 'udhaar' && (
            <UdhaarScreen
              lang={lang}
              shop={shop}
              onGoToSell={() => setTab('sell')}
              onUdhaarUpdated={() => {}}
              onNotify={notify}
            />
          )}

          {tab === 'hisaab' && (
            <HisaabScreen
              lang={lang}
              shop={shop}
              userRole={user.role}
              initialMode={hisaabMode}
              onModeChange={setHisaabMode}
              onWriteNotebook={() => {
                setSellMode('notebook');
                setTab('sell');
              }}
              onReportMutated={() => void syncEngine.syncNow()}
              onNotify={notify}
            />
          )}

          {tab === 'settings' && (
            <SettingsScreen
              lang={lang}
              shop={shop}
              onToggleLang={(l) => void handleToggleLanguage(l)}
              onShopUpdated={(updated) => {
                setShop(updated);
                syncEngine.setActiveShopMeta(updated);
                if (user) {
                  void saveCachedAuthSession({ user, shop: updated, savedAt: new Date().toISOString() });
                }
              }}
              onLogout={() => void handleLogout()}
              onNotify={notify}
            />
          )}
          </Suspense>
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation (5 Tabs) */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-black/10 pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`h-full flex flex-col items-center justify-center gap-0.5 px-1 transition ${
                  active ? 'text-[#14532D]' : 'text-[#4B554E]'
                }`}
              >
                <div
                  className={`px-3 py-1 rounded-full transition ${
                    active ? 'bg-emerald-100 text-[#14532D]' : ''
                  }`}
                >
                  {item.icon}
                </div>
                <span className={`text-[11px] leading-none truncate ${active ? 'font-extrabold' : 'font-semibold'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
