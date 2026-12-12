import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { ServerClient } from "@openhands/typescript-client/clients";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarConversationList } from "#/components/features/sidebar/sidebar-conversation-list";
import AgentServerConversationService from "#/api/conversation-service/agent-server-conversation-service.api";
import type { AppConversation } from "#/api/conversation-service/agent-server-conversation-service.types";
import { __resetActiveStoreForTests } from "#/api/backend-registry/active-store";
import {
  ACTIVE_BACKEND_STORAGE_KEY,
  BACKENDS_STORAGE_KEY,
} from "#/api/backend-registry/storage";
import type { Backend } from "#/api/backend-registry/types";
import { ExecutionStatus } from "#/types/agent-server/core/base/common";

vi.mock("#/components/features/conversation-panel/conversation-panel", () => ({
  ConversationPanel: () => <div data-testid="conversation-panel" />,
}));
vi.mock("#/hooks/query/use-conversation-project", () => ({
  useProjectView: () => null,
}));

const backend = (id: string, name: string): Backend => ({
  id,
  name,
  host: `http://${id}:8000`,
  apiKey: "k",
  kind: "local",
});
const laptop = backend("laptop", "Laptop");
const buildVm = backend("build-vm", "Build VM");

const conversation = (
  id: string,
  title: string,
  updatedAt: string,
): AppConversation =>
  ({
    id,
    title,
    execution_status: ExecutionStatus.IDLE,
    updated_at: updatedAt,
  }) as AppConversation;

function renderList() {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter>
        <SidebarConversationList collapsed={false} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function registerBackends(backends: Backend[]) {
  localStorage.setItem(BACKENDS_STORAGE_KEY, JSON.stringify(backends));
  sessionStorage.setItem(
    ACTIVE_BACKEND_STORAGE_KEY,
    JSON.stringify({ backendId: backends[0].id, orgId: null }),
  );
  __resetActiveStoreForTests();
}

describe("SidebarConversationList across machines", () => {
  beforeEach(() => {
    vi.spyOn(ServerClient.prototype, "getServerInfo").mockResolvedValue({
      uptime: 60,
      idle_time: 0,
      version: "1.53.0",
    });
    vi.spyOn(
      AgentServerConversationService,
      "searchBackendConversations",
    ).mockImplementation(async ({ id }) => ({
      items:
        id === laptop.id
          ? [conversation("a1", "Laptop older", "2026-12-10T08:00:00Z")]
          : [conversation("b1", "VM newest", "2026-12-11T08:00:00Z")],
      next_page_id: null,
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it("keeps the single-machine list when only one machine is registered", () => {
    registerBackends([laptop]);
    renderList();

    expect(screen.getByTestId("conversation-panel")).toBeInTheDocument();
    expect(screen.queryByTestId("fleet-view-toggle")).not.toBeInTheDocument();
  });

  it("groups conversations under each machine, then lists them by recent", async () => {
    registerBackends([laptop, buildVm]);
    const user = userEvent.setup();
    renderList();

    const vmGroup = await screen.findByTestId("fleet-group-build-vm");
    expect(await within(vmGroup).findByText("VM newest")).toBeVisible();
    expect(
      within(screen.getByTestId("fleet-group-laptop")).getByText(
        "Laptop older",
      ),
    ).toBeVisible();

    await user.click(screen.getByRole("radio", { name: "FLEET$VIEW_RECENT" }));

    const rows = within(
      screen.getByTestId("fleet-sidebar-recent"),
    ).getAllByTestId("fleet-conversation-row");
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining("VM newest"),
      expect.stringContaining("Laptop older"),
    ]);
    expect(rows[0]).toHaveTextContent("Build VM");

    await user.click(screen.getByRole("radio", { name: "FLEET$VIEW_ACTIVE" }));
    expect(screen.getByTestId("conversation-panel")).toBeInTheDocument();
  });
});
