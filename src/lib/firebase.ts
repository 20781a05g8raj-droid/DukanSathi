import { deleteApp, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { isValidNepaliMobile, normalizeNepaliMobile } from './businessRules';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export const BOOTSTRAP_ADMIN_EMAIL = '20781a05g8raj@gmail.com';
export const SUPER_ADMIN_MOBILE_ID = '9811110703';
export const MOBILE_AUTH_DOMAIN = 'phone.dukaansathi.app';
export const FIREBASE_AUTH_SETTINGS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;
export const FIREBASE_AUTH_PROVIDERS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

const MOBILE_AUTH_EMAIL_RE = /^(\d{10})@phone\.dukaansathi\.app$/;

export function mobileToAuthEmail(rawMobile: string): string {
  const digits = normalizeNepaliMobile(rawMobile);
  if (!isValidNepaliMobile(digits)) {
    throw new Error('Please enter a valid 10-digit mobile number.');
  }
  return `${digits}@${MOBILE_AUTH_DOMAIN}`;
}

export function authEmailToMobile(email: string | null | undefined): string {
  if (!email) return '';
  const match = MOBILE_AUTH_EMAIL_RE.exec(email.trim().toLowerCase());
  return match ? match[1] : '';
}

export function isMobileAuthFirebaseUser(user: User | null): boolean {
  if (!user || !user.email) return false;
  return MOBILE_AUTH_EMAIL_RE.test(user.email.trim().toLowerCase());
}

export function isAuthorizedFirebaseUser(user: User | null): boolean {
  if (!user) return false;
  return Boolean(user.emailVerified || isMobileAuthFirebaseUser(user));
}

export function formatFirebaseAuthError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';

  if (code === 'auth/unauthorized-domain' || raw.includes('auth/unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain "${host}" is not authorized in Firebase Auth. Add it under Firebase Console → Authentication → Settings → Authorized domains (${FIREBASE_AUTH_SETTINGS_URL}).`;
  }
  if (code === 'auth/operation-not-allowed' || raw.includes('auth/operation-not-allowed')) {
    return `Email/Password sign-in is not enabled yet in Firebase Console. Enable it under Authentication → Sign-in method → Email/Password (${FIREBASE_AUTH_PROVIDERS_URL}).`;
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    raw.includes('auth/invalid-credential')
  ) {
    return 'Wrong mobile number or password. If this is a new shop, switch to Register.';
  }
  if (code === 'auth/email-already-in-use' || raw.includes('auth/email-already-in-use')) {
    return 'This mobile number is already registered. Please log in with your password.';
  }
  if (code === 'auth/weak-password' || raw.includes('auth/weak-password')) {
    return 'Password must be at least 6 characters long.';
  }
  if (code === 'auth/too-many-requests' || raw.includes('auth/too-many-requests')) {
    return 'Too many failed attempts. Please wait a few minutes and try again.';
  }
  if (code === 'auth/popup-closed-by-user' || raw.includes('auth/popup-closed-by-user')) {
    return 'Google sign-in popup was closed before completing.';
  }
  if (code === 'auth/popup-blocked' || raw.includes('auth/popup-blocked')) {
    return 'Popup blocked by browser. Please allow popups for this site and try again.';
  }
  if (code === 'auth/network-request-failed' || raw.includes('auth/network-request-failed')) {
    return 'Network error while connecting to Firebase. Check your internet connection.';
  }
  return raw || 'Sign-in failed. Please try again.';
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}

export async function signInWithGooglePopup(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signInWithMobilePassword(mobile: string, password: string): Promise<User> {
  const email = mobileToAuthEmail(mobile);
  if (!password) throw new Error('Please enter your password.');
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return cred.user;
}

export async function registerWithMobilePassword(mobile: string, password: string): Promise<User> {
  const email = mobileToAuthEmail(mobile);
  if (password.length < 6) throw new Error('Password must be at least 6 characters long.');
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  return cred.user;
}

/**
 * Creates a Firebase Email/Password account (mapped to a 10-digit mobile alias)
 * on an isolated secondary Firebase App instance so the currently signed-in
 * Super Admin session stays active without getting replaced.
 */
export async function createMobileAccountWithoutSwitching(
  mobile: string,
  password: string
): Promise<{ uid: string; email: string }> {
  const email = mobileToAuthEmail(mobile);
  if (password.length < 6) {
    throw new Error('Password must be at least 6 characters long.');
  }
  const secondaryName = `provision_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const secondaryApp = initializeApp(firebaseConfig, secondaryName);
  const secondaryAuth = getAuth(secondaryApp);
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
    const uid = cred.user.uid;
    await signOut(secondaryAuth).catch(() => {});
    return { uid, email };
  } finally {
    await deleteApp(secondaryApp).catch(() => {});
  }
}

export async function changeCurrentMobilePassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email || !isMobileAuthFirebaseUser(user)) {
    throw new Error('Password change is only available for Mobile + Password accounts.');
  }
  if (newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters long.');
  }
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export function subscribeFirebaseAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}
