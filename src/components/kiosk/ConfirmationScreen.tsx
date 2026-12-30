import { useEffect, useState } from 'react';
import { CheckCircle2, Pause, Printer, RotateCcw } from 'lucide-react';
import { KIOSK_TRANSLATIONS } from '../../data/translations';
import { useSettingsStore } from '../../store/useSettingsStore';
import type { Branch, Brand, Language, OrderWithItems } from '../../types/database';
import { formatCurrency, formatToken, localize } from '../../utils/format';
import { printOrderReceipt } from '../../utils/printer';
import { ReceiptPrintView } from '../ReceiptPrintView';

interface ConfirmationScreenProps {
  brand: Brand;
  branch: Branch;
  orderWithItems: OrderWithItems;
  queuedOffline: boolean;
  language: Language;
  onStartNewOrder: () => void;
}

const AUTO_RESET_SECONDS = 10;

export function ConfirmationScreen({
  brand,
  branch,
  orderWithItems,
  queuedOffline,
  language,
  onStartNewOrder,
}: ConfirmationScreenProps) {
  const [secondsLeft, setSecondsLeft] = useState(AUTO_RESET_SECONDS);
  const [isPaused, setIsPaused] = useState(false);
  const [printNote, setPrintNote] = useState('');
  const { printerMode } = useSettingsStore();

  const t = KIOSK_TRANSLATIONS[language];
  const { order, items } = orderWithItems;

  useEffect(() => {
    if (isPaused) return;
    if (secondsLeft <= 0) {
      onStartNewOrder();
      return;
    }
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => prev - 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [secondsLeft, isPaused, onStartNewOrder]);

  const handlePrint = async () => {
    // Pause auto-reset while Microsoft Print to PDF / Save as PDF dialog is open
    setIsPaused(true);
    const result = await printOrderReceipt({
      mode: printerMode,
      brand,
      branch,
      orderWithItems,
      queuedOffline,
    });
    setPrintNote(result.message);
  };

  const paymentBadgeText =
    order.payment_status === 'paid'
      ? t.paidBadge
      : queuedOffline
        ? t.queuedOfflineBadge
        : t.payAtCounterBadge;

  const paymentBadgeStyle =
    order.payment_status === 'paid'
      ? 'bg-emerald-100 text-emerald-800 ring-emerald-200'
      : queuedOffline
        ? 'bg-orange-100 text-orange-800 ring-orange-200'
        : 'bg-amber-100 text-amber-800 ring-amber-200';

  return (
    <>
      <section className="no-print flex min-h-dvh flex-col items-center justify-center bg-gradient-to-br from-emerald-50 via-white to-rose-50 px-4 py-8 sm:px-6 sm:py-10">
        <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-xl sm:p-8">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="h-9 w-9" />
          </div>

          <h1 className="mt-4 text-2xl font-extrabold text-slate-900 sm:text-3xl">
            {t.orderConfirmed}
          </h1>
          <p className="mt-1 text-sm font-medium text-slate-500">
            {brand.name} • {branch.name}
          </p>

          {/* Giant Token Box */}
          <div className="mt-6 rounded-3xl bg-slate-900 px-6 py-7 text-white shadow-inner">
            <div className="text-xs font-bold uppercase tracking-widest text-slate-400">
              {t.yourToken}
            </div>
            <div className="mt-2 text-6xl font-extrabold tracking-tight text-amber-300 sm:text-7xl">
              {formatToken(order.token_number)}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
                {order.order_type === 'dine_in' ? t.dineIn : t.takeaway}
              </span>
              <span
                className={`rounded-full px-3 py-1 text-xs font-extrabold ring-1 ${paymentBadgeStyle}`}
              >
                {paymentBadgeText}
              </span>
            </div>
          </div>

          {/* Compact Order Summary */}
          <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left">
            <ul className="space-y-1.5 text-sm">
              {items.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-slate-700">
                    {item.quantity} × {localize(language, item.item_name_en, item.item_name_ml)}
                  </span>
                  <span className="shrink-0 font-bold text-slate-900">
                    {formatCurrency(item.line_total)}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-2.5 text-base font-extrabold text-slate-900">
              <span>{t.total}</span>
              <span>{formatCurrency(order.total_amount)}</span>
            </div>
          </div>

          {/* Actions */}
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => void handlePrint()}
              className="flex min-h-[54px] items-center justify-center gap-2 rounded-2xl border-2 border-slate-900 bg-white px-4 text-sm font-extrabold text-slate-900 transition hover:bg-slate-100"
            >
              <Printer className="h-5 w-5" />
              {printerMode === 'bluetooth' ? 'Print Receipt (BT)' : t.printReceipt}
            </button>

            <button
              type="button"
              onClick={onStartNewOrder}
              className="flex min-h-[54px] items-center justify-center gap-2 rounded-2xl bg-rose-600 px-4 text-sm font-extrabold text-white shadow-md transition hover:bg-rose-700"
            >
              <RotateCcw className="h-5 w-5" />
              {t.startNewOrder}
            </button>
          </div>

          {/* Auto-Reset Countdown */}
          {printNote && (
            <p className="mt-4 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600">
              {printNote}
            </p>
          )}
          <div className="mt-5 flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
            {isPaused ? (
              <span>{t.resetPaused}</span>
            ) : (
              <>
                <span>{t.autoResetIn(secondsLeft)}</span>
                <button
                  type="button"
                  onClick={() => setIsPaused(true)}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-bold text-slate-700 hover:bg-slate-200"
                >
                  <Pause className="h-3 w-3" />
                  {t.pauseReset}
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Hidden 58mm thermal receipt rendered only during print / Save as PDF */}
      <ReceiptPrintView
        brand={brand}
        branch={branch}
        orderWithItems={orderWithItems}
        queuedOffline={queuedOffline}
      />
    </>
  );
}
