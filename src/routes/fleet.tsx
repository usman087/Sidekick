import React from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Plus, RefreshCw } from "lucide-react";
import { I18nKey } from "#/i18n/declaration";
import {
  useFleetStatus,
  type FleetMachine,
} from "#/hooks/query/use-fleet-status";
import { useNavigation } from "#/context/navigation-context";
import { BackendStatusDot } from "#/components/features/backends/backend-status-dot";
import {
  FleetMachineCard,
  countByStatus,
} from "#/components/features/fleet/fleet-machine-card";
import { FleetConversationRow } from "#/components/features/fleet/fleet-conversation-row";
import { fleetLaunchPath } from "#/components/features/fleet/fleet-paths";
import { settingsLikeMainScrollClassName } from "#/utils/settings-like-page-layout-classes";

/** How many recent conversations each machine group shows. */
const GROUP_PREVIEW_LIMIT = 8;

function MachineGroup({
  machine,
  onNewTask,
}: {
  machine: FleetMachine;
  onNewTask: () => void;
}) {
  const { t } = useTranslation("openhands");
  const [open, setOpen] = React.useState(true);
  const conversations = machine.status?.conversations ?? [];
  const Chevron = open ? ChevronDown : ChevronRight;

  return (
    <section data-testid={`fleet-group-${machine.backend.id}`}>
      <div className="flex items-center gap-1.5 px-1 py-1">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
        >
          <Chevron width={14} height={14} className="shrink-0 text-muted" />
          <BackendStatusDot isConnected={machine.isOnline} />
          <span className="truncate text-sm font-medium text-foreground">
            {machine.backend.name}
          </span>
        </button>
        <span className="text-xs text-muted">{conversations.length}</span>
        <button
          type="button"
          onClick={onNewTask}
          disabled={machine.isOnline !== true}
          aria-label={t(I18nKey.FLEET$START_TASK)}
          title={t(I18nKey.FLEET$START_TASK)}
          data-testid={`fleet-group-new-task-${machine.backend.id}`}
          className="rounded p-0.5 text-muted hover:bg-contrast/10 hover:text-foreground disabled:opacity-40"
        >
          <Plus width={14} height={14} />
        </button>
      </div>
      {open && (
        <div className="flex flex-col pl-3">
          {machine.isOnline === false && (
            <span className="px-2 py-1 text-xs text-muted">
              {t(I18nKey.FLEET$UNREACHABLE)}
            </span>
          )}
          {machine.isOnline === true && conversations.length === 0 && (
            <span className="px-2 py-1 text-xs text-muted">
              {t(I18nKey.FLEET$NO_CONVERSATIONS)}
            </span>
          )}
          {conversations.slice(0, GROUP_PREVIEW_LIMIT).map((conversation) => (
            <FleetConversationRow
              key={conversation.id}
              backend={machine.backend}
              isActiveBackend={machine.isActive}
              conversation={conversation}
            />
          ))}
        </div>
      )}
    </section>
  );
}

/** /fleet: every registered backend at once, and a task box for each. */
export default function FleetPage() {
  const { t } = useTranslation("openhands");
  const machines = useFleetStatus();
  const queryClient = useQueryClient();
  const { navigate } = useNavigation();
  const [composerFor, setComposerFor] = React.useState<string | null>(null);

  const online = machines.filter((m) => m.isOnline === true).length;
  const running = machines.reduce((n, m) => n + countByStatus(m).running, 0);

  const startTask = (machine: FleetMachine, message: string) => {
    setComposerFor(null);
    if (machine.isActive) {
      navigate?.(fleetLaunchPath(null, message));
      return;
    }
    window.open(
      fleetLaunchPath(machine.backend, message),
      "_blank",
      "noopener,noreferrer",
    );
  };

  return (
    <div className="flex h-full min-h-0 w-full">
      <aside
        className="hidden w-72 shrink-0 flex-col gap-2 overflow-y-auto border-r border-control px-2 py-4 md:flex"
        data-testid="fleet-groups"
      >
        {machines.map((machine) => (
          <MachineGroup
            key={machine.backend.id}
            machine={machine}
            onNewTask={() => setComposerFor(machine.backend.id)}
          />
        ))}
      </aside>
      <main className={settingsLikeMainScrollClassName}>
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6">
          <header className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h1 className="text-xl font-semibold text-foreground">
                {t(I18nKey.FLEET$NAV_LABEL)}
              </h1>
              <p className="text-sm text-muted">{t(I18nKey.FLEET$SUBTITLE)}</p>
              {machines.length > 0 && (
                <p
                  className="text-sm text-foreground"
                  data-testid="fleet-summary"
                >
                  {t(I18nKey.FLEET$SUMMARY, {
                    online,
                    total: machines.length,
                    running,
                  })}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() =>
                queryClient.invalidateQueries({ queryKey: ["fleet-status"] })
              }
              aria-label={t(I18nKey.BUTTON$REFRESH)}
              title={t(I18nKey.BUTTON$REFRESH)}
              data-testid="fleet-refresh"
              className="rounded p-1.5 text-muted hover:bg-contrast/10 hover:text-foreground"
            >
              <RefreshCw width={16} height={16} />
            </button>
          </header>

          <h2 className="text-sm font-medium text-muted">
            {t(I18nKey.FLEET$MACHINES)}
          </h2>
          {machines.length === 0 ? (
            <p className="text-sm text-muted" data-testid="fleet-empty">
              {t(I18nKey.FLEET$NO_MACHINES)}
            </p>
          ) : (
            machines.map((machine) => (
              <FleetMachineCard
                key={machine.backend.id}
                machine={machine}
                isComposerOpen={composerFor === machine.backend.id}
                onToggleComposer={() =>
                  setComposerFor((current) =>
                    current === machine.backend.id ? null : machine.backend.id,
                  )
                }
                onStartTask={(message) => startTask(machine, message)}
              />
            ))
          )}
        </div>
      </main>
    </div>
  );
}
