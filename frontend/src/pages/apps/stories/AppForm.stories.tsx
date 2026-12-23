import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { appScenario, appSeed } from "../../../../.storybook/appScenario";
import { TeamType } from "../../../gen/warehouse/team/v1/team_pb";
import { userEvent } from "../../../lib/userEventStory";
import { APP_LIMITS } from "../limits";
import { APPS_META, LAPTOP, PHONE, isBottomSheet, popup, rowAction, tr, typeInto } from "./kit";

// APLIKASI — Tambah / Ubah Aplikasi (*an app*): the name (required, ≤ 80), the description (optional — a short *what it
// does*, ≤ 300), and **Tampilkan untuk**: the ticks Root · Selling · Warehouse, any mix, at least one. The save stays off,
// its ReadyLine saying what is missing (a-save-button-says-what-it-waits-for), until a name is typed and a type ticked. A
// name another app has is the server's refusal (AppCreate / AppUpdate: ALREADY_EXISTS), said inside. The icon and the
// Cara pakai guide: Form icon guide.

const meta = {
  title: "Pages/Every Team/Apps/App form",
  ...APPS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** A tick's state, as the checkbox says it. */
const checked = (testId: string) => screen.getByTestId(testId).getAttribute("data-state") === "checked";

// TAMBAH: nothing typed — the save is off and the ReadyLine names the name first; a name typed — it names the ticks; one
// tick — ready. Saved, the app is listed with its badge and *Belum ada versi*.
export const AddWaitsForANameAndATick: Story = {
  name: "Tambah — waits for a name and a tick",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId("apps-add", {}, { timeout: 5000 }));
    const dialog = await popup("app-form");
    await waitFor(() => expect(within(dialog).getByRole("heading", { name: tr("apps.form.addTitle") })).toBeVisible(), { timeout: 5000 });
    const save = within(dialog).getByTestId("app-form-save");

    await expect(save).toBeDisabled();
    await expect(within(dialog).getByTestId("app-form-ready-missing-name")).toHaveTextContent(tr("apps.form.missingName"));
    for (const word of ["root", "selling", "warehouse"]) await expect(checked(`app-form-show-${word}`)).toBe(false);

    await typeInto(within(dialog).getByTestId("app-form-name"), "Stock Scanner");
    await expect(save).toBeDisabled();
    await expect(within(dialog).getByTestId("app-form-ready-missing-show-to")).toHaveTextContent(tr("apps.form.missingShowTo"));
    await expect(within(dialog).getByTestId("app-form-name-count")).toHaveTextContent("13/80");
    // The description: a short what-it-does, ≤ 300 — its own help line.
    await expect(within(dialog).getByTestId("app-form-description")).toHaveAttribute("maxLength", String(APP_LIMITS.description));
    await expect(within(dialog).getByTestId("app-form-description-count")).toHaveTextContent(`0/${APP_LIMITS.description}`);
    await expect(dialog).toHaveTextContent(tr("apps.usage.descriptionHelp"));

    await userEvent.click(within(dialog).getByTestId("app-form-show-warehouse"));
    await waitFor(() => expect(save).toBeEnabled());
    await expect(within(dialog).getByTestId("app-form-ready-ready")).toHaveTextContent(tr("apps.form.readyCreate"));

    await userEvent.click(save);
    await waitFor(() => expect(screen.queryByTestId("app-form")).toBeNull(), { timeout: 5000 });
    const row = await canvas.findByTestId("apps-row-1000", {}, { timeout: 5000 });
    await expect(row).toHaveTextContent("Stock Scanner");
    await waitFor(() => expect(within(row).getByTestId("apps-show-1000-warehouse")).toBeVisible(), { timeout: 5000 });
    await expect(within(row).queryByTestId("apps-show-1000-selling")).toBeNull();
    await expect(within(row).getByTestId("apps-no-version-1000")).toHaveTextContent(tr("apps.noVersion"));
    // What the server was sent: the name trimmed, the one tick.
    await expect(appScenario.apps.find((app) => app.id === 1000n)).toMatchObject({ name: "Stock Scanner", showTo: [TeamType.WAREHOUSE] });
    // No icon picked, no guide written: no icon named, the guide sent empty.
    await expect(appScenario.creates).toHaveLength(1);
    await expect(appScenario.creates[0]!.iconDocumentId).toBeUndefined();
    await expect(appScenario.creates[0]!.usage).toBe("");
  },
};

// A NAME ANOTHER APP HAS — trimmed, any case — is refused inside the dialog, which stays open with what was typed.
export const ANameAlreadyUsedIsRefusedInside: Story = {
  name: "Tambah — a name already used, refused inside",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId("apps-add", {}, { timeout: 5000 }));
    const dialog = await popup("app-form");
    await typeInto(within(dialog).getByTestId("app-form-name"), " label printer helper ");
    await userEvent.click(within(dialog).getByTestId("app-form-show-selling"));
    await userEvent.click(within(dialog).getByTestId("app-form-save"));

    const refusal = await within(dialog).findByTestId("app-form-refusal", {}, { timeout: 5000 });
    await expect(refusal).toHaveTextContent(tr("apps.form.nameTaken", { name: "label printer helper" }));
    await waitFor(() => expect(screen.getByTestId("app-form")).toBeVisible(), { timeout: 5000 });
    await expect(within(dialog).getByTestId("app-form-name")).toHaveValue(" label printer helper ");
  },
};

// The refusal goes as soon as the name is typed again.
export const TypingAgainClearsTheRefusal: Story = {
  name: "Tambah — typing again clears the refusal",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId("apps-add", {}, { timeout: 5000 }));
    const dialog = await popup("app-form");
    await typeInto(within(dialog).getByTestId("app-form-name"), "Root Tool");
    await userEvent.click(within(dialog).getByTestId("app-form-show-root"));
    await userEvent.click(within(dialog).getByTestId("app-form-save"));
    await within(dialog).findByTestId("app-form-refusal", {}, { timeout: 5000 });
    await userEvent.type(within(dialog).getByTestId("app-form-name"), "s");
    await expect(within(dialog).queryByTestId("app-form-refusal")).toBeNull();
  },
};

// UBAH (from the row's ⋯): filled from the app — its name, its description, its ticks. Untick both: the save goes off
// again, the ReadyLine naming the ticks. Tick Root: saved, the row's badges follow.
export const EditIsFilledFromTheApp: Story = {
  name: "Ubah — filled from the app; the ticks follow",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowAction("1", "edit");
    const dialog = await popup("app-form");
    await waitFor(() => expect(within(dialog).getByRole("heading", { name: tr("apps.form.editTitle") })).toBeVisible(), { timeout: 5000 });
    await expect(within(dialog).getByTestId("app-form-name")).toHaveValue("San Warehouse Extension");
    await expect(within(dialog).getByTestId("app-form-description")).toHaveValue(appSeed()[0]!.description);
    await expect(checked("app-form-show-root")).toBe(false);
    await expect(checked("app-form-show-selling")).toBe(true);
    await expect(checked("app-form-show-warehouse")).toBe(true);
    const save = within(dialog).getByTestId("app-form-save");
    // On once the app's guide is read (AppGet — Form icon guide pins the wait).
    await waitFor(() => expect(save).toBeEnabled(), { timeout: 5000 });
    await expect(save).toHaveTextContent(tr("apps.form.save"));

    await userEvent.click(within(dialog).getByTestId("app-form-show-selling"));
    await userEvent.click(within(dialog).getByTestId("app-form-show-warehouse"));
    await waitFor(() => expect(save).toBeDisabled());
    await waitFor(() => expect(within(dialog).getByTestId("app-form-ready-missing-show-to")).toBeVisible(), { timeout: 5000 });

    await userEvent.click(within(dialog).getByTestId("app-form-show-root"));
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await waitFor(() => expect(screen.queryByTestId("app-form")).toBeNull(), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("apps-show-1-root")).toBeVisible());
    await waitFor(() => expect(canvas.queryByTestId("apps-show-1-selling")).toBeNull(), { timeout: 5000 });
    await expect(canvas.queryByTestId("apps-show-1-warehouse")).toBeNull();
    await waitFor(() => expect(canvas.getByTestId("apps-show-1-root")).toBeVisible(), { timeout: 5000 });
    await expect(appScenario.apps.find((app) => app.id === 1n)?.showTo).toEqual([TeamType.ROOT]);
  },
};

// The FILLED form for its picture: a name, a short description, two ticks — ready to add.
export const AddFilled: Story = {
  name: "Tambah — filled, ready",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId("apps-add", {}, { timeout: 5000 }));
    const dialog = await popup("app-form");
    await typeInto(within(dialog).getByTestId("app-form-name"), "Stock Scanner");
    await userEvent.click(within(dialog).getByTestId("app-form-description"));
    await userEvent.paste("Aplikasi Android untuk memindai rak dan barang di gudang.");
    await userEvent.click(within(dialog).getByTestId("app-form-show-selling"));
    await userEvent.click(within(dialog).getByTestId("app-form-show-warehouse"));
    await waitFor(() => expect(within(dialog).getByTestId("app-form-save")).toBeEnabled());
  },
};

// A PHONE: the form is a bottom sheet, the save at its foot.
export const PhoneAddIsABottomSheet: Story = {
  name: "Phone · Tambah — a bottom sheet",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId("apps-add", {}, { timeout: 5000 }));
    const sheet = await popup("app-form");
    await isBottomSheet(sheet);
    await expect(within(sheet).getByTestId("app-form-save")).toBeDisabled();
    await typeInto(within(sheet).getByTestId("app-form-name"), "Stock Scanner");
    await userEvent.click(within(sheet).getByTestId("app-form-show-warehouse"));
    await waitFor(() => expect(within(sheet).getByTestId("app-form-save")).toBeEnabled());
    await expect(sheet.scrollWidth).toBeLessThanOrEqual(sheet.clientWidth + 1);
  },
};

// A SHORT SCREEN (the-app-dialog-scrolls-inside-its-box): with the icon picker and the Cara pakai editor the dialog is
// ≈ 964px — taller than a 1366 × 768 laptop. It never grows past the window: the title (and its ×) at the top and the
// save at the foot stay in view, and only the form between them scrolls.

/** An element's box lies wholly inside the window. */
const inWindow = (el: HTMLElement) => {
  const r = el.getBoundingClientRect();

  return r.top >= 0 && r.bottom <= window.innerHeight;
};

/** The dialog fits the window, its title and save in view; the body — and only the body — scrolls, to the guide. */
async function scrollsInsideItsBox(dialog: HTMLElement, title: string) {
  await expect(window.innerHeight).toBe(768);
  const heading = within(dialog).getByRole("heading", { name: title });
  const save = within(dialog).getByTestId("app-form-save");
  const body = within(dialog).getByTestId("app-form-body");

  await waitFor(
    () => {
      expect(dialog.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
      expect(dialog.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
      expect(inWindow(heading)).toBe(true);
      expect(inWindow(save)).toBe(true);
    },
    { timeout: 5000 },
  );
  // The body holds more than it shows, and scrolls itself.
  await expect(getComputedStyle(body).overflowY).toBe("auto");
  await expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);

  // Scrolled to its end: the guide's field is in view inside the box; the title and the save have not moved.
  const headingTop = heading.getBoundingClientRect().top;
  const saveTop = save.getBoundingClientRect().top;
  body.scrollTop = body.scrollHeight;
  await waitFor(() => expect(body.scrollTop).toBeGreaterThan(0));
  await expect(within(dialog).getByTestId("app-form-usage-field").getBoundingClientRect().bottom).toBeLessThanOrEqual(
    body.getBoundingClientRect().bottom + 1,
  );
  await expect(heading.getBoundingClientRect().top).toBe(headingTop);
  await expect(save.getBoundingClientRect().top).toBe(saveTop);
  await expect(inWindow(save)).toBe(true);
}

export const LaptopAddScrollsInsideItsBox: Story = {
  name: "Laptop · Tambah — the form scrolls inside, the save in view",
  globals: LAPTOP,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId("apps-add", {}, { timeout: 5000 }));
    const dialog = await popup("app-form");
    await scrollsInsideItsBox(dialog, tr("apps.form.addTitle"));
  },
};

export const LaptopEditScrollsInsideItsBox: Story = {
  name: "Laptop · Ubah — the form scrolls inside, the save in view",
  globals: LAPTOP,
  play: async () => {
    await rowAction("1", "edit");
    const dialog = await popup("app-form");
    // The guide read (AppGet), so the editor — not its skeleton — is what the body scrolls to.
    await waitFor(() => expect(within(dialog).getByTestId("app-form-save")).toBeEnabled(), { timeout: 5000 });
    await scrollsInsideItsBox(dialog, tr("apps.form.editTitle"));
  },
};

// A REFUSAL UNDER THE FOLD (⚠ my spec): a save pressed with the guide in view — the name already used — brings the refusal
// and the name field under it into view inside the box.
export const LaptopARefusalUnderTheFoldScrollsIntoView: Story = {
  name: "Laptop · Tambah — a refusal under the fold scrolls into view",
  globals: LAPTOP,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId("apps-add", {}, { timeout: 5000 }));
    const dialog = await popup("app-form");
    const name = within(dialog).getByTestId("app-form-name");
    await typeInto(name, "Root Tool");
    await userEvent.click(within(dialog).getByTestId("app-form-show-root"));

    const body = within(dialog).getByTestId("app-form-body");
    body.scrollTop = body.scrollHeight;
    // The name is above what the box shows.
    await waitFor(() => expect(name.getBoundingClientRect().bottom).toBeLessThan(body.getBoundingClientRect().top));

    await userEvent.click(within(dialog).getByTestId("app-form-save"));
    const refusal = await within(dialog).findByTestId("app-form-refusal", {}, { timeout: 5000 });
    await waitFor(
      () => {
        const box = body.getBoundingClientRect();
        for (const el of [refusal, name]) {
          expect(el.getBoundingClientRect().top).toBeGreaterThanOrEqual(box.top - 1);
          expect(el.getBoundingClientRect().bottom).toBeLessThanOrEqual(box.bottom + 1);
        }
      },
      { timeout: 5000 },
    );
  },
};
