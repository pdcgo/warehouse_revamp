import type { Meta, StoryObj } from "@storybook/react-vite";
import { Code, ConnectError } from "@connectrpc/connect";
import { expect, screen, waitFor, within } from "storybook/test";

import { EXTENSION_GUIDE, appScenario, refuseAppIcons, slowAppGet } from "../../../../.storybook/appScenario";
import { refuseUploads } from "../../../../.storybook/uploadScenario";
import { rpcError } from "../../../api/clients";
import { userEvent } from "../../../lib/userEventStory";
import { formatFileSize } from "../components/fileSize";
import { APP_LIMITS } from "../limits";
import { APPS_META, PHONE, isBottomSheet, pageLoaded, pictureFile, popup, rowAction, tr, typeInto } from "./kit";

// APLIKASI — TAMBAH / UBAH'S ICON AND GUIDE (apps-detail-prototype-is-accepted, *the icon* / *the guide*), live against
// the stub. THE ICON: a picker — preview, Pilih / Ganti / Hapus, PNG / JPG / WebP ≤ 1 MB refused inside before any upload;
// on SAVE a pick goes up as the root team's APP_ICON (RequestUpload → PUT → ConfirmUpload) and the write names it; Hapus
// on the app's icon sends `remove_icon`; an untouched icon sends NEITHER (the server keeps it). THE GUIDE: Markdown with
// Tulis / Pratinjau and a counter n / 5000, sent on EVERY save — and since AppUpdate replaces it whole, Ubah reads it
// through AppGet first: Simpan stays off, a loading line by it, until the guide is in the editor.

const meta = {
  title: "Pages/Every Team/Apps/Form icon guide",
  ...APPS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const MB = 1024 * 1024;

/** Opens Tambah Aplikasi and waits for its fields. */
async function openAdd(canvasElement: HTMLElement) {
  await userEvent.click(await within(canvasElement).findByTestId("apps-add", {}, { timeout: 5000 }));
  const dialog = await popup("app-form");
  await waitFor(() => expect(within(dialog).getByTestId("app-form-icon-field")).toBeVisible(), { timeout: 5000 });

  return dialog;
}

/** Opens Ubah from a row's ⋯ and waits until its guide is read (Simpan on). */
async function openEdit(canvasElement: HTMLElement, appId: string) {
  await pageLoaded(canvasElement);
  await rowAction(appId, "edit");
  const dialog = await popup("app-form");
  await waitFor(() => expect(within(dialog).getByTestId("app-form-usage-input")).toBeVisible(), { timeout: 5000 });

  return dialog;
}

/** Picks a file in the form's icon picker. */
async function pickIcon(dialog: HTMLElement, file: File) {
  await userEvent.upload(within(dialog).getByTestId("app-form-icon-input"), file);
}

async function saveAndClose(dialog: HTMLElement) {
  await waitFor(() => expect(within(dialog).getByTestId("app-form-save")).toBeEnabled(), { timeout: 5000 });
  await userEvent.click(within(dialog).getByTestId("app-form-save"));
  await waitFor(() => expect(screen.queryByTestId("app-form")).toBeNull(), { timeout: 5000 });
}

// TAMBAH WITH AN ICON AND A GUIDE: no icon yet — the letter tile of the name as typed, *Pilih*; a PNG picked shows at
// once with its name and size and turns Pilih into Ganti; the guide written, Pratinjau draws it. Saved: the icon went
// up as the ROOT team's APP_ICON and AppCreate named it, with the guide; the new row shows the picture.
export const AddWithAnIconAndAGuide: Story = {
  name: "Tambah — an icon and a guide, sent",
  play: async ({ canvasElement }) => {
    const dialog = await openAdd(canvasElement);
    const d = within(dialog);
    await typeInto(d.getByTestId("app-form-name"), "Stock Scanner");
    await expect(d.getByTestId("app-form-icon-preview")).toHaveAttribute("data-kind", "letter");
    await expect(d.getByTestId("app-form-icon-preview")).toHaveTextContent("S");
    await expect(d.getByTestId("app-form-icon-pick")).toHaveAttribute("data-action", "pick");
    await expect(d.getByTestId("app-form-icon-caption")).toHaveTextContent(tr("apps.icon.none"));

    await pickIcon(dialog, await pictureFile("scanner.png", "image/png"));
    await waitFor(() => expect(d.getByTestId("app-form-icon-preview")).toHaveAttribute("data-kind", "image"), { timeout: 5000 });
    await expect(d.getByTestId("app-form-icon-caption")).toHaveTextContent("scanner.png");
    await expect(d.getByTestId("app-form-icon-pick")).toHaveAttribute("data-action", "replace");
    // Nothing goes up on the pick — only on the save.
    await expect(appScenario.icons).toEqual([]);

    await userEvent.click(d.getByTestId("app-form-usage-input"));
    await userEvent.paste("## Cara pasang\n1. Pasang file **.apk**-nya\n2. Buka [panduan](https://example.com/apk)");
    await expect(d.getByTestId("app-form-usage-count")).toHaveTextContent(`/${APP_LIMITS.usage}`);
    await userEvent.click(d.getByTestId("app-form-usage-preview"));
    await waitFor(() => expect(d.getByTestId("app-form-usage-rendered").querySelector("h4")).toHaveTextContent("Cara pasang"), { timeout: 5000 });

    await userEvent.click(d.getByTestId("app-form-show-warehouse"));
    await saveAndClose(dialog);
    await expect(appScenario.icons).toHaveLength(1);
    await expect(appScenario.icons[0]!.teamId).toBe(1n);
    await expect(appScenario.creates).toHaveLength(1);
    await expect(appScenario.creates[0]!.iconDocumentId).toBe(appScenario.icons[0]!.documentId);
    await expect(appScenario.creates[0]!.usage).toBe("## Cara pasang\n1. Pasang file **.apk**-nya\n2. Buka [panduan](https://example.com/apk)");
    await waitFor(() => expect(within(canvasElement).getByTestId("apps-icon-1000")).toHaveAttribute("data-kind", "image"), { timeout: 5000 });
  },
};

// TAMBAH, FILLED — a name, an icon picked, the description short, the guide written; left on Tulis, for its picture.
export const AddFilledWithAnIconAndAGuide: Story = {
  name: "Tambah — filled with an icon and a guide",
  play: async ({ canvasElement }) => {
    const dialog = await openAdd(canvasElement);
    const d = within(dialog);
    await typeInto(d.getByTestId("app-form-name"), "Stock Scanner");
    await pickIcon(dialog, await pictureFile("scanner.png", "image/png", 180 * 1024));
    await userEvent.click(d.getByTestId("app-form-description"));
    await userEvent.paste("Aplikasi Android untuk memindai rak dan barang di gudang.");
    await userEvent.click(d.getByTestId("app-form-show-warehouse"));
    await userEvent.click(d.getByTestId("app-form-usage-input"));
    await userEvent.paste("## Cara pasang\n1. Unduh file **.apk**-nya ke HP gudang\n2. Izinkan *Sumber tidak dikenal*\n3. Buka [panduan](https://example.com/apk)");
    await waitFor(() => expect(d.getByTestId("app-form-icon-preview")).toHaveAttribute("data-kind", "image"), { timeout: 5000 });
    await waitFor(() => expect(d.getByTestId("app-form-save")).toBeEnabled());
  },
};

// UBAH WAITS FOR THE GUIDE: opened from the LIST (whose rows carry no guide), the form reads the app through AppGet —
// until it answers Simpan stays off, a loading line by it and no editor; then the guide is in the editor. Saved
// untouched: AppUpdate gets the WHOLE guide back (never ""), and the icon goes neither way — no upload, no removal.
export const UbahWaitsForTheGuide: Story = {
  name: "Ubah — Simpan waits for the guide",
  beforeEach: slowAppGet(1200),
  play: async ({ canvasElement }) => {
    await pageLoaded(canvasElement);
    await rowAction("1", "edit");
    const dialog = await popup("app-form");
    const d = within(dialog);
    await waitFor(() => expect(d.getByTestId("app-form-loading")).toHaveTextContent(tr("apps.form.loadingUsage")), { timeout: 5000 });
    await expect(d.getByTestId("app-form-save")).toBeDisabled();
    await expect(d.getByTestId("app-form-usage-loading")).toBeInTheDocument();
    await expect(d.queryByTestId("app-form-usage-input")).toBeNull();
    await expect(d.queryByTestId("app-form-ready-ready")).toBeNull();

    const editor = await d.findByTestId("app-form-usage-input", {}, { timeout: 5000 });
    await expect((editor as HTMLTextAreaElement).value).toBe(EXTENSION_GUIDE);
    await expect(d.queryByTestId("app-form-loading")).toBeNull();
    await saveAndClose(dialog);

    await expect(appScenario.updates).toHaveLength(1);
    await expect(appScenario.updates[0]!.usage).toBe(EXTENSION_GUIDE);
    await expect(appScenario.updates[0]!.iconDocumentId).toBeUndefined();
    await expect(appScenario.updates[0]!.removeIcon).toBe(false);
    await expect(appScenario.icons).toEqual([]);
    await expect(appScenario.apps[0]!.usage).toBe(EXTENSION_GUIDE);
  },
};

// UBAH, filled from AppGet: its icon (Ganti · Hapus), its guide in the editor; Pratinjau draws it. The picture's state.
export const EditShowsTheIconAndTheGuide: Story = {
  name: "Ubah — the icon and the guide, Pratinjau",
  play: async ({ canvasElement }) => {
    const dialog = await openEdit(canvasElement, "1");
    const d = within(dialog);
    await waitFor(() => expect(d.getByTestId("app-form-icon-preview")).toHaveAttribute("data-kind", "image"), { timeout: 5000 });
    await expect(d.getByTestId("app-form-icon-pick")).toHaveTextContent(tr("apps.icon.replace"));
    await expect(d.getByTestId("app-form-icon-remove")).toHaveTextContent(tr("apps.icon.remove"));
    await expect((d.getByTestId("app-form-usage-input") as HTMLTextAreaElement).value).toContain("## Pasang pertama kali");
    await expect(d.getByTestId("app-form-usage-hint")).toHaveTextContent(tr("markdown.hint"));
    await userEvent.click(d.getByTestId("app-form-usage-preview"));
    await waitFor(() => expect(d.getByTestId("app-form-usage-rendered").querySelector("table")).not.toBeNull(), { timeout: 5000 });
  },
};

// HAPUS takes the icon off — the letter tile shows — and AppUpdate is sent `remove_icon`, no icon named; the list's row
// draws the letter tile after.
export const RemoveTheIcon: Story = {
  name: "Ubah — Hapus the icon sends remove_icon",
  play: async ({ canvasElement }) => {
    const dialog = await openEdit(canvasElement, "1");
    const d = within(dialog);
    await userEvent.click(await d.findByTestId("app-form-icon-remove", {}, { timeout: 5000 }));
    await expect(d.getByTestId("app-form-icon-preview")).toHaveAttribute("data-kind", "letter");
    await expect(d.queryByTestId("app-form-icon-remove")).toBeNull();
    await saveAndClose(dialog);
    await expect(appScenario.updates[0]!.removeIcon).toBe(true);
    await expect(appScenario.updates[0]!.iconDocumentId).toBeUndefined();
    await expect(appScenario.icons).toEqual([]);
    await waitFor(() => expect(within(canvasElement).getByTestId("apps-icon-1")).toHaveAttribute("data-kind", "letter"), { timeout: 5000 });
  },
};

// GANTI: a new picture goes up on the save as an APP_ICON and AppUpdate names it — no removal; the row shows the new one.
export const ReplaceTheIcon: Story = {
  name: "Ubah — Ganti the icon sends the new one",
  play: async ({ canvasElement }) => {
    const dialog = await openEdit(canvasElement, "2");
    await pickIcon(dialog, await pictureFile("printer.png", "image/png", 40 * 1024));
    await waitFor(() => expect(within(dialog).getByTestId("app-form-icon-preview")).toHaveAttribute("data-kind", "image"), { timeout: 5000 });
    await saveAndClose(dialog);
    await expect(appScenario.icons).toHaveLength(1);
    await expect(appScenario.updates[0]!.iconDocumentId).toBe(appScenario.icons[0]!.documentId);
    await expect(appScenario.updates[0]!.removeIcon).toBe(false);
    await waitFor(() => expect(within(canvasElement).getByTestId("apps-icon-2")).toHaveAttribute("data-kind", "image"), { timeout: 5000 });
  },
};

// AN ICON OVER 1 MB is refused INSIDE the dialog, before any upload — said with its size and the limit; the icon stays
// as it was and nothing goes up.
export const ABigIconIsRefusedInside: Story = {
  name: "An icon over 1 MB — refused inside",
  play: async ({ canvasElement }) => {
    const dialog = await openAdd(canvasElement);
    const d = within(dialog);
    await typeInto(d.getByTestId("app-form-name"), "Stock Scanner");
    await pickIcon(dialog, await pictureFile("besar.png", "image/png", 2.4 * MB));
    const refusal = await d.findByTestId("app-form-icon-refusal", {}, { timeout: 5000 });
    await expect(refusal).toHaveAttribute("data-reason", "size");
    await expect(refusal).toHaveTextContent(
      tr("apps.icon.tooBig", { name: "besar.png", size: formatFileSize(Math.round(2.4 * MB)), limit: formatFileSize(APP_LIMITS.iconBytes) }),
    );
    await expect(d.getByTestId("app-form-icon-preview")).toHaveAttribute("data-kind", "letter");
    await expect(d.getByTestId("app-form-icon-pick")).toHaveAttribute("data-action", "pick");
    await expect(appScenario.icons).toEqual([]);
  },
};

// Exactly 1 MB goes; a GIF (not PNG / JPG / WebP) is refused — by its type, said first.
export const TheLimitAndTheTypes: Story = {
  name: "Exactly 1 MB goes; a GIF is refused",
  play: async ({ canvasElement }) => {
    const dialog = await openAdd(canvasElement);
    const d = within(dialog);
    await pickIcon(dialog, await pictureFile("animasi.gif", "image/gif", 10 * 1024));
    const refusal = await d.findByTestId("app-form-icon-refusal", {}, { timeout: 5000 });
    await expect(refusal).toHaveAttribute("data-reason", "type");
    await expect(refusal).toHaveTextContent(tr("apps.icon.wrongType", { name: "animasi.gif" }));

    await pickIcon(dialog, await pictureFile("pas.webp", "image/webp", APP_LIMITS.iconBytes));
    await waitFor(() => expect(d.queryByTestId("app-form-icon-refusal")).toBeNull(), { timeout: 5000 });
    await expect(d.getByTestId("app-form-icon-caption")).toHaveTextContent("pas.webp");
  },
};

// THE SERVER REFUSES THE ICON (AppCreate's INVALID_ARGUMENT — not a confirmed app icon): said inside the dialog, which
// stays open with what was typed; nothing is added.
export const AnIconTheServerRefusesIsSaidInside: Story = {
  name: "An icon the server refuses — said inside",
  beforeEach: refuseAppIcons(),
  play: async ({ canvasElement }) => {
    const dialog = await openAdd(canvasElement);
    const d = within(dialog);
    await typeInto(d.getByTestId("app-form-name"), "Stock Scanner");
    await pickIcon(dialog, await pictureFile("scanner.png", "image/png"));
    await userEvent.click(d.getByTestId("app-form-show-warehouse"));
    await userEvent.click(d.getByTestId("app-form-save"));
    const refusal = await d.findByTestId("app-form-refusal", {}, { timeout: 5000 });
    await expect(refusal).toHaveAttribute("data-reason", "icon-refused");
    await expect(refusal).toHaveTextContent(tr("serviceError.app.iconNotConfirmed"));
    await expect(d.getByTestId("app-form-name")).toHaveValue("Stock Scanner");
    await expect(appScenario.apps.some((app) => app.name === "Stock Scanner")).toBe(false);
  },
};

// AN ICON ANOTHER APP HAS (the write's ALREADY_EXISTS `icon_taken` — the same code as a taken name): read from its
// AppServiceError case, it is said as the icon's refusal in its own words, never as a taken name — the name field is
// not marked. Another picture picked, the refusal goes.
export const AnIconAnotherAppHasIsNotATakenName: Story = {
  name: "Tambah — an icon another app has, said as the icon's, not a taken name",
  beforeEach: refuseAppIcons("taken"),
  play: async ({ canvasElement }) => {
    const dialog = await openAdd(canvasElement);
    const d = within(dialog);
    await typeInto(d.getByTestId("app-form-name"), "Stock Scanner");
    await pickIcon(dialog, await pictureFile("scanner.png", "image/png"));
    await userEvent.click(d.getByTestId("app-form-show-warehouse"));
    await userEvent.click(d.getByTestId("app-form-save"));
    const refusal = await d.findByTestId("app-form-refusal", {}, { timeout: 5000 });
    await expect(refusal).toHaveAttribute("data-reason", "icon-refused");
    await expect(refusal).toHaveTextContent(tr("apps.icon.refused", { reason: tr("serviceError.app.iconTaken") }));
    await expect(refusal).not.toHaveTextContent(tr("apps.form.nameTaken", { name: "Stock Scanner" }));
    await expect(d.getByTestId("app-form-name")).not.toHaveAttribute("aria-invalid");
    await expect(appScenario.apps.some((app) => app.name === "Stock Scanner")).toBe(false);

    await pickIcon(dialog, await pictureFile("scanner-baru.png", "image/png"));
    await waitFor(() => expect(d.queryByTestId("app-form-refusal")).toBeNull(), { timeout: 5000 });
  },
};

// UBAH, THE SAME: Ganti with an icon another app has — said as the icon's refusal, nothing written.
export const EditAnIconAnotherAppHasIsNotATakenName: Story = {
  name: "Ubah — an icon another app has, said as the icon's, not a taken name",
  beforeEach: refuseAppIcons("taken"),
  play: async ({ canvasElement }) => {
    const dialog = await openEdit(canvasElement, "2");
    const d = within(dialog);
    await pickIcon(dialog, await pictureFile("printer.png", "image/png", 40 * 1024));
    await userEvent.click(d.getByTestId("app-form-save"));
    const refusal = await d.findByTestId("app-form-refusal", {}, { timeout: 5000 });
    await expect(refusal).toHaveAttribute("data-reason", "icon-refused");
    await expect(refusal).toHaveTextContent(tr("apps.icon.refused", { reason: tr("serviceError.app.iconTaken") }));
    await expect(d.getByTestId("app-form-name")).not.toHaveAttribute("aria-invalid");
    await expect(appScenario.apps.find((app) => app.id === 2n)!.iconDocumentId).toBe("");
  },
};

// THE UPLOAD REFUSED (RequestUpload): said inside, as the icon's refusal; no write was sent.
export const AnUploadRefusedIsSaidInside: Story = {
  name: "The icon's upload refused — said inside",
  beforeEach: () => refuseUploads("penyimpanan sedang penuh"),
  play: async ({ canvasElement }) => {
    const dialog = await openAdd(canvasElement);
    const d = within(dialog);
    await typeInto(d.getByTestId("app-form-name"), "Stock Scanner");
    await pickIcon(dialog, await pictureFile("scanner.png", "image/png"));
    await userEvent.click(d.getByTestId("app-form-show-warehouse"));
    await userEvent.click(d.getByTestId("app-form-save"));
    const refusal = await d.findByTestId("app-form-refusal", {}, { timeout: 5000 });
    await expect(refusal).toHaveAttribute("data-reason", "icon-refused");
    // The upload's refusal, in the app's words for it.
    await expect(refusal).toHaveTextContent(tr("apps.icon.refused", { reason: rpcError(new ConnectError("penyimpanan sedang penuh", Code.Unavailable)) }));
    await expect(appScenario.creates).toEqual([]);
  },
};

// A REFUSED SAVE KEEPS ITS ICON (rpc.md: a refused write leaves its upload): a name already used is refused inside; the
// name fixed and saved again, AppCreate names the SAME icon — it went up once.
export const ARefusedSaveKeepsItsIcon: Story = {
  name: "A refused save — the icon is not uploaded twice",
  play: async ({ canvasElement }) => {
    const dialog = await openAdd(canvasElement);
    const d = within(dialog);
    await typeInto(d.getByTestId("app-form-name"), "label printer helper");
    await pickIcon(dialog, await pictureFile("scanner.png", "image/png"));
    await userEvent.click(d.getByTestId("app-form-show-warehouse"));
    await userEvent.click(d.getByTestId("app-form-save"));
    await expect(await d.findByTestId("app-form-refusal", {}, { timeout: 5000 })).toHaveAttribute("data-reason", "name-taken");
    await expect(appScenario.icons).toHaveLength(1);

    await typeInto(d.getByTestId("app-form-name"), "Stock Scanner");
    await saveAndClose(dialog);
    await expect(appScenario.creates).toHaveLength(2);
    await expect(appScenario.creates[1]!.iconDocumentId).toBe(appScenario.creates[0]!.iconDocumentId);
    await expect(appScenario.icons).toHaveLength(1);
  },
};

// A PHONE'S FORM: a bottom sheet holding the picker and the editor, nothing past its edge.
export const PhoneForm: Story = {
  name: "Phone · the form's icon and guide",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await pageLoaded(canvasElement);
    await userEvent.click(canvas.getByTestId("apps-add"));
    const form = await popup("app-form");
    await isBottomSheet(form);
    await waitFor(() => expect(within(form).getByTestId("app-form-usage-input")).toBeInTheDocument(), { timeout: 5000 });
    await expect(within(form).getByTestId("app-form-icon-field")).toBeInTheDocument();
    await expect(form.scrollWidth).toBeLessThanOrEqual(form.clientWidth + 1);
  },
};
