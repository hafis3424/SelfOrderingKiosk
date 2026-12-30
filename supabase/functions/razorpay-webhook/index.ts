// Supabase Edge Function: razorpay-webhook
// Verifies Razorpay HMAC-SHA256 webhook signature and marks matching order as 'paid'.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i += 1) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

async function computeHmacSha256Hex(secret: string, body: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(body));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  try {
    const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET');
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

    if (!webhookSecret) {
      return new Response(JSON.stringify({ error: 'Webhook secret not configured' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const rawBody = await req.text();
    const signature = req.headers.get('x-razorpay-signature') ?? '';
    const expected = await computeHmacSha256Hex(webhookSecret, rawBody);

    if (!signature || !timingSafeEqual(signature, expected)) {
      return new Response(JSON.stringify({ error: 'Invalid webhook signature' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const event = JSON.parse(rawBody);
    const eventType: string = event?.event ?? '';

    if (eventType !== 'qr_code.credited' && eventType !== 'payment.captured') {
      return new Response(JSON.stringify({ ignored: true, event: eventType }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const qrId: string | null = event?.payload?.qr_code?.entity?.id ?? null;
    const paymentEntity = event?.payload?.payment?.entity;
    const paymentId: string | null = paymentEntity?.id ?? null;
    const orderIdFromNotes: string | null =
      event?.payload?.qr_code?.entity?.notes?.order_id ??
      paymentEntity?.notes?.order_id ??
      null;

    if (!qrId && !orderIdFromNotes) {
      return new Response(JSON.stringify({ error: 'Missing order/qr identifier in payload' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);

    let query = admin
      .from('orders')
      .update({
        payment_status: 'paid',
        razorpay_payment_id: paymentId,
      })
      .neq('payment_status', 'paid');

    query = orderIdFromNotes ? query.eq('id', orderIdFromNotes) : query.eq('razorpay_qr_id', qrId);

    const { error } = await query;
    if (error) {
      throw new Error(error.message);
    }

    return new Response(JSON.stringify({ ok: true, event: eventType }), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Webhook error' }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
});
