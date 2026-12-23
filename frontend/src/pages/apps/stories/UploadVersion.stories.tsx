import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { appScenario, refuseAppFiles } from "../../../../.storybook/appScenario";
import { holdUploads, refuseUploads } from "../../../../.storybook/uploadScenario";
import { userEvent } from "../../../lib/userEventStory";
import { formatFileSize } from "../components/fileSize";
import { APP_LIMITS } from "../limits";
import { APPS_META, PHONE, detailLoaded, fakeFile, historyLoaded, isBottomSheet, popup, rowAction, tr, typeInto, versionOrder } from "./kit";

// APLIKASI — Unggah Versi (*a version*), from a row's ⋯: about that app (its name and latest version at the top), the
// version text (required, unique within the app, ≤ 40), a note (optional), ONE file of any type up to 50 MB (⚠ my spec)
// picked the way the order form picks a receipt. A file over the limit is refused on the spot, before anything goes up.
// The file goes up for real — RequestUpload (the root team, APP_FILE) → the PUT through XHR, its progress the bar's →
// ConfirmUpload — and then AppVersionCreate names the confirmed document. The server's refusals are said inside: a
// version the app already has, a file the version refused, the upload's own words.

const meta = {
  title: "Pages/Every Team/Apps/Upload version",
  ...APPS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const MB = 1024 * 1024;

/** Picks `file` through the dialog's hidden file input. */
async function pickFile(dialog: HTMLElement, file: File) {
  await userEvent.upload(within(dialog).getByTestId("app-version-form-file"), file);
}

/** Opens Unggah Versi on an app, types a version and picks a file. */
async function fillUpload(appId: string, version: string, file: File, phone = false) {
  await rowAction(appId, "upload", phone);
  const dialog = await popup("app-version-form");
  await typeInto(within(dialog).getByTestId("app-version-form-version"), version);
  await pickFile(dialog, file);
  await waitFor(() => expect(within(dialog).getByTestId("app-version-form-submit")).toBeEnabled());

  return dialog;
}

// THE FORM: the app it is for, then the version, the note and the file. The upload stays off — the ReadyLine naming the
// version, then the file — until both are given; the file shows its size and the name it downloads as (the server's
// `<app name>-<version>.<ext>`).
export const AboutTheAppAndWaitsForVersionAndFile: Story = {
  name: "About the app; waits for a version and a file",
  play: async () => {
    await rowAction("1", "upload");
    const dialog = await popup("app-version-form");
    await expect(within(dialog).getByTestId("app-version-form-app")).toHaveTextContent("San Warehouse Extension");
    await expect(within(dialog).getByTestId("app-version-form-app")).toHaveTextContent(tr("apps.upload.latest", { version: "1.2.0" }));
    const submit = within(dialog).getByTestId("app-version-form-submit");
    await expect(submit).toBeDisabled();
    await waitFor(() => expect(within(dialog).getByTestId("app-version-form-ready-missing-version")).toBeVisible(), { timeout: 5000 });

    await typeInto(within(dialog).getByTestId("app-version-form-version"), "1.3.0");
    await expect(submit).toBeDisabled();
    await waitFor(() => expect(within(dialog).getByTestId("app-version-form-ready-missing-file")).toBeVisible(), { timeout: 5000 });

    await pickFile(dialog, fakeFile("san_warehouse_extension.zip", 4.4 * MB));
    await waitFor(() => expect(submit).toBeEnabled());
    const picked = within(dialog).getByTestId("app-version-form-picked");
    await expect(picked).toHaveTextContent("san_warehouse_extension.zip");
    await expect(within(dialog).getByTestId("app-version-form-saved-as")).toHaveTextContent(formatFileSize(4.4 * MB));
    await expect(within(dialog).getByTestId("app-version-form-saved-as")).toHaveTextContent(
      tr("apps.upload.savedAs", { file: "San Warehouse Extension-1.3.0.zip" }),
    );
    await expect(within(dialog).getByTestId("app-version-form-pick")).toHaveTextContent(tr("apps.upload.replace"));
  },
};

// TOO BIG: exactly 50 MB is taken; a file over it is refused before anything goes up — said under the pick, the file
// picked before it let go, the upload off.
export const ATooBigFileIsRefusedBeforeUpload: Story = {
  name: "A file over 50 MB — refused before upload",
  play: async () => {
    await rowAction("2", "upload");
    const dialog = await popup("app-version-form");
    await typeInto(within(dialog).getByTestId("app-version-form-version"), "2.1.0");

    await pickFile(dialog, fakeFile("label-printer.exe", APP_LIMITS.fileBytes));
    await waitFor(() => expect(within(dialog).getByTestId("app-version-form-picked")).toHaveTextContent("label-printer.exe"));
    await expect(within(dialog).queryByTestId("app-version-form-too-big")).toBeNull();

    await pickFile(dialog, fakeFile("label-printer-full.exe", APP_LIMITS.fileBytes + 1));
    const tooBig = await within(dialog).findByTestId("app-version-form-too-big", {}, { timeout: 5000 });
    await expect(tooBig).toHaveTextContent(
      tr("apps.upload.tooBig", { name: "label-printer-full.exe", size: formatFileSize(APP_LIMITS.fileBytes + 1) }),
    );
    await expect(within(dialog).queryByTestId("app-version-form-picked")).toBeNull();
    await expect(within(dialog).getByTestId("app-version-form-submit")).toBeDisabled();
    await expect(within(dialog).queryByTestId("app-version-form-progress")).toBeNull();
    await expect(appScenario.files).toEqual([]);
  },
};

// UPLOADING: the progress under the form — the XHR's own (the stub reports 40% of the bytes and holds the rest for the
// picture) — the upload button busy, the fields and the pick off.
export const UploadingShowsItsProgress: Story = {
  name: "Uploading — its progress",
  beforeEach: () => {
    holdUploads();
  },
  play: async () => {
    await rowAction("1", "upload");
    const dialog = await popup("app-version-form");
    await typeInto(within(dialog).getByTestId("app-version-form-version"), "1.3.0");
    await userEvent.click(within(dialog).getByTestId("app-version-form-note"));
    await userEvent.paste("Membaca pesanan Tokopedia.");
    await pickFile(dialog, fakeFile("san_warehouse_extension.zip", 4.4 * MB));
    await userEvent.click(within(dialog).getByTestId("app-version-form-submit"));

    const progress = await within(dialog).findByTestId("app-version-form-progress", {}, { timeout: 5000 });
    await waitFor(() => expect(progress).toHaveAttribute("data-percent", "40"), { timeout: 5000 });
    await expect(progress).toHaveTextContent(tr("apps.upload.uploading", { percent: 40 }));
    await expect(within(dialog).getByTestId("app-version-form-version")).toBeDisabled();
    await expect(within(dialog).getByTestId("app-version-form-pick")).toBeDisabled();
    await expect(within(dialog).getByTestId("app-version-form-remove")).toBeDisabled();
    await expect(within(dialog).getByTestId("app-version-form-submit")).toHaveAttribute("data-loading");
    // Still on its way: nothing confirmed, no version asked for.
    await expect(appScenario.files).toEqual([]);
    await expect(appScenario.versionCreates).toEqual([]);
  },
};

// UPLOADED: the file went up as the ROOT team's APP_FILE and was CONFIRMED, then AppVersionCreate named that document;
// the dialog closes, the row's latest version is the new one, and the app's page lists it first in its history under the
// name it downloads as.
export const UploadedBecomesTheNewest: Story = {
  name: "Uploaded — the new newest",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowAction("4", "upload");
    const dialog = await popup("app-version-form");
    await expect(within(dialog).getByTestId("app-version-form-app")).toHaveTextContent(tr("apps.upload.none"));
    await typeInto(within(dialog).getByTestId("app-version-form-version"), "0.1.0");
    await pickFile(dialog, fakeFile("draft.zip", 1.5 * MB));
    await userEvent.click(within(dialog).getByTestId("app-version-form-submit"));
    await waitFor(() => expect(screen.queryByTestId("app-version-form")).toBeNull(), { timeout: 5000 });

    // What went to the server: the file CONFIRMED as an APP_FILE of the root team (the stub records only those), then the
    // version naming that document.
    await expect(appScenario.files).toHaveLength(1);
    const file = appScenario.files[0]!;
    await expect(file).toMatchObject({ teamId: 1n, filename: "draft.zip", sizeBytes: BigInt(1.5 * MB) });
    await expect(appScenario.versionCreates).toEqual([{ appId: 4n, version: "0.1.0", note: "", documentId: file.documentId }]);

    await waitFor(() => expect(canvas.getByTestId("apps-latest-4")).toHaveTextContent("0.1.0"), { timeout: 5000 });
    await expect(canvas.queryByTestId("apps-no-version-4")).toBeNull();
    await waitFor(() => expect(canvas.getByTestId("apps-download-4")).toBeVisible(), { timeout: 5000 });

    await rowAction("4", "detail");
    await detailLoaded(canvasElement);
    const history = canvas.getByTestId("app-detail-history");
    await historyLoaded(history);
    await expect(versionOrder(history)).toEqual(["1000"]);
    await expect(within(history).getByTestId("apps-version-meta-1000")).toHaveTextContent("Draft App-0.1.0.zip");
  },
};

// A VERSION THE APP ALREADY HAS — trimmed, any case — is the server's refusal (ALREADY_EXISTS), said inside; the version
// field turns red and nothing is added.
export const AVersionAlreadyThereIsRefused: Story = {
  name: "Versi sudah ada — refused inside",
  play: async ({ canvasElement }) => {
    const dialog = await fillUpload("1", " 1.2.0 ", fakeFile("san_warehouse_extension.zip", 4.4 * MB));
    await userEvent.click(within(dialog).getByTestId("app-version-form-submit"));

    const refusal = await within(dialog).findByTestId("app-version-form-refusal", {}, { timeout: 5000 });
    await expect(refusal).toHaveTextContent(tr("apps.upload.versionTaken", { version: "1.2.0" }));
    await expect(refusal).toHaveAttribute("data-reason", "version-taken");
    await expect(within(dialog).getByTestId("app-version-form-version")).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(screen.getByTestId("app-version-form")).toBeVisible(), { timeout: 5000 });
    await expect(appScenario.versionCreates.map((v) => v.version)).toEqual(["1.2.0"]);
    await expect(within(canvasElement).getByTestId("apps-latest-1")).toHaveTextContent("1.2.0");
    await expect(appScenario.apps[0]!.versions).toHaveLength(3);
  },
};

// A FILE THE VERSION REFUSED (AppVersionCreate's INVALID_ARGUMENT — not a confirmed app file of the root team): said
// inside, the version field left as it is.
export const AFileRefusedIsSaidInside: Story = {
  name: "A file refused — said inside",
  beforeEach: refuseAppFiles(),
  play: async () => {
    const dialog = await fillUpload("1", "1.3.0", fakeFile("san_warehouse_extension.zip", 4.4 * MB));
    await userEvent.click(within(dialog).getByTestId("app-version-form-submit"));

    const refusal = await within(dialog).findByTestId("app-version-form-refusal", {}, { timeout: 5000 });
    await expect(refusal).toHaveTextContent(tr("apps.upload.fileRefused"));
    await expect(refusal).toHaveAttribute("data-reason", "file-refused");
    await expect(within(dialog).getByTestId("app-version-form-version")).not.toHaveAttribute("aria-invalid");
    await expect(appScenario.apps[0]!.versions).toHaveLength(3);
  },
};

// A FILE ALREADY ANOTHER VERSION'S (AppVersionCreate's ALREADY_EXISTS `file_taken` — a double submit; the same code as a
// taken version): read from its AppServiceError case, said inside in its own words — never as a taken version, the
// version field not marked.
export const AFileAlreadyAVersionIsNotATakenVersion: Story = {
  name: "A file already another version's — said as it is, not a taken version",
  beforeEach: refuseAppFiles("taken"),
  play: async () => {
    const dialog = await fillUpload("1", "1.3.0", fakeFile("san_warehouse_extension.zip", 4.4 * MB));
    await userEvent.click(within(dialog).getByTestId("app-version-form-submit"));

    const refusal = await within(dialog).findByTestId("app-version-form-refusal", {}, { timeout: 5000 });
    await expect(refusal).toHaveTextContent(tr("serviceError.app.fileTaken"));
    await expect(refusal).not.toHaveTextContent(tr("apps.upload.versionTaken", { version: "1.3.0" }));
    await expect(refusal).toHaveAttribute("data-reason", "failed");
    await expect(within(dialog).getByTestId("app-version-form-version")).not.toHaveAttribute("aria-invalid");
    await expect(appScenario.apps[0]!.versions).toHaveLength(3);
  },
};

// THE UPLOAD'S OWN REFUSAL (RequestUpload refused — storage not answering): said inside in the app's words, no version
// asked for.
export const AnUploadRefusedIsSaidInside: Story = {
  name: "The upload refused — said inside",
  beforeEach: () => refuseUploads(),
  play: async () => {
    const dialog = await fillUpload("1", "1.3.0", fakeFile("san_warehouse_extension.zip", 4.4 * MB));
    await userEvent.click(within(dialog).getByTestId("app-version-form-submit"));

    const refusal = await within(dialog).findByTestId("app-version-form-refusal", {}, { timeout: 5000 });
    await expect(refusal).toHaveTextContent(tr("serverError.unavailable"));
    await expect(refusal).toHaveAttribute("data-reason", "failed");
    await expect(appScenario.versionCreates).toEqual([]);
  },
};

// A PHONE: Unggah Versi is a bottom sheet, its upload at the foot.
export const PhoneUploadIsABottomSheet: Story = {
  name: "Phone · Unggah Versi — a bottom sheet",
  globals: PHONE,
  play: async () => {
    const sheet = await fillUpload("1", "1.3.0", fakeFile("san_warehouse_extension.zip", 4.4 * MB), true);
    await isBottomSheet(sheet);
    await expect(sheet.scrollWidth).toBeLessThanOrEqual(sheet.clientWidth + 1);
  },
};
