export default function VideoDetailLoading() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <div className="space-y-6">
        <div className="h-5 w-36 animate-pulse rounded bg-[#141428]" />
        <div className="aspect-video w-full animate-pulse rounded-2xl border border-[#22223d] bg-[#0d0d1a]" />
        <div className="h-64 w-full animate-pulse rounded-2xl border border-[#22223d] bg-[#0d0d1a]" />
      </div>
    </main>
  );
}
