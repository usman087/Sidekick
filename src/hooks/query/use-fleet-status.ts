import React from "react";
import { useQueries } from "@tanstack/react-query";
import { ServerClient } from "@openhands/typescript-client/clients";
import {
  getSnapshot,
  subscribeActiveBackend,
} from "#/api/backend-registry/active-store";
import type { Backend } from "#/api/backend-registry/types";
import { getAgentServerClientOptions } from "#/api/agent-server-client-options";
import { getDisplayAgentServerVersion } from "#/api/agent-server-compatibility";
import AgentServerConversationService from "#/api/conversation-service/agent-server-conversation-service.api";
import type { AppConversation } from "#/api/conversation-service/agent-server-conversation-service.types";

/** How often the fleet page re-polls every machine. */
export const FLEET_POLL_INTERVAL_MS = 15_000;
/** Recent conversations fetched per machine. */
export const FLEET_CONVERSATION_LIMIT = 20;

export interface FleetMachineStatus {
  version: string | null;
  /** When the Agent Server started (epoch ms); local backends only. */
  startedAt: number | null;
  conversations: AppConversation[];
}

const LAST_SEEN_STORAGE_KEY = "sidekick-fleet-last-seen";

function readLastSeen(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(LAST_SEEN_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (typeof parsed !== "object" || parsed === null) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, number] => typeof entry[1] === "number",
      ),
    );
  } catch {
    return {};
  }
}

function writeLastSeen(id: string, at: number): void {
  try {
    window.localStorage.setItem(
      LAST_SEEN_STORAGE_KEY,
      JSON.stringify({ ...readLastSeen(), [id]: at }),
    );
  } catch {
    /* ignore quota errors */
  }
}

export interface FleetMachine {
  backend: Backend;
  isActive: boolean;
  isLoading: boolean;
  /** `null` until the first probe finishes. */
  isOnline: boolean | null;
  error: string | null;
  status: FleetMachineStatus | null;
  /** Last successful probe, remembered across reloads; `null` if never. */
  lastSeenAt: number | null;
}

async function probeBackend(backend: Backend): Promise<FleetMachineStatus> {
  // A local Agent Server answers /server_info; a cloud backend has no such
  // endpoint, so a successful conversation search is its health check.
  const versionPromise =
    backend.kind === "local"
      ? new ServerClient(
          getAgentServerClientOptions({
            host: backend.host,
            sessionApiKey: backend.apiKey || null,
            timeout: 5000,
          }),
        )
          .getServerInfo()
          .then((info) => ({
            version: getDisplayAgentServerVersion(info) ?? null,
            startedAt:
              typeof info.uptime === "number"
                ? Date.now() - info.uptime * 1000
                : null,
          }))
      : Promise.resolve({ version: null, startedAt: null });

  const [info, page] = await Promise.all([
    versionPromise,
    AgentServerConversationService.searchBackendConversations(
      backend,
      FLEET_CONVERSATION_LIMIT,
    ),
  ]);
  writeLastSeen(backend.id, Date.now());
  return { ...info, conversations: page.items };
}

/**
 * Poll every registered backend in parallel, independent of which one is
 * active. Failures stay on the fleet page: they do not feed the shared
 * backend health store, so an offline VM shown here is never disabled for
 * the rest of the app.
 */
export function useFleetStatus(): FleetMachine[] {
  const snapshot = React.useSyncExternalStore(
    subscribeActiveBackend,
    getSnapshot,
    getSnapshot,
  );
  const activeId = snapshot.active.backend.id;

  const results = useQueries({
    queries: snapshot.backends.map((backend) => ({
      queryKey: [
        "fleet-status",
        backend.id,
        backend.host,
        backend.connectionRevision ?? 0,
      ],
      queryFn: () => probeBackend(backend),
      refetchInterval: FLEET_POLL_INTERVAL_MS,
      retry: false,
      meta: { disableToast: true },
    })),
  });

  const lastSeen = readLastSeen();
  return snapshot.backends.map((backend, index) => {
    const result = results[index];
    let isOnline: boolean | null = null;
    if (result?.isSuccess) isOnline = true;
    else if (result?.isError) isOnline = false;
    return {
      backend,
      isActive: backend.id === activeId,
      isLoading: result?.isLoading ?? true,
      isOnline,
      error:
        result?.error instanceof Error
          ? result.error.message
          : result?.error
            ? String(result.error)
            : null,
      status: result?.data ?? null,
      lastSeenAt: lastSeen[backend.id] ?? null,
    };
  });
}
