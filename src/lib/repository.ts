import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { deleteReceiptFromBlob, uploadReceiptToBlob } from "@/lib/blob";
import { getSql, isDatabaseConfigured } from "@/lib/db";
import { calculateBalancesAndSettlements } from "@/lib/split-calculator";
import {
  SETTLEMENT_MARKER,
  type Expense,
  type ExpenseItem,
  type ExpenseSplit,
  type GeneratedItineraryEntry,
  type ItineraryItem,
  type SplitMode,
  type Trip,
  type TripMember,
  type TripWorkspaceData,
} from "@/lib/types";
import { generateInviteCode } from "@/lib/utils";

// =============================================================================
// Row Normalizers (PostgreSQL DATE/TIMESTAMPTZ/NUMERIC -> plain JSON primitives)
// =============================================================================
function toDateOnly(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  const str = String(value ?? "");
  return str.length >= 10 ? str.slice(0, 10) : str;
}

function toIsoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? new Date().toISOString());
}

function toNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function mapTripRow(row: Record<string, unknown>): Trip {
  return {
    id: String(row.id),
    title: String(row.title),
    destination: String(row.destination),
    start_date: toDateOnly(row.start_date),
    end_date: toDateOnly(row.end_date),
    invite_code: String(row.invite_code),
    created_at: toIsoString(row.created_at),
  };
}

function mapMemberRow(row: Record<string, unknown>): TripMember {
  return {
    id: String(row.id),
    trip_id: String(row.trip_id),
    display_name: String(row.display_name),
    payment_info: String(row.payment_info ?? ""),
    created_at: toIsoString(row.created_at),
  };
}

function mapExpenseRow(row: Record<string, unknown>): Expense {
  return {
    id: String(row.id),
    trip_id: String(row.trip_id),
    paid_by_member_id: String(row.paid_by_member_id),
    title: String(row.title),
    subtotal: toNumber(row.subtotal),
    discount_amount: toNumber(row.discount_amount),
    tax_amount: toNumber(row.tax_amount),
    service_amount: toNumber(row.service_amount),
    total_amount: toNumber(row.total_amount),
    receipt_url: row.receipt_url ? String(row.receipt_url) : null,
    split_mode: row.split_mode === "by_item" ? "by_item" : "equal",
    created_at: toIsoString(row.created_at),
    items: [],
    splits: [],
  };
}

function mapExpenseItemRow(row: Record<string, unknown>): ExpenseItem {
  return {
    id: String(row.id),
    expense_id: String(row.expense_id),
    item_name: String(row.item_name),
    quantity: toNumber(row.quantity) || 1,
    unit_price: toNumber(row.unit_price),
    total_price: toNumber(row.total_price),
    assigned_member_ids: Array.isArray(row.assigned_member_ids)
      ? row.assigned_member_ids.map(String)
      : [],
  };
}

function mapExpenseSplitRow(row: Record<string, unknown>): ExpenseSplit {
  return {
    id: String(row.id),
    expense_id: String(row.expense_id),
    member_id: String(row.member_id),
    owed_amount: toNumber(row.owed_amount),
    is_settled: Boolean(row.is_settled),
  };
}

function mapItineraryRow(row: Record<string, unknown>): ItineraryItem {
  return {
    id: String(row.id),
    trip_id: String(row.trip_id),
    day_number: Math.max(1, Math.round(toNumber(row.day_number))),
    order_index: Math.max(0, Math.round(toNumber(row.order_index))),
    time_slot: String(row.time_slot ?? ""),
    place_name: String(row.place_name ?? ""),
    notes: String(row.notes ?? ""),
  };
}

// =============================================================================
// Local JSON Fallback Store (aktif otomatis jika DATABASE_URL belum diisi)
// =============================================================================
interface LocalStore {
  trips: Trip[];
  trip_members: TripMember[];
  expenses: Omit<Expense, "items" | "splits">[];
  expense_items: ExpenseItem[];
  expense_splits: ExpenseSplit[];
  itinerary_items: ItineraryItem[];
}

const LOCAL_STORE_PATH = path.join(process.cwd(), ".local-data", "store.json");

async function readLocalStore(): Promise<LocalStore> {
  try {
    const raw = await fs.readFile(LOCAL_STORE_PATH, "utf-8");
    return JSON.parse(raw) as LocalStore;
  } catch {
    return {
      trips: [],
      trip_members: [],
      expenses: [],
      expense_items: [],
      expense_splits: [],
      itinerary_items: [],
    };
  }
}

async function writeLocalStore(data: LocalStore): Promise<void> {
  await fs.mkdir(path.dirname(LOCAL_STORE_PATH), { recursive: true });
  await fs.writeFile(LOCAL_STORE_PATH, JSON.stringify(data, null, 2), "utf-8");
}

// =============================================================================
// Repository Functions (Neon Postgres Primary + Local JSON Fallback)
// =============================================================================

export async function createTrip(params: {
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
  memberNames: string[];
}): Promise<Trip> {
  const uniqueNames = Array.from(
    new Set(params.memberNames.map((n) => n.trim()).filter(Boolean))
  );

  if (!isDatabaseConfigured()) {
    const store = await readLocalStore();
    let inviteCode = generateInviteCode();
    while (store.trips.some((t) => t.invite_code === inviteCode)) {
      inviteCode = generateInviteCode();
    }

    const now = new Date().toISOString();
    const trip: Trip = {
      id: crypto.randomUUID(),
      title: params.title.trim(),
      destination: params.destination.trim(),
      start_date: params.startDate,
      end_date: params.endDate,
      invite_code: inviteCode,
      created_at: now,
    };

    store.trips.push(trip);
    for (const displayName of uniqueNames) {
      store.trip_members.push({
        id: crypto.randomUUID(),
        trip_id: trip.id,
        display_name: displayName,
        payment_info: "",
        created_at: now,
      });
    }

    await writeLocalStore(store);
    return trip;
  }

  const sql = getSql();
  let inviteCode = generateInviteCode();
  let trip: Trip | null = null;

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const rows = await sql`
        INSERT INTO trips (title, destination, start_date, end_date, invite_code)
        VALUES (${params.title.trim()}, ${params.destination.trim()}, ${params.startDate}, ${params.endDate}, ${inviteCode})
        RETURNING *
      `;
      if (rows[0]) {
        trip = mapTripRow(rows[0]);
        break;
      }
    } catch (err) {
      const pgCode = (err as { code?: string })?.code;
      if (pgCode === "23505") {
        inviteCode = generateInviteCode();
        continue;
      }
      throw new Error(
        `Gagal membuat trip di Neon Postgres: ${err instanceof Error ? err.message : "Unknown error"}`
      );
    }
  }

  if (!trip) {
    throw new Error("Gagal membuat kode undangan unik. Coba lagi.");
  }

  for (const displayName of uniqueNames) {
    await sql`
      INSERT INTO trip_members (trip_id, display_name)
      VALUES (${trip.id}, ${displayName})
    `;
  }

  return trip;
}

export async function getTripWorkspace(
  inviteCode: string
): Promise<TripWorkspaceData | null> {
  const normalizedCode = inviteCode.trim().toUpperCase();

  if (!isDatabaseConfigured()) {
    const store = await readLocalStore();
    const trip = store.trips.find(
      (t) => t.invite_code.toUpperCase() === normalizedCode
    );
    if (!trip) return null;

    const members = store.trip_members
      .filter((m) => m.trip_id === trip.id)
      .map((m) => ({ ...m, payment_info: m.payment_info ?? "" }))
      .sort((a, b) => a.created_at.localeCompare(b.created_at));

    const expenses: Expense[] = store.expenses
      .filter((e) => e.trip_id === trip.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((e) => ({
        ...e,
        discount_amount: e.discount_amount ?? 0,
        items: store.expense_items.filter((i) => i.expense_id === e.id),
        splits: store.expense_splits.filter((s) => s.expense_id === e.id),
      }));

    const itinerary = store.itinerary_items
      .filter((i) => i.trip_id === trip.id)
      .sort((a, b) =>
        a.day_number !== b.day_number
          ? a.day_number - b.day_number
          : a.order_index - b.order_index
      );

    return {
      trip,
      members,
      expenses,
      itinerary,
      storageMode: "local",
    };
  }

  const sql = getSql();
  const tripRows = await sql`
    SELECT * FROM trips WHERE UPPER(invite_code) = ${normalizedCode} LIMIT 1
  `;

  if (!tripRows[0]) return null;
  const trip = mapTripRow(tripRows[0]);

  const [memberRows, expenseRows, itineraryRows] = await Promise.all([
    sql`
      SELECT * FROM trip_members
      WHERE trip_id = ${trip.id}
      ORDER BY created_at ASC
    `,
    sql`
      SELECT * FROM expenses
      WHERE trip_id = ${trip.id}
      ORDER BY created_at DESC
    `,
    sql`
      SELECT * FROM itinerary_items
      WHERE trip_id = ${trip.id}
      ORDER BY day_number ASC, order_index ASC
    `,
  ]);

  const members = memberRows.map(mapMemberRow);
  const expenses = expenseRows.map(mapExpenseRow);
  const itinerary = itineraryRows.map(mapItineraryRow);

  if (expenses.length > 0) {
    const expenseIds = expenses.map((e) => e.id);
    const [itemRows, splitRows] = await Promise.all([
      sql`
        SELECT * FROM expense_items
        WHERE expense_id = ANY(${expenseIds}::uuid[])
      `,
      sql`
        SELECT * FROM expense_splits
        WHERE expense_id = ANY(${expenseIds}::uuid[])
      `,
    ]);

    const itemsByExpense = new Map<string, ExpenseItem[]>();
    for (const row of itemRows) {
      const item = mapExpenseItemRow(row);
      const list = itemsByExpense.get(item.expense_id) ?? [];
      list.push(item);
      itemsByExpense.set(item.expense_id, list);
    }

    const splitsByExpense = new Map<string, ExpenseSplit[]>();
    for (const row of splitRows) {
      const split = mapExpenseSplitRow(row);
      const list = splitsByExpense.get(split.expense_id) ?? [];
      list.push(split);
      splitsByExpense.set(split.expense_id, list);
    }

    for (const exp of expenses) {
      exp.items = itemsByExpense.get(exp.id) ?? [];
      exp.splits = splitsByExpense.get(exp.id) ?? [];
    }
  }

  return {
    trip,
    members,
    expenses,
    itinerary,
    storageMode: "neon",
  };
}

export async function addTripMember(
  tripId: string,
  displayName: string,
  paymentInfo = ""
): Promise<TripMember> {
  const cleanName = displayName.trim();
  const cleanPayment = paymentInfo.trim();
  if (!cleanName) {
    throw new Error("Nama anggota tidak boleh kosong.");
  }

  if (!isDatabaseConfigured()) {
    const store = await readLocalStore();
    const member: TripMember = {
      id: crypto.randomUUID(),
      trip_id: tripId,
      display_name: cleanName,
      payment_info: cleanPayment,
      created_at: new Date().toISOString(),
    };
    store.trip_members.push(member);
    await writeLocalStore(store);
    return member;
  }

  const sql = getSql();
  const rows = await sql`
    INSERT INTO trip_members (trip_id, display_name, payment_info)
    VALUES (${tripId}, ${cleanName}, ${cleanPayment})
    RETURNING *
  `;
  if (!rows[0]) {
    throw new Error("Gagal menambah anggota.");
  }
  return mapMemberRow(rows[0]);
}

export async function updateMemberPaymentInfo(
  memberId: string,
  paymentInfo: string
): Promise<void> {
  const cleanPayment = paymentInfo.trim();

  if (!isDatabaseConfigured()) {
    const store = await readLocalStore();
    const target = store.trip_members.find((m) => m.id === memberId);
    if (target) {
      target.payment_info = cleanPayment;
      await writeLocalStore(store);
    }
    return;
  }

  const sql = getSql();
  await sql`
    UPDATE trip_members
    SET payment_info = ${cleanPayment}
    WHERE id = ${memberId}
  `;
}

export async function uploadReceiptImage(params: {
  tripId: string;
  fileName: string;
  buffer: Buffer;
  mimeType: string;
}): Promise<string | null> {
  return uploadReceiptToBlob(params);
}

export interface ExpenseMutationInput {
  tripId: string;
  paidByMemberId: string;
  title: string;
  subtotal: number;
  discountAmount?: number;
  taxAmount: number;
  serviceAmount: number;
  totalAmount: number;
  receiptUrl: string | null;
  splitMode: SplitMode;
  items: {
    item_name: string;
    quantity: number;
    unit_price: number;
    total_price: number;
    assigned_member_ids?: string[];
  }[];
  splits: {
    member_id: string;
    owed_amount: number;
    is_settled?: boolean;
  }[];
}

export async function createExpense(
  params: ExpenseMutationInput
): Promise<Expense> {
  const discountAmount = Math.max(0, Math.round(params.discountAmount ?? 0));

  if (!isDatabaseConfigured()) {
    const store = await readLocalStore();
    const expenseId = crypto.randomUUID();
    const expenseRow = {
      id: expenseId,
      trip_id: params.tripId,
      paid_by_member_id: params.paidByMemberId,
      title: params.title.trim(),
      subtotal: Math.round(params.subtotal),
      discount_amount: discountAmount,
      tax_amount: Math.round(params.taxAmount),
      service_amount: Math.round(params.serviceAmount),
      total_amount: Math.round(params.totalAmount),
      receipt_url: params.receiptUrl,
      split_mode: params.splitMode,
      created_at: new Date().toISOString(),
    };

    const items: ExpenseItem[] = params.items.map((it) => ({
      id: crypto.randomUUID(),
      expense_id: expenseId,
      item_name: it.item_name.trim(),
      quantity: it.quantity,
      unit_price: Math.round(it.unit_price),
      total_price: Math.round(it.total_price),
      assigned_member_ids: it.assigned_member_ids ?? [],
    }));

    const splits: ExpenseSplit[] = params.splits.map((s) => ({
      id: crypto.randomUUID(),
      expense_id: expenseId,
      member_id: s.member_id,
      owed_amount: Math.round(s.owed_amount),
      is_settled: s.is_settled ?? s.member_id === params.paidByMemberId,
    }));

    store.expenses.push(expenseRow);
    store.expense_items.push(...items);
    store.expense_splits.push(...splits);
    await writeLocalStore(store);

    return { ...expenseRow, items, splits };
  }

  const sql = getSql();
  const expenseRows = await sql`
    INSERT INTO expenses (
      trip_id,
      paid_by_member_id,
      title,
      subtotal,
      discount_amount,
      tax_amount,
      service_amount,
      total_amount,
      receipt_url,
      split_mode
    )
    VALUES (
      ${params.tripId},
      ${params.paidByMemberId},
      ${params.title.trim()},
      ${Math.round(params.subtotal)},
      ${discountAmount},
      ${Math.round(params.taxAmount)},
      ${Math.round(params.serviceAmount)},
      ${Math.round(params.totalAmount)},
      ${params.receiptUrl},
      ${params.splitMode}
    )
    RETURNING *
  `;

  if (!expenseRows[0]) {
    throw new Error("Gagal menyimpan pengeluaran ke database.");
  }
  const expense = mapExpenseRow(expenseRows[0]);

  const savedItems: ExpenseItem[] = [];
  for (const it of params.items) {
    const assigned = it.assigned_member_ids ?? [];
    const rows = await sql`
      INSERT INTO expense_items (
        expense_id,
        item_name,
        quantity,
        unit_price,
        total_price,
        assigned_member_ids
      )
      VALUES (
        ${expense.id},
        ${it.item_name.trim()},
        ${it.quantity},
        ${Math.round(it.unit_price)},
        ${Math.round(it.total_price)},
        ${assigned}::uuid[]
      )
      RETURNING *
    `;
    if (rows[0]) savedItems.push(mapExpenseItemRow(rows[0]));
  }

  const savedSplits: ExpenseSplit[] = [];
  for (const s of params.splits) {
    const settled = s.is_settled ?? s.member_id === params.paidByMemberId;
    const rows = await sql`
      INSERT INTO expense_splits (expense_id, member_id, owed_amount, is_settled)
      VALUES (${expense.id}, ${s.member_id}, ${Math.round(s.owed_amount)}, ${settled})
      RETURNING *
    `;
    if (rows[0]) savedSplits.push(mapExpenseSplitRow(rows[0]));
  }

  return {
    ...expense,
    items: savedItems,
    splits: savedSplits,
  };
}

export async function updateExpense(
  expenseId: string,
  params: ExpenseMutationInput
): Promise<Expense> {
  const discountAmount = Math.max(0, Math.round(params.discountAmount ?? 0));

  if (!isDatabaseConfigured()) {
    const store = await readLocalStore();
    const existing = store.expenses.find((e) => e.id === expenseId);
    if (!existing) throw new Error("Pengeluaran tidak ditemukan.");

    const oldSplits = store.expense_splits.filter(
      (s) => s.expense_id === expenseId
    );
    const samePayer = existing.paid_by_member_id === params.paidByMemberId;
    const prevSettledMap = new Map(
      oldSplits.map((s) => [s.member_id, { owed: s.owed_amount, settled: s.is_settled }])
    );

    existing.paid_by_member_id = params.paidByMemberId;
    existing.title = params.title.trim();
    existing.subtotal = Math.round(params.subtotal);
    existing.discount_amount = discountAmount;
    existing.tax_amount = Math.round(params.taxAmount);
    existing.service_amount = Math.round(params.serviceAmount);
    existing.total_amount = Math.round(params.totalAmount);
    existing.receipt_url = params.receiptUrl;
    existing.split_mode = params.splitMode;

    store.expense_items = store.expense_items.filter(
      (i) => i.expense_id !== expenseId
    );
    store.expense_splits = store.expense_splits.filter(
      (s) => s.expense_id !== expenseId
    );

    const items: ExpenseItem[] = params.items.map((it) => ({
      id: crypto.randomUUID(),
      expense_id: expenseId,
      item_name: it.item_name.trim(),
      quantity: it.quantity,
      unit_price: Math.round(it.unit_price),
      total_price: Math.round(it.total_price),
      assigned_member_ids: it.assigned_member_ids ?? [],
    }));

    const splits: ExpenseSplit[] = params.splits.map((s) => {
      const owed = Math.round(s.owed_amount);
      const prev = prevSettledMap.get(s.member_id);
      const preserveSettled =
        samePayer && prev && prev.settled && Math.abs(prev.owed - owed) <= 1;
      return {
        id: crypto.randomUUID(),
        expense_id: expenseId,
        member_id: s.member_id,
        owed_amount: owed,
        is_settled:
          s.member_id === params.paidByMemberId || Boolean(preserveSettled),
      };
    });

    store.expense_items.push(...items);
    store.expense_splits.push(...splits);
    await writeLocalStore(store);

    return { ...existing, items, splits };
  }

  const sql = getSql();
  const [prevExpenseRows, prevSplitRows] = await Promise.all([
    sql`SELECT paid_by_member_id FROM expenses WHERE id = ${expenseId} LIMIT 1`,
    sql`SELECT member_id, owed_amount, is_settled FROM expense_splits WHERE expense_id = ${expenseId}`,
  ]);

  if (!prevExpenseRows[0]) {
    throw new Error("Pengeluaran tidak ditemukan.");
  }

  const samePayer =
    String(prevExpenseRows[0].paid_by_member_id) === params.paidByMemberId;
  const prevSettledMap = new Map(
    prevSplitRows.map((row) => [
      String(row.member_id),
      { owed: toNumber(row.owed_amount), settled: Boolean(row.is_settled) },
    ])
  );

  const updatedRows = await sql`
    UPDATE expenses
    SET
      paid_by_member_id = ${params.paidByMemberId},
      title = ${params.title.trim()},
      subtotal = ${Math.round(params.subtotal)},
      discount_amount = ${discountAmount},
      tax_amount = ${Math.round(params.taxAmount)},
      service_amount = ${Math.round(params.serviceAmount)},
      total_amount = ${Math.round(params.totalAmount)},
      receipt_url = ${params.receiptUrl},
      split_mode = ${params.splitMode}
    WHERE id = ${expenseId}
    RETURNING *
  `;

  if (!updatedRows[0]) {
    throw new Error("Gagal memperbarui pengeluaran.");
  }
  const expense = mapExpenseRow(updatedRows[0]);

  await Promise.all([
    sql`DELETE FROM expense_items WHERE expense_id = ${expenseId}`,
    sql`DELETE FROM expense_splits WHERE expense_id = ${expenseId}`,
  ]);

  const savedItems: ExpenseItem[] = [];
  for (const it of params.items) {
    const assigned = it.assigned_member_ids ?? [];
    const rows = await sql`
      INSERT INTO expense_items (
        expense_id,
        item_name,
        quantity,
        unit_price,
        total_price,
        assigned_member_ids
      )
      VALUES (
        ${expenseId},
        ${it.item_name.trim()},
        ${it.quantity},
        ${Math.round(it.unit_price)},
        ${Math.round(it.total_price)},
        ${assigned}::uuid[]
      )
      RETURNING *
    `;
    if (rows[0]) savedItems.push(mapExpenseItemRow(rows[0]));
  }

  const savedSplits: ExpenseSplit[] = [];
  for (const s of params.splits) {
    const owed = Math.round(s.owed_amount);
    const prev = prevSettledMap.get(s.member_id);
    const preserveSettled =
      samePayer && prev && prev.settled && Math.abs(prev.owed - owed) <= 1;
    const isSettled =
      s.member_id === params.paidByMemberId || Boolean(preserveSettled);
    const rows = await sql`
      INSERT INTO expense_splits (expense_id, member_id, owed_amount, is_settled)
      VALUES (${expenseId}, ${s.member_id}, ${owed}, ${isSettled})
      RETURNING *
    `;
    if (rows[0]) savedSplits.push(mapExpenseSplitRow(rows[0]));
  }

  return {
    ...expense,
    items: savedItems,
    splits: savedSplits,
  };
}

export async function deleteExpense(expenseId: string): Promise<void> {
  if (!isDatabaseConfigured()) {
    const store = await readLocalStore();
    const target = store.expenses.find((e) => e.id === expenseId);
    if (target?.receipt_url) {
      await deleteReceiptFromBlob(target.receipt_url);
    }
    store.expenses = store.expenses.filter((e) => e.id !== expenseId);
    store.expense_items = store.expense_items.filter(
      (i) => i.expense_id !== expenseId
    );
    store.expense_splits = store.expense_splits.filter(
      (s) => s.expense_id !== expenseId
    );
    await writeLocalStore(store);
    return;
  }

  const sql = getSql();
  const rows = await sql`
    DELETE FROM expenses
    WHERE id = ${expenseId}
    RETURNING receipt_url
  `;
  const receiptUrl = rows[0]?.receipt_url ? String(rows[0].receipt_url) : null;
  if (receiptUrl) {
    await deleteReceiptFromBlob(receiptUrl);
  }
}

export async function toggleSplitSettled(
  splitId: string,
  isSettled: boolean
): Promise<void> {
  if (!isDatabaseConfigured()) {
    const store = await readLocalStore();
    const target = store.expense_splits.find((s) => s.id === splitId);
    if (target) {
      target.is_settled = isSettled;
      await writeLocalStore(store);
    }
    return;
  }

  const sql = getSql();
  await sql`
    UPDATE expense_splits
    SET is_settled = ${isSettled}
    WHERE id = ${splitId}
  `;
}

export async function markTransferSettled(params: {
  tripId: string;
  inviteCode: string;
  fromMemberId: string;
  toMemberId: string;
  fromName: string;
  toName: string;
  amount: number;
}): Promise<void> {
  const workspace = await getTripWorkspace(params.inviteCode);
  if (!workspace) {
    throw new Error("Trip tidak ditemukan.");
  }

  const directSplits: ExpenseSplit[] = [];
  for (const exp of workspace.expenses) {
    if (exp.paid_by_member_id === params.toMemberId) {
      for (const sp of exp.splits ?? []) {
        if (sp.member_id === params.fromMemberId && !sp.is_settled) {
          directSplits.push(sp);
        }
      }
    }
  }

  const directSum = directSplits.reduce((s, sp) => s + Number(sp.owed_amount), 0);

  if (directSplits.length > 0 && Math.abs(directSum - params.amount) <= 2) {
    const splitIds = directSplits.map((s) => s.id);
    if (!isDatabaseConfigured()) {
      const store = await readLocalStore();
      const idSet = new Set(splitIds);
      for (const sp of store.expense_splits) {
        if (idSet.has(sp.id)) sp.is_settled = true;
      }
      await writeLocalStore(store);
      return;
    }

    const sql = getSql();
    await sql`
      UPDATE expense_splits
      SET is_settled = TRUE
      WHERE id = ANY(${splitIds}::uuid[])
    `;
    return;
  }

  await createExpense({
    tripId: params.tripId,
    paidByMemberId: params.fromMemberId,
    title: `Pelunasan: ${params.fromName} → ${params.toName}`,
    subtotal: params.amount,
    discountAmount: 0,
    taxAmount: 0,
    serviceAmount: 0,
    totalAmount: params.amount,
    receiptUrl: SETTLEMENT_MARKER,
    splitMode: "equal",
    items: [],
    splits: [
      {
        member_id: params.toMemberId,
        owed_amount: params.amount,
        is_settled: false,
      },
    ],
  });

  const updated = await getTripWorkspace(params.inviteCode);
  if (updated) {
    const { transfers } = calculateBalancesAndSettlements(
      updated.members,
      updated.expenses
    );
    if (transfers.length === 0) {
      const allUnsettledIds = updated.expenses.flatMap((e) =>
        (e.splits ?? []).filter((s) => !s.is_settled).map((s) => s.id)
      );
      if (allUnsettledIds.length > 0) {
        if (!isDatabaseConfigured()) {
          const store = await readLocalStore();
          const idSet = new Set(allUnsettledIds);
          for (const sp of store.expense_splits) {
            if (idSet.has(sp.id)) sp.is_settled = true;
          }
          await writeLocalStore(store);
        } else {
          const sql = getSql();
          await sql`
            UPDATE expense_splits
            SET is_settled = TRUE
            WHERE id = ANY(${allUnsettledIds}::uuid[])
          `;
        }
      }
    }
  }
}

// =============================================================================
// Itinerary Repository
// =============================================================================

export async function addItineraryItem(params: {
  tripId: string;
  dayNumber: number;
  timeSlot: string;
  placeName: string;
  notes: string;
}): Promise<ItineraryItem> {
  if (!isDatabaseConfigured()) {
    const store = await readLocalStore();
    const sameDay = store.itinerary_items.filter(
      (i) => i.trip_id === params.tripId && i.day_number === params.dayNumber
    );
    const nextOrder =
      sameDay.length > 0
        ? Math.max(...sameDay.map((i) => i.order_index)) + 1
        : 0;
    const item: ItineraryItem = {
      id: crypto.randomUUID(),
      trip_id: params.tripId,
      day_number: params.dayNumber,
      order_index: nextOrder,
      time_slot: params.timeSlot.trim(),
      place_name: params.placeName.trim(),
      notes: params.notes.trim(),
    };
    store.itinerary_items.push(item);
    await writeLocalStore(store);
    return item;
  }

  const sql = getSql();
  const existing = await sql`
    SELECT COALESCE(MAX(order_index), -1) AS max_order
    FROM itinerary_items
    WHERE trip_id = ${params.tripId} AND day_number = ${params.dayNumber}
  `;
  const nextOrder = toNumber(existing[0]?.max_order) + 1;

  const rows = await sql`
    INSERT INTO itinerary_items (trip_id, day_number, order_index, time_slot, place_name, notes)
    VALUES (
      ${params.tripId},
      ${params.dayNumber},
      ${nextOrder},
      ${params.timeSlot.trim()},
      ${params.placeName.trim()},
      ${params.notes.trim()}
    )
    RETURNING *
  `;
  if (!rows[0]) {
    throw new Error("Gagal menambah jadwal.");
  }
  return mapItineraryRow(rows[0]);
}

export async function deleteItineraryItem(itemId: string): Promise<void> {
  if (!isDatabaseConfigured()) {
    const store = await readLocalStore();
    store.itinerary_items = store.itinerary_items.filter((i) => i.id !== itemId);
    await writeLocalStore(store);
    return;
  }

  const sql = getSql();
  await sql`DELETE FROM itinerary_items WHERE id = ${itemId}`;
}

export async function saveGeneratedItinerary(params: {
  tripId: string;
  entries: GeneratedItineraryEntry[];
  replaceExisting: boolean;
}): Promise<ItineraryItem[]> {
  if (!isDatabaseConfigured()) {
    const store = await readLocalStore();
    if (params.replaceExisting) {
      store.itinerary_items = store.itinerary_items.filter(
        (i) => i.trip_id !== params.tripId
      );
    }
    const created: ItineraryItem[] = params.entries.map((entry) => ({
      id: crypto.randomUUID(),
      trip_id: params.tripId,
      day_number: entry.day_number,
      order_index: entry.order_index,
      time_slot: entry.time_slot,
      place_name: entry.place_name,
      notes: entry.notes,
    }));
    store.itinerary_items.push(...created);
    await writeLocalStore(store);
    return created;
  }

  const sql = getSql();
  if (params.replaceExisting) {
    await sql`DELETE FROM itinerary_items WHERE trip_id = ${params.tripId}`;
  }

  const created: ItineraryItem[] = [];
  for (const entry of params.entries) {
    const rows = await sql`
      INSERT INTO itinerary_items (trip_id, day_number, order_index, time_slot, place_name, notes)
      VALUES (
        ${params.tripId},
        ${entry.day_number},
        ${entry.order_index},
        ${entry.time_slot},
        ${entry.place_name},
        ${entry.notes}
      )
      RETURNING *
    `;
    if (rows[0]) created.push(mapItineraryRow(rows[0]));
  }
  return created;
}
