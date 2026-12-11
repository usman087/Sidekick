import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import type { Backend } from "#/api/backend-registry/types";
import type { AppConversation } from "#/api/conversation-service/agent-server-conversation-service.types";
import { ExecutionStatus } from "#/types/agent-server/core/base/common";
import { ConversationStatusDot } from "#/components/features/conversation-panel/conversation-status-dot";
import { NavigationLink } from "#/components/shared/navigation-link";
import { formatTimeDelta } from "#/utils/format-time-delta";
import { fleetConversationPath } from "./fleet-paths";

function statusLabelKey(status: AppConversation["execution_status"]): string {
  switch (status) {
    case ExecutionStatus.WAITING_FOR_CONFIRMATION:
      return I18nKey.FLEET$NEEDS_INPUT;
    case ExecutionStatus.RUNNING:
      return "COMMON$WORKING";
    case ExecutionStatus.FINISHED:
      return "COMMON$FINISHED";
    case ExecutionStatus.PAUSED:
      return "COMMON$PAUSED";
    case ExecutionStatus.ERROR:
    case ExecutionStatus.STUCK:
      return "COMMON$ERROR";
    case ExecutionStatus.IDLE:
      return I18nKey.AGENT_STATUS$WAITING_FOR_TASK;
    default:
      return "COMMON$STOPPED";
  }
}

interface FleetConversationRowProps {
  backend: Backend;
  isActiveBackend: boolean;
  conversation: AppConversation;
}

/**
 * One conversation under its machine. A conversation on the active backend
 * opens in place; one on another machine opens in a new tab pinned to that
 * machine, so this tab keeps its backend.
 */
export function FleetConversationRow({
  backend,
  isActiveBackend,
  conversation,
}: FleetConversationRowProps) {
  const { t } = useTranslation("openhands");
  const content = (
    <>
      <span className="mt-1">
        <ConversationStatusDot
          executionStatus={conversation.execution_status}
          sandboxStatus={conversation.sandbox_status}
          showTooltip={false}
        />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm text-foreground">
          {conversation.title || t(I18nKey.FLEET$UNTITLED)}
        </span>
        <span className="truncate text-xs text-muted">
          {t(statusLabelKey(conversation.execution_status))}
          {conversation.updated_at
            ? ` · ${formatTimeDelta(conversation.updated_at)}`
            : ""}
        </span>
      </span>
    </>
  );
  const className =
    "flex items-start gap-2 rounded-md px-2 py-1.5 hover:bg-contrast/5";

  if (isActiveBackend) {
    return (
      <NavigationLink
        to={`/conversations/${conversation.id}`}
        data-testid="fleet-conversation-row"
        className={className}
      >
        {content}
      </NavigationLink>
    );
  }
  return (
    <a
      href={fleetConversationPath(backend, conversation.id)}
      target="_blank"
      rel="noopener noreferrer"
      data-testid="fleet-conversation-row"
      className={className}
    >
      {content}
    </a>
  );
}
