import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { SettingsPage } from "./index";
import { hoursLoaded, settingsMeta } from "./stories/kit";

// SETTINGS (/settings) — the page as a whole: a warehouse's Owner with no hours set (Default), and on a phone (Mobile).
// Every section starts open (settings-sections-start-open-and-remember-a-fold). The parts are folders beside it
// (stories-are-grouped-by-the-part-of-the-screen): Sections (the fold, the icons, the layout), Hours, Closures, TeamCode,
// TeamPicture. The meta, the profile's spies and the helpers are stories/kit.tsx.

const meta = {
  ...settingsMeta,
  title: "Pages/Settings/SettingsPage",
  component: SettingsPage,
} satisfies Meta<typeof SettingsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The Owner of a warehouse with no hours set: the prompt first, then the same editors as Edit warehouse. */
export const Default: Story = {
  name: "No hours set — the owner is prompted to set them",
  play: async ({ canvasElement }) => {
    const canvas = await hoursLoaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("settings-warehouse-hours-prompt")).toBeVisible());
    await expect(canvas.getByTestId("operating-hours")).toBeVisible();
    await expect(canvas.getByTestId("warehouse-closures")).toBeVisible();
    await expect(canvas.getByTestId("warehouse-closures-empty")).toBeVisible();
    await expect(canvas.getByTestId("settings-warehouse-hours-save")).toBeEnabled();
  },
};

export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await hoursLoaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("settings-warehouse-hours-prompt")).toBeVisible());
  },
};
