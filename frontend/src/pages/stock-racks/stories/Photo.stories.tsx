import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { RACK_PHOTO, STOCK_WAREHOUSE } from "../../../../.storybook/stockFixtures";
import { holdUploads, refuseUploads, uploadScenario } from "../../../../.storybook/uploadScenario";
import { layerHears } from "../../../components/chrome/layerStory";
import { cropToTheGreen, halvesPng } from "../../../components/inputs/imageCropStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { StockRacksPage } from "../index";

// A RACK'S PHOTO (rack_flow.md: a rack may carry a picture, and it may be changed) — picked in the form, sent on the save.
// B-01 (504) has one; A-01 (501) has none.

const meta = {
  title: "Pages/Stock/Racks/Photo",
  component: StockRacksPage,
  parameters: { signedIn: true },
  beforeEach: () => {
    asTeam(STOCK_WAREHOUSE)();
    asRole(Role.WAREHOUSE_ADMIN)();
  },
} satisfies Meta<typeof StockRacksPage>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openForm(canvasElement: HTMLElement, testId: string) {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByTestId(testId, {}, { timeout: 4000 }));
  await layerHears(await screen.findByTestId("rack-form"));
  return canvas;
}

/** A real picture, as wide as a phone's camera makes it. */
async function picked(width = 3000, height = 2000): Promise<File> {
  const board = document.createElement("canvas");
  board.width = width;
  board.height = height;
  const pen = board.getContext("2d")!;
  pen.fillStyle = "#0f766e";
  pen.fillRect(0, 0, width, height);
  const blob = await new Promise<Blob>((resolve) => board.toBlob((b) => resolve(b!), "image/png"));
  return new File([blob], "rak.png", { type: "image/png" });
}

const pick = (file: File) => userEvent.upload(screen.getByTestId("rack-photo-input"), file);
const photoOf = (canvas: ReturnType<typeof within>, id: string) =>
  within(canvas.getByTestId(`rack-photo-${id}`)).getByRole("presentation", { hidden: true }) as HTMLImageElement;

/** Added to a rack that had none; what is stored is smaller than what was picked. */
export const AddOne: Story = {
  name: "Add one",
  play: async ({ canvasElement }) => {
    const canvas = await openForm(canvasElement, "edit-rack-501");
    await pick(await picked());
    await expect(await screen.findByTestId("rack-photo-shown")).toBeVisible();
    await userEvent.click(screen.getByTestId("submit-rack"));

    await waitFor(() => expect(canvas.getByTestId("rack-photo-501")).toBeVisible(), { timeout: 4000 });
    await waitFor(() => expect(photoOf(canvas, "501").naturalWidth).toBe(1600));
  },
};

/** The form opens on the photo it has; taken off and saved, the rack shows its icon again. */
export const RemoveIt: Story = {
  name: "Remove it",
  play: async ({ canvasElement }) => {
    const canvas = await openForm(canvasElement, "edit-rack-504");
    await userEvent.click(screen.getByTestId("rack-photo-remove"));
    await userEvent.click(screen.getByTestId("submit-rack"));
    await waitFor(() => expect(canvas.queryByTestId("rack-photo-504")).toBeNull());
  },
};

/** Renaming a rack keeps its photo. */
export const RenamingKeepsIt: Story = {
  name: "Renaming keeps it",
  play: async ({ canvasElement }) => {
    const canvas = await openForm(canvasElement, "edit-rack-504");
    await expect(screen.getByTestId("rack-photo-shown")).toBeVisible();
    await userEvent.type(screen.getByTestId("rack-name"), "-X", { delay: 40 });
    await userEvent.click(screen.getByTestId("submit-rack"));
    await waitFor(() => expect(canvas.getByTestId("rack-row-504")).toHaveTextContent("B-01-X"));
    await expect(photoOf(canvas, "504").src).toBe(RACK_PHOTO);
  },
};

/** A small picture opens big — and does not open the rack. */
export const OpensBig: Story = {
  name: "Opens big",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId("rack-photo-504", {}, { timeout: 4000 }));
    const big = await screen.findByTestId("image-preview");
    await layerHears(big);
    await expect(big).toHaveTextContent("B-01");
    await expect(canvas.getByTestId("racks-page")).toBeInTheDocument();
  },
};

/** The photo a rack already has is cropped and saved in its place; cropping alone does not save the rack. */
export const CropTheKeptOne: Story = {
  name: "Crop the kept one",
  play: async ({ canvasElement }) => {
    const canvas = await openForm(canvasElement, "edit-rack-501");
    await pick(await halvesPng("rak.png", 1500, 1000));
    await userEvent.click(screen.getByTestId("submit-rack"));
    await waitFor(() => expect(canvas.getByTestId("rack-photo-501")).toBeVisible(), { timeout: 4000 });
    await waitFor(() => expect(photoOf(canvas, "501").naturalWidth).toBe(1500));
    await waitFor(() => expect(screen.queryByTestId("rack-form")).toBeNull());

    await openForm(canvasElement, "edit-rack-501");
    await cropToTheGreen("rack-photo");
    await expect(screen.getByTestId("rack-form")).toBeVisible();
    await expect(photoOf(canvas, "501").naturalWidth).toBe(1500);
    await userEvent.click(screen.getByTestId("submit-rack"));
    // 60% to 90% of 1500 across.
    await waitFor(() => expect(Math.abs(photoOf(canvas, "501").naturalWidth - 450)).toBeLessThan(20), { timeout: 4000 });
  },
};

/** While it goes up nothing in the form can change. */
export const StillWhileItSaves: Story = {
  name: "Still while it saves",
  play: async ({ canvasElement }) => {
    const letGo = holdUploads();
    const canvas = await openForm(canvasElement, "edit-rack-501");
    await pick(await picked(40, 40));
    await userEvent.click(screen.getByTestId("submit-rack"));

    await waitFor(() => expect(screen.getByTestId("rack-name")).toHaveAttribute("readonly"));
    await expect(screen.getByTestId("rack-photo-remove")).toBeDisabled();
    await expect(screen.getByTestId("submit-rack")).toBeDisabled();
    letGo();
    await waitFor(() => expect(canvas.getByTestId("rack-photo-501")).toBeVisible(), { timeout: 4000 });
  },
};

/** Cancel while the photo goes up: the rack stays as it was. */
export const CancelMidUpload: Story = {
  name: "Cancel while it goes up",
  play: async ({ canvasElement }) => {
    const letGo = holdUploads();
    const canvas = await openForm(canvasElement, "edit-rack-501");
    await userEvent.type(screen.getByTestId("rack-name"), "-X", { delay: 40 });
    await pick(await picked(40, 40));
    await userEvent.click(screen.getByTestId("submit-rack"));
    await waitFor(() => expect(screen.getByTestId("rack-name")).toHaveAttribute("readonly"));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByTestId("rack-form")).toBeNull());

    letGo();
    // Long enough for the upload to land and a save to show.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await expect(canvas.getByTestId("rack-row-501")).not.toHaveTextContent("A-01-X");
    await expect(canvas.queryByTestId("rack-photo-501")).toBeNull();
  },
};

/** A failed upload saves nothing: the form stays open with what was typed and picked, and saving again works. */
export const UploadFails: Story = {
  name: "Upload fails, then works",
  play: async ({ canvasElement }) => {
    refuseUploads();
    const canvas = await openForm(canvasElement, "open-create-rack");
    await userEvent.type(screen.getByTestId("rack-name"), "C-01", { delay: 40 });
    await pick(await picked(40, 40));
    await userEvent.click(screen.getByTestId("submit-rack"));

    await expect(await screen.findByTestId("rack-form-error")).toHaveTextContent("not saved yet");
    await expect(canvas.queryByText("C-01")).toBeNull();
    await expect(screen.getByTestId("rack-photo-shown")).toBeVisible();

    uploadScenario.refusal = "";
    await waitFor(() => expect(screen.getByTestId("submit-rack")).toBeEnabled());
    await userEvent.click(screen.getByTestId("submit-rack"));
    await waitFor(() => expect(canvas.getByText("C-01")).toBeVisible(), { timeout: 4000 });
  },
};

/** Entered from the name and refused: the hands stay on the name to correct it. */
export const ARefusedNameKeepsTheFocus: Story = {
  name: "A refused name keeps the focus",
  play: async ({ canvasElement }) => {
    const canvas = await openForm(canvasElement, "open-create-rack");
    const name = screen.getByTestId("rack-name");
    await userEvent.type(name, "a-01", { delay: 40 });
    await pick(await picked(40, 40));
    await userEvent.click(name);
    await userEvent.keyboard("{Enter}");
    await expect(await screen.findByTestId("rack-form-error")).toHaveTextContent("already exists");
    await waitFor(() => expect(name).not.toHaveAttribute("readonly"));
    await expect(name).toHaveFocus();

    await userEvent.type(name, "-B{Enter}", { delay: 40 });
    await waitFor(() => expect(canvas.getByText("a-01-B")).toBeVisible(), { timeout: 4000 });
  },
};

/** A phone may choose a picture it already has: the picker does not force the camera. */
export const FromTheGallery: Story = {
  name: "From the gallery",
  play: async ({ canvasElement }) => {
    await openForm(canvasElement, "open-create-rack");
    await expect(screen.getByTestId("rack-photo-input")).not.toHaveAttribute("capture");
  },
};

/** A file that is no picture is refused before it goes anywhere. */
export const NotAPicture: Story = {
  name: "Not a picture",
  play: async ({ canvasElement }) => {
    await openForm(canvasElement, "edit-rack-501");
    await pick(new File(["not a picture"], "rak.png", { type: "image/png" }));
    await userEvent.click(screen.getByTestId("submit-rack"));
    await expect(await screen.findByTestId("rack-form-error")).toBeVisible();
  },
};

export const Mobile: Story = {
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId("rack-photo-504", {}, { timeout: 4000 }));
    await layerHears(await screen.findByTestId("image-preview"));
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
