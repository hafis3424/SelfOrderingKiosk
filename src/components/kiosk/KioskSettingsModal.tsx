import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bluetooth,
  ChefHat,
  FileText,
  LayoutDashboard,
  Lock,
  Maximize2,
  Minimize2,
  Printer,
  Settings,
  Unlink,
  X,
} from 'lucide-react';
import { verifyBranchPin } from '../../services/kitchenService';
import { useSettingsStore } from '../../store/useSettingsStore';
import type { Branch, Brand, PrinterMode } from '../../types/database';
import {
  enterFullscreen,
  exitFullscreen,
  isFullscreenActive,
} from '../../utils/fullscreen';
import {
  buildTestOrder,
  getPairedPrinterName,
  isWebBluetoothSupported,
  pairBluetoothPrinter,
  printOrderReceipt,
} from '../../utils/printer';
import { ReceiptPrintView } from '../ReceiptPrintView';

interface KioskSettingsModalProps {
  isOpen: boolean;
  brand: Brand;
  branch: Branch;
  allBranches: Branch[];
  onSwitchBranch: (slug: string) => void;
  onClose: () => void;
}

export function KioskSettingsModal({
  isOpen,
  brand,
  branch,
  allBranches,
  onSwitchBranch,
  onClose,
}: KioskSettingsModalProps) {
  const navigate = useNavigate();
  const {
    printerMode,
    setPrinterMode,
    isDevicePaired,
    pairedBranchSlug,
    unpairDevice,
  } = useSettingsStore();

  const [pin, setPin] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [pairedName, setPairedName] = useState<string | null>(getPairedPrinterName());
  const [isPrintingTest, setIsPrintingTest] = useState(false);
  const [inFullscreen, setInFullscreen] = useState(isFullscreenActive());

  if (!isOpen) return null;

  const btSupported = isWebBluetoothSupported();
  const testOrder = buildTestOrder(brand, branch);

  const handleClose = () => {
    setPin('');
    setUnlocked(false);
    setError('');
    setStatusMessage('');
    onClose();
  };

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim()) return;
    setChecking(true);
    setError('');
    try {
      const ok = await verifyBranchPin(branch.slug, pin.trim());
      if (!ok) {
        setError('Incorrect kiosk PIN (demo default: 1234).');
        return;
      }
      setUnlocked(true);
      setPin('');
    } finally {
      setChecking(false);
    }
  };

  const handleSelectMode = (mode: PrinterMode) => {
    setPrinterMode(mode);
    setStatusMessage(
      mode === 'pdf'
        ? 'Switched to PDF / System Print (Microsoft Print to PDF / Save as PDF).'
        : 'Switched to Web Bluetooth 58mm ESC/POS mode.'
    );
  };

  const handlePairBluetooth = async () => {
    setStatusMessage('Searching for Bluetooth thermal printers...');
    const result = await pairBluetoothPrinter();
    setPairedName(result.deviceName ?? getPairedPrinterName());
    setStatusMessage(result.message);
  };

  const handlePrintTest = async () => {
    setIsPrintingTest(true);
    // Allow React to paint the test receipt DOM node before window.print()
    window.setTimeout(async () => {
      try {
        const res = await printOrderReceipt({
          mode: printerMode,
          brand,
          branch,
          orderWithItems: testOrder,
        });
        setStatusMessage(res.message);
      } finally {
        setIsPrintingTest(false);
      }
    }, 60);
  };

  return (
    <>
      <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-xs sm:p-4">
        <div className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
                <Settings className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">Kiosk Settings</h2>
                <p className="text-xs text-slate-500">{branch.name}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="overflow-y-auto p-5">
            {!unlocked ? (
              <form onSubmit={(e) => void handleVerifyPin(e)} className="space-y-4">
                <div className="text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
                    <Lock className="h-6 w-6" />
                  </div>
                  <label
                    htmlFor="kiosk-settings-pin"
                    className="mt-2 block text-sm font-semibold text-slate-700"
                  >
                    Enter Branch Kiosk PIN to unlock settings
                  </label>
                </div>

                <input
                  id="kiosk-settings-pin"
                  name="kiosk-pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  maxLength={8}
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="1234"
                  className="w-full rounded-2xl border border-slate-300 px-4 py-3 text-center font-mono text-2xl font-extrabold tracking-[0.4em] text-slate-900 outline-none focus:border-rose-500"
                />
                {error && (
                  <p className="text-center text-xs font-semibold text-rose-600">{error}</p>
                )}

                <button
                  type="submit"
                  disabled={checking || !pin.trim()}
                  className="flex min-h-[50px] w-full items-center justify-center rounded-2xl bg-slate-900 text-sm font-extrabold text-white transition hover:bg-slate-800 disabled:opacity-50"
                >
                  {checking ? 'Verifying...' : 'Unlock Settings'}
                </button>
              </form>
            ) : (
              <div className="space-y-5">
                {/* Printer Mode */}
                <div>
                  <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                    Printer Mode
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleSelectMode('pdf')}
                      className={`flex flex-col items-center gap-1.5 rounded-2xl border-2 p-3 text-center transition ${
                        printerMode === 'pdf'
                          ? 'border-rose-600 bg-rose-50 text-rose-700'
                          : 'border-slate-200 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      <FileText className="h-5 w-5" />
                      <span className="text-xs font-extrabold">PDF / System Print</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectMode('bluetooth')}
                      className={`flex flex-col items-center gap-1.5 rounded-2xl border-2 p-3 text-center transition ${
                        printerMode === 'bluetooth'
                          ? 'border-rose-600 bg-rose-50 text-rose-700'
                          : 'border-slate-200 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      <Bluetooth className="h-5 w-5" />
                      <span className="text-xs font-extrabold">Bluetooth 58mm</span>
                    </button>
                  </div>

                  {printerMode === 'bluetooth' && (
                    <div className="mt-3 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-600">
                          {pairedName ? `Paired: ${pairedName}` : 'No printer paired'}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handlePairBluetooth()}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white hover:bg-slate-800"
                        >
                          Pair Device
                        </button>
                      </div>
                      {!btSupported && (
                        <p className="mt-2 text-[11px] font-medium text-amber-700">
                          Web Bluetooth requires Chrome on Android/Desktop over HTTPS. PDF fallback
                          will be used automatically here.
                        </p>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={isPrintingTest}
                    onClick={() => void handlePrintTest()}
                    className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border-2 border-slate-900 bg-white px-4 text-sm font-extrabold text-slate-900 transition hover:bg-slate-100 disabled:opacity-50"
                  >
                    <Printer className="h-4 w-4" />
                    Print Test Receipt ({printerMode === 'pdf' ? 'PDF' : 'ESC/POS'})
                  </button>
                </div>

                {statusMessage && (
                  <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
                    {statusMessage}
                  </p>
                )}

                {/* Fullscreen & Device Pairing Controls */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={async () => {
                      if (isFullscreenActive()) {
                        await exitFullscreen();
                        setInFullscreen(false);
                      } else {
                        const ok = await enterFullscreen();
                        setInFullscreen(ok);
                      }
                    }}
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    {inFullscreen ? (
                      <>
                        <Minimize2 className="h-4 w-4" />
                        Exit Fullscreen
                      </>
                    ) : (
                      <>
                        <Maximize2 className="h-4 w-4" />
                        Enter Fullscreen
                      </>
                    )}
                  </button>

                  {isDevicePaired ? (
                    <button
                      type="button"
                      onClick={() => {
                        unpairDevice();
                        void exitFullscreen();
                        handleClose();
                        navigate('/');
                      }}
                      className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-700 hover:bg-rose-100"
                    >
                      <Unlink className="h-4 w-4" />
                      Unpair Device
                    </button>
                  ) : (
                    <Link
                      to="/"
                      onClick={handleClose}
                      className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 hover:bg-slate-100"
                    >
                      Device Setup
                    </Link>
                  )}
                </div>

                {isDevicePaired && (
                  <p className="rounded-lg bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">
                    Locked to branch: <span className="font-mono">{pairedBranchSlug}</span> (auto-opens on boot)
                  </p>
                )}

                {/* Branch Switcher */}
                {allBranches.length > 1 && (
                  <div>
                    <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                      Paired Branch
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {allBranches.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => {
                            onSwitchBranch(b.slug);
                            handleClose();
                          }}
                          className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
                            b.slug === branch.slug
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {b.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Staff Quick Links */}
                <div className="grid grid-cols-2 gap-2.5 border-t border-slate-200 pt-4">
                  <Link
                    to={`/kitchen/${branch.slug}`}
                    onClick={handleClose}
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-slate-100 text-xs font-bold text-slate-800 hover:bg-slate-200"
                  >
                    <ChefHat className="h-4 w-4 text-rose-600" />
                    Open Kitchen
                  </Link>
                  <Link
                    to="/admin?demo=true"
                    onClick={handleClose}
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-slate-100 text-xs font-bold text-slate-800 hover:bg-slate-200"
                  >
                    <LayoutDashboard className="h-4 w-4 text-rose-600" />
                    Open Admin
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Printable 58mm test receipt rendered only when Settings modal is open */}
      {unlocked && isPrintingTest && (
        <ReceiptPrintView brand={brand} branch={branch} orderWithItems={testOrder} />
      )}
    </>
  );
}
