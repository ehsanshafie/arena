"use client";
// Client mirror of the server's effective access levels for the signed-in user.
// The server is authoritative; this store only drives visibility (menus, buttons, pages).
import { create } from "zustand";
import type { AccessLevels } from "@/lib/access-control";

interface AccessState {
  /** null while unknown — callers fall back to the built-in role baselines */
  levels: AccessLevels | null;
  loaded: boolean;
  canManage: boolean;
  setLevels: (levels: AccessLevels, canManage: boolean) => void;
  reset: () => void;
}

export const useAccessStore = create<AccessState>(set => ({
  levels: null,
  loaded: false,
  canManage: false,
  setLevels: (levels, canManage) => set({ levels, loaded: true, canManage }),
  reset: () => set({ levels: null, loaded: false, canManage: false }),
}));
