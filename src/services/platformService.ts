import { DEMO_BRANCHES, DEMO_BRAND } from '../data/mockSeed';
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
  mode: 'supabase' | 'demo';
  migrationMissing?: boolean;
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
    summary: 'Up to 3 branches + HQ dashboard, upsells & stock toggles.',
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

function buildDemoPlatformSnapshot(): PlatformSnapshot {
  const now = new Date();
  const twoMinAgo = new Date(now.getTime() - 90_000).toISOString();
  const twentyMinAgo = new Date(now.getTime() - 20 * 60_000).toISOString();

  const demoBrands: PlatformBrandMetrics[] = [
    {
      brand: {
        ...DEMO_BRAND,
        subscription_plan: 'growth',
        monthly_fee_inr: 1499,
        subscription_status: 'active',
        max_branches: 5,
        owner_contact_email: 'owner@demoqsr.example',
        next_billing_date: new Date(now.getTime() + 18 * 86_400_000).toISOString().slice(0, 10),
      },
      branch_count: DEMO_BRANCHES.length,
      active_branch_count: DEMO_BRANCHES.length,
      online_kiosk_count: 2,
      menu_item_count: 10,
      today_orders: 14,
      orders_30d: 382,
      revenue_30d: 89450,
      last_seen_at: twoMinAgo,
    },
    {
      brand: {
        id: 'demo-brand-2',
        name: 'Malabar Chai Co.',
        slug: 'malabar-chai-co',
        logo_url: null,
        primary_color: '#0F766E',
        subscription_plan: 'starter',
        monthly_fee_inr: 699,
        subscription_status: 'active',
        max_branches: 1,
        owner_contact_email: 'hello@malabarchai.example',
        next_billing_date: new Date(now.getTime() + 9 * 86_400_000).toISOString().slice(0, 10),
        created_at: now.toISOString(),
      },
      branch_count: 1,
      active_branch_count: 1,
      online_kiosk_count: 1,
      menu_item_count: 18,
      today_orders: 23,
      orders_30d: 510,
      revenue_30d: 61200,
      last_seen_at: twoMinAgo,
    },
    {
      brand: {
        id: 'demo-brand-3',
        name: 'Spice Bowl Express',
        slug: 'spice-bowl-express',
        logo_url: null,
        primary_color: '#B45309',
        subscription_plan: 'trial',
        monthly_fee_inr: 0,
        subscription_status: 'trial',
        max_branches: 2,
        owner_contact_email: 'team@spicebowl.example',
        next_billing_date: new Date(now.getTime() + 6 * 86_400_000).toISOString().slice(0, 10),
        created_at: now.toISOString(),
      },
      branch_count: 2,
      active_branch_count: 2,
      online_kiosk_count: 0,
      menu_item_count: 7,
      today_orders: 3,
      orders_30d: 44,
      revenue_30d: 9840,
      last_seen_at: twentyMinAgo,
    },
  ];

  const demoKiosks: PlatformKioskStatus[] = [
    ...DEMO_BRANCHES.map((b, idx) => ({
      branch_id: b.id,
      brand_id: DEMO_BRAND.id,
      brand_name: DEMO_BRAND.name,
      branch_name: b.name,
      slug: b.slug,
      is_active: true,
      last_heartbeat_at: idx < 2 ? twoMinAgo : twentyMinAgo,
      today_orders: idx === 0 ? 7 : idx === 1 ? 4 : 3,
    })),
    {
      branch_id: 'demo-chai-1',
      brand_id: 'demo-brand-2',
      brand_name: 'Malabar Chai Co.',
      branch_name: 'Edappally Main',
      slug: 'edappally-main',
      is_active: true,
      last_heartbeat_at: twoMinAgo,
      today_orders: 23,
    },
  ];

  return {
    brands: demoBrands,
    kiosks: demoKiosks,
    trashedBrands: [],
    trashedBranches: [],
    mode: 'demo',
  };
}

export async function loadPlatformSnapshot(isPlatformAdmin: boolean): Promise<PlatformSnapshot> {
  if (!isPlatformAdmin || !isSupabaseConfigured || !supabase) {
    return buildDemoPlatformSnapshot();
  }

  try {
    const { data, error } = await supabase.rpc('get_platform_overview_stats');
    if (error) {
      if (error.message.includes('get_platform_overview_stats')) {
        return { ...buildDemoPlatformSnapshot(), migrationMissing: true };
      }
      throw error;
    }

    const payload = data as {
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
      mode: 'supabase',
    };
  } catch (err) {
    console.warn('Platform overview RPC unavailable, showing demo:', err);
    return { ...buildDemoPlatformSnapshot(), migrationMissing: true };
  }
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

export async function createTenantBrandRemote(input: CreateTenantInput): Promise<Brand> {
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

  if (input.first_branch_name.trim() && input.first_branch_slug.trim()) {
    const { error: brErr } = await supabase.from('branches').insert({
      id: generateUuid(),
      brand_id: brandId,
      name: input.first_branch_name.trim(),
      slug: input.first_branch_slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
      kiosk_pin: input.first_branch_pin.trim() || '1234',
      is_active: true,
    });
    if (brErr) {
      throw new Error(`Brand created, but initial branch failed: ${brErr.message}`);
    }
  }

  return brandData as Brand;
}

export async function softDeleteBrandRemote(brandId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured');
  const { error } = await supabase
    .from('brands')
    .update({ deleted_at: new Date().toISOString(), subscription_status: 'suspended' })
    .eq('id', brandId);
  if (error) {
    if (error.message.includes('deleted_at')) {
      throw new Error('Run supabase/trash_bin_migration.sql once in Supabase SQL Editor first.');
    }
    throw new Error(error.message);
  }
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
