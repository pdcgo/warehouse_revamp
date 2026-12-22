import { StrictMode, useEffect, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button, Image, Stack } from "@chakra-ui/react";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { escapeFrom } from "../chrome/layerStory";
import { ImageCropDialog, description } from "./ImageCropDialog";
import { cropReady, dragCorner, halvesPng } from "./imageCropStory";

const onCropped = fn();

// The picture is 3000 × 2000: red on its left half, green on its right.
function Cropping({ bad }: { bad?: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [open, setOpen] = useState(true);
  const [result, setResult] = useState("");
  useEffect(() => {
    if (bad) setFile(new File(["not a picture"], "rak.png", { type: "image/png" }));
    else void halvesPng("rak.png", 3000, 2000).then(setFile);
  }, [bad]);

  return (
    <Stack align="start">
      <Button onClick={() => setOpen(true)}>Crop</Button>
      {result && <Image src={result} alt="" maxW="80" data-testid="result" />}
      {file && open && (
        <ImageCropDialog
          photo={file}
          onClose={() => setOpen(false)}
          onCropped={(cropped) => {
            onCropped(cropped);
            setResult(URL.createObjectURL(cropped));
            setOpen(false);
          }}
        />
      )}
    </Stack>
  );
}

const meta = {
  title: "Components/Inputs/ImageCropDialog",
  component: ImageCropDialog,
  parameters: { docs: { description: { component: description } } },
  args: { photo: new File([], ""), onCropped: () => {}, onClose: () => {} },
  render: () => <Cropping />,
  beforeEach: () => {
    onCropped.mockClear();
  },
} satisfies Meta<typeof ImageCropDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The frame opens over the middle of the picture. */
export const Default: Story = {
  play: async () => {
    await cropReady();
    const frame = screen.getByTestId("image-crop-frame").getBoundingClientRect();
    const picture = screen.getByTestId("image-crop-picture").getBoundingClientRect();
    await expect(frame.width / picture.width).toBeCloseTo(0.8, 1);
  },
};

/** The corner is dragged onto the green half: what comes back is green only, cut at the photo's own detail. */
export const DragACorner: Story = {
  name: "Drag a corner",
  play: async () => {
    await cropReady();
    await dragCorner("nw", 0.6, 0.2);
    await userEvent.click(screen.getByTestId("image-crop-use"));

    await waitFor(() => expect(onCropped).toHaveBeenCalledTimes(1));
    const cropped = onCropped.mock.calls[0]![0] as File;
    await expect(cropped.name).toBe("rak.jpg");
    const bitmap = await createImageBitmap(cropped);
    // From 60% to 90% of 3000 across, from 20% to 90% of 2000 down — give or take a screen pixel.
    await expect(Math.abs(bitmap.width - 900)).toBeLessThan(30);
    await expect(Math.abs(bitmap.height - 1400)).toBeLessThan(30);

    const board = document.createElement("canvas");
    board.width = bitmap.width;
    board.height = bitmap.height;
    const pen = board.getContext("2d")!;
    pen.drawImage(bitmap, 0, 0);
    const [red, green] = pen.getImageData(2, 2, 1, 1).data;
    await expect(green!).toBeGreaterThan(red!);
  },
};

/** A picked ratio shapes the frame, holds while a corner is dragged, and is the shape of what comes back. */
export const HeldToARatio: Story = {
  name: "Held to a ratio",
  play: async () => {
    await cropReady();
    const frame = screen.getByTestId("image-crop-frame");
    const shape = () => {
      const { width, height } = frame.getBoundingClientRect();
      return width / height;
    };
    const pick = (name: string) => userEvent.click(screen.getByTestId(`image-crop-ratio-${name}`));

    await pick("1:1");
    await waitFor(() => expect(shape()).toBeCloseTo(1, 1));
    const square = frame.getBoundingClientRect().width;

    for (const [name, ratio] of [["9:16", 9 / 16], ["16:9", 16 / 9], ["3:4", 3 / 4], ["4:3", 4 / 3], ["original", 3 / 2]] as const) {
      await pick(name);
      await waitFor(() => expect(shape()).toBeCloseTo(ratio, 1));
    }

    // Back to the first one: as big as it was, however many were tried.
    await pick("1:1");
    await waitFor(() => expect(Math.abs(frame.getBoundingClientRect().width - square)).toBeLessThan(2));

    await dragCorner("nw", 0.5, 0.5);
    await waitFor(() => expect(frame.getBoundingClientRect().width).toBeLessThan(square - 20));
    await expect(shape()).toBeCloseTo(1, 1);

    await userEvent.click(screen.getByTestId("image-crop-use"));
    await waitFor(() => expect(onCropped).toHaveBeenCalledTimes(1));
    const bitmap = await createImageBitmap(onCropped.mock.calls[0]![0] as File);
    await expect(Math.abs(bitmap.width - bitmap.height)).toBeLessThan(5);
  },
};

/** Back to free: the frame stays where it lies, and its corners go anywhere again. */
export const FreeAgain: Story = {
  name: "Free again",
  play: async () => {
    await cropReady();
    const frame = screen.getByTestId("image-crop-frame");
    await userEvent.click(screen.getByTestId("image-crop-ratio-1:1"));
    await waitFor(() => {
      const { width, height } = frame.getBoundingClientRect();
      expect(width / height).toBeCloseTo(1, 1);
    });
    const square = frame.getBoundingClientRect();

    await userEvent.click(screen.getByTestId("image-crop-ratio-free"));
    await expect(Math.abs(frame.getBoundingClientRect().width - square.width)).toBeLessThan(2);
    await dragCorner("nw", 0.1, 0.5);
    await waitFor(() => {
      const { width, height } = frame.getBoundingClientRect();
      expect(width / height).toBeGreaterThan(1.5);
    });
  },
};

/** The frame is moved and resized from the keyboard too. */
export const FromTheKeyboard: Story = {
  name: "From the keyboard",
  play: async () => {
    await cropReady();
    const frame = screen.getByTestId("image-crop-frame");
    const before = frame.getBoundingClientRect();
    frame.focus();
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() => expect(frame.getBoundingClientRect().x).toBeGreaterThan(before.x));
    await userEvent.keyboard("{Alt>}{Shift>}{ArrowLeft}{/Shift}{/Alt}");
    await waitFor(() => expect(frame.getBoundingClientRect().width).toBeLessThan(before.width));
  },
};

/** Opened by a click in StrictMode, as the app runs on a developer's machine: the picture still loads. */
export const OpenedByAClick: Story = {
  name: "Opened by a click",
  render: () => (
    <StrictMode>
      <Cropping />
    </StrictMode>
  ),
  play: async ({ canvasElement }) => {
    await escapeFrom(await cropReady());
    await waitFor(() => expect(screen.queryByTestId("image-crop")).toBeNull());
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Crop" }));
    await cropReady();
    await expect(screen.queryByTestId("image-crop-error")).toBeNull();
  },
};

/** Zoomed, then the window turns: the picture still fills its place, so no white is cut. */
export const TurnedWhileZoomed: Story = {
  name: "Turned while zoomed",
  play: async () => {
    await cropReady();
    const picture = screen.getByTestId("image-crop-picture");
    const viewport = picture.parentElement!;
    screen.getByTestId("image-crop-frame").focus();
    await userEvent.keyboard("{+}{+}{+}");
    await waitFor(() => expect(picture.getBoundingClientRect().width).toBeGreaterThan(viewport.clientWidth + 10));

    picture.style.maxWidth = "200px";
    await waitFor(() => expect(viewport.clientWidth).toBe(200));
    await waitFor(() => expect(Math.abs(picture.getBoundingClientRect().width - 200)).toBeLessThan(2));
    await expect(Math.abs(picture.getBoundingClientRect().x - viewport.getBoundingClientRect().x)).toBeLessThan(2);
  },
};

/** Cancelled while it is being cut: the photo stays as it was. */
export const CancelWhileItCuts: Story = {
  name: "Cancel while it cuts",
  play: async () => {
    await cropReady();
    // Both in one go, before a 3000 × 2000 picture can be read.
    screen.getByTestId("image-crop-use").click();
    screen.getByRole("button", { name: "Cancel" }).click();
    await waitFor(() => expect(screen.queryByTestId("image-crop")).toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await expect(onCropped).not.toHaveBeenCalled();
  },
};

/** A kept photo whose address no longer answers says so. */
export const KeptPhotoGone: Story = {
  name: "Kept photo gone",
  render: (args) => <ImageCropDialog {...args} photo="/no-such-photo.invalid/x" />,
  beforeEach: () => {
    const real = window.fetch;
    window.fetch = (input, init) =>
      String(input).includes("no-such-photo") ? Promise.resolve(new Response("", { status: 404 })) : real(input, init);
    return () => {
      window.fetch = real;
    };
  },
  play: async () => {
    await expect(await screen.findByTestId("image-crop-error")).toHaveTextContent("could not be opened");
    await expect(screen.getByTestId("image-crop-use")).toBeDisabled();
  },
};

/** Esc hands back nothing. */
export const EscKeepsThePhoto: Story = {
  name: "Esc keeps the photo",
  play: async () => {
    await escapeFrom(await cropReady());
    await waitFor(() => expect(screen.queryByTestId("image-crop")).toBeNull());
    await expect(onCropped).not.toHaveBeenCalled();
  },
};

/** A file the browser cannot draw says so and cannot be used. */
export const NotAPicture: Story = {
  name: "Not a picture",
  render: () => <Cropping bad />,
  play: async () => {
    await expect(await screen.findByTestId("image-crop-error")).toBeVisible();
    await expect(screen.getByTestId("image-crop-use")).toBeDisabled();
  },
};

export const Mobile: Story = {
  globals: { viewport: { value: "mobile2" } },
  play: async () => {
    await cropReady();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    await expect(screen.getByTestId("image-crop-se").getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
  },
};
