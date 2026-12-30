export function isFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.fullscreenElement);
}

export async function enterFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement;
  if (document.fullscreenElement) return true;
  if (typeof el.requestFullscreen !== 'function') return false;

  try {
    await el.requestFullscreen({ navigationUI: 'hide' });
    return true;
  } catch {
    try {
      await el.requestFullscreen();
      return true;
    } catch {
      return false;
    }
  }
}

export async function exitFullscreen(): Promise<void> {
  if (typeof document === 'undefined' || !document.fullscreenElement) return;
  try {
    await document.exitFullscreen();
  } catch {
    // Ignore if browser blocks exiting
  }
}
