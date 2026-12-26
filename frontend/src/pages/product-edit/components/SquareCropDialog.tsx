import { useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, HStack, Icon, Image, Stack, Text } from "@chakra-ui/react";
import { Crop } from "lucide-react";

import { DialogSheet } from "../../../components/chrome/DialogSheet";
import { useIsMobile } from "../../../layouts/shell";
import { cutSquare, middleSquare, moveSquare, resizeSquare } from "./squarePhoto";
import type { Corner, Cut, Photo, Square } from "./squarePhoto";

const CORNERS: Corner[] = ["nw", "ne", "sw", "se"];

// A PICTURE THAT IS NOT SQUARE IS CUT BEFORE IT IS UPLOADED — the whole photo is on screen, what is left out dimmed:
//
//   Potong Gambar 1/3                    ×
//   Gambar produk harus persegi (1:1). …
//   ┌─────┏━━━━━━━━━┓─────┐
//   │░░░░░┃         ┃░░░░░│   the frame starts as the largest square, in the middle; it is dragged, and its corners
//   │░░░░░┃         ┃░░░░░│   make it smaller. It never leaves the photo.
//   └─────┗━━━━━━━━━┛─────┘
//                  [ Lewati ] [ Potong ]
//
// Several photos are asked about ONE AT A TIME; Lewati leaves that one out, × leaves out every one still to come. The frame
// is kept in the PHOTO'S pixels and drawn in percent, so it is right at any size on screen.
export function SquareCropDialog({
  photos,
  onDone,
}: {
  photos: Photo[];
  /** One answer per photo, in the same order: the square cut from it, or null for one left out. */
  onDone: (cut: (Cut | null)[]) => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [cut, setCut] = useState<(Cut | null)[]>([]);
  const photo = photos[cut.length]!;
  const [square, setSquare] = useState<Square>(() => photo.start ?? middleSquare(photo));
  const [busy, setBusy] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  // What is held, and where it was when it was taken — the frame, or one of its corners.
  const held = useRef<{ corner: Corner | null; x: number; y: number; from: Square; scale: number } | null>(null);

  function answer(one: Cut | null) {
    const next = [...cut, one];
    if (next.length === photos.length) {
      onDone(next);
      return;
    }
    setCut(next);
    const following = photos[next.length]!;
    setSquare(following.start ?? middleSquare(following));
  }

  async function take() {
    setBusy(true);
    const file = await cutSquare(photo, square);
    setBusy(false);
    answer(file && { file, square });
  }

  function hold(event: PointerEvent<HTMLElement>, corner: Corner | null) {
    if (event.button !== 0 || !boxRef.current) return;

    // A corner sits inside the frame: it is the corner that was taken, not both.
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    held.current = {
      corner,
      x: event.clientX,
      y: event.clientY,
      from: square,
      scale: photo.width / boxRef.current.getBoundingClientRect().width,
    };
  }

  function drag(event: PointerEvent<HTMLElement>) {
    const h = held.current;
    if (!h) return;

    const dx = (event.clientX - h.x) * h.scale;
    const dy = (event.clientY - h.y) * h.scale;
    setSquare(h.corner ? resizeSquare(photo, h.from, h.corner, dx, dy) : moveSquare(photo, h.from, dx, dy));
  }

  function letGo() {
    held.current = null;
  }

  // The arrows move the frame, + and − size it — a step is a fiftieth of the photo's shorter side.
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const step = Math.min(photo.width, photo.height) / 50;
    const moves: Record<string, Square> = {
      ArrowLeft: moveSquare(photo, square, -step, 0),
      ArrowRight: moveSquare(photo, square, step, 0),
      ArrowUp: moveSquare(photo, square, 0, -step),
      ArrowDown: moveSquare(photo, square, 0, step),
      "+": resizeSquare(photo, square, "se", step, step),
      "-": resizeSquare(photo, square, "se", -step, -step),
    };
    const next = moves[event.key];
    if (!next) return;

    event.preventDefault();
    setSquare(next);
  }

  const percent = (n: number, of: number) => `${(n / of) * 100}%`;
  const half = isMobile ? "1" : undefined;

  return (
    <DialogSheet
      open
      sheet={isMobile}
      onOpenChange={(open) => !open && onDone([...cut, ...photos.slice(cut.length).map(() => null)])}
      title={
        <>
          {t("products.crop.title")}
          {photos.length > 1 && (
            <Text as="span" color="fg.muted" fontWeight="normal" ms="2" data-testid="product-crop-position">
              {cut.length + 1}/{photos.length}
            </Text>
          )}
        </>
      }
      contentTestId="product-crop"
      body={
        <Stack gap="card">
          <Text color="fg.muted" fontSize="sm">
            {t("products.crop.hint")}
          </Text>
          <Box
            ref={boxRef}
            position="relative"
            overflow="hidden"
            borderRadius="l2"
            bg="bg.muted"
            mx="auto"
            w="full"
            // The whole photo, whatever its shape: as wide as the dialog, or as tall as half the screen.
            maxW={`calc(min(52dvh, 28rem) * ${photo.width / photo.height})`}
            aspectRatio={photo.width / photo.height}
            userSelect="none"
            data-testid="product-crop-photo"
          >
            <Image src={photo.img.src} alt="" w="full" h="full" draggable={false} pointerEvents="none" />
            <Box
              position="absolute"
              left={percent(square.x, photo.width)}
              top={percent(square.y, photo.height)}
              w={percent(square.size, photo.width)}
              h={percent(square.size, photo.height)}
              // What is left out is dimmed by the frame's own shadow, cut off at the photo's edge.
              boxShadow="0 0 0 100vmax rgb(0 0 0 / 0.55)"
              // In the main tone, not white: most product photos have a white ground.
              outline="2px solid"
              outlineColor="brand.solid"
              outlineOffset="-2px"
              cursor="move"
              touchAction="none"
              role="group"
              tabIndex={0}
              aria-label={t("products.crop.frame")}
              _focusVisible={{ outlineWidth: "3px", outlineOffset: "-3px" }}
              onKeyDown={onKeyDown}
              onPointerDown={(e) => hold(e, null)}
              onPointerMove={drag}
              onPointerUp={letGo}
              onPointerCancel={letGo}
              data-testid="product-crop-frame"
            >
              {/* The thirds, to place the product by. */}
              <Box position="absolute" insetX="0" top="33.33%" h="33.33%" borderBlockWidth="1px" borderColor="brand.solid/40" />
              <Box position="absolute" insetY="0" left="33.33%" w="33.33%" borderInlineWidth="1px" borderColor="brand.solid/40" />
              {CORNERS.map((corner) => (
                <Box
                  key={corner}
                  position="absolute"
                  // A thumb's room to take it, on the frame's own corner; what is drawn is the small mark in it.
                  boxSize="10"
                  top={corner.startsWith("n") ? "0" : undefined}
                  bottom={corner.startsWith("s") ? "0" : undefined}
                  left={corner.endsWith("w") ? "0" : undefined}
                  right={corner.endsWith("e") ? "0" : undefined}
                  cursor={corner === "nw" || corner === "se" ? "nwse-resize" : "nesw-resize"}
                  touchAction="none"
                  onPointerDown={(e) => hold(e, corner)}
                  data-testid={`product-crop-corner-${corner}`}
                >
                  <Box
                    position="absolute"
                    boxSize="5"
                    borderColor="brand.solid"
                    top={corner.startsWith("n") ? "0" : undefined}
                    bottom={corner.startsWith("s") ? "0" : undefined}
                    left={corner.endsWith("w") ? "0" : undefined}
                    right={corner.endsWith("e") ? "0" : undefined}
                    borderTopWidth={corner.startsWith("n") ? "5px" : undefined}
                    borderBottomWidth={corner.startsWith("s") ? "5px" : undefined}
                    borderLeftWidth={corner.endsWith("w") ? "5px" : undefined}
                    borderRightWidth={corner.endsWith("e") ? "5px" : undefined}
                  />
                </Box>
              ))}
            </Box>
          </Box>
        </Stack>
      }
      footer={
        <HStack gap="2" w={isMobile ? "full" : undefined}>
          <Button variant="outline" flex={half} disabled={busy} onClick={() => answer(null)} data-testid="product-crop-skip">
            {photos.length > 1 ? t("products.crop.skip") : t("common.cancel")}
          </Button>
          <Button colorPalette="brand" flex={half} loading={busy} onClick={() => void take()} data-testid="product-crop-take">
            <Icon as={Crop} boxSize="4" />
            {t("products.crop.take")}
          </Button>
        </HStack>
      }
    />
  );
}
