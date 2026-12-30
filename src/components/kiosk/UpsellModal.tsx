import { Check, Sparkles, X } from 'lucide-react';
import { KIOSK_TRANSLATIONS } from '../../data/translations';
import type { Language, MenuItem } from '../../types/database';
import { formatCurrency, localize } from '../../utils/format';
import { MenuItemImage } from './MenuArtwork';

interface UpsellModalProps {
  isOpen: boolean;
  suggestions: MenuItem[];
  addedItemIds: Set<string>;
  language: Language;
  onAddSuggestion: (item: MenuItem) => void;
  onContinue: () => void;
  onClose: () => void;
}

export function UpsellModal({
  isOpen,
  suggestions,
  addedItemIds,
  language,
  onAddSuggestion,
  onContinue,
  onClose,
}: UpsellModalProps) {
  if (!isOpen || suggestions.length === 0) return null;

  const t = KIOSK_TRANSLATIONS[language];

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-xs sm:p-4">
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-start justify-between bg-gradient-to-r from-rose-600 to-orange-500 px-6 py-5 text-white">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide">
              <Sparkles className="h-3 w-3" />
              Smart Add-On
            </span>
            <h2 className="mt-2 text-2xl font-extrabold">{t.upsellTitle}</h2>
            <p className="mt-1 text-sm text-rose-100">{t.upsellSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upsell"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 overflow-y-auto p-4 sm:grid-cols-2 sm:p-5">
          {suggestions.map((item) => {
            const isAdded = addedItemIds.has(item.id);
            const name = localize(language, item.name_en, item.name_ml);

            return (
              <div
                key={item.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/70"
              >
                <div className="h-28 w-full overflow-hidden">
                  <MenuItemImage item={item} alt={name} />
                </div>
                <div className="flex flex-1 flex-col p-3">
                  <div className="text-sm font-bold text-slate-900">{name}</div>
                  <div className="mt-auto flex items-center justify-between pt-3">
                    <div className="flex flex-col leading-tight">
                      {item.original_price != null && item.original_price > item.price && (
                        <span className="text-[11px] font-semibold text-slate-400 line-through">
                          {formatCurrency(item.original_price)}
                        </span>
                      )}
                      <span className="text-base font-extrabold text-slate-900">
                        {formatCurrency(item.price)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAddSuggestion(item)}
                      disabled={isAdded}
                      className={`inline-flex min-h-[44px] items-center gap-1 rounded-xl px-4 text-xs font-extrabold transition ${
                        isAdded
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-rose-600 text-white hover:bg-rose-700'
                      }`}
                    >
                      {isAdded ? (
                        <>
                          <Check className="h-4 w-4" />
                          {t.added}
                        </>
                      ) : (
                        t.addUpsell
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="border-t border-slate-200 bg-slate-50 px-5 py-4">
          <button
            type="button"
            onClick={onContinue}
            className="flex min-h-[54px] w-full items-center justify-center rounded-2xl bg-slate-900 px-6 text-sm font-extrabold text-white transition hover:bg-slate-800"
          >
            {addedItemIds.size > 0 ? t.proceedToPay : t.noThanksContinue}
          </button>
        </div>
      </div>
    </div>
  );
}
