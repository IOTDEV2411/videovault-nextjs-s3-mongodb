import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { AuthProvider } from "@/context/AuthContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "VideoVault — Plataforma de Vídeos",
  description:
    "Almacenamiento de vídeo con subida directa a RustFS S3 mediante URLs prefirmadas, metadatos ricos en MongoDB y reproducción HTML5.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className="h-full dark antialiased">
      <body className="min-h-full flex flex-col bg-[#07070f] text-slate-100 selection:bg-violet-500/30 selection:text-violet-100">
        <AuthProvider>
          <Navbar />
          <div className="flex-1">{children}</div>
          <footer className="border-t border-[#1e1e36] bg-[#090914] py-6 text-center text-xs text-slate-500">
            <div className="mx-auto max-w-6xl px-4">
              VideoVault · Next.js 16 + RustFS S3 (URLs prefirmadas) + MongoDB
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}
