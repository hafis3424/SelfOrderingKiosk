import type { Language } from '../types/database';

export interface KioskCopy {
  kioskLabel: string;
  brandTagline: string;
  tapToOrder: string;
  dineIn: string;
  takeaway: string;
  selectOrderType: string;
  allCategories: string;
  soldOut: string;
  add: string;
  veg: string;
  nonVeg: string;
  combo: string;
  yourCart: string;
  emptyCartTitle: string;
  emptyCartDesc: string;
  clearCart: string;
  itemsCount: (count: number) => string;
  subtotal: string;
  taxIncluded: string;
  total: string;
  proceedToPay: string;
  viewCart: string;
  upsellTitle: string;
  upsellSubtitle: string;
  added: string;
  addUpsell: string;
  noThanksContinue: string;
  checkoutTitle: string;
  checkoutSubtitle: string;
  payViaUpi: string;
  payViaUpiDesc: string;
  payAtCounter: string;
  payAtCounterDesc: string;
  upiOfflineDisabled: string;
  scanToPay: string;
  upiTimerLabel: string;
  upiExpired: string;
  retryPayment: string;
  demoSimulatePaid: string;
  demoModeBadge: string;
  offlineBanner: string;
  onlineBadge: string;
  offlineBadge: string;
  queuedCount: (count: number) => string;
  processingOrder: string;
  orderConfirmed: string;
  yourToken: string;
  paidBadge: string;
  payAtCounterBadge: string;
  queuedOfflineBadge: string;
  printReceipt: string;
  startNewOrder: string;
  autoResetIn: (seconds: number) => string;
  resetPaused: string;
  pauseReset: string;
  backToMenu: string;
  changeBranch: string;
  switchToStart: string;
}

export const KIOSK_TRANSLATIONS: Record<Language, KioskCopy> = {
  en: {
    kioskLabel: 'Self-Ordering Kiosk',
    brandTagline: 'Freshly prepared. Ready in minutes.',
    tapToOrder: 'TAP TO ORDER',
    dineIn: 'Dine-In',
    takeaway: 'Takeaway',
    selectOrderType: 'Choose how you would like to enjoy your meal',
    allCategories: 'All Items',
    soldOut: 'Sold Out',
    add: 'Add',
    veg: 'Veg',
    nonVeg: 'Non-Veg',
    combo: 'Combo',
    yourCart: 'Your Order',
    emptyCartTitle: 'Your cart is empty',
    emptyCartDesc: 'Tap any item from the menu to start building your order.',
    clearCart: 'Clear',
    itemsCount: (count) => `${count} ${count === 1 ? 'item' : 'items'}`,
    subtotal: 'Subtotal',
    taxIncluded: 'Inclusive of all taxes',
    total: 'Total',
    proceedToPay: 'Proceed to Pay',
    viewCart: 'View Order',
    upsellTitle: 'Make it even better!',
    upsellSubtitle: 'Add a quick side or chilled drink before checkout',
    added: 'Added',
    addUpsell: '+ Add',
    noThanksContinue: 'No thanks, continue to payment',
    checkoutTitle: 'Choose Payment Method',
    checkoutSubtitle: 'Complete your order securely at the kiosk or pay at the counter',
    payViaUpi: 'Pay via UPI QR',
    payViaUpiDesc: 'Instant payment with GPay, PhonePe, Paytm or any UPI app',
    payAtCounter: 'Pay at Counter',
    payAtCounterDesc: 'Print your token now and pay cash/card/UPI at the counter',
    upiOfflineDisabled: 'UPI QR is unavailable while offline. Please use Pay at Counter.',
    scanToPay: 'Scan with any UPI app to pay',
    upiTimerLabel: 'QR expires in',
    upiExpired: 'Payment window expired. Please generate a new QR or pay at the counter.',
    retryPayment: 'Generate New QR',
    demoSimulatePaid: 'Demo: Simulate Payment Paid',
    demoModeBadge: 'DEMO MODE — Mock Payment',
    offlineBanner: 'Offline Mode: Showing cached menu. Orders will be queued for Pay at Counter.',
    onlineBadge: 'Online',
    offlineBadge: 'Offline',
    queuedCount: (count) => `${count} queued`,
    processingOrder: 'Placing your order...',
    orderConfirmed: 'Order Confirmed!',
    yourToken: 'YOUR TOKEN NUMBER',
    paidBadge: 'PAID',
    payAtCounterBadge: 'PAY AT COUNTER',
    queuedOfflineBadge: 'QUEUED OFFLINE — PAY AT COUNTER',
    printReceipt: 'Print / Save PDF Receipt',
    startNewOrder: 'Start New Order',
    autoResetIn: (seconds) => `Returning to home in ${seconds}s`,
    resetPaused: 'Auto-reset paused',
    pauseReset: 'Pause',
    backToMenu: 'Back to Menu',
    changeBranch: 'Switch Branch',
    switchToStart: 'Home',
  },
  ml: {
    kioskLabel: 'സെൽഫ്-ഓർഡറിംഗ് കിയോസ്ക്',
    brandTagline: 'ചൂടോടെ, വേഗത്തിൽ തയ്യാറാക്കുന്നത്.',
    tapToOrder: 'ഓർഡർ ചെയ്യാൻ ടാപ്പ് ചെയ്യുക',
    dineIn: 'ഡൈൻ-ഇൻ',
    takeaway: 'ടേക്ക് എവേ',
    selectOrderType: 'ഓർഡർ തരം തിരഞ്ഞെടുക്കുക',
    allCategories: 'എല്ലാ വിഭവങ്ങളും',
    soldOut: 'തീർന്നു',
    add: 'ചേർക്കുക',
    veg: 'വെജ്',
    nonVeg: 'നോൺ-വെജ്',
    combo: 'കോംബോ',
    yourCart: 'നിങ്ങളുടെ ഓർഡർ',
    emptyCartTitle: 'കാർട്ട് ശൂന്യമാണ്',
    emptyCartDesc: 'ഓർഡർ തുടങ്ങാൻ മെനുവിൽ നിന്ന് വിഭവങ്ങൾ തിരഞ്ഞെടുക്കുക.',
    clearCart: 'ക്ലിയർ',
    itemsCount: (count) => `${count} ഇനങ്ങൾ`,
    subtotal: 'ആകെ തുക',
    taxIncluded: 'നികുതികൾ ഉൾപ്പെടെ',
    total: 'മൊത്തം',
    proceedToPay: 'പേയ്‌മെന്റിലേക്ക് പോകുക',
    viewCart: 'ഓർഡർ കാണുക',
    upsellTitle: 'കൂടുതൽ രുചികരമാക്കാം!',
    upsellSubtitle: 'ഫ്രൈസ് അല്ലെങ്കിൽ തണുത്ത പാനീയം ചേർക്കണോ?',
    added: 'ചേർത്തു',
    addUpsell: '+ ചേർക്കുക',
    noThanksContinue: 'വേണ്ട, പേയ്‌മെന്റിലേക്ക് പോകുക',
    checkoutTitle: 'പേയ്‌മെന്റ് രീതി തിരഞ്ഞെടുക്കുക',
    checkoutSubtitle: 'UPI QR വഴിയോ കൗണ്ടറിലോ പണമടയ്ക്കാം',
    payViaUpi: 'UPI QR വഴി അടയ്ക്കുക',
    payViaUpiDesc: 'GPay, PhonePe, Paytm തുടങ്ങി ഏത് UPI ആപ്പും ഉപയോഗിക്കാം',
    payAtCounter: 'കൗണ്ടറിൽ അടയ്ക്കുക',
    payAtCounterDesc: 'ടോക്കൺ ഇപ്പോൾ എടുത്ത് കൗണ്ടറിൽ പണമടയ്ക്കുക',
    upiOfflineDisabled: 'ഓഫ്‌ലൈൻ ആയതിനാൽ UPI ലഭ്യമല്ല. കൗണ്ടറിൽ അടയ്ക്കുക.',
    scanToPay: 'ഏത് UPI ആപ്പ് ഉപയോഗിച്ചും സ്കാൻ ചെയ്യുക',
    upiTimerLabel: 'QR കാലഹരണപ്പെടുന്ന സമയം',
    upiExpired: 'സമയം കഴിഞ്ഞു. പുതിയ QR ഉണ്ടാക്കുക അല്ലെങ്കിൽ കൗണ്ടറിൽ അടയ്ക്കുക.',
    retryPayment: 'പുതിയ QR ഉണ്ടാക്കുക',
    demoSimulatePaid: 'ഡെമോ: പേയ്‌മെന്റ് പൂർത്തിയായി',
    demoModeBadge: 'ഡെമോ മോഡ് — മോക്ക് പേയ്‌മെന്റ്',
    offlineBanner: 'ഓഫ്‌ലൈൻ മോഡ്: കാഷ് ചെയ്ത മെനു കാണിക്കുന്നു. ഓർഡറുകൾ കൗണ്ടർ പേയ്‌മെന്റായി ക്യൂ ചെയ്യും.',
    onlineBadge: 'ഓൺലൈൻ',
    offlineBadge: 'ഓഫ്‌ലൈൻ',
    queuedCount: (count) => `${count} ക്യൂവിൽ`,
    processingOrder: 'ഓർഡർ നൽകുന്നു...',
    orderConfirmed: 'ഓർഡർ സ്ഥിരീകരിച്ചു!',
    yourToken: 'നിങ്ങളുടെ ടോക്കൺ നമ്പർ',
    paidBadge: 'അടച്ചു (PAID)',
    payAtCounterBadge: 'കൗണ്ടറിൽ അടയ്ക്കുക',
    queuedOfflineBadge: 'ഓഫ്‌ലൈൻ ക്യൂ — കൗണ്ടറിൽ അടയ്ക്കുക',
    printReceipt: 'പ്രിന്റ് / PDF സേവ് ചെയ്യുക',
    startNewOrder: 'പുതിയ ഓർഡർ',
    autoResetIn: (seconds) => `${seconds} സെക്കൻഡിനുള്ളിൽ ഹോമിലേക്ക്`,
    resetPaused: 'ഓട്ടോ-റീസെറ്റ് താൽക്കാലികമായി നിർത്തി',
    pauseReset: 'നിർത്തുക',
    backToMenu: 'മെനുവിലേക്ക്',
    changeBranch: 'ബ്രാഞ്ച് മാറ്റുക',
    switchToStart: 'ഹോം',
  },
};
