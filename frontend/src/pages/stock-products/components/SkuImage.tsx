import { useState } from "react";
import { Box, Icon, Image, Skeleton } from "@chakra-ui/react";
import { Package } from "lucide-react";

export type ImageState = "loading" | "fetched" | "error";

// A CARD'S PICTURE IN A BOX OF FIXED SIZE (owner, 2026-11-18: *"buatkan state loading | fetched | error, dan kasih width x
// height yang fixed agar tidak ada flicker ketika ganti state"*). The box is always 4:3 at the card's width, so the card
// never changes height as the picture goes from loading to fetched or to error; the picture is cropped to fill it.
//
//   loading → a skeleton             fetched → the picture, faded in            error → the package icon
//   (no url at all reads as error at once — there is nothing to wait for)
//
// The state belongs to ONE url: the caller keys this by `src`, so a new url starts over at loading. Nothing reads the
// <img> to guess whether it had finished — React listens for load before it sets `src`, so the event is never missed, and
// an SVG reports naturalWidth 0 even once loaded.
// What each url came to, for the page's life: a card mounted again (the table/cards switch, a page back) starts at the
// answer it already had — no skeleton flashing before a picture, or a "no picture" the browser already knows.
const settled = new Map<string, ImageState>();

export function SkuImage({ src, alt, testId }: { src: string; alt: string; testId: string }) {
  const [state, setState] = useState<ImageState>(src ? (settled.get(src) ?? "loading") : "error");
  const settle = (next: ImageState) => {
    settled.set(src, next);
    setState(next);
  };

  return (
    <Box position="relative" w="full" aspectRatio={4 / 3} bg="bg.muted" overflow="hidden" data-testid={testId} data-state={state}>
      {state === "loading" && <Skeleton position="absolute" inset="0" borderRadius="0" />}

      {state === "error" && (
        <Box position="absolute" inset="0" display="grid" placeItems="center">
          <Icon as={Package} boxSize="8" color="fg.subtle" />
        </Box>
      )}

      {src && state !== "error" && (
        <Image
          src={src}
          alt={alt}
          position="absolute"
          inset="0"
          w="full"
          h="full"
          objectFit="cover"
          opacity={state === "fetched" ? 1 : 0}
          transition="opacity 0.2s"
          onLoad={() => settle("fetched")}
          onError={() => settle("error")}
        />
      )}
    </Box>
  );
}
