"use client";
// Demo auth store — persisted in localStorage. NOT production security.
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Role } from "@/lib/types";

export interface AuthUser {
  id: string; name: string; role: Role; title: string; phone: string;
  avatarColor: string; initials: string;
}

interface AuthState {
  user: AuthUser | null;
  isDemo: boolean;
  login: (user: AuthUser) => void;
  logout: () => void;
}

export const useAuth = create<AuthState>()(persist(
  (set) => ({
    user: null, isDemo: true,
    login: user => set({ user, isDemo: true }),
    logout: () => set({ user: null, isDemo: true }),
  }),
  {
    name: "cheraghestan-demo-auth",
    version: 1,
    partialize: state => ({ user: state.user, isDemo: state.isDemo }),
    // Drop obsolete bearer tokens while preserving an existing demo user's selected account.
    migrate: persistedState => {
      const persisted = persistedState as { user?: AuthUser | null; isDemo?: boolean };
      return { user: persisted.user ?? null, isDemo: true };
    },
  },
));

export const useSidebar = create<{ collapsed: boolean; toggle: () => void; setCollapsed: (v: boolean) => void }>()(persist(
  (set, get) => ({
    collapsed: false,
    toggle: () => set({ collapsed: !get().collapsed }),
    setCollapsed: (v) => set({ collapsed: v }),
  }),
  { name: "cheraghestan-sidebar" },
));
