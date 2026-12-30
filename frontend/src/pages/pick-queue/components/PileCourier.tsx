import { Box, Flex, Icon } from "@chakra-ui/react";
import { useQueries } from "@tanstack/react-query";
import { ReceiptText } from "lucide-react";

import { key, referenceQuery } from "../../../api/queryClient";
import { BrandLogo, courierLogo } from "../../../components/badges/BrandLogo";
import { IconHint } from "../../../components/feedback/IconHint";
import { lookupLabel } from "../../../features/picking/labelLookup";
import { useShippingCatalogue } from "../../../features/shipping/catalogue";

// WHOSE PARCEL EACH RESI OF THE PILE IS — the courier's logo before it, so the eye looks for the right label.
//
// Cari di Tumpukan matches a scan against the written list alone; only this picture asks the server, and nothing waits for
// it: until an answer, and for a resi of no order here, the row keeps the receipt icon.
//
// ⚠ ONE LOOKUP PER RESI (lookupLabel) — no read takes several labels yet. A pile is long, so only a few run at a time.
const AT_ONCE = 6;

let running = 0;
const waiting: (() => void)[] = [];

async function aFewAtATime<T>(job: () => Promise<T>): Promise<T> {
  if (running >= AT_ONCE) await new Promise<void>((resolve) => waiting.push(resolve));
  else running += 1;

  try {
    return await job();
  } finally {
    const next = waiting.shift();
    // The place is handed over, not given back, while somebody waits for it.
    if (next) next();
    else running -= 1;
  }
}

/** Each resi's courier id, by the resi as written — missing until it is known, and for one with no courier. */
export function usePileCouriers(warehouseId: bigint | undefined, codes: string[], enabled: boolean): Map<string, bigint> {
  const reads = useQueries({
    queries: codes.map((code) => ({
      queryKey: key.orders(warehouseId, { labelCourier: code }),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        aFewAtATime(async () => {
          // Closed, or off the list, while it waited its turn.
          signal.throwIfAborted();
          const { live, cancelled } = await lookupLabel(warehouseId!, code);
          return (live[0] ?? cancelled[0])?.shipmentChannelId ?? 0n;
        }),
      enabled: enabled && warehouseId !== undefined,
      retry: false,
      ...referenceQuery,
    })),
  });

  return new Map(codes.flatMap((code, i) => (reads[i]?.data ? [[code, reads[i].data] as const] : [])));
}

/** The picture before a resi — its courier's logo, or the receipt icon. One width, so the resi line up. */
export function PileCourier({ channelId, found }: { channelId: bigint | undefined; found: boolean }) {
  const { couriers } = useShippingCatalogue();
  const channel = channelId === undefined ? undefined : couriers.find((courier) => courier.id === channelId);

  return (
    <Flex w="10" flexShrink={0} justify="center" align="center">
      {channel && courierLogo(channel.code) ? (
        <IconHint hint={channel.name}>
          <Box as="span" role="img" aria-label={channel.name} display="inline-flex">
            <BrandLogo courier={channel.code} size="md" />
          </Box>
        </IconHint>
      ) : (
        <Icon as={ReceiptText} boxSize="4" color={found ? "success.fg" : "fg.muted"} />
      )}
    </Flex>
  );
}
