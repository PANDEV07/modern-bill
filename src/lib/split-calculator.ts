import {
  SETTLEMENT_MARKER,
  type DraftExpenseItem,
  type Expense,
  type MemberBalance,
  type MemberSplitBreakdown,
  type SettlementTransfer,
  type SplitMode,
  type Trip,
  type TripMember,
} from "@/lib/types";
import { formatDateRange, formatIDR } from "@/lib/utils";

/**
 * Largest-remainder rounding so integer Rupiah shares always sum to the exact target total.
 */
export function distributeWithRounding(
  rawValues: { key: string; value: number }[],
  targetTotal: number
): Map<string, number> {
  const result = new Map<string, number>();
  const roundedTarget = Math.max(0, Math.round(targetTotal));
  if (rawValues.length === 0) return result;

  const floors = rawValues.map((entry) => {
    const safe = Math.max(0, entry.value);
    const floored = Math.floor(safe);
    return {
      key: entry.key,
      floored,
      fraction: safe - floored,
    };
  });

  const floorSum = floors.reduce((acc, item) => acc + item.floored, 0);
  let remainder = roundedTarget - floorSum;

  const sorted = [...floors].sort((a, b) => b.fraction - a.fraction);

  for (const item of floors) {
    result.set(item.key, item.floored);
  }

  let idx = 0;
  while (remainder > 0 && idx < sorted.length) {
    const key = sorted[idx].key;
    result.set(key, (result.get(key) ?? 0) + 1);
    remainder -= 1;
    idx += 1;
  }

  let backIdx = sorted.length - 1;
  while (remainder < 0 && backIdx >= 0) {
    const key = sorted[backIdx].key;
    const current = result.get(key) ?? 0;
    if (current > 0) {
      result.set(key, current - 1);
      remainder += 1;
    }
    backIdx -= 1;
  }

  return result;
}

export interface CalculateSplitInput {
  mode: SplitMode;
  members: TripMember[];
  items: DraftExpenseItem[];
  equalMemberIds: string[];
  manualSubtotal?: number;
  discountAmount?: number;
  taxAmount: number;
  serviceAmount: number;
}

export interface CalculateSplitOutput {
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  serviceAmount: number;
  grandTotal: number;
  unassignedItemsCount: number;
  breakdowns: MemberSplitBreakdown[];
}

export function calculateExpenseSplits(
  input: CalculateSplitInput
): CalculateSplitOutput {
  const discountAmount = Math.max(0, Number(input.discountAmount) || 0);
  const taxAmount = Math.max(0, Number(input.taxAmount) || 0);
  const serviceAmount = Math.max(0, Number(input.serviceAmount) || 0);

  if (input.mode === "equal") {
    const activeMemberIds =
      input.equalMemberIds.length > 0
        ? input.equalMemberIds
        : input.members.map((m) => m.id);
    const activeMembers = input.members.filter((m) =>
      activeMemberIds.includes(m.id)
    );

    const itemsSum = input.items.reduce(
      (sum, item) =>
        sum + Math.max(0, item.quantity) * Math.max(0, item.unit_price),
      0
    );
    const subtotal =
      itemsSum > 0 ? itemsSum : Math.max(0, Number(input.manualSubtotal) || 0);
    const effectiveDiscount = Math.min(discountAmount, subtotal);
    const grandTotal = Math.max(
      0,
      subtotal - effectiveDiscount + taxAmount + serviceAmount
    );

    if (activeMembers.length === 0) {
      return {
        subtotal: Math.round(subtotal),
        discountAmount: Math.round(effectiveDiscount),
        taxAmount: Math.round(taxAmount),
        serviceAmount: Math.round(serviceAmount),
        grandTotal: Math.round(grandTotal),
        unassignedItemsCount: 0,
        breakdowns: [],
      };
    }

    const perSubtotal = subtotal / activeMembers.length;
    const perDiscount = effectiveDiscount / activeMembers.length;
    const perTax = taxAmount / activeMembers.length;
    const perService = serviceAmount / activeMembers.length;
    const perTotal = grandTotal / activeMembers.length;

    const roundedTotals = distributeWithRounding(
      activeMembers.map((m) => ({ key: m.id, value: perTotal })),
      grandTotal
    );

    const breakdowns: MemberSplitBreakdown[] = activeMembers.map((m) => ({
      memberId: m.id,
      displayName: m.display_name,
      itemsSubtotal: Math.round(perSubtotal),
      discountShare: Math.round(perDiscount),
      taxShare: Math.round(perTax),
      serviceShare: Math.round(perService),
      totalOwed: roundedTotals.get(m.id) ?? 0,
    }));

    return {
      subtotal: Math.round(subtotal),
      discountAmount: Math.round(effectiveDiscount),
      taxAmount: Math.round(taxAmount),
      serviceAmount: Math.round(serviceAmount),
      grandTotal: Math.round(grandTotal),
      unassignedItemsCount: 0,
      breakdowns,
    };
  }

  // Mode: by_item (proporsional diskon, pajak & service berdasarkan subtotal pesanan tiap orang)
  const rawItemTotals = new Map<string, number>();
  for (const m of input.members) {
    rawItemTotals.set(m.id, 0);
  }

  let totalItemsSubtotal = 0;
  let assignedSubtotal = 0;
  let unassignedItemsCount = 0;

  for (const item of input.items) {
    const lineTotal = Math.max(0, item.quantity) * Math.max(0, item.unit_price);
    totalItemsSubtotal += lineTotal;

    const validAssignees = item.assigned_member_ids.filter((id) =>
      rawItemTotals.has(id)
    );
    if (validAssignees.length === 0) {
      if (lineTotal > 0 || item.item_name.trim().length > 0) {
        unassignedItemsCount += 1;
      }
      continue;
    }

    assignedSubtotal += lineTotal;
    const sharePerPerson = lineTotal / validAssignees.length;
    for (const memberId of validAssignees) {
      rawItemTotals.set(
        memberId,
        (rawItemTotals.get(memberId) ?? 0) + sharePerPerson
      );
    }
  }

  const effectiveDiscount = Math.min(discountAmount, totalItemsSubtotal);
  const grandTotal = Math.max(
    0,
    totalItemsSubtotal - effectiveDiscount + taxAmount + serviceAmount
  );

  const activeMembers = input.members.filter(
    (m) => (rawItemTotals.get(m.id) ?? 0) > 0
  );

  if (activeMembers.length === 0 || assignedSubtotal <= 0) {
    return {
      subtotal: Math.round(totalItemsSubtotal),
      discountAmount: Math.round(effectiveDiscount),
      taxAmount: Math.round(taxAmount),
      serviceAmount: Math.round(serviceAmount),
      grandTotal: Math.round(grandTotal),
      unassignedItemsCount,
      breakdowns: [],
    };
  }

  const assignedDiscount = Math.min(effectiveDiscount, assignedSubtotal);

  const rawTotals = activeMembers.map((m) => {
    const memberSub = rawItemTotals.get(m.id) ?? 0;
    const ratio = memberSub / assignedSubtotal;
    const discountShare = ratio * assignedDiscount;
    const taxShare = ratio * taxAmount;
    const serviceShare = ratio * serviceAmount;
    return {
      member: m,
      memberSub,
      discountShare,
      taxShare,
      serviceShare,
      rawTotal: Math.max(0, memberSub - discountShare + taxShare + serviceShare),
    };
  });

  const targetAssignedTotal = Math.max(
    0,
    assignedSubtotal - assignedDiscount + taxAmount + serviceAmount
  );
  const roundedTotals = distributeWithRounding(
    rawTotals.map((r) => ({ key: r.member.id, value: r.rawTotal })),
    targetAssignedTotal
  );

  const breakdowns: MemberSplitBreakdown[] = rawTotals.map((r) => ({
    memberId: r.member.id,
    displayName: r.member.display_name,
    itemsSubtotal: Math.round(r.memberSub),
    discountShare: Math.round(r.discountShare),
    taxShare: Math.round(r.taxShare),
    serviceShare: Math.round(r.serviceShare),
    totalOwed: roundedTotals.get(r.member.id) ?? 0,
  }));

  return {
    subtotal: Math.round(totalItemsSubtotal),
    discountAmount: Math.round(effectiveDiscount),
    taxAmount: Math.round(taxAmount),
    serviceAmount: Math.round(serviceAmount),
    grandTotal: Math.round(grandTotal),
    unassignedItemsCount,
    breakdowns,
  };
}

export function calculateBalancesAndSettlements(
  members: TripMember[],
  expenses: Expense[]
): {
  totalGroupSpending: number;
  regularExpenseCount: number;
  balances: MemberBalance[];
  transfers: SettlementTransfer[];
} {
  const paidMap = new Map<string, number>();
  const shareMap = new Map<string, number>();
  const netMap = new Map<string, number>();

  for (const m of members) {
    paidMap.set(m.id, 0);
    shareMap.set(m.id, 0);
    netMap.set(m.id, 0);
  }

  let totalGroupSpending = 0;
  let regularExpenseCount = 0;

  for (const expense of expenses) {
    const isSettlement = expense.receipt_url === SETTLEMENT_MARKER;
    const amount = Number(expense.total_amount) || 0;

    if (!isSettlement) {
      totalGroupSpending += amount;
      regularExpenseCount += 1;
      paidMap.set(
        expense.paid_by_member_id,
        (paidMap.get(expense.paid_by_member_id) ?? 0) + amount
      );
    }

    const splits = expense.splits ?? [];
    for (const split of splits) {
      const owed = Number(split.owed_amount) || 0;

      if (!isSettlement) {
        shareMap.set(split.member_id, (shareMap.get(split.member_id) ?? 0) + owed);
      }

      if (!split.is_settled && split.member_id !== expense.paid_by_member_id) {
        netMap.set(
          expense.paid_by_member_id,
          (netMap.get(expense.paid_by_member_id) ?? 0) + owed
        );
        netMap.set(split.member_id, (netMap.get(split.member_id) ?? 0) - owed);
      }
    }
  }

  const balances: MemberBalance[] = members.map((m) => ({
    memberId: m.id,
    displayName: m.display_name,
    paymentInfo: m.payment_info ?? "",
    totalPaid: Math.round(paidMap.get(m.id) ?? 0),
    totalShare: Math.round(shareMap.get(m.id) ?? 0),
    netBalance: Math.round(netMap.get(m.id) ?? 0),
  }));

  const transfers = simplifyDebtsGreedy(balances);

  return {
    totalGroupSpending: Math.round(totalGroupSpending),
    regularExpenseCount,
    balances,
    transfers,
  };
}

export function simplifyDebtsGreedy(
  balances: MemberBalance[]
): SettlementTransfer[] {
  const debtors = balances
    .filter((b) => b.netBalance < -1)
    .map((b) => ({
      memberId: b.memberId,
      name: b.displayName,
      amount: Math.abs(Math.round(b.netBalance)),
    }))
    .sort((a, b) => b.amount - a.amount);

  const creditors = balances
    .filter((b) => b.netBalance > 1)
    .map((b) => ({
      memberId: b.memberId,
      name: b.displayName,
      paymentInfo: b.paymentInfo ?? "",
      amount: Math.round(b.netBalance),
    }))
    .sort((a, b) => b.amount - a.amount);

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const settledAmount = Math.min(debtor.amount, creditor.amount);

    if (settledAmount >= 1) {
      transfers.push({
        fromMemberId: debtor.memberId,
        fromName: debtor.name,
        toMemberId: creditor.memberId,
        toName: creditor.name,
        toPaymentInfo: creditor.paymentInfo,
        amount: settledAmount,
      });
    }

    debtor.amount -= settledAmount;
    creditor.amount -= settledAmount;

    if (debtor.amount <= 1) i += 1;
    if (creditor.amount <= 1) j += 1;
  }

  return transfers;
}

function toNiceCase(text: string): string {
  return text
    .trim()
    .split(/\s+/)
    .map((word) => {
      if (!word) return "";
      // Preserve intentional uppercase acronyms (e.g. KFC, BBQ, MRT)
      if (word.length <= 4 && word === word.toUpperCase() && /[A-Z]/.test(word)) {
        return word;
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

export function buildWhatsAppSummary(params: {
  trip: Trip;
  totalGroupSpending: number;
  regularExpenseCount: number;
  balances: MemberBalance[];
  transfers: SettlementTransfer[];
  tripUrl: string;
}): string {
  const {
    trip,
    totalGroupSpending,
    regularExpenseCount,
    balances,
    transfers,
    tripUrl,
  } = params;

  const tripTitle = toNiceCase(trip.title);
  const destination = toNiceCase(trip.destination);
  const dateLabel = formatDateRange(trip.start_date, trip.end_date);

  const lines: string[] = [
    `🧾 *SPLIT BILL — ${tripTitle}*`,
    `📍 ${destination} • ${dateLabel}`,
    `━━━━━━━━━━━━━━━━━━`,
    `💰 Total: *${formatIDR(totalGroupSpending)}* _(${regularExpenseCount} struk)_`,
    ``,
    `✨ *Jatah per Orang*`,
  ];

  for (const b of balances) {
    const name = toNiceCase(b.displayName);
    const paidNote =
      b.totalPaid > 0 ? ` _(nalangin ${formatIDR(b.totalPaid)})_` : "";
    lines.push(`• *${name}* — ${formatIDR(b.totalShare)}${paidNote}`);
  }

  lines.push(``);
  if (transfers.length === 0) {
    lines.push(`✅ *Semua udah lunas, beres!*`);
  } else {
    lines.push(`💸 *Yang Perlu Transfer*`);
    transfers.forEach((t) => {
      lines.push(
        `👉 *${toNiceCase(t.fromName)}* ➔ *${toNiceCase(t.toName)}* : *${formatIDR(t.amount)}*`
      );
      if (t.toPaymentInfo.trim()) {
        lines.push(`   💳 ${t.toPaymentInfo.trim()}`);
      }
    });
  }

  if (tripUrl) {
    lines.push(``);
    lines.push(`🔎 Detail struk & jadwal:`);
    lines.push(tripUrl);
  }

  return lines.join("\n");
}
