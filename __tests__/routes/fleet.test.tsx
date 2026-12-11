import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { ServerClient } from "@openhands/typescript-client/clients";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FleetPage from "#/routes/fleet";
import AgentServerConversationService from "#/api/conversation-service/agent-server-conversation-service.api";
import type { AppConversation } from "#/api/conversation-service/agent-server-conversation-service.types";
import {
  __resetActiveStoreForTests,
  getActiveBackend,
} from "#/api/backend-registry/active-store";
import {
  ACTIVE_BACKEND_STORAGE_KEY,
  BACKENDS_STORAGE_KEY,
} from "#/api/backend-registry/storage";
import type { Backend } from "#/api/backend-registry/types";
import { ExecutionStatus } from "#/types/agent-server/core/base/common";

const laptop: Backend = {
  id: "laptop",
  name: "Laptop",
  host: "http://localhost:8000",
  apiKey: "k1",
  kind: "local",
};
const buildVm: Backend = {
  id: "build-vm",
  name: "Build VM",
  host: "http://10.0.0.5:8000",
  apiKey: "k2",
  kind: "local",
};
const deadVm: Backend = {
  id: "dead-vm",
  name: "Dead VM",
  host: "http://10.0.0.9:8000",
  apiKey: "k3",
  kind: "local",
};

const conversation = (
  id: string,
  title: string,
  executionStatus: ExecutionStatus,
): AppConversation =>
  ({
    id,
    title,
    execution_status: executionStatus,
    updated_at: "2026-12-11T08:00:00Z",
  }) as AppConversation;

function renderPage() {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={["/fleet"]}>
        <FleetPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("FleetPage", () => {
  beforeEach(() => {
    localStorage.setItem(
      BACKENDS_STORAGE_KEY,
      JSON.stringify([laptop, buildVm, deadVm]),
    );
    sessionStorage.setItem(
      ACTIVE_BACKEND_STORAGE_KEY,
      JSON.stringify({ backendId: laptop.id, orgId: null }),
    );
    __resetActiveStoreForTests();

    vi.spyOn(ServerClient.prototype, "getServerInfo").mockResolvedValue({
      uptime: 3600,
      idle_time: 0,
      version: "1.53.0",
    });
    vi.spyOn(
      AgentServerConversationService,
      "searchBackendConversations",
    ).mockImplementation(async (backend) => {
      if (backend.id === deadVm.id) throw new Error("connect ECONNREFUSED");
      if (backend.id === buildVm.id) {
        return {
          items: [
            conversation("c1", "Fix login bug", ExecutionStatus.RUNNING),
            conversation(
              "c2",
              "Review migration",
              ExecutionStatus.WAITING_FOR_CONFIRMATION,
            ),
          ],
          next_page_id: null,
        };
      }
      return { items: [], next_page_id: null };
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it("polls every machine at once and groups conversations by machine", async () => {
    renderPage();

    const vmGroup = await screen.findByTestId("fleet-group-build-vm");
    expect(await within(vmGroup).findByText("Fix login bug")).toBeVisible();
    expect(within(vmGroup).getByText("Review migration")).toBeVisible();

    // A conversation on another machine opens in a tab pinned to it.
    const [row] = within(vmGroup).getAllByTestId("fleet-conversation-row");
    expect(row).toHaveAttribute("href", "/conversations/c1?backend=build-vm");
    expect(row).toHaveAttribute("target", "_blank");

    const deadCard = screen.getByTestId("fleet-machine-dead-vm");
    expect(
      await within(deadCard).findByText("connect ECONNREFUSED"),
    ).toBeVisible();
    expect(
      within(deadCard).getByTestId("fleet-new-task-dead-vm"),
    ).toBeDisabled();

    expect(
      AgentServerConversationService.searchBackendConversations,
    ).toHaveBeenCalledTimes(3);
    expect(getActiveBackend().backend.id).toBe(laptop.id);
  });

  it("starts a task on another machine without switching this tab's backend", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const user = userEvent.setup();
    renderPage();

    const card = await screen.findByTestId("fleet-machine-build-vm");
    const startButton = within(card).getByTestId("fleet-new-task-build-vm");
    await vi.waitFor(() => expect(startButton).toBeEnabled());
    await user.click(startButton);
    await user.type(
      within(card).getByTestId("fleet-task-input-build-vm"),
      "Run the test suite",
    );
    await user.click(within(card).getByTestId("fleet-task-submit-build-vm"));

    expect(open).toHaveBeenCalledWith(
      "/launch?message=Run+the+test+suite&backend=build-vm",
      "_blank",
      "noopener,noreferrer",
    );
    expect(getActiveBackend().backend.id).toBe(laptop.id);
  });
});
