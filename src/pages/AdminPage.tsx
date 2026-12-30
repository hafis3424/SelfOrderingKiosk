import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  BarChart3,
  Building2,
  CheckCircle2,
  ChefHat,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  Home,
  ImagePlus,
  KeyRound,
  Loader2,
  LogOut,
  MapPin,
  Plus,
  RotateCcw,
  ShieldCheck,
  Store,
  ToggleLeft,
  ToggleRight,
  Trash2,
  UserPlus,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  deleteBranchRemote,
  deleteCategoryRemote,
  deleteMenuItemRemote,
  getCurrentAuthAndProfile,
  loadAdminData,
  loadBrandStaffProfiles,
  restoreBranchRemote,
  saveBranchRemote,
  saveBrandRemote,
  saveCategoryRemote,
  saveMenuItemRemote,
  softDeleteBranchRemote,
  toggleBranchItemStock,
  uploadMenuImage,
  type AdminBranchRecord,
  type AdminDataSnapshot,
} from '../services/adminService';
import {
  createStaffAccount,
  deleteStaffAccount,
  generateStrongPassword,
  resetStaffPassword,
} from '../services/staffService';
import type { Brand, Category, MenuItem, Profile } from '../types/database';
import { formatCurrency, generateUuid } from '../utils/format';

type AdminTab = 'analytics' | 'stock' | 'menu' | 'branches' | 'settings';

export function AdminPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const forceDemo = searchParams.get('demo') === 'true';
  const requestedBrandId = searchParams.get('brandId');

  const [profile, setProfile] = useState<Profile | null>(null);
  const [authUser, setAuthUser] = useState<{ id: string; email: string } | null>(null);
  const [staffProfiles, setStaffProfiles] = useState<Profile[]>([]);
  const [brandDraft, setBrandDraft] = useState<Partial<Brand> | null>(null);
  const [isSavingBrand, setIsSavingBrand] = useState(false);
  const [data, setData] = useState<AdminDataSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [tab, setTab] = useState<AdminTab>('analytics');
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');
  const [toast, setToast] = useState<string>('');

  // Modal editors
  const [editingItem, setEditingItem] = useState<Partial<MenuItem> | null>(null);
  const [editingCategory, setEditingCategory] = useState<Partial<Category> | null>(null);
  const [editingBranch, setEditingBranch] = useState<Partial<AdminBranchRecord> | null>(null);
  const [branchManagerEmail, setBranchManagerEmail] = useState('');
  const [branchManagerPassword, setBranchManagerPassword] = useState('');
  const [revealedPinIds, setRevealedPinIds] = useState<Record<string, boolean>>({});
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  const generateNextBranchPin = useCallback(() => {
    const existing = [
      ...(data?.branches ?? []),
      ...(data?.trashedBranches ?? []),
    ]
      .map((b) => parseInt(b.kiosk_pin ?? '', 10))
      .filter((n) => Number.isFinite(n) && n >= 1000 && n <= 9998);
    const next = existing.length > 0 ? Math.max(...existing) + 1 : 1001;
    return String(next).padStart(4, '0');
  }, [data]);

  // Staff account creation & password reset modals
  const [showCreateStaffModal, setShowCreateStaffModal] = useState(false);
  const [staffDraft, setStaffDraft] = useState({
    full_name: '',
    email: '',
    password: '',
    role: 'super_admin' as 'super_admin' | 'branch_manager',
    branch_id: '',
  });
  const [resetTarget, setResetTarget] = useState<Profile | null>(null);
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [isSubmittingStaff, setIsSubmittingStaff] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3000);
  };

  const refresh = useCallback(async () => {
    setIsLoading(true);
    try {
      const lookup = forceDemo
        ? { profile: null, authUser: null }
        : await getCurrentAuthAndProfile();
      setProfile(lookup.profile);
      setAuthUser(lookup.authUser);
      const snapshot = await loadAdminData(lookup.profile, requestedBrandId);
      setData(snapshot);
      setBrandDraft(snapshot.brand);
      if (
        (lookup.profile?.role === 'super_admin' || lookup.profile?.role === 'platform_admin') &&
        snapshot.brand?.id &&
        snapshot.mode === 'supabase'
      ) {
        const staff = await loadBrandStaffProfiles(snapshot.brand.id);
        setStaffProfiles(staff);
      } else {
        setStaffProfiles([]);
      }
      if (snapshot.branches.length > 0) {
        const defaultBranch =
          lookup.profile?.role === 'branch_manager' && lookup.profile.branch_id
            ? lookup.profile.branch_id
            : snapshot.branches[0].id;
        setSelectedBranchId(defaultBranch);
      } else {
        setSelectedBranchId('');
      }
      if (lookup.profile?.role === 'branch_manager') {
        setTab('stock');
      }
    } finally {
      setIsLoading(false);
    }
  }, [forceDemo, requestedBrandId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const isSuperAdmin =
    !profile || profile.role === 'super_admin' || profile.role === 'platform_admin';

  // Analytics metrics
  const analytics = useMemo(() => {
    if (!data) return null;
    const validOrders = data.todayOrders.filter((o) => o.order.status !== 'cancelled');
    const totalOrders = validOrders.length;
    const totalRevenue = validOrders.reduce((s, o) => s + Number(o.order.total_amount), 0);
    const paidOrders = validOrders.filter((o) => o.order.payment_status === 'paid');
    const paidRevenue = paidOrders.reduce((s, o) => s + Number(o.order.total_amount), 0);
    const pendingOrders = validOrders.filter((o) => o.order.payment_status === 'pending');
    const pendingRevenue = pendingOrders.reduce((s, o) => s + Number(o.order.total_amount), 0);

    const itemCounts = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const entry of validOrders) {
      for (const item of entry.items) {
        const existing = itemCounts.get(item.item_name_en) ?? {
          name: item.item_name_en,
          qty: 0,
          revenue: 0,
        };
        existing.qty += item.quantity;
        existing.revenue += Number(item.line_total);
        itemCounts.set(item.item_name_en, existing);
      }
    }
    const topItems = Array.from(itemCounts.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5);

    const branchStats = data.branches.map((branch) => {
      const bOrders = validOrders.filter((o) => o.order.branch_id === branch.id);
      return {
        branch,
        orders: bOrders.length,
        revenue: bOrders.reduce((s, o) => s + Number(o.order.total_amount), 0),
      };
    });

    return {
      totalOrders,
      totalRevenue,
      paidCount: paidOrders.length,
      paidRevenue,
      pendingCount: pendingOrders.length,
      pendingRevenue,
      topItems,
      branchStats,
    };
  }, [data]);

  const unavailableForSelectedBranch = useMemo(() => {
    if (!data || !selectedBranchId) return new Set<string>();
    return new Set(
      data.branchStatuses
        .filter((s) => s.branch_id === selectedBranchId && !s.is_available)
        .map((s) => s.item_id)
    );
  }, [data, selectedBranchId]);

  const handleToggleStock = async (itemId: string) => {
    if (!data || !selectedBranchId) return;
    const currentlyUnavailable = unavailableForSelectedBranch.has(itemId);
    const nextAvailable = currentlyUnavailable;

    // Optimistic update
    setData((prev) => {
      if (!prev) return prev;
      const filtered = prev.branchStatuses.filter(
        (s) => !(s.branch_id === selectedBranchId && s.item_id === itemId)
      );
      return {
        ...prev,
        branchStatuses: [
          ...filtered,
          {
            branch_id: selectedBranchId,
            item_id: itemId,
            is_available: nextAvailable,
            updated_at: new Date().toISOString(),
          },
        ],
      };
    });

    try {
      await toggleBranchItemStock({
        mode: data.mode,
        branchId: selectedBranchId,
        itemId,
        isAvailable: nextAvailable,
      });
      showToast(nextAvailable ? 'Marked as Available' : 'Marked as Out of Stock');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update stock');
      void refresh();
    }
  };

  const handleImageUpload = async (file: File) => {
    if (!data || !editingItem) return;
    setIsUploadingImage(true);
    try {
      const url = await uploadMenuImage(file, data.brand.id);
      if (url) {
        setEditingItem({ ...editingItem, image_url: url });
        showToast(data.mode === 'supabase' ? 'Image uploaded to menu-images!' : 'Preview image loaded');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !editingCategory?.name_en?.trim()) return;
    const catRecord: Category = {
      id: editingCategory.id || generateUuid(),
      brand_id: data.brand.id,
      name_en: editingCategory.name_en.trim(),
      name_ml: editingCategory.name_ml?.trim() || null,
      sort_order: Number(editingCategory.sort_order ?? data.categories.length + 1),
      is_active: editingCategory.is_active ?? true,
      created_at: editingCategory.created_at || new Date().toISOString(),
    };

    try {
      const saved =
        data.mode === 'supabase' ? await saveCategoryRemote(catRecord) : catRecord;
      setData((prev) => {
        if (!prev) return prev;
        const exists = prev.categories.some((c) => c.id === saved.id);
        return {
          ...prev,
          categories: exists
            ? prev.categories.map((c) => (c.id === saved.id ? saved : c))
            : [...prev.categories, saved],
        };
      });
      setEditingCategory(null);
      showToast('Category saved');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save category');
    }
  };

  const handleDeleteCategory = async (id: string) => {
    if (!data) return;
    try {
      if (data.mode === 'supabase') await deleteCategoryRemote(id);
      setData((prev) =>
        prev
          ? {
              ...prev,
              categories: prev.categories.filter((c) => c.id !== id),
            }
          : prev
      );
      showToast('Category deleted');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete category');
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !editingItem?.name_en?.trim()) return;
    const itemRecord: MenuItem = {
      id: editingItem.id || generateUuid(),
      brand_id: data.brand.id,
      category_id: editingItem.category_id || data.categories[0]?.id || null,
      name_en: editingItem.name_en.trim(),
      name_ml: editingItem.name_ml?.trim() || null,
      description_en: editingItem.description_en?.trim() || null,
      description_ml: editingItem.description_ml?.trim() || null,
      price: Number(editingItem.price ?? 0),
      image_url: editingItem.image_url ?? null,
      is_veg: Boolean(editingItem.is_veg),
      is_combo: Boolean(editingItem.is_combo),
      upsell_item_ids: editingItem.upsell_item_ids ?? [],
      is_active: editingItem.is_active ?? true,
      created_at: editingItem.created_at || new Date().toISOString(),
    };

    try {
      const saved =
        data.mode === 'supabase' ? await saveMenuItemRemote(itemRecord) : itemRecord;
      setData((prev) => {
        if (!prev) return prev;
        const exists = prev.menuItems.some((m) => m.id === saved.id);
        return {
          ...prev,
          menuItems: exists
            ? prev.menuItems.map((m) => (m.id === saved.id ? saved : m))
            : [...prev.menuItems, saved],
        };
      });
      setEditingItem(null);
      showToast('Menu item saved');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save item');
    }
  };

  const handleDeleteItem = async (id: string) => {
    if (!data) return;
    try {
      if (data.mode === 'supabase') await deleteMenuItemRemote(id);
      setData((prev) =>
        prev
          ? {
              ...prev,
              menuItems: prev.menuItems.filter((m) => m.id !== id),
            }
          : prev
      );
      showToast('Menu item deleted');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete item');
    }
  };

  const handleSaveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !editingBranch?.name?.trim() || !editingBranch?.slug?.trim()) return;
    const branchRecord: AdminBranchRecord = {
      id: editingBranch.id || generateUuid(),
      brand_id: data.brand.id,
      name: editingBranch.name.trim(),
      slug: editingBranch.slug
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-'),
      address: editingBranch.address?.trim() || null,
      upi_id: editingBranch.upi_id?.trim() || null,
      kiosk_pin: editingBranch.kiosk_pin?.trim() || generateNextBranchPin(),
      is_active: editingBranch.is_active ?? true,
      created_at: editingBranch.created_at || new Date().toISOString(),
    };

    try {
      const isNewBranch = !editingBranch.id;
      const saved =
        data.mode === 'supabase' ? await saveBranchRemote(branchRecord) : branchRecord;
      setData((prev) => {
        if (!prev) return prev;
        const exists = prev.branches.some((b) => b.id === saved.id);
        return {
          ...prev,
          branches: exists
            ? prev.branches.map((b) => (b.id === saved.id ? saved : b))
            : [...prev.branches, saved],
        };
      });

      let loginNote = '';
      if (
        isNewBranch &&
        data.mode === 'supabase' &&
        branchManagerEmail.trim() &&
        branchManagerPassword.trim().length >= 8
      ) {
        try {
          const staffCreated = await createStaffAccount({
            email: branchManagerEmail.trim(),
            password: branchManagerPassword.trim(),
            full_name: `${saved.name} Manager`,
            role: 'branch_manager',
            brand_id: data.brand.id,
            branch_id: saved.id,
          });
          setStaffProfiles((prev) => [...prev, staffCreated]);
          loginNote = ' + Manager login created!';
        } catch (acctErr) {
          loginNote = ` (login pending: ${
            acctErr instanceof Error ? acctErr.message : 'check manage-staff'
          })`;
        }
      }

      setEditingBranch(null);
      setBranchManagerEmail('');
      setBranchManagerPassword('');
      showToast(`Branch saved${loginNote}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save branch');
    }
  };

  const handleDeleteBranch = async (branch: AdminBranchRecord) => {
    if (!data) return;
    if (
      !window.confirm(
        `Move branch "${branch.name}" to the 30-day Recycle Bin?\nIts kiosk will pause immediately and you can restore it anytime within 30 days.`
      )
    ) {
      return;
    }
    try {
      const deletedAt =
        data.mode === 'supabase'
          ? await softDeleteBranchRemote(branch.id)
          : new Date().toISOString();
      setData((prev) =>
        prev
          ? {
              ...prev,
              branches: prev.branches.filter((b) => b.id !== branch.id),
              trashedBranches: [
                { ...branch, deleted_at: deletedAt, is_active: false },
                ...prev.trashedBranches,
              ],
            }
          : prev
      );
      showToast(`"${branch.name}" moved to 30-day Recycle Bin`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to move branch to bin');
    }
  };

  const handleRestoreBranch = async (branch: AdminBranchRecord) => {
    if (!data) return;
    try {
      if (data.mode === 'supabase') await restoreBranchRemote(branch.id);
      setData((prev) =>
        prev
          ? {
              ...prev,
              trashedBranches: prev.trashedBranches.filter((b) => b.id !== branch.id),
              branches: [...prev.branches, { ...branch, deleted_at: null, is_active: true }],
            }
          : prev
      );
      showToast(`Restored branch "${branch.name}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to restore branch');
    }
  };

  const handlePermanentDeleteBranch = async (branch: AdminBranchRecord) => {
    if (!data) return;
    if (
      !window.confirm(
        `PERMANENTLY delete "${branch.name}" and ALL its orders? This cannot be undone.`
      )
    ) {
      return;
    }
    try {
      if (data.mode === 'supabase') await deleteBranchRemote(branch.id);
      setData((prev) =>
        prev
          ? {
              ...prev,
              trashedBranches: prev.trashedBranches.filter((b) => b.id !== branch.id),
            }
          : prev
      );
      showToast(`Permanently deleted "${branch.name}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to permanently delete branch');
    }
  };

  const handleSaveBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !brandDraft?.name?.trim() || !brandDraft?.slug?.trim()) return;
    setIsSavingBrand(true);
    try {
      const nextBrand = {
        id: data.brand.id,
        name: brandDraft.name.trim(),
        slug: brandDraft.slug
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-'),
        logo_url: brandDraft.logo_url ?? null,
        primary_color: brandDraft.primary_color || '#E11D48',
      };
      const saved =
        data.mode === 'supabase'
          ? await saveBrandRemote(nextBrand)
          : { ...data.brand, ...nextBrand };
      setData((prev) => (prev ? { ...prev, brand: saved } : prev));
      setBrandDraft(saved);
      showToast('Brand settings updated');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save brand');
    } finally {
      setIsSavingBrand(false);
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} copied`);
    } catch {
      showToast('Select and copy manually');
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setIsSubmittingStaff(true);
    try {
      const created = await createStaffAccount({
        email: staffDraft.email.trim(),
        password: staffDraft.password,
        full_name: staffDraft.full_name.trim(),
        role: staffDraft.role,
        brand_id: data.brand.id,
        branch_id:
          staffDraft.role === 'branch_manager'
            ? staffDraft.branch_id || data.branches[0]?.id || null
            : null,
      });
      setStaffProfiles((prev) => [...prev, created]);
      setShowCreateStaffModal(false);
      setStaffDraft({
        full_name: '',
        email: '',
        password: '',
        role: profile?.role === 'platform_admin' ? 'super_admin' : 'branch_manager',
        branch_id: data.branches[0]?.id ?? '',
      });
      showToast(`Created login for ${created.email}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create staff account');
    } finally {
      setIsSubmittingStaff(false);
    }
  };

  const handleResetStaffPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || resetNewPassword.length < 8) return;
    setIsSubmittingStaff(true);
    try {
      await resetStaffPassword({ user_id: resetTarget.id, password: resetNewPassword });
      showToast(`Password reset for ${resetTarget.email}`);
      setResetTarget(null);
      setResetNewPassword('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to reset password');
    } finally {
      setIsSubmittingStaff(false);
    }
  };

  const handleDeleteStaff = async (sp: Profile) => {
    if (!window.confirm(`Remove staff account "${sp.email}"? They will lose login access.`)) {
      return;
    }
    try {
      await deleteStaffAccount(sp.id);
      setStaffProfiles((prev) => prev.filter((item) => item.id !== sp.id));
      showToast(`Removed ${sp.email}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to remove account');
    }
  };

  const handleSignOut = async () => {
    if (supabase) await supabase.auth.signOut();
    window.location.href = '/login';
  };

  if (isLoading || !data || !analytics) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <Loader2 className="h-9 w-9 animate-spin text-rose-600" />
      </div>
    );
  }

  return (
    <div className="min-h-dvh overflow-x-clip bg-slate-50">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-600 text-white shadow-sm hover:bg-rose-700"
            >
              <Home className="h-5 w-5" />
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-extrabold text-slate-900">
                  {data.brand.name} — Brand HQ
                </h1>
                <span
                  className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    data.mode === 'supabase'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {data.mode === 'supabase'
                    ? profile?.role === 'platform_admin'
                      ? 'LIVE • Platform Owner'
                      : `LIVE • ${profile?.role}`
                    : 'DEMO PREVIEW'}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {data.branches.length}{' '}
                {data.branches.length === 1 ? 'branch' : 'branches'} • {data.menuItems.length} menu
                items
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {profile?.role === 'platform_admin' && (
              <>
                {data.allBrands.length > 1 && (
                  <select
                    aria-label="Select brand to manage"
                    value={data.brand.id}
                    onChange={(e) => navigate(`/admin?brandId=${e.target.value}`)}
                    className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 outline-none"
                  >
                    {data.allBrands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                )}
                <Link
                  to="/platform"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-rose-400" />
                  Platform HQ
                </Link>
              </>
            )}
            {data.branches[0] && (
              <>
                <Link
                  to={`/kiosk/${data.branches[0].slug}`}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-100 px-3 text-xs font-bold text-slate-700 hover:bg-slate-200"
                >
                  <Store className="h-3.5 w-3.5" />
                  Kiosk
                </Link>
                <Link
                  to={`/kitchen/${data.branches[0].slug}`}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-100 px-3 text-xs font-bold text-slate-700 hover:bg-slate-200"
                >
                  <ChefHat className="h-3.5 w-3.5" />
                  Kitchen
                </Link>
              </>
            )}
            {profile ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-50 px-3 text-xs font-bold text-rose-700 hover:bg-rose-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            ) : (
              <Link
                to="/login"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800"
              >
                Staff Login
              </Link>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 sm:px-6">
          {[
            { id: 'analytics' as const, label: 'Overview', icon: BarChart3, show: true },
            { id: 'stock' as const, label: 'Branch Stock', icon: ToggleRight, show: true },
            { id: 'menu' as const, label: 'Brand Menu Template', icon: UtensilsCrossed, show: isSuperAdmin },
            { id: 'branches' as const, label: 'Branches', icon: MapPin, show: isSuperAdmin },
            { id: 'settings' as const, label: 'Brand & Staff', icon: Building2, show: isSuperAdmin },
          ]
            .filter((t) => t.show)
            .map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex min-h-[48px] shrink-0 items-center gap-2 border-b-2 px-4 text-sm font-bold transition ${
                  tab === id
                    ? 'border-rose-600 text-rose-600'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Logged in via Supabase Auth, but missing profiles row */}
        {authUser && !profile && (
          <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900">
            <div className="font-extrabold">
              Signed in as {authUser.email} — Role Not Assigned Yet
            </div>
            <p className="mt-1">
              Run this 1-line SQL in your Supabase <strong>SQL Editor</strong> to activate{' '}
              <code>super_admin</code> access for this account, then refresh:
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="block flex-1 overflow-x-auto rounded-lg bg-white px-3 py-2 font-mono text-[11px] text-slate-800 ring-1 ring-rose-200">
                {`insert into public.profiles (id, email, full_name, role, brand_id) values ('${authUser.id}', '${authUser.email}', 'Owner', 'super_admin', '11111111-1111-1111-1111-111111111111') on conflict (id) do update set role = 'super_admin';`}
              </code>
              <button
                type="button"
                onClick={() =>
                  void handleCopyText(
                    `insert into public.profiles (id, email, full_name, role, brand_id) values ('${authUser.id}', '${authUser.email}', 'Owner', 'super_admin', '11111111-1111-1111-1111-111111111111') on conflict (id) do update set role = 'super_admin';`,
                    'SQL snippet'
                  )
                }
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-rose-600 px-3 font-bold text-white hover:bg-rose-700"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy SQL
              </button>
            </div>
          </div>
        )}

        {/* New Brand Onboarding Checklist Banner (shown automatically when menu is empty) */}
        {isSuperAdmin && data.mode === 'supabase' && (data.categories.length === 0 || data.menuItems.length === 0) && (
          <div className="mb-5 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-xs text-sky-900">
            <div className="font-extrabold">
              Finish Setting Up {data.brand.name} (Shared Automatically Across All Branches)
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setTab('settings')}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-white px-3 font-bold text-slate-800 ring-1 ring-sky-200 hover:bg-sky-100"
              >
                1. Upload Logo & Color {data.brand.logo_url ? '✓' : ''}
              </button>
              <button
                type="button"
                onClick={() => setTab('menu')}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-white px-3 font-bold text-slate-800 ring-1 ring-sky-200 hover:bg-sky-100"
              >
                2. Add Categories ({data.categories.length}) & Items ({data.menuItems.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('branches')}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-white px-3 font-bold text-slate-800 ring-1 ring-sky-200 hover:bg-sky-100"
              >
                3. Check Branches ({data.branches.length}) & Share Kiosk URL
              </button>
            </div>
          </div>
        )}

        {data.mode === 'demo' && !authUser && (
          <div className="mb-5 rounded-2xl bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">
            <strong>Demo Preview Mode:</strong> Changes stay in browser memory. Sign in on{' '}
            <Link to="/login" className="underline">
              /login
            </Link>{' '}
            with a Supabase Auth user linked in <code>profiles</code> to save changes live to
            PostgreSQL.
          </div>
        )}

        {/* TAB 1: ANALYTICS */}
        {tab === 'analytics' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="text-xs font-bold uppercase text-slate-400">Today's Orders</div>
                <div className="mt-2 text-3xl font-extrabold text-slate-900">
                  {analytics.totalOrders}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="text-xs font-bold uppercase text-slate-400">Today's Revenue</div>
                <div className="mt-2 text-3xl font-extrabold text-rose-600">
                  {formatCurrency(analytics.totalRevenue)}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="text-xs font-bold uppercase text-emerald-600">Paid (UPI)</div>
                <div className="mt-2 text-2xl font-extrabold text-slate-900">
                  {formatCurrency(analytics.paidRevenue)}
                </div>
                <div className="mt-0.5 text-xs font-medium text-slate-500">
                  {analytics.paidCount} orders
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="text-xs font-bold uppercase text-amber-600">Pay at Counter</div>
                <div className="mt-2 text-2xl font-extrabold text-slate-900">
                  {formatCurrency(analytics.pendingRevenue)}
                </div>
                <div className="mt-0.5 text-xs font-medium text-slate-500">
                  {analytics.pendingCount} orders
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {/* Top-selling items */}
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <h2 className="text-base font-extrabold text-slate-900">Top-Selling Items</h2>
                {analytics.topItems.length === 0 ? (
                  <p className="mt-6 text-sm text-slate-500">
                    No orders yet today. Place a test order in the Kiosk to see live metrics!
                  </p>
                ) : (
                  <ul className="mt-4 space-y-3">
                    {analytics.topItems.map((item) => {
                      const maxQty = analytics.topItems[0]?.qty || 1;
                      return (
                        <li key={item.name}>
                          <div className="flex items-center justify-between text-sm">
                            <span className="font-bold text-slate-800">{item.name}</span>
                            <span className="text-xs font-semibold text-slate-500">
                              {item.qty} sold • {formatCurrency(item.revenue)}
                            </span>
                          </div>
                          <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-rose-600"
                              style={{ width: `${Math.round((item.qty / maxQty) * 100)}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              {/* Branch Performance */}
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <h2 className="text-base font-extrabold text-slate-900">Branch Breakdown</h2>
                <ul className="mt-4 space-y-3">
                  {analytics.branchStats.map(({ branch, orders, revenue }) => (
                    <li
                      key={branch.id}
                      className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3"
                    >
                      <div>
                        <div className="text-sm font-bold text-slate-900">{branch.name}</div>
                        <div className="font-mono text-xs text-slate-500">/{branch.slug}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-extrabold text-slate-900">
                          {formatCurrency(revenue)}
                        </div>
                        <div className="text-xs font-medium text-slate-500">{orders} orders</div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </div>
        )}

        {/* TAB 2: BRANCH STOCK TOGGLES */}
        {tab === 'stock' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Branch Availability Toggles
                </h2>
                <p className="text-xs text-slate-500">
                  Out-of-stock items immediately appear dimmed as "Sold Out" on this branch's kiosk.
                </p>
              </div>
              {isSuperAdmin && (
                <select
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-bold text-slate-900 outline-none"
                >
                  {data.branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.menuItems.map((item) => {
                const isAvailable = !unavailableForSelectedBranch.has(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleToggleStock(item.id)}
                    className={`flex items-center justify-between gap-3 rounded-2xl border-2 p-4 text-left transition ${
                      isAvailable
                        ? 'border-emerald-200 bg-white hover:border-emerald-400'
                        : 'border-slate-200 bg-slate-100 opacity-80 hover:border-slate-400'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-slate-900">{item.name_en}</div>
                      <div className="text-xs font-semibold text-slate-500">
                        {formatCurrency(item.price)} •{' '}
                        <span className={isAvailable ? 'text-emerald-700' : 'text-rose-600'}>
                          {isAvailable ? 'Available' : 'Out of Stock'}
                        </span>
                      </div>
                    </div>
                    {isAvailable ? (
                      <ToggleRight className="h-9 w-9 shrink-0 text-emerald-600" />
                    ) : (
                      <ToggleLeft className="h-9 w-9 shrink-0 text-slate-400" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: GLOBAL MENU MANAGER */}
        {tab === 'menu' && isSuperAdmin && (
          <div className="space-y-6">
            {/* Categories */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-extrabold text-slate-900">Categories</h2>
                <button
                  type="button"
                  onClick={() =>
                    setEditingCategory({
                      name_en: '',
                      name_ml: '',
                      sort_order: data.categories.length + 1,
                      is_active: true,
                    })
                  }
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <Plus className="h-4 w-4" />
                  Add Category
                </button>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {data.categories.map((cat) => (
                  <div
                    key={cat.id}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                  >
                    <span>
                      {cat.name_en} {cat.name_ml ? `(${cat.name_ml})` : ''}
                    </span>
                    <button
                      type="button"
                      aria-label={`Edit category ${cat.name_en}`}
                      onClick={() => setEditingCategory(cat)}
                      className="text-slate-500 hover:text-slate-900"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete category ${cat.name_en}`}
                      onClick={() => void handleDeleteCategory(cat.id)}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {/* Menu Items Table */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-extrabold text-slate-900">Global Menu Items</h2>
                <button
                  type="button"
                  onClick={() =>
                    setEditingItem({
                      name_en: '',
                      name_ml: '',
                      description_en: '',
                      price: 99,
                      category_id: data.categories[0]?.id ?? null,
                      is_veg: false,
                      is_combo: false,
                      upsell_item_ids: [],
                      is_active: true,
                    })
                  }
                  className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-rose-600 px-4 text-xs font-extrabold text-white hover:bg-rose-700"
                >
                  <Plus className="h-4 w-4 shrink-0" />
                  Add Menu Item
                </button>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2.5 pr-3">Item</th>
                      <th className="py-2.5 pr-3">Category</th>
                      <th className="py-2.5 pr-3">Price</th>
                      <th className="py-2.5 pr-3">Tags</th>
                      <th className="py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.menuItems.map((item) => {
                      const cat = data.categories.find((c) => c.id === item.category_id);
                      return (
                        <tr key={item.id}>
                          <td className="py-3 pr-3">
                            <div className="flex items-center gap-2.5">
                              {item.image_url ? (
                                <img
                                  src={item.image_url}
                                  alt={item.name_en}
                                  className="h-10 w-10 rounded-lg object-cover"
                                />
                              ) : (
                                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                                  <UtensilsCrossed className="h-4 w-4" />
                                </div>
                              )}
                              <div>
                                <div className="font-bold text-slate-900">{item.name_en}</div>
                                {item.name_ml && (
                                  <div className="text-xs text-slate-500">{item.name_ml}</div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 pr-3 text-xs font-semibold text-slate-600">
                            {cat?.name_en ?? '—'}
                          </td>
                          <td className="py-3 pr-3 font-extrabold text-slate-900">
                            {formatCurrency(item.price)}
                          </td>
                          <td className="py-3 pr-3">
                            <div className="flex flex-wrap gap-1">
                              <span
                                className={`whitespace-nowrap rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                  item.is_veg
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-rose-100 text-rose-700'
                                }`}
                              >
                                {item.is_veg ? 'VEG' : 'NON-VEG'}
                              </span>
                              {item.is_combo && (
                                <span className="whitespace-nowrap rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                  COMBO
                                </span>
                              )}
                              {item.upsell_item_ids.length > 0 && (
                                <span className="whitespace-nowrap rounded-md bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-700">
                                  +{item.upsell_item_ids.length} upsells
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex gap-1.5">
                              <button
                                type="button"
                                aria-label={`Edit ${item.name_en}`}
                                onClick={() => setEditingItem(item)}
                                className="rounded-lg bg-slate-100 p-2 text-slate-700 hover:bg-slate-200"
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${item.name_en}`}
                                onClick={() => void handleDeleteItem(item.id)}
                                className="rounded-lg bg-slate-100 p-2 text-slate-500 hover:bg-rose-100 hover:text-rose-700"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TAB 4: BRANCHES */}
        {tab === 'branches' && isSuperAdmin && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">Branches / Outlets</h2>
                <p className="text-xs text-slate-500">
                  Manage multi-branch chains or run a single-branch restaurant with one outlet row.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBranchManagerEmail('');
                  setBranchManagerPassword('');
                  setEditingBranch({
                    name: '',
                    slug: '',
                    address: '',
                    upi_id: '',
                    kiosk_pin: generateNextBranchPin(),
                    is_active: true,
                  });
                }}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-extrabold text-white hover:bg-rose-700"
              >
                <Plus className="h-4 w-4" />
                Add Branch
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {data.branches.map((branch) => (
                <div
                  key={branch.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-extrabold text-slate-900">{branch.name}</h3>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            branch.is_active
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {branch.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                      <p className="font-mono text-xs text-rose-600">/{branch.slug}</p>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        aria-label={`Edit branch ${branch.name}`}
                        onClick={() => setEditingBranch(branch)}
                        className="rounded-lg bg-slate-100 p-2 text-slate-600 hover:bg-slate-200"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete branch ${branch.name}`}
                        onClick={() => void handleDeleteBranch(branch)}
                        className="rounded-lg bg-slate-100 p-2 text-slate-500 hover:bg-rose-100 hover:text-rose-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  {branch.address && (
                    <p className="mt-2 text-xs text-slate-500">{branch.address}</p>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-500">
                    <span>UPI: {branch.upi_id || '—'}</span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-slate-800">
                      PIN:{' '}
                      {revealedPinIds[branch.id]
                        ? branch.kiosk_pin || '—'
                        : '••••'}
                      <button
                        type="button"
                        aria-label={
                          revealedPinIds[branch.id] ? 'Hide PIN' : 'Show PIN'
                        }
                        onClick={() =>
                          setRevealedPinIds((prev) => ({
                            ...prev,
                            [branch.id]: !prev[branch.id],
                          }))
                        }
                        className="ml-0.5 text-slate-500 hover:text-slate-900"
                      >
                        {revealedPinIds[branch.id] ? (
                          <EyeOff className="h-3 w-3" />
                        ) : (
                          <Eye className="h-3 w-3" />
                        )}
                      </button>
                      {revealedPinIds[branch.id] && branch.kiosk_pin && (
                        <button
                          type="button"
                          aria-label="Copy PIN"
                          onClick={() =>
                            void handleCopyText(branch.kiosk_pin!, `${branch.name} PIN`)
                          }
                          className="text-rose-600 hover:text-rose-700"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link
                      to={`/kiosk/${branch.slug}`}
                      className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                    >
                      Open Kiosk
                    </Link>
                    <Link
                      to={`/kitchen/${branch.slug}`}
                      className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200"
                    >
                      Open Kitchen
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText(
                          `${window.location.origin}/kiosk/${branch.slug}`,
                          `${branch.name} Kiosk URL`
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
                    >
                      <Copy className="h-3 w-3" />
                      Copy URL
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* 30-Day Branch Recycle Bin */}
            {data.trashedBranches.length > 0 && (
              <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
                <h3 className="text-sm font-extrabold text-amber-900">
                  Branch Recycle Bin (30-Day Safety Window)
                </h3>
                <p className="text-xs text-amber-800/80">
                  Restore any accidentally deleted branch or delete it permanently now.
                </p>
                <div className="mt-3 space-y-2">
                  {data.trashedBranches.map((tb) => {
                    const daysLeft = tb.deleted_at
                      ? Math.max(
                          0,
                          Math.ceil(30 - (Date.now() - new Date(tb.deleted_at).getTime()) / 86_400_000)
                        )
                      : 30;
                    return (
                      <div
                        key={tb.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-4 py-3 ring-1 ring-amber-200"
                      >
                        <div>
                          <div className="text-sm font-bold text-slate-900">{tb.name}</div>
                          <div className="text-xs text-amber-700">{daysLeft} days left</div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void handleRestoreBranch(tb)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Restore
                          </button>
                          <button
                            type="button"
                            onClick={() => void handlePermanentDeleteBranch(tb)}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete Forever
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
        {/* TAB 5: BRAND & STAFF SETTINGS (super_admin) */}
        {tab === 'settings' && isSuperAdmin && brandDraft && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Brand Identity */}
            <form
              onSubmit={(e) => void handleSaveBrand(e)}
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-rose-600" />
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Main Brand Settings
                  </h2>
                  <p className="text-xs text-slate-500">
                    Applies to all branches & sub-branches under this brand.
                  </p>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-500">
                  Brand Name
                </label>
                <input
                  required
                  value={brandDraft.name ?? ''}
                  onChange={(e) => setBrandDraft({ ...brandDraft, name: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-rose-500"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-500">
                    Brand Slug
                  </label>
                  <input
                    required
                    value={brandDraft.slug ?? ''}
                    onChange={(e) => setBrandDraft({ ...brandDraft, slug: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm outline-none focus:border-rose-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-500">
                    Primary Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={brandDraft.primary_color ?? '#E11D48'}
                      onChange={(e) =>
                        setBrandDraft({ ...brandDraft, primary_color: e.target.value })
                      }
                      className="h-10 w-12 cursor-pointer rounded-lg border border-slate-300"
                    />
                    <input
                      value={brandDraft.primary_color ?? '#E11D48'}
                      onChange={(e) =>
                        setBrandDraft({ ...brandDraft, primary_color: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-xl border border-dashed border-slate-300 p-3">
                {brandDraft.logo_url && (
                  <img
                    src={brandDraft.logo_url}
                    alt="Brand logo"
                    className="h-12 w-12 rounded-xl object-cover"
                  />
                )}
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200">
                  <ImagePlus className="h-4 w-4" />
                  {isUploadingImage ? 'Uploading...' : 'Upload Brand Logo'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setIsUploadingImage(true);
                      try {
                        const url = await uploadMenuImage(file, data.brand.id);
                        if (url) setBrandDraft({ ...brandDraft, logo_url: url });
                      } finally {
                        setIsUploadingImage(false);
                      }
                    }}
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={isSavingBrand}
                className="min-h-[48px] w-full rounded-xl bg-rose-600 text-sm font-extrabold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {isSavingBrand ? 'Saving...' : 'Save Brand Settings'}
              </button>
            </form>

            {/* Staff & Role Management */}
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-rose-600" />
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      Staff Accounts & Roles
                    </h2>
                    <p className="text-xs text-slate-500">
                      Create logins, reset passwords, or remove access.
                    </p>
                  </div>
                </div>
                {data.mode === 'supabase' && (
                  <button
                    type="button"
                    onClick={() => {
                      setStaffDraft({
                        full_name: '',
                        email: '',
                        password: generateStrongPassword(12),
                        role:
                          profile?.role === 'platform_admin' ? 'super_admin' : 'branch_manager',
                        branch_id: data.branches[0]?.id ?? '',
                      });
                      setShowCreateStaffModal(true);
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 text-xs font-extrabold text-white hover:bg-rose-700"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Create Login
                  </button>
                )}
              </div>

              {staffProfiles.length > 0 ? (
                <ul className="space-y-2">
                  {staffProfiles.map((sp) => {
                    const branchName = data.branches.find((b) => b.id === sp.branch_id)?.name;
                    const canManageTarget =
                      profile?.role === 'platform_admin' ||
                      (profile?.role === 'super_admin' && sp.role === 'branch_manager');
                    return (
                      <li
                        key={sp.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-bold text-slate-900">
                            {sp.full_name || sp.email}
                          </div>
                          <div className="truncate text-slate-500">{sp.email}</div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="shrink-0 rounded-md bg-white px-2 py-1 font-bold text-rose-700 ring-1 ring-rose-200">
                            {sp.role === 'super_admin'
                              ? 'super_admin'
                              : `manager • ${branchName ?? 'branch'}`}
                          </span>
                          {canManageTarget && data.mode === 'supabase' && (
                            <>
                              <button
                                type="button"
                                title="Reset password"
                                aria-label={`Reset password for ${sp.email}`}
                                onClick={() => {
                                  setResetTarget(sp);
                                  setResetNewPassword(generateStrongPassword(12));
                                }}
                                className="rounded-lg bg-white p-1.5 text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                              >
                                <KeyRound className="h-3.5 w-3.5" />
                              </button>
                              {sp.id !== authUser?.id && (
                                <button
                                  type="button"
                                  title="Remove user"
                                  aria-label={`Remove ${sp.email}`}
                                  onClick={() => void handleDeleteStaff(sp)}
                                  className="rounded-lg bg-white p-1.5 text-slate-500 ring-1 ring-slate-200 hover:bg-rose-50 hover:text-rose-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                  No staff logins yet for {data.brand.name}. Click <strong>Create Login</strong>{' '}
                  above to add their HQ (<code>super_admin</code>) or outlet (
                  <code>branch_manager</code>) account.
                </p>
              )}

              <details className="rounded-xl bg-slate-900 p-3 text-[11px] text-slate-100">
                <summary className="cursor-pointer font-bold text-amber-300">
                  Optional Manual SQL Template (if Edge Function is not deployed yet)
                </summary>
                <div className="mt-2 flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(
                        `insert into public.profiles (id, email, full_name, role, brand_id, branch_id)\nvalues ('USER_UUID', 'manager@example.com', 'Branch Manager', 'branch_manager', '${data.brand.id}', '${data.branches[0]?.id ?? 'BRANCH_UUID'}');`,
                        'Staff SQL template'
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 font-bold hover:bg-white/20"
                  >
                    <Copy className="h-3 w-3" />
                    Copy SQL
                  </button>
                </div>
                <pre className="mt-1.5 overflow-x-auto font-mono leading-relaxed text-slate-300">
{`insert into public.profiles (id, email, full_name, role, brand_id, branch_id)
values ('USER_UUID', 'owner@example.com', 'Name', 'super_admin',
        '${data.brand.id}', null);`}
                </pre>
              </details>
            </section>
          </div>
        )}
      </main>

      {/* Edit Category Modal */}
      {editingCategory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleSaveCategory(e)}
            className="w-full max-w-md space-y-4 rounded-3xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">
                {editingCategory.id ? 'Edit Category' : 'New Category'}
              </h3>
              <button type="button" onClick={() => setEditingCategory(null)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <input
              required
              placeholder="Name (English)"
              value={editingCategory.name_en ?? ''}
              onChange={(e) =>
                setEditingCategory({ ...editingCategory, name_en: e.target.value })
              }
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-rose-500"
            />
            <input
              placeholder="Name (Malayalam — മലയാളം)"
              value={editingCategory.name_ml ?? ''}
              onChange={(e) =>
                setEditingCategory({ ...editingCategory, name_ml: e.target.value })
              }
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-rose-500"
            />
            <input
              type="number"
              placeholder="Sort Order"
              value={editingCategory.sort_order ?? 1}
              onChange={(e) =>
                setEditingCategory({
                  ...editingCategory,
                  sort_order: Number(e.target.value),
                })
              }
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-rose-500"
            />
            <button
              type="submit"
              className="min-h-[48px] w-full rounded-xl bg-rose-600 text-sm font-extrabold text-white hover:bg-rose-700"
            >
              Save Category
            </button>
          </form>
        </div>
      )}

      {/* Edit Menu Item Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleSaveItem(e)}
            className="max-h-[90vh] w-full max-w-lg space-y-3.5 overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">
                {editingItem.id ? 'Edit Menu Item' : 'New Menu Item'}
              </h3>
              <button type="button" onClick={() => setEditingItem(null)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                required
                placeholder="Name (English)"
                value={editingItem.name_en ?? ''}
                onChange={(e) => setEditingItem({ ...editingItem, name_en: e.target.value })}
                className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-rose-500"
              />
              <input
                placeholder="Name (Malayalam)"
                value={editingItem.name_ml ?? ''}
                onChange={(e) => setEditingItem({ ...editingItem, name_ml: e.target.value })}
                className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-rose-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <select
                value={editingItem.category_id ?? ''}
                onChange={(e) => setEditingItem({ ...editingItem, category_id: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none"
              >
                {data.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name_en}
                  </option>
                ))}
              </select>
              <input
                required
                type="number"
                step="0.01"
                min="0"
                placeholder="Price (₹)"
                value={editingItem.price ?? 0}
                onChange={(e) =>
                  setEditingItem({ ...editingItem, price: Number(e.target.value) })
                }
                className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold outline-none focus:border-rose-500"
              />
            </div>

            <textarea
              rows={2}
              placeholder="Short description (English)"
              value={editingItem.description_en ?? ''}
              onChange={(e) =>
                setEditingItem({ ...editingItem, description_en: e.target.value })
              }
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-rose-500"
            />

            {/* Image Upload */}
            <div className="flex items-center gap-3 rounded-xl border border-dashed border-slate-300 p-3">
              {editingItem.image_url && (
                <img
                  src={editingItem.image_url}
                  alt="Preview"
                  className="h-14 w-14 rounded-lg object-cover"
                />
              )}
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200">
                <ImagePlus className="h-4 w-4" />
                {isUploadingImage ? 'Uploading...' : 'Upload Food Photo'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleImageUpload(file);
                  }}
                />
              </label>
            </div>

            {/* Flags */}
            <div className="flex flex-wrap gap-4 text-xs font-bold text-slate-700">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={Boolean(editingItem.is_veg)}
                  onChange={(e) => setEditingItem({ ...editingItem, is_veg: e.target.checked })}
                />
                Vegetarian
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={Boolean(editingItem.is_combo)}
                  onChange={(e) => setEditingItem({ ...editingItem, is_combo: e.target.checked })}
                />
                Combo Meal
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={editingItem.is_active ?? true}
                  onChange={(e) => setEditingItem({ ...editingItem, is_active: e.target.checked })}
                />
                Active
              </label>
            </div>

            {/* Upsell pairings */}
            <div>
              <div className="mb-1.5 text-xs font-bold text-slate-500">
                Smart Upsell Suggestions
              </div>
              <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-xl bg-slate-50 p-2.5">
                {data.menuItems
                  .filter((candidate) => candidate.id !== editingItem.id)
                  .map((candidate) => {
                    const selected = (editingItem.upsell_item_ids ?? []).includes(candidate.id);
                    return (
                      <button
                        key={candidate.id}
                        type="button"
                        onClick={() => {
                          const current = editingItem.upsell_item_ids ?? [];
                          const next = selected
                            ? current.filter((id) => id !== candidate.id)
                            : [...current, candidate.id];
                          setEditingItem({ ...editingItem, upsell_item_ids: next });
                        }}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                          selected
                            ? 'bg-rose-600 text-white'
                            : 'bg-white text-slate-600 ring-1 ring-slate-200'
                        }`}
                      >
                        {candidate.name_en}
                      </button>
                    );
                  })}
              </div>
            </div>

            <button
              type="submit"
              className="min-h-[48px] w-full rounded-xl bg-rose-600 text-sm font-extrabold text-white hover:bg-rose-700"
            >
              Save Menu Item
            </button>
          </form>
        </div>
      )}

      {/* Edit Branch Modal */}
      {editingBranch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleSaveBranch(e)}
            className="w-full max-w-md space-y-3.5 rounded-3xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">
                {editingBranch.id ? 'Edit Branch' : 'Add Branch'}
              </h3>
              <button type="button" onClick={() => setEditingBranch(null)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <input
              required
              placeholder="Branch Name (e.g., Thrissur East)"
              value={editingBranch.name ?? ''}
              onChange={(e) => {
                const name = e.target.value;
                if (!editingBranch.id) {
                  const autoSlug = `${data.brand.slug}-${name}`
                    .toLowerCase()
                    .trim()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/(^-|-$)/g, '');
                  setEditingBranch({ ...editingBranch, name, slug: name ? autoSlug : '' });
                } else {
                  setEditingBranch({ ...editingBranch, name });
                }
              }}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-rose-500"
            />
            <input
              required
              placeholder="URL Slug (e.g., thrissur-east)"
              value={editingBranch.slug ?? ''}
              onChange={(e) => setEditingBranch({ ...editingBranch, slug: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm outline-none focus:border-rose-500"
            />
            <input
              placeholder="Address"
              value={editingBranch.address ?? ''}
              onChange={(e) => setEditingBranch({ ...editingBranch, address: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-rose-500"
            />
            <div className="grid grid-cols-2 items-end gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-500">
                  Branch UPI ID
                </label>
                <input
                  placeholder="outlet@upi"
                  value={editingBranch.upi_id ?? ''}
                  onChange={(e) => setEditingBranch({ ...editingBranch, upi_id: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="font-bold text-slate-500">4-digit PIN</span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingBranch({ ...editingBranch, kiosk_pin: generateNextBranchPin() })
                    }
                    className="font-bold text-rose-600 hover:text-rose-700"
                  >
                    Next PIN
                  </button>
                </div>
                <input
                  required
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="1001"
                  value={editingBranch.kiosk_pin ?? ''}
                  onChange={(e) =>
                    setEditingBranch({ ...editingBranch, kiosk_pin: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 font-mono text-sm font-bold outline-none focus:border-rose-500"
                />
              </div>
            </div>
            {!editingBranch.id && data.mode === 'supabase' && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <div className="text-[11px] font-bold text-slate-600">
                  Optional: Create Branch Manager Login
                </div>
                <input
                  type="email"
                  placeholder="Manager Email (optional)"
                  value={branchManagerEmail}
                  onChange={(e) => setBranchManagerEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-rose-500"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    minLength={8}
                    placeholder="Initial Password (min 8 chars)"
                    value={branchManagerPassword}
                    onChange={(e) => setBranchManagerPassword(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-rose-500"
                  />
                  <button
                    type="button"
                    onClick={() => setBranchManagerPassword(generateStrongPassword(12))}
                    className="rounded-lg bg-slate-900 px-3 text-[11px] font-bold text-white hover:bg-slate-800"
                  >
                    Generate
                  </button>
                </div>
              </div>
            )}
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <input
                type="checkbox"
                checked={editingBranch.is_active ?? true}
                onChange={(e) =>
                  setEditingBranch({ ...editingBranch, is_active: e.target.checked })
                }
              />
              Branch Active (accepting kiosk orders)
            </label>
            <button
              type="submit"
              className="min-h-[48px] w-full rounded-xl bg-rose-600 text-sm font-extrabold text-white hover:bg-rose-700"
            >
              Save Branch
            </button>
          </form>
        </div>
      )}

      {/* Create Staff Login Modal */}
      {showCreateStaffModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleCreateStaff(e)}
            className="w-full max-w-md space-y-3.5 rounded-3xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">Create Staff Login</h3>
              <button type="button" onClick={() => setShowCreateStaffModal(false)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <input
              required
              placeholder="Full Name (e.g., ABC Owner)"
              value={staffDraft.full_name}
              onChange={(e) => setStaffDraft({ ...staffDraft, full_name: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-rose-500"
            />
            <input
              required
              type="email"
              placeholder="Email Address"
              value={staffDraft.email}
              onChange={(e) => setStaffDraft({ ...staffDraft, email: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-rose-500"
            />
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-500">Initial Password (min 8 chars)</span>
                <button
                  type="button"
                  onClick={() =>
                    setStaffDraft({ ...staffDraft, password: generateStrongPassword(12) })
                  }
                  className="font-bold text-rose-600 hover:text-rose-700"
                >
                  Generate
                </button>
              </div>
              <input
                required
                minLength={8}
                type="text"
                value={staffDraft.password}
                onChange={(e) => setStaffDraft({ ...staffDraft, password: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm outline-none focus:border-rose-500"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={staffDraft.role}
                onChange={(e) =>
                  setStaffDraft({
                    ...staffDraft,
                    role: e.target.value as 'super_admin' | 'branch_manager',
                  })
                }
                className="rounded-xl border border-slate-300 px-3 py-2.5 text-xs font-bold outline-none"
              >
                {profile?.role === 'platform_admin' && (
                  <option value="super_admin">Brand HQ (super_admin)</option>
                )}
                <option value="branch_manager">Branch Manager</option>
              </select>
              {staffDraft.role === 'branch_manager' && (
                <select
                  value={staffDraft.branch_id}
                  onChange={(e) => setStaffDraft({ ...staffDraft, branch_id: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2.5 text-xs font-bold outline-none"
                >
                  {data.branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <button
              type="submit"
              disabled={isSubmittingStaff}
              className="min-h-[48px] w-full rounded-xl bg-rose-600 text-sm font-extrabold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {isSubmittingStaff ? 'Creating...' : 'Create Login Account'}
            </button>
          </form>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleResetStaffPassword(e)}
            className="w-full max-w-sm space-y-3.5 rounded-3xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">Reset Password</h3>
              <button type="button" onClick={() => setResetTarget(null)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Setting a new password for <strong>{resetTarget.email}</strong>.
            </p>
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-500">New Password</span>
                <button
                  type="button"
                  onClick={() => setResetNewPassword(generateStrongPassword(12))}
                  className="font-bold text-rose-600 hover:text-rose-700"
                >
                  Generate
                </button>
              </div>
              <input
                required
                minLength={8}
                type="text"
                value={resetNewPassword}
                onChange={(e) => setResetNewPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm outline-none focus:border-rose-500"
              />
            </div>
            <button
              type="submit"
              disabled={isSubmittingStaff}
              className="min-h-[48px] w-full rounded-xl bg-slate-900 text-sm font-extrabold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {isSubmittingStaff ? 'Updating...' : 'Save New Password'}
            </button>
          </form>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-xs font-bold text-white shadow-xl">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {toast}
        </div>
      )}
    </div>
  );
}
