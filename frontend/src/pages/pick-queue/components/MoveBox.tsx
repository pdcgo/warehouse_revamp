import { Children } from "react";
import type { ReactNode } from "react";
import { Box, Button, Flex, Icon, SimpleGrid, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";

import { orderStatusMeta } from "../../../components/badges/OrderStatusBadge";
import type { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { WarehouseStatusBadge } from "../../../features/picking/WarehouseStatusBadge";

/**
 * A STATUS AND HOW MANY OF THE TICKED ORDERS, IN ONE PILL of the status's own colour — so with several side by side each
 * number is read with its own status: `( [Pengambilan] ② )`.
 */
export function StatusCount({ status, n, testId }: { status: OrderStatus; n: number; testId?: string }) {
  return (
    <Flex
      as="span"
      display="inline-flex"
      align="center"
      maxW="full"
      p="0.5"
      rounded="full"
      colorPalette={orderStatusMeta(status)?.color ?? "gray"}
      borderWidth="1px"
      borderColor="colorPalette.muted"
      bg="colorPalette.subtle"
      // The badge follows the pill's round ends.
      css={{ "& > :first-of-type": { borderRadius: "full" } }}
    >
      <WarehouseStatusBadge status={status} />
      <Box
        as="span"
        display="inline-flex"
        alignItems="center"
        justifyContent="center"
        flexShrink={0}
        minW="5"
        h="5"
        px="1.5"
        rounded="full"
        bg="brand.solid"
        color="brand.contrast"
        textStyle="xs"
        fontWeight="bold"
        fontVariantNumeric="tabular-nums"
        data-testid={testId}
      >
        {n}
      </Box>
    </Flex>
  );
}

/** How many of the ticked orders a bulk button takes, after its label — drawn only when it does not take them all. */
export function TakesCount({ n, of, solid = false, testId }: { n: number; of: number; solid?: boolean; testId: string }) {
  if (n >= of) return null;

  return (
    <Box
      as="span"
      display="inline-flex"
      alignItems="center"
      justifyContent="center"
      minW="5"
      h="5"
      px="1.5"
      rounded="full"
      textStyle="xs"
      fontWeight="bold"
      bg={solid ? "whiteAlpha.300" : "bg.emphasized"}
      data-testid={testId}
    >
      {n}
    </Box>
  );
}

/** The boxes of a status popup, two to a row — a row left with one is filled with an empty dashed box. */
export function MoveBoxes({ children, emptyTestId }: { children: ReactNode; emptyTestId: string }) {
  return (
    <SimpleGrid columns={2} gap="2">
      {children}
      {Children.toArray(children).length % 2 === 1 && (
        <Box borderWidth="1px" borderStyle="dashed" rounded="l2" aria-hidden data-testid={emptyTestId} />
      )}
    </SimpleGrid>
  );
}

/** ONE MOVE AS A BOX — the status the orders land in as its badge, then the act's icon and name. */
export function MoveBox({
  to,
  count,
  icon,
  label,
  palette = "gray",
  main = false,
  disabled,
  testId,
  onClick,
}: {
  to: OrderStatus;
  /** How many of the ticked orders it takes, in a pill with the badge — absent for one order's own popup. */
  count?: number;
  icon: LucideIcon;
  label: string;
  palette?: "gray" | "brand" | "warning";
  /** The step's main act — on the main tone's palest ground. */
  main?: boolean;
  disabled?: boolean;
  testId: string;
  onClick: () => void;
}) {
  return (
    <Button
      variant="outline"
      colorPalette={palette}
      bg={main ? "brand.subtle" : undefined}
      flexDirection="column"
      alignItems="flex-start"
      justifyContent="flex-start"
      gap="2"
      h="auto"
      minW="0"
      px="2.5"
      py="3"
      whiteSpace="normal"
      textAlign="start"
      disabled={disabled}
      data-testid={testId}
      onClick={onClick}
    >
      {count === undefined ? <WarehouseStatusBadge status={to} /> : <StatusCount status={to} n={count} testId={`${testId}-count`} />}
      <Flex align="flex-start" gap="2" minW="0">
        <Icon as={icon} boxSize="4" mt="0.5" flexShrink={0} />
        <Text lineHeight="short">{label}</Text>
      </Flex>
    </Button>
  );
}
