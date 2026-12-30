import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Profile } from '../types/database';

function friendlyError(message: string): string {
  if (
    message.includes('Failed to send a request to the Edge Function') ||
    message.includes('Function not found') ||
    message.includes('404')
  ) {
    return 'Edge Function "manage-staff" is not reachable or deployed yet.';
  }
  return message;
}

export async function createStaffAccount(params: {
  email: string;
  password: string;
  full_name?: string;
  role: 'super_admin' | 'branch_manager';
  brand_id: string;
  branch_id?: string | null;
}): Promise<Profile> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured');
  }
  const { data, error } = await supabase.functions.invoke('manage-staff', {
    body: {
      action: 'create_user',
      ...params,
      email: params.email.trim().toLowerCase(),
      password: params.password.trim(),
      full_name: params.full_name?.trim(),
    },
  });

  if (error) throw new Error(friendlyError(error.message));
  if (data?.error) throw new Error(friendlyError(String(data.error)));
  return data.profile as Profile;
}

export async function resetStaffPassword(params: {
  user_id: string;
  password: string;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured');
  }
  const { data, error } = await supabase.functions.invoke('manage-staff', {
    body: {
      action: 'reset_password',
      user_id: params.user_id,
      password: params.password.trim(),
    },
  });

  if (error) throw new Error(friendlyError(error.message));
  if (data?.error) throw new Error(friendlyError(String(data.error)));
}

export async function deleteStaffAccount(userId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured');
  }
  const { data, error } = await supabase.functions.invoke('manage-staff', {
    body: {
      action: 'delete_user',
      user_id: userId,
    },
  });

  if (error) throw new Error(friendlyError(error.message));
  if (data?.error) throw new Error(friendlyError(String(data.error)));
}

export function generateStrongPassword(length = 12): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';
  const arr = new Uint32Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < length; i += 1) arr[i] = Math.floor(Math.random() * 10000);
  }
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += chars[arr[i] % chars.length];
  }
  return out;
}
