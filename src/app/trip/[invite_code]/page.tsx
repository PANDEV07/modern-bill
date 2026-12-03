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
      <main className="flex min-h-dvh items-center justify-center bg-slate-50 px-4">
        <Card className="w-full max-w-md text-center">
          <CardContent className="space-y-4 p-6">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
              <Compass className="h-7 w-7" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-bold text-slate-900">
                Ruang Trip Tidak Ditemukan
              </h1>
              <p className="text-sm text-slate-500">
                Kode undangan{" "}
                <span className="font-mono font-bold text-slate-800">
                  {invite_code.toUpperCase()}
                </span>{" "}
                tidak terdaftar atau sudah dihapus.
              </p>
            </div>
            <Button asChild className="w-full">
              <Link href="/">
                <ArrowLeft className="h-4 w-4" />
                Buat Trip Baru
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
