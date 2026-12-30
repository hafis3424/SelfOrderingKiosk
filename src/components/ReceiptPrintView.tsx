import type { Branch, Brand, OrderWithItems } from '../types/database';
import { formatCurrency, formatReceiptTime, formatToken } from '../utils/format';

interface ReceiptPrintViewProps {
  brand: Brand;
  branch: Branch;
  orderWithItems: OrderWithItems;
  queuedOffline?: boolean;
}

const DIVIDER = '--------------------------------';

export function ReceiptPrintView({
  brand,
  branch,
  orderWithItems,
  queuedOffline = false,
}: ReceiptPrintViewProps) {
  const { order, items } = orderWithItems;
  const orderTypeLabel = order.order_type === 'dine_in' ? 'DINE-IN' : 'TAKEAWAY';
  const paymentLabel =
    order.payment_status === 'paid'
      ? 'PAID (UPI)'
      : queuedOffline
        ? 'PAY AT COUNTER (OFFLINE)'
        : 'PAY AT COUNTER';

  return (
    <div className="print-receipt hidden" aria-hidden="true">
      <div className="text-center">
        <div className="text-sm font-bold uppercase tracking-wide">{brand.name}</div>
        <div>{branch.name}</div>
        {branch.address && <div className="text-[9px]">{branch.address}</div>}
      </div>

      <div className="my-1 text-center">{DIVIDER}</div>

      <div className="my-1 text-center">
        <div className="text-[9px] uppercase">Token Number</div>
        <div className="text-3xl font-extrabold leading-tight">
          {formatToken(order.token_number)}
        </div>
        <div className="mt-1 font-bold">{orderTypeLabel}</div>
        <div className="font-bold">{paymentLabel}</div>
      </div>

      <div className="my-1 text-center">{DIVIDER}</div>

      <div className="space-y-1">
        {items.map((item) => (
          <div key={item.id} className="flex justify-between gap-2">
            <span className="min-w-0 flex-1 break-words">
              {item.quantity} x {item.item_name_en}
            </span>
            <span className="shrink-0 font-semibold">{formatCurrency(item.line_total)}</span>
          </div>
        ))}
      </div>

      <div className="my-1 text-center">{DIVIDER}</div>

      <div className="flex justify-between text-xs font-bold">
        <span>TOTAL</span>
        <span>{formatCurrency(order.total_amount)}</span>
      </div>

      <div className="my-1 text-center">{DIVIDER}</div>

      <div className="text-center text-[9px]">
        <div>{formatReceiptTime(order.created_at)}</div>
        <div className="mt-0.5">Ref: {order.idempotency_key.slice(0, 8).toUpperCase()}</div>
        <div className="mt-1 font-semibold">Thank you! Visit again.</div>
      </div>
    </div>
  );
}
