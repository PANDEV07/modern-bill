"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CalendarRange,
  Check,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  addItineraryItemAction,
  deleteItineraryItemAction,
  generateSmartItineraryAction,
  saveGeneratedItineraryAction,
} from "@/app/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { GeneratedItineraryEntry, ItineraryItem, Trip } from "@/lib/types";
import { cn, getDayDateLabel, getTripDayCount } from "@/lib/utils";

interface ItineraryTabProps {
  trip: Trip;
  itinerary: ItineraryItem[];
  geminiConfigured: boolean;
}

export function ItineraryTab({
  trip,
  itinerary,
  geminiConfigured,
}: ItineraryTabProps) {
  const router = useRouter();
  const dayCount = useMemo(
    () => getTripDayCount(trip.start_date, trip.end_date),
    [trip.start_date, trip.end_date]
  );

  const [selectedDay, setSelectedDay] = useState<number | "all">("all");
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [manualModalOpen, setManualModalOpen] = useState(false);

  // AI Smart Itinerary state
  const [wishlistText, setWishlistText] = useState("");
  const [pace, setPace] = useState<"santai" | "seimbang" | "padat">("seimbang");
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [aiPreview, setAiPreview] = useState<GeneratedItineraryEntry[] | null>(
    null
  );
  const [isGenerating, startGenerateTransition] = useTransition();
  const [isSavingAI, startSaveAITransition] = useTransition();

  // Manual add state
  const [manualDay, setManualDay] = useState(1);
  const [manualTimeSlot, setManualTimeSlot] = useState("09:00 - 11:00");
  const [manualPlace, setManualPlace] = useState("");
  const [manualNotes, setManualNotes] = useState("");
  const [isSavingManual, startManualTransition] = useTransition();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const daysList = useMemo(() => {
    const maxItemDay = itinerary.reduce(
      (max, item) => Math.max(max, item.day_number),
      dayCount
    );
    return Array.from({ length: maxItemDay }, (_, i) => i + 1);
  }, [dayCount, itinerary]);

  const groupedByDay = useMemo(() => {
    const map = new Map<number, ItineraryItem[]>();
    for (const day of daysList) map.set(day, []);
    for (const item of itinerary) {
      const list = map.get(item.day_number) ?? [];
      list.push(item);
      map.set(item.day_number, list);
    }
    return map;
  }, [daysList, itinerary]);

  const visibleDays =
    selectedDay === "all" ? daysList : daysList.filter((d) => d === selectedDay);

  function handleGenerateAI(e: React.FormEvent) {
    e.preventDefault();
    if (!wishlistText.trim()) {
      toast.error("Tulis dulu daftar tempat atau kuliner incaran grup.");
      return;
    }

    startGenerateTransition(async () => {
      const res = await generateSmartItineraryAction({
        tripId: trip.id,
        destination: trip.destination,
        dayCount,
        startDate: trip.start_date,
        wishlistText,
        pace,
      });

      if (!res.ok || !res.data) {
        toast.error(res.error ?? "Gagal menyusun jadwal dengan AI.");
        return;
      }

      setAiPreview(res.data);
      toast.success("Jadwal berhasil disusun AI! Cek lalu klik Simpan.");
    });
  }

  function handleSaveAIPreview() {
    if (!aiPreview || aiPreview.length === 0) return;

    startSaveAITransition(async () => {
      const res = await saveGeneratedItineraryAction({
        tripId: trip.id,
        inviteCode: trip.invite_code,
        entries: aiPreview,
        replaceExisting,
      });

      if (!res.ok) {
        toast.error(res.error ?? "Gagal menyimpan jadwal.");
        return;
      }

      toast.success("Smart Itinerary berhasil disimpan!");
      setAiPreview(null);
      setWishlistText("");
      setAiModalOpen(false);
      router.refresh();
    });
  }

  function handleAddManual(e: React.FormEvent) {
    e.preventDefault();
    if (!manualPlace.trim()) {
      toast.error("Masukkan nama tempat atau aktivitas.");
      return;
    }

    startManualTransition(async () => {
      const res = await addItineraryItemAction({
        tripId: trip.id,
        inviteCode: trip.invite_code,
        dayNumber: manualDay,
        timeSlot: manualTimeSlot.trim() || "09:00 - 11:00",
        placeName: manualPlace.trim(),
        notes: manualNotes.trim(),
      });

      if (!res.ok) {
        toast.error(res.error ?? "Gagal menambah jadwal.");
        return;
      }

      toast.success("Aktivitas ditambahkan ke jadwal!");
      setManualPlace("");
      setManualNotes("");
      setManualModalOpen(false);
      router.refresh();
    });
  }

  function handleDeleteItem(itemId: string) {
    setDeletingId(itemId);
    startManualTransition(async () => {
      const res = await deleteItineraryItemAction({
        itemId,
        inviteCode: trip.invite_code,
      });
      setDeletingId(null);
      if (!res.ok) {
        toast.error(res.error ?? "Gagal menghapus aktivitas.");
        return;
      }
      toast.success("Aktivitas dihapus.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {/* Action Header: AI Smart Itinerary + Manual Add */}
      <div className="flex gap-2.5">
        <button
          type="button"
          onClick={() => {
            setAiPreview(null);
            setAiModalOpen(true);
          }}
          className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-3.5 text-sm font-extrabold text-white shadow-md shadow-amber-500/20 transition-all hover:from-amber-600 hover:to-orange-600 active:scale-[0.98] cursor-pointer"
        >
          <Sparkles className="h-4 w-4" />
          Susun Otomatis dengan AI
        </button>

        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setManualDay(selectedDay === "all" ? 1 : selectedDay);
            setManualModalOpen(true);
          }}
          className="h-auto shrink-0 rounded-2xl px-3.5"
        >
          <Plus className="h-4 w-4" />
          Manual
        </Button>
      </div>

      {/* Day Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSelectedDay("all")}
          className={cn(
            "shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer",
            selectedDay === "all"
              ? "border-teal-600 bg-teal-600 text-white"
              : "border-slate-200 bg-white text-slate-600 hover:border-teal-300"
          )}
        >
          Semua ({dayCount} Hari)
        </button>
        {daysList.map((day) => {
          const count = (groupedByDay.get(day) ?? []).length;
          return (
            <button
              key={day}
              type="button"
              onClick={() => setSelectedDay(day)}
              className={cn(
                "shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer",
                selectedDay === day
                  ? "border-teal-600 bg-teal-600 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:border-teal-300"
              )}
            >
              Hari {day}
              {count > 0 && (
                <span className="ml-1 opacity-75">({count})</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Empty State */}
      {itinerary.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center space-y-3 py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
              <CalendarRange className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-900">
                Jadwal Liburan Belum Disusun
              </p>
              <p className="mx-auto max-w-xs text-xs leading-relaxed text-slate-500">
                Ketik saja tempat wisata &amp; kuliner incaran di{" "}
                <strong>{trip.destination}</strong> — AI Gemini akan menyusunnya
                jadi rute harian lengkap dengan jam.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => setAiModalOpen(true)}
              className="border-amber-300 text-amber-800 hover:bg-amber-50"
            >
              <Sparkles className="h-4 w-4 text-amber-500" />
              Coba Susun dengan AI
            </Button>
          </CardContent>
        </Card>
      ) : (
        /* Day-by-Day Timeline */
        <div className="space-y-5">
          {visibleDays.map((day) => {
            const items = groupedByDay.get(day) ?? [];
            const dateLabel = getDayDateLabel(trip.start_date, day);

            return (
              <section key={day} className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 items-center rounded-lg bg-teal-600 px-2.5 text-xs font-extrabold text-white">
                      Hari {day}
                    </span>
                    {dateLabel && (
                      <span className="text-xs font-semibold text-slate-500">
                        {dateLabel}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setManualDay(day);
                      setManualModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:underline cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah
                  </button>
                </div>

                {items.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-white/70 px-4 py-4 text-center text-xs text-slate-400">
                    Belum ada agenda untuk Hari {day}.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {items.map((item) => (
                      <Card key={item.id} className="overflow-hidden">
                        <CardContent className="p-3.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1 space-y-1">
                              {item.time_slot && (
                                <Badge
                                  variant="secondary"
                                  className="border-teal-100 bg-teal-50/70 text-[11px] text-teal-800"
                                >
                                  <Clock className="h-3 w-3" />
                                  {item.time_slot}
                                </Badge>
                              )}
                              <h3 className="text-sm font-bold text-slate-900">
                                {item.place_name}
                              </h3>
                              {item.notes && (
                                <p className="text-xs leading-relaxed text-slate-600">
                                  {item.notes}
                                </p>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              <a
                                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                                  `${item.place_name} ${trip.destination}`
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-teal-50 hover:text-teal-700"
                                title="Buka di Google Maps"
                                aria-label="Buka di Google Maps"
                              >
                                <ExternalLink className="h-4 w-4" />
                              </a>
                              <button
                                type="button"
                                disabled={deletingId === item.id}
                                onClick={() => handleDeleteItem(item.id)}
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                                title="Hapus agenda"
                                aria-label="Hapus agenda"
                              >
                                {deletingId === item.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* AI Smart Itinerary Dialog */}
      <Dialog open={aiModalOpen} onOpenChange={setAiModalOpen}>
        <DialogContent className="p-0">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-500" />
              Susun Jadwal Otomatis dengan AI
            </DialogTitle>
            <DialogDescription>
              Ketik daftar tempat atau kuliner incaran di {trip.destination} (
              {dayCount} hari) — Gemini AI akan mengelompokkan rute dan estimasi
              jamnya.
            </DialogDescription>
          </DialogHeader>

          {!aiPreview ? (
            <form
              onSubmit={handleGenerateAI}
              className="space-y-4 overflow-y-auto p-5 pb-safe"
            >
              {!geminiConfigured && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    <strong>GEMINI_API_KEY</strong> belum diisi di{" "}
                    <code>.env.local</code>. Isi API key untuk menggunakan
                    penyusun jadwal otomatis AI.
                  </span>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="wishlist-input">
                  Daftar Tempat / Kuliner Incaran
                </Label>
                <Textarea
                  id="wishlist-input"
                  rows={5}
                  placeholder={`Contoh untuk ${trip.destination}:\n• Kopi Klotok / Bebek Tepi Sawah\n• Pantai Melasti sunset\n• Ubud Monkey Forest & Tegalalang\n• Makan seafood Jimbaran\n• Belanja oleh-oleh Krisna`}
                  value={wishlistText}
                  onChange={(e) => setWishlistText(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label>Gaya Liburan</Label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "santai", label: "Santai" },
                      { id: "seimbang", label: "Seimbang" },
                      { id: "padat", label: "Padat" },
                    ] as const
                  ).map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setPace(option.id)}
                      className={cn(
                        "rounded-xl border py-2 text-xs font-bold transition-colors cursor-pointer",
                        pace === option.id
                          ? "border-teal-600 bg-teal-50 text-teal-800"
                          : "border-slate-200 bg-white text-slate-600"
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              {itinerary.length > 0 && (
                <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(e) => setReplaceExisting(e.target.checked)}
                    className="h-4 w-4 rounded accent-teal-600"
                  />
                  Ganti jadwal lama dengan hasil susunan AI yang baru
                </label>
              )}

              <Button
                type="submit"
                size="lg"
                disabled={isGenerating || !wishlistText.trim()}
                className="w-full bg-amber-500 text-white hover:bg-amber-600"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Gemini AI Sedang Menyusun Rute...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-5 w-5" />
                    Susun Jadwal {dayCount} Hari
                  </>
                )}
              </Button>
            </form>
          ) : (
            <>
              <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-slate-600">
                    Pratinjau Jadwal AI ({aiPreview.length} aktivitas)
                  </p>
                  <button
                    type="button"
                    onClick={() => setAiPreview(null)}
                    className="text-xs font-bold text-teal-600 hover:underline cursor-pointer"
                  >
                    Ubah Daftar
                  </button>
                </div>

                <div className="space-y-2">
                  {aiPreview.map((entry, idx) => (
                    <div
                      key={`${entry.day_number}-${idx}`}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
                    >
                      <div className="mb-1 flex items-center gap-2">
                        <Badge variant="default" className="text-[10px]">
                          Hari {entry.day_number}
                        </Badge>
                        <span className="font-semibold text-teal-800">
                          {entry.time_slot}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-slate-900">
                        {entry.place_name}
                      </p>
                      {entry.notes && (
                        <p className="mt-0.5 text-slate-600">{entry.notes}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-slate-200 bg-white px-5 py-3.5 pb-safe">
                <Button
                  type="button"
                  size="lg"
                  disabled={isSavingAI}
                  onClick={handleSaveAIPreview}
                  className="w-full"
                >
                  {isSavingAI ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />
                      Menyimpan Jadwal...
                    </>
                  ) : (
                    <>
                      <Check className="h-5 w-5" />
                      Simpan Jadwal ke Ruang Trip
                    </>
                  )}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Manual Add Itinerary Dialog */}
      <Dialog open={manualModalOpen} onOpenChange={setManualModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-teal-600" />
              Tambah Aktivitas Manual
            </DialogTitle>
            <DialogDescription>
              Tambahkan destinasi, kuliner, atau catatan kegiatan ke jadwal.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddManual} className="space-y-4 p-5 pb-safe">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="manual-day">Hari Ke</Label>
                <select
                  id="manual-day"
                  value={manualDay}
                  onChange={(e) => setManualDay(Number(e.target.value))}
                  className="flex h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 focus:border-teal-500 focus:outline-none"
                >
                  {daysList.map((d) => (
                    <option key={d} value={d}>
                      Hari {d} ({getDayDateLabel(trip.start_date, d)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="manual-time">Estimasi Jam</Label>
                <Input
                  id="manual-time"
                  placeholder="09:00 - 11:00"
                  value={manualTimeSlot}
                  onChange={(e) => setManualTimeSlot(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="manual-place">Nama Tempat / Aktivitas</Label>
              <Input
                id="manual-place"
                placeholder="Contoh: Pantai Pandawa / Warung Mak Beng"
                value={manualPlace}
                onChange={(e) => setManualPlace(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="manual-notes">Catatan (Opsional)</Label>
              <Textarea
                id="manual-notes"
                rows={2}
                placeholder="Contoh: Datang pagi biar tidak antre, bawa baju ganti"
                value={manualNotes}
                onChange={(e) => setManualNotes(e.target.value)}
              />
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={isSavingManual || !manualPlace.trim()}
            >
              {isSavingManual ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  Simpan ke Jadwal
                </>
              )}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
