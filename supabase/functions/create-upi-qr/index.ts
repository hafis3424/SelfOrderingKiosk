// Supabase Edge Function: create-upi-qr
// Creates a single-use dynamic Razorpay UPI QR for an existing kiosk order.
// Supports DEMO_MODE=true so development works without Razorpay credentials.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface RequestBody {
  order_id: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const demoMode = (Deno.env.get('DEMO_MODE') ?? 'true') === 'true';

    const { order_id } = (await req.json()) as RequestBody;
    if (!order_id) {
      return new Response(JSON.stringify({ error: 'order_id is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);

    // Never trust client-sent amount — always fetch order total from Postgres
    const { data: order, error: orderErr } = await admin
      .from('orders')
      .select('id, branch_id, brand_id, token_number, total_amount, payment_status')
      .eq('id', order_id)
      .single();

    if (orderErr || !order) {
      return new Response(JSON.stringify({ error: 'Order not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (order.payment_status === 'paid') {
      return new Response(
        JSON.stringify({ already_paid: true, order_id: order.id }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { data: branch } = await admin
      .from('branches')
      .select('name, slug')
      .eq('id', order.branch_id)
      .single();

    const amountPaise = Math.round(Number(order.total_amount) * 100);
    const closeByUnix = Math.floor(Date.now() / 1000) + 120; // 120s window

    if (demoMode) {
      const demoQrId = `demo_qr_${order.id.slice(0, 8)}_${Date.now()}`;
      const upiString = `upi://pay?pa=demo-${branch?.slug ?? 'kiosk'}@upi&pn=${encodeURIComponent(
        branch?.name ?? 'SelfOrderKiosk'
      )}&am=${Number(order.total_amount).toFixed(2)}&cu=INR&tr=${order.id}`;

      await admin
        .from('orders')
        .update({ razorpay_qr_id: demoQrId })
        .eq('id', order.id);

      return new Response(
        JSON.stringify({
          demo_mode: true,
          qr_id: demoQrId,
          upi_string: upiString,
          image_url: null,
          amount: Number(order.total_amount),
          expires_at: closeByUnix,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const keyId = Deno.env.get('RAZORPAY_KEY_ID');
    const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET');

    if (!keyId || !keySecret) {
      return new Response(
        JSON.stringify({ error: 'Razorpay credentials not configured on server' }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const authHeader = `Basic ${btoa(`${keyId}:${keySecret}`)}`;

    const rzpResponse = await fetch('https://api.razorpay.com/v1/payments/qr_codes', {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        type: 'upi_qr',
        name: `${branch?.name ?? 'Kiosk'} Token #${order.token_number}`,
        usage: 'single_use',
        fixed_amount: true,
        payment_amount: amountPaise,
        description: `Self-Order Kiosk Token #${order.token_number}`,
        close_by: closeByUnix,
        notes: {
          order_id: order.id,
          branch_id: order.branch_id,
          token_number: String(order.token_number),
        },
      }),
    });

    const rzpData = await rzpResponse.json();
    if (!rzpResponse.ok) {
      return new Response(
        JSON.stringify({ error: 'Razorpay QR creation failed', details: rzpData }),
        {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    await admin
      .from('orders')
      .update({ razorpay_qr_id: rzpData.id })
      .eq('id', order.id);

    return new Response(
      JSON.stringify({
        demo_mode: false,
        qr_id: rzpData.id,
        image_url: rzpData.image_url,
        amount: Number(order.total_amount),
        expires_at: rzpData.close_by ?? closeByUnix,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Unexpected error' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
