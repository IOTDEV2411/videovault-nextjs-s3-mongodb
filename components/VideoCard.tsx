import Link from "next/link";
import { formatBytes, formatIsoDateES } from "@/lib/format";
import type { VideoDto } from "@/lib/types";

function formatMimeBadge(contentType: string): string {
  switch (contentType) {
    case "video/webm":
      return "WEBM";
    case "video/quicktime":
      return "MOV";
    case "video/ogg":
      return "OGG";
    default:
      return "MP4";
  }
}

export function VideoCard({ video }: { video: VideoDto }) {
  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-[#20203a] bg-[#0d0d1a] transition hover:border-violet-500/45 hover:bg-[#111124]">
      <Link
        href={`/videos/${video.id}`}
        className="relative flex aspect-video items-center justify-center bg-gradient-to-br from-[#12122a] via-[#0c0c1c] to-[#1a1033] p-4"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-full border border-violet-400/30 bg-violet-600/20 text-violet-200 transition group-hover:scale-105 group-hover:bg-violet-600/35">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="ml-0.5 h-5 w-5 fill-current"
          >
            <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11-6.86a1 1 0 0 0 0-1.7l-11-6.86A1 1 0 0 0 8 5.14Z" />
          </svg>
        </div>

        <span className="absolute left-3 top-3 rounded-md border border-white/10 bg-black/50 px-2 py-0.5 font-mono text-[11px] font-medium text-violet-200">
          {formatMimeBadge(video.contentType)}
        </span>
        <span className="absolute bottom-3 right-3 rounded-md border border-white/10 bg-black/55 px-2 py-0.5 font-mono text-[11px] text-slate-200">
          {formatBytes(video.sizeBytes)}
        </span>
      </Link>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <Link
            href={`/videos/${video.id}`}
            className="line-clamp-1 text-base font-semibold text-slate-100 transition group-hover:text-violet-300"
          >
            {video.title}
          </Link>
          {video.description ? (
            <p className="mt-1 line-clamp-2 text-sm text-slate-400">
              {video.description}
            </p>
          ) : (
            <p className="mt-1 text-sm italic text-slate-600">
              Sin descripción
            </p>
          )}
        </div>

        {video.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {video.tags.slice(0, 4).map((tag) => (
              <Link
                key={tag}
                href={`/buscar?tag=${encodeURIComponent(tag)}`}
                className="rounded-full border border-violet-500/25 bg-violet-500/10 px-2.5 py-0.5 text-xs font-medium text-violet-200 transition hover:bg-violet-500/20"
              >
                #{tag}
              </Link>
            ))}
            {video.tags.length > 4 && (
              <span className="rounded-full border border-[#242442] px-2 py-0.5 text-xs text-slate-400">
                +{video.tags.length - 4}
              </span>
            )}
          </div>
        )}

        <div className="mt-auto flex items-center justify-between gap-2 border-t border-[#1b1b30] pt-3 text-xs text-slate-400">
          <span className="truncate">{video.ownerName}</span>
          <time dateTime={video.createdAt} className="shrink-0">
            {formatIsoDateES(video.createdAt)}
          </time>
        </div>
      </div>
    </article>
  );
}
