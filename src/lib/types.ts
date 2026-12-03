export type SplitMode = "equal" | "by_item";

export const SETTLEMENT_MARKER = "settlement://paid";

export interface Trip {
  id: string;
  title: string;
  destination: string;
  start_date: string;
  end_date: string;
  invite_code: string;
  created_at: string;
}

export interface TripMember {
  id: string;
  trip_id: string;
  display_name: string;
  payment_info: string;
  created_at: string;
}

export interface ExpenseItem {
  id: string;
  expense_id: string;
  item_name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  assigned_member_ids?: string[];
}

export interface ExpenseSplit {
  id: string;
  expense_id: string;
  member_id: string;
  owed_amount: number;
  is_settled: boolean;
}

export interface Expense {
  id: string;
  trip_id: string;
  paid_by_member_id: string;
  title: string;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  service_amount: number;
  total_amount: number;
  receipt_url: string | null;
  split_mode: SplitMode;
  created_at: string;
  items?: ExpenseItem[];
  splits?: ExpenseSplit[];
}

export interface ItineraryItem {
  id: string;
  trip_id: string;
  day_number: number;
  order_index: number;
  time_slot: string;
  place_name: string;
  notes: string;
}

export interface TripWorkspaceData {
  trip: Trip;
  members: TripMember[];
  expenses: Expense[];
  itinerary: ItineraryItem[];
  storageMode: "neon" | "local";
}

// AI Extraction Shapes
export interface ScannedReceiptItem {
  name: string;
  qty: number;
  price: number;
}

export interface ScannedReceiptResult {
  merchant_name: string;
  items: ScannedReceiptItem[];
  discount: number;
  tax: number;
  service_charge: number;
  total: number;
  receipt_url?: string | null;
  from_cache?: boolean;
}

export interface GeneratedItineraryEntry {
  day_number: number;
  order_index: number;
  time_slot: string;
  place_name: string;
  notes: string;
}

// Calculation Shapes
export interface DraftExpenseItem {
  id: string;
  item_name: string;
  quantity: number;
  unit_price: number;
  assigned_member_ids: string[];
}

export interface MemberSplitBreakdown {
  memberId: string;
  displayName: string;
  itemsSubtotal: number;
  discountShare: number;
  taxShare: number;
  serviceShare: number;
  totalOwed: number;
}

export interface MemberBalance {
  memberId: string;
  displayName: string;
  paymentInfo: string;
  totalPaid: number;
  totalShare: number;
  netBalance: number;
}

export interface SettlementTransfer {
  fromMemberId: string;
  fromName: string;
  toMemberId: string;
  toName: string;
  toPaymentInfo: string;
  amount: number;
}
