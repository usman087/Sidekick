import React from "react";
import { useTranslation } from "react-i18next";
import { Monitor, Cloud } from "lucide-react";
import { I18nKey } from "#/i18n/declaration";
import type { FleetMachine } from "#/hooks/query/use-fleet-status";
import { ExecutionStatus } from "#/types/agent-server/core/base/common";
import { BackendStatusDot } from "#/components/features/backends/backend-status-dot";
import { BrandButton } from "#/components/features/settings/brand-button";
import { formatTimeDelta } from "#/utils/format-time-delta";
import { cn } from "#/utils/utils";

export function countByStatus(machine: FleetMachine) {
  const conversations = machine.status?.conversations ?? [];
  return {
    total: conversations.length,
    running: conversations.filter(
      (c) => c.execution_status === ExecutionStatus.RUNNING,
    ).length,
    waiting: conversations.filter(
      (c) => c.execution_status === ExecutionStatus.WAITING_FOR_CONFIRMATION,
    ).length,
  };
}

interface FleetMachineCardProps {
  machine: FleetMachine;
  isComposerOpen: boolean;
  onToggleComposer: () => void;
  onStartTask: (message: string) => void;
}

/** One registered backend: reachability, runtime facts, and a task box. */
export function FleetMachineCard({
  machine,
  isComposerOpen,
  onToggleComposer,
  onStartTask,
}: FleetMachineCardProps) {
  const { t } = useTranslation("openhands");
  const [message, setMessage] = React.useState("");
  const { backend, isOnline, status, lastSeenAt, isActive } = machine;
  const counts = countByStatus(machine);
  const Icon = backend.kind === "cloud" ? Cloud : Monitor;

  const facts: string[] =
    backend.kind === "cloud" ? [t(I18nKey.BACKEND$CLOUD_TITLE)] : [];
  if (isOnline === true) {
    facts.push(t(I18nKey.FLEET$ONLINE));
    if (status?.startedAt != null) {
      facts.push(
        t(I18nKey.FLEET$UPTIME, {
          time: formatTimeDelta(new Date(status.startedAt)),
        }),
      );
    }
    if (status?.version) facts.push(`v${status.version}`);
  } else if (isOnline === false) {
    facts.push(t(I18nKey.FLEET$UNREACHABLE));
    facts.push(
      lastSeenAt
        ? t(I18nKey.FLEET$LAST_SEEN, {
            time: formatTimeDelta(new Date(lastSeenAt)),
          })
        : t(I18nKey.FLEET$NEVER_SEEN),
    );
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = message.trim();
    if (!trimmed) return;
    onStartTask(trimmed);
    setMessage("");
  };

  return (
    <div
      data-testid={`fleet-machine-${backend.id}`}
      className="flex flex-col gap-3 rounded-lg border border-control bg-base-secondary px-4 py-3"
    >
      <div className="flex items-start gap-3">
        <span className="relative mt-0.5 text-muted">
          <Icon width={20} height={20} />
          <BackendStatusDot
            isConnected={isOnline}
            className="absolute -bottom-0.5 -right-0.5"
          />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-medium text-foreground">
              {backend.name}
            </span>
            {isActive && (
              <span className="rounded-full border border-border px-1.5 py-0.5 text-3xs text-text-dim">
                {t(I18nKey.FLEET$ACTIVE_BADGE)}
              </span>
            )}
          </span>
          <span className="truncate text-xs text-muted">{backend.host}</span>
          <span className="text-xs text-muted">{facts.join(" · ")}</span>
          {isOnline === true && (
            <span
              className="text-xs text-foreground"
              data-testid="fleet-machine-counts"
            >
              {t(I18nKey.FLEET$STATUS_COUNTS, counts)}
            </span>
          )}
          {isOnline === false && machine.error && (
            <span className="truncate text-xs text-status-error">
              {machine.error}
            </span>
          )}
        </div>
        <BrandButton
          type="button"
          variant={isComposerOpen ? "secondary" : "primary"}
          testId={`fleet-new-task-${backend.id}`}
          isDisabled={isOnline !== true}
          onClick={onToggleComposer}
        >
          {t(I18nKey.FLEET$START_TASK)}
        </BrandButton>
      </div>
      {isComposerOpen && (
        <form onSubmit={submit} className="flex flex-col gap-2">
          <textarea
            // The launch route keeps the first 500 characters of a message.
            maxLength={500}
            rows={3}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder={t(I18nKey.FLEET$TASK_PLACEHOLDER, {
              name: backend.name,
            })}
            data-testid={`fleet-task-input-${backend.id}`}
            className={cn(
              "w-full resize-y rounded-md border border-control bg-background px-3 py-2 text-sm text-foreground",
              "placeholder:text-muted focus:outline-none focus:ring-1 focus:ring-primary",
            )}
          />
          <div className="flex justify-end">
            <BrandButton
              type="submit"
              variant="primary"
              testId={`fleet-task-submit-${backend.id}`}
              isDisabled={!message.trim()}
            >
              {t(I18nKey.FLEET$START_TASK)}
            </BrandButton>
          </div>
        </form>
      )}
    </div>
  );
}
