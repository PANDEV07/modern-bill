import assert from "node:assert/strict";
import {
  buildWhatsAppSummary,
  calculateBalancesAndSettlements,
  calculateExpenseSplits,
  simplifyDebtsGreedy,
} from "../split-calculator";
import { SETTLEMENT_MARKER, type Expense, type TripMember } from "../types";

const members: TripMember[] = [
  {
    id: "m1",
    trip_id: "t1",
    display_name: "Budi",
    payment_info: "BCA 1234567890 a.n Budi",
    created_at: "",
  },
  {
    id: "m2",
    trip_id: "t1",
    display_name: "Rina",
    payment_info: "GoPay 08123456789",
    created_at: "",
  },
  {
    id: "m3",
    trip_id: "t1",
    display_name: "Andi",
    payment_info: "",
    created_at: "",
  },
];

// 1. Proportional discount + tax + service in by_item mode (including shared dish)
const byItemResult = calculateExpenseSplits({
  mode: "by_item",
  members,
  equalMemberIds: [],
  discountAmount: 40000, // 20% voucher off 200k
  taxAmount: 20000,
  serviceAmount: 10000,
  items: [
    {
      id: "i1",
      item_name: "Nasi Goreng Spesial",
      quantity: 1,
      unit_price: 100000,
      assigned_member_ids: ["m1"], // Budi: 100k (50%)
    },
    {
      id: "i2",
      item_name: "Es Kopi & Snack Sharing",
      quantity: 2,
      unit_price: 50000, // 100k total split between Rina & Andi => 50k each (25% each)
      assigned_member_ids: ["m2", "m3"],
    },
  ],
});

assert.equal(byItemResult.subtotal, 200000);
assert.equal(byItemResult.discountAmount, 40000);
assert.equal(byItemResult.grandTotal, 190000); // 200k - 40k + 20k + 10k
assert.equal(byItemResult.unassignedItemsCount, 0);

const budiSplit = byItemResult.breakdowns.find((b) => b.memberId === "m1")!;
const rinaSplit = byItemResult.breakdowns.find((b) => b.memberId === "m2")!;
const andiSplit = byItemResult.breakdowns.find((b) => b.memberId === "m3")!;

// Budi: 100k - 20k disc + 10k tax + 5k srv = 95k
assert.equal(budiSplit.discountShare, 20000);
assert.equal(budiSplit.totalOwed, 95000);
assert.equal(rinaSplit.discountShare, 10000);
assert.equal(rinaSplit.totalOwed, 47500);
assert.equal(andiSplit.totalOwed, 47500);
assert.equal(
  byItemResult.breakdowns.reduce((s, b) => s + b.totalOwed, 0),
  190000
);

// 2. Equal split with discount + indivisible Rupiah rounding
const equalResult = calculateExpenseSplits({
  mode: "equal",
  members,
  equalMemberIds: ["m1", "m2", "m3"],
  items: [],
  manualSubtotal: 120000,
  discountAmount: 20000, // net 100.000 / 3
  taxAmount: 0,
  serviceAmount: 0,
});
assert.equal(equalResult.grandTotal, 100000);
assert.equal(
  equalResult.breakdowns.reduce((s, b) => s + b.totalOwed, 0),
  100000
);

// 3. Greedy debt simplification (3-way chain + creditor payment_info attached)
const expenses: Expense[] = [
  {
    id: "e1",
    trip_id: "t1",
    paid_by_member_id: "m1", // Budi
    title: "Makan Siang",
    subtotal: 100000,
    discount_amount: 0,
    tax_amount: 0,
    service_amount: 0,
    total_amount: 100000,
    receipt_url: null,
    split_mode: "equal",
    created_at: "",
    splits: [
      { id: "s1", expense_id: "e1", member_id: "m1", owed_amount: 50000, is_settled: true },
      { id: "s2", expense_id: "e1", member_id: "m2", owed_amount: 50000, is_settled: false },
    ],
  },
  {
    id: "e2",
    trip_id: "t1",
    paid_by_member_id: "m2", // Rina
    title: "Kopi Sore",
    subtotal: 100000,
    discount_amount: 0,
    tax_amount: 0,
    service_amount: 0,
    total_amount: 100000,
    receipt_url: null,
    split_mode: "equal",
    created_at: "",
    splits: [
      { id: "s3", expense_id: "e2", member_id: "m2", owed_amount: 50000, is_settled: true },
      { id: "s4", expense_id: "e2", member_id: "m3", owed_amount: 50000, is_settled: false },
    ],
  },
];

const summary = calculateBalancesAndSettlements(members, expenses);
assert.equal(summary.totalGroupSpending, 200000);
assert.equal(summary.transfers.length, 1);
assert.equal(summary.transfers[0].fromMemberId, "m3"); // Andi
assert.equal(summary.transfers[0].toMemberId, "m1"); // Budi
assert.equal(summary.transfers[0].toPaymentInfo, "BCA 1234567890 a.n Budi");
assert.equal(summary.transfers[0].amount, 50000);

// 4. Settlement record does not inflate totalGroupSpending and zeros out balance
const withSettlement: Expense[] = [
  ...expenses,
  {
    id: "e3",
    trip_id: "t1",
    paid_by_member_id: "m3",
    title: "Pelunasan: Andi → Budi",
    subtotal: 50000,
    discount_amount: 0,
    tax_amount: 0,
    service_amount: 0,
    total_amount: 50000,
    receipt_url: SETTLEMENT_MARKER,
    split_mode: "equal",
    created_at: "",
    splits: [
      { id: "s5", expense_id: "e3", member_id: "m1", owed_amount: 50000, is_settled: false },
    ],
  },
];
const settledSummary = calculateBalancesAndSettlements(members, withSettlement);
assert.equal(settledSummary.totalGroupSpending, 200000);
assert.equal(settledSummary.transfers.length, 0);

// 5. WhatsApp text includes recipient payment_info
const wa = buildWhatsAppSummary({
  trip: {
    id: "t1",
    title: "Liburan Bali",
    destination: "Bali",
    start_date: "2026-12-10",
    end_date: "2026-12-12",
    invite_code: "BALI123",
    created_at: "",
  },
  totalGroupSpending: summary.totalGroupSpending,
  regularExpenseCount: summary.regularExpenseCount,
  balances: summary.balances,
  transfers: summary.transfers,
  tripUrl: "https://modern-bill.vercel.app/trip/BALI123",
});
assert.ok(wa.includes("Andi"));
assert.ok(wa.includes("Budi"));
assert.ok(wa.includes("Rp50.000"));
assert.ok(wa.includes("BCA 1234567890 a.n Budi"));

// 6. Direct greedy check
const transfers = simplifyDebtsGreedy([
  {
    memberId: "a",
    displayName: "A",
    paymentInfo: "",
    totalPaid: 0,
    totalShare: 85000,
    netBalance: -85000,
  },
  {
    memberId: "b",
    displayName: "B",
    paymentInfo: "DANA 0811111111",
    totalPaid: 85000,
    totalShare: 0,
    netBalance: 85000,
  },
]);
assert.equal(transfers.length, 1);
assert.equal(transfers[0].amount, 85000);
assert.equal(transfers[0].toPaymentInfo, "DANA 0811111111");

console.log("✅ Semua unit test split-calculator (diskon proporsional + rekening WA + greedy settlement) LULUS!");
