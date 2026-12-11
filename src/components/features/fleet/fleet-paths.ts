import type { Backend } from "#/api/backend-registry/types";
import { withBackendSelectionParams } from "#/api/backend-registry/url-selection";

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
