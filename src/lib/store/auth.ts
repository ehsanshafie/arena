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
  token: string | null;
  isDemo: boolean;
  login: (user: AuthUser, token: string) => void;
  logout: () => void;
}

export const useAuth = create<AuthState>()(persist(
  (set) => ({
    user: null, token: null, isDemo: true,
    login: (user, token) => set({ user, token, isDemo: true }),
    logout: () => set({ user: null, token: null }),
  }),
  { name: "cheraghestan-demo-auth" },
));

export const useSidebar = create<{ collapsed: boolean; toggle: () => void; setCollapsed: (v: boolean) => void }>()(persist(
  (set, get) => ({
    collapsed: false,
    toggle: () => set({ collapsed: !get().collapsed }),
    setCollapsed: (v) => set({ collapsed: v }),
  }),
  { name: "cheraghestan-sidebar" },
));
