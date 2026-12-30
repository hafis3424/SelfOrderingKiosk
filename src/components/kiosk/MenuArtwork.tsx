import { CupSoda, Flame, Sandwich, UtensilsCrossed } from 'lucide-react';
import type { MenuItem } from '../../types/database';

export function DietaryBadge({ isVeg, label }: { isVeg: boolean; label: string }) {
  return (
    <span
      title={label}
      className={`inline-flex h-5 w-5 items-center justify-center rounded-[4px] border-2 bg-white/95 ${
        isVeg ? 'border-emerald-600' : 'border-rose-700'
      }`}
    >
      <span
        className={`h-2.5 w-2.5 rounded-full ${
          isVeg ? 'bg-emerald-600' : 'bg-rose-700'
        }`}
      />
    </span>
  );
}

interface MenuItemImageProps {
  item: MenuItem;
  alt: string;
  soldOut?: boolean;
}

export function MenuItemImage({ item, alt, soldOut = false }: MenuItemImageProps) {
  if (item.image_url) {
    return (
      <img
        src={item.image_url}
        alt={alt}
        loading="lazy"
        className={`h-full w-full object-cover transition duration-300 ${
          soldOut ? 'grayscale opacity-50' : 'group-hover:scale-105'
        }`}
      />
    );
  }

  const lower = item.name_en.toLowerCase();
  let gradient = 'from-rose-100 via-orange-50 to-amber-100';
  let iconColor = 'text-rose-600';
  let Icon = UtensilsCrossed;

  if (lower.includes('burger')) {
    gradient = 'from-amber-100 via-orange-100 to-rose-100';
    iconColor = 'text-amber-700';
    Icon = Sandwich;
  } else if (lower.includes('fries') || lower.includes('nugget')) {
    gradient = 'from-yellow-100 via-amber-100 to-orange-100';
    iconColor = 'text-orange-600';
    Icon = Flame;
  } else if (lower.includes('drink') || lower.includes('lime') || lower.includes('cooler')) {
    gradient = 'from-sky-100 via-cyan-50 to-teal-100';
    iconColor = 'text-sky-600';
    Icon = CupSoda;
  } else if (item.is_combo) {
    gradient = 'from-rose-100 via-pink-50 to-amber-100';
    iconColor = 'text-rose-600';
    Icon = UtensilsCrossed;
  }

  return (
    <div
      className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${gradient} ${
        soldOut ? 'grayscale opacity-50' : ''
      }`}
    >
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/75 shadow-sm backdrop-blur-xs">
        <Icon className={`h-9 w-9 ${iconColor}`} strokeWidth={1.8} />
      </div>
    </div>
  );
}
