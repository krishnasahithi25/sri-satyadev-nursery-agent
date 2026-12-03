export interface Plant {
  id: string;
  name: string;
  category: string;
  sunlight: "indoor" | "shade" | "full_sun";
  cost_price: number;
  selling_price: number;
  margin_pct: number;
  stock_qty: number;
  age_days: number;
}

export interface Addon {
  id: string;
  name: string;
  category: string;
  cost_price: number;
  selling_price: number;
  margin_pct: number;
  stock_qty: number;
}

export interface PendingOrder {
  order_id: string;
  buyer: string;
  delivery_city: string;
  distance_km: number;
  items_summary: string;
  total_units: number;
  order_value: number;
  estimated_profit: number;
  truck_load_pct: number;
  dispatch_window: string;
}

export interface BundleItem {
  type: "plant" | "addon";
  id: string;
  name: string;
  category: string;
  sunlight?: string;
  qty: number;
  unit_price: number;
  subtotal: number;
  margin_pct: number;
}

export interface RecommendBundleResult {
  tool: "recommend_bundle";
  sunlight_matched: string;
  budget: number;
  items: BundleItem[];
  total_price: number;
  remaining_budget: number;
  vendor_cost: number;
  vendor_profit: number;
  blended_margin_pct: number;
  addon_count: number;
}

export interface GenerateB2bQuoteResult {
  tool: "generate_b2b_quote";
  plant: {
    id: string;
    name: string;
    category: string;
    sunlight: string;
  };
  requested_qty: number;
  live_stock_qty: number;
  fulfillable_now_qty: number;
  stock_shortage: boolean;
  shortfall_qty: number;
  restock_note: string;
  unit_price: number;
  gross_plant_total: number;
  discount_pct: number;
  discount_tier: string;
  discount_amount: number;
  net_plant_total: number;
  transport: {
    origin: string;
    destination: string;
    distance_km: number;
    transport_cost: number;
    estimated_transit_hrs: number;
  };
  grand_total: number;
  vendor_cost: number;
  vendor_profit: number;
  vendor_margin_pct: number;
}

export interface VendorProfitAlertsResult {
  tool: "get_vendor_profit_alerts";
  kpis: {
    sample_projected_profit: number;
    aging_stock_value: number;
    aging_stock_cost: number;
    truck_utilization_pct: number;
    consolidated_truck_utilization_pct: number;
  };
  flash_alert: {
    alert_id: string;
    type: "flash_sale";
    title: string;
    affected_count: number;
    aging_stock_value: number;
    aging_plants: Array<{
      id: string;
      name: string;
      age_days: number;
      stock_qty: number;
      stock_value: number;
    }>;
    suggested_combo: {
      name: string;
      contents: string;
      regular_price: number;
      flash_price: number;
      discount_pct: number;
      preserved_margin_pct: number;
      target_clear_revenue: number;
      projected_profit_lift: number;
    };
  };
  truck_alert: {
    alert_id: string;
    type: "shared_truck";
    title: string;
    city: string;
    order_ids: string[];
    orders: PendingOrder[];
    combined_load_pct: number;
    transport_savings: number;
    vizag_backhaul_note: string;
  };
  pending_orders: PendingOrder[];
}

export interface PlantInquiryResult {
  tool: "lookup_plant_variety";
  requested_label: string;
  requested_qty: number;
  requested_variant_note: string | null;
  exact_variant_in_stock: boolean;
  sourcing_eta: string;
  closest_match: {
    id: string;
    name: string;
    category: string;
    sunlight: string;
    selling_price: number;
    stock_qty: number;
    subtotal: number;
  };
  alternative_matches: Array<{
    id: string;
    name: string;
    category: string;
    sunlight: string;
    selling_price: number;
    stock_qty: number;
  }>;
}

export interface BrowseCategoryResult {
  tool: "browse_category";
  category_key: string;
  category_label: string;
  items: Array<{
    id: string;
    name: string;
    category: string;
    sunlight: string;
    selling_price: number;
    stock_qty: number;
  }>;
}

export interface PlantDoctorDiagnosisResult {
  tool: "diagnose_plant_photo";
  issue_title: string;
  severity: "Mild" | "Moderate" | "Needs Attention";
  cause_summary: string;
  care_steps: string[];
  diagnosis_source: "gemini" | "fallback";
  recommended_treatment: {
    id: string;
    name: string;
    category: string;
    selling_price: number;
    margin_pct: number;
    stock_qty: number;
    reason: string;
  };
}

export type ToolResult =
  | RecommendBundleResult
  | GenerateB2bQuoteResult
  | VendorProfitAlertsResult
  | PlantInquiryResult
  | BrowseCategoryResult
  | PlantDoctorDiagnosisResult;

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  imagePreview?: string;
  imageName?: string;
  toolResults?: ToolResult[];
  isError?: boolean;
}

export interface CartEntry {
  id: string;
  title: string;
  subtitle: string;
  amount: number;
  kind: "bundle" | "b2b_quote" | "item" | "pre_order";
}

export interface NurseryApiResponse {
  nursery: {
    name: string;
    location: string;
    phone: string;
  };
  plants: Plant[];
  addons: Addon[];
  pending_orders: PendingOrder[];
  vendor_summary: VendorProfitAlertsResult;
}
