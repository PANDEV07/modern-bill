"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CalendarRange,
  Check,
  Copy,
  CreditCard,
  Loader2,
  MapPin,
  ReceiptText,
  Share2,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import {
  addTripMemberAction,
  updateMemberPaymentInfoAction,
} from "@/app/actions";
import { PatunganTab } from "@/components/trip/patungan-tab";
import { ItineraryTab } from "@/components/trip/itinerary-tab";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { TripMember, TripWorkspaceData } from "@/lib/types";
import {
  cn,
  formatDateRange,
  getInitials,
  getMemberColor,
} from "@/lib/utils";

const RECENT_TRIPS_KEY = "bagijalan_recent_trips";
const QUICK_BANKS = [
  "BCA",
  "Mandiri",
  "BRI",
  "BNI",
  "SeaBank",
  "GoPay",
  "DANA",
  "OVO",
];

interface TripWorkspaceProps {
  workspace: TripWorkspaceData;
  geminiConfigured: boolean;
}

export function TripWorkspace({
  workspace,
  geminiConfigured,
}: TripWorkspaceProps) {
  const router = useRouter();
  const { trip, members, expenses, itinerary, storageMode } = workspace;

  const [copiedLink, setCopiedLink] = useState(false);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberPayment, setNewMemberPayment] = useState("");
  const [isPendingMember, startMemberTransition] = useTransition();

  const [editingPaymentMember, setEditingPaymentMember] =
    useState<TripMember | null>(null);
  const [paymentDraft, setPaymentDraft] = useState("");
  const [isSavingPayment, startPaymentTransition] = useTransition();

  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_TRIPS_KEY);
      const list = raw
        ? (JSON.parse(raw) as Array<{
            inviteCode: string;
            title: string;
            destination: string;
            visitedAt: string;
          }>)
        : [];
      const filtered = Array.isArray(list)
        ? list.filter((item) => item.inviteCode !== trip.invite_code)
        : [];
      const updated = [
        {
          inviteCode: trip.invite_code,
          title: trip.title,
          destination: trip.destination,
          visitedAt: new Date().toISOString(),
        },
        ...filtered,
      ].slice(0, 5);
      localStorage.setItem(RECENT_TRIPS_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
  }, [trip.invite_code, trip.title, trip.destination]);

  function getShareUrl() {
    if (typeof window === "undefined") return `/trip/${trip.invite_code}`;
    return `${window.location.origin}/trip/${trip.invite_code}`;
  }

  async function handleCopyInvite() {
    const url = getShareUrl();
    const message = `Gabung ruang trip ${trip.title} (${trip.destination}) untuk patungan dan jadwal:\n${url}`;
    try {
      await navigator.clipboard.writeText(message);
      setCopiedLink(true);
      toast.success("Tautan undangan tersalin.");
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error("Gagal menyalin tautan. Salin URL langsung dari browser.");
    }
  }

  function handleShareWhatsApp() {
    const url = getShareUrl();
    const message = `Gabung ruang trip ${trip.title} (${trip.destination}) untuk patungan dan jadwal:\n${url}`;
    window.open(
      `https://wa.me/?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer"
    );
  }

  function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    const name = newMemberName.trim();
    if (!name) return;

    startMemberTransition(async () => {
      const res = await addTripMemberAction({
        tripId: trip.id,
        inviteCode: trip.invite_code,
        displayName: name,
        paymentInfo: newMemberPayment.trim(),
      });

      if (!res.ok) {
        toast.error(res.error ?? "Gagal menambah anggota.");
        return;
      }

      setNewMemberName("");
      setNewMemberPayment("");
      setAddMemberOpen(false);
      router.refresh();
    });
  }

  function openPaymentEditor(member: TripMember) {
    setEditingPaymentMember(member);
    setPaymentDraft(member.payment_info ?? "");
  }

  function handleSavePaymentInfo(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPaymentMember) return;

    startPaymentTransition(async () => {
      const res = await updateMemberPaymentInfoAction({
        memberId: editingPaymentMember.id,
        inviteCode: trip.invite_code,
        paymentInfo: paymentDraft.trim(),
      });

      if (!res.ok) {
        toast.error(res.error ?? "Gagal menyimpan info rekening.");
        return;
      }

      setEditingPaymentMember(null);
      router.refresh();
    });
  }

  function applyQuickBank(bank: string, target: "edit" | "new") {
    const current = target === "edit" ? paymentDraft : newMemberPayment;
    const trimmed = current.trim();
    const next = trimmed
      ? `${bank} ${trimmed.replace(/^[A-Za-z]+\s+/, "")}`
      : `${bank} `;
    if (target === "edit") {
      setPaymentDraft(next);
    } else {
      setNewMemberPayment(next);
    }
  }

  return (
    <div className="min-h-dvh bg-paper pb-16">
      {/* Top Sticky Bar */}
      <header className="sticky top-0 z-30 border-b border-rule bg-paper">
        <div className="mx-auto max-w-lg px-4 py-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-start gap-2.5">
              <Link
                href="/"
                className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-input border border-rule bg-paper-2 text-ink-2 transition-colors hover:bg-paper-3 hover:text-ink"
                aria-label="Kembali ke beranda"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </Link>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="truncate font-display text-lg font-bold tracking-tight text-ink">
                    {trip.title}
                  </h1>
                  {storageMode === "local" && (
                    <span className="shrink-0 rounded-input border border-rule bg-paper-3 px-1.5 py-0.5 text-[11px] font-medium text-ink-2">
                      Lokal
                    </span>
                  )}
                </div>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                  <MapPin
                    className="h-3 w-3 shrink-0 text-accent"
                    aria-hidden="true"
                  />
                  <span className="truncate">{trip.destination}</span>
                  <span aria-hidden="true">,</span>
                  <span className="shrink-0 font-outlier">
                    {formatDateRange(trip.start_date, trip.end_date)}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={handleCopyInvite}
                className="h-9 px-2.5"
                title="Salin tautan undangan"
              >
                {copiedLink ? (
                  <Check
                    className="h-3.5 w-3.5 text-accent"
                    aria-hidden="true"
                  />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span className="font-outlier text-xs">{trip.invite_code}</span>
              </Button>
              <Button
                variant="default"
                size="icon"
                onClick={handleShareWhatsApp}
                className="h-9 w-9"
                title="Bagikan ke WhatsApp"
                aria-label="Bagikan ke WhatsApp"
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>

          {/* Members Strip */}
          <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {members.map((member, idx) => (
              <button
                key={member.id}
                type="button"
                disabled={isSavingPayment}
                onClick={() => openPaymentEditor(member)}
                title={
                  member.payment_info
                    ? `Rekening: ${member.payment_info} (klik untuk edit)`
                    : `Tambah info rekening atau e-wallet ${member.display_name}`
                }
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-pill border py-1 pl-1 pr-2.5 text-xs font-medium transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer",
                  getMemberColor(idx)
                )}
              >
                <span className="flex h-4 w-4 items-center justify-center rounded-pill bg-paper font-outlier text-[9px] font-medium text-ink">
                  {getInitials(member.display_name)}
                </span>
                {member.display_name}
                {member.payment_info && (
                  <CreditCard className="h-3 w-3 text-ink-2" aria-hidden="true" />
                )}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setAddMemberOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-pill border border-dashed border-muted bg-paper px-2.5 py-1 text-xs font-medium text-ink-2 transition-colors hover:border-accent hover:text-accent cursor-pointer"
            >
              <UserPlus className="h-3 w-3" aria-hidden="true" />
              Tambah
            </button>
          </div>
        </div>
      </header>

      {/* Main Content with 2 Primary Tabs */}
      <main className="mx-auto max-w-lg px-4 pt-4">
        <Tabs defaultValue="patungan" className="w-full">
          <TabsList className="sticky top-[112px] z-20">
            <TabsTrigger value="patungan">
              <ReceiptText className="h-4 w-4" aria-hidden="true" />
              Patungan
            </TabsTrigger>
            <TabsTrigger value="jadwal">
              <CalendarRange className="h-4 w-4" aria-hidden="true" />
              Jadwal
              {itinerary.length > 0 && (
                <span className="rounded-pill bg-accent-soft px-1.5 py-0.5 font-outlier text-[11px] font-medium text-ink">
                  {itinerary.length}
                </span>
              )}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="patungan">
            <PatunganTab
              trip={trip}
              members={members}
              expenses={expenses}
              geminiConfigured={geminiConfigured}
              onEditMemberPayment={openPaymentEditor}
            />
          </TabsContent>

          <TabsContent value="jadwal">
            <ItineraryTab
              trip={trip}
              itinerary={itinerary}
              geminiConfigured={geminiConfigured}
            />
          </TabsContent>
        </Tabs>
      </main>

      {/* Add Member Dialog */}
      <Dialog open={addMemberOpen} onOpenChange={setAddMemberOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah anggota grup</DialogTitle>
            <DialogDescription>
              Anggota baru tidak perlu akun, langsung bisa ikut dicatat di
              patungan.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddMember} className="space-y-4 p-5 pb-safe">
            <div className="space-y-1.5">
              <Label htmlFor="new-member-name">Nama anggota</Label>
              <Input
                id="new-member-name"
                placeholder="Nama teman (misal: Sinta)"
                value={newMemberName}
                onChange={(e) => setNewMemberName(e.target.value)}
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-member-payment">
                Info rekening atau e-wallet (opsional)
              </Label>
              <Input
                id="new-member-payment"
                placeholder="Contoh: BCA 1234567890 a.n Sinta"
                value={newMemberPayment}
                onChange={(e) => setNewMemberPayment(e.target.value)}
              />
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {QUICK_BANKS.map((bank) => (
                  <button
                    key={bank}
                    type="button"
                    onClick={() => applyQuickBank(bank, "new")}
                    className="rounded-pill border border-rule bg-paper-2 px-2.5 py-0.5 text-xs font-medium text-ink-2 transition-colors hover:border-accent hover:text-ink cursor-pointer"
                  >
                    {bank}
                  </button>
                ))}
              </div>
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={isPendingMember || !newMemberName.trim()}
            >
              {isPendingMember ? (
                <>
                  <Loader2
                    className="h-4 w-4 motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                  Menyimpan…
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  Tambahkan ke trip
                </>
              )}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Member Payment Info Dialog */}
      <Dialog
        open={Boolean(editingPaymentMember)}
        onOpenChange={(open) => !open && setEditingPaymentMember(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CreditCard
                className="h-5 w-5 text-accent"
                aria-hidden="true"
              />
              Info transfer {editingPaymentMember?.display_name}
            </DialogTitle>
            <DialogDescription>
              Nomor rekening atau e-wallet ini muncul di kartu transfer dan teks
              salin ke WhatsApp.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={handleSavePaymentInfo}
            className="space-y-4 p-5 pb-safe"
          >
            <div className="space-y-2">
              <Label htmlFor="edit-payment-info">
                Bank atau e-wallet dan nomor
              </Label>
              <Input
                id="edit-payment-info"
                placeholder="Contoh: BCA 1234567890 a.n Budi"
                value={paymentDraft}
                onChange={(e) => setPaymentDraft(e.target.value)}
                autoFocus
              />
              <div className="flex flex-wrap gap-1.5">
                {QUICK_BANKS.map((bank) => (
                  <button
                    key={bank}
                    type="button"
                    onClick={() => applyQuickBank(bank, "edit")}
                    className="rounded-pill border border-rule bg-paper-2 px-2.5 py-0.5 text-xs font-medium text-ink-2 transition-colors hover:border-accent hover:text-ink cursor-pointer"
                  >
                    {bank}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2">
              {editingPaymentMember?.payment_info && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPaymentDraft("")}
                  className="shrink-0"
                >
                  Kosongkan
                </Button>
              )}
              <Button
                type="submit"
                className="flex-1"
                disabled={isSavingPayment}
              >
                {isSavingPayment ? (
                  <>
                    <Loader2
                      className="h-4 w-4 motion-safe:animate-spin"
                      aria-hidden="true"
                    />
                    Menyimpan…
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    Simpan rekening
                  </>
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
