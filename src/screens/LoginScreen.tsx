import React, { useState } from 'react';
import { Chrome, Eye, EyeOff, Lock, Phone, ShieldCheck, Store, User } from 'lucide-react';
import type { Language } from '../lib/businessRules';
import type { ShopDTO, UserDTO } from '../lib/api';
import { resolveCloudSession } from '../lib/cloudBackend';
import {
  type CloudAuthUser,
  formatCloudAuthError,
  registerWithMobilePassword,
  signInWithGoogleOAuth,
  signInWithMobilePassword,
  signOutCloud,
  SUPER_ADMIN_MOBILE_ID,
} from '../lib/supabase';
import { getTranslations } from '../lib/i18n';
import { PWAInstallButton } from '../components/ui';

export interface LoginSuccessOptions {
  isCloud?: boolean;
  isDemo?: boolean;
  cloudContext?: { shopDocId: string; ownerUid: string } | null;
}

export const LoginScreen: React.FC<{
  lang: Language;
  onToggleLang: (lang: Language) => void;
  adminClaimed: boolean;
  supportPhone: string;
  initialBlockedReason?: string;
  onSuccess: (user: UserDTO, shop: ShopDTO | null, options?: LoginSuccessOptions) => void;
}> = ({ lang, onToggleLang, supportPhone, initialBlockedReason, onSuccess }) => {
  const t = getTranslations(lang);
  const [tab, setTab] = useState<'shop' | 'admin'>('shop');
  const [shopAuthMode, setShopAuthMode] = useState<'login' | 'register'>('login');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [shopName, setShopName] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialBlockedReason ?? null);
  const [errorSupportPhone, setErrorSupportPhone] = useState<string | null>(
    initialBlockedReason ? supportPhone : null
  );

  const finishCloudLogin = async (
    cloudUser: CloudAuthUser,
    mode: 'shop' | 'admin',
    hints?: { shopNameHint?: string; ownerNameHint?: string }
  ) => {
    const resolved = await resolveCloudSession(cloudUser, {
      preferMode: mode,
      ...hints,
    });
    if (resolved.blockedReason) {
      await signOutCloud().catch(() => {});
      setError(resolved.blockedReason);
      setErrorSupportPhone(supportPhone);
      return;
    }
    onSuccess(resolved.user, resolved.shop, {
      isCloud: true,
      cloudContext: resolved.shopDocId
        ? { shopDocId: resolved.shopDocId, ownerUid: resolved.ownerUid }
        : { shopDocId: '', ownerUid: resolved.ownerUid },
    });
  };

  const handleGoogleSignIn = async (mode: 'shop' | 'admin') => {
    setError(null);
    setErrorSupportPhone(null);
    setLoading(true);
    try {
      await signInWithGoogleOAuth(mode);
    } catch (err) {
      setError(formatCloudAuthError(err));
      setLoading(false);
    }
  };

  const handleMobileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorSupportPhone(null);
    setLoading(true);
    try {
      if (tab === 'shop' && shopAuthMode === 'register') {
        const cloudUser = await registerWithMobilePassword(mobile, password);
        await finishCloudLogin(cloudUser, 'shop', {
          ownerNameHint: ownerName.trim(),
          shopNameHint: shopName.trim(),
        });
      } else {
        const cloudUser = await signInWithMobilePassword(mobile, password);
        await finishCloudLogin(cloudUser, tab);
      }
    } catch (err) {
      setError(formatCloudAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const isRegister = tab === 'shop' && shopAuthMode === 'register';

  return (
    <div className="min-h-screen bg-[#F7F7F4] flex flex-col justify-between px-4 py-6 sm:px-6">
      {/* Top Language Toggle */}
      <div className="max-w-md w-full mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#14532D] text-white flex items-center justify-center shadow-sm">
            <Store className="w-5 h-5" />
          </div>
          <div>
            <div className="font-extrabold text-lg tracking-tight text-[#111814] leading-tight">
              {t.appName}
            </div>
            <div className="text-xs text-[#4B554E]">{t.tagline}</div>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EBEBE4] border border-black/5 shrink-0">
          <button
            type="button"
            onClick={() => onToggleLang('ne')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
              lang === 'ne' ? 'bg-white text-[#14532D] shadow-sm' : 'text-[#4B554E]'
            }`}
          >
            नेपाली
          </button>
          <button
            type="button"
            onClick={() => onToggleLang('en')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
              lang === 'en' ? 'bg-white text-[#14532D] shadow-sm' : 'text-[#4B554E]'
            }`}
          >
            English
          </button>
        </div>
      </div>

      {/* Main Card */}
      <main className="max-w-md w-full mx-auto my-6">
        <div className="bg-white rounded-3xl border border-black/10 shadow-sm p-6 sm:p-7">
          {/* Segmented Mode Switch */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#F1F1EC] rounded-xl mb-5">
            <button
              type="button"
              onClick={() => {
                setTab('shop');
                if (mobile === SUPER_ADMIN_MOBILE_ID || mobile === '9800000000') setMobile('');
                setPassword('');
                setError(null);
                setErrorSupportPhone(null);
              }}
              className={`min-h-[44px] rounded-lg text-sm font-semibold transition flex items-center justify-center gap-2 whitespace-nowrap ${
                tab === 'shop' ? 'bg-white text-[#14532D] shadow-sm' : 'text-[#4B554E]'
              }`}
            >
              <Store className="w-4 h-4" />
              <span>{t.loginShopTab}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('admin');
                setShopAuthMode('login');
                if (!mobile || mobile === '9800000001') {
                  setMobile(SUPER_ADMIN_MOBILE_ID);
                }
                setPassword('');
                setError(null);
                setErrorSupportPhone(null);
              }}
              className={`min-h-[44px] rounded-lg text-sm font-semibold transition flex items-center justify-center gap-2 whitespace-nowrap ${
                tab === 'admin' ? 'bg-white text-[#14532D] shadow-sm' : 'text-[#4B554E]'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{t.loginAdminTab}</span>
            </button>
          </div>

          <h2 className="text-xl font-bold text-[#111814]">
            {tab === 'admin' ? t.adminLoginTitle : t.loginTitle}
          </h2>

          {error && (() => {
            const isPendingApproval = /pending|awaiting/i.test(error) && /approval/i.test(error);
            return (
              <div
                role="alert"
                className={`mt-4 p-3.5 rounded-xl border text-sm font-medium break-words ${
                  isPendingApproval
                    ? 'bg-amber-50 border-amber-300 text-amber-950'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                <p>{error}</p>
                {errorSupportPhone && (
                  <p className="mt-1.5 text-xs font-semibold">
                    {t.needHelp}{' '}
                    <a href={`tel:${errorSupportPhone}`} className="underline">
                      {errorSupportPhone}
                    </a>
                  </p>
                )}
              </div>
            );
          })()}

          {/* Free Supabase Mobile Number + Password Form (No SMS needed!) */}
          <form onSubmit={handleMobileSubmit} className="mt-5 space-y-3.5">
            {tab === 'shop' && (
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#F7F7F4] border border-black/5 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setShopAuthMode('login');
                    setError(null);
                  }}
                  className={`min-h-[38px] rounded-lg text-xs font-bold transition ${
                    shopAuthMode === 'login' ? 'bg-white text-[#14532D] shadow-sm' : 'text-[#4B554E]'
                  }`}
                >
                  {t.loginTabShort}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShopAuthMode('register');
                    setError(null);
                  }}
                  className={`min-h-[38px] rounded-lg text-xs font-bold transition ${
                    shopAuthMode === 'register' ? 'bg-white text-[#14532D] shadow-sm' : 'text-[#4B554E]'
                  }`}
                >
                  {t.registerTab}
                </button>
              </div>
            )}

            {isRegister && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-owner" className="block text-sm font-semibold text-[#111814] mb-1">
                    {t.yourName}
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#4B554E] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="reg-owner"
                      type="text"
                      required
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      className="w-full min-h-[48px] pl-10 pr-3 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] text-[#111814] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="reg-shop" className="block text-sm font-semibold text-[#111814] mb-1">
                    {t.shopName}
                  </label>
                  <input
                    id="reg-shop"
                    type="text"
                    required
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] text-[#111814] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="login-mobile" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.mobileLabel}
              </label>
              <div className="relative">
                <Phone className="w-5 h-5 text-[#4B554E] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-mobile"
                  type="tel"
                  inputMode="tel"
                  autoComplete="username"
                  required
                  placeholder={t.mobilePlaceholder}
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className="w-full min-h-[50px] pl-11 pr-4 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] font-mono tabular-nums text-[#111814] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.passwordLabel}
              </label>
              <div className="relative">
                <Lock className="w-5 h-5 text-[#4B554E] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type={showPass ? 'text' : 'password'}
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                  required
                  minLength={isRegister ? 6 : 1}
                  placeholder={t.passwordPlaceholder}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[50px] pl-11 pr-12 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] text-[#111814] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 text-[#4B554E] hover:text-[#111814]"
                >
                  {showPass ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[52px] rounded-xl bg-[#14532D] hover:bg-[#0F4022] disabled:opacity-60 text-white font-bold text-sm sm:text-base shadow-sm active:scale-[0.99] transition"
            >
              {loading ? t.loggingIn : isRegister ? t.registerShopButton : t.loginButton}
            </button>
          </form>

          {/* Divider */}
          <div className="my-4 flex items-center gap-3 text-xs text-[#4B554E]">
            <div className="h-px flex-1 bg-black/10" />
            <span>{t.orContinueWith}</span>
            <div className="h-px flex-1 bg-black/10" />
          </div>

          {/* Google Sign-In */}
          <button
            type="button"
            onClick={() => void handleGoogleSignIn(tab)}
            disabled={loading}
            className="w-full min-h-[50px] px-4 rounded-xl bg-white hover:bg-[#F7F7F4] border border-black/15 disabled:opacity-60 text-[#111814] font-bold text-sm flex items-center justify-center gap-2.5 transition"
          >
            <Chrome className="w-5 h-5 text-[#14532D] shrink-0" />
            <span>{tab === 'admin' ? t.adminGoogleSignIn : t.googleLoginBtn}</span>
          </button>
        </div>
        <div className="mt-4">
          <PWAInstallButton label={t.installApp} />
        </div>
      </main>

      {/* Public Product Overview (SEO-friendly, bilingual, below the fold) */}
      <section
        aria-labelledby="ds-overview-heading"
        className="max-w-3xl w-full mx-auto mt-10 mb-8 bg-white rounded-3xl border border-black/10 p-6 sm:p-8 space-y-6"
      >
        <div className="space-y-2">
          <h1
            id="ds-overview-heading"
            className="text-xl sm:text-2xl font-extrabold text-[#111814] tracking-tight"
          >
            {lang === 'ne'
              ? 'नेपालका साना पसलहरूका लागि सरल बिलिङ, उधारो खाता र स्टक एप — दुकानसाथी'
              : 'Shop Billing, Udhaar Khata & Stock App for Nepal — DukaanSathi'}
          </h1>
          <p className="text-sm text-[#4B554E] leading-relaxed">
            {lang === 'ne'
              ? 'दुकानसाथी (DukaanSathi) किराना, आयुर्वेदिक र खुद्रा पसलहरूका लागि बनाइएको मोबाइल-मैत्री डिजिटल पसल सहायक हो। एकै ट्यापमा बिल बनाउनुहोस्, उधारो खाता मिलाउनुहोस्, स्टक अलर्ट पाउनुहोस् र PDF रसिद WhatsApp मा पठाउनुहोस्।'
              : 'DukaanSathi is a mobile-first, bilingual (Nepali and English) shop management web app built for kirana stores, Ayurvedic shops, and small retailers in Nepal. Create fast bills, organize customer credit, track inventory, and share invoice PDFs directly from your phone.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="rounded-2xl bg-[#F7F7F4] border border-black/5 p-4">
            <h2 className="font-bold text-[#14532D] mb-1">
              {lang === 'ne' ? 'एक-ट्याप बिलिङ र POS' : 'One-Tap Billing & POS'}
            </h2>
            <p className="text-[#4B554E] leading-relaxed">
              {lang === 'ne'
                ? 'नगद, eSewa, Khalti र उधारोको छुट्टाछुट्टै हिसाब, फिर्ता रकम सुझाव र आंशिक भुक्तानी सहित छिटो बिल बनाउनुहोस्।'
                : 'Fast mobile checkout with instant totals, cash change suggestions, partial payments, and automatic stock deduction across Cash, eSewa, Khalti, and Udhaar.'}
            </p>
          </div>
          <div className="rounded-2xl bg-[#F7F7F4] border border-black/5 p-4">
            <h2 className="font-bold text-[#14532D] mb-1">
              {lang === 'ne' ? 'उधारो खाता (FIFO जमा सिङ्क)' : 'Digital Udhaar Khata'}
            </h2>
            <p className="text-[#4B554E] leading-relaxed">
              {lang === 'ne'
                ? 'ग्राहकको बाँकी रकम, जमा भुक्तानी (पुराना बिलमा स्वतः समायोजन) र म्याद नाघेको उधारो तुरुन्तै हेर्नुहोस्।'
                : 'Track every customer balance in one searchable ledger. Record Jama repayments with automatic FIFO allocation across unpaid bills and spot overdue accounts easily.'}
            </p>
          </div>
          <div className="rounded-2xl bg-[#F7F7F4] border border-black/5 p-4">
            <h2 className="font-bold text-[#14532D] mb-1">
              {lang === 'ne' ? 'स्टक र कम स्टक अलर्ट' : 'Stock & Low-Stock Alerts'}
            </h2>
            <p className="text-[#4B554E] leading-relaxed">
              {lang === 'ne'
                ? 'माल आएको प्रविष्टि गर्नुहोस्, सामानको फोटो राख्नुहोस् र स्टक सकिनु अघि नै अलर्ट पाउनुहोस्।'
                : 'Manage product quantities, purchase entries ("Maal Aaya"), and minimum thresholds so fast-moving goods never run out unexpectedly.'}
            </p>
          </div>
          <div className="rounded-2xl bg-[#F7F7F4] border border-black/5 p-4">
            <h2 className="font-bold text-[#14532D] mb-1">
              {lang === 'ne' ? 'अफलाइन PWA र क्लाउड सिङ्क' : 'Offline-First PWA & Cloud Sync'}
            </h2>
            <p className="text-[#4B554E] leading-relaxed">
              {lang === 'ne'
                ? 'इन्टरनेट नभएको बेला पनि काम गर्छ र नेट आउँदा Supabase क्लाउडमा सुरक्षित रूपमा सिङ्क हुन्छ।'
                : 'Built for real 4G and intermittent connectivity in Nepal. Save bills locally offline and sync automatically to Supabase cloud storage when back online.'}
            </p>
          </div>
        </div>
      </section>

      {/* Footer Support */}
      <footer className="max-w-md w-full mx-auto text-center text-xs text-[#4B554E] pb-2">
        <p>
          {t.needHelp}{' '}
          <a
            href={`tel:${supportPhone}`}
            className="font-semibold text-[#111814] tabular-nums hover:underline"
          >
            {supportPhone}
          </a>
        </p>
        <p className="mt-1">© {new Date().getFullYear()} DukaanSathi · Nepal</p>
      </footer>
    </div>
  );
};
