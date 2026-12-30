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
  ImagePlus,
  KeyRound,
  Loader2,
  LogOut,
  MapPin,
  MoreVertical,
  Plus,
  RotateCcw,
  ShieldCheck,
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

type BrandHQTab = 'branches' | 'menu' | 'settings' | 'analytics';

function daysRemainingInBin(deletedAt: string): number {
  const elapsedDays = (Date.now() - new Date(deletedAt).getTime()) / 86_400_000;
  return Math.max(0, Math.ceil(30 - elapsedDays));
}

export function AdminPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const requestedBrandId = searchParams.get('brandId');

  const [profile, setProfile] = useState<Profile | null>(null);
  const [authUser, setAuthUser] = useState<{ id: string; email: string } | null>(null);
  const [staffProfiles, setStaffProfiles] = useState<Profile[]>([]);
  const [brandDraft, setBrandDraft] = useState<Partial<Brand> | null>(null);
  const [isSavingBrand, setIsSavingBrand] = useState(false);
  const [data, setData] = useState<AdminDataSnapshot | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [tab, setTab] = useState<BrandHQTab>('branches');
  const [toast, setToast] = useState('');

  // Modal editors
  const [editingItem, setEditingItem] = useState<Partial<MenuItem> | null>(null);
  const [editingCategory, setEditingCategory] = useState<Partial<Category> | null>(null);
  const [editingBranch, setEditingBranch] = useState<Partial<AdminBranchRecord> | null>(null);
  const [branchManagerEmail, setBranchManagerEmail] = useState('');
  const [branchManagerPassword, setBranchManagerPassword] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  // Three-dot settings modals
  const [showBrandMenuModal, setShowBrandMenuModal] = useState(false);
  const [branchMenuTarget, setBranchMenuTarget] = useState<AdminBranchRecord | null>(null);
  const [showPinInModal, setShowPinInModal] = useState(false);
  const [revealedPinIds, setRevealedPinIds] = useState<Record<string, boolean>>({});
  const [quickMgrEmail, setQuickMgrEmail] = useState('');
  const [quickMgrPassword, setQuickMgrPassword] = useState('');

  // Staff creation & password reset modals
  const [showCreateStaffModal, setShowCreateStaffModal] = useState(false);
  const [staffDraft, setStaffDraft] = useState({
    full_name: '',
    email: '',
    password: '',
    role: 'branch_manager' as 'super_admin' | 'branch_manager',
    branch_id: '',
  });
  const [resetTarget, setResetTarget] = useState<Profile | null>(null);
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [isSubmittingStaff, setIsSubmittingStaff] = useState(false);

  // One-time Copy Credentials Card
  const [createdCreds, setCreatedCreds] = useState<{
    title: string;
    loginUrl: string;
    email?: string;
    password?: string;
    pin?: string;
    loginError?: string;
  } | null>(null);
  const [pickerBrands, setPickerBrands] = useState<Array<{
    id: string;
    name: string;
    slug: string;
    primary_color: string | null;
    logo_url: string | null;
  }> | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3200);
  };

  const generateNextBranchPin = useCallback(() => {
    const existing = [...(data?.branches ?? []), ...(data?.trashedBranches ?? [])]
      .map((b) => parseInt(b.kiosk_pin ?? '', 10))
      .filter((n) => Number.isFinite(n) && n >= 1000 && n <= 9998);
    const next = existing.length > 0 ? Math.max(...existing) + 1 : 1001;
    return String(next).padStart(4, '0');
  }, [data]);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg('');
    setPickerBrands(null);
    try {
      const lookup = await getCurrentAuthAndProfile();
      if (!lookup.authUser) {
        const nextUrl = requestedBrandId
          ? `/brand-hq?brandId=${requestedBrandId}`
          : '/brand-hq';
        navigate(`/brand-hq/login?next=${encodeURIComponent(nextUrl)}`, { replace: true });
        return;
      }
      if (!lookup.profile) {
        setAuthUser(lookup.authUser);
        setProfile(null);
        setErrorMsg('Your account does not have a role assigned yet. Contact the Platform Owner.');
        return;
      }
      // Strictly keep branch_manager inside /branch-hq
      if (lookup.profile.role === 'branch_manager') {
        navigate('/branch-hq', { replace: true });
        return;
      }

      setAuthUser(lookup.authUser);
      setProfile(lookup.profile);

      // Never silently auto-open a random brand for platform_admin
      if (lookup.profile.role === 'platform_admin' && !requestedBrandId && supabase) {
        const { data: brandsRaw, error: bErr } = await supabase
          .from('brands')
          .select('id, name, slug, primary_color, logo_url')
          .is('deleted_at', null)
          .order('name', { ascending: true });
        if (bErr) throw new Error(bErr.message);
        setData(null);
        setPickerBrands(
          (brandsRaw ?? []) as Array<{
            id: string;
            name: string;
            slug: string;
            primary_color: string | null;
            logo_url: string | null;
          }>
        );
        document.title = 'Select Brand HQ — Self-Ordering Kiosk SaaS';
        return;
      }

      const snapshot = await loadAdminData(lookup.profile, requestedBrandId);
      setData(snapshot);
      setBrandDraft(snapshot.brand);
      document.title = `${snapshot.brand.name} — Brand HQ`;

      const staff = await loadBrandStaffProfiles(snapshot.brand.id);
      setStaffProfiles(staff);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load Brand HQ');
    } finally {
      setIsLoading(false);
    }
  }, [navigate, requestedBrandId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const analytics = useMemo(() => {
    if (!data) return null;
    const validOrders = data.todayOrders.filter((o) => o.order.status !== 'cancelled');
    const paidOrders = validOrders.filter((o) => o.order.payment_status === 'paid');
    const pendingOrders = validOrders.filter((o) => o.order.payment_status === 'pending');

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

    return {
      totalOrders: validOrders.length,
      totalRevenue: validOrders.reduce((s, o) => s + Number(o.order.total_amount), 0),
      paidCount: paidOrders.length,
      paidRevenue: paidOrders.reduce((s, o) => s + Number(o.order.total_amount), 0),
      pendingCount: pendingOrders.length,
      pendingRevenue: pendingOrders.reduce((s, o) => s + Number(o.order.total_amount), 0),
      topItems: Array.from(itemCounts.values())
        .sort((a, b) => b.qty - a.qty)
        .slice(0, 5),
      branchStats: data.branches.map((branch) => {
        const bOrders = validOrders.filter((o) => o.order.branch_id === branch.id);
        return {
          branch,
          orders: bOrders.length,
          revenue: bOrders.reduce((s, o) => s + Number(o.order.total_amount), 0),
        };
      }),
    };
  }, [data]);

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} copied`);
    } catch {
      showToast('Select and copy manually');
    }
  };

  const handleImageUpload = async (file: File) => {
    if (!data || !editingItem) return;
    setIsUploadingImage(true);
    try {
      const url = await uploadMenuImage(file, data.brand.id);
      setEditingItem({ ...editingItem, image_url: url });
      showToast('Photo uploaded!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !editingCategory?.name_en?.trim()) return;
    try {
      const saved = await saveCategoryRemote({
        id: editingCategory.id || generateUuid(),
        brand_id: data.brand.id,
        name_en: editingCategory.name_en.trim(),
        name_ml: editingCategory.name_ml?.trim() || null,
        sort_order: Number(editingCategory.sort_order ?? data.categories.length + 1),
        is_active: editingCategory.is_active ?? true,
      });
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
    try {
      await deleteCategoryRemote(id);
      setData((prev) =>
        prev ? { ...prev, categories: prev.categories.filter((c) => c.id !== id) } : prev
      );
      showToast('Category deleted');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete category');
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !editingItem?.name_en?.trim()) return;
    try {
      const saved = await saveMenuItemRemote({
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
      });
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
    try {
      await deleteMenuItemRemote(id);
      setData((prev) =>
        prev ? { ...prev, menuItems: prev.menuItems.filter((m) => m.id !== id) } : prev
      );
      showToast('Menu item deleted');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete item');
    }
  };

  const handleSaveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !editingBranch?.name?.trim() || !editingBranch?.slug?.trim()) return;
    const isNew = !editingBranch.id;
    const pinToUse = editingBranch.kiosk_pin?.trim() || generateNextBranchPin();

    try {
      const saved = await saveBranchRemote({
        id: editingBranch.id || generateUuid(),
        brand_id: data.brand.id,
        name: editingBranch.name.trim(),
        slug: editingBranch.slug
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-'),
        address: editingBranch.address?.trim() || null,
        upi_id: editingBranch.upi_id?.trim() || null,
        kiosk_pin: pinToUse,
        is_active: editingBranch.is_active ?? true,
      });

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

      let createdPwd: string | undefined;
      let loginError: string | undefined;
      const trimmedMgrEmail = branchManagerEmail.trim().toLowerCase();
      const trimmedMgrPwd = branchManagerPassword.trim();

      if (isNew && trimmedMgrEmail && trimmedMgrPwd.length > 0 && trimmedMgrPwd.length < 8) {
        loginError = 'Password must be at least 8 characters. Create the login in Branch ⋮ Settings.';
      } else if (isNew && trimmedMgrEmail && trimmedMgrPwd.length >= 8) {
        try {
          const staffCreated = await createStaffAccount({
            email: trimmedMgrEmail,
            password: trimmedMgrPwd,
            full_name: `${saved.name} Manager`,
            role: 'branch_manager',
            brand_id: data.brand.id,
            branch_id: saved.id,
          });
          setStaffProfiles((prev) => [...prev, staffCreated]);
          createdPwd = trimmedMgrPwd;
        } catch (acctErr) {
          loginError =
            acctErr instanceof Error ? acctErr.message : 'Failed to create manager login';
        }
      }

      setEditingBranch(null);
      if (isNew) {
        setCreatedCreds({
          title: loginError
            ? `${saved.name} — Branch Ready (Login Pending)`
            : `${saved.name} — Branch Ready`,
          loginUrl: `${window.location.origin}/branch-hq/login`,
          email: trimmedMgrEmail || undefined,
          password: createdPwd,
          pin: pinToUse,
          loginError,
        });
      } else {
        showToast('Branch updated');
      }
      setBranchManagerEmail('');
      setBranchManagerPassword('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save branch');
    }
  };

  const handleTrashBranch = async (branch: AdminBranchRecord) => {
    if (
      !window.confirm(
        `Move "${branch.name}" to the 30-day Recycle Bin?\nIts kiosk will pause immediately and you can restore it anytime within 30 days.`
      )
    ) {
      return;
    }
    try {
      const deletedAt = await softDeleteBranchRemote(branch.id);
      setBranchMenuTarget(null);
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
    try {
      await restoreBranchRemote(branch.id);
      setData((prev) =>
        prev
          ? {
              ...prev,
              trashedBranches: prev.trashedBranches.filter((b) => b.id !== branch.id),
              branches: [...prev.branches, { ...branch, deleted_at: null, is_active: true }],
            }
          : prev
      );
      showToast(`Restored "${branch.name}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to restore branch');
    }
  };

  const handlePermanentDeleteBranch = async (branch: AdminBranchRecord) => {
    if (!window.confirm(`PERMANENTLY delete "${branch.name}" and ALL its orders?`)) return;
    try {
      await deleteBranchRemote(branch.id);
      setData((prev) =>
        prev
          ? { ...prev, trashedBranches: prev.trashedBranches.filter((b) => b.id !== branch.id) }
          : prev
      );
      showToast(`Deleted "${branch.name}" forever`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleSaveBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !brandDraft?.name?.trim() || !brandDraft?.slug?.trim()) return;
    setIsSavingBrand(true);
    try {
      const saved = await saveBrandRemote({
        id: data.brand.id,
        name: brandDraft.name.trim(),
        slug: brandDraft.slug
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-'),
        logo_url: brandDraft.logo_url ?? null,
        primary_color: brandDraft.primary_color || '#E11D48',
      });
      setData((prev) => (prev ? { ...prev, brand: saved } : prev));
      setBrandDraft(saved);
      showToast('Brand settings updated');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save brand');
    } finally {
      setIsSavingBrand(false);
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
      setCreatedCreds({
        title: `${created.full_name || created.email} — Login Created`,
        loginUrl: `${window.location.origin}/${
          created.role === 'branch_manager' ? 'branch-hq' : 'brand-hq'
        }/login`,
        email: created.email ?? staffDraft.email.trim().toLowerCase(),
        password: staffDraft.password.trim(),
        pin:
          created.role === 'branch_manager'
            ? data.branches.find((b) => b.id === created.branch_id)?.kiosk_pin
            : undefined,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create login');
    } finally {
      setIsSubmittingStaff(false);
    }
  };

  const handleQuickCreateBranchManager = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !branchMenuTarget || !quickMgrEmail.trim() || quickMgrPassword.length < 8) return;
    setIsSubmittingStaff(true);
    try {
      const created = await createStaffAccount({
        email: quickMgrEmail.trim(),
        password: quickMgrPassword,
        full_name: `${branchMenuTarget.name} Manager`,
        role: 'branch_manager',
        brand_id: data.brand.id,
        branch_id: branchMenuTarget.id,
      });
      setStaffProfiles((prev) => [...prev, created]);
      setCreatedCreds({
        title: `${branchMenuTarget.name} — Manager Login Created`,
        loginUrl: `${window.location.origin}/branch-hq/login`,
        email: created.email ?? quickMgrEmail.trim().toLowerCase(),
        password: quickMgrPassword.trim(),
        pin: branchMenuTarget.kiosk_pin,
      });
      setBranchMenuTarget(null);
      setQuickMgrEmail('');
      setQuickMgrPassword('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create manager login');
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
      setCreatedCreds({
        title: `Password Reset — ${resetTarget.email}`,
        loginUrl: `${window.location.origin}/${
          resetTarget.role === 'branch_manager' ? 'branch-hq' : 'brand-hq'
        }/login`,
        email: resetTarget.email ?? '',
        password: resetNewPassword.trim(),
      });
      setResetTarget(null);
      setResetNewPassword('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setIsSubmittingStaff(false);
    }
  };

  const handleDeleteStaff = async (sp: Profile) => {
    if (!window.confirm(`Remove login for "${sp.email}"?`)) return;
    try {
      await deleteStaffAccount(sp.id);
      setStaffProfiles((prev) => prev.filter((item) => item.id !== sp.id));
      showToast(`Removed ${sp.email}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Remove failed');
    }
  };

  const handleSignOut = async () => {
    const role = profile?.role;
    if (supabase) await supabase.auth.signOut();
    if (role === 'platform_admin') navigate('/platform/login', { replace: true });
    else navigate('/brand-hq/login', { replace: true });
  };

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-50">
        <Loader2 className="h-9 w-9 animate-spin text-rose-600" />
      </div>
    );
  }

  if (pickerBrands) {
    return (
      <main className="min-h-dvh bg-slate-50 px-4 py-10 sm:px-6">
        <div className="mx-auto max-w-4xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900">Select a Brand HQ</h1>
              <p className="text-sm text-slate-500">
                Choose the specific brand you want to manage.
              </p>
            </div>
            <div className="flex gap-2">
              <Link
                to="/platform"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-rose-400" />
                Platform
              </Link>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-rose-700 hover:bg-rose-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </div>

          {pickerBrands.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              No active brands yet. Onboard a brand inside Platform Console first.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {pickerBrands.map((b) => (
                <Link
                  key={b.id}
                  to={`/brand-hq?brandId=${b.id}`}
                  className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-rose-300 hover:shadow-md"
                >
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl text-white"
                    style={{ backgroundColor: b.primary_color || '#E11D48' }}
                  >
                    {b.logo_url ? (
                      <img src={b.logo_url} alt={b.name} className="h-full w-full bg-white object-cover" />
                    ) : (
                      <Building2 className="h-5 w-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-extrabold text-slate-900">{b.name}</div>
                    <div className="truncate font-mono text-xs text-slate-400">/{b.slug}</div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </main>
    );
  }

  if (errorMsg || !data || !analytics) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-lg">
          <h1 className="text-xl font-extrabold text-slate-900">Brand HQ</h1>
          <p className="mt-2 text-sm text-rose-600">{errorMsg || 'Unable to load Brand HQ.'}</p>
          <div className="mt-5 flex justify-center gap-2">
            {profile?.role === 'platform_admin' && (
              <Link
                to="/platform"
                className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white"
              >
                Platform Console
              </Link>
            )}
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700"
            >
              Sign Out
            </button>
          </div>
        </div>
      </main>
    );
  }

  const branchMenuManagers = branchMenuTarget
    ? staffProfiles.filter(
        (sp) => sp.role === 'branch_manager' && sp.branch_id === branchMenuTarget.id
      )
    : [];

  return (
    <div className="min-h-dvh overflow-x-clip bg-slate-50">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl text-white shadow-sm"
              style={{ backgroundColor: data.brand.primary_color || '#E11D48' }}
            >
              {data.brand.logo_url ? (
                <img
                  src={data.brand.logo_url}
                  alt={data.brand.name}
                  className="h-full w-full bg-white object-cover"
                />
              ) : (
                <Building2 className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-extrabold text-slate-900">
                  {data.brand.name} — Brand HQ
                </h1>
                <span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                  {profile?.role === 'platform_admin' ? 'Platform Owner' : 'Brand HQ'}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {data.branches.length} {data.branches.length === 1 ? 'branch' : 'branches'} •{' '}
                {data.menuItems.length} template items
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {profile?.role === 'platform_admin' && (
              <>
                {data.allBrands.length > 1 && (
                  <select
                    aria-label="Switch brand"
                    value={data.brand.id}
                    onChange={(e) => navigate(`/brand-hq?brandId=${e.target.value}`)}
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
                  Platform
                </Link>
              </>
            )}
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
              className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-rose-600 px-3 text-xs font-extrabold text-white hover:bg-rose-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Branch
            </button>
            <button
              type="button"
              aria-label="Brand HQ Settings & Login Details"
              onClick={() => setShowBrandMenuModal(true)}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
            >
              <MoreVertical className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* High-Contrast Pill Navigation */}
        <div className="mx-auto flex max-w-7xl gap-2 overflow-x-auto px-4 pb-3 pt-1 sm:px-6">
          {[
            { id: 'branches' as const, label: `Branches (${data.branches.length})`, icon: MapPin },
            {
              id: 'menu' as const,
              label: `Brand Menu Template (${data.menuItems.length})`,
              icon: UtensilsCrossed,
            },
            { id: 'settings' as const, label: 'Logo & Staff', icon: Users },
            { id: 'analytics' as const, label: 'Overview', icon: BarChart3 },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-4 text-xs font-extrabold transition ${
                tab === id
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* TAB 1: BRANCHES & PINS */}
        {tab === 'branches' && (
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">Branches &amp; PINs</h2>
              <p className="text-xs text-slate-500">
                Every branch inherits your Brand Menu Template. Click{' '}
                <strong>Manage Branch</strong> to set Sold Out &amp; local offers. Click{' '}
                <strong>⋮</strong> for login details &amp; PIN.
              </p>
            </div>

            {data.branches.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
                No branches yet. Click <strong>+ Add Branch</strong> above to create your first
                outlet.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {data.branches.map((branch) => {
                  const mgrCount = staffProfiles.filter(
                    (s) => s.role === 'branch_manager' && s.branch_id === branch.id
                  ).length;

                  return (
                    <div
                      key={branch.id}
                      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="truncate text-base font-extrabold text-slate-900">
                              {branch.name}
                            </h3>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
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
                        <button
                          type="button"
                          aria-label={`Settings and login details for ${branch.name}`}
                          onClick={() => {
                            setBranchMenuTarget(branch);
                            setShowPinInModal(false);
                            setQuickMgrEmail('');
                            setQuickMgrPassword(generateStrongPassword(12));
                          }}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>
                      </div>

                      {branch.address && (
                        <p className="mt-2 text-xs text-slate-500">{branch.address}</p>
                      )}

                      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-500">
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-slate-800">
                          PIN: {revealedPinIds[branch.id] ? branch.kiosk_pin || '—' : '••••'}
                          <button
                            type="button"
                            aria-label={revealedPinIds[branch.id] ? 'Hide PIN' : 'Show PIN'}
                            onClick={() =>
                              setRevealedPinIds((prev) => ({
                                ...prev,
                                [branch.id]: !prev[branch.id],
                              }))
                            }
                          >
                            {revealedPinIds[branch.id] ? (
                              <EyeOff className="h-3 w-3" />
                            ) : (
                              <Eye className="h-3 w-3" />
                            )}
                          </button>
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            mgrCount > 0
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {mgrCount > 0
                            ? `Login Active (${mgrCount})`
                            : 'No Login Yet'}
                        </span>
                      </div>

                      <div className="mt-4 flex flex-wrap gap-2">
                        <Link
                          to={`/branch-hq?branchId=${branch.id}`}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-slate-800"
                        >
                          Manage Branch
                        </Link>
                        <Link
                          to={`/kiosk/${branch.slug}`}
                          className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                        >
                          Kiosk
                        </Link>
                        <Link
                          to={`/kitchen/${branch.slug}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100"
                        >
                          <ChefHat className="h-3 w-3" />
                          KDS
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* 30-Day Branch Recycle Bin */}
            {data.trashedBranches.length > 0 && (
              <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
                <h3 className="text-sm font-extrabold text-amber-900">
                  Branch Recycle Bin (30-Day Safety Window)
                </h3>
                <div className="mt-3 space-y-2">
                  {data.trashedBranches.map((tb) => (
                    <div
                      key={tb.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-4 py-3 ring-1 ring-amber-200"
                    >
                      <div>
                        <div className="text-sm font-bold text-slate-900">{tb.name}</div>
                        <div className="text-xs text-amber-700">
                          {tb.deleted_at ? daysRemainingInBin(tb.deleted_at) : 30} days left
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void handleRestoreBranch(tb)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => void handlePermanentDeleteBranch(tb)}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 ring-1 ring-rose-200"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete Forever
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* TAB 2: BRAND MENU TEMPLATE */}
        {tab === 'menu' && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">Categories</h2>
                  <p className="text-xs text-slate-500">
                    Shared across every branch of {data.brand.name}.
                  </p>
                </div>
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
                {data.categories.length === 0 ? (
                  <p className="text-xs text-slate-400">No categories yet — add your first one!</p>
                ) : (
                  data.categories.map((cat) => (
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
                  ))
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-extrabold text-slate-900">Template Menu Items</h2>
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
                  <Plus className="h-4 w-4" />
                  Add Menu Item
                </button>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2.5 pr-3">Item</th>
                      <th className="py-2.5 pr-3">Category</th>
                      <th className="py-2.5 pr-3">Base Price</th>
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

        {/* TAB 3: LOGO & STAFF */}
        {tab === 'settings' && brandDraft && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <form
              onSubmit={(e) => void handleSaveBrand(e)}
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-rose-600" />
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">Brand Logo &amp; Theme</h2>
                  <p className="text-xs text-slate-500">
                    Applied live on every kiosk under {data.brand.name}.
                  </p>
                </div>
              </div>
              <input
                required
                placeholder="Brand Name"
                value={brandDraft.name ?? ''}
                onChange={(e) => setBrandDraft({ ...brandDraft, name: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-rose-500"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  placeholder="brand-slug"
                  value={brandDraft.slug ?? ''}
                  onChange={(e) => setBrandDraft({ ...brandDraft, slug: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm outline-none focus:border-rose-500"
                />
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
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 px-2.5 py-2 font-mono text-xs outline-none"
                  />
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
                        setBrandDraft({ ...brandDraft, logo_url: url });
                        showToast('Logo uploaded — click Save Brand Settings');
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : 'Logo upload failed');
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

            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-rose-600" />
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      Brand HQ &amp; Branch Logins
                    </h2>
                    <p className="text-xs text-slate-500">Create logins or reset passwords.</p>
                  </div>
                </div>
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
              </div>

              {staffProfiles.length === 0 ? (
                <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                  No staff logins yet for {data.brand.name}.
                </p>
              ) : (
                <ul className="space-y-2">
                  {staffProfiles.map((sp) => {
                    const bName = data.branches.find((b) => b.id === sp.branch_id)?.name;
                    const canManage =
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
                            {sp.role === 'super_admin' ? 'Brand HQ' : bName ?? 'Branch'}
                          </span>
                          {canManage && (
                            <>
                              <button
                                type="button"
                                aria-label={`Reset password for ${sp.email}`}
                                onClick={() => {
                                  setResetTarget(sp);
                                  setResetNewPassword(generateStrongPassword(12));
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 font-bold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
                              >
                                <KeyRound className="h-3.5 w-3.5 text-rose-600" />
                                Reset Password
                              </button>
                              {sp.id !== authUser?.id && (
                                <button
                                  type="button"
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
              )}
            </section>
          </div>
        )}

        {/* TAB 4: OVERVIEW ANALYTICS */}
        {tab === 'analytics' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="text-xs font-bold uppercase text-slate-400">Today's Orders</div>
                <div className="mt-2 text-3xl font-extrabold text-slate-900">
                  {analytics.totalOrders}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="text-xs font-bold uppercase text-slate-400">Today's Revenue</div>
                <div className="mt-2 text-3xl font-extrabold text-rose-600">
                  {formatCurrency(analytics.totalRevenue)}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="text-xs font-bold uppercase text-emerald-600">Paid (UPI)</div>
                <div className="mt-2 text-2xl font-extrabold text-slate-900">
                  {formatCurrency(analytics.paidRevenue)}
                </div>
                <div className="text-xs text-slate-500">{analytics.paidCount} orders</div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="text-xs font-bold uppercase text-amber-600">Pay at Counter</div>
                <div className="mt-2 text-2xl font-extrabold text-slate-900">
                  {formatCurrency(analytics.pendingRevenue)}
                </div>
                <div className="text-xs text-slate-500">{analytics.pendingCount} orders</div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <section className="rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="text-base font-extrabold text-slate-900">Top-Selling Items</h2>
                {analytics.topItems.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-500">No orders yet today.</p>
                ) : (
                  <ul className="mt-4 space-y-3">
                    {analytics.topItems.map((item) => {
                      const maxQty = analytics.topItems[0]?.qty || 1;
                      return (
                        <li key={item.name}>
                          <div className="flex justify-between text-sm">
                            <span className="font-bold text-slate-800">{item.name}</span>
                            <span className="text-xs font-semibold text-slate-500">
                              {item.qty} sold • {formatCurrency(item.revenue)}
                            </span>
                          </div>
                          <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100">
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

              <section className="rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="text-base font-extrabold text-slate-900">Branch Breakdown</h2>
                <ul className="mt-4 space-y-2.5">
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
                        <div className="text-xs text-slate-500">{orders} orders</div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </div>
        )}
      </main>

      {/* THREE-DOT HEADER: BRAND HQ SETTINGS & LOGIN DETAILS */}
      {showBrandMenuModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md space-y-4 rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">
                {data.brand.name} — HQ Settings
              </h3>
              <button type="button" onClick={() => setShowBrandMenuModal(false)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <div className="space-y-2 rounded-2xl bg-slate-50 p-3.5 text-xs">
              <div className="flex justify-between">
                <span className="font-bold text-slate-500">Signed In As:</span>
                <span className="font-bold text-slate-900">{authUser?.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-bold text-slate-500">Brand Slug:</span>
                <span className="font-mono font-bold text-slate-900">{data.brand.slug}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-bold text-slate-500">Brand HQ Login URL:</span>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(
                      `${window.location.origin}/brand-hq/login`,
                      'Brand HQ Login URL'
                    )
                  }
                  className="inline-flex items-center gap-1 font-bold text-rose-600"
                >
                  <Copy className="h-3 w-3" />
                  Copy URL
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowBrandMenuModal(false);
                setTab('settings');
              }}
              className="min-h-[44px] w-full rounded-xl bg-slate-100 text-xs font-bold text-slate-800 hover:bg-slate-200"
            >
              Manage Brand HQ &amp; Staff Logins
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-rose-50 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </div>
      )}

      {/* THREE-DOT BRANCH CARD: BRANCH LOGIN, PIN & SETTINGS */}
      {branchMenuTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">{branchMenuTarget.name}</h3>
                <p className="text-xs text-slate-500">Branch Login, PIN &amp; URLs</p>
              </div>
              <button type="button" onClick={() => setBranchMenuTarget(null)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>

            <div className="space-y-2 rounded-2xl bg-slate-50 p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-500">4-digit Branch PIN:</span>
                <span className="inline-flex items-center gap-1.5 font-mono font-bold text-slate-900">
                  {showPinInModal ? branchMenuTarget.kiosk_pin : '••••'}
                  <button type="button" onClick={() => setShowPinInModal((v) => !v)}>
                    {showPinInModal ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                  {showPinInModal && branchMenuTarget.kiosk_pin && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(branchMenuTarget.kiosk_pin!, `${branchMenuTarget.name} PIN`)
                      }
                    >
                      <Copy className="h-3.5 w-3.5 text-rose-600" />
                    </button>
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-500">Branch HQ Login URL:</span>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(
                      `${window.location.origin}/branch-hq/login`,
                      'Branch Login URL'
                    )
                  }
                  className="inline-flex items-center gap-1 font-bold text-rose-600"
                >
                  <Copy className="h-3 w-3" />
                  Copy
                </button>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-500">Kiosk URL:</span>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(
                      `${window.location.origin}/kiosk/${branchMenuTarget.slug}`,
                      'Kiosk URL'
                    )
                  }
                  className="inline-flex items-center gap-1 font-bold text-rose-600"
                >
                  <Copy className="h-3 w-3" />
                  Copy
                </button>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-500">UPI ID:</span>
                <span className="font-semibold text-slate-800">
                  {branchMenuTarget.upi_id || '—'}
                </span>
              </div>
            </div>

            {/* Assigned Branch Managers */}
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase text-slate-500">
                Branch Manager Logins
              </div>
              {branchMenuManagers.length === 0 ? (
                <form
                  onSubmit={(e) => void handleQuickCreateBranchManager(e)}
                  className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3.5"
                >
                  <input
                    required
                    type="email"
                    placeholder="Manager Email"
                    value={quickMgrEmail}
                    onChange={(e) => setQuickMgrEmail(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                  <div className="flex gap-2">
                    <input
                      required
                      minLength={8}
                      value={quickMgrPassword}
                      onChange={(e) => setQuickMgrPassword(e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setQuickMgrPassword(generateStrongPassword(12))}
                      className="rounded-lg bg-slate-900 px-2.5 text-[11px] font-bold text-white"
                    >
                      New
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={isSubmittingStaff}
                    className="w-full rounded-lg bg-rose-600 py-2 text-xs font-bold text-white"
                  >
                    Create Branch Manager Login
                  </button>
                </form>
              ) : (
                branchMenuManagers.map((mgr) => (
                  <div
                    key={mgr.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  >
                    <span className="truncate font-semibold text-slate-800">{mgr.email}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setResetTarget(mgr);
                        setResetNewPassword(generateStrongPassword(12));
                        setBranchMenuTarget(null);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 font-bold text-slate-700"
                    >
                      <KeyRound className="h-3 w-3" />
                      Reset
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => {
                  const target = branchMenuTarget;
                  setBranchMenuTarget(null);
                  setEditingBranch(target);
                }}
                className="flex min-h-[42px] items-center justify-center gap-1 rounded-xl bg-slate-100 text-xs font-bold text-slate-800 hover:bg-slate-200"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Branch
              </button>
              <button
                type="button"
                onClick={() => void handleTrashBranch(branchMenuTarget)}
                className="flex min-h-[42px] items-center justify-center gap-1 rounded-xl bg-rose-50 text-xs font-bold text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Move to Bin
              </button>
            </div>
          </div>
        </div>
      )}

      {/* One-Time Copy Credentials Modal */}
      {createdCreds && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-emerald-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-emerald-700">{createdCreds.title}</h3>
              <button type="button" onClick={() => setCreatedCreds(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            {createdCreds.loginError ? (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800">
                <strong className="block text-rose-900">
                  Branch Manager login was NOT created yet:
                </strong>
                <span className="mt-1 block">{createdCreds.loginError}</span>
                <span className="mt-1 block text-rose-700">
                  Open this branch’s <strong>⋮ Settings</strong> menu to create a login with a unique email &amp; password (min 8 chars).
                </span>
              </div>
            ) : (
              <p className="text-xs text-slate-600">
                Copy and send these details now (passwords are hashed and not shown again):
              </p>
            )}
            <div className="space-y-1.5 rounded-2xl bg-slate-900 p-4 font-mono text-xs text-slate-100">
              <div>URL: {createdCreds.loginUrl}</div>
              {createdCreds.email && <div>Email: {createdCreds.email}</div>}
              {createdCreds.password && <div>Password: {createdCreds.password}</div>}
              {createdCreds.pin && <div>Branch PIN: {createdCreds.pin}</div>}
            </div>
            <button
              type="button"
              onClick={() => {
                const text = [
                  `Login URL: ${createdCreds.loginUrl}`,
                  createdCreds.email ? `Email: ${createdCreds.email}` : '',
                  createdCreds.password ? `Password: ${createdCreds.password}` : '',
                  createdCreds.pin ? `Branch PIN: ${createdCreds.pin}` : '',
                ]
                  .filter(Boolean)
                  .join('\n');
                void handleCopy(text, 'Credentials');
              }}
              className="flex min-h-[46px] w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-extrabold text-white hover:bg-emerald-700"
            >
              <Copy className="h-4 w-4" />
              Copy Details
            </button>
          </div>
        </div>
      )}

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
                setEditingCategory({ ...editingCategory, sort_order: Number(e.target.value) })
              }
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-rose-500"
            />
            <button
              type="submit"
              className="min-h-[48px] w-full rounded-xl bg-rose-600 text-sm font-extrabold text-white"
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
            className="max-h-[92dvh] w-full max-w-lg space-y-3.5 overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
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
                onChange={(e) => setEditingItem({ ...editingItem, price: Number(e.target.value) })}
                className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold outline-none focus:border-rose-500"
              />
            </div>
            <textarea
              rows={2}
              placeholder="Short description (English)"
              value={editingItem.description_en ?? ''}
              onChange={(e) => setEditingItem({ ...editingItem, description_en: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-rose-500"
            />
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
            <div>
              <div className="mb-1.5 text-xs font-bold text-slate-500">
                Smart Upsell Suggestions
              </div>
              <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-xl bg-slate-50 p-2.5">
                {data.menuItems
                  .filter((c) => c.id !== editingItem.id)
                  .map((c) => {
                    const selected = (editingItem.upsell_item_ids ?? []).includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          const cur = editingItem.upsell_item_ids ?? [];
                          setEditingItem({
                            ...editingItem,
                            upsell_item_ids: selected
                              ? cur.filter((id) => id !== c.id)
                              : [...cur, c.id],
                          });
                        }}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                          selected
                            ? 'bg-rose-600 text-white'
                            : 'bg-white text-slate-600 ring-1 ring-slate-200'
                        }`}
                      >
                        {c.name_en}
                      </button>
                    );
                  })}
              </div>
            </div>
            <button
              type="submit"
              className="min-h-[48px] w-full rounded-xl bg-rose-600 text-sm font-extrabold text-white"
            >
              Save Menu Item
            </button>
          </form>
        </div>
      )}

      {/* Add / Edit Branch Modal */}
      {editingBranch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleSaveBranch(e)}
            className="max-h-[92dvh] w-full max-w-md space-y-3.5 overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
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
              placeholder="URL Slug"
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
                    className="font-bold text-rose-600"
                  >
                    Next PIN
                  </button>
                </div>
                <input
                  required
                  inputMode="numeric"
                  maxLength={6}
                  value={editingBranch.kiosk_pin ?? ''}
                  onChange={(e) =>
                    setEditingBranch({ ...editingBranch, kiosk_pin: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 font-mono text-sm font-bold outline-none focus:border-rose-500"
                />
              </div>
            </div>
            {!editingBranch.id && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-[11px] font-bold text-slate-600">
                  Optional: Create Branch Manager Login
                </div>
                <input
                  type="email"
                  placeholder="Manager Email"
                  value={branchManagerEmail}
                  onChange={(e) => setBranchManagerEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    minLength={8}
                    placeholder="Initial Password (min 8 chars)"
                    value={branchManagerPassword}
                    onChange={(e) => setBranchManagerPassword(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setBranchManagerPassword(generateStrongPassword(12))}
                    className="rounded-lg bg-slate-900 px-3 text-[11px] font-bold text-white"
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
              className="min-h-[48px] w-full rounded-xl bg-rose-600 text-sm font-extrabold text-white"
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
              <h3 className="text-lg font-extrabold text-slate-900">Create Login</h3>
              <button type="button" onClick={() => setShowCreateStaffModal(false)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <input
              required
              placeholder="Full Name"
              value={staffDraft.full_name}
              onChange={(e) => setStaffDraft({ ...staffDraft, full_name: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none"
            />
            <input
              required
              type="email"
              placeholder="Email Address"
              value={staffDraft.email}
              onChange={(e) => setStaffDraft({ ...staffDraft, email: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none"
            />
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-500">Initial Password</span>
                <button
                  type="button"
                  onClick={() =>
                    setStaffDraft({ ...staffDraft, password: generateStrongPassword(12) })
                  }
                  className="font-bold text-rose-600"
                >
                  Generate
                </button>
              </div>
              <input
                required
                minLength={8}
                value={staffDraft.password}
                onChange={(e) => setStaffDraft({ ...staffDraft, password: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm outline-none"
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
                className="rounded-xl border border-slate-300 px-3 py-2.5 text-xs font-bold"
              >
                {profile?.role === 'platform_admin' && (
                  <option value="super_admin">Brand HQ</option>
                )}
                <option value="branch_manager">Branch Manager</option>
              </select>
              {staffDraft.role === 'branch_manager' && (
                <select
                  value={staffDraft.branch_id}
                  onChange={(e) => setStaffDraft({ ...staffDraft, branch_id: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2.5 text-xs font-bold"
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
              className="min-h-[48px] w-full rounded-xl bg-rose-600 text-sm font-extrabold text-white"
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
              New password for <strong>{resetTarget.email}</strong>:
            </p>
            <div className="flex gap-2">
              <input
                required
                minLength={8}
                value={resetNewPassword}
                onChange={(e) => setResetNewPassword(e.target.value)}
                className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-sm"
              />
              <button
                type="button"
                onClick={() => setResetNewPassword(generateStrongPassword(12))}
                className="rounded-xl bg-slate-100 px-3 text-xs font-bold text-slate-700"
              >
                New
              </button>
            </div>
            <button
              type="submit"
              disabled={isSubmittingStaff}
              className="min-h-[48px] w-full rounded-xl bg-slate-900 text-sm font-extrabold text-white"
            >
              {isSubmittingStaff ? 'Saving...' : 'Save New Password'}
            </button>
          </form>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-xs font-bold text-white shadow-xl">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {toast}
        </div>
      )}
    </div>
  );
}
