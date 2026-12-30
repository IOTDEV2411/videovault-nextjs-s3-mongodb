"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { PublicUserDto } from "@/lib/types";

export interface AuthActionResult {
  ok: boolean;
  user?: PublicUserDto;
  errorMessage?: string;
  fieldErrors?: Record<string, string[]>;
}

interface AuthContextValue {
  user: PublicUserDto | null;
  loading: boolean;
  refreshUser: () => Promise<PublicUserDto | null>;
  login: (input: {
    email: string;
    password: string;
  }) => Promise<AuthActionResult>;
  register: (input: {
    name: string;
    email: string;
    password: string;
  }) => Promise<AuthActionResult>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface ApiErrorResponse {
  error?: {
    code?: string;
    message?: string;
    fieldErrors?: Record<string, string[]>;
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUserDto | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const refreshUser = useCallback(async (): Promise<PublicUserDto | null> => {
    try {
      const response = await fetch("/api/auth/me", {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!response.ok) {
        setUser(null);
        return null;
      }
      const data = (await response.json()) as {
        authenticated: boolean;
        user: PublicUserDto | null;
      };
      const resolved = data.authenticated ? data.user : null;
      setUser(resolved);
      return resolved;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
    })
      .then((response) =>
        response.ok
          ? (response.json() as Promise<{
              authenticated: boolean;
              user: PublicUserDto | null;
            }>)
          : { authenticated: false, user: null },
      )
      .then((data) => {
        if (!active) return;
        setUser(data.authenticated ? data.user : null);
      })
      .catch(() => {
        if (!active) return;
        setUser(null);
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(
    async (input: {
      email: string;
      password: string;
    }): Promise<AuthActionResult> => {
      try {
        const response = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify(input),
        });
        const data = (await response.json()) as {
          user?: PublicUserDto;
        } & ApiErrorResponse;

        if (!response.ok || !data.user) {
          return {
            ok: false,
            errorMessage:
              data.error?.message ?? "No se pudo iniciar sesión",
            fieldErrors: data.error?.fieldErrors,
          };
        }

        setUser(data.user);
        setLoading(false);
        return { ok: true, user: data.user };
      } catch {
        return {
          ok: false,
          errorMessage: "Error de red al conectar con el servidor",
        };
      }
    },
    [],
  );

  const register = useCallback(
    async (input: {
      name: string;
      email: string;
      password: string;
    }): Promise<AuthActionResult> => {
      try {
        const response = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify(input),
        });
        const data = (await response.json()) as {
          user?: PublicUserDto;
        } & ApiErrorResponse;

        if (!response.ok || !data.user) {
          return {
            ok: false,
            errorMessage:
              data.error?.message ?? "No se pudo completar el registro",
            fieldErrors: data.error?.fieldErrors,
          };
        }

        setUser(data.user);
        setLoading(false);
        return { ok: true, user: data.user };
      } catch {
        return {
          ok: false,
          errorMessage: "Error de red al conectar con el servidor",
        };
      }
    },
    [],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
    } finally {
      setUser(null);
      setLoading(false);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      refreshUser,
      login,
      register,
      logout,
    }),
    [user, loading, refreshUser, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth debe utilizarse dentro de AuthProvider");
  }
  return ctx;
}
