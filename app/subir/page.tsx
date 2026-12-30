import { UploadStepper } from "@/components/UploadStepper";

export default function SubirPage() {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6">
      <div className="mb-8">
        <span className="rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-xs font-medium text-violet-200">
          Subida directa S3 · URL prefirmada PUT
        </span>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-white">
          Subir nuevo vídeo
        </h1>
        <p className="mt-1.5 text-sm text-slate-400">
          El archivo se transfiere directamente desde tu navegador a RustFS sin
          pasar por el servidor de Next.js.
        </p>
      </div>

      <UploadStepper />
    </main>
  );
}
