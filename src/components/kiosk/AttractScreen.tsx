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

  const accent = brand.primary_color || '#E11D48';

  return (
    <section
      className="no-print relative flex min-h-dvh select-none flex-col overflow-x-hidden text-white"
      style={{
        background: `linear-gradient(135deg, ${accent} 0%, ${accent}dd 55%, #0f172a 145%)`,
      }}
    >
      {/* Decorative soft glow circles */}
      <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-amber-300/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -left-24 h-96 w-96 rounded-full bg-black/25 blur-3xl" />

      {/* Top Bar */}
      <header className="relative z-10 flex flex-wrap items-center justify-between gap-2.5 px-4 py-4 sm:px-8 sm:py-5">
        <button
          type="button"
          onClick={onLogoTap}
          title="Tap 5 times for Kiosk Settings"
          className="flex min-w-0 items-center gap-2.5 text-left transition active:scale-95 sm:gap-3"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white shadow-lg sm:h-12 sm:w-12">
            {brand.logo_url ? (
              <img
                src={brand.logo_url}
                alt={brand.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <UtensilsCrossed className="h-5 w-5 sm:h-6 sm:w-6" style={{ color: accent }} />
            )}
          </div>
          <div className="min-w-0">
            <div className="truncate text-base font-extrabold tracking-tight sm:text-lg">
              {brand.name}
            </div>
            <div className="flex items-center gap-1 truncate text-xs font-medium text-rose-100">
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{branch.name}</span>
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
      <div className="relative z-10 mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-4 py-6 text-center sm:px-8 sm:py-8">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-amber-100 backdrop-blur-sm">
          <Sparkles className="h-3.5 w-3.5" />
          {t.kioskLabel}
        </span>

        <h1 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight sm:mt-5 sm:text-5xl lg:text-6xl">
          {brand.name}
        </h1>
        <p className="mt-2.5 max-w-lg text-sm font-medium text-rose-100 sm:mt-3 sm:text-lg lg:text-xl">
          {t.brandTagline}
        </p>

        {/* Order Type Selector */}
        <p className="mt-6 text-xs font-semibold uppercase tracking-wider text-rose-100/90 sm:mt-8">
          {t.selectOrderType}
        </p>
        <div className="mt-3 grid w-full max-w-md grid-cols-2 gap-2.5 sm:gap-3.5">
          <button
            type="button"
            onClick={() => onOrderTypeChange('dine_in')}
            className={`flex min-h-[68px] flex-col items-center justify-center gap-1.5 rounded-2xl border-2 px-3 py-3 text-sm font-bold transition sm:min-h-[82px] sm:text-base ${
              orderType === 'dine_in'
                ? 'border-white bg-white shadow-xl'
                : 'border-white/35 bg-white/10 text-white hover:bg-white/20'
            }`}
            style={orderType === 'dine_in' ? { color: accent } : undefined}
          >
            <UtensilsCrossed className="h-5 w-5 sm:h-6 sm:w-6" />
            <span>{t.dineIn}</span>
          </button>

          <button
            type="button"
            onClick={() => onOrderTypeChange('takeaway')}
            className={`flex min-h-[68px] flex-col items-center justify-center gap-1.5 rounded-2xl border-2 px-3 py-3 text-sm font-bold transition sm:min-h-[82px] sm:text-base ${
              orderType === 'takeaway'
                ? 'border-white bg-white shadow-xl'
                : 'border-white/35 bg-white/10 text-white hover:bg-white/20'
            }`}
            style={orderType === 'takeaway' ? { color: accent } : undefined}
          >
            <ShoppingBag className="h-5 w-5 sm:h-6 sm:w-6" />
            <span>{t.takeaway}</span>
          </button>
        </div>

        {/* Giant Tap to Order CTA */}
        <button
          type="button"
          onClick={onStartOrder}
          className="mt-6 inline-flex min-h-[68px] w-full max-w-md items-center justify-center gap-3 rounded-3xl bg-amber-300 px-6 text-lg font-extrabold text-slate-900 shadow-2xl transition hover:scale-[1.02] hover:bg-amber-200 active:scale-[0.99] sm:mt-8 sm:min-h-[80px] sm:text-2xl"
        >
          <span>{t.tapToOrder}</span>
          <ArrowRight className="h-6 w-6 shrink-0 sm:h-7 sm:w-7" />
        </button>
      </div>

      {/* Subtle Branch Switcher for Multi-Branch Testing (hidden when device is locked/paired) */}
      {!isLocked && allBranches.length > 1 && (
        <footer className="relative z-10 flex flex-wrap items-center justify-center gap-2 px-4 pb-6 text-xs text-rose-100">
          <span className="w-full text-center font-semibold opacity-85 sm:w-auto">
            {t.changeBranch}:
          </span>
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
