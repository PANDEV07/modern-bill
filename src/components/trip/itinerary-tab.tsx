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

  const [wishlistText, setWishlistText] = useState("");
  const [pace, setPace] = useState<"santai" | "seimbang" | "padat">("seimbang");
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [aiPreview, setAiPreview] = useState<GeneratedItineraryEntry[] | null>(
    null
  );
  const [isGenerating, startGenerateTransition] = useTransition();
  const [isSavingAI, startSaveAITransition] = useTransition();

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
    selectedDay === "all"
      ? daysList
      : daysList.filter((d) => d === selectedDay);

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
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {/* Action Header: AI Smart Itinerary + Manual Add */}
      <div className="flex gap-2.5">
        <Button
          type="button"
          size="lg"
          onClick={() => {
            setAiPreview(null);
            setAiModalOpen(true);
          }}
          className="flex-1"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          Susun otomatis AI
        </Button>

        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => {
            setManualDay(selectedDay === "all" ? 1 : selectedDay);
            setManualModalOpen(true);
          }}
          className="shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Manual
        </Button>
      </div>

      {/* Day Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSelectedDay("all")}
          className={cn(
            "shrink-0 whitespace-nowrap rounded-pill border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
            selectedDay === "all"
              ? "border-accent-deep bg-accent text-accent-ink"
              : "border-rule bg-paper text-ink-2 hover:border-accent"
          )}
        >
          Semua ({dayCount} hari)
        </button>
        {daysList.map((day) => {
          const count = (groupedByDay.get(day) ?? []).length;
          return (
            <button
              key={day}
              type="button"
              onClick={() => setSelectedDay(day)}
              className={cn(
                "shrink-0 whitespace-nowrap rounded-pill border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                selectedDay === day
                  ? "border-accent-deep bg-accent text-accent-ink"
                  : "border-rule bg-paper text-ink-2 hover:border-accent"
              )}
            >
              Hari {day}
              {count > 0 && (
                <span className="ml-1 font-outlier opacity-80">({count})</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Empty State */}
      {itinerary.length === 0 ? (
        <div className="dose-tray flex flex-col items-center justify-center space-y-3 px-5 py-10 text-center">
          <CalendarRange className="h-6 w-6 text-muted" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-ink">
              Jadwal liburan belum disusun
            </p>
            <p className="mx-auto max-w-xs text-xs leading-relaxed text-muted">
              Ketik daftar tempat wisata dan kuliner incaran di{" "}
              <span className="font-medium text-ink-2">{trip.destination}</span>{" "}
              agar AI menyusunnya menjadi rute harian lengkap dengan jam.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => setAiModalOpen(true)}
          >
            <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
            Susun dengan AI
          </Button>
        </div>
      ) : (
        <div className="space-y-5">
          {visibleDays.map((day) => {
            const items = groupedByDay.get(day) ?? [];
            const dateLabel = getDayDateLabel(trip.start_date, day);

            return (
              <section key={day} className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded-input bg-ink px-2.5 py-1 font-display text-xs font-bold text-paper">
                      Hari {day}
                    </span>
                    {dateLabel && (
                      <span className="font-outlier text-xs text-muted">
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
                    className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-accent hover:underline cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Tambah
                  </button>
                </div>

                {items.length === 0 ? (
                  <div className="rounded-card border border-dashed border-rule bg-paper-2 px-4 py-4 text-center text-xs text-muted">
                    Belum ada agenda untuk Hari {day}.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {items.map((item) => (
                      <Card key={item.id}>
                        <CardContent className="p-3.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1 space-y-1">
                              {item.time_slot && (
                                <Badge
                                  variant="secondary"
                                  className="font-outlier text-[11px]"
                                >
                                  <Clock
                                    className="h-3 w-3 text-accent"
                                    aria-hidden="true"
                                  />
                                  {item.time_slot}
                                </Badge>
                              )}
                              <h3 className="font-display text-sm font-bold text-ink">
                                {item.place_name}
                              </h3>
                              {item.notes && (
                                <p className="text-xs leading-relaxed text-ink-2">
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
                                className="flex h-8 w-8 items-center justify-center rounded-input text-muted transition-colors hover:bg-paper-2 hover:text-accent"
                                title="Buka di Google Maps"
                                aria-label="Buka di Google Maps"
                              >
                                <ExternalLink
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                              </a>
                              <button
                                type="button"
                                disabled={deletingId === item.id}
                                onClick={() => handleDeleteItem(item.id)}
                                className="flex h-8 w-8 items-center justify-center rounded-input text-muted transition-colors hover:bg-paper-2 hover:text-error disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                                title="Hapus agenda"
                                aria-label="Hapus agenda"
                              >
                                {deletingId === item.id ? (
                                  <Loader2
                                    className="h-3.5 w-3.5 motion-safe:animate-spin"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Trash2
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                  />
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
              <Sparkles className="h-5 w-5 text-accent" aria-hidden="true" />
              Susun jadwal otomatis dengan AI
            </DialogTitle>
            <DialogDescription>
              Ketik daftar tempat atau kuliner incaran di {trip.destination} (
              {dayCount} hari) agar AI mengelompokkan rute dan estimasi jamnya.
            </DialogDescription>
          </DialogHeader>

          {!aiPreview ? (
            <form
              onSubmit={handleGenerateAI}
              className="space-y-4 overflow-y-auto p-5 pb-safe"
            >
              {!geminiConfigured && (
                <div className="dose-notice-warn flex items-start gap-2 rounded-card px-3.5 py-2.5 text-xs">
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-ink-2"
                    aria-hidden="true"
                  />
                  <span>
                    <code className="font-outlier">GEMINI_API_KEY</code> belum
                    diisi di <code className="font-outlier">.env.local</code>.
                    Isi API key untuk memakai penyusun jadwal otomatis AI.
                  </span>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="wishlist-input">
                  Daftar tempat atau kuliner incaran
                </Label>
                <Textarea
                  id="wishlist-input"
                  rows={5}
                  placeholder={`Contoh untuk ${trip.destination}:\n- Bebek Tepi Sawah\n- Pantai Melasti sunset\n- Ubud Monkey Forest dan Tegalalang\n- Makan seafood Jimbaran`}
                  value={wishlistText}
                  onChange={(e) => setWishlistText(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label>Gaya liburan</Label>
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
                        "whitespace-nowrap rounded-input border py-2 text-xs font-medium transition-colors cursor-pointer",
                        pace === option.id
                          ? "border-accent bg-accent-soft text-ink"
                          : "border-rule bg-paper text-ink-2"
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              {itinerary.length > 0 && (
                <label className="flex items-center gap-2 text-xs text-ink-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(e) => setReplaceExisting(e.target.checked)}
                    className="h-4 w-4 rounded accent-accent"
                  />
                  Ganti jadwal lama dengan hasil susunan AI yang baru
                </label>
              )}

              <Button
                type="submit"
                size="lg"
                disabled={isGenerating || !wishlistText.trim()}
                className="w-full"
              >
                {isGenerating ? (
                  <>
                    <Loader2
                      className="h-4 w-4 motion-safe:animate-spin"
                      aria-hidden="true"
                    />
                    Menyusun rute…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    Susun jadwal {dayCount} hari
                  </>
                )}
              </Button>
            </form>
          ) : (
            <>
              <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-ink-2">
                    Pratinjau jadwal AI ({aiPreview.length} aktivitas)
                  </p>
                  <button
                    type="button"
                    onClick={() => setAiPreview(null)}
                    className="whitespace-nowrap text-xs font-medium text-accent hover:underline cursor-pointer"
                  >
                    Ubah daftar
                  </button>
                </div>

                <div className="space-y-2">
                  {aiPreview.map((entry, idx) => (
                    <div
                      key={`${entry.day_number}-${idx}`}
                      className="rounded-card border border-rule bg-paper-2 p-3 text-xs"
                    >
                      <div className="mb-1 flex items-center gap-2">
                        <Badge variant="default" className="text-[11px]">
                          Hari {entry.day_number}
                        </Badge>
                        <span className="font-outlier font-medium text-ink-2">
                          {entry.time_slot}
                        </span>
                      </div>
                      <p className="font-display text-sm font-bold text-ink">
                        {entry.place_name}
                      </p>
                      {entry.notes && (
                        <p className="mt-0.5 text-ink-2">{entry.notes}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-rule bg-paper px-5 py-3.5 pb-safe">
                <Button
                  type="button"
                  size="lg"
                  disabled={isSavingAI}
                  onClick={handleSaveAIPreview}
                  className="w-full"
                >
                  {isSavingAI ? (
                    <>
                      <Loader2
                        className="h-4 w-4 motion-safe:animate-spin"
                        aria-hidden="true"
                      />
                      Menyimpan jadwal…
                    </>
                  ) : (
                    <>
                      <Check className="h-4 w-4" aria-hidden="true" />
                      Simpan jadwal ke trip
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
              <MapPin className="h-4 w-4 text-accent" aria-hidden="true" />
              Tambah aktivitas manual
            </DialogTitle>
            <DialogDescription>
              Tambahkan destinasi, kuliner, atau catatan kegiatan ke jadwal.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddManual} className="space-y-4 p-5 pb-safe">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="manual-day">Hari ke</Label>
                <select
                  id="manual-day"
                  value={manualDay}
                  onChange={(e) => setManualDay(Number(e.target.value))}
                  className="flex h-11 w-full rounded-input border border-muted bg-paper px-3 text-sm font-medium text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                >
                  {daysList.map((d) => (
                    <option key={d} value={d}>
                      Hari {d} ({getDayDateLabel(trip.start_date, d)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="manual-time">Estimasi jam</Label>
                <Input
                  id="manual-time"
                  placeholder="09:00 - 11:00"
                  className="font-outlier"
                  value={manualTimeSlot}
                  onChange={(e) => setManualTimeSlot(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="manual-place">Nama tempat atau aktivitas</Label>
              <Input
                id="manual-place"
                placeholder="Contoh: Pantai Pandawa / Warung Mak Beng"
                value={manualPlace}
                onChange={(e) => setManualPlace(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="manual-notes">Catatan (opsional)</Label>
              <Textarea
                id="manual-notes"
                rows={2}
                placeholder="Contoh: Datang pagi agar tidak antre"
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
                  <Loader2
                    className="h-4 w-4 motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                  Menyimpan…
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Simpan ke jadwal
                </>
              )}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
