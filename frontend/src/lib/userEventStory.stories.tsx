import { useState } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button, Menu, Portal } from "@chakra-ui/react";
import { expect, userEvent as paced, within } from "storybook/test";

import { openMenuFrom } from "../components/chrome/rowMenuStory";
import { userEvent } from "./userEventStory";

// HOW THE KIT'S `userEvent` CLICKS (lib/userEventStory.ts, #540) — with no timer of user-event's: `storybook/test`'s
// own waits one between a click's move, press and release and one after them, and on a full run every timer waits
// behind the other story files' work (a story of a few clicks ran past vitest's 15 s, #537). Each story counts the
// timers the page's window is asked for while ONE call runs, beside the same call made through `storybook/test`'s
// userEvent (Storybook's own wrapper sets one timer a call either way), and reads that the page got it.

/** A button that counts its clicks, a menu (zag's, as every ⋯ menu), a box, a file, a list that picks several. */
function APanel() {
  const [clicks, setClicks] = useState(0);
  const [chosen, setChosen] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState("");
  const [picked, setPicked] = useState<string[]>([]);

  return (
    <div>
      <button type="button" data-testid="ue-button" onClick={() => setClicks((n) => n + 1)}>
        Klik
      </button>
      <span data-testid="ue-clicks">{clicks}</span>
      <Menu.Root onSelect={(details) => setChosen(details.value)}>
        <Menu.Trigger asChild>
          <Button size="xs" data-testid="ue-menu">
            Aksi
          </Button>
        </Menu.Trigger>
        <Portal>
          <Menu.Positioner>
            <Menu.Content>
              <Menu.Item value="ubah" data-testid="ue-menu-ubah">
                Ubah
              </Menu.Item>
              <Menu.Item value="hapus" data-testid="ue-menu-hapus">
                Hapus
              </Menu.Item>
            </Menu.Content>
          </Menu.Positioner>
        </Portal>
      </Menu.Root>
      <span data-testid="ue-chosen">{chosen}</span>
      <input data-testid="ue-box" value={text} onChange={(e) => setText(e.target.value)} />
      <input type="file" data-testid="ue-file" onChange={(e) => setFile(e.target.files?.[0]?.name ?? "")} />
      <span data-testid="ue-file-name">{file}</span>
      <select
        multiple
        data-testid="ue-list"
        value={picked}
        onChange={(e) => setPicked(Array.from(e.target.selectedOptions, (o) => o.value))}
      >
        <option value="a">A</option>
        <option value="b">B</option>
      </select>
    </div>
  );
}

const meta = {
  title: "Lib/userEventStory",
  component: APanel,
  parameters: { layout: "padded" },
} satisfies Meta<typeof APanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** How many timers the page's window is asked for while `run` runs. */
async function timersDuring(run: () => Promise<unknown>): Promise<number> {
  const real = window.setTimeout;
  let asked = 0;
  window.setTimeout = ((...args: Parameters<typeof window.setTimeout>) => {
    asked++;
    return real(...args);
  }) as typeof window.setTimeout;

  try {
    await run();
  } finally {
    window.setTimeout = real;
  }

  return asked;
}

/** The panel's parts. */
function panel(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  return {
    canvas,
    button: canvas.getByTestId("ue-button"),
    menu: canvas.getByTestId("ue-menu"),
    box: canvas.getByTestId("ue-box"),
    file: canvas.getByTestId("ue-file"),
    list: canvas.getByTestId("ue-list") as HTMLSelectElement,
  };
}

/**
 * The timers of the kit's call and of `storybook/test`'s, each made with the focus already on `on` — a focus that MOVES
 * sets a timer of the page's own (Chakra's focus-visible), which is not the call's.
 */
async function bothCalls(on: HTMLElement, kit: () => Promise<unknown>, own: () => Promise<unknown>) {
  on.focus();
  const atOnce = await timersDuring(kit);
  on.focus();
  const pacedOnes = await timersDuring(own);

  return { atOnce, pacedOnes };
}

/**
 * A CLICK, A HOVER, A PICK, AN UPLOAD, A PASTE SET NO TIMER OF USER-EVENT'S — each call fewer than `storybook/test`'s
 * own (a click two fewer: its three are gone, Storybook's wrapper sets one more for the move), and the page gets it.
 */
export const ClicksSetNoTimer: Story = {
  name: "A click, a hover, a pick, an upload, a paste set no timer of user-event's",
  play: async ({ canvasElement }) => {
    const { canvas, button, box, file, list } = panel(canvasElement);
    const photo = new File(["x"], "resi.png", { type: "image/png" });

    const calls: [string, HTMLElement, () => Promise<unknown>, () => Promise<unknown>][] = [
      ["click", button, () => userEvent.click(button), () => paced.click(button)],
      ["hover", button, () => userEvent.hover(button), () => paced.hover(button)],
      ["unhover", button, () => userEvent.unhover(button), () => paced.unhover(button)],
      ["upload", file, () => userEvent.upload(file, photo), () => paced.upload(file, photo)],
      ["selectOptions", list, () => userEvent.selectOptions(list, ["a", "b"]), () => paced.selectOptions(list, ["a", "b"])],
      ["deselectOptions", list, () => userEvent.deselectOptions(list, "a"), () => paced.deselectOptions(list, "b")],
      ["paste", box, () => userEvent.paste("12"), () => paced.paste("34")],
    ];

    const counts: string[] = [];
    const notFewer: string[] = [];
    for (const [name, on, kit, own] of calls) {
      const { atOnce, pacedOnes } = await bothCalls(on, kit, own);
      counts.push(`${name} ${atOnce}/${pacedOnes}`);
      if (atOnce >= pacedOnes) notFewer.push(`${name} ${atOnce}/${pacedOnes}`);
    }
    await expect(notFewer, `timers, kit/storybook's: ${counts.join(", ")}`).toEqual([]);

    const click = await bothCalls(button, () => userEvent.click(button), () => paced.click(button));
    await expect(click.atOnce, `a click's timers, kit/storybook's: ${click.atOnce}/${click.pacedOnes}`).toBe(
      click.pacedOnes - 2,
    );

    // The page got every one: 2 + 2 clicks, the file, both picks then each dropped, both pastes.
    await expect(canvas.getByTestId("ue-clicks")).toHaveTextContent("4");
    await expect(canvas.getByTestId("ue-file-name")).toHaveTextContent("resi.png");
    await expect(Array.from(list.selectedOptions, (o) => o.value)).toEqual([]);
    await expect(box).toHaveValue("1234");
  },
};

/**
 * A MENU'S ITEM IS PICKED — zag picks the item its last render marked under the pointer, so the kit's click lets the
 * page draw the move before it presses. All at once with no turn between (`delay: null` alone) it picks nothing: the
 * mark is not drawn yet (92 stories went red that way, every ⋯ menu's among them).
 */
export const AMenuItemIsPicked: Story = {
  name: "A menu's item is picked — the move drawn before the press",
  play: async ({ canvasElement }) => {
    const { canvas, menu } = panel(canvasElement);

    for (const item of ["ubah", "hapus"]) {
      const content = await openMenuFrom(menu);
      await userEvent.click(within(content).getByTestId(`ue-menu-${item}`));
      await expect(canvas.getByTestId("ue-chosen")).toHaveTextContent(item);
    }
  },
};

/** A CALL'S OWN `delay` WINS — `{ delay: 0 }` brings user-event's timers back, for a part that needs them. */
export const OwnDelayWins: Story = {
  name: "A call's own delay brings the timers back",
  play: async ({ canvasElement }) => {
    const { canvas, button } = panel(canvasElement);

    const click = await bothCalls(button, () => userEvent.click(button, { delay: 0 }), () => paced.click(button));
    await expect(click.atOnce).toBe(click.pacedOnes);
    await expect(canvas.getByTestId("ue-clicks")).toHaveTextContent("2");
  },
};

/** TYPING KEEPS USER-EVENT'S PACE — a timer between keys, as a controlled input needs (CLAUDE.md's story rows). */
export const TypingKeepsItsPace: Story = {
  name: "Typing keeps user-event's pace",
  play: async ({ canvasElement }) => {
    const { box } = panel(canvasElement);

    const typed = await bothCalls(box, () => userEvent.type(box, "abc"), () => paced.type(box, "def"));
    await expect(typed.atOnce).toBe(typed.pacedOnes);

    const keys = await bothCalls(box, () => userEvent.keyboard("gh"), () => paced.keyboard("ij"));
    await expect(keys.atOnce).toBe(keys.pacedOnes);
    await expect(box).toHaveValue("abcdefghij");
  },
};
