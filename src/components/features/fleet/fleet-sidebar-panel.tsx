import React from "react";
import { useTranslation } from "react-i18next";
import { Server } from "lucide-react";
import { I18nKey } from "#/i18n/declaration";
import { useFleetStatus } from "#/hooks/query/use-fleet-status";
import { useNavigation } from "#/context/navigation-context";
import { useOptionalConversationId } from "#/hooks/use-conversation-id";
import { NavigationLink } from "#/components/shared/navigation-link";
import { FleetMachineGroup } from "./fleet-machine-group";
import { FleetConversationRow } from "./fleet-conversation-row";
import type { FleetSidebarView } from "./fleet-sidebar-view";
import { fleetManagePath } from "./fleet-paths";

interface FleetSidebarPanelProps {
  view: Exclude<FleetSidebarView, "active">;
}

/**
 * The sidebar's conversation list across every registered machine: grouped
 * under each machine, or one list ordered by recent activity.
 */
export function FleetSidebarPanel({ view }: FleetSidebarPanelProps) {
  const { t } = useTranslation("openhands");
  const machines = useFleetStatus();
  const { navigate } = useNavigation();
  const { conversationId } = useOptionalConversationId();

  const recent = React.useMemo(
    () =>
      machines
        .flatMap((machine) =>
          (machine.status?.conversations ?? []).map((conversation) => ({
            machine,
            conversation,
          })),
        )
        .sort((a, b) =>
          (b.conversation.updated_at ?? "").localeCompare(
            a.conversation.updated_at ?? "",
          ),
        ),
    [machines],
  );

  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden pr-2.5 custom-scrollbar-always"
      data-testid={`fleet-sidebar-${view}`}
    >
      {view === "machines" &&
        machines.map((machine) => (
          <FleetMachineGroup
            key={machine.backend.id}
            machine={machine}
            selectedConversationId={conversationId}
            onNewTask={() => navigate?.(fleetManagePath(machine.backend.id))}
          />
        ))}
      {view === "recent" && (
        <div className="flex flex-col">
          {recent.length === 0 && (
            <span className="px-2 py-1 text-xs text-muted">
              {t(I18nKey.FLEET$NO_CONVERSATIONS)}
            </span>
          )}
          {recent.map(({ machine, conversation }) => (
            <FleetConversationRow
              key={`${machine.backend.id}:${conversation.id}`}
              backend={machine.backend}
              isActiveBackend={machine.isActive}
              conversation={conversation}
              machineName={machine.backend.name}
              isSelected={
                machine.isActive && conversation.id === conversationId
              }
            />
          ))}
        </div>
      )}
      <NavigationLink
        to={fleetManagePath()}
        data-testid="fleet-manage-machines-link"
        className="mt-2 flex items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted hover:bg-contrast/5 hover:text-foreground"
      >
        <Server width={14} height={14} />
        {t(I18nKey.FLEET$MANAGE_MACHINES)}
      </NavigationLink>
    </div>
  );
}
