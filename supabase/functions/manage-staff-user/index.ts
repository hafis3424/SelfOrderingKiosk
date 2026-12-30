// Supabase Edge Function: manage-staff-user
// Securely creates Brand HQ (super_admin) or Branch Manager (branch_manager)
// login accounts, resets passwords, and removes staff users.
//
// Authorization rules:
// - platform_admin: can manage super_admin & branch_manager across ALL brands.
// - super_admin:    can manage branch_manager for THEIR OWN brand only.
// - Everyone else:  403 Forbidden.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type ActionPayload =
  | {
      action: 'create_user';
      email: string;
      password: string;
      full_name?: string;
      role: 'super_admin' | 'branch_manager';
      brand_id: string;
      branch_id?: string | null;
    }
  | {
      action: 'reset_password';
      user_id: string;
      password: string;
    }
  | {
      action: 'delete_user';
      user_id: string;
    };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      return json({ error: 'Missing Authorization header' }, 401);
    }

    // Verify caller identity using their JWT
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user: caller },
      error: callerErr,
    } = await userClient.auth.getUser();

    if (callerErr || !caller) {
      return json({ error: 'Invalid or expired session' }, 401);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);

    const { data: callerProfile, error: profErr } = await admin
      .from('profiles')
      .select('id, role, brand_id')
      .eq('id', caller.id)
      .single();

    if (profErr || !callerProfile) {
      return json({ error: 'Caller profile not found' }, 403);
    }

    const isPlatformAdmin = callerProfile.role === 'platform_admin';
    const isSuperAdmin = callerProfile.role === 'super_admin';

    if (!isPlatformAdmin && !isSuperAdmin) {
      return json({ error: 'Forbidden: admin role required' }, 403);
    }

    const payload = (await req.json()) as ActionPayload;

    // ------------------------------------------------------------------
    // 1. CREATE USER
    // ------------------------------------------------------------------
    if (payload.action === 'create_user') {
      const email = payload.email?.trim().toLowerCase();
      const password = payload.password ?? '';
      const role = payload.role;
      const brandId = payload.brand_id;
      const branchId = role === 'branch_manager' ? payload.branch_id ?? null : null;

      if (!email || !brandId) {
        return json({ error: 'email and brand_id are required' }, 400);
      }
      if (password.length < 8) {
        return json({ error: 'Password must be at least 8 characters' }, 400);
      }
      if (role !== 'super_admin' && role !== 'branch_manager') {
        return json({ error: 'Only super_admin or branch_manager can be created here' }, 400);
      }
      if (isSuperAdmin && !isPlatformAdmin) {
        if (brandId !== callerProfile.brand_id) {
          return json({ error: 'Forbidden: cannot create users for another brand' }, 403);
        }
        if (role !== 'branch_manager') {
          return json({ error: 'Only platform_admin can create super_admin accounts' }, 403);
        }
      }
      if (role === 'branch_manager' && !branchId) {
        return json({ error: 'branch_id is required for branch_manager' }, 400);
      }
      if (branchId) {
        const { data: branchRow } = await admin
          .from('branches')
          .select('id, brand_id')
          .eq('id', branchId)
          .single();
        if (!branchRow || branchRow.brand_id !== brandId) {
          return json({ error: 'Selected branch does not belong to this brand' }, 400);
        }
      }

      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: payload.full_name?.trim() || email.split('@')[0],
        },
      });

      if (createErr || !created.user) {
        return json({ error: createErr?.message || 'Failed to create Auth user' }, 400);
      }

      const { data: insertedProfile, error: insertProfErr } = await admin
        .from('profiles')
        .upsert({
          id: created.user.id,
          email,
          full_name: payload.full_name?.trim() || email.split('@')[0],
          role,
          brand_id: brandId,
          branch_id: branchId,
        })
        .select('*')
        .single();

      if (insertProfErr) {
        // Roll back Auth user so we never leave orphan accounts
        await admin.auth.admin.deleteUser(created.user.id);
        return json({ error: `Failed to assign role: ${insertProfErr.message}` }, 500);
      }

      return json({ ok: true, profile: insertedProfile }, 201);
    }

    // ------------------------------------------------------------------
    // 2. RESET PASSWORD
    // ------------------------------------------------------------------
    if (payload.action === 'reset_password') {
      if (!payload.user_id || !payload.password) {
        return json({ error: 'user_id and password are required' }, 400);
      }
      if (payload.password.length < 8) {
        return json({ error: 'New password must be at least 8 characters' }, 400);
      }

      const { data: targetProfile } = await admin
        .from('profiles')
        .select('id, role, brand_id')
        .eq('id', payload.user_id)
        .single();

      if (!targetProfile) {
        return json({ error: 'Target staff profile not found' }, 404);
      }

      if (targetProfile.role === 'platform_admin' && targetProfile.id !== caller.id) {
        return json({ error: 'Cannot reset another platform_admin password here' }, 403);
      }

      if (isSuperAdmin && !isPlatformAdmin) {
        if (
          targetProfile.brand_id !== callerProfile.brand_id ||
          targetProfile.role !== 'branch_manager'
        ) {
          return json({ error: 'Forbidden: outside your brand scope' }, 403);
        }
      }

      const { error: updateErr } = await admin.auth.admin.updateUserById(payload.user_id, {
        password: payload.password,
      });

      if (updateErr) {
        return json({ error: updateErr.message }, 400);
      }

      return json({ ok: true });
    }

    // ------------------------------------------------------------------
    // 3. DELETE USER
    // ------------------------------------------------------------------
    if (payload.action === 'delete_user') {
      if (!payload.user_id) {
        return json({ error: 'user_id is required' }, 400);
      }
      if (payload.user_id === caller.id) {
        return json({ error: 'You cannot delete your own account' }, 400);
      }

      const { data: targetProfile } = await admin
        .from('profiles')
        .select('id, role, brand_id')
        .eq('id', payload.user_id)
        .single();

      if (!targetProfile) {
        return json({ error: 'Target staff profile not found' }, 404);
      }
      if (targetProfile.role === 'platform_admin') {
        return json({ error: 'Cannot delete a platform_admin account' }, 403);
      }

      if (isSuperAdmin && !isPlatformAdmin) {
        if (
          targetProfile.brand_id !== callerProfile.brand_id ||
          targetProfile.role !== 'branch_manager'
        ) {
          return json({ error: 'Forbidden: outside your brand scope' }, 403);
        }
      }

      const { error: delErr } = await admin.auth.admin.deleteUser(payload.user_id);
      if (delErr) {
        return json({ error: delErr.message }, 400);
      }

      return json({ ok: true });
    }

    return json({ error: 'Unknown action' }, 400);
  } catch (err) {
    return json(
      { error: err instanceof Error ? err.message : 'Unexpected server error' },
      500
    );
  }
});
