"use client";
// Next/Turbopack cannot reliably resolve MapLibre's module-worker URL. Keep this
// local worker in sync with the version in package-lock.json when upgrading.
import { setWorkerUrl } from "maplibre-gl";
setWorkerUrl("/maplibre/worker-6.21.0.mjs");
export * from "maplibre-gl";
