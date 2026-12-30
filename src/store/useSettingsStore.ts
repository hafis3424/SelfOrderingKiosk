import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { APP_CONFIG } from '../lib/supabase';
import type { Language, PrinterMode } from '../types/database';

export type PairedDeviceMode = 'kiosk' | 'kitchen';

interface SettingsState {
  language: Language;
  printerMode: PrinterMode;
  defaultBranchSlug: string;

  // Persistent terminal pairing (survives browser close & power off/on)
  isDevicePaired: boolean;
  pairedBranchSlug: string | null;
  pairedDeviceMode: PairedDeviceMode | null;
  pairedAt: string | null;

  setLanguage: (language: Language) => void;
  setPrinterMode: (mode: PrinterMode) => void;
  setDefaultBranchSlug: (slug: string) => void;
  pairDevice: (branchSlug: string, mode: PairedDeviceMode) => void;
  unpairDevice: () => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      language: 'en',
      printerMode: APP_CONFIG.defaultPrinterMode,
      defaultBranchSlug: APP_CONFIG.defaultBranchSlug,

      isDevicePaired: false,
      pairedBranchSlug: null,
      pairedDeviceMode: null,
      pairedAt: null,

      setLanguage: (language) => set({ language }),
      setPrinterMode: (printerMode) => set({ printerMode }),
      setDefaultBranchSlug: (defaultBranchSlug) => set({ defaultBranchSlug }),

      pairDevice: (branchSlug, mode) =>
        set({
          isDevicePaired: true,
          pairedBranchSlug: branchSlug,
          pairedDeviceMode: mode,
          pairedAt: new Date().toISOString(),
          defaultBranchSlug: branchSlug,
        }),

      unpairDevice: () =>
        set({
          isDevicePaired: false,
          pairedBranchSlug: null,
          pairedDeviceMode: null,
          pairedAt: null,
        }),
    }),
    {
      name: 'ssok-settings',
    }
  )
);
