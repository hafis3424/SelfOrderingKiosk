import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  Brand,
  PlatformBrandMetrics,
  PlatformKioskStatus,
  SubscriptionPlan,
  SubscriptionStatus,
  TrashedBranchRecord,
} from '../types/database';
import { generateUuid } from '../utils/format';

export interface PlatformSnapshot {
  brands: PlatformBrandMetrics[];
  kiosks: PlatformKioskStatus[];
  trashedBrands: Brand[];
  trashedBranches: TrashedBranchRecord[];
}

export const SUBSCRIPTION_PLANS: {
  id: SubscriptionPlan;
  name: string;
  monthlyFeeInr: number;
  maxBranches: number;
  extraBranchFeeInr: number;
  summary: string;
}[] = [
  {
    id: 'trial',
    name: 'Free Trial',
    monthlyFeeInr: 0,
    maxBranches: 2,
    extraBranchFeeInr: 0,
    summary: '14-day onboarding trial with up to 2 branches.',
  },
  {
    id: 'starter',
    name: 'Starter (Single Outlet)',
    monthlyFeeInr: 699,
    maxBranches: 1,
    extraBranchFeeInr: 0,
    summary: 'Ideal for single-branch cafes, bakeries & QSRs.',
  },
  {
    id: 'growth',
    name: 'Growth (Small Chain)',
    monthlyFeeInr: 1499,
    maxBranches: 3,
    extraBranchFeeInr: 399,
    summary: 'Up to 3 branches + Brand HQ, upsells & branch stock/offers.',
  },
  {
    id: 'enterprise',
    name: 'Scale / Enterprise',
    monthlyFeeInr: 3490,
    maxBranches: 10,
    extraBranchFeeInr: 349,
    summary: '10+ branches, custom branding, live Razorpay & priority support.',
  },
];

// Suggested monthly infra baseline (Supabase Pro ~$25/mo + domain/support buffer)
export const MONTHLY_INFRA_COST_INR = 2100;

export async function loadPlatformSnapshot(): Promise<PlatformSnapshot> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured. Check your .env file.');
  }

  const { data, error } = await supabase.rpc('get_platform_overview_stats');
  if (error) {
    throw new Error(error.message);
  }

  const payload = (data ?? {}) as {
    brands?: PlatformBrandMetrics[];
    kiosks?: PlatformKioskStatus[];
    trashed_brands?: Brand[];
    trashed_branches?: TrashedBranchRecord[];
  };

  return {
    brands: (payload.brands ?? []).map((row) => ({
      ...row,
      revenue_30d: Number(row.revenue_30d ?? 0),
      brand: {
        ...row.brand,
        monthly_fee_inr: Number(row.brand.monthly_fee_inr ?? 0),
      },
    })),
    kiosks: payload.kiosks ?? [],
    trashedBrands: payload.trashed_brands ?? [],
    trashedBranches: payload.trashed_branches ?? [],
  };
}

export interface CreateTenantInput {
  name: string;
  slug: string;
  primary_color: string;
  owner_contact_email: string;
  subscription_plan: SubscriptionPlan;
  monthly_fee_inr: number;
  subscription_status: SubscriptionStatus;
  max_branches: number;
  first_branch_name: string;
  first_branch_slug: string;
  first_branch_pin: string;
}

export async function createTenantBrandRemote(input: CreateTenantInput): Promise<{
  brand: Brand;
  firstBranchId: string | null;
}> {
  if (!supabase) throw new Error('Supabase not configured');
  const brandId = generateUuid();
  const nextBilling = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

  const { data: brandData, error: brandErr } = await supabase
    .from('brands')
    .insert({
      id: brandId,
      name: input.name.trim(),
      slug: input.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
      primary_color: input.primary_color || '#E11D48',
      owner_contact_email: input.owner_contact_email.trim() || null,
      subscription_plan: input.subscription_plan,
      monthly_fee_inr: input.monthly_fee_inr,
      subscription_status: input.subscription_status,
      max_branches: input.max_branches,
      next_billing_date: nextBilling,
    })
    .select('*')
    .single();

  if (brandErr) throw new Error(brandErr.message);

  let firstBranchId: string | null = null;
  if (input.first_branch_name.trim() && input.first_branch_slug.trim()) {
    firstBranchId = generateUuid();
    const { error: brErr } = await supabase.from('branches').insert({
      id: firstBranchId,
      brand_id: brandId,
      name: input.first_branch_name.trim(),
      slug: input.first_branch_slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
      kiosk_pin: input.first_branch_pin.trim() || '1001',
      is_active: true,
    });
    if (brErr) {
      throw new Error(`Brand created, but initial branch failed: ${brErr.message}`);
    }
  }

  return { brand: brandData as Brand, firstBranchId };
}

export async function softDeleteBrandRemote(brandId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase
    .from('brands')
    .update({ deleted_at: new Date().toISOString(), subscription_status: 'suspended' })
    .eq('id', brandId);
  if (error) throw new Error(error.message);
}

export async function restoreBrandRemote(brandId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase
    .from('brands')
    .update({ deleted_at: null, subscription_status: 'active' })
    .eq('id', brandId);
  if (error) throw new Error(error.message);
}

export async function permanentlyDeleteBrandRemote(brandId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase.from('brands').delete().eq('id', brandId);
  if (error) throw new Error(error.message);
}

export async function cleanupExpiredTrashRemote(): Promise<{
  brands_purged: number;
  branches_purged: number;
}> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase.rpc('cleanup_expired_trash');
  if (error) throw new Error(error.message);
  return data as { brands_purged: number; branches_purged: number };
}

export async function updateBrandSubscriptionRemote(params: {
  brandId: string;
  subscription_plan: SubscriptionPlan;
  monthly_fee_inr: number;
  subscription_status: SubscriptionStatus;
  max_branches: number;
  next_billing_date: string | null;
  owner_contact_email: string | null;
}): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase
    .from('brands')
    .update({
      subscription_plan: params.subscription_plan,
      monthly_fee_inr: params.monthly_fee_inr,
      subscription_status: params.subscription_status,
      max_branches: params.max_branches,
      next_billing_date: params.next_billing_date,
      owner_contact_email: params.owner_contact_email,
    })
    .eq('id', params.brandId);
  if (error) throw new Error(error.message);
}
