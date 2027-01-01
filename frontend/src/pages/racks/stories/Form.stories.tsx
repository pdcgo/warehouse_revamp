import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { noRacksAt, rackRow } from "../../../../.storybook/rackStub";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { layerHasTheFocus } from "../../../components/chrome/layerStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { RACKS_META, typeInto } from "./kit";

// RACKS — New Rack and its form — create, a duplicate code refused, the examples and counts, the empty list's hint.
// Grouped by the part of the screen (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Racks/List/Form",
  ...RACKS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A new rack is listed at once, holding nothing.
export const CreateRack: Story = {
  name: "Create",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("rack-row-A-01-1");

    await userEvent.click(canvas.getByTestId("open-create-rack"));
    // The form's focus trap moves the focus to the code (its initialFocusEl) a frame after it opens, wherever the focus
    // is: on a PC whose frames come later than the code takes to type, the name's keys went to the code (#588). So the
    // focus is in first; then the two fields are given their text in one go and read back.
    const code = await screen.findByTestId("rack-code");
    await layerHasTheFocus(code);
    await fillIn(code, "C-03-1");
    await waitFor(() => expect(code).toHaveValue("C-03-1"));
    const name = screen.getByTestId("rack-name");
    await fillIn(name, "Rak dekat pintu");
    await waitFor(() => expect(name).toHaveValue("Rak dekat pintu"));
    await userEvent.click(screen.getByTestId("submit-rack"));

    await expect(await canvas.findByTestId("rack-row-C-03-1")).toBeInTheDocument();
    await expect(canvas.getByTestId("rack-stock-C-03-1")).toHaveTextContent("0");
    await expect(canvas.getByTestId("rack-products-C-03-1")).toHaveTextContent("0");
    await expect(rackRow(11n, "C-03-1")?.name).toBe("Rak dekat pintu");
  },
};

// A code is unique among the warehouse's racks: the form says so, and nothing is created.
export const DuplicateCodeIsRefused: Story = {
  name: "Duplicate code",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("rack-row-A-01-1");

    await userEvent.click(canvas.getByTestId("open-create-rack"));
    await typeInto(await screen.findByTestId("rack-code"), "A-01-1");
    await userEvent.click(screen.getByTestId("submit-rack"));

    await expect(await screen.findByTestId("rack-form-error")).toHaveTextContent(/already exists/i);
  },
};

// THE FORM (every-form-field-shows-an-example, a-limited-field-shows-its-count) — every field an example and its count
// against the proto's limit: the code 32, the name 200, the description 500, two rows.
export const FormExamplesAndCounts: Story = {
  name: "Form, examples and counts",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("rack-row-A-01-1");

    await userEvent.click(canvas.getByTestId("open-create-rack"));
    const code = await screen.findByTestId("rack-code");
    await expect(code).toHaveAttribute("placeholder", "e.g. A-01-1");
    await expect(screen.getByTestId("rack-name")).toHaveAttribute("placeholder", expect.stringMatching(/^e.g. /));
    await expect(screen.getByTestId("rack-description")).toHaveAttribute("rows", "2");
    await expect(screen.getByTestId("rack-code-count")).toHaveTextContent("0/32");
    await typeInto(code, "A-09");
    await expect(screen.getByTestId("rack-code-count")).toHaveTextContent("4/32");
    await expect(screen.getByTestId("rack-description-count")).toHaveTextContent("0/500");
  },
};

/**
 * placement.md 2 — `warehouse:owner` sets up the racks: code "A-01-1", no name → "empty" on its row (an-empty-rack-says-so).
 */
export const ANewRackSaysEmpty: Story = {
  name: "New rack · empty on its row",
  beforeEach: () => {
    asRole(Role.WAREHOUSE_OWNER)();
    return noRacksAt(11n);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("racks-empty", {}, { timeout: 4000 });

    await userEvent.click(canvas.getByTestId("open-create-rack"));
    await typeInto(await screen.findByTestId("rack-code"), "A-01-1");
    await userEvent.click(screen.getByTestId("submit-rack"));

    await expect(await canvas.findByTestId("rack-row-A-01-1", {}, { timeout: 4000 })).toBeInTheDocument();
    await waitFor(() => expect(canvas.getByTestId("rack-empty-A-01-1")).toHaveTextContent("Empty"));
    await expect(rackRow(11n, "A-01-1")?.name).toBe("");
  },
};

// …and a warehouse with no racks yet is told to register the first, from the hint itself.
export const NoRacksYet: Story = {
  name: "No racks yet",
  beforeEach: () => noRacksAt(11n),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const empty = await canvas.findByTestId("racks-empty", {}, { timeout: 4000 });
    await expect(empty).toHaveTextContent("No racks yet");
    // The hint is a write: it is the admin's, as New Rack is (Roles: staff get the title alone).
    await expect(empty).toHaveTextContent("Register the racks this warehouse has");
    await userEvent.click(within(empty).getByRole("button", { name: "New Rack" }));
    await waitFor(() => expect(screen.getByTestId("rack-code")).toBeVisible(), { timeout: 5000 });
  },
};
