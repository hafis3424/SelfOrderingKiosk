import {
  Home,
  Minus,
  Plus,
  ShoppingBag,
  ShoppingCart,
  UtensilsCrossed,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { KIOSK_TRANSLATIONS } from '../../data/translations';
import type {
  Branch,
  Brand,
  CartItem,
  Category,
  Language,
  MenuItem,
  OrderType,
} from '../../types/database';
import { formatCurrency, localize } from '../../utils/format';
import { DietaryBadge, MenuItemImage } from './MenuArtwork';

interface MenuBrowserProps {
  brand: Brand;
  branch: Branch;
  categories: Category[];
  menuItems: MenuItem[];
  unavailableItemIds: Set<string>;
  selectedCategoryId: string;
  cartItems: CartItem[];
  cartCount: number;
  cartTotal: number;
  language: Language;
  orderType: OrderType;
  isOffline: boolean;
  queuedCount: number;
  onSelectCategory: (id: string) => void;
  onLanguageChange: (lang: Language) => void;
  onOrderTypeChange: (type: OrderType) => void;
  onAddItem: (item: MenuItem) => void;
  onDecrementItem: (itemId: string) => void;
  onOpenCart: () => void;
  onBackHome: () => void;
  onLogoTap: () => void;
}

export function MenuBrowser({
  brand,
  branch,
  categories,
  menuItems,
  unavailableItemIds,
  selectedCategoryId,
  cartItems,
  cartCount,
  cartTotal,
  language,
  orderType,
  isOffline,
  queuedCount,
  onSelectCategory,
  onLanguageChange,
  onOrderTypeChange,
  onAddItem,
  onDecrementItem,
  onOpenCart,
  onBackHome,
  onLogoTap,
}: MenuBrowserProps) {
  const t = KIOSK_TRANSLATIONS[language];

  const filteredItems =
    selectedCategoryId === 'all'
      ? menuItems
      : menuItems.filter((item) => item.category_id === selectedCategoryId);

  const qtyById = new Map<string, number>();
  for (const ci of cartItems) {
    qtyById.set(ci.item.id, ci.quantity);
  }

  const accent = brand.primary_color || '#E11D48';

  return (
    <div className="no-print flex min-h-dvh flex-col overflow-x-clip bg-slate-50">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
          {/* Brand + Home */}
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={onBackHome}
              title={t.switchToStart}
              aria-label={t.switchToStart}
              className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl text-white shadow-sm transition hover:opacity-90 sm:h-12 sm:w-12"
              style={{ backgroundColor: accent }}
            >
              {brand.logo_url ? (
                <img
                  src={brand.logo_url}
                  alt={brand.name}
                  className="h-full w-full bg-white object-cover"
                />
              ) : (
                <Home className="h-5 w-5" />
              )}
            </button>
            <div className="min-w-0">
              <button
                type="button"
                onClick={onLogoTap}
                title="Tap 5 times for Kiosk Settings"
                className="block max-w-[160px] truncate text-left text-base font-extrabold text-slate-900 sm:max-w-none sm:text-lg"
              >
                {brand.name}
              </button>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                <span className="max-w-[130px] truncate font-medium sm:max-w-none">
                  {branch.name}
                </span>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    isOffline
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {isOffline ? (
                    <WifiOff className="h-3 w-3" />
                  ) : (
                    <Wifi className="h-3 w-3" />
                  )}
                  <span className="hidden sm:inline">
                    {isOffline ? t.offlineBadge : t.onlineBadge}
                  </span>
                </span>
                {queuedCount > 0 && (
                  <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-semibold text-orange-800">
                    {t.queuedCount(queuedCount)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right Controls: Order Type + EN/ML + Desktop Cart */}
          <div className="flex items-center gap-2">
            {/* Dine-In / Takeaway Mini Toggle */}
            <div className="hidden items-center rounded-xl bg-slate-100 p-1 sm:inline-flex">
              <button
                type="button"
                onClick={() => onOrderTypeChange('dine_in')}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
                  orderType === 'dine_in'
                    ? 'bg-white text-rose-600 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UtensilsCrossed className="h-3.5 w-3.5" />
                {t.dineIn}
              </button>
              <button
                type="button"
                onClick={() => onOrderTypeChange('takeaway')}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
                  orderType === 'takeaway'
                    ? 'bg-white text-rose-600 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                {t.takeaway}
              </button>
            </div>

            {/* EN / ML Toggle */}
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => onLanguageChange('en')}
                className={`min-h-[40px] rounded-lg px-2.5 text-xs font-bold transition ${
                  language === 'en'
                    ? 'bg-white text-rose-600 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onLanguageChange('ml')}
                className={`min-h-[40px] rounded-lg px-2.5 text-xs font-bold transition ${
                  language === 'ml'
                    ? 'bg-white text-rose-600 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                മലയാളം
              </button>
            </div>

            {/* Cart Button */}
            <button
              type="button"
              onClick={onOpenCart}
              aria-label={t.viewCart}
              className="relative inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-sm font-bold text-white shadow-sm transition hover:opacity-90 sm:min-h-[48px] sm:px-4"
              style={{ backgroundColor: accent }}
            >
              <ShoppingCart className="h-5 w-5 shrink-0" />
              <span className="hidden lg:inline">{t.viewCart}</span>
              <span
                className="rounded-full bg-white px-2 py-0.5 text-xs font-extrabold"
                style={{ color: accent }}
              >
                {cartCount}
              </span>
            </button>
          </div>
        </div>

        {/* Offline Banner */}
        {isOffline && (
          <div className="bg-amber-400 px-4 py-1.5 text-center text-xs font-bold text-slate-900">
            {t.offlineBanner}
          </div>
        )}

        {/* Horizontal Category Bar (Mobile only) */}
        <div className="no-scrollbar flex gap-2 overflow-x-auto border-t border-slate-100 px-3 py-2 md:hidden">
          <button
            type="button"
            onClick={() => onSelectCategory('all')}
            className={`min-h-[44px] shrink-0 rounded-full px-4 text-sm font-bold transition ${
              selectedCategoryId === 'all'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-700'
            }`}
          >
            {t.allCategories}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelectCategory(cat.id)}
              className={`min-h-[44px] shrink-0 rounded-full px-4 text-sm font-bold transition ${
                selectedCategoryId === cat.id
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {localize(language, cat.name_en, cat.name_ml)}
            </button>
          ))}
        </div>
      </header>

      {/* Main Content Area: Left Sidebar + Responsive Grid */}
      <div className="mx-auto flex w-full max-w-[1600px] flex-1 gap-4 px-3 py-4 pb-28 sm:px-5 lg:gap-6 md:pb-8">
        {/* Left Category Sidebar (Tablet & Commercial Kiosk) */}
        <aside className="hidden w-48 shrink-0 md:block lg:w-56 xl:w-64">
          <div className="sticky top-24 space-y-1.5 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-xs">
            <button
              type="button"
              onClick={() => onSelectCategory('all')}
              className={`flex min-h-[52px] w-full items-center rounded-xl px-4 text-left text-sm font-bold transition ${
                selectedCategoryId === 'all'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {t.allCategories}
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                className={`flex min-h-[52px] w-full items-center rounded-xl px-4 text-left text-sm font-bold transition ${
                  selectedCategoryId === cat.id
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {localize(language, cat.name_en, cat.name_ml)}
              </button>
            ))}
          </div>
        </aside>

        {/* Product Grid — scales smoothly from 360px phone to 1920px POS & 1080x1920 vertical kiosk */}
        <section className="min-w-0 flex-1">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {filteredItems.map((item) => {
              const soldOut = unavailableItemIds.has(item.id);
              const qty = qtyById.get(item.id) ?? 0;
              const name = localize(language, item.name_en, item.name_ml);
              const desc = localize(
                language,
                item.description_en ?? '',
                item.description_ml
              );

              return (
                <article
                  key={item.id}
                  className={`group flex flex-col overflow-hidden rounded-2xl border bg-white shadow-xs transition ${
                    soldOut
                      ? 'border-slate-200 opacity-75'
                      : 'border-slate-200 hover:border-rose-300 hover:shadow-md'
                  }`}
                >
                  {/* Item Image */}
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                    <MenuItemImage item={item} alt={name} soldOut={soldOut} />
                    <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
                      <DietaryBadge
                        isVeg={item.is_veg}
                        label={item.is_veg ? t.veg : t.nonVeg}
                      />
                      {item.is_combo && (
                        <span className="rounded-md bg-amber-300 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-slate-900 shadow-xs">
                          {t.combo}
                        </span>
                      )}
                      {item.offer_label && item.original_price && (
                        <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white shadow-xs">
                          {item.offer_label}
                        </span>
                      )}
                    </div>
                    {soldOut && (
                      <div className="absolute inset-0 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px]">
                        <span className="rounded-full bg-white px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-900 shadow">
                          {t.soldOut}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Card Body */}
                  <div className="flex flex-1 flex-col p-3.5">
                    <h3 className="text-base font-bold leading-snug text-slate-900">
                      {name}
                    </h3>
                    {desc && (
                      <p className="mt-1 line-clamp-2 text-xs text-slate-500">
                        {desc}
                      </p>
                    )}

                    <div className="mt-auto flex items-center justify-between gap-2 pt-3.5">
                      <div className="flex flex-col">
                        {item.original_price && (
                          <span className="text-[11px] font-semibold text-slate-400 line-through">
                            {formatCurrency(item.original_price)}
                          </span>
                        )}
                        <span className="text-lg font-extrabold leading-tight text-slate-900">
                          {formatCurrency(item.price)}
                        </span>
                      </div>

                      {soldOut ? (
                        <span className="inline-flex min-h-[48px] items-center rounded-xl bg-slate-100 px-4 text-xs font-bold text-slate-500">
                          {t.soldOut}
                        </span>
                      ) : qty > 0 ? (
                        <div className="inline-flex items-center rounded-xl bg-rose-50 p-1 ring-1 ring-rose-200">
                          <button
                            type="button"
                            onClick={() => onDecrementItem(item.id)}
                            aria-label={`Remove one ${name}`}
                            className="flex h-10 w-10 items-center justify-center rounded-lg bg-white text-rose-600 shadow-xs transition hover:bg-rose-100"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span className="min-w-[32px] text-center text-sm font-extrabold text-rose-700">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => onAddItem(item)}
                            aria-label={`Add one more ${name}`}
                            className="flex h-10 w-10 items-center justify-center rounded-lg bg-rose-600 text-white shadow-xs transition hover:bg-rose-700"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onAddItem(item)}
                          className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl bg-rose-600 px-5 text-sm font-bold text-white shadow-xs transition hover:bg-rose-700 active:scale-95"
                        >
                          <Plus className="h-4 w-4" />
                          {t.add}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>

      {/* Floating Cart Bar (Phone + Tablet/Portrait Kiosk) */}
      {cartCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 p-3 shadow-2xl backdrop-blur-md lg:hidden">
          <button
            type="button"
            onClick={onOpenCart}
            className="flex min-h-[56px] w-full items-center justify-between rounded-2xl bg-rose-600 px-5 text-white shadow-lg transition hover:bg-rose-700"
          >
            <span className="flex items-center gap-2 text-sm font-bold">
              <span className="rounded-lg bg-white/20 px-2.5 py-1 text-xs font-extrabold">
                {t.itemsCount(cartCount)}
              </span>
              {t.viewCart}
            </span>
            <span className="text-lg font-extrabold">{formatCurrency(cartTotal)}</span>
          </button>
        </div>
      )}
    </div>
  );
}
