import type { ReactNode } from "react";
import { Badge } from "@chakra-ui/react";

// A COUNT IN PCS, HIGHLIGHTED — and only the count; the words around it stay plain (the restock accept page's mark).
export function PcsMark({ tone, testId, children }: { tone: string; testId?: string; children: ReactNode }) {
  return (
    <Badge colorPalette={tone} variant="subtle" size="md" fontWeight="bold" flexShrink={0} data-tone={tone} data-testid={testId}>
      {children}
    </Badge>
  );
}
