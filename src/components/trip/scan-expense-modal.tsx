"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Camera,
  Check,
  Image as ImageIcon,
  Loader2,
  PencilLine,
  Plus,
  ReceiptText,
  Sparkles,
  Tag,
  Trash2,
  Users,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import {
  saveExpenseAction,
  scanReceiptAction,
  updateExpenseAction,
} from "@/app/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  compressReceiptImage,
  formatFileSize,
} from "@/lib/image-compress";
import { calculateExpenseSplits } from "@/lib/split-calculator";
import type {
  DraftExpenseItem,
  Expense,
  SplitMode,
  Trip,
  TripMember,
} from "@/lib/types";
import { cn, formatIDR, getInitials, getMemberColor } from "@/lib/utils";

interface ScanExpenseModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trip: Trip;
  members: TripMember[];
  geminiConfigured: boolean;
  editingExpense?: Expense | null;
}

function createEmptyItem(defaultMemberIds: string[] = []): DraftExpenseItem {
  return {
    id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    item_name: "",
    quantity: 1,
    unit_price: 0,
    assigned_member_ids: defaultMemberIds,
  };
}

export function ScanExpenseModal({
  open,
  onOpenChange,
  trip,
  members,
  geminiConfigured,
  editingExpense = null,
}: ScanExpenseModalProps) {
  const router = useRouter();
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const isEditing = Boolean(editingExpense);

  const [step, setStep] = useState<"upload" | "confirm">("upload");
  const [isScanning, setIsScanning] = useState(false);
  const [scanStatusText, setScanStatusText] = useState("");
  const [scanErrorMessage, setScanErrorMessage] = useState<string | null>(null);
  const [isSaving, startSaveTransition] = useTransition();

  // Expense form state
  const [title, setTitle] = useState("");
  const [paidByMemberId, setPaidByMemberId] = useState(members[0]?.id ?? "");
  const [splitMode, setSplitMode] = useState<SplitMode>("by_item");
  const [items, setItems] = useState<DraftExpenseItem[]>([]);
  const [equalMemberIds, setEqualMemberIds] = useState<string[]>(() =>
    members.map((m) => m.id)
  );
  const [manualSubtotal, setManualSubtotal] = useState<number>(0);
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [taxAmount, setTaxAmount] = useState<number>(0);
  const [serviceAmount, setServiceAmount] = useState<number>(0);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [scannedByAI, setScannedByAI] = useState(false);

  // Sync form state whenever modal opens for create vs edit
  useEffect(() => {
    if (!open) return;

    if (editingExpense) {
      setStep("confirm");
      setIsScanning(false);
      setScanStatusText("");
      setTitle(editingExpense.title);
      setPaidByMemberId(editingExpense.paid_by_member_id);
      setSplitMode(editingExpense.split_mode);
      setDiscountAmount(editingExpense.discount_amount || 0);
      setTaxAmount(editingExpense.tax_amount || 0);
      setServiceAmount(editingExpense.service_amount || 0);
      setReceiptUrl(editingExpense.receipt_url);
      setLocalPreview(editingExpense.receipt_url);
      setScannedByAI(false);

      const splitMemberIds = (editingExpense.splits ?? []).map(
        (s) => s.member_id
      );
      setEqualMemberIds(
        splitMemberIds.length > 0 ? splitMemberIds : members.map((m) => m.id)
      );

      if (editingExpense.items && editingExpense.items.length > 0) {
        setItems(
          editingExpense.items.map((it) => ({
            id: it.id,
            item_name: it.item_name,
            quantity: it.quantity,
            unit_price: it.unit_price,
            assigned_member_ids:
              it.assigned_member_ids && it.assigned_member_ids.length > 0
                ? it.assigned_member_ids
                : splitMemberIds,
          }))
        );
        setManualSubtotal(0);
      } else {
        setItems([]);
        setManualSubtotal(editingExpense.subtotal || 0);
      }
    } else {
      setStep("upload");
      setIsScanning(false);
      setScanStatusText("");
      setScanErrorMessage(null);
      setTitle("");
      setPaidByMemberId(members[0]?.id ?? "");
      setSplitMode("by_item");
      setItems([]);
      setEqualMemberIds(members.map((m) => m.id));
      setManualSubtotal(0);
      setDiscountAmount(0);
      setTaxAmount(0);
      setServiceAmount(0);
      setReceiptUrl(null);
      setLocalPreview(null);
      setScannedByAI(false);
    }
  }, [open, editingExpense, members]);

  async function handleFileSelected(file: File | undefined) {
    if (!file) return;

    const previewUrl = URL.createObjectURL(file);
    setLocalPreview(previewUrl);
    setScanErrorMessage(null);
    setIsScanning(true);
    setScanStatusText("Mengompres foto struk agar proses scan lebih cepat...");

    try {
      const compressed = await compressReceiptImage(file);
      if (compressed.wasCompressed) {
        setScanStatusText(
          `Foto dikompres ${formatFileSize(compressed.originalSize)} → ${formatFileSize(compressed.compressedSize)} • AI Gemini membaca menu, diskon & pajak...`
        );
      } else {
        setScanStatusText(
          "AI Gemini sedang membaca menu, diskon, pajak & service charge..."
        );
      }

      const formData = new FormData();
      formData.append("file", compressed.file);
      formData.append("tripId", trip.id);

      const res = await scanReceiptAction(formData);

      if (!res.ok || !res.data) {
        const msg = res.error ?? "Gagal membaca struk dengan AI.";
        setScanErrorMessage(msg);
        toast.error(msg);
        setIsScanning(false);
        return;
      }

      const data = res.data;
      setTitle(data.merchant_name || "Struk Belanja");
      setDiscountAmount(data.discount || 0);
      setTaxAmount(data.tax || 0);
      setServiceAmount(data.service_charge || 0);
      setReceiptUrl(data.receipt_url ?? null);
      setScannedByAI(true);

      if (data.items.length > 0) {
        setSplitMode("by_item");
        setItems(
          data.items.map((it, idx) => ({
            id: `ai-${Date.now()}-${idx}`,
            item_name: it.name,
            quantity: it.qty || 1,
            unit_price: it.price || 0,
            assigned_member_ids: [],
          }))
        );
      } else {
        setSplitMode("equal");
        setManualSubtotal(
          Math.max(
            0,
            (data.total || 0) +
              (data.discount || 0) -
              (data.tax || 0) -
              (data.service_charge || 0)
          )
        );
        setItems([]);
      }

      toast.success(
        data.from_cache
          ? "Struk ini sudah pernah dibaca — hasil dimuat instan (0 kuota AI)!"
          : "Struk berhasil dibaca AI! Tinggal pilih siapa pesan apa."
      );
      setStep("confirm");
    } catch {
      const msg =
        "Gagal mengirim foto struk. Cek koneksi internet atau lanjut pakai Input Manual.";
      setScanErrorMessage(msg);
      toast.error(msg);
    } finally {
      setIsScanning(false);
      setScanStatusText("");
    }
  }

  function handleLoadSampleReceipt() {
    const first = members[0]?.id;
    const second = members[1]?.id ?? first;
    const third = members[2]?.id ?? first;
    const allIds = members.map((m) => m.id);

    setTitle("Bebek Tepi Sawah Ubud");
    setPaidByMemberId(first ?? "");
    setSplitMode("by_item");
    setItems([
      {
        id: "sample-1",
        item_name: "Crispy Duck Paket",
        quantity: 1,
        unit_price: 145000,
        assigned_member_ids: first ? [first] : [],
      },
      {
        id: "sample-2",
        item_name: "Nasi Campur Bali",
        quantity: 1,
        unit_price: 85000,
        assigned_member_ids: second ? [second] : [],
      },
      {
        id: "sample-3",
        item_name: "Sate Lilit Ikan (Sharing)",
        quantity: 1,
        unit_price: 70000,
        assigned_member_ids: allIds,
      },
      {
        id: "sample-4",
        item_name: "Es Kelapa Muda",
        quantity: 2,
        unit_price: 30000,
        assigned_member_ids: third
          ? ([second, third].filter(Boolean) as string[])
          : allIds,
      },
    ]);
    setDiscountAmount(25000); // Contoh promo / voucher
    setTaxAmount(33500);
    setServiceAmount(16750);
    setScannedByAI(true);
    setStep("confirm");
    toast.success("Contoh struk dimuat! Coba tap nama anggota di tiap menu.");
  }

  function handleStartManual() {
    setTitle("");
    setPaidByMemberId(members[0]?.id ?? "");
    setSplitMode("equal");
    setEqualMemberIds(members.map((m) => m.id));
    setItems([createEmptyItem(members.map((m) => m.id))]);
    setManualSubtotal(0);
    setDiscountAmount(0);
    setTaxAmount(0);
    setServiceAmount(0);
    setScannedByAI(false);
    setStep("confirm");
  }

  function toggleItemMember(itemId: string, memberId: string) {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const exists = item.assigned_member_ids.includes(memberId);
        return {
          ...item,
          assigned_member_ids: exists
            ? item.assigned_member_ids.filter((id) => id !== memberId)
            : [...item.assigned_member_ids, memberId],
        };
      })
    );
  }

  function toggleAllMembersForItem(itemId: string) {
    const allIds = members.map((m) => m.id);
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const allSelected =
          allIds.length > 0 &&
          allIds.every((id) => item.assigned_member_ids.includes(id));
        return {
          ...item,
          assigned_member_ids: allSelected ? [] : allIds,
        };
      })
    );
  }

  function updateItemField(
    itemId: string,
    field: "item_name" | "quantity" | "unit_price",
    value: string
  ) {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        if (field === "item_name") {
          return { ...item, item_name: value };
        }
        const parsed = Math.max(0, Number(value) || 0);
        return {
          ...item,
          [field]: field === "quantity" ? Math.max(1, parsed) : parsed,
        };
      })
    );
  }

  function removeItem(itemId: string) {
    setItems((prev) => prev.filter((item) => item.id !== itemId));
  }

  function toggleEqualMember(memberId: string) {
    setEqualMemberIds((prev) =>
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId]
    );
  }

  const calculation = useMemo(
    () =>
      calculateExpenseSplits({
        mode: splitMode,
        members,
        items,
        equalMemberIds,
        manualSubtotal,
        discountAmount,
        taxAmount,
        serviceAmount,
      }),
    [
      splitMode,
      members,
      items,
      equalMemberIds,
      manualSubtotal,
      discountAmount,
      taxAmount,
      serviceAmount,
    ]
  );

  function handleSave() {
    if (!title.trim()) {
      toast.error("Isi nama pengeluaran atau nama restoran.");
      return;
    }
    if (!paidByMemberId) {
      toast.error("Pilih siapa yang menalangi pembayaran.");
      return;
    }
    if (calculation.grandTotal <= 0) {
      toast.error("Total pengeluaran harus lebih dari Rp0.");
      return;
    }
    if (splitMode === "by_item" && calculation.unassignedItemsCount > 0) {
      toast.error(
        `Masih ada ${calculation.unassignedItemsCount} item yang belum dipilih pemesannya.`
      );
      return;
    }
    if (calculation.breakdowns.length === 0) {
      toast.error("Pilih minimal 1 anggota dalam pembagian patungan.");
      return;
    }

    const validItems = items
      .filter((it) => it.item_name.trim() && it.unit_price >= 0)
      .map((it) => ({
        item_name: it.item_name.trim(),
        quantity: it.quantity,
        unit_price: it.unit_price,
        total_price: it.quantity * it.unit_price,
        assigned_member_ids:
          splitMode === "by_item" ? it.assigned_member_ids : equalMemberIds,
      }));

    const payload = {
      tripId: trip.id,
      inviteCode: trip.invite_code,
      paidByMemberId,
      title: title.trim(),
      subtotal: calculation.subtotal,
      discountAmount: calculation.discountAmount,
      taxAmount: calculation.taxAmount,
      serviceAmount: calculation.serviceAmount,
      totalAmount: calculation.grandTotal,
      receiptUrl,
      splitMode,
      items: validItems,
      splits: calculation.breakdowns.map((b) => ({
        member_id: b.memberId,
        owed_amount: b.totalOwed,
      })),
    };

    startSaveTransition(async () => {
      const res = editingExpense
        ? await updateExpenseAction({
            ...payload,
            expenseId: editingExpense.id,
          })
        : await saveExpenseAction(payload);

      if (!res.ok) {
        toast.error(res.error ?? "Gagal menyimpan pengeluaran.");
        return;
      }

      toast.success(
        editingExpense
          ? "Pengeluaran berhasil diperbarui!"
          : "Pengeluaran berhasil disimpan & patungan terhitung!"
      );
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="p-0">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ReceiptText className="h-5 w-5 text-teal-600" />
            {isEditing
              ? "Edit Pengeluaran & Patungan"
              : step === "upload"
                ? "Scan Struk / Tambah Pengeluaran"
                : "Konfirmasi & Bagi Patungan"}
          </DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Ubah penalang, item, diskon, pajak, atau pemesan — saldo otomatis dihitung ulang."
              : step === "upload"
                ? "Foto struk otomatis dikompres & dibaca AI Gemini (menu, diskon, pajak, service)."
                : "Tap anggota per menu — diskon, pajak & service otomatis dibagi proporsional."}
          </DialogDescription>
        </DialogHeader>

        {step === "upload" && !isEditing ? (
          <div className="space-y-4 overflow-y-auto p-5 pb-safe">
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFileSelected(e.target.files?.[0])}
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFileSelected(e.target.files?.[0])}
            />

            {isScanning ? (
              <div className="flex flex-col items-center justify-center space-y-4 rounded-3xl border border-teal-200 bg-teal-50/50 px-6 py-10 text-center">
                {localPreview && (
                  <img
                    src={localPreview}
                    alt="Preview struk"
                    className="h-32 w-24 rounded-xl border border-teal-200 object-cover shadow-sm"
                  />
                )}
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-md">
                  <Loader2 className="h-6 w-6 animate-spin" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-900">
                    Memproses Foto Struk...
                  </p>
                  <p className="text-xs text-slate-600">
                    {scanStatusText ||
                      "AI Gemini sedang mengekstrak daftar menu, diskon, pajak & service."}
                  </p>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-teal-300 bg-teal-50/60 px-4 py-6 text-center transition-all hover:border-teal-500 hover:bg-teal-50 active:scale-[0.98] cursor-pointer"
                  >
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-sm">
                      <Camera className="h-6 w-6" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        Foto Kamera
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Auto-kompres cepat
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center transition-all hover:border-teal-400 hover:bg-teal-50/30 active:scale-[0.98] cursor-pointer"
                  >
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-800 text-white shadow-sm">
                      <ImageIcon className="h-6 w-6" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        Pilih Galeri
                      </p>
                      <p className="text-[11px] text-slate-500">
                        JPG, PNG, WEBP
                      </p>
                    </div>
                  </button>
                </div>

                {scanErrorMessage && (
                  <div className="space-y-2.5 rounded-2xl border border-rose-200 bg-rose-50/80 p-3.5 text-xs text-rose-900">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      <p className="leading-relaxed">{scanErrorMessage}</p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleStartManual}
                      className="w-full border-rose-200 bg-white text-rose-700 hover:bg-rose-50"
                    >
                      <PencilLine className="h-3.5 w-3.5" />
                      Lanjut Catat Manual (Tanpa Kuota AI)
                    </Button>
                  </div>
                )}

                {!geminiConfigured && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <span>
                      <strong>GEMINI_API_KEY</strong> belum diisi di{" "}
                      <code>.env.local</code>. Coba fitur split-bill per item &amp;
                      pajak proporsional dengan tombol contoh struk di bawah!
                    </span>
                  </div>
                )}

                <div className="relative py-1">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t border-slate-200" />
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-white px-3 font-semibold text-slate-400">
                      atau
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleStartManual}
                    className="w-full"
                  >
                    <PencilLine className="h-4 w-4 text-slate-600" />
                    Input Manual
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleLoadSampleReceipt}
                    className="w-full"
                  >
                    <Wand2 className="h-4 w-4 text-amber-600" />
                    Coba Contoh Struk
                  </Button>
                </div>
              </>
            )}
          </div>
        ) : (
          /* STEP 2: Confirmation / Edit & Split */
          <>
            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
              {/* AI / Receipt Banner */}
              {(scannedByAI || localPreview) && (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-teal-200 bg-teal-50/60 p-3">
                  <div className="flex items-center gap-2.5">
                    {localPreview ? (
                      <img
                        src={localPreview}
                        alt="Struk"
                        className="h-11 w-9 rounded-lg border border-teal-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600 text-white">
                        <Sparkles className="h-5 w-5" />
                      </div>
                    )}
                    <div>
                      <p className="text-xs font-bold text-teal-900">
                        {isEditing
                          ? "Foto Struk Terlampir"
                          : "Hasil Ekstrak Struk Siap Dicek"}
                      </p>
                      <p className="text-[11px] text-teal-700">
                        Semua angka tetap bisa Anda edit bila ada yang kurang tepat.
                      </p>
                    </div>
                  </div>
                  {!isEditing && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setStep("upload")}
                      className="shrink-0 text-teal-700"
                    >
                      Scan Ulang
                    </Button>
                  )}
                </div>
              )}

              {/* Title */}
              <div className="space-y-1.5">
                <Label htmlFor="exp-title">Nama Tempat / Pengeluaran</Label>
                <Input
                  id="exp-title"
                  placeholder="Contoh: Makan Malam Jimbaran / Sewa Mobil"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              {/* Paid By */}
              <div className="space-y-2">
                <Label>Siapa yang Menalangi (Bayar Dulu)?</Label>
                <div className="flex flex-wrap gap-2">
                  {members.map((member, idx) => {
                    const selected = paidByMemberId === member.id;
                    return (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => setPaidByMemberId(member.id)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer",
                          selected
                            ? "border-teal-600 bg-teal-600 text-white shadow-xs"
                            : "border-slate-200 bg-white text-slate-700 hover:border-teal-300"
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold",
                            selected
                              ? "bg-white/20 text-white"
                              : getMemberColor(idx)
                          )}
                        >
                          {getInitials(member.display_name)}
                        </span>
                        {member.display_name}
                        {selected && <Check className="h-3.5 w-3.5" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Split Mode Toggle */}
              <div className="space-y-2">
                <Label>Mode Pembagian</Label>
                <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSplitMode("by_item");
                      if (items.length === 0) {
                        setItems([createEmptyItem([])]);
                      }
                    }}
                    className={cn(
                      "rounded-xl px-3 py-2.5 text-xs font-bold transition-all cursor-pointer",
                      splitMode === "by_item"
                        ? "bg-white text-teal-700 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    )}
                  >
                    Per Item (Sesuai Pesanan)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitMode("equal")}
                    className={cn(
                      "rounded-xl px-3 py-2.5 text-xs font-bold transition-all cursor-pointer",
                      splitMode === "equal"
                        ? "bg-white text-teal-700 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    )}
                  >
                    Bagi Rata
                  </button>
                </div>
              </div>

              {/* Mode: BY ITEM */}
              {splitMode === "by_item" ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>Daftar Menu &amp; Pemesan ({items.length})</Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setItems((prev) => [...prev, createEmptyItem([])])
                      }
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Tambah Item
                    </Button>
                  </div>

                  {items.map((item) => {
                    const lineTotal = item.quantity * item.unit_price;
                    const unassigned = item.assigned_member_ids.length === 0;
                    const allSelected =
                      members.length > 0 &&
                      members.every((m) =>
                        item.assigned_member_ids.includes(m.id)
                      );

                    return (
                      <div
                        key={item.id}
                        className={cn(
                          "space-y-2.5 rounded-2xl border p-3.5 transition-colors",
                          unassigned
                            ? "border-amber-300 bg-amber-50/40"
                            : "border-slate-200 bg-white"
                        )}
                      >
                        <div className="flex items-start gap-2">
                          <Input
                            placeholder="Nama menu / item"
                            value={item.item_name}
                            onChange={(e) =>
                              updateItemField(
                                item.id,
                                "item_name",
                                e.target.value
                              )
                            }
                            className="h-9 flex-1 text-sm font-medium"
                          />
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            aria-label="Hapus item"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-12 items-center gap-2">
                          <div className="col-span-3">
                            <span className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                              Qty
                            </span>
                            <Input
                              type="number"
                              min={1}
                              value={item.quantity}
                              onChange={(e) =>
                                updateItemField(
                                  item.id,
                                  "quantity",
                                  e.target.value
                                )
                              }
                              className="h-9 px-2.5 text-center tabular-nums"
                            />
                          </div>
                          <div className="col-span-5">
                            <span className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                              Harga Satuan (Rp)
                            </span>
                            <Input
                              type="number"
                              min={0}
                              step={500}
                              value={item.unit_price || ""}
                              onChange={(e) =>
                                updateItemField(
                                  item.id,
                                  "unit_price",
                                  e.target.value
                                )
                              }
                              className="h-9 px-2.5 tabular-nums"
                              placeholder="0"
                            />
                          </div>
                          <div className="col-span-4 text-right">
                            <span className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                              Subtotal
                            </span>
                            <p className="py-1.5 text-sm font-bold text-slate-900 tabular-nums">
                              {formatIDR(lineTotal)}
                            </p>
                          </div>
                        </div>

                        <div className="space-y-1.5 border-t border-slate-100 pt-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-slate-500">
                              {unassigned
                                ? "⚠️ Tap siapa yang pesan item ini:"
                                : `Dipesan oleh (${item.assigned_member_ids.length} org):`}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleAllMembersForItem(item.id)}
                              className="text-[11px] font-bold text-teal-600 hover:underline cursor-pointer"
                            >
                              {allSelected ? "Kosongkan" : "Pilih Semua"}
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {members.map((member) => {
                              const active = item.assigned_member_ids.includes(
                                member.id
                              );
                              return (
                                <button
                                  key={member.id}
                                  type="button"
                                  onClick={() =>
                                    toggleItemMember(item.id, member.id)
                                  }
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition-all active:scale-95 cursor-pointer",
                                    active
                                      ? "border-teal-600 bg-teal-600 text-white"
                                      : "border-slate-200 bg-slate-50 text-slate-600 hover:border-teal-300"
                                  )}
                                >
                                  {active && <Check className="h-3 w-3" />}
                                  {member.display_name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                /* Mode: EQUAL */
                <div className="space-y-4">
                  {items.length === 0 ? (
                    <div className="space-y-1.5">
                      <Label htmlFor="manual-subtotal">
                        Subtotal / Nominal Pengeluaran (Rp)
                      </Label>
                      <Input
                        id="manual-subtotal"
                        type="number"
                        min={0}
                        step={1000}
                        placeholder="Contoh: 250000"
                        value={manualSubtotal || ""}
                        onChange={(e) =>
                          setManualSubtotal(
                            Math.max(0, Number(e.target.value) || 0)
                          )
                        }
                        className="text-base font-bold tabular-nums"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                      <span>
                        Subtotal dari {items.length} item struk:{" "}
                        <strong className="text-slate-900 tabular-nums">
                          {formatIDR(calculation.subtotal)}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setManualSubtotal(calculation.subtotal);
                          setItems([]);
                        }}
                        className="text-[11px] font-bold text-teal-600 hover:underline cursor-pointer"
                      >
                        Ubah Nominal
                      </button>
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5 text-teal-600" />
                        Ikut Patungan ({equalMemberIds.length}/{members.length})
                      </Label>
                      <button
                        type="button"
                        onClick={() =>
                          setEqualMemberIds(members.map((m) => m.id))
                        }
                        className="text-xs font-bold text-teal-600 hover:underline cursor-pointer"
                      >
                        Pilih Semua
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {members.map((member) => {
                        const active = equalMemberIds.includes(member.id);
                        return (
                          <button
                            key={member.id}
                            type="button"
                            onClick={() => toggleEqualMember(member.id)}
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer",
                              active
                                ? "border-teal-600 bg-teal-600 text-white"
                                : "border-slate-200 bg-white text-slate-600"
                            )}
                          >
                            {active && <Check className="h-3.5 w-3.5" />}
                            {member.display_name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Discount, Tax & Service Charge */}
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="space-y-1">
                  <Label
                    htmlFor="exp-discount"
                    className="flex items-center gap-1 text-emerald-700"
                  >
                    <Tag className="h-3 w-3" />
                    Diskon / Voucher / Promo (Rp)
                  </Label>
                  <Input
                    id="exp-discount"
                    type="number"
                    min={0}
                    step={500}
                    value={discountAmount || ""}
                    onChange={(e) =>
                      setDiscountAmount(Math.max(0, Number(e.target.value) || 0))
                    }
                    placeholder="0 (jika ada potongan)"
                    className="h-10 bg-white tabular-nums"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="exp-tax">Pajak / PB1 (Rp)</Label>
                    <Input
                      id="exp-tax"
                      type="number"
                      min={0}
                      step={500}
                      value={taxAmount || ""}
                      onChange={(e) =>
                        setTaxAmount(Math.max(0, Number(e.target.value) || 0))
                      }
                      placeholder="0"
                      className="h-10 bg-white tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="exp-service">Service Charge (Rp)</Label>
                    <Input
                      id="exp-service"
                      type="number"
                      min={0}
                      step={500}
                      value={serviceAmount || ""}
                      onChange={(e) =>
                        setServiceAmount(
                          Math.max(0, Number(e.target.value) || 0)
                        )
                      }
                      placeholder="0"
                      className="h-10 bg-white tabular-nums"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  Diskon, pajak &amp; service otomatis dibagi{" "}
                  <strong>proporsional</strong> mengikuti nominal pesanan
                  masing-masing.
                </p>
              </div>

              {/* Live Breakdown Preview */}
              <div className="space-y-2 rounded-2xl border border-teal-200/80 bg-teal-50/40 p-3.5">
                <div className="flex items-center justify-between border-b border-teal-200/60 pb-2">
                  <span className="text-xs font-bold text-teal-900">
                    Pratinjau Patungan
                  </span>
                  <Badge variant="default" className="tabular-nums">
                    Total {formatIDR(calculation.grandTotal)}
                  </Badge>
                </div>

                {calculation.breakdowns.length === 0 ? (
                  <p className="py-2 text-center text-xs text-slate-500">
                    {splitMode === "by_item"
                      ? "Tap nama anggota pada tiap item untuk melihat rincian patungan."
                      : "Masukkan nominal dan pilih anggota yang ikut patungan."}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {calculation.breakdowns.map((b) => {
                      const extra = b.taxShare + b.serviceShare;
                      return (
                        <div
                          key={b.memberId}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-slate-900">
                              {b.displayName}
                            </span>
                            {(b.discountShare > 0 || extra > 0) && (
                              <span className="ml-1.5 text-[11px] text-slate-500 tabular-nums">
                                ({formatIDR(b.itemsSubtotal)}
                                {b.discountShare > 0
                                  ? ` - disc ${formatIDR(b.discountShare)}`
                                  : ""}
                                {extra > 0
                                  ? ` + pjk/srv ${formatIDR(extra)}`
                                  : ""}
                                )
                              </span>
                            )}
                          </div>
                          <span className="shrink-0 font-extrabold text-teal-800 tabular-nums">
                            {formatIDR(b.totalOwed)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Sticky Bottom Bar */}
            <div className="border-t border-slate-200 bg-white px-5 py-3.5 pb-safe">
              <Button
                type="button"
                size="lg"
                className="w-full shadow-md shadow-teal-600/20"
                disabled={isSaving}
                onClick={handleSave}
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    {isEditing
                      ? "Menyimpan Perubahan..."
                      : "Menyimpan Pengeluaran..."}
                  </>
                ) : (
                  <>
                    <Check className="h-5 w-5" />
                    {isEditing
                      ? `Simpan Perubahan (${formatIDR(calculation.grandTotal)})`
                      : `Simpan Pengeluaran (${formatIDR(calculation.grandTotal)})`}
                  </>
                )}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
