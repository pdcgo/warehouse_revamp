import { Box } from "@chakra-ui/react";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";

import anteraja from "../../assets/brands/courier/anteraja.png";
import gosend from "../../assets/brands/courier/gosend.png";
import grabexpress from "../../assets/brands/courier/grabexpress.png";
import idexpress from "../../assets/brands/courier/idexpress.png";
import jne from "../../assets/brands/courier/jne.png";
import jnt from "../../assets/brands/courier/jnt.svg";
import jntcargo from "../../assets/brands/courier/jntcargo.png";
import lex from "../../assets/brands/courier/lex.png";
import lion from "../../assets/brands/courier/lion.png";
import ncs from "../../assets/brands/courier/ncs.png";
import ninja from "../../assets/brands/courier/ninja.png";
import pos from "../../assets/brands/courier/pos.svg";
import sap from "../../assets/brands/courier/sap.svg";
import sicepat from "../../assets/brands/courier/sicepat.png";
import spx from "../../assets/brands/courier/spx.png";
import tiki from "../../assets/brands/courier/tiki.png";
import wahana from "../../assets/brands/courier/wahana.png";
import blibli from "../../assets/brands/marketplace/blibli.png";
import bukalapak from "../../assets/brands/marketplace/bukalapak.png";
import lazada from "../../assets/brands/marketplace/lazada.png";
import shopee from "../../assets/brands/marketplace/shopee.png";
import tiktok from "../../assets/brands/marketplace/tiktok.svg";
import tokopedia from "../../assets/brands/marketplace/tokopedia.png";

// A MARKETPLACE AND A COURIER CARRY THEIR LOGO (owner: *"jnt pakai logo tulisan jnt, yang tulisan ncs warna biru,
// lainnya oke"*, a-marketplace-and-a-courier-carry-their-logo). The logo sits BEFORE the name and never replaces it —
// the name is what a person reads and what a test finds; the logo is how the eye finds it in a column of twenty.
//
//   [🟧 Shopee]   [JNE JNE]   [J&T J&T]        square: an app icon or a symbol, 16 × 16
//                  ^^^ ^^^                     wide: a brand that IS a wordmark (JNE, J&T, J&T Cargo, TIKI, NCS, Grab, LEX), 32 × 12
//
// Drawn as a decorative BACKGROUND on a span, never an <img>: it is not read aloud (the name beside it already is), and
// it is never caught by something looking for a row's picture (a product's photo, a resi's preview).
// In dark mode it sits on a small white plate — the dark-blue wordmarks (JNE, Pos, NCS, TIKI) vanish on a dark badge.
// The files and where each came from: src/assets/brands/CREDITS.md.

type Shape = "square" | "wide";

interface Logo {
  src: string;
  shape: Shape;
}

const MARKETPLACE_LOGOS: Partial<Record<Marketplace, Logo>> = {
  [Marketplace.SHOPEE]: { src: shopee, shape: "square" },
  [Marketplace.TOKOPEDIA]: { src: tokopedia, shape: "square" },
  [Marketplace.LAZADA]: { src: lazada, shape: "square" },
  [Marketplace.TIKTOK]: { src: tiktok, shape: "square" },
  [Marketplace.BLIBLI]: { src: blibli, shape: "square" },
  [Marketplace.BUKALAPAK]: { src: bukalapak, shape: "square" },
};

// Keyed by the courier CODE — the stable key a shipment stores; the name is editable. A courier's badge is gray, so
// its logo is its only colour.
// Every code the shipment service seeds has one (its migrations 00001 and 00002); the tail are couriers the owner
// approved ahead of a channel for them.
const COURIER_LOGOS: Record<string, Logo> = {
  jne: { src: jne, shape: "wide" },
  jnt: { src: jnt, shape: "wide" },
  sicepat: { src: sicepat, shape: "square" },
  spx: { src: spx, shape: "square" },
  grabexpress: { src: grabexpress, shape: "wide" },
  jntcargo: { src: jntcargo, shape: "wide" },
  lex: { src: lex, shape: "wide" },
  gosend: { src: gosend, shape: "square" },
  anteraja: { src: anteraja, shape: "square" },
  ninja: { src: ninja, shape: "square" },
  pos: { src: pos, shape: "square" },
  tiki: { src: tiki, shape: "wide" },
  wahana: { src: wahana, shape: "square" },
  lion: { src: lion, shape: "square" },
  idexpress: { src: idexpress, shape: "square" },
  sap: { src: sap, shape: "square" },
  ncs: { src: ncs, shape: "wide" },
};

/** A marketplace's logo, or undefined for one with none (Other, an unrecognised value). */
export function marketplaceLogo(m: Marketplace): Logo | undefined {
  return MARKETPLACE_LOGOS[m];
}

/** A courier's logo by its code, or undefined for a code with none (a courier added after this map was written). */
export function courierLogo(code: string): Logo | undefined {
  return COURIER_LOGOS[code];
}

export const description =
  "A marketplace's or a courier's logo, drawn before its name — a square app icon or symbol (16 × 16), or a wordmark (32 × 12) for a brand that is one (JNE, J&T, J&T Cargo, TIKI, NCS, Grab, LEX). Decorative: never an <img>, never read aloud, the name beside it says what it is; on a small white plate in dark mode. Draws nothing for a marketplace or a code with no logo (Other, a new courier).";

// The logo is as tall as the LINE it sits on: `sm` beside 12px text (a badge's own size), `md` beside 14px text (a
// picker's option, where the name is read at the field's size), `lg` alone in a card's picture.
const SIZES = {
  sm: { square: "4", wideW: "8", wideH: "3" },
  md: { square: "5", wideW: "10", wideH: "3.5" },
  lg: { square: "8", wideW: "12", wideH: "5" },
} as const;

export interface BrandLogoProps {
  /** A marketplace's logo. */
  marketplace?: Marketplace;
  /** A courier's logo, by its code (`jne`, `jnt`, …). */
  courier?: string;
  /** `sm` (16 × 16, a wordmark 32 × 12) beside 12px text — the default; `md` (20 × 20, 40 × 14) beside 14px text; `lg` (32 × 32, 48 × 20) in a picture. */
  size?: keyof typeof SIZES;
}

export function BrandLogo({ marketplace, courier, size = "sm" }: BrandLogoProps) {
  const logo =
    marketplace !== undefined ? marketplaceLogo(marketplace) : courier ? courierLogo(courier) : undefined;
  if (!logo) return null;

  const wide = logo.shape === "wide";
  const key = marketplace !== undefined ? `marketplace-${marketplace}` : `courier-${courier}`;
  const box = SIZES[size];

  return (
    <Box
      as="span"
      aria-hidden
      display="inline-block"
      flexShrink={0}
      w={wide ? box.wideW : box.square}
      h={wide ? box.wideH : box.square}
      borderRadius="sm"
      bgSize="contain"
      bgRepeat="no-repeat"
      bgPos="center"
      _dark={{ bgColor: "white", p: "1px", backgroundOrigin: "content-box" }}
      // Inline, so the URL is never read as a token reference — an inlined SVG is a data: URL full of punctuation.
      style={{ backgroundImage: `url("${logo.src}")` }}
      data-testid={`brand-logo-${key}`}
    />
  );
}
