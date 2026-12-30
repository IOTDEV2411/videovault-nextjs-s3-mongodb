import Link from "next/link";
import { notFound } from "next/navigation";
import { VideoDetailActions } from "@/components/VideoDetailActions";
import { VideoPlayer } from "@/components/VideoPlayer";
import { findVideoById } from "@/lib/db/videos";
import { objectIdSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export default async function VideoDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (!objectIdSchema.safeParse(id).success) {
    notFound();
  }

  const video = await findVideoById(id);
  if (!video) {
    notFound();
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-5">
        <Link
          href="/buscar"
          className="inline-flex items-center gap-1.5 text-sm text-slate-400 transition hover:text-violet-200"
        >
          ← Volver al catálogo
        </Link>
      </div>

      <div className="space-y-6">
        <VideoPlayer videoId={video.id} />
        <VideoDetailActions initialVideo={video} />
      </div>
    </main>
  );
}
