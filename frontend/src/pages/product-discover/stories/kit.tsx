import { within } from "storybook/test";

import { products } from "../../../../.storybook/fixtures";
import { LocationProbe, type StoryEntry, asTeam, routedPage } from "../../../../.storybook/pageStory";
import { discoverStockSample, liveProducts, patchProduct } from "../../../../.storybook/productStub";
import { asRole } from "../../../../.storybook/sessionScenario";
import { marksForStory } from "../../../../.storybook/teamMarkStub";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { DiscoverProductsPage } from "../index";

// WHAT EVERY DISCOVER-PRODUCTS STORY FILE SHARES — the page's stories are split by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` holds Default and Mobile, this folder one file
// per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads the rest from here.
//
// The cross-team browse (#106): every team's products, as a grid of cards, each naming its owner — with its filters in
// a panel beside the grid (discover-filters-in-a-side-panel) and the cross price on every card
// (discover-shows-the-cross-price).
//
// The stub's ProductDiscover ignores `team_id` exactly as the server does — the current team is the authorizing scope,
// never a filter — so all 48 fixture products are on offer: four named ones across three teams, then team 15's big
// catalogue. At the page's default of 20 that is pages of 20, 20 and 8.

export const SELLING_TEAM = 12n;

const byName = (name: string) => products.find((p) => p.name === name)!;

export const KOPI = byName("Kopi Arabika 250g"); // the warehouse's (11)
export const TEH = byName("Teh Melati 100g");
export const GULA = byName("Gula Pasir 1kg"); // the priority team's (13)
export const BERAS = byName("Beras Pandan Wangi 5kg"); // team 12's — the team standing here

/** Gudang Cabang (WH-02) — the second warehouse; only team 15's sample batches are held there. */
export const CABANG = 14n;

/**
 * The page under its own router, opened at `entry`, with the router's query string beside it (`location-search`) — for
 * a story that reads the filters written to the URL or opens the page with them already in it. Pair with
 * `parameters: { dataRouter: true }`.
 */
export const AtDiscoverWith = (entry: StoryEntry) =>
  routedPage(
    [
      {
        path: "/products/discover",
        element: (
          <>
            <DiscoverProductsPage />
            <LocationProbe hidden />
          </>
        ),
      },
    ],
    entry,
  );
export const AtDiscover = AtDiscoverWith("/products/discover");
/** Discover opened on Semua — `?division=all`, the whole catalogue whatever the teams' marks. */
export const AtDiscoverAll = AtDiscoverWith("/products/discover?division=all");

/** Toko Kenanga (SL-02) — the fixtures' priority team AND a research team; Gula (73) is its one product, marked Riset. */
export const KENANGA = 13n;

/**
 * THE DISCOVER STORIES BROWSE THE WHOLE CATALOGUE — so no team is a priority team for them, and the page opens on Semua,
 * its default while none is (a-research-team-marks-its-research-products). Toko Kenanga stays a RESEARCH team, so Gula
 * still reads Riset. A story about Prioritas marks Kenanga back (`withAPriorityTeam`).
 */
export const withNoPriorityTeam = () => marksForStory(KENANGA, { priorityProduct: false });
/** Toko Kenanga a priority team again, as the fixtures hold it — Discover opens on Prioritas, Gula alone. */
export const withAPriorityTeam = () => marksForStory(KENANGA, { priorityProduct: true });

/** Everything in a file's meta but its title. */
export const DISCOVER_PRODUCTS_META = {
  component: DiscoverProductsPage,
  parameters: { signedIn: true },
  beforeEach: () => {
    asTeam(SELLING_TEAM)();
    asRole(Role.SELLING_OWNER)();
    withNoPriorityTeam();
  },
};

export async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId(`discover-card-${KOPI.productCode}`, {}, { timeout: 4000 });
  return canvas;
}

export const cards = (canvas: ReturnType<typeof within>) => canvas.queryAllByTestId(/^discover-card-/);

// THE DESIGN AS THE OWNER ASKED IT — a product locked to other teams is ON Discover, with its badge (owner: *"lock bukan
// min di default tidak ada"*): Teh Melati is locked here, and this stub's ProductDiscover answers locked products, though
// the server does not send one yet (pending.ts `locked`). Kopi carries a minimum.
export const withALockedProduct = () => {
  patchProduct(TEH.id, { crossLocked: true });
};

// TWO MINIMUMS ON PAGE 1, each over stock in BOTH warehouses (team 15's sample batches, the figures DiscoverStockByIds
// answers): UNDER keeps a minimum one above its every-warehouse total — in force, Terkunci; AT keeps exactly its total —
// open (a-minimum-closes-only-under-it), though its Gudang Pusat units alone are under it, so a badge reading one
// warehouse would say Terkunci.
const inBoth = liveProducts()
  .slice(0, 20)
  .filter((p) => p.teamId === 15n)
  .filter((p) => discoverStockSample(p.id, 11n).readyQty > 0n && discoverStockSample(p.id, 14n).readyQty > 0n);

export const UNDER = inBoth[0]!;
export const AT = inBoth[1]!;
export const totalOf = (id: bigint) => discoverStockSample(id, 0n).totalReadyQty;

/** Teh locked by its owner, UNDER's minimum in force, AT exactly at its minimum — the three lock badges, and Kunci's split. */
export const withTheThreeLocks = () => {
  withALockedProduct();
  patchProduct(UNDER.id, { reservedStock: Number(totalOf(UNDER.id)) + 1 });
  patchProduct(AT.id, { reservedStock: Number(totalOf(AT.id)) });
};
