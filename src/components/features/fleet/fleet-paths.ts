import type { Backend } from "#/api/backend-registry/types";
import { withBackendSelectionParams } from "#/api/backend-registry/url-selection";
import {
  getActiveBackend,
  isNoBackend,
} from "#/api/backend-registry/active-store";
import { ACTIVE_BACKEND_STORAGE_KEY } from "#/api/backend-registry/storage";

/** A conversation link that pins a new tab to the machine that owns it. */
export function fleetConversationPath(
  backend: Backend,
  conversationId: string,
): string {
  return withBackendSelectionParams(`/conversations/${conversationId}`, {
    backend,
    orgId: null,
  });
}

/**
 * The launch route starts a conversation from `?message=` after a confirm
 * step. With the backend pinned in the URL, a new tab runs it on that machine
 * and the opener tab keeps its own active backend.
 */
export function fleetLaunchPath(backend: Backend | null, message: string) {
  const path = `/launch?${new URLSearchParams({ message }).toString()}`;
  return backend
    ? withBackendSelectionParams(path, { backend, orgId: null })
    : path;
}

export const FLEET_PATH = "/fleet";
export const FLEET_TASK_QUERY_PARAM = "task";

/** The machines page, optionally with one machine's task box open. */
export function fleetManagePath(backendId?: string): string {
  return backendId
    ? `${FLEET_PATH}?${new URLSearchParams({ [FLEET_TASK_QUERY_PARAM]: backendId }).toString()}`
    : FLEET_PATH;
}

/**
 * A tab opened with `?backend=` also writes that backend as the last-used
 * default in localStorage. A tab that never picked a backend itself reads
 * that default on reload, so it would follow the new tab. Pin this tab's
 * current backend in its own sessionStorage before opening another machine.
 */
export function keepThisTabOnActiveBackend(): void {
  const { backend, orgId } = getActiveBackend();
  if (isNoBackend(backend)) return;
  try {
    if (window.sessionStorage.getItem(ACTIVE_BACKEND_STORAGE_KEY)) return;
    window.sessionStorage.setItem(
      ACTIVE_BACKEND_STORAGE_KEY,
      JSON.stringify({ backendId: backend.id, orgId: orgId ?? null }),
    );
  } catch {
    /* ignore storage errors */
  }
}
