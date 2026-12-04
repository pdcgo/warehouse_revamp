import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "../../../components/feedback/ConfirmDialog";
import { toaster } from "../../../components/feedback/Toaster";
import { rpcError } from "../../../api/clients";
import { useAppVersionList } from "../../../features/apps/queries";
import type { App } from "../../../gen/warehouse/app/v1/app_pb";

/** The most version names the delete confirm reads — CommonPagination's largest page. */
const NAMES_LIMIT = 200;

// HAPUS APLIKASI — the confirm names the versions that go with it (apps-prototype-is-accepted), read from the app's
// history when it opens (the list row carries only the newest); while they load it names the newest. Destructive, so the
// shared ConfirmDialog — centred on a phone too. ONE confirm for both places that delete an app: the list's ⋯ and the
// app's own page (which then goes back to Aplikasi — its `onDelete`).
export function DeleteAppConfirm({
  app,
  teamId,
  onClose,
  onDelete,
}: {
  app: App;
  teamId: bigint | undefined;
  onClose: () => void;
  onDelete: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const names = useAppVersionList({ teamId, appId: app.versionCount > 0 ? app.id : undefined, page: 1, pageSize: NAMES_LIMIT });
  const read = names.data?.versions.map((v) => v.version);
  const versions = read
    ? [...read, ...(app.versionCount > read.length ? [t("apps.deleteApp.andMore", { count: app.versionCount - read.length })] : [])]
    : [app.latestVersion?.version ?? "", "…"];

  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("apps.deleteApp.title")}
      message={
        app.versionCount > 0
          ? t("apps.deleteApp.message", { name: app.name, versions: versions.join(", ") })
          : t("apps.deleteApp.messageNone", { name: app.name })
      }
      confirmLabel={t("apps.deleteApp.confirm")}
      onConfirm={async () => {
        try {
          await onDelete();
          toaster.create({ type: "success", title: t("apps.deleteApp.deleted", { name: app.name }) });
        } catch (err) {
          toaster.create({ type: "error", title: rpcError(err) });
        }
        onClose();
      }}
    />
  );
}
