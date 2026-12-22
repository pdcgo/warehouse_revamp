import { expect, fireEvent, screen, userEvent, waitFor } from "storybook/test";

import { layerHears } from "../chrome/layerStory";

// STORY-ONLY — a real picture to pick, and the hands that crop it. Imported by `*.stories.tsx` only.

/** A picture with a red left half and a green right half, so a crop can be told by its colour. */
export async function halvesPng(name: string, width: number, height: number): Promise<File> {
  const board = document.createElement("canvas");
  board.width = width;
  board.height = height;
  const pen = board.getContext("2d")!;
  pen.fillStyle = "#dc2626";
  pen.fillRect(0, 0, width, height);
  pen.fillStyle = "#16a34a";
  pen.fillRect(width / 2, 0, width / 2, height);
  const blob = await new Promise<Blob>((resolve) => board.toBlob((b) => resolve(b!), "image/png"));

  return new File([blob], name, { type: "image/png" });
}

/** The open crop dialog, once its frame lies on the picture. */
export async function cropReady(): Promise<HTMLElement> {
  const dialog = await screen.findByTestId("image-crop");
  await layerHears(dialog);
  await waitFor(() => expect(screen.getByTestId("image-crop-use")).toBeEnabled());

  return dialog;
}

/** Drags a corner of the frame to a place on the picture, given as parts of its width and height (0–1). */
export async function dragCorner(corner: "nw" | "ne" | "se" | "sw", toX: number, toY: number): Promise<void> {
  const handle = screen.getByTestId(`image-crop-${corner}`);
  const from = handle.getBoundingClientRect();
  const picture = screen.getByTestId("image-crop-picture").getBoundingClientRect();
  const start = { clientX: from.x + from.width / 2, clientY: from.y + from.height / 2 };
  const end = { clientX: picture.x + picture.width * toX, clientY: picture.y + picture.height * toY };
  const mouse = { pointerType: "mouse", isPrimary: true, button: 0, buttons: 1 };

  await fireEvent.pointerDown(handle, { ...mouse, ...start });
  await fireEvent.pointerMove(document, { ...mouse, ...end });
  await fireEvent.pointerUp(document, { ...mouse, ...end, buttons: 0 });
}

/** From a photo's Crop button: keeps the green right part of `halvesPng` and uses it. */
export async function cropToTheGreen(testId: string): Promise<void> {
  await userEvent.click(await screen.findByTestId(`${testId}-crop`));
  await cropReady();
  await dragCorner("nw", 0.6, 0.1);
  await userEvent.click(screen.getByTestId("image-crop-use"));
  await waitFor(() => expect(screen.queryByTestId("image-crop")).toBeNull());
}
