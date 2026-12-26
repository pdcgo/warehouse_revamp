import { useTranslation } from "react-i18next";
import { HStack, Span, Text } from "@chakra-ui/react";
import { ClipboardCheck } from "lucide-react";

import { IdentityCard } from "../../components/chrome/IdentityCard";
import type { OpnameSession } from "../../gen/warehouse/inventory/v1/opname_pb";
import { OpnamePlanBadge, OpnameScopeBadges } from "./OpnameBadges";

/** WHICH COUNT A DIALOG ACTS ON — its number and plan, over how far it has got (an-act-names-its-record-and-its-status-move). */
export function OpnameIdentityCard({ session, testId }: { session: OpnameSession; testId: string }) {
  const { t } = useTranslation();

  return (
    <IdentityCard
      icon={ClipboardCheck}
      title={<Span truncate>{t("opnameSession.detail.title", { id: session.id.toString() })}</Span>}
      under={
        <HStack gap="1.5" wrap="wrap" pt="0.5">
          <Text fontSize="xs" color="fg.muted">
            {t("opnameSession.table.progressValue", {
              counted: session.countedRowCount.toString(),
              rows: session.rowCount.toString(),
            })}
          </Text>
          <OpnameScopeBadges session={session} />
        </HStack>
      }
      status={<OpnamePlanBadge plan={session.plan} />}
      testId={testId}
    />
  );
}
