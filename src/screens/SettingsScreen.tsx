import React, { useEffect, useState } from 'react';
import { Camera, Cloud, LogOut, RefreshCw, Store, Unlink } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { Language } from '../lib/businessRules';
import { api, type ShopDTO } from '../lib/api';
import { updateCloudShopDetails } from '../lib/cloudBackend';
import { getTranslations } from '../lib/i18n';
import { compressImageFile } from '../lib/imageCompress';
import {
  authEmailToMobile,
  changeCurrentMobilePassword,
  formatFirebaseAuthError,
  isMobileAuthFirebaseUser,
  signInWithGooglePopup,
  signOutFirebase,
  subscribeFirebaseAuth,
} from '../lib/firebase';
import { pushShopWorkspaceToCloud } from '../lib/firestoreSync';
import { syncEngine } from '../lib/syncEngine';
import { PWAInstallButton } from '../components/ui';

export const SettingsScreen: React.FC<{
  lang: Language;
  shop: ShopDTO;
  onToggleLang: (lang: Language) => void;
  onShopUpdated: (shop: ShopDTO) => void;
  onLogout: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({ lang, shop, onToggleLang, onShopUpdated, onLogout, onNotify }) => {
  const t = getTranslations(lang);
  const [name, setName] = useState(shop.name);
  const [address, setAddress] = useState(shop.address);
  const [phone, setPhone] = useState(shop.phone);
  const [pan, setPan] = useState(shop.pan);
  const [logo, setLogo] = useState<string | null>(shop.logo);
  const [savingShop, setSavingShop] = useState(false);

  const [currPass, setCurrPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const cloudCtx = syncEngine.getCloudContext();
  const isDemo = syncEngine.isLocalDemoMode();
  const isMobileCloudUser = isMobileAuthFirebaseUser(cloudUser);
  const canChangePassword = isMobileCloudUser || (!cloudCtx && !isDemo);

  useEffect(() => {
    return subscribeFirebaseAuth((u) => setCloudUser(u));
  }, []);

  const handleConnectCloud = async () => {
    setCloudSyncing(true);
    try {
      const signedInUser = await signInWithGooglePopup();
      syncEngine.setActiveShopMeta(shop);
      await pushShopWorkspaceToCloud({
        user: signedInUser,
        shop,
        snapshot: syncEngine.getSnapshot(),
      });
      onNotify(t.cloudSyncSuccess);
    } catch (err) {
      onNotify(formatFirebaseAuthError(err), 'error');
    } finally {
      setCloudSyncing(false);
    }
  };

  const handleSyncCloudNow = async () => {
    if (!cloudUser) return;
    setCloudSyncing(true);
    try {
      syncEngine.setActiveShopMeta(shop);
      await pushShopWorkspaceToCloud({
        user: cloudUser,
        shop,
        snapshot: syncEngine.getSnapshot(),
      });
      onNotify(t.cloudSyncSuccess);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Cloud backup failed.', 'error');
    } finally {
      setCloudSyncing(false);
    }
  };

  const handleDisconnectCloud = async () => {
    try {
      await signOutFirebase();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to disconnect.', 'error');
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 360);
      setLogo(compressed);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to compress logo.', 'error');
    }
  };

  const handleSaveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingShop(true);
    try {
      const updatedLocal: ShopDTO = {
        ...shop,
        name: name.trim(),
        address: address.trim(),
        phone: phone.trim(),
        pan: pan.trim(),
        logo,
      };
      if (isDemo) {
        onShopUpdated(updatedLocal);
        onNotify('Shop details saved.');
      } else if (cloudCtx) {
        await updateCloudShopDetails(cloudCtx.shopDocId, {
          name: updatedLocal.name,
          address: updatedLocal.address,
          phone: updatedLocal.phone,
          pan: updatedLocal.pan,
        });
        onShopUpdated(updatedLocal);
        onNotify('Shop details saved.');
      } else {
        const res = await api.updateShop({
          name: updatedLocal.name,
          address: updatedLocal.address,
          phone: updatedLocal.phone,
          pan: updatedLocal.pan,
          logo,
        });
        onShopUpdated(res.shop);
        onNotify('Shop details saved.');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save shop details.', 'error');
    } finally {
      setSavingShop(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPass(true);
    try {
      if (isMobileCloudUser) {
        await changeCurrentMobilePassword(currPass, newPass);
      } else {
        await api.changePassword(currPass, newPass);
      }
      setCurrPass('');
      setNewPass('');
      onNotify('Password updated.');
    } catch (err) {
      onNotify(formatFirebaseAuthError(err), 'error');
    } finally {
      setSavingPass(false);
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <h1 className="text-xl font-extrabold text-[#111814]">{t.settingsTitle}</h1>

      {/* Language Switcher */}
      <div className="bg-white rounded-2xl border border-black/10 p-5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-base font-bold text-[#111814]">{t.languageHeading}</h2>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F1F1EC]">
            <button
              type="button"
              onClick={() => onToggleLang('ne')}
              className={`min-h-[40px] px-4 rounded-lg text-sm font-bold transition ${
                lang === 'ne' ? 'bg-white text-[#14532D] shadow-sm' : 'text-[#4B554E]'
              }`}
            >
              नेपाली
            </button>
            <button
              type="button"
              onClick={() => onToggleLang('en')}
              className={`min-h-[40px] px-4 rounded-lg text-sm font-bold transition ${
                lang === 'en' ? 'bg-white text-[#14532D] shadow-sm' : 'text-[#4B554E]'
              }`}
            >
              English
            </button>
          </div>
        </div>
      </div>

      {/* Offline Sync & PWA Install Card */}
      <PWAInstallButton label={t.installApp} />

      {/* Cloud Backup & Multi-Device Sync */}
      <div className="bg-white rounded-2xl border border-black/10 p-5 space-y-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#14532D] flex items-center justify-center shrink-0">
            <Cloud className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-[#111814]">{t.cloudBackupHeading}</h2>
            <p className="text-sm text-[#4B554E] mt-0.5">{t.cloudBackupDesc}</p>
          </div>
        </div>

        {cloudCtx && cloudUser ? (
          <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-[#14532D] font-semibold">
            {t.cloudConnectedAs}:{' '}
            <span className="font-mono tabular-nums">
              {isMobileCloudUser ? authEmailToMobile(cloudUser.email) : cloudUser.email || cloudUser.displayName}
            </span>
          </div>
        ) : !cloudUser ? (
          <button
            type="button"
            disabled={cloudSyncing}
            onClick={() => void handleConnectCloud()}
            className="w-full min-h-[48px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0F4022] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 transition"
          >
            <Cloud className="w-4 h-4" />
            <span>{cloudSyncing ? t.syncSyncing : t.connectGoogleCloud}</span>
          </button>
        ) : (
          <div className="space-y-3 pt-1">
            <div className="px-3.5 py-2.5 rounded-xl bg-[#F7F7F4] border border-black/10 text-sm text-[#111814]">
              <span className="text-[#4B554E]">{t.cloudConnectedAs}: </span>
              <span className="font-bold break-all">{cloudUser.email || cloudUser.displayName || 'Google'}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={cloudSyncing}
                onClick={() => void handleSyncCloudNow()}
                className="flex-1 min-h-[48px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0F4022] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 transition"
              >
                <RefreshCw className={`w-4 h-4 ${cloudSyncing ? 'animate-spin' : ''}`} />
                <span>{cloudSyncing ? t.syncSyncing : t.syncCloudNow}</span>
              </button>
              <button
                type="button"
                disabled={cloudSyncing}
                onClick={() => void handleDisconnectCloud()}
                className="min-h-[48px] px-4 rounded-xl bg-[#F1F1EC] hover:bg-neutral-200 disabled:opacity-60 text-[#111814] font-bold text-sm flex items-center justify-center gap-2 transition"
              >
                <Unlink className="w-4 h-4" />
                <span>{t.disconnectGoogle}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Shop Details Form */}
      <form onSubmit={handleSaveShop} className="bg-white rounded-2xl border border-black/10 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#111814]">{t.shopDetailsHeading}</h2>
          <span className="text-xs font-semibold text-[#4B554E] tabular-nums">
            {shop.plan} · {shop.planExpiry}
          </span>
        </div>

        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-[#F1F1EC] border border-black/10 flex items-center justify-center overflow-hidden shrink-0">
            {logo ? (
              <img src={logo} alt={shop.name} width={64} height={64} loading="lazy" decoding="async" className="w-full h-full object-contain" />
            ) : (
              <Store className="w-7 h-7 text-[#14532D]" />
            )}
          </div>
          <div className="space-y-1.5">
            <label className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#F1F1EC] hover:bg-neutral-200 text-[#111814] font-semibold text-sm cursor-pointer">
              <Camera className="w-4 h-4" />
              <span>{t.shopLogo}</span>
              <input type="file" accept="image/*" onChange={handleLogoUpload} className="sr-only" />
            </label>
            {logo && (
              <button
                type="button"
                onClick={() => setLogo(null)}
                className="block text-xs font-semibold text-[#DC2626] hover:underline"
              >
                Remove logo
              </button>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="set-name" className="block text-sm font-semibold text-[#111814] mb-1">
            {t.shopName}
          </label>
          <input
            id="set-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px]"
          />
        </div>

        <div>
          <label htmlFor="set-addr" className="block text-sm font-semibold text-[#111814] mb-1">
            {t.shopAddress}
          </label>
          <input
            id="set-addr"
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="set-phone" className="block text-sm font-semibold text-[#111814] mb-1">
              {t.shopPhone}
            </label>
            <input
              id="set-phone"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] font-mono tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="set-pan" className="block text-sm font-semibold text-[#111814] mb-1">
              {t.shopPan}
            </label>
            <input
              id="set-pan"
              type="text"
              inputMode="numeric"
              value={pan}
              onChange={(e) => setPan(e.target.value)}
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px] font-mono tabular-nums"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={savingShop}
          className="w-full min-h-[52px] rounded-xl bg-[#14532D] hover:bg-[#0F4022] disabled:opacity-60 text-white font-bold text-sm transition"
        >
          {t.saveSettings}
        </button>
      </form>

      {/* Change Password (shown for Firebase Mobile+Password accounts or legacy server mode) */}
      {canChangePassword && (
        <form onSubmit={handleChangePassword} className="bg-white rounded-2xl border border-black/10 p-5 space-y-4">
          <h2 className="text-base font-bold text-[#111814]">{t.changePasswordHeading}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="set-curr-pass" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.currentPassword}
              </label>
              <input
                id="set-curr-pass"
                type="password"
                required
                value={currPass}
                onChange={(e) => setCurrPass(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px]"
              />
            </div>
            <div>
              <label htmlFor="set-new-pass" className="block text-sm font-semibold text-[#111814] mb-1">
                {t.newPassword}
              </label>
              <input
                id="set-new-pass"
                type="password"
                required
                minLength={6}
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F7F7F4] border border-black/15 text-[15px]"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingPass}
            className="min-h-[48px] px-5 rounded-xl bg-[#F1F1EC] hover:bg-neutral-200 text-[#111814] font-bold text-sm transition"
          >
            {t.updatePassword}
          </button>
        </form>
      )}

      {/* Logout */}
      <button
        type="button"
        onClick={onLogout}
        className="w-full min-h-[52px] rounded-2xl bg-red-50 hover:bg-red-100 border border-red-200 text-[#DC2626] font-bold text-sm flex items-center justify-center gap-2 transition"
      >
        <LogOut className="w-5 h-5" />
        <span>{t.logout}</span>
      </button>
    </div>
  );
};
