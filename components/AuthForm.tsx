"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useAuth } from "@/context/AuthContext";
import { sanitizeNextPath } from "@/lib/validation";

interface AuthFormProps {
  mode: "login" | "register";
}

export function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login, register } = useAuth();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const isRegister = mode === "register";
  const nextRaw = searchParams.get("next");
  const safeNext = sanitizeNextPath(nextRaw, "/dashboard");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    const localErrors: Record<string, string[]> = {};
    if (isRegister && name.trim().length < 2) {
      localErrors.name = ["El nombre debe tener al menos 2 caracteres"];
    }
    if (!email.trim().includes("@")) {
      localErrors.email = ["Introduce un correo electrónico válido"];
    }
    if (isRegister && password.length < 8) {
      localErrors.password = [
        "La contraseña debe tener al menos 8 caracteres",
      ];
    } else if (!isRegister && password.length === 0) {
      localErrors.password = ["La contraseña es obligatoria"];
    }

    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      setErrorMessage("Revisa los campos señalados antes de continuar.");
      return;
    }

    setSubmitting(true);
    try {
      const result = isRegister
        ? await register({ name, email, password })
        : await login({ email, password });

      if (!result.ok) {
        setErrorMessage(
          result.errorMessage ?? "No se pudo completar la operación",
        );
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }

      setName("");
      setEmail("");
      setPassword("");
      router.push(safeNext);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md rounded-2xl border border-[#22223d] bg-[#0d0d1a] p-6 shadow-2xl shadow-black/40 sm:p-8">
      <div className="text-center">
        <span className="inline-block rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-xs font-medium text-violet-200">
          {isRegister ? "Nueva cuenta" : "Acceso seguro JWT"}
        </span>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-white">
          {isRegister ? "Crear cuenta en VideoVault" : "Iniciar sesión"}
        </h1>
        <p className="mt-1.5 text-sm text-slate-400">
          {isRegister
            ? "Regístrate para subir vídeos a RustFS y gestionar tu panel personal."
            : "Accede con tu correo y contraseña para subir y gestionar tus vídeos."}
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
        >
          {errorMessage}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
        {isRegister && (
          <div>
            <label
              htmlFor="auth-name"
              className="block text-sm font-medium text-slate-200"
            >
              Nombre completo
            </label>
            <input
              id="auth-name"
              name="name"
              type="text"
              autoComplete="name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ana Pérez"
              className="mt-1.5 w-full rounded-xl border border-[#262645] bg-[#07070f] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
            />
            {fieldErrors.name?.[0] && (
              <p className="mt-1 text-xs text-rose-300">
                {fieldErrors.name[0]}
              </p>
            )}
          </div>
        )}

        <div>
          <label
            htmlFor="auth-email"
            className="block text-sm font-medium text-slate-200"
          >
            Correo electrónico
          </label>
          <input
            id="auth-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="tu@correo.com"
            className="mt-1.5 w-full rounded-xl border border-[#262645] bg-[#07070f] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
          />
          {fieldErrors.email?.[0] && (
            <p className="mt-1 text-xs text-rose-300">
              {fieldErrors.email[0]}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="auth-password"
            className="block text-sm font-medium text-slate-200"
          >
            Contraseña
          </label>
          <input
            id="auth-password"
            name="password"
            type="password"
            autoComplete={isRegister ? "new-password" : "current-password"}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={isRegister ? "Mínimo 8 caracteres" : "Tu contraseña"}
            className="mt-1.5 w-full rounded-xl border border-[#262645] bg-[#07070f] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
          />
          {isRegister && !fieldErrors.password?.[0] && (
            <p className="mt-1 text-xs text-slate-500">
              Usa al menos 8 caracteres. Tu sesión se guarda en cookie HttpOnly.
            </p>
          )}
          {fieldErrors.password?.[0] && (
            <p className="mt-1 text-xs text-rose-300">
              {fieldErrors.password[0]}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="mt-2 w-full rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-950/60 transition hover:from-violet-500 hover:to-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting
            ? isRegister
              ? "Creando cuenta..."
              : "Iniciando sesión..."
            : isRegister
              ? "Crear cuenta"
              : "Entrar"}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-400">
        {isRegister ? "¿Ya tienes cuenta? " : "¿Todavía no tienes cuenta? "}
        <Link
          href={
            isRegister
              ? `/login${nextRaw ? `?next=${encodeURIComponent(safeNext)}` : ""}`
              : `/register${nextRaw ? `?next=${encodeURIComponent(safeNext)}` : ""}`
          }
          className="font-medium text-violet-300 transition hover:text-violet-200"
        >
          {isRegister ? "Inicia sesión" : "Regístrate gratis"}
        </Link>
      </p>
    </div>
  );
}
