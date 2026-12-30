import type { Branch, Brand, OrderWithItems, PrinterMode } from '../types/database';
import { formatCurrency, formatReceiptTime, formatToken } from './format';

export const RECEIPT_WIDTH = 32;

// Common BLE GATT service & characteristic UUIDs used by 58mm ESC/POS thermal printers
const PRINTER_SERVICE_UUIDS = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
];

interface MinimalBluetoothCharacteristic {
  writeValue: (data: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
}

interface MinimalBluetoothDevice {
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<{
      getPrimaryServices: () => Promise<
        { getCharacteristics: () => Promise<MinimalBluetoothCharacteristic[]> }[]
      >;
    }>;
  };
}

let cachedDevice: MinimalBluetoothDevice | null = null;
let cachedCharacteristic: MinimalBluetoothCharacteristic | null = null;

export function isWebBluetoothSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'bluetooth' in navigator &&
    typeof (navigator as unknown as { bluetooth?: { requestDevice?: unknown } }).bluetooth
      ?.requestDevice === 'function'
  );
}

export function getPairedPrinterName(): string | null {
  return cachedDevice?.name || (cachedDevice ? 'Bluetooth Thermal Printer' : null);
}

function padLine(left: string, right: string, width = RECEIPT_WIDTH): string {
  const safeRight = right.slice(0, width - 2);
  const maxLeft = Math.max(1, width - safeRight.length - 1);
  const safeLeft =
    left.length > maxLeft ? `${left.slice(0, maxLeft - 1)}…` : left;
  const spaces = Math.max(1, width - safeLeft.length - safeRight.length);
  return `${safeLeft}${' '.repeat(spaces)}${safeRight}`;
}

function centerLine(text: string, width = RECEIPT_WIDTH): string {
  if (text.length >= width) return text.slice(0, width);
  const pad = Math.floor((width - text.length) / 2);
  return `${' '.repeat(pad)}${text}`;
}

export function formatReceiptLines(params: {
  brand: Brand;
  branch: Branch;
  orderWithItems: OrderWithItems;
  queuedOffline?: boolean;
}): string[] {
  const { brand, branch, orderWithItems, queuedOffline = false } = params;
  const { order, items } = orderWithItems;
  const divider = '-'.repeat(RECEIPT_WIDTH);
  const orderType = order.order_type === 'dine_in' ? 'DINE-IN' : 'TAKEAWAY';
  const payLabel =
    order.payment_status === 'paid'
      ? 'PAID (UPI)'
      : queuedOffline
        ? 'PAY AT COUNTER (OFFLINE)'
        : 'PAY AT COUNTER';

  const lines: string[] = [
    centerLine(brand.name.toUpperCase()),
    centerLine(branch.name),
    divider,
    centerLine('TOKEN NUMBER'),
    centerLine(formatToken(order.token_number)),
    centerLine(orderType),
    centerLine(payLabel),
    divider,
  ];

  for (const item of items) {
    lines.push(
      padLine(
        `${item.quantity}x ${item.item_name_en}`,
        `Rs.${Number(item.line_total).toFixed(0)}`
      )
    );
  }

  lines.push(divider);
  lines.push(padLine('TOTAL', `Rs.${Number(order.total_amount).toFixed(0)}`));
  lines.push(divider);
  lines.push(centerLine(formatReceiptTime(order.created_at)));
  lines.push(centerLine(`Ref: ${order.idempotency_key.slice(0, 8).toUpperCase()}`));
  lines.push(centerLine('Thank you! Visit again.'));
  lines.push('');
  lines.push('');

  return lines;
}

/** Encode plain 32-char receipt lines into raw ESC/POS bytes for 58mm thermal printers */
export function encodeEscPosReceipt(params: {
  brand: Brand;
  branch: Branch;
  orderWithItems: OrderWithItems;
  queuedOffline?: boolean;
}): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: number[] = [];

  const pushBytes = (...bytes: number[]) => chunks.push(...bytes);
  const pushText = (text: string) => chunks.push(...encoder.encode(`${text}\n`));

  const { brand, branch, orderWithItems, queuedOffline = false } = params;
  const { order, items } = orderWithItems;
  const divider = '-'.repeat(RECEIPT_WIDTH);
  const orderType = order.order_type === 'dine_in' ? 'DINE-IN' : 'TAKEAWAY';
  const payLabel =
    order.payment_status === 'paid'
      ? 'PAID (UPI)'
      : queuedOffline
        ? 'PAY AT COUNTER (OFFLINE)'
        : 'PAY AT COUNTER';

  // ESC @ — Initialize printer
  pushBytes(0x1b, 0x40);

  // Center align + Bold brand name
  pushBytes(0x1b, 0x61, 0x01); // center
  pushBytes(0x1b, 0x45, 0x01); // bold on
  pushText(brand.name.toUpperCase());
  pushBytes(0x1b, 0x45, 0x00); // bold off
  pushText(branch.name);
  pushText(divider);

  // Giant bold token number (double height + double width)
  pushText('TOKEN NUMBER');
  pushBytes(0x1b, 0x45, 0x01); // bold on
  pushBytes(0x1d, 0x21, 0x11); // 2x width & height
  pushText(formatToken(order.token_number));
  pushBytes(0x1d, 0x21, 0x00); // normal size
  pushText(orderType);
  pushText(payLabel);
  pushBytes(0x1b, 0x45, 0x00); // bold off
  pushText(divider);

  // Left align itemized list
  pushBytes(0x1b, 0x61, 0x00);
  for (const item of items) {
    pushText(
      padLine(
        `${item.quantity}x ${item.item_name_en}`,
        `Rs.${Number(item.line_total).toFixed(0)}`
      )
    );
  }
  pushText(divider);

  // Bold total
  pushBytes(0x1b, 0x45, 0x01);
  pushText(padLine('TOTAL', `Rs.${Number(order.total_amount).toFixed(0)}`));
  pushBytes(0x1b, 0x45, 0x00);
  pushText(divider);

  // Footer centered
  pushBytes(0x1b, 0x61, 0x01);
  pushText(formatReceiptTime(order.created_at));
  pushText(`Ref: ${order.idempotency_key.slice(0, 8).toUpperCase()}`);
  pushText('Thank you! Visit again.');

  // Feed 4 lines & partial cut (ignored safely by non-cutter 58mm printers)
  pushBytes(0x1b, 0x64, 0x04);
  pushBytes(0x1d, 0x56, 0x42, 0x00);

  return new Uint8Array(chunks);
}

export async function pairBluetoothPrinter(): Promise<{
  success: boolean;
  deviceName?: string;
  message: string;
}> {
  if (!isWebBluetoothSupported()) {
    return {
      success: false,
      message:
        'Web Bluetooth is not supported in this browser. Use Chrome on Android/Desktop over HTTPS, or keep PDF mode active.',
    };
  }

  try {
    const bt = (
      navigator as unknown as {
        bluetooth: {
          requestDevice: (opts: unknown) => Promise<MinimalBluetoothDevice>;
        };
      }
    ).bluetooth;

    const device = await bt.requestDevice({
      acceptAllDevices: true,
      optionalServices: PRINTER_SERVICE_UUIDS,
    });

    const server = await device.gatt?.connect();
    if (!server) {
      throw new Error('Could not connect to printer GATT server');
    }

    const services = await server.getPrimaryServices();
    let writable: MinimalBluetoothCharacteristic | null = null;
    for (const svc of services) {
      const chars = await svc.getCharacteristics();
      if (chars.length > 0) {
        writable = chars[0];
        break;
      }
    }

    if (!writable) {
      throw new Error('No writable print characteristic found on selected device');
    }

    cachedDevice = device;
    cachedCharacteristic = writable;
    return {
      success: true,
      deviceName: device.name || 'Bluetooth Thermal Printer',
      message: `Connected to ${device.name || 'Bluetooth Thermal Printer'}.`,
    };
  } catch (err) {
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Bluetooth pairing cancelled or failed.',
    };
  }
}

async function writeChunkedEscPos(data: Uint8Array): Promise<void> {
  if (!cachedCharacteristic) {
    throw new Error('No Bluetooth printer paired');
  }
  const CHUNK_SIZE = 100;
  for (let i = 0; i < data.length; i += CHUNK_SIZE) {
    const chunk = data.slice(i, i + CHUNK_SIZE);
    if (cachedCharacteristic.writeValueWithoutResponse) {
      await cachedCharacteristic.writeValueWithoutResponse(chunk);
    } else {
      await cachedCharacteristic.writeValue(chunk);
    }
  }
}

export async function printOrderReceipt(params: {
  mode: PrinterMode;
  brand: Brand;
  branch: Branch;
  orderWithItems: OrderWithItems;
  queuedOffline?: boolean;
}): Promise<{ usedMode: PrinterMode; message: string }> {
  if (params.mode === 'bluetooth') {
    if (!cachedCharacteristic) {
      // Graceful fallback to PDF/system print when hardware isn't paired yet
      window.print();
      return {
        usedMode: 'pdf',
        message: 'Bluetooth printer not paired — opened PDF / System Print dialog instead.',
      };
    }

    try {
      const bytes = encodeEscPosReceipt(params);
      await writeChunkedEscPos(bytes);
      return {
        usedMode: 'bluetooth',
        message: `Printed to ${getPairedPrinterName() ?? 'Bluetooth printer'}.`,
      };
    } catch {
      window.print();
      return {
        usedMode: 'pdf',
        message: 'Bluetooth print failed — fell back to PDF / System Print dialog.',
      };
    }
  }

  // Default: PDF / System Print (Microsoft Print to PDF / Save as PDF)
  window.print();
  return {
    usedMode: 'pdf',
    message: `Opened PDF / System Print dialog (${formatCurrency(params.orderWithItems.order.total_amount)}).`,
  };
}

export function buildTestOrder(brand: Brand, branch: Branch): OrderWithItems {
  const now = new Date().toISOString();
  return {
    order: {
      id: 'test-receipt',
      brand_id: brand.id,
      branch_id: branch.id,
      token_number: 99,
      token_date: now.slice(0, 10),
      order_type: 'dine_in',
      payment_method: 'upi',
      payment_status: 'paid',
      status: 'new',
      subtotal: 198,
      tax_amount: 0,
      total_amount: 198,
      idempotency_key: 'test0000-0000-4000-8000-000000000099',
      razorpay_qr_id: null,
      razorpay_payment_id: null,
      notes: 'Printer Test Receipt',
      created_at: now,
      updated_at: now,
    },
    items: [
      {
        id: 'test-item-1',
        order_id: 'test-receipt',
        menu_item_id: null,
        item_name_en: 'Crispy Chicken Burger',
        item_name_ml: 'ക്രിസ്പി ചിക്കൻ ബർഗർ',
        unit_price: 149,
        quantity: 1,
        line_total: 149,
      },
      {
        id: 'test-item-2',
        order_id: 'test-receipt',
        menu_item_id: null,
        item_name_en: 'Chilled Soft Drink',
        item_name_ml: 'സോഫ്റ്റ് ഡ്രിങ്ക്',
        unit_price: 49,
        quantity: 1,
        line_total: 49,
      },
    ],
  };
}
