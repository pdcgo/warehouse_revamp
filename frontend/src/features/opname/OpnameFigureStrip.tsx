import type { ReactNode } from "react";
import { Box, Grid, Text } from "@chakra-ui/react";

export interface OpnameFigure {
  label: string;
  value: ReactNode;
  testId?: string;
}

/**
 * A COUNT'S FIGURES, SIDE BY SIDE ON A GREY GROUND — *Sistem 5 · Hitungan 3 · Selisih −2*. The same strip on the watch
 * page's phone card, on the counting page's card and on a product being finalized.
 */
export function OpnameFigureStrip({ figures, testId }: { figures: OpnameFigure[]; testId?: string }) {
  return (
    <Grid
      templateColumns={`repeat(${figures.length}, minmax(0, 1fr))`}
      bg="bg.muted"
      borderRadius="l2"
      py="2"
      w="full"
      data-testid={testId}
    >
      {figures.map((figure) => (
        <Box key={figure.label} minW="0" textAlign="center">
          <Text fontSize="xs" color="fg.muted">
            {figure.label}
          </Text>
          <Text as="div" fontWeight="bold" fontVariantNumeric="tabular-nums" data-testid={figure.testId}>
            {figure.value}
          </Text>
        </Box>
      ))}
    </Grid>
  );
}
