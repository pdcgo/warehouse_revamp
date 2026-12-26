import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { liveProducts } from "../../../../.storybook/productStub";
import { isABottomDrawer } from "../../../components/chrome/phoneFootStory";
import { toastSays } from "../../../components/feedback/toastStory";
import { nextFrame } from "../../../components/chrome/rowMenuStory";
import { userEvent } from "../../../lib/userEventStory";
import { AtEditMinyak, PRODUCT_FORM_META, attach, loaded, loadedMinyak, oblong, picture } from "./kit";

// PRODUCT FORM — a picture is SQUARE (a-product-picture-is-cut-square): one that is not 1:1 is cut before it is uploaded,
// one at a time, and the cover can be cut again. What a crop kept is read from the picture it made: `oblong` is red, green
// and blue from left to right.

const meta = {
  title: "Pages/Selling/Products/My Product/Form/Crop",
  ...PRODUCT_FORM_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const RED = "220,38,38";
const GREEN = "22,163,74";
const BLUE = "37,99,235";

/** The crop dialog, once its photo is laid out. */
async function cropAsks(position?: string) {
  const dialog = await screen.findByTestId("product-crop", {}, { timeout: 5000 });
  await waitFor(() => expect(dialog).toBeVisible());
  if (position) await waitFor(() => expect(screen.getByTestId("product-crop-position")).toHaveTextContent(position));
  // The dialog comes in small and grows: a drag is measured against the photo at its full size.
  await waitFor(() => expect(dialog.getAnimations({ subtree: true }).filter((a) => a.playState === "running")).toHaveLength(0));
  return within(dialog);
}

const cropCloses = () => waitFor(() => expect(screen.queryByTestId("product-crop")).toBeNull());

/** Pull something by a part of the photo's width — as a finger or a mouse does. */
async function pull(el: HTMLElement, partOfWidth: number, partOfHeight = 0) {
  const photo = screen.getByTestId("product-crop-photo").getBoundingClientRect();
  const from = el.getBoundingClientRect();
  const x = from.x + from.width / 2;
  const y = from.y + from.height / 2;
  const at = (type: string, clientX: number, clientY: number) =>
    el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, clientX, clientY }));

  // A scripted pointer cannot be captured.
  const capture = el.setPointerCapture;
  el.setPointerCapture = () => undefined;
  try {
    at("pointerdown", x, y);
    at("pointermove", x + partOfWidth * photo.width, y + partOfHeight * photo.height);
    at("pointerup", x + partOfWidth * photo.width, y + partOfHeight * photo.height);
  } finally {
    el.setPointerCapture = capture;
  }
  await nextFrame();
}

/** The picture in a box as it was uploaded — its size, and the colours at its left edge, by its middle and at its right
 * edge. */
async function uploaded(canvasElement: HTMLElement, index: number) {
  const shown = await within(canvasElement).findByTestId(`product-image-${index}`, {}, { timeout: 5000 });
  const img = new Image();
  img.src = shown.getAttribute("src")!;
  await img.decode();

  const board = document.createElement("canvas");
  board.width = img.naturalWidth;
  board.height = img.naturalHeight;
  const pen = board.getContext("2d")!;
  pen.drawImage(img, 0, 0);
  const at = (x: number) => [...pen.getImageData(x, Math.floor(board.height / 2), 1, 1).data.slice(0, 3)].join(",");

  return {
    size: `${board.width}x${board.height}`,
    colours: [at(1), at(Math.floor(board.width * 0.45)), at(board.width - 2)],
  };
}

/** NOT SQUARE, SO IT IS CUT FIRST — the whole photo in the dialog, the largest square in its middle; nothing is uploaded
 * before Potong. */
export const AnOblongOneIsCut: Story = {
  name: "Not square, cut first",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await attach(canvasElement, [await oblong("botol.png")]);

    const crop = await cropAsks();
    await expect(crop.getByText("Crop Image")).toBeVisible();
    await expect(screen.queryByTestId("product-crop-position")).toBeNull();
    await expect(canvas.queryByTestId("product-image-0")).toBeNull();
    await expect(crop.getByTestId("product-crop-skip")).toHaveTextContent("Cancel");

    await userEvent.click(crop.getByTestId("product-crop-take"));
    await cropCloses();
    // 200 of the 300 wide, from the middle: half the red, the green, half the blue.
    await expect(await uploaded(canvasElement, 0)).toEqual({ size: "200x200", colours: [RED, GREEN, BLUE] });
    await expect(canvas.getByTestId("product-images-help")).toHaveTextContent("1/5");
  },
};

/** THE FRAME IS MOVED AND SIZED — dragged to the photo's left edge it stops there; a corner pulled in makes it smaller and
 * it stays square. */
export const TheFrameMoves: Story = {
  name: "Frame moved and sized",
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    await attach(canvasElement, [await oblong("botol.png")]);
    const crop = await cropAsks();
    const frame = crop.getByTestId("product-crop-frame");
    const photo = crop.getByTestId("product-crop-photo");
    const width = () => frame.getBoundingClientRect().width / photo.getBoundingClientRect().width;

    // Far past the edge — it stops at it.
    await pull(frame, -0.9);
    await waitFor(() =>
      expect(Math.abs(frame.getBoundingClientRect().left - photo.getBoundingClientRect().left)).toBeLessThanOrEqual(1),
    );
    await expect(width()).toBeCloseTo(2 / 3, 1);

    // The bottom right corner, a third of the photo in: 200 → 100 of its pixels.
    await pull(crop.getByTestId("product-crop-corner-se"), -1 / 3, -1 / 2);
    await waitFor(() => expect(width()).toBeCloseTo(1 / 3, 1));
    await expect(Math.abs(frame.getBoundingClientRect().width - frame.getBoundingClientRect().height)).toBeLessThanOrEqual(1);

    await userEvent.click(crop.getByTestId("product-crop-take"));
    await cropCloses();
    await expect((await uploaded(canvasElement, 0)).colours).toEqual([RED, RED, RED]);
  },
};

/** BY THE KEYBOARD — the arrows move the frame, − makes it smaller. */
export const TheFrameTakesTheKeys: Story = {
  name: "Frame by keyboard",
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    await attach(canvasElement, [await oblong("botol.png")]);
    const crop = await cropAsks();
    const frame = crop.getByTestId("product-crop-frame");

    const photo = crop.getByTestId("product-crop-photo");
    const gap = () => photo.getBoundingClientRect().right - frame.getBoundingClientRect().right;

    frame.focus();
    await userEvent.keyboard("{ArrowRight>20/}");
    await waitFor(() => expect(Math.abs(gap())).toBeLessThanOrEqual(1));
    await userEvent.click(crop.getByTestId("product-crop-take"));
    await cropCloses();
    // At the right edge: none of the red is left.
    await expect((await uploaded(canvasElement, 0)).colours).toEqual([GREEN, GREEN, BLUE]);
  },
};

/** SEVERAL AT ONCE — a square one is never asked about; the others are asked one at a time, and the skipped one is left
 * out. */
export const SeveralAreAskedOneAtATime: Story = {
  name: "Several, one at a time",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await attach(canvasElement, [await oblong("depan.png"), await picture("rata.png", "#16a34a"), await oblong("belakang.png")]);

    let crop = await cropAsks("1/2");
    await expect(crop.getByTestId("product-crop-skip")).toHaveTextContent("Skip");
    await userEvent.click(crop.getByTestId("product-crop-skip"));
    crop = await cropAsks("2/2");
    await userEvent.click(crop.getByTestId("product-crop-take"));
    await cropCloses();

    // In the order they came: the square one as it was (96), then the cut.
    await expect((await uploaded(canvasElement, 1)).size).toBe("200x200");
    await expect((await uploaded(canvasElement, 0)).size).toBe("96x96");
    await expect(canvas.getByTestId("product-images-help")).toHaveTextContent("2/5");
  },
};

/** × LEAVES OUT EVERY ONE STILL TO COME — what was cut before it stays. */
export const ClosingLeavesTheRestOut: Story = {
  name: "Closed, the rest left out",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await attach(canvasElement, [await oblong("satu.png"), await oblong("dua.png"), await oblong("tiga.png")]);

    const crop = await cropAsks("1/3");
    await userEvent.click(crop.getByTestId("product-crop-take"));
    const next = await cropAsks("2/3");
    await userEvent.click(next.getByRole("button", { name: "Close" }));
    await cropCloses();

    await canvas.findByTestId("product-image-0", {}, { timeout: 5000 });
    await expect(canvas.getByTestId("product-images-help")).toHaveTextContent("1/5");
  },
};

/** A FILE THE BROWSER CANNOT OPEN is refused at the gallery, in red, and nothing is uploaded. */
export const NotToBeOpened: Story = {
  name: "Cannot be opened",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await attach(canvasElement, [new File(["heic"], "IMG_0042.heic", { type: "image/heic" })]);

    await waitFor(() =>
      expect(canvas.getByTestId("product-images-refused")).toHaveTextContent("This image cannot be opened. Use a JPG, PNG or WebP."),
    );
    await expect(screen.queryByTestId("product-crop")).toBeNull();
    await expect(canvas.queryByTestId("product-image-0")).toBeNull();
  },
};

/** THE COVER IS CUT AGAIN — from the WHOLE photo when it was picked on this form, the frame where it was: what the first
 * cut left out can come back. */
export const TheCoverIsCutAgain: Story = {
  name: "Cover, cut again",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await attach(canvasElement, [await oblong("botol.png")]);
    let crop = await cropAsks();
    await pull(crop.getByTestId("product-crop-frame"), -0.9);
    await userEvent.click(crop.getByTestId("product-crop-take"));
    await cropCloses();
    await expect((await uploaded(canvasElement, 0)).colours).toEqual([RED, RED, GREEN]);

    await userEvent.click(canvas.getByTestId("crop-product-image"));
    crop = await cropAsks();
    const frame = crop.getByTestId("product-crop-frame").getBoundingClientRect();
    const photo = crop.getByTestId("product-crop-photo").getBoundingClientRect();
    await expect(Math.abs(frame.left - photo.left)).toBeLessThanOrEqual(1);
    await expect(photo.width / photo.height).toBeCloseTo(1.5, 1);

    await pull(crop.getByTestId("product-crop-frame"), 0.9);
    await userEvent.click(crop.getByTestId("product-crop-take"));
    await cropCloses();
    await waitFor(() => expect(canvas.queryByTestId("product-image-recropping")).toBeNull(), { timeout: 5000 });
    await expect((await uploaded(canvasElement, 0)).colours).toEqual([GREEN, GREEN, BLUE]);
    // In its place, not beside it.
    await expect(canvas.getByTestId("product-images-help")).toHaveTextContent("1/5");
  },
};

/** A COVER SAVED BEFORE is cut again from the picture the product keeps; the others stay. */
export const ASavedCoverIsCutAgain: Story = {
  name: "Saved cover, cut again",
  render: () => <AtEditMinyak />,
  play: async ({ canvasElement }) => {
    const canvas = await loadedMinyak(canvasElement);
    const before = canvas.getByTestId("product-image-0").getAttribute("src")!;
    const label = canvas.getByTestId("product-image-1").getAttribute("src")!;

    await userEvent.click(canvas.getByTestId("crop-product-image"));
    const crop = await cropAsks();
    await expect(crop.getByTestId("product-crop-skip")).toHaveTextContent("Cancel");
    await pull(crop.getByTestId("product-crop-corner-se"), -0.4, -0.4);
    await userEvent.click(crop.getByTestId("product-crop-take"));
    await cropCloses();

    await waitFor(() => expect(canvas.getByTestId("product-image-0").getAttribute("src")).not.toBe(before), { timeout: 5000 });
    const cut = canvas.getByTestId("product-image-0").getAttribute("src")!;
    await expect(canvas.getByTestId("product-image-1")).toHaveAttribute("src", label);

    await userEvent.click(canvas.getByTestId("product-edit-save"));
    await waitFor(() => expect(canvas.getByTestId("at-products")).toBeInTheDocument());
    await expect(liveProducts().find((p) => p.id === 700n)!.defaultImageUrl).toBe(cut);
  },
};

/** A SAVED COVER THAT CANNOT BE READ — gone from the store, or a store that will not hand it to a page: said, with the way
 * round it, and the cover stays. */
export const ACoverThatCannotBeRead: Story = {
  name: "Saved cover, cannot be read",
  render: () => <AtEditMinyak />,
  // Before the page draws: it reads the product as it opens. Port 1, so the browser gives up at once.
  beforeEach: () => {
    liveProducts().find((p) => p.id === 700n)!.images[0] = {
      url: "http://localhost:1/depan.jpg",
      thumbnailUrl: "http://localhost:1/depan.jpg",
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = await loadedMinyak(canvasElement);

    await userEvent.click(canvas.getByTestId("crop-product-image"));
    await toastSays("This image could not be opened to crop");
    await expect(screen.queryByTestId("product-crop")).toBeNull();
    await expect(canvas.getByTestId("product-image-0")).toHaveAttribute("src", "http://localhost:1/depan.jpg");
  },
};

/** ON A PHONE the crop is a drawer from the bottom (a-phones-dialog-is-a-drawer), its two buttons half the width each. */
export const PhoneCrop: Story = {
  name: "Phone · in a drawer",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    await attach(canvasElement, [await oblong("botol.png")]);

    const crop = await cropAsks();
    await isABottomDrawer(screen.getByTestId("product-crop"));
    const skip = crop.getByTestId("product-crop-skip").getBoundingClientRect().width;
    const take = crop.getByTestId("product-crop-take").getBoundingClientRect().width;
    await expect(Math.abs(skip - take)).toBeLessThanOrEqual(1);
  },
};
