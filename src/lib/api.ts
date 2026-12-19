import type {
  BillRecordType,
  Language,
  PaymentType,
  ProductUnit,
  ShopPlan,
  UserRole,
} from './businessRules';

export interface UserDTO {
  id: number;
  shopId: number | null;
  name: string;
  mobile: string;
  role: UserRole;
}

export interface ShopDTO {
  id: number;
  name: string;
  address: string;
  phone: string;
  pan: string;
  logo: string | null;
  plan: ShopPlan;
  planExpiry: string;
  isActive: boolean;
  language: Language;
}

export interface SessionResponse {
  authenticated: boolean;
  user: UserDTO | null;
  shop: ShopDTO | null;
  adminClaimed: boolean;
  adminHasPassword?: boolean;
  supportPhone: string;
  blockedReason?: string;
}

export interface AdminAccountDTO {
  id: number;
  name: string;
  mobile: string;
  hasPassword: boolean;
  envManaged: boolean;
  adminEmail: string;
}

export interface ProductDTO {
  id: number;
  shopId: number;
  name: string;
  company: string;
  sku: string;
  photo: string | null;
  costPricePaisa: number;
  sellPricePaisa: number;
  stock: number;
  lowStockLimit: number;
  unit: ProductUnit;
  isActive: boolean;
  isLowStock: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BillItemDTO {
  id: number;
  productId: number;
  productName: string;
  unit: string;
  qty: number;
  ratePaisa: number;
  costRatePaisa: number;
  amountPaisa: number;
  profitPaisa: number;
}

export interface BillDTO {
  id: number;
  shopId?: number;
  billNo: string;
  nptDate: string;
  customerId: number | null;
  customerName: string;
  customerMobile: string;
  paymentType: PaymentType;
  recordType?: BillRecordType;
  totalPaisa: number;
  paidPaisa?: number;
  duePaisa?: number;
  paidPaymentType?: Exclude<PaymentType, 'Udhaar'>;
  profitPaisa: number;
  createdAt: string;
  isCancelled: boolean;
  cancelReason: string;
  cancelledAt?: string | null;
  items?: BillItemDTO[];
}

export interface CustomerSummaryDTO {
  id: number;
  name: string;
  mobile: string;
  balancePaisa: number;
  lastEntryDate: string | null;
  isOverdue: boolean;
}

export interface UdhaarEntryDTO {
  id: number;
  billId: number | null;
  billNo: string | null;
  type: 'liya' | 'jama';
  amountPaisa: number;
  paymentType: PaymentType;
  note: string;
  nptDate: string;
  createdAt: string;
}

export interface DashboardDTO {
  nptDate: string;
  billCount: number;
  totalSalePaisa: number;
  totalProfitPaisa: number;
  split: Record<PaymentType, number>;
  totalUdhaarOutstandingPaisa: number;
  jamaTodayPaisa: number;
  lowStockProducts: ProductDTO[];
}

export interface DailyReportDTO {
  nptDate: string;
  billCount: number;
  totalSalePaisa: number;
  totalProfitPaisa: number;
  split: Record<PaymentType, number>;
  totalUdhaarOutstandingPaisa: number;
  jamaTodayPaisa: number;
  bills: BillDTO[];
}

export interface MonthlyDayRowDTO {
  nptDate: string;
  billCount: number;
  totalSalePaisa: number;
  totalProfitPaisa: number;
  cashPaisa: number;
  esewaPaisa: number;
  khaltiPaisa: number;
  udhaarPaisa: number;
}

export interface MonthlyReportDTO {
  nptMonth: string;
  billCount: number;
  totalSalePaisa: number;
  totalProfitPaisa: number;
  split: Record<PaymentType, number>;
  totalUdhaarOutstandingPaisa: number;
  jamaMonthPaisa: number;
  dailyBreakdown: MonthlyDayRowDTO[];
}

export interface AdminShopDTO {
  id: number;
  name: string;
  address: string;
  phone: string;
  pan: string;
  plan: ShopPlan;
  planExpiry: string;
  isActive: boolean;
  isExpired: boolean;
  ownerMobile: string;
  ownerName: string;
  productCount: number;
  lowStockCount: number;
  billCount: number;
  todaySalePaisa: number;
  monthSalePaisa: number;
  monthProfitPaisa: number;
  udhaarOutstandingPaisa: number;
  createdAt: string;
}

export interface AdminPlatformSummaryDTO {
  totalShops: number;
  activeShops: number;
  todaySalePaisa: number;
  monthSalePaisa: number;
  monthProfitPaisa: number;
  totalUdhaarOutstandingPaisa: number;
  nptDate: string;
  nptMonth: string;
}

export interface AdminShopOverviewDTO {
  shop: ShopDTO;
  dailySummary: Omit<DailyReportDTO, 'bills'>;
  monthlySummary: MonthlyReportDTO;
  lowStockProducts: ProductDTO[];
}

export class ApiError extends Error {
  status: number;
  code?: string;
  supportPhone?: string;
  constructor(message: string, status: number, code?: string, supportPhone?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.supportPhone = supportPhone;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (method !== 'GET' && method !== 'HEAD') {
    headers['X-Requested-With'] = 'DukaanSathi';
    if (!headers['Content-Type'] && options.body) {
      headers['Content-Type'] = 'application/json';
    }
  }

  const res = await fetch(path, {
    ...options,
    credentials: 'include',
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    throw new ApiError(
      data?.error || `Request failed (${res.status})`,
      res.status,
      data?.code,
      data?.supportPhone
    );
  }
  return data as T;
}

export const api = {
  getSession: () => request<SessionResponse>('/api/auth/session'),
  login: (mobile: string, password: string, loginMode?: 'shop' | 'admin') =>
    request<{ user: UserDTO; shop: ShopDTO | null }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile, password, ...(loginMode ? { loginMode } : {}) }),
    }),
  claimAdmin: (payload: { name: string; mobile: string; password: string }) =>
    request<{ user: UserDTO; shop: null }>('/api/auth/admin/claim', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  loginAdminWithGoogle: (idToken: string) =>
    request<{ user: UserDTO; shop: null }>('/api/auth/admin/google', {
      method: 'POST',
      body: JSON.stringify({ idToken }),
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  updateShop: (payload: Partial<Pick<ShopDTO, 'name' | 'address' | 'phone' | 'pan' | 'logo' | 'language'>>) =>
    request<{ shop: ShopDTO }>('/api/shop', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  setLanguage: (language: Language) =>
    request<{ ok: boolean; language: Language }>('/api/shop/language', {
      method: 'PATCH',
      body: JSON.stringify({ language }),
    }),

  getProducts: () => request<{ products: ProductDTO[] }>('/api/products'),
  createProduct: (payload: {
    name: string;
    company?: string;
    sku?: string;
    costPrice: number;
    sellPrice: number;
    stock: number;
    lowStockLimit: number;
    unit: ProductUnit;
    photo: string | null;
  }) =>
    request<{ product: ProductDTO }>('/api/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateProduct: (
    id: number,
    payload: Partial<{
      name: string;
      company: string;
      sku: string;
      costPrice: number;
      sellPrice: number;
      lowStockLimit: number;
      unit: ProductUnit;
      photo: string | null;
      isActive: boolean;
    }>
  ) =>
    request<{ product: ProductDTO }>(`/api/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deactivateProduct: (id: number) =>
    request<{ ok: boolean }>(`/api/products/${id}`, { method: 'DELETE' }),
  recordPurchase: (id: number, payload: { supplierName: string; qty: number; costPrice: number }) =>
    request<{ product: ProductDTO }>(`/api/products/${id}/purchase`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createBill: (payload: {
    items: Array<{ productId: number; qty: number; ratePaisa?: number }>;
    paymentType: PaymentType;
    recordType?: BillRecordType;
    customerName?: string;
    customerMobile?: string;
  }) =>
    request<{ bill: BillDTO }>('/api/bills', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getBill: (id: number) => request<{ bill: BillDTO }>(`/api/bills/${id}`),
  cancelBill: (id: number, reason: string) =>
    request<{ bill: BillDTO }>(`/api/bills/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  getUdhaarCustomers: () =>
    request<{ totalOutstandingPaisa: number; customers: CustomerSummaryDTO[] }>('/api/udhaar/customers'),
  getCustomerHistory: (id: number) =>
    request<{
      customer: { id: number; name: string; mobile: string; balancePaisa: number };
      entries: UdhaarEntryDTO[];
    }>(`/api/udhaar/customers/${id}`),
  recordJama: (id: number, payload: { amount: number; paymentType: PaymentType; note: string }) =>
    request<{ ok: boolean; entryId: number }>(`/api/udhaar/customers/${id}/jama`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getDashboard: () => request<DashboardDTO>('/api/reports/dashboard'),
  getDailyReport: (date: string) =>
    request<DailyReportDTO>(`/api/reports/daily?date=${encodeURIComponent(date)}`),
  getMonthlyReport: (month: string) =>
    request<MonthlyReportDTO>(`/api/reports/monthly?month=${encodeURIComponent(month)}`),

  adminGetAccount: () => request<{ account: AdminAccountDTO }>('/api/admin/account'),
  adminUpdateAccount: (payload: {
    name: string;
    mobile: string;
    currentPassword?: string;
    newPassword?: string;
    googleIdToken?: string;
  }) =>
    request<{ ok: boolean; account: AdminAccountDTO; user: UserDTO }>('/api/admin/account', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminGetShops: () =>
    request<{ shops: AdminShopDTO[]; platformSummary: AdminPlatformSummaryDTO }>('/api/admin/shops'),
  adminCreateShop: (payload: {
    name: string;
    address: string;
    phone: string;
    pan: string;
    plan: ShopPlan;
    planExpiry: string;
    ownerName: string;
    ownerMobile: string;
    ownerPassword: string;
  }) =>
    request<{ shop: AdminShopDTO }>('/api/admin/shops', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminUpdateShop: (
    id: number,
    payload: Partial<{
      plan: ShopPlan;
      planExpiry: string;
      isActive: boolean;
      newOwnerPassword: string;
    }>
  ) =>
    request<{ ok: boolean }>(`/api/admin/shops/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminGetShopOverview: (shopId: number, date?: string, month?: string) => {
    const params = new URLSearchParams();
    if (date) params.set('date', date);
    if (month) params.set('month', month);
    const qs = params.toString();
    return request<AdminShopOverviewDTO>(`/api/admin/shops/${shopId}/overview${qs ? `?${qs}` : ''}`);
  },
  adminGetShopProducts: (shopId: number) =>
    request<{ products: ProductDTO[] }>(`/api/admin/shops/${shopId}/products`),
  adminGetShopBills: (shopId: number, filter?: { date?: string; month?: string }) => {
    const params = new URLSearchParams();
    if (filter?.date) params.set('date', filter.date);
    if (filter?.month) params.set('month', filter.month);
    const qs = params.toString();
    return request<{ bills: BillDTO[] }>(`/api/admin/shops/${shopId}/bills${qs ? `?${qs}` : ''}`);
  },
  adminGetShopBill: (shopId: number, billId: number) =>
    request<{ bill: BillDTO }>(`/api/admin/shops/${shopId}/bills/${billId}`),
  adminGetShopUdhaar: (shopId: number) =>
    request<{ totalOutstandingPaisa: number; customers: CustomerSummaryDTO[] }>(
      `/api/admin/shops/${shopId}/udhaar`
    ),
  adminGetShopCustomerHistory: (shopId: number, customerId: number) =>
    request<{
      customer: { id: number; name: string; mobile: string; balancePaisa: number };
      entries: UdhaarEntryDTO[];
    }>(`/api/admin/shops/${shopId}/udhaar/${customerId}`),

  syncPull: () => request<SyncPullResponse>('/api/sync/pull'),
  syncPush: (items: SyncPushOperationDTO[]) =>
    request<{ ok: boolean; results: SyncPushResultDTO[] }>('/api/sync/push', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),
};

export interface LocalCustomerRecord {
  id: number;
  shopId?: number;
  name: string;
  mobile: string;
  createdAt?: string;
}

export interface LocalUdhaarEntryRecord extends UdhaarEntryDTO {
  shopId?: number;
  customerId: number;
  clientUuid?: string;
}

export interface SyncPullResponse {
  syncedAt: string;
  shop: ShopDTO;
  products: ProductDTO[];
  customers: Array<{ id: number; name: string; mobile: string; created_at: string }>;
  udhaarEntries: LocalUdhaarEntryRecord[];
  bills: BillDTO[];
}

export interface SyncPushOperationDTO {
  clientUuid: string;
  opType: 'product_create' | 'purchase_create' | 'bill_create' | 'jama_create';
  createdAt: string;
  nptDate: string;
  payload: Record<string, unknown>;
}

export interface SyncPushResultDTO {
  clientUuid: string;
  opType: string;
  status: 'synced' | 'already_synced' | 'error';
  serverId?: number;
  billNo?: string;
  error?: string;
}


