# Physical Kiosk Terminal Deployment Guide

This guide explains how to lock a real branch POS box, Windows Mini-PC, Linux/Raspberry Pi, or Android tablet so it **powers on straight into fullscreen Kiosk mode** with **no URL bar**, **no branch switcher**, and **persistent pairing** across power cuts.

---

## 1. First-Time Branch Pairing (One Time Per Box)
1. Open the deployed app URL (`https://your-kiosk-domain.vercel.app`) on the kiosk device.
2. On the setup screen (`/`), go to **Pair This Device**:
   - Choose the branch (e.g., `Kochi Flagship`, `Calicut Central`, `Malappuram Town`).
   - Choose mode (**Customer Kiosk** or **Kitchen Display**).
   - Enter the **Branch PIN** (demo default: `1234` — change before production!).
   - Click **Pair & Launch**.
3. Pairing is stored persistently in `localStorage`.
   - From now on, opening `/` **automatically redirects straight into that branch's Kiosk** — even after power-off and power-on!
   - The multi-branch switcher footer is **hidden** from customers while paired.
   - Browser Back / swipe-back is trapped inside the kiosk.
   - Abandoned sessions on the menu screen automatically reset to the Attract Screen after **90 seconds** of inactivity.

## 2. How Staff Unlock, Change Printer, or Unpair a Device
- Tap the **brand logo 5 times** (within 3 seconds) on the Attract Screen or Menu header.
- Enter the **Branch PIN** to open **Kiosk Settings**:
  - Toggle **PDF / System Print** ↔ **Web Bluetooth 58mm**
  - Click **Enter / Exit Fullscreen**
  - Click **Print Test Receipt**
  - Click **Unpair / Change Branch** (returns device to the setup screen)

---

## 3. True Fullscreen Kiosk Mode (No URL Bar After Reboot)

### Option A: Windows 10 / 11 Mini-PC or Touch POS Box
1. Press `Win + R`, type `shell:startup`, and press Enter.
2. Create a shortcut in that folder pointing to Chrome or Edge with these flags:
   ```cmd
   "C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk --no-first-run --disable-pinch --overscroll-history-navigation=0 https://your-kiosk-domain.vercel.app/
   ```
3. *(Optional)* Enable Windows auto-login (`netplwiz`) and disable sleep/display-off in **Power & Sleep Settings** so the box stays awake 24/7 and boots straight back into the kiosk after any power outage.

### Option B: Linux / Raspberry Pi 4
Add this command to desktop autostart (e.g., `~/.config/autostart/kiosk.desktop`):
```bash
chromium-browser --kiosk --noerrdialogs --disable-infobars --disable-pinch --overscroll-history-navigation=0 https://your-kiosk-domain.vercel.app/
```

### Option C: Android Tablet / Commercial Android POS
- **Quick Free Method:** Open in Chrome → tap `⋮` → **Add to Home screen** (installs as PWA with no URL bar), then enable Android **App Pinning / Screen Pinning**.
- **Production 24/7 Method:** Install **Fully Kiosk Browser** (locks Home/Recent/Power-on autostart cleanly) and set Start URL to `https://your-kiosk-domain.vercel.app/`.
