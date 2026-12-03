"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Pencil,
  ReceiptText,
  Sparkles,
  Trash2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import {
  deleteExpenseAction,
  markTransferSettledAction,
  toggleSplitSettledAction,
} from "@/app/actions";
import { ScanExpenseModal } from "@/components/trip/scan-expense-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  buildWhatsAppSummary,
  calculateBalancesAndSettlements,
} from "@/lib/split-calculator";
import {
  SETTLEMENT_MARKER,
  type Expense,
  type SettlementTransfer,
  type Trip,
  type TripMember,
} from "@/lib/types";
import {
  cn,
  formatIDR,
  getInitials,
  getMemberColor,
} from "@/lib/utils";

interface PatunganTabProps {
  trip: Trip;
  members: TripMember[];
  expenses: Expense[];
  geminiConfigured: boolean;
  onEditMemberPayment: (member: TripMember) => void;
}

export function PatunganTab({
  trip,
  members,
  expenses,
  geminiConfigured,
  onEditMemberPayment,
}: PatunganTabProps) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(
    null
  );
  const [copiedWA, setCopiedWA] = useState(false);
  const [copiedRekKey, setCopiedRekKey] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const memberMap = useMemo(() => {
    const map = new Map<string, { member: TripMember; index: number }>();
    members.forEach((m, idx) => map.set(m.id, { member: m, index: idx }));
    return map;
  }, [members]);

  const { totalGroupSpending, regularExpenseCount, balances, transfers } =
    useMemo(
      () => calculateBalancesAndSettlements(members, expenses),
      [members, expenses]
    );

  const regularExpenses = useMemo(
    () => expenses.filter((e) => e.receipt_url !== SETTLEMENT_MARKER),
    [expenses]
  );

  const settlementLogs = useMemo(
    () => expenses.filter((e) => e.receipt_url === SETTLEMENT_MARKER),
    [expenses]
  );

  function openNewExpense() {
    setEditingExpense(null);
    setModalOpen(true);
  }

  function openEditExpense(expense: Expense) {
    setEditingExpense(expense);
    setModalOpen(true);
  }

  function getWhatsAppText() {
    const tripUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/trip/${trip.invite_code}`
        : "";
    return buildWhatsAppSummary({
      trip,
      totalGroupSpending,
      regularExpenseCount,
      balances,
      transfers,
      tripUrl,
    });
  }

  async function handleCopyWhatsApp() {
    const text = getWhatsAppText();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWA(true);
      toast.success("Ringkasan patungan tersalin! Siap paste ke grup WA.");
      setTimeout(() => setCopiedWA(false), 2500);
    } catch {
      toast.error("Gagal menyalin ke clipboard.");
    }
  }

  async function handleCopyPaymentInfo(key: string, info: string, name: string) {
    try {
      await navigator.clipboard.writeText(info);
      setCopiedRekKey(key);
      toast.success(`Info transfer ${name} tersalin!`);
      setTimeout(() => setCopiedRekKey(null), 2000);
    } catch {
      toast.error("Gagal menyalin nomor rekening.");
    }
  }

  function handleOpenWhatsApp() {
    const text = getWhatsAppText();
    window.open(
      `https://wa.me/?text=${encodeURIComponent(text)}`,
      "_blank",
      "noopener,noreferrer"
    );
  }

  function handleMarkTransferSettled(transfer: SettlementTransfer) {
    const key = `transfer-${transfer.fromMemberId}-${transfer.toMemberId}`;
    setBusyKey(key);
    startTransition(async () => {
      const res = await markTransferSettledAction({
        tripId: trip.id,
        inviteCode: trip.invite_code,
        fromMemberId: transfer.fromMemberId,
        toMemberId: transfer.toMemberId,
        fromName: transfer.fromName,
        toName: transfer.toName,
        amount: transfer.amount,
      });
      setBusyKey(null);
      if (!res.ok) {
        toast.error(res.error ?? "Gagal menandai lunas.");
        return;
      }
      toast.success(
        `Transfer ${transfer.fromName} → ${transfer.toName} ditandai lunas!`
      );
      router.refresh();
    });
  }

  function handleToggleSplitSettled(splitId: string, currentSettled: boolean) {
    setBusyKey(`split-${splitId}`);
    startTransition(async () => {
      const res = await toggleSplitSettledAction({
        splitId,
        isSettled: !currentSettled,
        inviteCode: trip.invite_code,
      });
      setBusyKey(null);
      if (!res.ok) {
        toast.error(res.error ?? "Gagal memperbarui status.");
        return;
      }
      toast.success(
        !currentSettled ? "Ditandai lunas!" : "Status lunas dibatalkan."
      );
      router.refresh();
    });
  }

  function handleDeleteExpense(expenseId: string, expenseTitle: string) {
    setBusyKey(`del-${expenseId}`);
    startTransition(async () => {
      const res = await deleteExpenseAction({
        expenseId,
        inviteCode: trip.invite_code,
      });
      setBusyKey(null);
      if (!res.ok) {
        toast.error(res.error ?? "Gagal menghapus pengeluaran.");
        return;
      }
      toast.success(`"${expenseTitle}" dihapus.`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {/* Primary Hero CTA: Scan Struk / Tambah Pengeluaran */}
      <button
        type="button"
        onClick={openNewExpense}
        className="group relative flex w-full items-center justify-between overflow-hidden rounded-2xl bg-gradient-to-r from-teal-600 to-emerald-600 p-4 text-left text-white shadow-lg shadow-teal-600/20 transition-all hover:from-teal-700 hover:to-emerald-700 active:scale-[0.99] cursor-pointer"
      >
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-xs">
            <Camera className="h-6 w-6 text-white" />
          </div>
          <div>
            <p className="flex items-center gap-1.5 text-base font-extrabold tracking-tight">
              Scan Struk / Tambah Pengeluaran
              <Sparkles className="h-4 w-4 text-amber-300" />
            </p>
            <p className="text-xs text-teal-50">
              AI baca menu, diskon &amp; pajak otomatis • Hitung per orang
            </p>
          </div>
        </div>
        <ArrowRight className="h-5 w-5 shrink-0 text-white/80 transition-transform group-hover:translate-x-0.5" />
      </button>

      {/* Group Total & Member Balances */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Total Pengeluaran Grup
              </p>
              <p className="mt-0.5 text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                {formatIDR(totalGroupSpending)}
              </p>
            </div>
            <Badge variant="secondary" className="h-7 px-3">
              <Wallet className="h-3.5 w-3.5 text-teal-600" />
              {regularExpenseCount} transaksi
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-2 border-t border-slate-100 pt-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500">
              Saldo Akhir per Anggota
            </p>
            <span className="text-[11px] text-slate-400">
              Tap anggota untuk isi rekening
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {balances.map((b, idx) => {
              const memberObj = memberMap.get(b.memberId)?.member;
              return (
                <div
                  key={b.memberId}
                  className="flex items-center justify-between gap-2 py-2.5 first:pt-1 last:pb-0"
                >
                  <button
                    type="button"
                    onClick={() => memberObj && onEditMemberPayment(memberObj)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer group"
                  >
                    <span
                      className={cn(
                        "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-bold",
                        getMemberColor(idx)
                      )}
                    >
                      {getInitials(b.displayName)}
                    </span>
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900 group-hover:text-teal-700">
                        <span className="truncate">{b.displayName}</span>
                        {b.paymentInfo && (
                          <CreditCard className="h-3.5 w-3.5 shrink-0 text-teal-600" />
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        Keluar {formatIDR(b.totalPaid)} • Porsi{" "}
                        {formatIDR(b.totalShare)}
                      </p>
                      {b.paymentInfo && (
                        <p className="truncate text-[11px] font-medium text-teal-700">
                          {b.paymentInfo}
                        </p>
                      )}
                    </div>
                  </button>
                  <div className="shrink-0 text-right">
                    {b.netBalance > 1 ? (
                      <Badge variant="success" className="tabular-nums">
                        +{formatIDR(b.netBalance)}
                      </Badge>
                    ) : b.netBalance < -1 ? (
                      <Badge variant="destructive" className="tabular-nums">
                        -{formatIDR(Math.abs(b.netBalance))}
                      </Badge>
                    ) : (
                      <Badge variant="secondary">Lunas</Badge>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Auto-Settlement Card (Greedy Debt Simplification + Bank Info + Copy to WA) */}
      <Card className="border-teal-200/80 bg-gradient-to-b from-white to-teal-50/30">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-teal-600" />
              Auto-Settlement (Transfer Ringkas)
            </CardTitle>
            {transfers.length > 0 && (
              <Badge variant="warning">{transfers.length} transfer</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {regularExpenseCount === 0 ? (
            <p className="rounded-xl bg-slate-50 px-4 py-4 text-center text-xs text-slate-500">
              Belum ada pengeluaran. Klik{" "}
              <strong>Scan Struk / Tambah Pengeluaran</strong> di atas untuk
              mulai mencatat patungan grup!
            </p>
          ) : transfers.length === 0 ? (
            <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-emerald-900">
              <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
              <div>
                <p className="text-sm font-bold">Semua Patungan Sudah Lunas!</p>
                <p className="text-xs text-emerald-700">
                  Tidak ada sisa utang-piutang antar anggota grup.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {transfers.map((t) => {
                const key = `transfer-${t.fromMemberId}-${t.toMemberId}`;
                const loading = busyKey === key;
                const recipientMember = memberMap.get(t.toMemberId)?.member;
                const rekCopied = copiedRekKey === key;

                return (
                  <div
                    key={key}
                    className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs"
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-sm text-slate-800">
                        <strong className="font-bold text-rose-700">
                          {t.fromName}
                        </strong>{" "}
                        transfer{" "}
                        <strong className="font-extrabold text-slate-900 tabular-nums">
                          {formatIDR(t.amount)}
                        </strong>{" "}
                        ke{" "}
                        <strong className="font-bold text-teal-700">
                          {t.toName}
                        </strong>
                      </p>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={loading}
                        onClick={() => handleMarkTransferSettled(t)}
                        className="shrink-0 border-teal-200 text-teal-700 hover:bg-teal-50"
                      >
                        {loading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5" />
                        )}
                        Tandai Lunas
                      </Button>
                    </div>

                    {/* Recipient bank / e-wallet bar */}
                    {t.toPaymentInfo ? (
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs">
                        <div className="flex min-w-0 items-center gap-1.5 text-slate-700">
                          <CreditCard className="h-3.5 w-3.5 shrink-0 text-teal-600" />
                          <span className="truncate font-semibold">
                            {t.toPaymentInfo}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyPaymentInfo(
                              key,
                              t.toPaymentInfo,
                              t.toName
                            )
                          }
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-teal-700 hover:bg-teal-50 cursor-pointer"
                        >
                          {rekCopied ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" />
                              Disalin
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Salin Rek
                            </>
                          )}
                        </button>
                      </div>
                    ) : (
                      recipientMember && (
                        <button
                          type="button"
                          onClick={() => onEditMemberPayment(recipientMember)}
                          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-400 transition-colors hover:text-teal-700 cursor-pointer"
                        >
                          <CreditCard className="h-3 w-3" />+ Isi no. rekening /
                          e-wallet {t.toName}
                        </button>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Copy / Share to WhatsApp */}
          {regularExpenseCount > 0 && (
            <div className="flex gap-2 pt-1">
              <Button
                variant="whatsapp"
                className="flex-1"
                onClick={handleCopyWhatsApp}
              >
                {copiedWA ? (
                  <>
                    <Check className="h-4 w-4" />
                    Tersalin untuk WhatsApp!
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    Salin Ringkasan ke WhatsApp
                  </>
                )}
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-11 w-11 shrink-0 border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                onClick={handleOpenWhatsApp}
                title="Buka langsung di WhatsApp"
                aria-label="Buka di WhatsApp"
              >
                <MessageCircle className="h-5 w-5" />
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Expense History */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Riwayat Pengeluaran ({regularExpenses.length})
          </h2>
        </div>

        {regularExpenses.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center space-y-2 py-10 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <ReceiptText className="h-6 w-6" />
              </div>
              <p className="text-sm font-bold text-slate-800">
                Belum ada transaksi tercatat
              </p>
              <p className="max-w-xs text-xs text-slate-500">
                Foto struk makan, tiket wisata, atau bensin — semua otomatis
                dibagi rapi.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {regularExpenses.map((expense) => {
              const payer = memberMap.get(expense.paid_by_member_id);
              const isExpanded = expandedId === expense.id;
              const unsettledOthers = (expense.splits ?? []).filter(
                (s) =>
                  s.member_id !== expense.paid_by_member_id && !s.is_settled
              );
              const allSettled = unsettledOthers.length === 0;

              return (
                <Card key={expense.id} className="overflow-hidden">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedId(isExpanded ? null : expense.id)
                    }
                    className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-slate-50/70 cursor-pointer"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {expense.title}
                        </p>
                        {allSettled && (
                          <Badge
                            variant="success"
                            className="px-2 py-0 text-[10px]"
                          >
                            Lunas
                          </Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <span>
                          Ditalangi{" "}
                          <strong className="text-slate-700">
                            {payer?.member.display_name ?? "Anggota"}
                          </strong>
                        </span>
                        <span>•</span>
                        <span>
                          {expense.split_mode === "by_item"
                            ? "Per Item"
                            : "Bagi Rata"}
                        </span>
                        {expense.discount_amount > 0 && (
                          <>
                            <span>•</span>
                            <span className="font-semibold text-emerald-600">
                              Diskon
                            </span>
                          </>
                        )}
                        {expense.receipt_url && (
                          <>
                            <span>•</span>
                            <span className="inline-flex items-center gap-0.5 text-teal-600">
                              <ImageIcon className="h-3 w-3" />
                              Struk
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <div className="text-right">
                        <p className="text-sm font-extrabold text-slate-900 tabular-nums">
                          {formatIDR(expense.total_amount)}
                        </p>
                        {(expense.tax_amount > 0 ||
                          expense.service_amount > 0) && (
                          <p className="text-[10px] text-slate-400">
                            incl. pajak/srv
                          </p>
                        )}
                      </div>
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-400" />
                      )}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="space-y-3 border-t border-slate-100 bg-slate-50/60 px-4 py-3.5">
                      {expense.receipt_url && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setReceiptPreviewUrl(expense.receipt_url)
                          }
                          className="w-full"
                        >
                          <ImageIcon className="h-3.5 w-3.5 text-teal-600" />
                          Lihat Foto Struk Asli
                        </Button>
                      )}

                      {/* Itemized breakdown */}
                      {((expense.items && expense.items.length > 0) ||
                        expense.discount_amount > 0 ||
                        expense.tax_amount > 0 ||
                        expense.service_amount > 0) && (
                        <div className="space-y-1.5 rounded-xl bg-white p-3 ring-1 ring-slate-200/70">
                          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                            Rincian Struk
                          </p>
                          {(expense.items ?? []).map((item) => (
                            <div
                              key={item.id}
                              className="flex items-start justify-between gap-2 text-xs"
                            >
                              <div className="text-slate-700">
                                <span className="font-semibold">
                                  {item.quantity}x
                                </span>{" "}
                                {item.item_name}
                              </div>
                              <span className="shrink-0 font-semibold text-slate-900 tabular-nums">
                                {formatIDR(item.total_price)}
                              </span>
                            </div>
                          ))}
                          {(expense.discount_amount > 0 ||
                            expense.tax_amount > 0 ||
                            expense.service_amount > 0) && (
                            <div className="mt-1.5 space-y-1 border-t border-slate-100 pt-1.5 text-[11px] text-slate-500">
                              {expense.discount_amount > 0 && (
                                <div className="flex justify-between font-semibold text-emerald-700">
                                  <span>Diskon / Voucher</span>
                                  <span className="tabular-nums">
                                    -{formatIDR(expense.discount_amount)}
                                  </span>
                                </div>
                              )}
                              {expense.tax_amount > 0 && (
                                <div className="flex justify-between">
                                  <span>Pajak (PB1/PPN)</span>
                                  <span className="tabular-nums">
                                    {formatIDR(expense.tax_amount)}
                                  </span>
                                </div>
                              )}
                              {expense.service_amount > 0 && (
                                <div className="flex justify-between">
                                  <span>Service Charge</span>
                                  <span className="tabular-nums">
                                    {formatIDR(expense.service_amount)}
                                  </span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Splits per member */}
                      <div className="space-y-1.5 rounded-xl bg-white p-3 ring-1 ring-slate-200/70">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                          Pembagian Patungan
                        </p>
                        {(expense.splits ?? []).map((split) => {
                          const info = memberMap.get(split.member_id);
                          const isPayer =
                            split.member_id === expense.paid_by_member_id;
                          const loading = busyKey === `split-${split.id}`;

                          return (
                            <div
                              key={split.id}
                              className="flex items-center justify-between py-1 text-xs"
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-slate-800">
                                  {info?.member.display_name ?? "Anggota"}
                                </span>
                                {isPayer && (
                                  <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-700">
                                    Penalang
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-slate-900 tabular-nums">
                                  {formatIDR(split.owed_amount)}
                                </span>
                                {!isPayer && (
                                  <button
                                    type="button"
                                    disabled={loading}
                                    onClick={() =>
                                      handleToggleSplitSettled(
                                        split.id,
                                        split.is_settled
                                      )
                                    }
                                    className={cn(
                                      "rounded-full border px-2 py-0.5 text-[10px] font-bold transition-colors cursor-pointer",
                                      split.is_settled
                                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                        : "border-slate-200 bg-slate-50 text-slate-600 hover:border-teal-300 hover:text-teal-700"
                                    )}
                                  >
                                    {loading
                                      ? "..."
                                      : split.is_settled
                                        ? "✓ Lunas"
                                        : "Tandai Lunas"}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openEditExpense(expense)}
                          className="text-slate-700"
                        >
                          <Pencil className="h-3.5 w-3.5 text-teal-600" />
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busyKey === `del-${expense.id}`}
                          onClick={() =>
                            handleDeleteExpense(expense.id, expense.title)
                          }
                          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Hapus
                        </Button>
                      </div>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Settlement Audit Log */}
      {settlementLogs.length > 0 && (
        <div className="space-y-2 pt-2">
          <p className="px-1 text-xs font-bold uppercase tracking-wide text-slate-400">
            Catatan Pelunasan ({settlementLogs.length})
          </p>
          <div className="space-y-1.5">
            {settlementLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between rounded-xl border border-emerald-200/70 bg-emerald-50/40 px-3.5 py-2 text-xs"
              >
                <div className="flex items-center gap-2 text-emerald-900">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span className="font-semibold">{log.title}</span>
                  <span className="font-bold tabular-nums">
                    ({formatIDR(log.total_amount)})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteExpense(log.id, log.title)}
                  className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                >
                  Batalkan
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Create / Edit Scan & Split Modal */}
      <ScanExpenseModal
        open={modalOpen}
        onOpenChange={(next) => {
          setModalOpen(next);
          if (!next) setEditingExpense(null);
        }}
        trip={trip}
        members={members}
        geminiConfigured={geminiConfigured}
        editingExpense={editingExpense}
      />

      {/* Receipt Image Lightbox */}
      <Dialog
        open={Boolean(receiptPreviewUrl)}
        onOpenChange={(o) => !o && setReceiptPreviewUrl(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Foto Struk Asli</DialogTitle>
          </DialogHeader>
          <div className="overflow-y-auto p-4 pb-safe">
            {receiptPreviewUrl && (
              <img
                src={receiptPreviewUrl}
                alt="Foto struk pengeluaran"
                className="mx-auto max-h-[70dvh] w-auto rounded-2xl border border-slate-200 object-contain"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
