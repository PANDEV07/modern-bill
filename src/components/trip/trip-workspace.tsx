"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CalendarRange,
  Check,
  Copy,
  Loader2,
  MapPin,
  ReceiptText,
  Share2,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { addTripMemberAction } from "@/app/actions";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { TripWorkspaceData } from "@/lib/types";
import {
  cn,
  formatDateRange,
  getInitials,
  getMemberColor,
} from "@/lib/utils";

const RECENT_TRIPS_KEY = "bagijalan_recent_trips";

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
  const [isPendingMember, startMemberTransition] = useTransition();

  // Save to recent trips in localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_TRIPS_KEY);
      const list = raw ? (JSON.parse(raw) as Array<{ inviteCode: string; title: string; destination: string; visitedAt: string }>) : [];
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
    const message = `Yuk gabung ruang trip *${trip.title}* (${trip.destination}) buat catat patungan & jadwal bareng:\n${url}`;
    try {
      await navigator.clipboard.writeText(message);
      setCopiedLink(true);
      toast.success("Link undangan WA tersalin!");
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error("Gagal menyalin link. Salin URL langsung dari browser.");
    }
  }

  function handleShareWhatsApp() {
    const url = getShareUrl();
    const message = `Yuk gabung ruang trip *${trip.title}* (${trip.destination}) buat catat patungan & jadwal bareng:\n${url}`;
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
      });

      if (!res.ok) {
        toast.error(res.error ?? "Gagal menambah anggota.");
        return;
      }

      toast.success(`${name} ditambahkan ke grup!`);
      setNewMemberName("");
      setAddMemberOpen(false);
      router.refresh();
    });
  }

  return (
    <div className="min-h-dvh bg-slate-50 pb-16">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto max-w-lg px-4 py-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-start gap-2.5">
              <Link
                href="/"
                className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100"
                aria-label="Kembali ke beranda"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h1 className="truncate text-base font-extrabold tracking-tight text-slate-900">
                    {trip.title}
                  </h1>
                  {storageMode === "local" && (
                    <span className="shrink-0 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                      Lokal
                    </span>
                  )}
                </div>
                <p className="flex items-center gap-1.5 text-xs text-slate-500">
                  <MapPin className="h-3 w-3 shrink-0 text-teal-600" />
                  <span className="truncate">{trip.destination}</span>
                  <span>•</span>
                  <span className="shrink-0">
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
                title="Salin link undangan"
              >
                {copiedLink ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span className="font-mono text-xs">{trip.invite_code}</span>
              </Button>
              <Button
                variant="whatsapp"
                size="icon"
                onClick={handleShareWhatsApp}
                className="h-9 w-9 rounded-lg"
                title="Bagikan ke WhatsApp"
                aria-label="Bagikan ke WhatsApp"
              >
                <Share2 className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Members Strip */}
          <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {members.map((member, idx) => (
              <span
                key={member.id}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 rounded-full border py-0.5 pl-1 pr-2 text-[11px] font-semibold",
                  getMemberColor(idx)
                )}
              >
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/85 text-[9px] font-bold">
                  {getInitials(member.display_name)}
                </span>
                {member.display_name}
              </span>
            ))}
            <button
              type="button"
              onClick={() => setAddMemberOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed border-slate-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 transition-colors hover:border-teal-400 hover:text-teal-700 cursor-pointer"
            >
              <UserPlus className="h-3 w-3" />
              Tambah
            </button>
          </div>
        </div>
      </header>

      {/* Main Content with 2 Primary Tabs */}
      <main className="mx-auto max-w-lg px-4 pt-4">
        <Tabs defaultValue="patungan" className="w-full">
          <TabsList className="sticky top-[106px] z-20 shadow-xs">
            <TabsTrigger value="patungan">
              <ReceiptText className="h-4 w-4" />
              Patungan
            </TabsTrigger>
            <TabsTrigger value="jadwal">
              <CalendarRange className="h-4 w-4" />
              Jadwal
              {itinerary.length > 0 && (
                <span className="rounded-full bg-teal-100 px-1.5 py-0.2 text-[10px] font-bold text-teal-800">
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
            <DialogTitle>Tambah Anggota Grup</DialogTitle>
            <DialogDescription>
              Anggota baru tidak perlu bikin akun — langsung bisa ikut dicatat di
              patungan.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddMember} className="space-y-4 p-5 pb-safe">
            <Input
              placeholder="Nama teman (misal: Sinta)"
              value={newMemberName}
              onChange={(e) => setNewMemberName(e.target.value)}
              autoFocus
            />
            <Button
              type="submit"
              className="w-full"
              disabled={isPendingMember || !newMemberName.trim()}
            >
              {isPendingMember ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4" />
                  Tambahkan ke Trip
                </>
              )}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
