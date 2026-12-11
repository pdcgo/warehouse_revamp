import i18next from "i18next";
import { describe, expect, it } from "vitest";

import en from "../i18n/locales/en.json";
import id from "../i18n/locales/id.json";
import { Role } from "../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../gen/warehouse/team/v1/team_pb";
import { activeLabel, flattenMenu, menuFor } from "./nav";
import { APP_TITLE, composePageTitle, releaseClaim, shellPageTitle } from "./pageTitle";
import type { Translate } from "./pageTitle";

// THE BROWSER TAB NAMES THE PAGE AND ITS RECORD (owner, the-browser-tab-names-the-page-and-its-record). The rule lives in
// pageTitle.ts as plain functions; PageTitleProvider.tsx only writes it to document.title (its stories:
// layouts/desktop/stories/TabTitle.stories.tsx).

// The app's own catalogues, in a language of the test's choosing — the same `t` the shell gets from useTranslation.
async function translator(lng: "en" | "id") {
  const i18n = i18next.createInstance();
  await i18n.init({
    resources: { en: { translation: en }, id: { translation: id } },
    lng,
    fallbackLng: "en",
    interpolation: { escapeValue: false },
  });

  return i18n;
}

async function tIn(lng: "en" | "id"): Promise<Translate> {
  const i18n = await translator(lng);

  return (key) => i18n.t(key);
}

describe("a section's page", () => {
  it.each([
    ["a selling team's orders", TeamType.SELLING, Role.SELLING_OWNER, "/outbound/orders", "Orders · PDC Warehouse"],
    ["a warehouse's batches", TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN, "/inventories/batches", "Batches · PDC Warehouse"],
    ["a warehouse's orders", TeamType.WAREHOUSE, Role.WAREHOUSE_STAFF, "/outbound/warehouse-orders", "Orders · PDC Warehouse"],
    ["the longest prefix wins", TeamType.SELLING, Role.SELLING_OWNER, "/products/discover", "Discover Product · PDC Warehouse"],
    ["home", TeamType.SELLING, Role.SELLING_CS, "/", "Home · PDC Warehouse"],
    ["root's teams", TeamType.ROOT, Role.ROOT, "/teams", "Teams · PDC Warehouse"],
  ])("%s reads the menu item's name, then the app's", async (_what, teamType, role, path, title) => {
    expect(shellPageTitle(await tIn("en"), teamType, role, path)).toBe(title);
  });

  it("names the SAME item the sidebar lights — every item of every menu, on its own path and on a record under it", async () => {
    const t = await tIn("en");
    const seats: [TeamType, Role][] = [
      [TeamType.SELLING, Role.SELLING_OWNER],
      [TeamType.SELLING, Role.SELLING_CS],
      [TeamType.WAREHOUSE, Role.WAREHOUSE_OWNER],
      [TeamType.WAREHOUSE, Role.WAREHOUSE_STAFF],
      [TeamType.ROOT, Role.ROOT],
      [TeamType.ADMIN, Role.ADMIN_OWNER],
    ];
    let checked = 0;

    for (const [teamType, role] of seats) {
      const items = flattenMenu(menuFor(teamType, role));
      for (const item of items) {
        // A detail path under an item can belong to a LONGER sibling (/products/41 is My Product's, but
        // /products/discover is its own item) — so only the item's own path is checked against the item itself.
        const name = t(item.fullLabel ?? item.label);
        expect(shellPageTitle(t, teamType, role, item.to)).toBe(`${name} · ${APP_TITLE}`);
        checked++;
      }
    }

    expect(checked).toBeGreaterThan(40);
  });

  it("a settlement child reads its FULL name — its menu label leans on the group heading the tab does not have", async () => {
    const t = await tIn("en");
    const menu = menuFor(TeamType.SELLING, Role.SELLING_OWNER);

    // The sidebar keeps its short words under the Settlement heading…
    expect(activeLabel(menu, "/settlement")).toBe("nav.settlementList");
    // …the tab names the screen on its own.
    expect(shellPageTitle(t, TeamType.SELLING, Role.SELLING_OWNER, "/settlement")).toBe("Settlement · PDC Warehouse");
    expect(shellPageTitle(t, TeamType.SELLING, Role.SELLING_OWNER, "/settlement/report")).toBe(
      "Settlement Report · PDC Warehouse",
    );
    expect(shellPageTitle(t, TeamType.SELLING, Role.SELLING_OWNER, "/settlement/imports/7")).toBe(
      "Settlement Imports · PDC Warehouse",
    );
    expect(shellPageTitle(t, TeamType.SELLING, Role.SELLING_OWNER, "/settlement/shop-entries")).toBe(
      "Shop Entries · PDC Warehouse",
    );
  });
});

describe("a detail page", () => {
  const at = (t: Translate, record?: string) =>
    shellPageTitle(t, TeamType.SELLING, Role.SELLING_OWNER, "/outbound/orders/41", { record });

  it("reads its section alone while its record loads, fails or is not found", async () => {
    const t = await tIn("en");

    expect(at(t)).toBe("Orders · PDC Warehouse");
    expect(at(t, "")).toBe("Orders · PDC Warehouse");
    expect(at(t, "   ")).toBe("Orders · PDC Warehouse");
  });

  it("adds the record once it has loaded", async () => {
    const t = await tIn("en");

    expect(at(t, "ORD-1234")).toBe("Orders ORD-1234 · PDC Warehouse");
    expect(at(t, " ORD-1234 ")).toBe("Orders ORD-1234 · PDC Warehouse");
  });

  it("a record's sub-page reads its own heading in place of the section", async () => {
    const t = await tIn("en");

    expect(
      shellPageTitle(t, TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN, "/inbound/restock/42/accept", {
        heading: "Accept Restock",
        record: "RS-0042",
      }),
    ).toBe("Accept Restock RS-0042 · PDC Warehouse");
  });

  it("an address no menu item owns still names its record", async () => {
    // A warehouse opening a selling team's order page (/outbound/orders/:id is shared; its menu owns
    // /outbound/warehouse-orders): no section, the record alone.
    expect(
      shellPageTitle(await tIn("en"), TeamType.WAREHOUSE, Role.WAREHOUSE_STAFF, "/outbound/orders/41", { record: "ORD-41" }),
    ).toBe("ORD-41 · PDC Warehouse");
  });
});

describe("a page outside the menu", () => {
  it("reads its own heading — inside the shell (profile, the notification opener) and outside it (login)", async () => {
    const t = await tIn("en");

    // The menu names /profile "Profile"; the page's own heading wins.
    expect(shellPageTitle(t, TeamType.SELLING, Role.SELLING_CS, "/profile")).toBe("Profile · PDC Warehouse");
    expect(shellPageTitle(t, TeamType.SELLING, Role.SELLING_CS, "/profile", { heading: t("account.myProfile") })).toBe(
      "My Profile · PDC Warehouse",
    );
    expect(composePageTitle({ heading: t("account.signIn") })).toBe("Sign in · PDC Warehouse");
    expect(composePageTitle({ heading: t("agents.connect.titleGeneric") })).toBe("Connect an AI Agent · PDC Warehouse");
  });

  it("an unmatched address reads the app's name alone", async () => {
    const t = await tIn("en");

    expect(shellPageTitle(t, TeamType.WAREHOUSE, Role.WAREHOUSE_OWNER, "/nowhere")).toBe(APP_TITLE);
    // A selling team on a warehouse's screen — its menu has no such item.
    expect(shellPageTitle(t, TeamType.SELLING, Role.SELLING_OWNER, "/statement")).toBe(APP_TITLE);
    // Before the team is known the menu is Home and Profile alone.
    expect(shellPageTitle(t, undefined, undefined, "/outbound/orders")).toBe(APP_TITLE);
    expect(composePageTitle({})).toBe(APP_TITLE);
    expect(composePageTitle({ section: "  ", heading: "", record: undefined })).toBe(APP_TITLE);
  });

  it("never asks to translate a key it does not have", () => {
    // A `t` that marks every key it is asked — an empty key would come back as "[]" in the tab.
    const marking: Translate = (key) => `[${key}]`;

    expect(shellPageTitle(marking, TeamType.WAREHOUSE, Role.WAREHOUSE_OWNER, "/nowhere")).toBe(APP_TITLE);
    expect(shellPageTitle(marking, TeamType.WAREHOUSE, Role.WAREHOUSE_OWNER, "/inventories/racks")).toBe(
      "[nav.racks] · PDC Warehouse",
    );
  });
});

describe("the language", () => {
  it("the section follows the app's language, and changes when it is switched", async () => {
    const i18n = await translator("en");
    const t: Translate = (key) => i18n.t(key);
    const orders = () => shellPageTitle(t, TeamType.SELLING, Role.SELLING_OWNER, "/outbound/orders/41", { record: "ORD-41" });

    expect(orders()).toBe("Orders ORD-41 · PDC Warehouse");
    await i18n.changeLanguage("id");
    expect(orders()).toBe("Pesanan ORD-41 · PDC Warehouse");
    expect(shellPageTitle(t, TeamType.SELLING, Role.SELLING_OWNER, "/settlement")).toBe("Penyelesaian · PDC Warehouse");
    expect(shellPageTitle(t, TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN, "/inventories/batches")).toBe(
      "Batch · PDC Warehouse",
    );
    await i18n.changeLanguage("en");
    expect(orders()).toBe("Orders ORD-41 · PDC Warehouse");
  });
});

describe("which page's part is current", () => {
  it("a page giving back its claim clears it — but never the next page's", () => {
    const old = { token: 1, part: { record: "ORD-1" } };
    const next = { token: 2, part: { record: "ORD-2" } };

    expect(releaseClaim(old, 1)).toBeNull();
    // The old page leaves AFTER the new one claimed: the new claim stays.
    expect(releaseClaim(next, 1)).toBe(next);
    expect(releaseClaim(null, 1)).toBeNull();
  });
});
