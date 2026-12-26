import { Span, Text } from "@chakra-ui/react";
import { Grid3x3 } from "lucide-react";

import { IdentityCard } from "../../components/chrome/IdentityCard";
import type { Rack } from "../../gen/warehouse/inventory/v1/rack_pb";

/** WHICH RACK A DIALOG ACTS ON — its code, over its name when it has one (an-act-names-its-record-and-its-status-move). */
export function RackIdentityCard({ rack, testId }: { rack: Rack; testId: string }) {
  return (
    <IdentityCard
      icon={Grid3x3}
      title={<Span truncate>{rack.code}</Span>}
      under={
        rack.name && (
          <Text fontSize="xs" color="fg.muted" lineClamp={1}>
            {rack.name}
          </Text>
        )
      }
      testId={testId}
    />
  );
}
