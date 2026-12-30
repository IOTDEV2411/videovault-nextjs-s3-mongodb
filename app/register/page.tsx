import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";

function AuthSkeleton() {
  return (
    <div className="mx-auto h-[440px] w-full max-w-md animate-pulse rounded-2xl border border-[#22223d] bg-[#0d0d1a]" />
  );
}

export default function RegisterPage() {
  return (
    <main className="mx-auto flex min-h-[75vh] max-w-6xl items-center justify-center px-4 py-12 sm:px-6">
      <Suspense fallback={<AuthSkeleton />}>
        <AuthForm mode="register" />
      </Suspense>
    </main>
  );
}
