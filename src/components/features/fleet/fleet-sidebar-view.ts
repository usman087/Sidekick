import React from "react";

export type FleetSidebarView = "machines" | "recent" | "active";

const STORAGE_KEY = "sidekick-fleet-sidebar-view";
const listeners = new Set<() => void>();

function isView(value: unknown): value is FleetSidebarView {
  return value === "machines" || value === "recent" || value === "active";
}

function read(): FleetSidebarView {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isView(stored) ? stored : "machines";
  } catch {
    return "machines";
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The sidebar's conversation view, remembered in this browser. */
export function useFleetSidebarView(): [
  FleetSidebarView,
  (view: FleetSidebarView) => void,
] {
  const view = React.useSyncExternalStore<FleetSidebarView>(
    subscribe,
    read,
    () => "machines",
  );
  const setView = React.useCallback((next: FleetSidebarView) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
    listeners.forEach((listener) => listener());
  }, []);
  return [view, setView];
}
