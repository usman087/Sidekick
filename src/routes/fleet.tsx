import React from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useSearchParams } from "react-router";
import { I18nKey } from "#/i18n/declaration";
import {
  useFleetStatus,
  type FleetMachine,
} from "#/hooks/query/use-fleet-status";
import { useNavigation } from "#/context/navigation-context";
import {
  FleetMachineCard,
  countByStatus,
} from "#/components/features/fleet/fleet-machine-card";
import {
  FLEET_TASK_QUERY_PARAM,
  fleetLaunchPath,
  keepThisTabOnActiveBackend,
} from "#/components/features/fleet/fleet-paths";
import { settingsLikeMainScrollClassName } from "#/utils/settings-like-page-layout-classes";

/** /fleet: every registered machine, its health, and a task box for each. */
export default function FleetPage() {
  const { t } = useTranslation("openhands");
  const machines = useFleetStatus();
  const queryClient = useQueryClient();
  const { navigate } = useNavigation();
  const [searchParams] = useSearchParams();
  // The sidebar's per-machine "+" lands here with that machine's box open.
  const [composerFor, setComposerFor] = React.useState<string | null>(
    searchParams.get(FLEET_TASK_QUERY_PARAM),
  );
  const requestedComposer = searchParams.get(FLEET_TASK_QUERY_PARAM);
  React.useEffect(() => {
    if (requestedComposer) setComposerFor(requestedComposer);
  }, [requestedComposer]);

  const online = machines.filter((m) => m.isOnline === true).length;
  const running = machines.reduce((n, m) => n + countByStatus(m).running, 0);

  const startTask = (machine: FleetMachine, message: string) => {
    setComposerFor(null);
    if (machine.isActive) {
      navigate?.(fleetLaunchPath(null, message));
      return;
    }
    keepThisTabOnActiveBackend();
    window.open(
      fleetLaunchPath(machine.backend, message),
      "_blank",
      "noopener,noreferrer",
    );
  };

  return (
    <div className="flex h-full min-h-0 w-full">
      <main className={settingsLikeMainScrollClassName}>
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6">
          <header className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h1 className="text-xl font-semibold text-foreground">
                {t(I18nKey.FLEET$MANAGE_MACHINES)}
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
