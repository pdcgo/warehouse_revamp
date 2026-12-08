import type { Meta, StoryObj } from "@storybook/react-vite";

import { asTeam } from "../../../.storybook/pageStory";
import { Sidebar } from "./Sidebar";
import { SELLING, SIDEBAR_META } from "./stories/kit";

// THE SIDEBAR — the half of the shell that THINKS.
//
// Everything it draws is computed, and every one of those computations can go wrong while the
// sidebar still looks perfectly normal:
//
//   | it reads             | and decides                                                        |
//   | -------------------- | ------------------------------------------------------------------ |
//   | the team's TYPE      | which menu — a warehouse's Racks/Batches vs a seller's Shops        |
//   | the caller's ROLE    | whether the money and membership items are offered at all           |
//   | the current ROUTE    | which single item is lit, and which group opens itself              |
//
// ⚠ HIDING A MENU ITEM IS UX, NOT SECURITY. Every rule here is about what a person is shown; the
// server's access interceptor is the only thing that stops a call. Nothing below may ever be read as
// a permission check.
//
// The team is chosen by planting the current-team key before the providers mount (`asTeam`) — the
// same thing the team switcher does. The sidebar has no prop for it, and should not: the whole app is
// scoped by that one selection.
//
// THE STORIES ARE FOLDERS BY THE PART OF THE SIDEBAR (stories-are-grouped-by-the-part-of-the-screen) — this file holds
// the two plain looks; each part is `stories/<Part>.stories.tsx`, and `stories/kit.tsx` what they share:
//
//   | part       | what it pins                                                                          |
//   | ---------- | ------------------------------------------------------------------------------------- |
//   | Menu       | the team's menu — a warehouse's, a seller's; in sections; a sub-menu item's icon       |
//   | Finance    | the money section — the accounts group, settlement as one sub-menu, who sees what      |
//   | Active     | the lit item — the longest route wins, its group opens itself, one group at a time     |
//   | Counts     | the counts on Kewajiban and Found Stock — who sees them, asked again, never a 0        |
//   | Collapsed  | the rail of icons — the toggle, remembered, Ctrl+B, a group's flyout, a count's corner |
//   | Workspace  | the team switcher — every team, under its card, beside the rail when collapsed         |
//   | User Card  | the account menu — theme, language, sign out, Profile                                  |

const meta = {
  title: "Layouts/Desktop/Sidebar",
  ...SIDEBAR_META,
} satisfies Meta<typeof Sidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

// A warehouse crew's sidebar: four groups — its things (Products, Batches, Racks), what comes in (Restock first), what
// goes out (Orders first, meaning "shipping from this building"), and the count with what it finds
// (the-warehouse-menu-is-three-groups, opname-and-found-stock-are-adjustment-and-audit).
export const WarehouseTeam: Story = {};

// The same component for a selling team — a different menu in the same shape: its things (Products, Suppliers, Shops),
// what comes in (Restock, Transfers), what goes out (Orders first) (the-selling-menu-has-barang-masuk-and-barang-keluar).
export const SellingTeam: Story = {
  beforeEach: asTeam(SELLING.id),
};
