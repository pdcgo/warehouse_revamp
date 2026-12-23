import type { RouteObject } from "react-router-dom";
import { Text } from "@chakra-ui/react";
import { useLocation } from "react-router-dom";
import { expect, screen, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam } from "../../../../.storybook/pageStory";
import { patchProduct, productsForStory } from "../../../../.storybook/productStub";
import { productsNow } from "../../../../.storybook/productScenario";
import { asAdminTeam, asPlatformOnly, ADMIN_TEAM } from "../../../../.storybook/sessionScenario";
import { ROOT_PRODUCTS_SCOPE } from "../../../features/products/rootTeamProducts";
import { RootTeamScope } from "../../../features/team/RootTeamScope";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { ProductDetailPage } from "../../product-detail";
import { ProductEditPage } from "../../product-edit";
import { ProductsPage } from "../index";

// WHAT THE ROOT TEAM'S PRODUK STORIES SHARE (backlog #179, the-root-team-picks-a-selling-team-to-manage-its-products) —
// ./RootTeam.stories.tsx (the page, behaviour) and ./RootTeamShell.stories.tsx (the menu, and the screens in the app's
// frame). The routes are router.tsx's: the scope (features/team/RootTeamScope.tsx) as a layout route over the live
// list, archive, product page and form.
//
// Who stands in front of it: Root (or the System Administrator), a member of the ROOT team alone (team 1), on it — the
// stub's TeamAccessList then answers the root team only, and the picked team is entered as a team they are not in.
//
// Toko Melati (team 12, team code SL-01), six products as its catalogue — the three fixtures under composed codes, and
// three more (reset by preview.tsx's beforeEach with the rest of the catalogue):
//
//   SL-01-BERAS-5K    Beras Pandan Wangi 5kg      (fixture 74)
//   SL-01-TEPUNG-1K   Tepung Terigu 1kg           (fixture 75)
//   SL-01-KECAP-600   Kecap Manis 600ml           (fixture 76)
//   SL-01-GULA-AREN   Gula Aren Cair 500ml        9171
//   SL-01-MINYAK-KLP  Minyak Kelapa 1L            9172
//   SL-01-SAMBAL-200  Sambal Bawang 200g          9173

export const ROOT_TEAM = 1n;
export const MELATI = 12n;

// Once per story: a story's own `beforeEach` (the Administrator's) runs after the file's, and both seed.
function seedMelati() {
  if (productsNow().some((p) => p.id === 9171n)) return;
  patchProduct(74n, { productCode: "SL-01-BERAS-5K" });
  patchProduct(75n, { productCode: "SL-01-TEPUNG-1K" });
  patchProduct(76n, { productCode: "SL-01-KECAP-600" });
  productsForStory(
    { id: 9171n, teamId: MELATI, productCode: "SL-01-GULA-AREN", name: "Gula Aren Cair 500ml" },
    { id: 9172n, teamId: MELATI, productCode: "SL-01-MINYAK-KLP", name: "Minyak Kelapa 1L" },
    { id: 9173n, teamId: MELATI, productCode: "SL-01-SAMBAL-200", name: "Sambal Bawang 200g" },
  );
}

/** A `beforeEach`: Root, in the root team, Toko Melati's catalogue seeded. */
export function asRootOnTheRootTeam() {
  asPlatformOnly(Role.ROOT)();
  asTeam(ROOT_TEAM)();
  seedMelati();
}

/** A `beforeEach`: the System Administrator, in the root team — the same reach as Root. */
export function asAdministratorOnTheRootTeam() {
  asPlatformOnly(Role.ADMINISTRATOR)();
  asTeam(ROOT_TEAM)();
  seedMelati();
}

/** A `beforeEach`: Root on the root team who ALSO holds a role in Toko Melati — they act there as that member. */
export function asRootAlsoInMelati() {
  asPlatformOnly(Role.ROOT, [MELATI])();
  asTeam(ROOT_TEAM)();
  seedMelati();
}

/** A `beforeEach`: the admin team's Owner on the admin team (TEAM_TYPE_ADMIN) — left as it is. */
export function asTheAdminTeam() {
  asAdminTeam(Role.ADMIN_OWNER)();
  asTeam(ADMIN_TEAM.id)();
}

/** The router's path and query, off the review — what a story reads to see where a link went. */
function PathProbe() {
  const { pathname, search } = useLocation();

  return (
    <Text data-testid="location-path" srOnly>
      {pathname + search}
    </Text>
  );
}

/** router.tsx's products routes: the scope as a pathless layout route over the live screens. */
export function rootProductsRoutes(): RouteObject {
  return {
    element: (
      <>
        <RootTeamScope spec={ROOT_PRODUCTS_SCOPE} />
        <LocationProbe hidden />
        <PathProbe />
      </>
    ),
    children: [
      { path: "products", element: <ProductsPage /> },
      { path: "products/archived", element: <ProductsPage archived /> },
      { path: "products/new", element: <ProductEditPage /> },
      { path: "products/:productId", element: <ProductDetailPage /> },
      { path: "products/:productId/edit", element: <ProductEditPage /> },
    ],
  };
}

/** A route the screens link to that these stories do not draw. */
export function elsewhere(path: string): RouteObject {
  return { path, element: <Text data-testid="at-elsewhere">at-elsewhere</Text> };
}

/** Pick a selling team in the scope bar's picker, by its team code (TeamSelect portals its list — `screen`). */
export async function pickSellingTeam(canvasElement: HTMLElement, teamCode: string) {
  const field = await within(canvasElement).findByTestId("root-products-team-picker", {}, { timeout: 5000 });
  await userEvent.click(within(field).getByRole("combobox"));

  const id = `team-select-option-${teamCode}`;
  const visible = () => screen.queryAllByTestId(id).find((o) => o.checkVisibility());
  await waitFor(() => expect(visible()).toBeDefined(), { timeout: 5000 });
  const option = visible()!;
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
}

/** The picked team's list, loaded — its six rows on screen. */
export async function melatiListed(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("product-row-SL-01-BERAS-5K", {}, { timeout: 8000 });
  await waitFor(() => expect(canvas.getAllByTestId(/^product-row-SL-01-[A-Z0-9-]+$/)).toHaveLength(6), { timeout: 5000 });
  return canvas;
}

/** The router stands at `path` — its path and query, exactly. */
export async function at(canvasElement: HTMLElement, path: string) {
  await waitFor(() => expect(within(canvasElement).getByTestId("location-path").textContent).toBe(path), { timeout: 5000 });
}
