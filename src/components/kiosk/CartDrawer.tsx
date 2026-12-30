import { Minus, Plus, ShoppingBag, Trash2, UtensilsCrossed, X } from 'lucide-react';
import { KIOSK_TRANSLATIONS } from '../../data/translations';
import type { CartItem, Language, OrderType } from '../../types/database';
import { formatCurrency, localize } from '../../utils/format';

interface CartDrawerProps {
  isOpen: boolean;
  items: CartItem[];
  total: number;
  language: Language;
  orderType: OrderType;
  onClose: () => void;
  onAddItem: (item: CartItem['item']) => void;
  onDecrementItem: (itemId: string) => void;
  onClearCart: () => void;
  onProceedToPay: () => void;
}

export function CartDrawer({
  isOpen,
  items,
  total,
  language,
  orderType,
  onClose,
  onAddItem,
  onDecrementItem,
  onClearCart,
  onProceedToPay,
}: CartDrawerProps) {
  if (!isOpen) return null;

  const t = KIOSK_TRANSLATIONS[language];

  return (
    <div className="no-print fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">{t.yourCart}</h2>
            <div className="mt-0.5 inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600">
              {orderType === 'dine_in' ? (
                <UtensilsCrossed className="h-3.5 w-3.5" />
              ) : (
                <ShoppingBag className="h-3.5 w-3.5" />
              )}
              {orderType === 'dine_in' ? t.dineIn : t.takeaway}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {items.length > 0 && (
              <button
                type="button"
                onClick={onClearCart}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl px-3 text-xs font-bold text-slate-500 transition hover:bg-slate-100 hover:text-rose-600"
              >
                <Trash2 className="h-4 w-4" />
                {t.clearCart}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close cart"
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700 transition hover:bg-slate-200"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <ShoppingBag className="h-8 w-8" />
              </div>
              <p className="mt-4 text-base font-bold text-slate-800">{t.emptyCartTitle}</p>
              <p className="mt-1 max-w-xs text-sm text-slate-500">{t.emptyCartDesc}</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {items.map(({ item, quantity }) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-slate-900">
                      {localize(language, item.name_en, item.name_ml)}
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-slate-500">
                      {formatCurrency(item.price)} × {quantity} ={' '}
                      <span className="text-slate-900">
                        {formatCurrency(item.price * quantity)}
                      </span>
                    </div>
                  </div>

                  <div className="inline-flex shrink-0 items-center rounded-xl bg-white p-1 shadow-xs ring-1 ring-slate-200">
                    <button
                      type="button"
                      onClick={() => onDecrementItem(item.id)}
                      aria-label={`Remove one ${item.name_en}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-600 transition hover:bg-rose-50"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="min-w-[28px] text-center text-sm font-extrabold text-slate-900">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => onAddItem(item)}
                      aria-label={`Add one more ${item.name_en}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-600 text-white transition hover:bg-rose-700"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Footer */}
        {items.length > 0 && (
          <div className="border-t border-slate-200 bg-white px-5 py-4">
            <div className="flex items-center justify-between text-sm text-slate-600">
              <span>{t.subtotal}</span>
              <span className="font-semibold text-slate-900">{formatCurrency(total)}</span>
            </div>
            <div className="mt-1 flex items-center justify-between text-lg font-extrabold text-slate-900">
              <span>{t.total}</span>
              <span>{formatCurrency(total)}</span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">{t.taxIncluded}</p>

            <button
              type="button"
              onClick={onProceedToPay}
              className="mt-4 flex min-h-[56px] w-full items-center justify-center rounded-2xl bg-rose-600 px-6 text-base font-extrabold text-white shadow-lg transition hover:bg-rose-700 active:scale-[0.99]"
            >
              {t.proceedToPay} • {formatCurrency(total)}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
