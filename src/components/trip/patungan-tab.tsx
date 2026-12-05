"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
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
  Trash2,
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
import { cn, formatIDR, getInitials, getMemberColor } from "@/lib/utils";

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
      toast.success("Ringkasan tersalin. Siap tempel ke grup WhatsApp.");
      setTimeout(() => setCopiedWA(false), 2500);
    } catch {
      toast.error("Gagal menyalin ke clipboard.");
    }
  }

  async function handleCopyPaymentInfo(
    key: string,
    info: string,
    name: string
  ) {
    try {
      await navigator.clipboard.writeText(info);
      setCopiedRekKey(key);
      toast.success(`Rekening ${name} tersalin.`);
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
    <div className="space-y-5">
      {/* Primary Action */}
      <Button
        type="button"
        size="lg"
        onClick={openNewExpense}
        className="w-full"
      >
        <Camera className="h-4 w-4" aria-hidden="true" />
        Scan struk / tambah pengeluaran
      </Button>

      {/* Group Ledger: Total & Member Balances */}
      <Card>
        <CardHeader className="pb-3.5">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted">
                Total pengeluaran grup
              </p>
              <p className="mt-1 font-display text-display font-bold tracking-tight text-ink tabular-nums">
                {formatIDR(totalGroupSpending)}
              </p>
            </div>
            <span className="rounded-pill border border-rule bg-paper-2 px-2.5 py-1 font-outlier text-xs font-medium text-ink-2">
              {regularExpenseCount} struk
            </span>
          </div>
        </CardHeader>

        <CardContent className="space-y-2 border-t border-dashed border-rule pt-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted">
              Saldo per anggota
            </p>
            <span className="text-xs text-muted">Tap untuk isi rekening</span>
          </div>
          <div className="divide-y divide-rule">
            {balances.map((b, idx) => {
              const memberObj = memberMap.get(b.memberId)?.member;
              return (
                <div
                  key={b.memberId}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-0"
                >
                  <button
                    type="button"
                    onClick={() => memberObj && onEditMemberPayment(memberObj)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left transition-opacity hover:opacity-80 cursor-pointer"
                  >
                    <span
                      className={cn(
                        "flex h-8 w-8 shrink-0 items-center justify-center rounded-pill border font-outlier text-xs font-medium",
                        getMemberColor(idx)
                      )}
                    >
                      {getInitials(b.displayName)}
                    </span>
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-sm font-medium text-ink">
                        <span className="truncate">{b.displayName}</span>
                        {b.paymentInfo && (
                          <CreditCard
                            className="h-3.5 w-3.5 shrink-0 text-accent"
                            aria-hidden="true"
                          />
                        )}
                      </p>
                      <p className="text-xs text-muted tabular-nums">
                        Talangin {formatIDR(b.totalPaid)}, porsi{" "}
                        {formatIDR(b.totalShare)}
                      </p>
                      {b.paymentInfo && (
                        <p className="truncate font-outlier text-xs text-accent-deep">
                          {b.paymentInfo}
                        </p>
                      )}
                    </div>
                  </button>
                  <div className="shrink-0 text-right">
                    {b.netBalance > 1 ? (
                      <Badge variant="success" className="font-outlier tabular-nums">
                        +{formatIDR(b.netBalance)}
                      </Badge>
                    ) : b.netBalance < -1 ? (
                      <Badge variant="secondary" className="font-outlier tabular-nums">
                        -{formatIDR(Math.abs(b.netBalance))}
                      </Badge>
                    ) : (
                      <Badge variant="outline">Lunas</Badge>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Auto-Settlement Receipt Stub */}
      <section className="dose-receipt-stub p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 pb-3">
          <h2 className="font-display text-section font-bold text-ink">
            Instruksi transfer
          </h2>
          {transfers.length > 0 && (
            <span className="rounded-pill bg-paper-3 px-2.5 py-0.5 font-outlier text-xs font-medium text-ink-2">
              {transfers.length} transfer
            </span>
          )}
        </div>

        <div className="space-y-3 border-t border-dashed border-rule pt-3">
          {regularExpenseCount === 0 ? (
            <p className="py-3 text-sm text-muted">
              Belum ada pengeluaran. Mulai dengan tombol Scan struk di atas
              untuk menghitung patungan otomatis.
            </p>
          ) : transfers.length === 0 ? (
            <div className="flex items-center gap-3 rounded-input border border-accent bg-accent-soft px-3.5 py-3 text-ink">
              <CheckCircle2
                className="h-5 w-5 shrink-0 text-accent-deep"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-medium">Semua patungan lunas</p>
                <p className="text-xs text-ink-2">
                  Tidak ada sisa transfer antar anggota grup.
                </p>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-rule">
              {transfers.map((t) => {
                const key = `transfer-${t.fromMemberId}-${t.toMemberId}`;
                const loading = busyKey === key;
                const recipientMember = memberMap.get(t.toMemberId)?.member;
                const rekCopied = copiedRekKey === key;

                return (
                  <div key={key} className="space-y-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm text-ink">
                        <span className="font-medium">{t.fromName}</span> ke{" "}
                        <span className="font-medium">{t.toName}</span>{" "}
                        <span className="font-outlier font-medium text-ink tabular-nums">
                          {formatIDR(t.amount)}
                        </span>
                      </p>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={loading}
                        onClick={() => handleMarkTransferSettled(t)}
                        className="shrink-0"
                      >
                        {loading ? (
                          <Loader2
                            className="h-3.5 w-3.5 motion-safe:animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        Tandai lunas
                      </Button>
                    </div>

                    {t.toPaymentInfo ? (
                      <div className="flex items-center justify-between gap-2 rounded-input bg-paper-2 px-3 py-2 text-xs">
                        <div className="flex min-w-0 items-center gap-1.5 text-ink-2">
                          <CreditCard
                            className="h-3.5 w-3.5 shrink-0 text-accent"
                            aria-hidden="true"
                          />
                          <span className="truncate font-outlier">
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
                          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-input border border-rule bg-paper px-2 py-1 text-xs font-medium text-ink transition-colors hover:bg-paper-3 cursor-pointer"
                        >
                          {rekCopied ? (
                            <>
                              <Check
                                className="h-3 w-3 text-accent"
                                aria-hidden="true"
                              />
                              Disalin
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" aria-hidden="true" />
                              Salin rek
                            </>
                          )}
                        </button>
                      </div>
                    ) : (
                      recipientMember && (
                        <button
                          type="button"
                          onClick={() => onEditMemberPayment(recipientMember)}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-muted transition-colors hover:text-accent cursor-pointer"
                        >
                          <CreditCard className="h-3 w-3" aria-hidden="true" />
                          Isi rekening {t.toName}
                        </button>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {regularExpenseCount > 0 && (
            <div className="flex gap-2 border-t border-dashed border-rule pt-3">
              <Button
                variant="outline"
                className="flex-1"
                onClick={handleCopyWhatsApp}
              >
                {copiedWA ? (
                  <>
                    <Check
                      className="h-4 w-4 text-accent"
                      aria-hidden="true"
                    />
                    Tersalin untuk WA
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    Salin ringkasan WA
                  </>
                )}
              </Button>
              <Button
                variant="default"
                size="icon"
                className="shrink-0"
                onClick={handleOpenWhatsApp}
                title="Buka di WhatsApp"
                aria-label="Buka di WhatsApp"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
      </section>

      {/* Expense History */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="font-display text-section font-bold text-ink">
            Riwayat pengeluaran ({regularExpenses.length})
          </h2>
        </div>

        {regularExpenses.length === 0 ? (
          <div className="dose-tray flex flex-col items-center justify-center space-y-2 px-5 py-9 text-center">
            <ReceiptText className="h-6 w-6 text-muted" aria-hidden="true" />
            <p className="text-sm font-medium text-ink">
              Belum ada transaksi tercatat
            </p>
            <p className="max-w-xs text-xs text-muted">
              Foto struk makan, tiket wisata, atau bensin agar patungan tercatat
              rapi.
            </p>
          </div>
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
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedId(isExpanded ? null : expense.id)
                    }
                    className="flex w-full items-center justify-between gap-3 whitespace-nowrap p-4 text-left transition-colors hover:bg-paper-2 cursor-pointer"
                  >
                    <div className="min-w-0 flex-1 space-y-1 whitespace-normal">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium text-ink">
                          {expense.title}
                        </p>
                        {allSettled && (
                          <Badge variant="success" className="px-2 py-0 text-[11px]">
                            Lunas
                          </Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                        <span>
                          Talangin{" "}
                          <span className="font-medium text-ink-2">
                            {payer?.member.display_name ?? "Anggota"}
                          </span>
                        </span>
                        <span>
                          {expense.split_mode === "by_item"
                            ? "Per item"
                            : "Bagi rata"}
                        </span>
                        {expense.discount_amount > 0 && (
                          <span className="text-accent-deep">Ada diskon</span>
                        )}
                        {expense.receipt_url && (
                          <span className="inline-flex items-center gap-0.5 text-accent-deep">
                            <ImageIcon className="h-3 w-3" aria-hidden="true" />
                            Struk
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <div className="text-right">
                        <p className="font-outlier text-sm font-medium text-ink tabular-nums">
                          {formatIDR(expense.total_amount)}
                        </p>
                        {(expense.tax_amount > 0 ||
                          expense.service_amount > 0) && (
                          <p className="text-[11px] text-muted">
                            termasuk pajak
                          </p>
                        )}
                      </div>
                      {isExpanded ? (
                        <ChevronUp
                          className="h-4 w-4 text-muted"
                          aria-hidden="true"
                        />
                      ) : (
                        <ChevronDown
                          className="h-4 w-4 text-muted"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="space-y-4 border-t border-dashed border-rule bg-paper-2 px-4 py-3.5">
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
                          <ImageIcon
                            className="h-3.5 w-3.5 text-accent"
                            aria-hidden="true"
                          />
                          Lihat foto struk asli
                        </Button>
                      )}

                      {/* Itemized breakdown (flat hairline rows, no nested card) */}
                      {((expense.items && expense.items.length > 0) ||
                        expense.discount_amount > 0 ||
                        expense.tax_amount > 0 ||
                        expense.service_amount > 0) && (
                        <div className="space-y-1.5">
                          <p className="text-xs font-medium text-muted">
                            Rincian struk
                          </p>
                          <div className="space-y-1">
                            {(expense.items ?? []).map((item) => (
                              <div
                                key={item.id}
                                className="flex items-start justify-between gap-2 text-xs"
                              >
                                <div className="text-ink-2">
                                  <span className="font-outlier font-medium text-ink">
                                    {item.quantity}x
                                  </span>{" "}
                                  {item.item_name}
                                </div>
                                <span className="shrink-0 font-outlier font-medium text-ink tabular-nums">
                                  {formatIDR(item.total_price)}
                                </span>
                              </div>
                            ))}
                          </div>
                          {(expense.discount_amount > 0 ||
                            expense.tax_amount > 0 ||
                            expense.service_amount > 0) && (
                            <div className="mt-1.5 space-y-1 border-t border-dashed border-rule pt-1.5 text-xs text-muted">
                              {expense.discount_amount > 0 && (
                                <div className="flex justify-between font-medium text-accent-deep">
                                  <span>Diskon / voucher</span>
                                  <span className="font-outlier tabular-nums">
                                    -{formatIDR(expense.discount_amount)}
                                  </span>
                                </div>
                              )}
                              {expense.tax_amount > 0 && (
                                <div className="flex justify-between">
                                  <span>Pajak (PB1/PPN)</span>
                                  <span className="font-outlier tabular-nums">
                                    {formatIDR(expense.tax_amount)}
                                  </span>
                                </div>
                              )}
                              {expense.service_amount > 0 && (
                                <div className="flex justify-between">
                                  <span>Service charge</span>
                                  <span className="font-outlier tabular-nums">
                                    {formatIDR(expense.service_amount)}
                                  </span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Splits per member */}
                      <div className="space-y-1.5 border-t border-dashed border-rule pt-3">
                        <p className="text-xs font-medium text-muted">
                          Pembagian patungan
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
                                <span className="font-medium text-ink">
                                  {info?.member.display_name ?? "Anggota"}
                                </span>
                                {isPayer && (
                                  <span className="rounded-pill bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-ink">
                                    Penalang
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="font-outlier font-medium text-ink tabular-nums">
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
                                      "whitespace-nowrap rounded-pill border px-2.5 py-0.5 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer",
                                      split.is_settled
                                        ? "border-accent bg-accent-soft text-ink"
                                        : "border-rule bg-paper text-ink-2 hover:border-accent"
                                    )}
                                  >
                                    {loading
                                      ? "…"
                                      : split.is_settled
                                        ? "Lunas"
                                        : "Tandai lunas"}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-end gap-2 border-t border-rule pt-3">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openEditExpense(expense)}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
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
                          className="text-error hover:text-error"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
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
      </section>

      {/* Settlement Audit Log */}
      {settlementLogs.length > 0 && (
        <section className="space-y-2 pt-1">
          <p className="px-1 text-xs font-medium text-muted">
            Catatan pelunasan ({settlementLogs.length})
          </p>
          <div className="divide-y divide-rule overflow-hidden rounded-card border border-rule bg-paper-2">
            {settlementLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2 text-ink">
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-accent"
                    aria-hidden="true"
                  />
                  <span className="truncate font-medium">{log.title}</span>
                  <span className="shrink-0 font-outlier tabular-nums">
                    {formatIDR(log.total_amount)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteExpense(log.id, log.title)}
                  className="shrink-0 whitespace-nowrap text-xs font-medium text-muted transition-colors hover:text-error cursor-pointer"
                >
                  Batalkan
                </button>
              </div>
            ))}
          </div>
        </section>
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
            <DialogTitle>Foto struk asli</DialogTitle>
          </DialogHeader>
          <div className="overflow-y-auto p-4 pb-safe">
            {receiptPreviewUrl && (
              <img
                src={receiptPreviewUrl}
                alt="Foto struk pengeluaran"
                className="mx-auto max-h-[70dvh] w-auto rounded-card border border-rule object-contain"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
