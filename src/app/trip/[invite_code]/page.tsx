import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";
import { getTripWorkspace } from "@/lib/repository";
import { isGeminiConfigured } from "@/lib/gemini";
import { TripWorkspace } from "@/components/trip/trip-workspace";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

interface TripPageProps {
  params: Promise<{ invite_code: string }>;
}

export default async function TripPage({ params }: TripPageProps) {
  const { invite_code } = await params;
  const workspace = await getTripWorkspace(invite_code);

  if (!workspace) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-paper px-4">
        <Card className="w-full max-w-md text-center">
          <CardContent className="space-y-4 p-6">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-card border border-rule bg-paper-2 text-muted">
              <Compass className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h1 className="font-display text-lg font-bold text-ink">
                Ruang trip tidak ditemukan
              </h1>
              <p className="text-sm text-ink-2">
                Kode undangan{" "}
                <span className="font-outlier font-medium text-ink">
                  {invite_code.toUpperCase()}
                </span>{" "}
                tidak terdaftar atau sudah dihapus.
              </p>
            </div>
            <Button asChild className="w-full">
              <Link href="/">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Buat trip baru
              </Link>
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <TripWorkspace
      workspace={workspace}
      geminiConfigured={isGeminiConfigured()}
    />
  );
}
