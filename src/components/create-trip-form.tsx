"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Calendar,
  Clock,
  KeyRound,
  Loader2,
  MapPin,
  Plus,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { createTripAction } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn, getInitials, getMemberColor } from "@/lib/utils";

interface RecentTrip {
  inviteCode: string;
  title: string;
  destination: string;
  visitedAt: string;
}

const RECENT_TRIPS_KEY = "bagijalan_recent_trips";

function getDefaultDates() {
  const today = new Date();
  const end = new Date();
  end.setDate(today.getDate() + 2);
  const toISO = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
      d.getDate()
    ).padStart(2, "0")}`;
  return { start: toISO(today), end: toISO(end) };
}

export function CreateTripForm() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const defaults = getDefaultDates();
  const [title, setTitle] = useState("");
  const [destination, setDestination] = useState("");
  const [startDate, setStartDate] = useState(defaults.start);
  const [endDate, setEndDate] = useState(defaults.end);
  const [memberInput, setMemberInput] = useState("");
  const [members, setMembers] = useState<string[]>(["Budi", "Rina", "Andi"]);
  const [joinCode, setJoinCode] = useState("");
  const [recentTrips, setRecentTrips] = useState<RecentTrip[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_TRIPS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as RecentTrip[];
        if (Array.isArray(parsed)) setRecentTrips(parsed.slice(0, 5));
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  function addMembersFromInput(rawValue = memberInput) {
    const parts = rawValue
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;

    setMembers((prev) => {
      const existingLower = new Set(prev.map((p) => p.toLowerCase()));
      const next = [...prev];
      for (const name of parts) {
        if (!existingLower.has(name.toLowerCase())) {
          next.push(name);
          existingLower.add(name.toLowerCase());
        }
      }
      return next;
    });
    setMemberInput("");
  }

  function removeMember(index: number) {
    setMembers((prev) => prev.filter((_, i) => i !== index));
  }

  function saveRecentTrip(item: RecentTrip) {
    try {
      const filtered = recentTrips.filter(
        (t) => t.inviteCode !== item.inviteCode
      );
      const updated = [item, ...filtered].slice(0, 5);
      localStorage.setItem(RECENT_TRIPS_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    // Also include any pending typed member name
    const finalMembers = [...members];
    if (memberInput.trim()) {
      const extras = memberInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      for (const extra of extras) {
        if (
          !finalMembers.some((m) => m.toLowerCase() === extra.toLowerCase())
        ) {
          finalMembers.push(extra);
        }
      }
    }

    if (!title.trim() || !destination.trim()) {
      toast.error("Isi nama trip dan destinasi terlebih dahulu.");
      return;
    }

    if (finalMembers.length < 2) {
      toast.error("Tambahkan minimal 2 nama anggota grup.");
      return;
    }

    startTransition(async () => {
      const res = await createTripAction({
        title: title.trim(),
        destination: destination.trim(),
        startDate,
        endDate,
        memberNames: finalMembers,
      });

      if (!res.ok || !res.data) {
        toast.error(res.error ?? "Gagal membuat trip.");
        return;
      }

      saveRecentTrip({
        inviteCode: res.data.inviteCode,
        title: res.data.title,
        destination: res.data.destination,
        visitedAt: new Date().toISOString(),
      });

      toast.success("Ruang trip berhasil dibuat!");
      router.push(`/trip/${res.data.inviteCode}`);
    });
  }

  function handleJoinTrip(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = joinCode
      .trim()
      .replace(/^.*\/trip\//i, "")
      .replace(/[^a-zA-Z0-9]/g, "")
      .toUpperCase();
    if (!cleaned) {
      toast.error("Masukkan kode trip atau tempel link undangan.");
      return;
    }
    router.push(`/trip/${cleaned}`);
  }

  return (
    <div className="space-y-5">
      <Card className="overflow-hidden border-slate-200/90 shadow-md shadow-slate-200/50">
        <CardHeader className="border-b border-slate-100 bg-white pb-4">
          <div className="flex items-center justify-between">
            <CardTitle className="text-lg">Buat Trip Baru</CardTitle>
            <span className="rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-700">
              Gratis • Tanpa Akun
            </span>
          </div>
        </CardHeader>

        <CardContent className="pt-5">
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Nama Trip */}
            <div className="space-y-1.5">
              <Label htmlFor="trip-title">Nama Trip</Label>
              <Input
                id="trip-title"
                placeholder="Contoh: Liburan Bali 3D2N"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            {/* Destinasi */}
            <div className="space-y-1.5">
              <Label htmlFor="trip-destination">Destinasi</Label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  id="trip-destination"
                  className="pl-10"
                  placeholder="Contoh: Bali, Bandung, Yogyakarta, Jepang"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  required
                />
              </div>
            </div>

            {/* Tanggal */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="trip-start">Mulai</Label>
                <div className="relative">
                  <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="trip-start"
                    type="date"
                    className="pl-9 text-xs sm:text-sm"
                    value={startDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setStartDate(val);
                      if (endDate < val) setEndDate(val);
                    }}
                    required
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="trip-end">Selesai</Label>
                <div className="relative">
                  <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="trip-end"
                    type="date"
                    min={startDate}
                    className="pl-9 text-xs sm:text-sm"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    required
                  />
                </div>
              </div>
            </div>

            {/* Anggota Grup */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="member-input" className="flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-teal-600" />
                  Anggota Grup ({members.length})
                </Label>
                <span className="text-[11px] text-slate-400">
                  Pisahkan koma atau tekan Enter
                </span>
              </div>

              <div className="flex gap-2">
                <Input
                  id="member-input"
                  placeholder="Tambah nama teman (misal: Dina, Farhan)"
                  value={memberInput}
                  onChange={(e) => setMemberInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addMembersFromInput();
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  className="h-11 w-11 shrink-0 rounded-xl"
                  onClick={() => addMembersFromInput()}
                  aria-label="Tambah anggota"
                >
                  <Plus className="h-5 w-5" />
                </Button>
              </div>

              {members.length > 0 ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  {members.map((name, idx) => (
                    <span
                      key={`${name}-${idx}`}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border py-1 pl-1.5 pr-2.5 text-xs font-semibold",
                        getMemberColor(idx)
                      )}
                    >
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/80 text-[10px] font-bold">
                        {getInitials(name)}
                      </span>
                      {name}
                      <button
                        type="button"
                        onClick={() => removeMember(idx)}
                        className="ml-0.5 rounded-full p-0.5 opacity-70 transition-opacity hover:bg-black/10 hover:opacity-100 cursor-pointer"
                        aria-label={`Hapus ${name}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  Belum ada anggota. Masukkan minimal 2 nama teman.
                </p>
              )}
            </div>

            <Button
              type="submit"
              size="lg"
              className="mt-2 w-full text-base shadow-md shadow-teal-600/20"
              disabled={isPending}
            >
              {isPending ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Membuat Ruang Trip...
                </>
              ) : (
                <>
                  <Sparkles className="h-5 w-5" />
                  Buat Ruang Trip &amp; Mulai Patungan
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Join Existing Trip */}
      <Card>
        <CardContent className="p-4">
          <form onSubmit={handleJoinTrip} className="space-y-2">
            <Label
              htmlFor="join-code"
              className="flex items-center gap-1.5 text-slate-600"
            >
              <KeyRound className="h-3.5 w-3.5 text-slate-500" />
              Sudah Punya Link / Kode Trip?
            </Label>
            <div className="flex gap-2">
              <Input
                id="join-code"
                placeholder="Masukkan kode (misal: BALI72X)"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                className="uppercase placeholder:normal-case"
              />
              <Button type="submit" variant="outline" className="shrink-0">
                Buka
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Recent Trips */}
      {recentTrips.length > 0 && (
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <Clock className="h-3.5 w-3.5" />
            Trip Terakhir Dibuka
          </p>
          <div className="space-y-2">
            {recentTrips.map((t) => (
              <button
                key={t.inviteCode}
                type="button"
                onClick={() => router.push(`/trip/${t.inviteCode}`)}
                className="flex w-full items-center justify-between rounded-2xl border border-slate-200/80 bg-white px-4 py-3 text-left transition-all hover:border-teal-300 hover:bg-teal-50/30 cursor-pointer"
              >
                <div>
                  <p className="text-sm font-bold text-slate-900">{t.title}</p>
                  <p className="text-xs text-slate-500">
                    {t.destination} • Kode{" "}
                    <span className="font-mono font-semibold text-teal-700">
                      {t.inviteCode}
                    </span>
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
