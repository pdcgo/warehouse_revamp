import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { SimpleGrid, Span, Stack, StackSeparator } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { FileText, Grid3x3, Tag } from "lucide-react";

import { Fact } from "../../../components/chrome/DetailSection";
import { InfoFact } from "../../../components/chrome/InfoFact";
import type { Rack } from "../../../gen/warehouse/inventory/v1/rack_pb";
import { useIsMobile } from "../../../layouts/shell";

/**
 * THE RACK'S OWN RECORD — one under the other in the card beside the rest, in one row in the card under it; on a phone a list
 * by icons, as a batch's.
 */
export function RackFacts({ rack, beside }: { rack: Rack; beside: boolean }) {
  const { t } = useTranslation();
  const phone = useIsMobile();

  const facts: { key: string; label: string; icon: LucideIcon; value: string }[] = [
    { key: "code", label: t("racks.detail.code"), icon: Grid3x3, value: rack.code },
    { key: "name", label: t("racks.detail.name"), icon: Tag, value: rack.name },
    { key: "description", label: t("racks.detail.description"), icon: FileText, value: rack.description },
  ];
  // None is a dash (Fact's and InfoFact's own), never a blank.
  const shown = (key: string, value: string): ReactNode => value && <Span data-testid={`rack-info-${key}`}>{value}</Span>;

  return phone ? (
    <Stack gap="3" separator={<StackSeparator />} data-testid="rack-info-facts">
      {facts.map((fact) => (
        <InfoFact key={fact.key} label={fact.label} icon={fact.icon}>
          {shown(fact.key, fact.value)}
        </InfoFact>
      ))}
    </Stack>
  ) : (
    <SimpleGrid columns={beside ? 1 : 3} gap="card" data-testid="rack-info-facts">
      {facts.map((fact) => (
        <Fact key={fact.key} label={fact.label}>
          {shown(fact.key, fact.value)}
        </Fact>
      ))}
    </SimpleGrid>
  );
}
