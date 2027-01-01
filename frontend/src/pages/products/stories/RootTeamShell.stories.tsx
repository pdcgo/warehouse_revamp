import type { Meta, StoryObj } from "@storybook/react-vite";
import type { RouteObject } from "react-router-dom";
import { Text } from "@chakra-ui/react";
import { expect, screen, waitFor, within } from "storybook/test";

import { routedPage } from "../../../../.storybook/pageStory";
import { productsNow } from "../../../../.storybook/productScenario";
import { CURRENT_TEAM_KEY } from "../../../features/team/TeamContext";
import { DesktopLayout } from "../../../layouts/desktop/DesktopLayout";
import { MobileLayout } from "../../../layouts/mobile/MobileLayout";
import { userEvent } from "../../../lib/userEventStory";
import {
  asAdministratorOnTheRootTeam,
  asRootOnTheRootTeam,
  asTheAdminTeam,
  at,
  elsewhere,
  melatiListed,
  rootProductsRoutes,
} from "./rootTeamKit";

// THE ROOT TEAM'S PRODUK IN THE APP'S FRAME (backlog #179, the-root-team-picks-a-selling-team-to-manage-its-products, as
// the-root-team-products-prototype-is-accepted drew it): the REAL shells (DesktopLayout, MobileLayout) — the sidebar and
// the phone's More sheet draw *Produk* for Root and the Administrator from nav.ts, and /products is the scope over the
// live screens. The page's behaviour stories are ./RootTeam.stories.tsx.
//
//   desktop  Root   Beranda · Analitik │ Tim · Kategori · Pengiriman · PRODUK · Inventaris │ …
//   phone    the bottom bar unchanged (Beranda · Tim · [workspace] · Inventaris · Lainnya); Produk in the More sheet

function shell(layout: "desktop" | "mobile"): RouteObject {
  return {
    path: "/",
    element: layout === "desktop" ? <DesktopLayout /> : <MobileLayout />,
    children: [{ index: true, element: <Text data-testid="at-home">at-home</Text> }, rootProductsRoutes(), elsewhere("*")],
  };
}
const desktopAt = (path: string) => routedPage([shell("desktop")], path);
const phoneAt = (path: string) => routedPage([shell("mobile")], path);

const DesktopHome = desktopAt("/");
const DesktopProducts = desktopAt("/products");
const DesktopMelati = desktopAt("/products?team=12");
const PhoneProducts = phoneAt("/products");
const PhoneMelati = phoneAt("/products?team=12");

const PHONE = { globals: { viewport: { value: "phone390" } } } as const;

const meta = {
  title: "Layouts/RootTeamProducts",
  component: DesktopLayout,
  parameters: {
    signedIn: true,
    dataRouter: true,
    layout: "fullscreen",
    viewport: { options: { phone390: { name: "Phone 390", styles: { width: "390px", height: "844px" }, type: "mobile" } } },
  },
  beforeEach: asRootOnTheRootTeam,
  render: () => <DesktopProducts />,
} satisfies Meta<typeof DesktopLayout>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The operations section's links, in order — the sidebar's `nav-section-nav.sectionOperations`. */
async function operationsLinks(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const section = await canvas.findByTestId("nav-section-nav.sectionOperations", {}, { timeout: 5000 });
  await waitFor(() => expect(within(section).getAllByRole("link").length).toBeGreaterThan(1));

  return within(section)
    .getAllByRole("link")
    .map((link) => link.getAttribute("href"));
}

/** The sidebar's Produk link, lit on every screen of the scope. */
async function produkIsLit(canvasElement: HTMLElement) {
  const produk = canvasElement.querySelector<HTMLAnchorElement>('[data-testid="nav-section-nav.sectionOperations"] a[href="/products"]');
  await expect(produk).not.toBeNull();
  await expect(produk).toHaveAttribute("aria-current", "page");
}

/** Root's sidebar has Produk, directly above Inventory, lit on /products — the page before a pick beside it. */
export const RootMenu: Story = {
  name: "Root's menu",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await operationsLinks(canvasElement)).toEqual(["/teams", "/categories", "/shipping", "/products", "/inventory", "/admin-suppliers"]);
    const produk = canvasElement.querySelector<HTMLAnchorElement>('[data-testid="nav-section-nav.sectionOperations"] a[href="/products"]')!;
    await expect(produk).toHaveTextContent("Products");
    await produkIsLit(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("root-products-pick-team")).toBeVisible(), { timeout: 5000 });
  },
};

/** The System Administrator's the same — above Inventory (they have no Shipping). */
export const AdministratorMenu: Story = {
  name: "Administrator's menu",
  beforeEach: asAdministratorOnTheRootTeam,
  play: async ({ canvasElement }) => {
    await expect(await operationsLinks(canvasElement)).toEqual(["/teams", "/categories", "/products", "/inventory", "/admin-suppliers"]);
  },
};

/** The admin team (TEAM_TYPE_ADMIN) is left as it is — no Produk. */
export const AdminTeamUnchanged: Story = {
  name: "Admin team unchanged",
  beforeEach: asTheAdminTeam,
  render: () => <DesktopHome />,
  play: async ({ canvasElement }) => {
    await expect(await operationsLinks(canvasElement)).toEqual(["/teams", "/categories", "/inventory", "/admin-suppliers"]);
  },
};

/** After a pick, in the frame: Toko Melati's list under the acting-as bar, and the SHELL STAYS THE ROOT TEAM'S — its
 * menu with Produk lit, its switcher card, no shell strip, and the session's team still the root team. */
export const DesktopAfterAPick: Story = {
  name: "Desktop · after a pick",
  render: () => <DesktopMelati />,
  play: async ({ canvasElement }) => {
    const canvas = await melatiListed(canvasElement);

    await expect(canvas.getByTestId("root-products-acting-as")).toBeVisible();
    await expect(await operationsLinks(canvasElement)).toEqual(["/teams", "/categories", "/shipping", "/products", "/inventory", "/admin-suppliers"]);
    await expect(canvas.queryByTestId("not-member-strip")).toBeNull();
    await produkIsLit(canvasElement);
    await expect(window.sessionStorage.getItem(CURRENT_TEAM_KEY)).toBe("1");
  },
};

/** A product page reached from the list, in the frame — Produk still lit, the shell still the root team's. */
export const DesktopProductPage: Story = {
  name: "Desktop · product page",
  render: () => <DesktopMelati />,
  play: async ({ canvasElement }) => {
    const canvas = await melatiListed(canvasElement);

    await userEvent.click(canvas.getByTestId("product-row-SL-01-BERAS-5K"));
    await waitFor(() => expect(canvas.getByTestId("product-detail-name")).toHaveTextContent("Beras Pandan Wangi 5kg"), {
      timeout: 8000,
    });
    await at(canvasElement, "/products/74?team=12");
    await produkIsLit(canvasElement);
    await expect(canvas.queryByTestId("not-member-strip")).toBeNull();
    await expect(window.sessionStorage.getItem(CURRENT_TEAM_KEY)).toBe("1");
  },
};

/** The new-product form, in the picked team (its code under SL-01). */
export const DesktopNewProduct: Story = {
  name: "Desktop · new product",
  render: () => <DesktopMelati />,
  play: async ({ canvasElement }) => {
    const canvas = await melatiListed(canvasElement);

    await userEvent.click(canvas.getByTestId("open-create-product"));
    await waitFor(() => expect(canvas.getByTestId("product-edit-sku-prefix")).toHaveTextContent("SL-01-"), { timeout: 8000 });
    await at(canvasElement, "/products/new?team=12");
    await produkIsLit(canvasElement);
  },
};

/** One Root write: an edit save from the product's page — back on the page, renamed, in Toko Melati's catalogue. */
export const DesktopEditSaved: Story = {
  name: "Desktop · edit saved",
  render: () => <DesktopMelati />,
  play: async ({ canvasElement }) => {
    const canvas = await melatiListed(canvasElement);

    await userEvent.click(canvas.getByTestId("product-row-SL-01-GULA-AREN"));
    await waitFor(() => expect(canvas.getByTestId("product-detail-name")).toHaveTextContent("Gula Aren Cair 500ml"), {
      timeout: 8000,
    });
    await userEvent.click(canvas.getByTestId("product-detail-edit"));
    const name = await canvas.findByTestId("product-edit-name", {}, { timeout: 5000 });
    await waitFor(() => expect(name).toHaveValue("Gula Aren Cair 500ml"));
    await userEvent.clear(name);
    await userEvent.type(name, "Gula Aren Cair 1L", { delay: 30 });
    await userEvent.click(canvas.getByTestId("product-edit-save"));

    await waitFor(() => expect(canvas.getByTestId("product-detail-name")).toHaveTextContent("Gula Aren Cair 1L"), {
      timeout: 8000,
    });
    await at(canvasElement, "/products/9171?team=12");
    await expect(productsNow().find((p) => p.id === 9171n)?.teamId).toBe(12n);
  },
};

/** Root's phone: the bottom bar unchanged, Produk in the More sheet — between Pengiriman and Inventaris. */
export const PhoneMenu: Story = {
  name: "Phone · menu",
  ...PHONE,
  render: () => <PhoneProducts />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bar = await canvas.findByTestId("bottom-nav", {}, { timeout: 5000 });
    const tabs = within(bar)
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"));
    await expect(tabs).toEqual(["/", "/teams", "/inventory"]);

    await userEvent.click(canvas.getByTestId("bottom-nav-more"));
    const sheet = await screen.findByTestId("menu-sheet", {}, { timeout: 5000 });
    await waitFor(() => expect(sheet.querySelector('a[href="/products"]')).not.toBeNull());
    await expect(sheet.querySelector('a[href="/products"]')).toHaveTextContent("Products");
    const links = [...sheet.querySelectorAll("a")].map((link) => link.getAttribute("href"));
    const produk = links.indexOf("/products");
    await expect(links.slice(produk - 1, produk + 2)).toEqual(["/shipping", "/products", "/inventory"]);
  },
};

/** The phone before a pick: the bar's picker at full width over the title, the prompt under it. */
export const PhoneBeforeAPick: Story = {
  name: "Phone · before a pick",
  ...PHONE,
  render: () => <PhoneProducts />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("root-products-pick-team")).toBeVisible(), { timeout: 5000 });
    const bar = canvas.getByTestId("root-products-scope-bar").getBoundingClientRect();
    const picker = canvas.getByTestId("root-products-team-picker").getBoundingClientRect();
    await expect(picker.width).toBeGreaterThan(bar.width - 40);
  },
};

/** The phone after a pick: the strip's words, the picker under them, Toko Melati's list as its blocks — nothing past
 * the phone's edge, the bottom bar unchanged. */
export const PhoneAfterAPick: Story = {
  name: "Phone · after a pick",
  ...PHONE,
  render: () => <PhoneMelati />,
  play: async ({ canvasElement }) => {
    const canvas = await melatiListed(canvasElement);

    await expect(canvas.getByTestId("root-products-acting-as")).toBeVisible();
    await expect(canvas.queryByTestId("not-member-strip")).toBeNull();
    const tabs = within(canvas.getByTestId("bottom-nav"))
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"));
    await expect(tabs).toEqual(["/", "/teams", "/inventory"]);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** The phone's product page, reached from the list — the pick in its address. */
export const PhoneProductPage: Story = {
  name: "Phone · product page",
  ...PHONE,
  render: () => <PhoneMelati />,
  play: async ({ canvasElement }) => {
    const canvas = await melatiListed(canvasElement);

    await userEvent.click(canvas.getByTestId("product-row-SL-01-BERAS-5K"));
    await waitFor(() => expect(canvas.getByTestId("product-detail-name")).toHaveTextContent("Beras Pandan Wangi 5kg"), {
      timeout: 8000,
    });
    await at(canvasElement, "/products/74?team=12");
  },
};

/** The phone's new-product form, in the picked team. */
export const PhoneNewProduct: Story = {
  name: "Phone · new product",
  ...PHONE,
  render: () => <PhoneMelati />,
  play: async ({ canvasElement }) => {
    const canvas = await melatiListed(canvasElement);

    await userEvent.click(canvas.getByTestId("open-create-product"));
    await waitFor(() => expect(canvas.getByTestId("product-edit-sku-prefix")).toHaveTextContent("SL-01-"), { timeout: 8000 });
    await at(canvasElement, "/products/new?team=12");
  },
};
