import React, { useState } from 'react';
import { Chrome, Eye, EyeOff, Lock, Phone, ShieldCheck, Store, User } from 'lucide-react';
import type { Language } from '../lib/businessRules';
import { api, ApiError, type ShopDTO, type UserDTO } from '../lib/api';
import { resolveCloudSession } from '../lib/cloudBackend';
import { buildDemoAuthSession } from '../lib/demoSeed';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  formatFirebaseAuthError,
  signInWithGooglePopup,
  signOutFirebase,
  SUPER_ADMIN_MOBILE_ID,
} from '../lib/firebase';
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
}> = ({ lang, onToggleLang, adminClaimed, supportPhone, initialBlockedReason, onSuccess }) => {
  const t = getTranslations(lang);
  const [tab, setTab] = useState<'shop' | 'admin'>('shop');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [adminName, setAdminName] = useState('Raaz (Super Admin)');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialBlockedReason ?? null);
  const [errorSupportPhone, setErrorSupportPhone] = useState<string | null>(
    initialBlockedReason ? supportPhone : null
  );

  const handleGoogleSignIn = async (mode: 'shop' | 'admin') => {
    setError(null);
    setErrorSupportPhone(null);
    setLoading(true);
    try {
      const googleUser = await signInWithGooglePopup();
      const resolved = await resolveCloudSession(googleUser, { preferMode: mode });
      if (resolved.blockedReason) {
        await signOutFirebase().catch(() => {});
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
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorSupportPhone(null);
    setLoading(true);
    try {
      const res = await api.login(mobile, password, tab);
      onSuccess(res.user, res.shop, { isCloud: false });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 404) {
          setError(t.staticHostHint);
        } else {
          setError(err.message);
          if (err.supportPhone) setErrorSupportPhone(err.supportPhone);
        }
      } else {
        setError('Unable to sign in. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.claimAdmin({ name: adminName, mobile, password });
      onSuccess(res.user, res.shop, { isCloud: false });
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setError(t.staticHostHint);
      } else {
        setError(err instanceof Error ? err.message : 'Could not create admin account.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDemoFill = async () => {
    setTab('shop');
    setError(null);
    setErrorSupportPhone(null);
    setLoading(true);
    try {
      // Instant standalone local Demo Shop (works offline and on static Vercel with zero 404!)
      const demo = buildDemoAuthSession();
      onSuccess(demo.user, demo.shop, { isDemo: true, isCloud: false, cloudContext: null });
    } finally {
      setLoading(false);
    }
  };

  const showClaimForm = tab === 'admin' && !adminClaimed;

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

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EBEBE4] border border-black/5">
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
      <div className="max-w-md w-full mx-auto my-6">
        <div className="bg-white rounded-3xl border border-black/10 shadow-sm p-6 sm:p-7">
          {/* Segmented Mode Switch */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#F1F1EC] rounded-xl mb-6">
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

          <h1 className="text-xl font-bold text-[#111814]">
            {showClaimForm ? t.adminClaimTitle : tab === 'admin' ? t.adminLoginTitle : t.loginTitle}
          </h1>
          {tab === 'admin' && (
            <p className="text-xs text-[#4B554E] mt-1 font-mono tabular-nums">
              ID: {SUPER_ADMIN_MOBILE_ID} · {BOOTSTRAP_ADMIN_EMAIL}
            </p>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-medium break-words"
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
          )}

          {/* PRIMARY CLOUD SIGN-IN (Works 100% standalone on Vercel + Firebase) */}
          <div className="mt-5 space-y-3">
            <button
              type="button"
              onClick={() => void handleGoogleSignIn(tab)}
              disabled={loading}
              className="w-full min-h-[54px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0F4022] disabled:opacity-60 text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-sm active:scale-[0.99] transition"
            >
              <Chrome className="w-5 h-5 shrink-0" />
              <span>{loading ? t.loggingIn : tab === 'admin' ? t.adminGoogleSignIn : t.googleLoginBtn}</span>
            </button>

            {tab === 'shop' && (
              <button
                type="button"
                onClick={handleDemoFill}
                disabled={loading}
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#F1F1EC] hover:bg-emerald-50 border border-[#14532D]/20 text-[#14532D] font-semibold text-sm transition"
              >
                {t.demoFillButton}
              </button>
            )}
          </div>

          {/* Secondary Mobile & Password Form (for local Express server mode) */}
          <details className="mt-5 pt-4 border-t border-black/10 group">
            <summary className="cursor-pointer select-none text-xs font-semibold text-[#4B554E] hover:text-[#111814] text-center list-none">
              {t.mobilePasswordOption}
            </summary>

            <form onSubmit={showClaimForm ? handleClaimAdmin : handleLogin} className="mt-4 space-y-3.5">
              {showClaimForm && (
                <div>
                  <label htmlFor="claim-name" className="block text-sm font-semibold text-[#111814] mb-1.5">
                    {t.yourName}
                  </label>
                  <div className="relative">
                    <User className="w-5 h-5 text-[#4B554E] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="claim-name"
                      type="text"
                      required
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      className="w-full min-h-[48px] pl-11 pr-4 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] text-[#111814] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="login-mobile" className="block text-sm font-semibold text-[#111814] mb-1.5">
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
                    className="w-full min-h-[48px] pl-11 pr-4 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] font-mono tabular-nums text-[#111814] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className="block text-sm font-semibold text-[#111814] mb-1.5">
                  {t.passwordLabel}
                </label>
                <div className="relative">
                  <Lock className="w-5 h-5 text-[#4B554E] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-password"
                    type={showPass ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    placeholder={t.passwordPlaceholder}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full min-h-[48px] pl-11 pr-12 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] text-[#111814] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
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
                className="w-full min-h-[48px] rounded-xl bg-[#F1F1EC] hover:bg-neutral-200 disabled:opacity-60 text-[#111814] font-bold text-sm transition"
              >
                {loading ? t.loggingIn : showClaimForm ? t.adminClaimButton : t.loginButton}
              </button>
            </form>
          </details>
        </div>
        <div className="mt-4">
          <PWAInstallButton label={t.installApp} />
        </div>
      </div>

      {/* Footer Support */}
      <div className="max-w-md w-full mx-auto text-center text-xs text-[#4B554E]">
        {t.needHelp} <span className="font-semibold text-[#111814] tabular-nums">{supportPhone}</span>
      </div>
    </div>
  );
};
