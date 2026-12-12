import React from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { I18nKey } from "#/i18n/declaration";
import type { FleetMachine } from "#/hooks/query/use-fleet-status";
import { BackendStatusDot } from "#/components/features/backends/backend-status-dot";
import { FleetConversationRow } from "./fleet-conversation-row";

/** How many recent conversations each machine group shows. */
const GROUP_PREVIEW_LIMIT = 8;

interface FleetMachineGroupProps {
  machine: FleetMachine;
  selectedConversationId?: string | null;
  onNewTask: () => void;
}

/** A machine's header with its most recent conversations nested under it. */
export function FleetMachineGroup({
  machine,
  selectedConversationId,
  onNewTask,
}: FleetMachineGroupProps) {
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
              isSelected={
                machine.isActive && conversation.id === selectedConversationId
              }
            />
          ))}
        </div>
      )}
    </section>
  );
}
