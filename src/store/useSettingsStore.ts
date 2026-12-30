import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { APP_CONFIG } from '../lib/supabase';
import type { Language, PrinterMode } from '../types/database';

interface SettingsState {
  language: Language;
  printerMode: PrinterMode;
  defaultBranchSlug: string;
  setLanguage: (language: Language) => void;
  setPrinterMode: (mode: PrinterMode) => void;
  setDefaultBranchSlug: (slug: string) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      language: 'en',
      printerMode: APP_CONFIG.defaultPrinterMode,
      defaultBranchSlug: APP_CONFIG.defaultBranchSlug,
      setLanguage: (language) => set({ language }),
      setPrinterMode: (printerMode) => set({ printerMode }),
      setDefaultBranchSlug: (defaultBranchSlug) => set({ defaultBranchSlug }),
    }),
    {
      name: 'ssok-settings',
    }
  )
);
