export type Language = 'en' | 'ml';

export type PrinterMode = 'pdf' | 'bluetooth';

export type UserRole = 'super_admin' | 'branch_manager';

export type OrderType = 'dine_in' | 'takeaway';

export type PaymentMethod = 'upi' | 'counter';

export type PaymentStatus = 'pending' | 'paid' | 'failed';

export type OrderStatus = 'new' | 'preparing' | 'ready' | 'completed' | 'cancelled';

export interface Brand {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  primary_color: string;
  created_at: string;
}

export interface Branch {
  id: string;
  brand_id: string;
  name: string;
  slug: string;
  address: string | null;
  is_active: boolean;
  created_at: string;
}

export interface Category {
  id: string;
  brand_id: string;
  name_en: string;
  name_ml: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface MenuItem {
  id: string;
  brand_id: string;
  category_id: string | null;
  name_en: string;
  name_ml: string | null;
  description_en: string | null;
  description_ml: string | null;
  price: number;
  image_url: string | null;
  is_veg: boolean;
  is_combo: boolean;
  upsell_item_ids: string[];
  is_active: boolean;
  created_at: string;
}

export interface BranchItemStatus {
  branch_id: string;
  item_id: string;
  is_available: boolean;
  updated_at: string;
}

export interface Profile {
  id: string;
  email: string | null;
  full_name: string | null;
  role: UserRole;
  brand_id: string;
  branch_id: string | null;
  created_at: string;
}

export interface Order {
  id: string;
  brand_id: string;
  branch_id: string;
  token_number: number;
  token_date: string;
  order_type: OrderType;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  status: OrderStatus;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
  idempotency_key: string;
  razorpay_qr_id: string | null;
  razorpay_payment_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  menu_item_id: string | null;
  item_name_en: string;
  item_name_ml: string | null;
  unit_price: number;
  quantity: number;
  line_total: number;
}

export interface OrderWithItems {
  order: Order;
  items: OrderItem[];
}

export interface CartItem {
  item: MenuItem;
  quantity: number;
}
