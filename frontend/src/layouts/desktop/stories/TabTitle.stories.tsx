import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { RouteObject } from "react-router-dom";
import { Button, Stack, Text } from "@chakra-ui/react";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { teams } from "../../../../.storybook/fixtures";
import { AuthProvider } from "../../../features/auth/AuthContext";
import { userEvent } from "../../../lib/userEventStory";
import { LoginPage } from "../../../pages/login";
import { ProfilePage } from "../../../pages/profile";
import { DesktopLayout } from "../DesktopLayout";
import { PageTitleFrame, ShellPageTitle, usePageTitle } from "../../PageTitleProvider";

// THE BROWSER TAB NAMES THE PAGE AND ITS RECORD (owner, the-browser-tab-names-the-page-and-its-record) — what
// `document.title` reads, written by the shell's ShellPageTitle (Layout mounts it above whichever shell mounts; here it
// sits over the desktop one, as Layout puts it, since the runner has one viewport). The rule's every case is a unit test
// (layouts/pageTitle.test.ts); these stories prove the React half — the title really lands on the document, follows
// navigation and the language switch, takes a page's record once loaded, and is never written without a frame.
//
//   | story                          | the tab reads                                              |
//   | ------------------------------ | ---------------------------------------------------------- |
//   | a section's page               | Batches · PDC Warehouse → Racks · … after a menu click      |
//   | a detail page                  | Batches · … while loading → Batches BT-301 · … once loaded |
//   | the language switch            | Batches · … → Batch · PDC Warehouse                         |
//   | a page's own heading           | My Profile · PDC Warehouse                                  |
//   | an address no item owns        | PDC Warehouse                                               |
//   | login, in its frame (router)   | Sign in · PDC Warehouse                                     |
//   | no frame (the extension's panel) | whatever it read before — untouched                       |

const WAREHOUSE = teams[0]!; // Gudang Pusat (11)

// A detail page as #374 wires one: its record's label is known only once "loaded" (the button stands in for the query).
function BatchDetailStandIn() {
  const [record, setRecord] = useState<string | undefined>(undefined);
  usePageTitle({ record });

  return (
    <Stack data-testid="at-batch-detail" gap="2" p="4">
      <Text>{record ?? "loading…"}</Text>
      <Button data-testid="record-load" onClick={() => setRecord("BT-301")} alignSelf="start">
        load
      </Button>
    </Stack>
  );
}

// The shell exactly as Layout assembles it on a desktop: the title frame over the desktop shell.
const SHELL: RouteObject = {
  path: "/",
  element: (
    <ShellPageTitle>
      <DesktopLayout />
    </ShellPageTitle>
  ),
  children: [
    { index: true, element: <Text data-testid="at-home">at-home</Text> },
    marker("inventories/batches", "at-batches"),
    { path: "inventories/batches/:batchId", element: <BatchDetailStandIn /> },
    // The real page — its own heading, not the menu's "Profile".
    { path: "profile", element: <ProfilePage /> },
    marker("*", "at-elsewhere"),
  ],
};

const at = (path: string) => routedPage([SHELL], path);

const AtBatches = at("/inventories/batches");
const AtBatchDetail = at("/inventories/batches/301");
const AtProfile = at("/profile");
const AtNowhere = at("/nowhere");
// The extension's side panel mounts the web app's LoginPage with NO title frame (extension/pages/sidepanel); the web app's
// /login puts it in one (router.tsx). Signed OUT: an AuthProvider with no token settles at once with nobody signed in.
const LoginWithNoFrame = routedPage([{ path: "/login", element: <LoginPage /> }, marker("/", "at-home")], "/login");
const LoginInItsFrame = routedPage(
  [
    {
      path: "/login",
      element: (
        <PageTitleFrame>
          <LoginPage />
        </PageTitleFrame>
      ),
    },
    marker("/", "at-home"),
  ],
  "/login",
);

const titleIs = (title: string) => waitFor(() => expect(document.title).toBe(title), { timeout: 4000 });

const meta = {
  title: "Layouts/Desktop/Tab Title",
  component: DesktopLayout,
  parameters: {
    signedIn: true,
    dataRouter: true,
    layout: "fullscreen",
  },
  beforeEach: () => {
    asTeam(WAREHOUSE.id)();
    // A title a story did not write, so every assertion below proves a write (or, for the frameless story, its absence).
    document.title = "Storybook";
  },
  render: () => <AtBatches />,
} satisfies Meta<typeof DesktopLayout>;

export default meta;
type Story = StoryObj<typeof meta>;

// A SECTION'S PAGE reads the menu item's name, then the app's — the item the sidebar lights — and follows a menu click.
export const ASectionsPage: Story = {
  name: "A section's page",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId("at-batches", {}, { timeout: 4000 });
    await titleIs("Batches · PDC Warehouse");

    await userEvent.click(await canvas.findByRole("link", { name: "Racks" }));
    await canvas.findByTestId("at-elsewhere", {}, { timeout: 4000 });
    await titleIs("Racks · PDC Warehouse");
  },
};

// A DETAIL PAGE reads its section while its record loads, then adds the record — and the record leaves with the page.
export const ADetailPage: Story = {
  name: "A detail page, before and after its record loads",
  render: () => <AtBatchDetail />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId("at-batch-detail", {}, { timeout: 4000 });
    await titleIs("Batches · PDC Warehouse");

    await userEvent.click(canvas.getByTestId("record-load"));
    await titleIs("Batches BT-301 · PDC Warehouse");

    // Off to another screen: the record goes with the page that claimed it.
    await userEvent.click(canvas.getByRole("link", { name: "Home" }));
    await canvas.findByTestId("at-home", {}, { timeout: 4000 });
    await titleIs("Home · PDC Warehouse");
  },
};

// THE LANGUAGE — the section is translated like the sidebar, and changes when the person switches.
export const TheLanguageSwitch: Story = {
  name: "Follows the language switch",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId("at-batches", {}, { timeout: 4000 });
    await titleIs("Batches · PDC Warehouse");

    await userEvent.click(canvas.getByTestId("user-menu"));
    // The menu is PORTALLED, so it is on `screen` rather than in the canvas.
    await userEvent.click(await screen.findByTestId("lang-switch"));
    await titleIs("Batch · PDC Warehouse");
  },
};

// A PAGE'S OWN HEADING — Profile is in the menu as "Profile", but the page is "My Profile", and the tab says so.
export const APagesOwnHeading: Story = {
  name: "A page's own heading (profile)",
  render: () => <AtProfile />,
  play: async () => {
    await titleIs("My Profile · PDC Warehouse");
  },
};

// AN ADDRESS NO MENU ITEM OWNS reads the app's name alone.
export const AnUnmatchedAddress: Story = {
  name: "An address no menu item owns",
  render: () => <AtNowhere />,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByTestId("at-elsewhere", {}, { timeout: 4000 });
    await titleIs("PDC Warehouse");
  },
};

// OUTSIDE THE SHELL — /login reads its own heading, in the frame router.tsx puts around it.
export const LoginReadsItsOwnHeading: Story = {
  name: "Outside the shell: login reads its own heading",
  parameters: { signedIn: false },
  render: () => (
    <AuthProvider>
      <LoginInItsFrame />
    </AuthProvider>
  ),
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole("heading", { name: "Sign in" }, { timeout: 4000 });
    await titleIs("Sign in · PDC Warehouse");
  },
};

// NO FRAME, NO WRITE — the extension's side panel mounts LoginPage (which asks for "Sign in") with no title frame, and
// its tab keeps its own name.
export const NoFrameLeavesTheTabAlone: Story = {
  name: "No frame: the tab is left alone (the extension's panel)",
  parameters: { signedIn: false },
  beforeEach: () => {
    document.title = "San Warehouse Extension";
  },
  render: () => (
    <AuthProvider>
      <LoginWithNoFrame />
    </AuthProvider>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByRole("heading", { name: "Sign in" }, { timeout: 4000 });
    // Give every effect its turn, then read: still the panel's own name.
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(document.title).toBe("San Warehouse Extension");
  },
};
