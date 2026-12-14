import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, Center, Icon, Image } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";

import { appTileLetter, appTileTone } from "./appTile";

// AN APP'S ICON (apps-get-a-detail-page-an-icon-and-a-markdown-guide, *the icon*: *"small in the list row, larger on the
// detail page; no icon → the app's first letter on a coloured tile"*).
//
//   row     [S]  San Warehouse Extension         32px, rounded like an avatar's square
//   detail  [ S ]                                64px (56 on a phone)
//
// The picture when the app has one; the LETTER TILE when it has none OR its picture will not load (a deleted file, a
// dead link) — never the browser's broken-image glyph. The tile's colour is `appTileTone(name)` (appTile.ts), one pure
// function, so an app keeps its colour everywhere. Square, the corners rounded as a product's picture is.
//
// A BUILT-IN app with no uploaded icon (the-mcp-is-a-built-in-app, *its name, text, icon*: the `Bot` glyph on its tile)
// passes `glyph`: that glyph on the main tone's tile instead of the letter — an uploaded icon still wins.
//
// Test id `<testId>`, with `data-kind="image" | "letter" | "glyph"` and, on a letter tile, `data-tone` (the hue).

const SIZES = {
  row: { box: "8", font: "sm", radius: "l2", glyph: "4" },
  detail: { box: { base: "14", md: "16" }, font: { base: "xl", md: "2xl" }, radius: "l3", glyph: { base: "7", md: "8" } },
} as const;

export function AppIcon({
  name,
  url,
  size,
  glyph,
  testId,
}: {
  /** The app's name — the tile's letter and colour, and the picture's alt text. */
  name: string;
  /** The icon's address; empty or absent → the letter tile. */
  url?: string;
  size: keyof typeof SIZES;
  /** A built-in app's glyph (the MCP's `Bot`), drawn in place of the letter when there is no picture. */
  glyph?: LucideIcon;
  testId?: string;
}) {
  const { t } = useTranslation();
  const look = SIZES[size];
  // The address that failed to load — a new address tries again.
  const [failed, setFailed] = useState<string | null>(null);
  const showImage = !!url && failed !== url;

  if (showImage) {
    return (
      <Image
        src={url}
        alt={t("apps.icon.alt", { name })}
        boxSize={look.box}
        rounded={look.radius}
        objectFit="cover"
        flexShrink={0}
        bg="bg.muted"
        data-testid={testId}
        data-kind="image"
        onError={() => setFailed(url)}
      />
    );
  }

  if (glyph) {
    return (
      <Center
        boxSize={look.box}
        rounded={look.radius}
        flexShrink={0}
        bg="brand.subtle"
        color="brand.fg"
        aria-hidden="true"
        data-testid={testId}
        data-kind="glyph"
      >
        <Icon as={glyph} boxSize={look.glyph} />
      </Center>
    );
  }

  const tone = appTileTone(name);

  return (
    <Center
      boxSize={look.box}
      rounded={look.radius}
      flexShrink={0}
      bg={`${tone}.subtle`}
      color={`${tone}.fg`}
      fontSize={look.font}
      fontWeight="bold"
      lineHeight="1"
      userSelect="none"
      aria-hidden="true"
      data-testid={testId}
      data-kind="letter"
      data-tone={tone}
    >
      <Box as="span">{appTileLetter(name)}</Box>
    </Center>
  );
}
