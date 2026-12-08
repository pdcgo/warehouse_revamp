import { useTranslation } from "react-i18next";
import { Badge } from "@chakra-ui/react";
import { UploadedFileKind } from "../../gen/warehouse/settlement_importer/v1/settlement_importer_pb";

// HOW AN IMPORT ARRIVED — drawn only for an EXTENSION sync (the-extension-syncs-shopee-wallet-transactions, its *the
// record*): the transactions a person synced from the extension, kept like an upload with no file behind it. A file
// upload draws nothing, as before.
export function UploadedFileKindBadge({ kind, testId }: { kind: UploadedFileKind; testId: string }) {
  const { t } = useTranslation();

  if (kind !== UploadedFileKind.EXTENSION) return null;

  return (
    <Badge colorPalette="purple" variant="subtle" data-testid={testId}>
      {t("settlementImports.kind.extension")}
    </Badge>
  );
}
