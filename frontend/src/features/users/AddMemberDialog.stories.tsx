import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { toastSays } from "../../components/feedback/toastStory";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../i18n/config";
import { userEvent } from "../../lib/userEventStory";
import { AddMemberDialog } from "./AddMemberDialog";

// The Add Member search popup — docs/business/user/context_decision.md#a-member-is-found-in-a-search-popup.
// The stub (.storybook/userStub.ts) answers the way the decisions say, as the server now does.
//
// Gudang Pusat (team 11): Dewi (Owner, phone 0812-3456-7890), Budi (Admin), Eko (Staff), Citra (Staff,
// suspended). Ani Lestari (`anil`, phone ending 8888) is in no team. Every play() is one decided rule.
//
// The selling team's stories at the foot are the `frontend` thens of docs/acceptances/user/member.md, each named by its
// given: Toko Melati (team 12) holds the same people — Dewi its Owner, Budi its Admin, Eko (phone +62 812-9876-1234) and
// Citra its Customer Service.

const meta = {
  title: "Features/Users/AddMemberDialog",
  component: AddMemberDialog,
  parameters: { signedIn: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_OWNER)();
  },
} satisfies Meta<typeof AddMemberDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

async function search(canvasElement: HTMLElement, q: string) {
  await userEvent.click(await within(canvasElement).findByTestId("open-add-member", {}, { timeout: 4000 }));
  const dialog = await screen.findByTestId("add-member-dialog");
  // Pasted, not typed: the search is debounced, and Create User fills the username from the SETTLED term. Under load
  // a keystroke delayed past the debounce settled a prefix ("hend") — no match too, so Create showed and took "hend".
  // One input event: the only term the dialog settles on is the whole one.
  const field = within(dialog).getByTestId("add-member-search");
  await userEvent.click(field);
  await userEvent.paste(q);

  return dialog;
}

async function pick(dialog: HTMLElement, username: string) {
  const row = await within(dialog).findByTestId(`add-member-result-${username}`, {}, { timeout: 4000 });
  await userEvent.click(row);
  await within(dialog).findByTestId("add-member-picked");
}

// ── The states worth looking at ─────────────────────────────────────────────────────────────────

export const AsTheOwner: Story = {};

export const AsRoot: Story = { beforeEach: asRole(Role.ROOT) };

// ── The rules worth failing on ──────────────────────────────────────────────────────────────────

// managers-search-by-exact-username-phone-or-email — an Owner never browses: part of a name finds
// nobody, the whole username finds the one person.
export const AnOwnerFindsOnlyAnExactMatch: Story = {
  play: async ({ canvasElement }) => {
    // Part of a surname — both Anis carry it, and neither is found.
    const dialog = await search(canvasElement, "lestari");
    await expect(await within(dialog).findByTestId("add-member-no-match", {}, { timeout: 4000 })).toBeInTheDocument();

    const input = within(dialog).getByTestId("add-member-search");
    await userEvent.clear(input);
    await userEvent.type(input, "anil", { delay: 20 });

    // a-result-shows-the-phones-last-four-digits
    const row = await within(dialog).findByTestId("add-member-result-anil", {}, { timeout: 4000 });
    await expect(row).toHaveTextContent("phone ending 8888");
  },
};

// A phone matches however it is written — 0812… and +62 812… are one number.
export const APhoneMatchesHoweverItIsWritten: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await search(canvasElement, "+62 812-3456-7890");

    await expect(await within(dialog).findByTestId("add-member-result-dewi", {}, { timeout: 4000 })).toBeInTheDocument();
  },
};

// Root and the Administrator search by part — and two Anis are told apart by the phone ending.
export const RootSearchesByPart: Story = {
  beforeEach: asRole(Role.ROOT),
  play: async ({ canvasElement }) => {
    const dialog = await search(canvasElement, "ani");

    await expect(await within(dialog).findByTestId("add-member-result-anil", {}, { timeout: 4000 })).toHaveTextContent("8888");
    await expect(within(dialog).getByTestId("add-member-result-ani")).toBeInTheDocument();
  },
};

// a-suspended-user-is-never-picked
export const ASuspendedAccountIsNeverOffered: Story = {
  beforeEach: asRole(Role.ROOT),
  play: async ({ canvasElement }) => {
    const dialog = await search(canvasElement, "citra");

    await expect(await within(dialog).findByTestId("add-member-no-match", {}, { timeout: 4000 })).toBeInTheDocument();
  },
};

// Someone not in the team gets Select Role, and the button says Add.
export const ANewcomerGetsSelectRole: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await search(canvasElement, "anil");
    await pick(dialog, "anil");

    await expect(within(dialog).queryByTestId("add-member-current-role")).toBeNull();
    await expect(within(dialog).getByTestId("submit-add-member")).toHaveTextContent("Add");

    await userEvent.click(within(dialog).getByTestId("submit-add-member"));
    await toastSays("Member added");
  },
};

// an-existing-member-gets-change-role — the result already says they are here, and the step says so.
export const AMemberGetsChangeRole: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await search(canvasElement, "eko");

    await expect(await within(dialog).findByTestId("add-member-result-eko", {}, { timeout: 4000 })).toHaveTextContent(
      "Warehouse Staff",
    );
    await pick(dialog, "eko");

    await expect(within(dialog).getByTestId("add-member-current-role")).toHaveTextContent("Warehouse Staff");
    await expect(within(dialog).getByTestId("submit-add-member")).toHaveTextContent("Change Role");
  },
};

// change-role-only-below-your-own — an Admin finds a fellow Admin, and may not change them.
export const AnAdminCannotChangeAnAdmin: Story = {
  beforeEach: asRole(Role.WAREHOUSE_ADMIN),
  play: async ({ canvasElement }) => {
    const dialog = await search(canvasElement, "budi");
    await pick(dialog, "budi");

    await expect(within(dialog).getByTestId("add-member-cannot-change")).toBeInTheDocument();
    await expect(within(dialog).getByTestId("submit-add-member")).toBeDisabled();
  },
};

// Nobody found → Create User → Create and Add, one step (context.md §How Managing Team User Member).
export const NobodyFoundCreatesThem: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await search(canvasElement, "hendra");
    await userEvent.click(await within(dialog).findByTestId("add-member-create", {}, { timeout: 4000 }));

    // What was typed is most often the username they were meant to have.
    await expect(within(dialog).getByTestId("add-member-new-username")).toHaveValue("hendra");
    await userEvent.type(within(dialog).getByTestId("add-member-new-password"), "hendra123", { delay: 20 });
    await userEvent.type(within(dialog).getByTestId("add-member-new-name"), "Hendra", { delay: 20 });
    await expect(within(dialog).getByTestId("submit-add-member")).toHaveTextContent("Create and Add");

    await userEvent.click(within(dialog).getByTestId("submit-add-member"));
    await toastSays("hendra created");
  },
};

// only-name-and-username-are-required — a blank name is refused before anything is sent.
export const ANameIsRequired: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await search(canvasElement, "hendra");
    await userEvent.click(await within(dialog).findByTestId("add-member-create", {}, { timeout: 4000 }));

    await userEvent.type(within(dialog).getByTestId("add-member-new-password"), "hendra123", { delay: 20 });
    await userEvent.click(within(dialog).getByTestId("submit-add-member"));

    await expect(within(dialog).getByTestId("add-member-error")).toHaveTextContent("Name is required");
    // Still open on the create step. (Not "no toast": the toaster outlives a story, so the previous
    // story's "hendra created" may still be on screen.)
    await expect(within(dialog).getByTestId("add-member-new-name")).toBeVisible();
  },
};

// a-username-may-hold-an-underscore — `_` is a username's character too: what was typed fills the username, and the
// account is made.
export const AnUnderscoreUsernameIsCreated: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await search(canvasElement, "hendra_s");
    await userEvent.click(await within(dialog).findByTestId("add-member-create", {}, { timeout: 4000 }));

    await expect(within(dialog).getByTestId("add-member-new-username")).toHaveValue("hendra_s");
    await userEvent.type(within(dialog).getByTestId("add-member-new-password"), "hendra123", { delay: 20 });
    await userEvent.type(within(dialog).getByTestId("add-member-new-name"), "Hendra", { delay: 20 });

    await userEvent.click(within(dialog).getByTestId("submit-add-member"));
    await toastSays("hendra_s created");
  },
};

// …while a capital, a dot, a dash or a space stays refused before anything is sent, and the popup stays on Create.
export const ACapitalDotDashOrSpaceIsRefused: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await search(canvasElement, "hendra");
    await userEvent.click(await within(dialog).findByTestId("add-member-create", {}, { timeout: 4000 }));

    await userEvent.type(within(dialog).getByTestId("add-member-new-password"), "hendra123", { delay: null });
    await userEvent.type(within(dialog).getByTestId("add-member-new-name"), "Hendra", { delay: null });

    const field = within(dialog).getByTestId("add-member-new-username");
    for (const bad of ["Hendra", "hendra.s", "hendra-s", "hendra s"]) {
      await userEvent.clear(field);
      await userEvent.click(field);
      await userEvent.paste(bad);
      await userEvent.click(within(dialog).getByTestId("submit-add-member"));

      await waitFor(() =>
        expect(within(dialog).getByTestId("add-member-error")).toHaveTextContent("Username may only contain lowercase letters, numbers and _."),
      );
      await expect(within(dialog).getByTestId("add-member-new-username")).toHaveValue(bad);
    }
  },
};

// a-phone-or-email-belongs-to-one-account — a phone already on Dewi's account, written another way, is refused, and
// the popup offers to add HER instead: back to the search with the number typed in.
export const APhoneAlreadyTakenOffersThatPerson: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await search(canvasElement, "hendra");
    await userEvent.click(await within(dialog).findByTestId("add-member-create", {}, { timeout: 4000 }));

    await userEvent.type(within(dialog).getByTestId("add-member-new-password"), "hendra123", { delay: 20 });
    await userEvent.type(within(dialog).getByTestId("add-member-new-name"), "Hendra", { delay: 20 });
    await userEvent.type(within(dialog).getByTestId("add-member-new-phone"), "+62 812 3456 7890", { delay: 20 });
    await userEvent.click(within(dialog).getByTestId("submit-add-member"));

    await waitFor(() => expect(within(dialog).getByTestId("add-member-error")).toHaveTextContent(i18n.t("serviceError.user.phoneTaken")));

    await userEvent.click(within(dialog).getByTestId("add-member-find-taken"));
    await waitFor(() => expect(within(dialog).getByTestId("add-member-result-dewi")).toBeInTheDocument(), { timeout: 4000 });
  },
};

// a-phone-has-8-to-15-digits — four digits are not a phone, and nothing is made.
export const WhatIsNotAPhoneIsRefused: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await search(canvasElement, "hendra");
    await userEvent.click(await within(dialog).findByTestId("add-member-create", {}, { timeout: 4000 }));

    await userEvent.type(within(dialog).getByTestId("add-member-new-password"), "hendra123", { delay: null });
    await userEvent.type(within(dialog).getByTestId("add-member-new-name"), "Hendra", { delay: null });
    await userEvent.type(within(dialog).getByTestId("add-member-new-phone"), "0811", { delay: null });
    await userEvent.click(within(dialog).getByTestId("submit-add-member"));

    await waitFor(() => expect(within(dialog).getByTestId("add-member-error")).toHaveTextContent(i18n.t("serviceError.user.phoneDigitCount")));
    await expect(within(dialog).queryByTestId("add-member-find-taken")).toBeNull();
  },
};

// ── The acceptance's `frontend` thens (docs/acceptances/user/member.md) ─────────────────────────

/** A `beforeEach`: signed in as `role`, in team `teamId`. */
const inTeamAs = (teamId: bigint, role: Role) => () => {
  asTeam(teamId)();
  asRole(role)();
};

/**
 * The role picker after a person not in the team is picked: what it starts on, and the roles it offers, by their
 * labels, in its order — read with the list opened from its toggle.
 */
async function rolePickerFor(canvasElement: HTMLElement, username: string) {
  const dialog = await search(canvasElement, username);
  await pick(dialog, username);

  const startsOn = (within(dialog).getByRole("combobox") as HTMLInputElement).value;

  await userEvent.click(within(dialog).getByRole("button", { name: /toggle/i }));
  const options = await screen.findAllByTestId(/^role-select-option-\d+$/);
  await waitFor(() => expect(options[0]).toBeVisible());

  return { startsOn, offers: options.map((option) => option.textContent?.trim() ?? "") };
}

// Given 29 — selling:owner adds User 1 (an account, not in the team): the picker offers Admin and Customer Service, and
// starts on Customer Service (an-owner-never-makes-another-owner, a-root-team-form-starts-with-no-role). The rule's own
// table: src/lib/roles.test.ts.
export const ASellingOwnerOffersAdminAndCustomerService: Story = {
  beforeEach: inTeamAs(12n, Role.SELLING_OWNER),
  play: async ({ canvasElement }) => {
    const { startsOn, offers } = await rolePickerFor(canvasElement, "anil");

    await expect(offers).toEqual(["Team Admin", "Customer Service"]);
    await expect(startsOn).toBe("Customer Service");
  },
};

// Given 30 — selling:admin: Customer Service only (no-admin-makes-another-admin).
export const ASellingAdminOffersCustomerServiceOnly: Story = {
  beforeEach: inTeamAs(12n, Role.SELLING_ADMIN),
  play: async ({ canvasElement }) => {
    const { offers } = await rolePickerFor(canvasElement, "anil");

    await expect(offers).toEqual(["Customer Service"]);
  },
};

// Given 31 — warehouse:owner: Admin and Staff, starting on Staff.
export const AWarehouseOwnerOffersAdminAndStaff: Story = {
  beforeEach: inTeamAs(11n, Role.WAREHOUSE_OWNER),
  play: async ({ canvasElement }) => {
    const { startsOn, offers } = await rolePickerFor(canvasElement, "anil");

    await expect(offers).toEqual(["Warehouse Admin", "Warehouse Staff"]);
    await expect(startsOn).toBe("Warehouse Staff");
  },
};

// Given 32 — warehouse:admin: Staff only.
export const AWarehouseAdminOffersStaffOnly: Story = {
  beforeEach: inTeamAs(11n, Role.WAREHOUSE_ADMIN),
  play: async ({ canvasElement }) => {
    const { offers } = await rolePickerFor(canvasElement, "anil");

    await expect(offers).toEqual(["Warehouse Staff"]);
  },
};

// Given 5 — selling:owner, nobody matches `user2`: Create New User is offered only when nobody matches, and the new
// account's username is filled from the search (an-account-is-made-only-from-the-member-search).
export const ASellingOwnerCreatesOnlyWhenNobodyMatches: Story = {
  beforeEach: inTeamAs(12n, Role.SELLING_OWNER),
  play: async ({ canvasElement }) => {
    // Somebody matches: their row, and no Create.
    const dialog = await search(canvasElement, "anil");
    await within(dialog).findByTestId("add-member-result-anil", {}, { timeout: 4000 });
    await expect(within(dialog).queryByTestId("add-member-create")).toBeNull();

    // Nobody matches: Create New User. Pasted, as `search` does — one input event, so the settled term is the whole one.
    const field = within(dialog).getByTestId("add-member-search");
    await userEvent.clear(field);
    await userEvent.paste("user2");

    const nobody = await within(dialog).findByTestId("add-member-no-match", {}, { timeout: 4000 });
    await expect(nobody).toHaveTextContent("user2");
    await expect(within(nobody).getByTestId("add-member-create")).toHaveTextContent("Create New User");

    await userEvent.click(within(nobody).getByTestId("add-member-create"));
    await expect(within(dialog).getByTestId("add-member-new-username")).toHaveValue("user2");
  },
};

// Given 9 — selling:owner, nobody matches `user3`, and the phone typed for them is already Eko's account's, written
// another way (0812 9876 1234 against +62 812-9876-1234): Create is refused and Find That Person is offered
// (a-phone-or-email-belongs-to-one-account).
export const ASellingOwnerIsOfferedFindThatPerson: Story = {
  beforeEach: inTeamAs(12n, Role.SELLING_OWNER),
  play: async ({ canvasElement }) => {
    const dialog = await search(canvasElement, "user3");
    await userEvent.click(await within(dialog).findByTestId("add-member-create", {}, { timeout: 4000 }));

    await userEvent.type(within(dialog).getByTestId("add-member-new-password"), "user3pass", { delay: null });
    await userEvent.type(within(dialog).getByTestId("add-member-new-name"), "User 3", { delay: null });
    await userEvent.type(within(dialog).getByTestId("add-member-new-phone"), "0812 9876 1234", { delay: null });
    await userEvent.click(within(dialog).getByTestId("submit-add-member"));

    await waitFor(() => expect(within(dialog).getByTestId("add-member-error")).toHaveTextContent(i18n.t("serviceError.user.phoneTaken")));
    await expect(within(dialog).getByTestId("add-member-find-taken")).toHaveTextContent("Find That Person");
  },
};

// Given 15 — selling:owner finds User 1, already in the team as Customer Service: the popup says so, and the step reads
// Change Role (an-existing-member-gets-change-role).
export const ASellingOwnerFindsACustomerServiceAndGetsChangeRole: Story = {
  beforeEach: inTeamAs(12n, Role.SELLING_OWNER),
  play: async ({ canvasElement }) => {
    const dialog = await search(canvasElement, "eko");
    await pick(dialog, "eko");

    await expect(within(dialog).getByTestId("add-member-current-role")).toHaveTextContent("Already in this team as Customer Service.");
    // The picker's field and the button both read Change Role — never Select Role and Add.
    await expect(within(dialog).getByText("Change role")).toBeInTheDocument();
    await expect(within(dialog).queryByText("Select role")).toBeNull();
    await expect(within(dialog).getByTestId("submit-add-member")).toHaveTextContent("Change Role");
  },
};
