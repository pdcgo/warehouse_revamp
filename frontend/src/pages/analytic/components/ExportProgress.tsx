import { useTranslation } from "react-i18next";
import { Button, HStack, Spinner, Text } from "@chakra-ui/react";

import type { ReportExportProgress } from "../useReportExport";

// WHILE THE FILE IS MADE (the-analytic-report-downloads-as-excel) — the rows read so far, then the writing, and a cancel.
// Under the page's title on both shells: a phone's Ekspor is only its icon, so the line is where it says what runs.
export function ExportProgress({ progress, onCancel }: { progress: ReportExportProgress; onCancel: () => void }) {
  const { t } = useTranslation();

  return (
    <HStack gap="2" fontSize="sm" color="fg.muted" role="status" data-testid="analytic-export-progress">
      <Spinner size="xs" />
      <Text data-testid="analytic-export-progress-text">
        {progress.writing
          ? t("analytic.export.writing", { count: progress.rows })
          : t("analytic.export.reading", { count: progress.rows })}
      </Text>
      <Button size="xs" variant="ghost" colorPalette="gray" onClick={onCancel} data-testid="analytic-export-cancel">
        {t("analytic.export.cancel")}
      </Button>
    </HStack>
  );
}
