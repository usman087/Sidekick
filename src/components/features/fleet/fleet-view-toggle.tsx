import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import { SegmentedToggle } from "#/components/features/files-tab/segmented-toggle";
import type { FleetSidebarView } from "./fleet-sidebar-view";

interface FleetViewToggleProps {
  value: FleetSidebarView;
  onChange: (view: FleetSidebarView) => void;
  /** The single-machine list brings its own "Conversations" header. */
  showTitle: boolean;
}

export function FleetViewToggle({
  value,
  onChange,
  showTitle,
}: FleetViewToggleProps) {
  const { t } = useTranslation("openhands");
  return (
    <div className="flex flex-col gap-2 py-2 pl-1.5 pr-2.5">
      {showTitle && (
        <span className="text-sm font-medium text-muted">
          {t(I18nKey.SIDEBAR$CONVERSATIONS)}
        </span>
      )}
      <SegmentedToggle
        value={value}
        options={[
          { value: "machines", label: t(I18nKey.FLEET$VIEW_MACHINES) },
          { value: "recent", label: t(I18nKey.FLEET$VIEW_RECENT) },
          { value: "active", label: t(I18nKey.FLEET$VIEW_ACTIVE) },
        ]}
        onChange={onChange}
        ariaLabel={t(I18nKey.SIDEBAR$CONVERSATIONS)}
        testId="fleet-view-toggle"
        equalWidth
      />
    </div>
  );
}
