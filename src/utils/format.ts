import type { Language } from '../types/database';

export function formatCurrency(amount: number): string {
  const num = Number(amount) || 0;
  return `₹${Number.isInteger(num) ? num : num.toFixed(2)}`;
}

export function formatToken(tokenNumber: number): string {
  return `#${String(tokenNumber).padStart(2, '0')}`;
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function localize(
  language: Language,
  en: string,
  ml?: string | null
): string {
  if (language === 'ml' && ml && ml.trim().length > 0) {
    return ml;
  }
  return en;
}

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback RFC4122-like v4 UUID for older WebViews
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const r = (Math.random() * 16) | 0;
    const v = char === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function formatReceiptTime(isoDate: string): string {
  try {
    return new Date(isoDate).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return isoDate;
  }
}
