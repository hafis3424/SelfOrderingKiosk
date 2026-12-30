import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Loader2,
  QrCode,
  Store,
  WifiOff,
  X,
} from 'lucide-react';
import { KIOSK_TRANSLATIONS } from '../../data/translations';
import { APP_CONFIG } from '../../lib/supabase';
import { buildDemoUpiUri } from '../../services/kioskService';
import type { Branch, Brand, Language } from '../../types/database';
import { formatCountdown, formatCurrency } from '../../utils/format';

interface CheckoutModalProps {
  isOpen: boolean;
  brand: Brand;
  branch: Branch;
  total: number;
  language: Language;
  isOffline: boolean;
  isSubmitting: boolean;
  idempotencyKey: string;
  onPayCounter: () => void;
  onPayUpiConfirmed: () => void;
  onClose: () => void;
}

const UPI_COUNTDOWN_SECONDS = 120;

export function CheckoutModal({
  isOpen,
  brand,
  branch,
  total,
  language,
  isOffline,
  isSubmitting,
  idempotencyKey,
  onPayCounter,
  onPayUpiConfirmed,
  onClose,
}: CheckoutModalProps) {
  const [step, setStep] = useState<'select' | 'upi'>('select');
  const [secondsLeft, setSecondsLeft] = useState(UPI_COUNTDOWN_SECONDS);

  const t = KIOSK_TRANSLATIONS[language];

  useEffect(() => {
    if (!isOpen) {
      setStep('select');
      setSecondsLeft(UPI_COUNTDOWN_SECONDS);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || step !== 'upi' || secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, step, secondsLeft]);

  if (!isOpen) return null;

  const upiUri = buildDemoUpiUri({
    branchSlug: branch.slug,
    brandName: brand.name,
    amount: total,
    reference: idempotencyKey,
  });

  const isExpired = step === 'upi' && secondsLeft === 0;

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-xs sm:p-4">
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            {step === 'upi' && !isSubmitting && (
              <button
                type="button"
                onClick={() => setStep('select')}
                aria-label="Back to payment methods"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            )}
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                {step === 'select' ? t.checkoutTitle : t.payViaUpi}
              </h2>
              <p className="text-xs font-semibold text-slate-500">
                {branch.name} • {t.total}: {formatCurrency(total)}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close checkout"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-5 sm:p-6">
          {isSubmitting ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <Loader2 className="h-12 w-12 animate-spin text-rose-600" />
              <p className="mt-4 text-base font-bold text-slate-800">{t.processingOrder}</p>
            </div>
          ) : step === 'select' ? (
            <div className="space-y-3.5">
              <p className="text-sm text-slate-600">{t.checkoutSubtitle}</p>

              {/* Option A: Dynamic UPI QR */}
              <button
                type="button"
                disabled={isOffline}
                onClick={() => {
                  setSecondsLeft(UPI_COUNTDOWN_SECONDS);
                  setStep('upi');
                }}
                className={`flex w-full items-center gap-4 rounded-2xl border-2 p-4 text-left transition ${
                  isOffline
                    ? 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-60'
                    : 'border-rose-200 bg-rose-50/60 hover:border-rose-500 hover:bg-rose-50'
                }`}
              >
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-rose-600 text-white shadow-sm">
                  <QrCode className="h-7 w-7" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-extrabold text-slate-900">
                      {t.payViaUpi}
                    </span>
                    {isOffline && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                        <WifiOff className="h-3 w-3" />
                        {t.offlineBadge}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {isOffline ? t.upiOfflineDisabled : t.payViaUpiDesc}
                  </p>
                </div>
              </button>

              {/* Option B: Pay at Counter */}
              <button
                type="button"
                onClick={onPayCounter}
                className="flex w-full items-center gap-4 rounded-2xl border-2 border-slate-200 bg-white p-4 text-left transition hover:border-slate-900 hover:bg-slate-50"
              >
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-sm">
                  <Store className="h-7 w-7" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-base font-extrabold text-slate-900">
                    {t.payAtCounter}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">{t.payAtCounterDesc}</p>
                </div>
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center text-center">
              {APP_CONFIG.demoMode && (
                <span className="mb-3 rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-800">
                  {t.demoModeBadge}
                </span>
              )}

              <div
                className={`rounded-3xl border-2 bg-white p-4 shadow-sm ${
                  isExpired ? 'border-rose-300 opacity-40' : 'border-slate-200'
                }`}
              >
                <QRCodeSVG value={upiUri} size={200} level="M" includeMargin={false} />
              </div>

              <div className="mt-4 text-2xl font-extrabold text-slate-900">
                {formatCurrency(total)}
              </div>
              <p className="mt-1 text-sm font-medium text-slate-600">{t.scanToPay}</p>

              {isExpired ? (
                <div className="mt-4 w-full space-y-2">
                  <p className="rounded-xl bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700">
                    {t.upiExpired}
                  </p>
                  <button
                    type="button"
                    onClick={() => setSecondsLeft(UPI_COUNTDOWN_SECONDS)}
                    className="min-h-[48px] w-full rounded-xl bg-rose-600 text-sm font-bold text-white hover:bg-rose-700"
                  >
                    {t.retryPayment}
                  </button>
                </div>
              ) : (
                <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3.5 py-1.5 text-xs font-bold text-slate-700">
                  <Clock className="h-4 w-4 text-rose-600" />
                  <span>{t.upiTimerLabel}:</span>
                  <span className="font-mono text-sm text-rose-600">
                    {formatCountdown(secondsLeft)}
                  </span>
                </div>
              )}

              {APP_CONFIG.demoMode && !isExpired && (
                <button
                  type="button"
                  onClick={onPayUpiConfirmed}
                  className="mt-5 flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-6 text-sm font-extrabold text-white shadow-lg transition hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-5 w-5" />
                  {t.demoSimulatePaid}
                </button>
              )}

              <button
                type="button"
                onClick={onPayCounter}
                className="mt-3 min-h-[44px] w-full rounded-xl text-xs font-bold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              >
                {t.payAtCounter}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
