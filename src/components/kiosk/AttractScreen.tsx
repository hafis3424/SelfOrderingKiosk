import { ArrowRight, MapPin, ShoppingBag, Sparkles, UtensilsCrossed, WifiOff } from 'lucide-react';
import { KIOSK_TRANSLATIONS } from '../../data/translations';
import type { Branch, Brand, Language, OrderType } from '../../types/database';

interface AttractScreenProps {
  brand: Brand;
  branch: Branch;
  allBranches: Branch[];
  language: Language;
  orderType: OrderType;
  isOffline: boolean;
  isLocked: boolean;
  onLanguageChange: (lang: Language) => void;
  onOrderTypeChange: (type: OrderType) => void;
  onStartOrder: () => void;
  onSwitchBranch: (slug: string) => void;
  onLogoTap: () => void;
}

export function AttractScreen({
  brand,
  branch,
  allBranches,
  language,
  orderType,
  isOffline,
  isLocked,
  onLanguageChange,
  onOrderTypeChange,
  onStartOrder,
  onSwitchBranch,
  onLogoTap,
}: AttractScreenProps) {
  const t = KIOSK_TRANSLATIONS[language];

  return (
    <section className="no-print relative flex min-h-screen select-none flex-col overflow-hidden bg-gradient-to-br from-rose-700 via-rose-600 to-orange-500 text-white">
      {/* Decorative soft glow circles */}
      <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-amber-300/25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -left-24 h-96 w-96 rounded-full bg-rose-950/35 blur-3xl" />

      {/* Top Bar */}
      <header className="relative z-10 flex flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-8">
        <button
          type="button"
          onClick={onLogoTap}
          title="Tap 5 times for Kiosk Settings"
          className="flex items-center gap-3 text-left active:scale-95 transition"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-rose-600 shadow-lg">
            <UtensilsCrossed className="h-6 w-6" />
          </div>
          <div>
            <div className="text-lg font-extrabold tracking-tight">{brand.name}</div>
            <div className="flex items-center gap-1 text-xs font-medium text-rose-100">
              <MapPin className="h-3.5 w-3.5" />
              {branch.name}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-2">
          {isOffline && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-900 shadow">
              <WifiOff className="h-3.5 w-3.5" />
              {t.offlineBadge}
            </span>
          )}

          {/* Bilingual Toggle */}
          <div className="inline-flex rounded-full bg-white/15 p-1 backdrop-blur-md">
            <button
              type="button"
              onClick={() => onLanguageChange('en')}
              className={`min-h-[44px] rounded-full px-4 text-sm font-bold transition ${
                language === 'en'
                  ? 'bg-white text-rose-700 shadow-sm'
                  : 'text-white hover:bg-white/10'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => onLanguageChange('ml')}
              className={`min-h-[44px] rounded-full px-4 text-sm font-bold transition ${
                language === 'ml'
                  ? 'bg-white text-rose-700 shadow-sm'
                  : 'text-white hover:bg-white/10'
              }`}
            >
              മലയാളം
            </button>
          </div>
        </div>
      </header>

      {/* Center Hero Content */}
      <div className="relative z-10 mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-6 py-8 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-amber-100 backdrop-blur-sm">
          <Sparkles className="h-3.5 w-3.5" />
          {t.kioskLabel}
        </span>

        <h1 className="mt-5 text-4xl font-extrabold leading-tight tracking-tight sm:text-6xl">
          {brand.name}
        </h1>
        <p className="mt-3 max-w-lg text-base font-medium text-rose-100 sm:text-xl">
          {t.brandTagline}
        </p>

        {/* Order Type Selector */}
        <p className="mt-8 text-xs font-semibold uppercase tracking-wider text-rose-100/90">
          {t.selectOrderType}
        </p>
        <div className="mt-3 grid w-full max-w-md grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onOrderTypeChange('dine_in')}
            className={`flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border-2 px-4 py-3 text-base font-bold transition ${
              orderType === 'dine_in'
                ? 'border-white bg-white text-rose-700 shadow-xl'
                : 'border-white/35 bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            <UtensilsCrossed className="h-6 w-6" />
            <span>{t.dineIn}</span>
          </button>

          <button
            type="button"
            onClick={() => onOrderTypeChange('takeaway')}
            className={`flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border-2 px-4 py-3 text-base font-bold transition ${
              orderType === 'takeaway'
                ? 'border-white bg-white text-rose-700 shadow-xl'
                : 'border-white/35 bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            <ShoppingBag className="h-6 w-6" />
            <span>{t.takeaway}</span>
          </button>
        </div>

        {/* Giant Tap to Order CTA */}
        <button
          type="button"
          onClick={onStartOrder}
          className="mt-8 inline-flex min-h-[76px] w-full max-w-md items-center justify-center gap-3 rounded-3xl bg-amber-300 px-8 text-xl font-extrabold text-slate-900 shadow-2xl transition hover:scale-[1.02] hover:bg-amber-200 active:scale-[0.99] sm:text-2xl"
        >
          <span>{t.tapToOrder}</span>
          <ArrowRight className="h-7 w-7" />
        </button>
      </div>

      {/* Subtle Branch Switcher for Multi-Branch Testing (hidden when device is locked/paired) */}
      {!isLocked && allBranches.length > 1 && (
        <footer className="relative z-10 flex flex-wrap items-center justify-center gap-2 px-5 pb-6 text-xs text-rose-100">
          <span className="font-semibold opacity-80">{t.changeBranch}:</span>
          {allBranches.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => onSwitchBranch(b.slug)}
              className={`min-h-[36px] rounded-full px-3.5 py-1 font-semibold transition ${
                b.slug === branch.slug
                  ? 'bg-white text-rose-700'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              {b.name}
            </button>
          ))}
        </footer>
      )}
    </section>
  );
}
