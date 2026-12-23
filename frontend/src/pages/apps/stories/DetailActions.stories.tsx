import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { EXTENSION_GUIDE, appScenario } from "../../../../.storybook/appScenario";
import { userEvent } from "../../../lib/userEventStory";
import { APPS_META, PageOfExtension, PageOfRootTool, detailLoaded, fakeFile, popup, tr, typeInto, versionOrder } from "./kit";

// APLIKASI — ROOT'S WRITES FROM AN APP'S PAGE (apps-detail-prototype-is-accepted, *Root on the page*): **Unggah Versi**
// (the list's own dialog), ⋯ **Ubah** (the form, filled from AppGet — its guide too) and **Hapus** (the list's own
// confirm, then back to Aplikasi). Each write refreshes `key.apps`, so the page answers it. A member has none of them
// (Detail: Selling member).

const meta = {
  title: "Pages/Every Team/Apps/Detail actions",
  ...APPS_META,
  render: () => <PageOfExtension />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const MB = 1024 * 1024;

/** Opens the header's ⋯ and picks Ubah or Hapus. */
async function headerAction(canvasElement: HTMLElement, item: "edit" | "delete") {
  await userEvent.click(within(canvasElement).getByTestId("app-detail-actions"));
  const pick = await screen.findByTestId(`app-detail-menu-${item}`, {}, { timeout: 5000 });
  await waitFor(() => expect(pick).toBeVisible(), { timeout: 5000 });
  await userEvent.click(pick);
}

// UBAH FROM THE PAGE: the form holds the app as AppGet read it — the name, the icon, the WHOLE guide in the editor; the
// guide changed and saved, AppUpdate gets it whole (the icon untouched: neither field), and the page draws the new guide.
export const UbahFromThePage: Story = {
  name: "Ubah — the guide edited, the page follows",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await headerAction(canvasElement, "edit");
    const dialog = await popup("app-form");
    const d = within(dialog);
    await expect(d.getByTestId("app-form-name")).toHaveValue("San Warehouse Extension");
    const editor = await d.findByTestId("app-form-usage-input", {}, { timeout: 5000 });
    await expect((editor as HTMLTextAreaElement).value).toBe(EXTENSION_GUIDE);
    await waitFor(() => expect(d.getByTestId("app-form-icon-preview")).toHaveAttribute("data-kind", "image"), { timeout: 5000 });

    await userEvent.click(editor);
    await userEvent.keyboard("{Control>}{End}{/Control}");
    await userEvent.paste("\n\n## Catatan baru\nHubungi tim Root bila gagal.");
    await userEvent.click(d.getByTestId("app-form-save"));
    await waitFor(() => expect(screen.queryByTestId("app-form")).toBeNull(), { timeout: 5000 });

    await expect(appScenario.updates).toHaveLength(1);
    const sent = appScenario.updates[0]!;
    await expect(sent.usage).toBe(`${EXTENSION_GUIDE}\n\n## Catatan baru\nHubungi tim Root bila gagal.`);
    await expect(sent.iconDocumentId).toBeUndefined();
    await expect(sent.removeIcon).toBe(false);
    await waitFor(() => expect(canvas.getByTestId("app-detail-usage-body")).toHaveTextContent("Catatan baru"), { timeout: 5000 });
  },
};

// NO GUIDE YET: Tulis Panduan opens Ubah on an empty editor; the guide written and saved, the page draws it in place of
// the hint.
export const TulisPanduanWritesTheFirstGuide: Story = {
  name: "Tulis Panduan — the first guide",
  render: () => <PageOfRootTool />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await userEvent.click(canvas.getByTestId("app-detail-usage-add-action"));
    const dialog = await popup("app-form");
    const editor = await within(dialog).findByTestId("app-form-usage-input", {}, { timeout: 5000 });
    await expect((editor as HTMLTextAreaElement).value).toBe("");
    await userEvent.click(editor);
    await userEvent.paste("1. Ekstrak zip-nya\n2. Jalankan `root-tool`");
    await userEvent.click(within(dialog).getByTestId("app-form-save"));
    await waitFor(() => expect(screen.queryByTestId("app-form")).toBeNull(), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("app-detail-usage-body").querySelectorAll("ol li")).toHaveLength(2), { timeout: 5000 });
    await expect(canvas.queryByTestId("app-detail-usage-add")).toBeNull();
  },
};

// UNGGAH VERSI FROM THE PAGE: the version uploaded is the newest — the card and the history's first line follow.
export const UnggahVersiFromThePage: Story = {
  name: "Unggah Versi — the card and the history follow",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await userEvent.click(canvas.getByTestId("app-detail-upload"));
    const dialog = await popup("app-version-form");
    await typeInto(within(dialog).getByTestId("app-version-form-version"), "1.3.0");
    await userEvent.upload(within(dialog).getByTestId("app-version-form-file"), fakeFile("san.zip", 2 * MB));
    await waitFor(() => expect(within(dialog).getByTestId("app-version-form-submit")).toBeEnabled(), { timeout: 5000 });
    await userEvent.click(within(dialog).getByTestId("app-version-form-submit"));
    await waitFor(() => expect(screen.queryByTestId("app-version-form")).toBeNull(), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("app-detail-latest-version")).toHaveTextContent("1.3.0"), { timeout: 5000 });
    await waitFor(() => expect(versionOrder(canvas.getByTestId("app-detail-history"))[0]).toBe("1000"), { timeout: 5000 });
  },
};

// HAPUS FROM THE PAGE: the list's confirm, naming the versions that go; confirmed, the app is gone and the page goes
// back to Aplikasi — which no longer lists it (and the gone app is never re-read as *not found* on the way).
export const HapusFromThePage: Story = {
  name: "Hapus — the confirm, then back to Aplikasi",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await headerAction(canvasElement, "delete");
    const confirm = await screen.findByTestId("confirm-action", {}, { timeout: 5000 });
    const box = confirm.closest<HTMLElement>("[role='alertdialog'], [role='dialog']")!;
    await waitFor(
      () => expect(box).toHaveTextContent(tr("apps.deleteApp.message", { name: "San Warehouse Extension", versions: "1.2.0, 1.1.0, 1.0.0" })),
      { timeout: 5000 },
    );
    const asksBefore = appScenario.getAsks.length;
    await userEvent.click(confirm);
    await waitFor(() => expect(canvas.getByTestId("apps-page")).toBeInTheDocument(), { timeout: 5000 });
    await expect(appScenario.apps.some((app) => app.id === 1n)).toBe(false);
    await expect(appScenario.getAsks).toHaveLength(asksBefore);
    await canvas.findByTestId("apps-row-2", {}, { timeout: 5000 });
    await expect(canvas.queryByTestId("apps-row-1")).toBeNull();
  },
};
