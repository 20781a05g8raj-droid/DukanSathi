import type { Language } from './businessRules';

export interface Translations {
  appName: string;
  tagline: string;
  navHome: string;
  navSell: string;
  navStock: string;
  navUdhaar: string;
  navHisaab: string;
  navSettings: string;
  navAdmin: string;
  loginTitle: string;
  adminLoginTitle: string;
  loginShopTab: string;
  loginAdminTab: string;
  mobileLabel: string;
  mobilePlaceholder: string;
  passwordLabel: string;
  passwordPlaceholder: string;
  loginButton: string;
  loggingIn: string;
  demoFillButton: string;
  adminClaimTitle: string;
  adminClaimSubtitle: string;
  adminClaimButton: string;
  yourName: string;
  needHelp: string;
  logout: string;
  greetingMorning: string;
  greetingAfternoon: string;
  greetingEvening: string;
  todaySale: string;
  todayProfit: string;
  billsCount: string;
  paymentSplit: string;
  cash: string;
  esewa: string;
  khalti: string;
  udhaar: string;
  totalUdhaarBaki: string;
  jamaToday: string;
  lowStockAlerts: string;
  allStockHealthy: string;
  leftInStock: string;
  minLimit: string;
  quickActions: string;
  actionSell: string;
  actionUdhaar: string;
  actionStock: string;
  actionHisaab: string;
  searchProducts: string;
  inStock: string;
  outOfStock: string;
  lowStockBadge: string;
  addToCart: string;
  itemsSelected: string;
  viewCartBill: string;
  checkoutTitle: string;
  paymentTypeLabel: string;
  customerDetailsOptional: string;
  customerDetailsRequired: string;
  customerName: string;
  customerMobile: string;
  createBill: string;
  creatingBill: string;
  clearCart: string;
  noProductsYet: string;
  noProductsSub: string;
  addFirstProduct: string;
  billHeading: string;
  billNo: string;
  dateLabel: string;
  paymentLabel: string;
  customerLabel: string;
  itemCol: string;
  qtyCol: string;
  rateCol: string;
  amountCol: string;
  totalLabel: string;
  shareWhatsApp: string;
  downloadPdf: string;
  newBill: string;
  cancelBill: string;
  cancelledBadge: string;
  cancelReasonLabel: string;
  cancelReasonPlaceholder: string;
  confirmCancelBill: string;
  stockTitle: string;
  addProduct: string;
  editProduct: string;
  purchaseEntry: string;
  productName: string;
  productPhoto: string;
  uploadPhoto: string;
  costPrice: string;
  sellPrice: string;
  openingStock: string;
  currentStock: string;
  lowStockLimit: string;
  unitLabel: string;
  saveProduct: string;
  deactivateProduct: string;
  confirmDeactivate: string;
  supplierName: string;
  supplierPlaceholder: string;
  purchaseQty: string;
  purchaseCostPrice: string;
  savePurchase: string;
  udhaarTitle: string;
  totalMarketBaki: string;
  searchCustomers: string;
  noUdhaarTitle: string;
  noUdhaarSub: string;
  goToSell: string;
  overdueLabel: string;
  settledLabel: string;
  recordJama: string;
  remindWhatsApp: string;
  khataHistory: string;
  liyaLabel: string;
  jamaLabel: string;
  jamaAmount: string;
  jamaNote: string;
  saveJama: string;
  hisaabTitle: string;
  todayBtn: string;
  yesterdayBtn: string;
  pickDate: string;
  dailyPdfBtn: string;
  shareDayReport: string;
  billsOfDay: string;
  noBillsDay: string;
  noBillsDaySub: string;
  profitLabel: string;
  settingsTitle: string;
  shopDetailsHeading: string;
  shopName: string;
  shopAddress: string;
  shopPhone: string;
  shopPan: string;
  shopLogo: string;
  saveSettings: string;
  languageHeading: string;
  changePasswordHeading: string;
  currentPassword: string;
  newPassword: string;
  updatePassword: string;
  installApp: string;
  offlineBanner: string;
  syncOnlineSaved: string;
  syncSyncing: string;
  syncPendingOnline: string;
  syncOfflineSaved: string;
  syncPendingCountLabel: string;
  adminTitle: string;
  createShop: string;
  totalShops: string;
  activeShops: string;
  planLabel: string;
  expiryLabel: string;
  statusActive: string;
  statusInactive: string;
  statusExpired: string;
  pauseShop: string;
  activateShop: string;
  editPlan: string;
  ownerName: string;
  ownerMobile: string;
  ownerPassword: string;
  resetPasswordOptional: string;
  saveChanges: string;
  close: string;
  back: string;
  viewBill: string;
  dailyTab: string;
  monthlyTab: string;
  thisMonthBtn: string;
  lastMonthBtn: string;
  pickMonth: string;
  monthlySale: string;
  monthlyProfit: string;
  jamaMonth: string;
  monthlyPdfBtn: string;
  shareMonthReport: string;
  dailyBreakdownTitle: string;
  noBillsMonth: string;
  noBillsMonthSub: string;
  viewShopData: string;
  searchShopsPlaceholder: string;
  todayAllSale: string;
  monthAllSale: string;
  totalAllUdhaar: string;
  backToShops: string;
  adminOverviewTab: string;
  adminBillsTab: string;
  adminStockTab: string;
  adminUdhaarTab: string;
  monthSaleShort: string;
  udhaarBakiShort: string;
  noShopsFound: string;
  tapDayHint: string;
  priceInputLabel: string;
  discountLabel: string;
  companyLabel: string;
  companyPlaceholder: string;
  allCompanies: string;
  skuLabel: string;
  skuAutoHint: string;
  searchProductsSkuCompany: string;
  saveAndReceipt: string;
  saveAsRecord: string;
  recordOnlyBadge: string;
  recordSavedToast: string;
  cloudBackupHeading: string;
  cloudBackupDesc: string;
  connectGoogleCloud: string;
  syncCloudNow: string;
  disconnectGoogle: string;
  cloudConnectedAs: string;
  cloudSyncSuccess: string;
  googleLoginBtn: string;
  adminGoogleSignIn: string;
  adminAccountBtn: string;
  adminAccountTitle: string;
  adminMobileIdLabel: string;
  adminNewPasswordOptional: string;
  adminSetPasswordLabel: string;
  adminAccountUpdated: string;
  adminEnvManagedNote: string;
  adminVerifyWithGoogle: string;
  orContinueWith: string;
  ownerEmailLabel: string;
  ownerEmailPlaceholder: string;
  unclaimedBadge: string;
  mobilePasswordOption: string;
  staticHostHint: string;
  registerTab: string;
  loginTabShort: string;
  registerShopButton: string;
  adminMobileSetupTitle: string;
  adminMobileSetupHint: string;
  adminMobileSetupButton: string;
  ownerEmailOptionalLabel: string;
  ownerPasswordOptionalLabel: string;
  cashReceivedLabel: string;
  cashReceivedPlaceholder: string;
  changeToReturnLabel: string;
  remainingShortLabel: string;
  exactAmountLabel: string;
  paidNowLabel: string;
  paidNowPlaceholder: string;
  paidViaLabel: string;
  udhaarBakiLabel: string;
  paidLabel: string;
  partialBadge: string;
  paidBadge: string;
  payRemainingBtn: string;
  billPaymentHistory: string;
  linkToBillLabel: string;
  generalKhataOption: string;
  autoLogoHint: string;
  paidExceedsTotalError: string;
  shortToUdhaarLabel: string;
  autoUdhaarHint: string;
  cashZeroHint: string;
  pendingBillsTitle: string;
  viewOrPayBill: string;
  receivedSaleLabel: string;
  savePartialBillBtn: string;
  totalListedProducts: string;
  showingCountOf: string;
  lowStockCountLabel: string;
  itemsCountUnit: string;
  posModeTab: string;
  notebookModeTab: string;
  notebookTitle: string;
  notebookSubtitle: string;
  notebookItemLabel: string;
  notebookItemPlaceholder: string;
  notebookMatchedBadge: string;
  notebookUnlistedHint: string;
  notebookQtyLabel: string;
  notebookSoldPriceLabel: string;
  notebookSoldPricePlaceholder: string;
  notebookCostOptionalLabel: string;
  notebookListedTotalLabel: string;
  notebookCostTotalLabel: string;
  notebookProfitLabel: string;
  notebookLossLabel: string;
  notebookShortfallLabel: string;
  notebookExtraLabel: string;
  notebookNoteLabel: string;
  notebookNotePlaceholder: string;
  notebookSaveBtn: string;
  notebookSavedToast: string;
  notebookViewAllRecords: string;
  notebookTodayRecords: string;
  notebookAllRecords: string;
  notebookEmptyTitle: string;
  notebookEmptySub: string;
  notebookDeleteConfirm: string;
  notebookDeletedToast: string;
  notebookShareWhatsApp: string;
  notebookEntriesCount: string;
  notebookTotalSold: string;
  notebookTotalProfit: string;
  notebookTotalShortfall: string;
  notebookFilterAll: string;
  notebookSearchPlaceholder: string;
  notebookRecordOnlyHint: string;
  notebookQuickWriteCta: string;
  notebookQuickViewCta: string;
  notebookDashboardTitle: string;
  notebookDashboardEmpty: string;
  notebookExactPriceBadge: string;
  notebookNoCostHint: string;
  notebookAddItemBtn: string;
  notebookDraftListTitle: string;
  notebookClearDraft: string;
  notebookSaveAllBtn: string;
  notebookSavedBatchToast: string;
  notebookItemAddedToast: string;
  notebookBundleOverrideLabel: string;
  notebookBundleOverridePlaceholder: string;
  notebookBundleOverrideHint: string;
  notebookGroupBadge: string;
  notebookMissingSoldForCurrent: string;
}

const EN: Translations = {
  appName: 'DukaanSathi',
  tagline: 'Smart Shop Billing, Udhaar & Stock',
  navHome: 'Home',
  navSell: 'Sell',
  navStock: 'Stock',
  navUdhaar: 'Udhaar',
  navHisaab: 'Hisaab',
  navSettings: 'Settings',
  navAdmin: 'Shops',
  loginTitle: 'Sign in to your shop',
  adminLoginTitle: 'Super Admin Login',
  loginShopTab: 'Shop Login',
  loginAdminTab: 'Super Admin',
  mobileLabel: 'Mobile Number',
  mobilePlaceholder: '98XXXXXXXX',
  passwordLabel: 'Password',
  passwordPlaceholder: 'Enter password',
  loginButton: 'Log In',
  loggingIn: 'Signing in...',
  demoFillButton: 'Try Demo Shop (9800000001)',
  adminClaimTitle: 'Set Super Admin ID & Password',
  adminClaimSubtitle: 'Set your 10-digit Super Admin Mobile ID and password once to secure and open the Admin Panel.',
  adminClaimButton: 'Save ID & Open Admin Panel',
  yourName: 'Full Name',
  needHelp: 'Need help? Contact support:',
  logout: 'Log Out',
  greetingMorning: 'Good Morning',
  greetingAfternoon: 'Good Afternoon',
  greetingEvening: 'Good Evening',
  todaySale: "Today's Sale",
  todayProfit: "Today's Profit",
  billsCount: 'Bills',
  paymentSplit: 'Payment Split',
  cash: 'Cash',
  esewa: 'eSewa',
  khalti: 'Khalti',
  udhaar: 'Udhaar',
  totalUdhaarBaki: 'Total Udhaar Baki',
  jamaToday: 'Jama Today',
  lowStockAlerts: 'Low Stock Alerts',
  allStockHealthy: 'All products are well stocked',
  leftInStock: 'left',
  minLimit: 'Limit',
  quickActions: 'Quick Actions',
  actionSell: 'Becho (Sell)',
  actionUdhaar: 'Udhaar Khata',
  actionStock: 'Stock',
  actionHisaab: 'Hisaab',
  searchProducts: 'Search products by name...',
  inStock: 'Stock',
  outOfStock: 'Out of stock',
  lowStockBadge: 'Low',
  addToCart: 'Add',
  itemsSelected: 'items',
  viewCartBill: 'Create Bill',
  checkoutTitle: 'Complete Sale & Bill',
  paymentTypeLabel: 'Payment Method',
  customerDetailsOptional: 'Customer (Optional)',
  customerDetailsRequired: 'Customer Name & Mobile (Required for Udhaar)',
  customerName: 'Customer Name',
  customerMobile: 'Mobile Number',
  createBill: 'Confirm & Save Bill',
  creatingBill: 'Saving bill...',
  clearCart: 'Clear',
  noProductsYet: 'No products found',
  noProductsSub: 'Add your shop products with photo and price to sell in one tap.',
  addFirstProduct: 'Add Product',
  billHeading: 'Invoice / Bill',
  billNo: 'Bill No',
  dateLabel: 'Date',
  paymentLabel: 'Payment',
  customerLabel: 'Customer',
  itemCol: 'Item',
  qtyCol: 'Qty',
  rateCol: 'Rate',
  amountCol: 'Amount',
  totalLabel: 'Total',
  shareWhatsApp: 'Share on WhatsApp',
  downloadPdf: 'Download PDF',
  newBill: 'New Bill',
  cancelBill: 'Cancel Bill',
  cancelledBadge: 'Cancelled',
  cancelReasonLabel: 'Reason for cancelling today’s bill',
  cancelReasonPlaceholder: 'e.g. Customer returned item / wrong quantity',
  confirmCancelBill: 'Confirm Cancel & Restore Stock',
  stockTitle: 'Products & Stock',
  addProduct: 'Add Product',
  editProduct: 'Edit',
  purchaseEntry: 'Maal Aaya',
  productName: 'Product Name',
  productPhoto: 'Product Photo',
  uploadPhoto: 'Choose Photo',
  costPrice: 'Cost Price (Rs.)',
  sellPrice: 'Selling Price (Rs.)',
  openingStock: 'Opening Stock',
  currentStock: 'Current Stock',
  lowStockLimit: 'Low Stock Alert At',
  unitLabel: 'Unit',
  saveProduct: 'Save Product',
  deactivateProduct: 'Deactivate Product',
  confirmDeactivate: 'Hide this product from sell screen? Old bills remain safe.',
  supplierName: 'Supplier Name (Optional)',
  supplierPlaceholder: 'e.g. ORYIZON Wholesale',
  purchaseQty: 'Quantity Received',
  purchaseCostPrice: 'New Cost Price (Rs.)',
  savePurchase: 'Add to Stock',
  udhaarTitle: 'Udhaar Khata',
  totalMarketBaki: 'Total Market Udhaar Baki',
  searchCustomers: 'Search customer name or mobile...',
  noUdhaarTitle: 'No udhaar accounts yet',
  noUdhaarSub: 'When you make an Udhaar sale, the customer ledger is created automatically.',
  goToSell: 'Go to Sell Screen',
  overdueLabel: 'Overdue',
  settledLabel: 'Settled',
  recordJama: 'Record Jama',
  remindWhatsApp: 'Yaad Dilao',
  khataHistory: 'Khata History',
  liyaLabel: 'Liya (Credit)',
  jamaLabel: 'Jama (Paid)',
  jamaAmount: 'Jama Amount (Rs.)',
  jamaNote: 'Note (Optional)',
  saveJama: 'Save Jama',
  hisaabTitle: 'Hisaab & Reports',
  todayBtn: 'Today',
  yesterdayBtn: 'Yesterday',
  pickDate: 'Pick Date',
  dailyPdfBtn: 'Daily Report PDF',
  shareDayReport: 'Share Day Report',
  billsOfDay: 'Bills of the Day',
  noBillsDay: 'No bills on this date',
  noBillsDaySub: 'Record sales on the Becho screen to see them here.',
  profitLabel: 'Profit',
  settingsTitle: 'Shop Settings',
  shopDetailsHeading: 'Shop Details (Printed on Invoice)',
  shopName: 'Shop Name',
  shopAddress: 'Shop Address',
  shopPhone: 'Shop Phone',
  shopPan: 'PAN Number',
  shopLogo: 'Shop Logo (Optional)',
  saveSettings: 'Save Shop Details',
  languageHeading: 'App Language',
  changePasswordHeading: 'Change Password',
  currentPassword: 'Current Password',
  newPassword: 'New Password',
  updatePassword: 'Update Password',
  installApp: 'App install karo',
  offlineBanner: 'Offline — data phone me save hai, net aate hi bhej dega',
  syncOnlineSaved: 'Online — sab save hai',
  syncSyncing: 'Sync ho raha hai...',
  syncPendingOnline: 'Pending data bhej raha hai...',
  syncOfflineSaved: 'Offline — data phone me save hai, net aate hi bhej dega',
  syncPendingCountLabel: 'pending',
  adminTitle: 'Super Admin — Shops',
  createShop: 'Create New Shop',
  totalShops: 'Total Shops',
  activeShops: 'Active',
  planLabel: 'Plan',
  expiryLabel: 'Expires',
  statusActive: 'Active',
  statusInactive: 'Paused',
  statusExpired: 'Expired',
  pauseShop: 'Pause Shop',
  activateShop: 'Activate',
  editPlan: 'Edit Plan',
  ownerName: 'Owner Name',
  ownerMobile: 'Owner Mobile',
  ownerPassword: 'Owner Password',
  resetPasswordOptional: 'Reset Owner Password (Optional)',
  saveChanges: 'Save Changes',
  close: 'Close',
  back: 'Back',
  viewBill: 'View Bill',
  dailyTab: 'Daily',
  monthlyTab: 'Monthly',
  thisMonthBtn: 'This Month',
  lastMonthBtn: 'Last Month',
  pickMonth: 'Pick Month',
  monthlySale: 'Monthly Sale',
  monthlyProfit: 'Monthly Profit',
  jamaMonth: 'Udhaar Jama (Month)',
  monthlyPdfBtn: 'Monthly Report PDF',
  shareMonthReport: 'Share Month Report',
  dailyBreakdownTitle: 'Day-wise Breakdown',
  noBillsMonth: 'No sales recorded this month',
  noBillsMonthSub: 'Bills created during the selected month will appear day by day here.',
  viewShopData: 'View All Data',
  searchShopsPlaceholder: 'Search shop, owner or mobile...',
  todayAllSale: "Today's Total Sale",
  monthAllSale: "This Month's Sale",
  totalAllUdhaar: 'Total Udhaar Baki',
  backToShops: 'All Shops',
  adminOverviewTab: 'Hisaab',
  adminBillsTab: 'Bills',
  adminStockTab: 'Stock',
  adminUdhaarTab: 'Udhaar',
  monthSaleShort: 'Month Sale',
  udhaarBakiShort: 'Udhaar Baki',
  noShopsFound: 'No matching shops found.',
  tapDayHint: 'Tap a day to view its bills',
  priceInputLabel: 'Price (Rs.)',
  discountLabel: 'Discount',
  companyLabel: 'Company / Brand',
  companyPlaceholder: 'e.g. Dabur, Himalaya, Emami',
  allCompanies: 'All Companies',
  skuLabel: 'SKU (Unique ID)',
  skuAutoHint: 'Auto-generated if blank',
  searchProductsSkuCompany: 'Search by name, company or SKU...',
  saveAndReceipt: 'Save & Open Receipt',
  saveAsRecord: 'Save as Record Only (No Receipt)',
  recordOnlyBadge: 'Record',
  recordSavedToast: 'Sale saved as record!',
  cloudBackupHeading: 'Cloud Backup & Multi-Device Sync',
  cloudBackupDesc: 'Back up your shop products, bills, and udhaar ledger securely to the cloud.',
  connectGoogleCloud: 'Connect Google Account',
  syncCloudNow: 'Back Up to Cloud Now',
  disconnectGoogle: 'Disconnect',
  cloudConnectedAs: 'Connected account',
  cloudSyncSuccess: 'Cloud backup synced successfully!',
  googleLoginBtn: 'Continue with Google (Cloud Sync)',
  adminGoogleSignIn: 'Sign in with Google (Super Admin)',
  adminAccountBtn: 'ID & Password',
  adminAccountTitle: 'Super Admin ID & Password',
  adminMobileIdLabel: 'Super Admin Mobile ID (10-digit)',
  adminNewPasswordOptional: 'New Password (optional, min 6 chars)',
  adminSetPasswordLabel: 'Set Login Password (min 6 chars)',
  adminAccountUpdated: 'Super Admin ID & password updated!',
  adminEnvManagedNote: 'Managed via server environment settings (SUPER_ADMIN_MOBILE / SUPER_ADMIN_PASSWORD).',
  adminVerifyWithGoogle: 'Verify with Google (Forgot Password)',
  orContinueWith: 'or',
  ownerEmailLabel: 'Owner Google Email (for cloud login)',
  ownerEmailPlaceholder: 'owner@gmail.com',
  unclaimedBadge: 'Waiting for Google login',
  mobilePasswordOption: 'or sign in with Mobile & Password',
  staticHostHint: 'Cloud hosting detected — please sign in with Google or Mobile & Password.',
  registerTab: 'New Shop',
  loginTabShort: 'Log In',
  registerShopButton: 'Create Free Shop Account',
  adminMobileSetupTitle: 'Enable Mobile Login (No SMS)',
  adminMobileSetupHint: 'Set a password once to sign in as Super Admin on Vercel using Mobile ID 9811110703 + Password (100% free via Supabase).',
  adminMobileSetupButton: 'Enable Mobile Password Login',
  ownerEmailOptionalLabel: 'Owner Google Email (optional)',
  ownerPasswordOptionalLabel: 'Mobile Login Password (optional, min 6)',
  cashReceivedLabel: 'Cash Given by Customer (Rs.)',
  cashReceivedPlaceholder: 'e.g. 500',
  changeToReturnLabel: 'Change to Return',
  remainingShortLabel: 'Short / Remaining',
  exactAmountLabel: 'Exact',
  paidNowLabel: 'Paid Now (Optional, Rs.)',
  paidNowPlaceholder: '0 (leave blank for full udhaar)',
  paidViaLabel: 'Paid via',
  udhaarBakiLabel: 'Udhaar Baki',
  paidLabel: 'Paid',
  partialBadge: 'Partial',
  paidBadge: 'Paid',
  payRemainingBtn: 'Add Payment / Settle Bill',
  billPaymentHistory: 'Bill Payment History',
  linkToBillLabel: 'Apply to Bill (Optional)',
  generalKhataOption: 'Auto — Oldest unpaid bills first',
  autoLogoHint: 'Photo optional — smart logo created automatically from name',
  paidExceedsTotalError: 'Paid amount cannot exceed the bill total.',
  shortToUdhaarLabel: 'Remaining → Udhaar Baki',
  autoUdhaarHint: 'Customer paid less than bill total. Remaining amount will go to Udhaar automatically.',
  cashZeroHint: 'For full udhaar (Rs. 0 paid), select Udhaar directly.',
  pendingBillsTitle: 'Pending Bills (Baki)',
  viewOrPayBill: 'View / Pay',
  receivedSaleLabel: 'Received',
  savePartialBillBtn: 'Save Bill & Add Baki to Udhaar',
  totalListedProducts: 'Listed Products',
  showingCountOf: 'Showing',
  lowStockCountLabel: 'Low Stock',
  itemsCountUnit: 'items',
  posModeTab: 'POS Billing',
  notebookModeTab: 'Sales Notebook',
  notebookTitle: 'Sales Notebook',
  notebookSubtitle: 'Type item name & sold price — auto-calculates profit & short amount',
  notebookItemLabel: 'Product / Item Name',
  notebookItemPlaceholder: 'Type item name (e.g. Moringa, Oil, Rice)...',
  notebookMatchedBadge: 'Matched from List',
  notebookUnlistedHint: 'Custom item (not in list)',
  notebookQtyLabel: 'Qty',
  notebookSoldPriceLabel: 'Sold For (Total Rs.)',
  notebookSoldPricePlaceholder: 'e.g. 450',
  notebookCostOptionalLabel: 'Cost Price per Unit (Optional, for profit)',
  notebookListedTotalLabel: 'List Price',
  notebookCostTotalLabel: 'Cost',
  notebookProfitLabel: 'Profit',
  notebookLossLabel: 'Loss',
  notebookShortfallLabel: 'Kam Paisa',
  notebookExtraLabel: 'Extra',
  notebookNoteLabel: 'Note / Customer (Optional)',
  notebookNotePlaceholder: 'e.g. Regular customer, discount...',
  notebookSaveBtn: 'Save to Notebook',
  notebookSavedToast: 'Saved to notebook:',
  notebookViewAllRecords: 'All Records',
  notebookTodayRecords: "Today's Notebook",
  notebookAllRecords: 'Sales Notebook Records',
  notebookEmptyTitle: 'No notebook entries yet',
  notebookEmptySub: 'Quickly write any item sold and its price to track profit & short amount.',
  notebookDeleteConfirm: 'Delete this entry?',
  notebookDeletedToast: 'Notebook entry deleted.',
  notebookShareWhatsApp: 'Share Notebook',
  notebookEntriesCount: 'Entries',
  notebookTotalSold: 'Total Sold',
  notebookTotalProfit: 'Total Profit',
  notebookTotalShortfall: 'Kam Paisa Aaya',
  notebookFilterAll: 'All',
  notebookSearchPlaceholder: 'Search notebook by item, company or note...',
  notebookRecordOnlyHint: 'Saved as quick notebook record (does not change POS stock or bills).',
  notebookQuickWriteCta: 'Write Sale Note',
  notebookQuickViewCta: 'View Records',
  notebookDashboardTitle: 'Sales Notebook',
  notebookDashboardEmpty: 'Quickly note sold items & price — profit calculates automatically',
  notebookExactPriceBadge: 'Exact list price',
  notebookNoCostHint: 'Cost not set',
  notebookAddItemBtn: 'Add Item to List',
  notebookDraftListTitle: 'Customer Items',
  notebookClearDraft: 'Clear List',
  notebookSaveAllBtn: 'Save All Items',
  notebookSavedBatchToast: 'items saved together:',
  notebookItemAddedToast: 'Added to list:',
  notebookBundleOverrideLabel: 'Total Received (Optional lump-sum)',
  notebookBundleOverridePlaceholder: 'Leave empty to use sum above',
  notebookBundleOverrideHint: 'If customer paid one combined amount (e.g. discount on all items), enter it here.',
  notebookGroupBadge: 'items together',
  notebookMissingSoldForCurrent: 'Enter sold price for the current item or clear it before saving.',
};

const NE: Translations = {
  appName: 'दुकानसाथी',
  tagline: 'सरल बिलिङ, उधारो खाता र स्टक',
  navHome: 'घर',
  navSell: 'बेच्नुहोस्',
  navStock: 'स्टक',
  navUdhaar: 'उधारो',
  navHisaab: 'हिसाब',
  navSettings: 'सेटिङ',
  navAdmin: 'पसलहरू',
  loginTitle: 'आफ्नो पसल लग-इन गर्नुहोस्',
  adminLoginTitle: 'सुपर एडमिन लग-इन',
  loginShopTab: 'पसल लग-इन',
  loginAdminTab: 'सुपर एडमिन',
  mobileLabel: 'मोबाइल नम्बर',
  mobilePlaceholder: '98XXXXXXXX',
  passwordLabel: 'पासवर्ड',
  passwordPlaceholder: 'पासवर्ड लेख्नुहोस्',
  loginButton: 'लग-इन गर्नुहोस्',
  loggingIn: 'लग-इन हुँदैछ...',
  demoFillButton: 'डेमो पसल चलाएर हेर्नुहोस् (9800000001)',
  adminClaimTitle: 'सुपर एडमिन ID र पासवर्ड सेट गर्नुहोस्',
  adminClaimSubtitle: 'एडमिन प्यानल खोल्न र सुरक्षित गर्न १० अंकको मोबाइल ID र पासवर्ड एक पटक सेट गर्नुहोस्।',
  adminClaimButton: 'ID र पासवर्ड सेभ गरी खोल्नुहोस्',
  yourName: 'पूरा नाम',
  needHelp: 'सहयोगको लागि सम्पर्क:',
  logout: 'लग-आउट',
  greetingMorning: 'शुभ प्रभात',
  greetingAfternoon: 'नमस्ते',
  greetingEvening: 'शुभ सन्ध्या',
  todaySale: 'आजको बिक्री',
  todayProfit: 'आजको नाफा',
  billsCount: 'बिल',
  paymentSplit: 'भुक्तानी विवरण',
  cash: 'नगद (Cash)',
  esewa: 'eSewa',
  khalti: 'Khalti',
  udhaar: 'उधारो',
  totalUdhaarBaki: 'कुल उधारो बाँकी',
  jamaToday: 'आजको जम्मा',
  lowStockAlerts: 'कम स्टक चेतावनी',
  allStockHealthy: 'सबै सामान पर्याप्त स्टकमा छन्',
  leftInStock: 'बाँकी',
  minLimit: 'न्यूनतम',
  quickActions: 'छिटो काम',
  actionSell: 'बेच्नुहोस् (Sell)',
  actionUdhaar: 'उधारो खाता',
  actionStock: 'स्टक',
  actionHisaab: 'हिसाब',
  searchProducts: 'सामानको नाम खोज्नुहोस्...',
  inStock: 'स्टक',
  outOfStock: 'स्टक सकियो',
  lowStockBadge: 'कम',
  addToCart: 'थप्नुहोस्',
  itemsSelected: 'सामान',
  viewCartBill: 'बिल बनाउनुहोस्',
  checkoutTitle: 'बिक्री र बिल पक्का गर्नुहोस्',
  paymentTypeLabel: 'भुक्तानी तरिका',
  customerDetailsOptional: 'ग्राहक विवरण (ऐच्छिक)',
  customerDetailsRequired: 'ग्राहकको नाम र मोबाइल (उधारोमा अनिवार्य)',
  customerName: 'ग्राहकको नाम',
  customerMobile: 'मोबाइल नम्बर',
  createBill: 'बिल सेभ गर्नुहोस्',
  creatingBill: 'बिल बन्दैछ...',
  clearCart: 'खाली गर्नुहोस्',
  noProductsYet: 'कुनै सामान भेटिएन',
  noProductsSub: 'एक ट्यापमा बेच्नको लागि फोटो र मूल्य सहित सामान थप्नुहोस्।',
  addFirstProduct: 'नयाँ सामान थप्नुहोस्',
  billHeading: 'बिक्री बिल',
  billNo: 'बिल नं.',
  dateLabel: 'मिति',
  paymentLabel: 'भुक्तानी',
  customerLabel: 'ग्राहक',
  itemCol: 'सामान',
  qtyCol: 'परिमाण',
  rateCol: 'दर',
  amountCol: 'रकम',
  totalLabel: 'जम्मा रकम',
  shareWhatsApp: 'WhatsApp मा पठाउनुहोस्',
  downloadPdf: 'PDF डाउनलोड',
  newBill: 'नयाँ बिल',
  cancelBill: 'बिल रद्द गर्नुहोस्',
  cancelledBadge: 'रद्द गरिएको',
  cancelReasonLabel: 'आजको बिल रद्द गर्नुको कारण',
  cancelReasonPlaceholder: 'जस्तै: ग्राहकले सामान फिर्ता गरे / परिमाण गलत भयो',
  confirmCancelBill: 'बिल रद्द गरी स्टक फिर्ता गर्नुहोस्',
  stockTitle: 'सामान र स्टक',
  addProduct: 'नयाँ सामान',
  editProduct: 'सच्याउनुहोस्',
  purchaseEntry: 'माल आयो',
  productName: 'सामानको नाम',
  productPhoto: 'सामानको फोटो',
  uploadPhoto: 'फोटो छान्नुहोस्',
  costPrice: 'खरिद मूल्य (Rs.)',
  sellPrice: 'बिक्री मूल्य (Rs.)',
  openingStock: 'सुरुवाती स्टक',
  currentStock: 'हालको स्टक',
  lowStockLimit: 'कम स्टक सीमा',
  unitLabel: 'एकाइ',
  saveProduct: 'सामान सेभ गर्नुहोस्',
  deactivateProduct: 'सामान निष्क्रिय गर्नुहोस्',
  confirmDeactivate: 'बिक्री स्क्रिनबाट यो सामान लुकाउने? पुराना बिलहरू सुरक्षित रहनेछन्।',
  supplierName: 'सप्लायरको नाम (ऐच्छिक)',
  supplierPlaceholder: 'जस्तै: ORYIZON होलसेल',
  purchaseQty: 'आएको परिमाण',
  purchaseCostPrice: 'नयाँ खरिद दर (Rs.)',
  savePurchase: 'स्टकमा थप्नुहोस्',
  udhaarTitle: 'उधारो खाता',
  totalMarketBaki: 'बजारमा कुल उधारो बाँकी',
  searchCustomers: 'ग्राहकको नाम वा मोबाइल खोज्नुहोस्...',
  noUdhaarTitle: 'अहिले उधारो खाता छैन',
  noUdhaarSub: 'उधारो बिल बनाउँदा ग्राहकको खाता स्वतः बन्छ।',
  goToSell: 'बेच्ने स्क्रिनमा जानुहोस्',
  overdueLabel: 'भाखा नाघेको',
  settledLabel: 'चुकता',
  recordJama: 'जम्मा लेख्नुहोस्',
  remindWhatsApp: 'याद दिलाउनुहोस्',
  khataHistory: 'खाता विवरण',
  liyaLabel: 'लियो (उधारो)',
  jamaLabel: 'जमा (तिरेको)',
  jamaAmount: 'जम्मा रकम (Rs.)',
  jamaNote: 'टिप्पणी (ऐच्छिक)',
  saveJama: 'जम्मा सेभ गर्नुहोस्',
  hisaabTitle: 'हिसाब र रिपोर्ट',
  todayBtn: 'आज',
  yesterdayBtn: 'हिजो',
  pickDate: 'मिति छान्नुहोस्',
  dailyPdfBtn: 'दैनिक PDF रिपोर्ट',
  shareDayReport: 'आजको हिसाब WhatsApp',
  billsOfDay: 'दिनका बिलहरू',
  noBillsDay: 'यो मितिमा कुनै बिल छैन',
  noBillsDaySub: 'बिक्री स्क्रिनबाट बिल बनाएपछि यहाँ देखिनेछ।',
  profitLabel: 'नाफा',
  settingsTitle: 'पसल सेटिङ',
  shopDetailsHeading: 'पसलको विवरण (बिलमा छापिने)',
  shopName: 'पसलको नाम',
  shopAddress: 'ठेगाना',
  shopPhone: 'फोन नम्बर',
  shopPan: 'PAN नम्बर',
  shopLogo: 'पसलको लोगो (ऐच्छिक)',
  saveSettings: 'विवरण सेभ गर्नुहोस्',
  languageHeading: 'भाषा छान्नुहोस्',
  changePasswordHeading: 'पासवर्ड बदल्नुहोस्',
  currentPassword: 'हालको पासवर्ड',
  newPassword: 'नयाँ पासवर्ड',
  updatePassword: 'पासवर्ड अपडेट गर्नुहोस्',
  installApp: 'App install गर्नुहोस्',
  offlineBanner: 'Offline — डाटा फोनमा सेभ छ, नेट आउनासाथ पठाइन्छ',
  syncOnlineSaved: 'Online — सब सेभ छ',
  syncSyncing: 'सिङ्क हुँदैछ...',
  syncPendingOnline: 'डाटा सर्भरमा पठाइँदैछ...',
  syncOfflineSaved: 'Offline — डाटा फोनमा सेभ छ, नेट आउनासाथ पठाइन्छ',
  syncPendingCountLabel: 'बाँकी',
  adminTitle: 'सुपर एडमिन — पसलहरू',
  createShop: 'नयाँ पसल बनाउनुहोस्',
  totalShops: 'कुल पसल',
  activeShops: 'सक्रिय',
  planLabel: 'प्लान',
  expiryLabel: 'म्याद',
  statusActive: 'सक्रिय',
  statusInactive: 'बन्द',
  statusExpired: 'म्याद सकियो',
  pauseShop: 'बन्द गर्नुहोस्',
  activateShop: 'सक्रिय गर्नुहोस्',
  editPlan: 'प्लान सच्याउनुहोस्',
  ownerName: 'मालिकको नाम',
  ownerMobile: 'मालिकको मोबाइल',
  ownerPassword: 'मालिकको पासवर्ड',
  resetPasswordOptional: 'नयाँ पासवर्ड (बदल्ने भए मात्र)',
  saveChanges: 'परिवर्तन सेभ गर्नुहोस्',
  close: 'बन्द गर्नुहोस्',
  back: 'पछाडि',
  viewBill: 'बिल हेर्नुहोस्',
  dailyTab: 'दैनिक',
  monthlyTab: 'मासिक',
  thisMonthBtn: 'यो महिना',
  lastMonthBtn: 'गत महिना',
  pickMonth: 'महिना छान्नुहोस्',
  monthlySale: 'मासिक बिक्री',
  monthlyProfit: 'मासिक नाफा',
  jamaMonth: 'यो महिनाको जम्मा',
  monthlyPdfBtn: 'मासिक PDF रिपोर्ट',
  shareMonthReport: 'मासिक हिसाब WhatsApp',
  dailyBreakdownTitle: 'दिन अनुसारको विवरण',
  noBillsMonth: 'यो महिनामा कुनै बिक्री छैन',
  noBillsMonthSub: 'छानिएको महिनामा बनेका बिलहरू यहाँ दिन अनुसार देखिनेछन्।',
  viewShopData: 'पूरा डेटा हेर्नुहोस्',
  searchShopsPlaceholder: 'पसल, मालिक वा मोबाइल खोज्नुहोस्...',
  todayAllSale: 'सबै पसलको आजको बिक्री',
  monthAllSale: 'यो महिनाको कुल बिक्री',
  totalAllUdhaar: 'कुल उधारो बाँकी',
  backToShops: 'सबै पसल',
  adminOverviewTab: 'हिसाब',
  adminBillsTab: 'बिलहरू',
  adminStockTab: 'स्टक',
  adminUdhaarTab: 'उधारो',
  monthSaleShort: 'मासिक बिक्री',
  udhaarBakiShort: 'उधारो बाँकी',
  noShopsFound: 'कुनै पसल भेटिएन।',
  tapDayHint: 'त्यो दिनको बिल हेर्न ट्याप गर्नुहोस्',
  priceInputLabel: 'दर (Rs.)',
  discountLabel: 'छुट',
  companyLabel: 'कम्पनी / ब्रान्ड',
  companyPlaceholder: 'जस्तै: Dabur, Himalaya, Emami',
  allCompanies: 'सबै कम्पनी',
  skuLabel: 'SKU (युनिक आईडी)',
  skuAutoHint: 'खाली राखेमा आफै बन्छ',
  searchProductsSkuCompany: 'सामान, कम्पनी वा SKU खोज्नुहोस्...',
  saveAndReceipt: 'बिल र रसिद बनाउनुहोस्',
  saveAsRecord: 'रसिद बिना रेकर्ड मात्र सेभ',
  recordOnlyBadge: 'रेकर्ड',
  recordSavedToast: 'बिक्री रेकर्ड सेभ भयो!',
  cloudBackupHeading: 'क्लाउड ब्याकअप र सिङ्क',
  cloudBackupDesc: 'आफ्नो पसलको सामान, बिल र उधारो खाता सुरक्षित क्लाउडमा ब्याकअप राख्नुहोस्।',
  connectGoogleCloud: 'Google खाता जोड्नुहोस्',
  syncCloudNow: 'अहिले क्लाउडमा सेभ गर्नुहोस्',
  disconnectGoogle: 'हटाउनुहोस्',
  cloudConnectedAs: 'जोडिएको खाता',
  cloudSyncSuccess: 'क्लाउड ब्याकअप सफलतापूर्वक सेभ भयो!',
  googleLoginBtn: 'Google बाट लग-इन (क्लाउड सिङ्क)',
  adminGoogleSignIn: 'Google बाट सुपर एडमिन लग-इन',
  adminAccountBtn: 'ID र पासवर्ड',
  adminAccountTitle: 'सुपर एडमिन ID र पासवर्ड',
  adminMobileIdLabel: 'सुपर एडमिन मोबाइल ID (१० अंक)',
  adminNewPasswordOptional: 'नयाँ पासवर्ड (बदल्ने भए कम्तिमा ६ अक्षर)',
  adminSetPasswordLabel: 'लग-इन पासवर्ड राख्नुहोस् (कम्तिमा ६ अक्षर)',
  adminAccountUpdated: 'सुपर एडमिन ID र पासवर्ड अपडेट भयो!',
  adminEnvManagedNote: 'अहिले सर्भर सेटिङ (SUPER_ADMIN_MOBILE / SUPER_ADMIN_PASSWORD) बाट नियन्त्रित छ।',
  adminVerifyWithGoogle: 'Google बाट प्रमाणित गर्नुहोस्',
  orContinueWith: 'वा',
  ownerEmailLabel: 'मालिकको Google ईमेल (लग-इनको लागि)',
  ownerEmailPlaceholder: 'owner@gmail.com',
  unclaimedBadge: 'Google लग-इनको प्रतीक्षामा',
  mobilePasswordOption: 'वा मोबाइल नम्बर र पासवर्डबाट',
  staticHostHint: 'कृपया Google वा मोबाइल नम्बर र पासवर्डबाट लग-इन गर्नुहोस्।',
  registerTab: 'नयाँ पसल',
  loginTabShort: 'लग-इन',
  registerShopButton: 'नयाँ पसल खाता खोल्नुहोस्',
  adminMobileSetupTitle: 'मोबाइल लग-इन चालु गर्नुहोस् (SMS बिना)',
  adminMobileSetupHint: 'एक पटक पासवर्ड राख्नुहोस्, त्यसपछि Vercel मा मोबाइल ID 9811110703 र पासवर्डबाट सुपर एडमिन लग-इन हुनेछ (१००% निःशुल्क)।',
  adminMobileSetupButton: 'मोबाइल पासवर्ड सेट गर्नुहोस्',
  ownerEmailOptionalLabel: 'मालिकको Google ईमेल (वैकल्पिक)',
  ownerPasswordOptionalLabel: 'मोबाइल लग-इन पासवर्ड (वैकल्पिक, कम्तिमा ६)',
  cashReceivedLabel: 'ग्राहकले दिएको पैसा (Rs.)',
  cashReceivedPlaceholder: 'जस्तै 500',
  changeToReturnLabel: 'फिर्ता दिनुपर्ने',
  remainingShortLabel: 'अझै बाँकी',
  exactAmountLabel: 'बराबर',
  paidNowLabel: 'अहिले तिरेको (ऐच्छिक, Rs.)',
  paidNowPlaceholder: '0 (पूरा उधारोको लागि खाली राख्नुहोस्)',
  paidViaLabel: 'भुक्तानी माध्यम',
  udhaarBakiLabel: 'उधारो बाँकी',
  paidLabel: 'तिरेको',
  partialBadge: 'आंशिक',
  paidBadge: 'चुकता',
  payRemainingBtn: 'बाँकी रकम थप्नुहोस् / चुक्ता',
  billPaymentHistory: 'यस बिलको भुक्तानी विवरण',
  linkToBillLabel: 'बिलमा जोड्नुहोस् (ऐच्छिक)',
  generalKhataOption: 'अटो — पहिला पुरानो बाँकी बिल',
  autoLogoHint: 'फोटो अनिवार्य छैन — नाम अनुसार स्मार्ट लोगो आफै बन्छ',
  paidExceedsTotalError: 'तिरेको रकम बिलको जम्मा भन्दा बढी हुन सक्दैन।',
  shortToUdhaarLabel: 'बाँकी → उधारो खातामा',
  autoUdhaarHint: 'बिल भन्दा कम पैसा आयो। बाँकी रकम स्वतः उधारो खातामा जानेछ।',
  cashZeroHint: 'पूरा उधारोको लागि सिधै उधारो छान्नुहोस्।',
  pendingBillsTitle: 'बाँकी बिलहरू',
  viewOrPayBill: 'हेर्नुहोस् / तिर्नुहोस्',
  receivedSaleLabel: 'प्राप्त',
  savePartialBillBtn: 'बिल सेभ गरी बाँकी उधारोमा लेख्नुहोस्',
  totalListedProducts: 'कुल लिस्ट सामान',
  showingCountOf: 'देखाइएका',
  lowStockCountLabel: 'कम स्टक',
  itemsCountUnit: 'सामान',
  posModeTab: 'POS बिलिङ',
  notebookModeTab: 'बिक्री नोटबुक',
  notebookTitle: 'बिक्री नोटबुक',
  notebookSubtitle: 'सामानको नाम र बिक्री मूल्य लेख्नुहोस् — नाफा र कम पैसा आफै हिसाब हुन्छ',
  notebookItemLabel: 'सामानको नाम',
  notebookItemPlaceholder: 'सामानको नाम लेख्नुहोस् (जस्तै: Moringa, तेल, चामल)...',
  notebookMatchedBadge: 'लिस्टबाट मिल्यो',
  notebookUnlistedHint: 'लिस्ट बाहिरको सामान',
  notebookQtyLabel: 'परिमाण',
  notebookSoldPriceLabel: 'बिक्री रकम (जम्मा Rs.)',
  notebookSoldPricePlaceholder: 'जस्तै: 450',
  notebookCostOptionalLabel: 'खरिद दर प्रति थान (ऐच्छिक, नाफाको लागि)',
  notebookListedTotalLabel: 'लिस्ट मूल्य',
  notebookCostTotalLabel: 'खरिद',
  notebookProfitLabel: 'नाफा',
  notebookLossLabel: 'घाटा',
  notebookShortfallLabel: 'कम पैसा',
  notebookExtraLabel: 'बढी',
  notebookNoteLabel: 'नोट / ग्राहक (ऐच्छिक)',
  notebookNotePlaceholder: 'जस्तै: नियमित ग्राहक, छुट...',
  notebookSaveBtn: 'नोटबुकमा सेभ गर्नुहोस्',
  notebookSavedToast: 'नोटबुकमा सेभ भयो:',
  notebookViewAllRecords: 'सबै रेकर्ड',
  notebookTodayRecords: 'आजको नोटबुक',
  notebookAllRecords: 'बिक्री नोटबुक रेकर्ड',
  notebookEmptyTitle: 'नोटबुकमा अझै रेकर्ड छैन',
  notebookEmptySub: 'बिक्री भएको सामान र रकम लेखेर नाफा र कम पैसा सजिलै राख्नुहोस्।',
  notebookDeleteConfirm: 'यो रेकर्ड हटाउने?',
  notebookDeletedToast: 'नोटबुक रेकर्ड हटाइयो।',
  notebookShareWhatsApp: 'नोटबुक WhatsApp',
  notebookEntriesCount: 'कुल रेकर्ड',
  notebookTotalSold: 'जम्मा बिक्री',
  notebookTotalProfit: 'जम्मा नाफा',
  notebookTotalShortfall: 'कम पैसा आएको',
  notebookFilterAll: 'सबै',
  notebookSearchPlaceholder: 'सामान, कम्पनी वा नोट खोज्नुहोस्...',
  notebookRecordOnlyHint: 'यो छिटो नोटबुक रेकर्ड हो (POS स्टक वा बिलमा असर गर्दैन)।',
  notebookQuickWriteCta: 'बिक्री लेख्नुहोस्',
  notebookQuickViewCta: 'रेकर्ड हेर्नुहोस्',
  notebookDashboardTitle: 'बिक्री नोटबुक',
  notebookDashboardEmpty: 'सामान र बिक्री रकम टिप्नुहोस् — नाफा र कम पैसा आफै निस्कन्छ',
  notebookExactPriceBadge: 'पूरा लिस्ट मूल्य',
  notebookNoCostHint: 'खरिद दर छैन',
  notebookAddItemBtn: 'अर्को सामान थप्नुहोस्',
  notebookDraftListTitle: 'ग्राहकको सामानहरू',
  notebookClearDraft: 'लिस्ट खाली गर्नुहोस्',
  notebookSaveAllBtn: 'सबै सामान सेभ गर्नुहोस्',
  notebookSavedBatchToast: 'सामान एकैसाथ सेभ भयो:',
  notebookItemAddedToast: 'लिस्टमा थपियो:',
  notebookBundleOverrideLabel: 'एकमुष्ट प्राप्त रकम (ऐच्छिक)',
  notebookBundleOverridePlaceholder: 'खाली राखेमा माथिको जम्मा सेभ हुन्छ',
  notebookBundleOverrideHint: 'ग्राहकले सबै सामानको एकैचोटी छुट सहित रकम दिएमा यहाँ लेख्नुहोस्।',
  notebookGroupBadge: 'सामान एकैसाथ',
  notebookMissingSoldForCurrent: 'अहिलेको सामानको बिक्री मूल्य लेख्नुहोस् वा खाली गरेर सेभ गर्नुहोस्।',
};

export function getTranslations(lang: Language): Translations {
  return lang === 'ne' ? NE : EN;
}
