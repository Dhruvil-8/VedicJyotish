"use client";

import { useEffect } from "react";

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    navigator.serviceWorker
      .register("/sw.js")
      .then(() => {
        // Warm dynamic JS chunks and WASM binaries on idle so offline works on first install
        const warmCache = () => {
          void import("../lib/ephemeris/engine").catch(() => {});
          void import("./kundli/ChartTab").catch(() => {});
          void import("./kundli/ReportTab").catch(() => {});
          void import("./kundli/ChatPanel").catch(() => {});
          void fetch("/panchanga").catch(() => {});
          void fetch("/widget").catch(() => {});
        };
        if ("requestIdleCallback" in window) {
          (window as any).requestIdleCallback(warmCache, { timeout: 3000 });
        } else {
          setTimeout(warmCache, 1500);
        }
      })
      .catch((err) => {
        console.warn("Service Worker registration failed:", err);
      });
  }, []);

  return null;
}
