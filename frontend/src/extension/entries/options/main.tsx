import { SettingsPage } from "../../pages/options";
import { mountExtensionPage } from "../mount";

// The extension's settings page — manifest.json's options_ui (extension/options.html, opened in a tab): Chrome's
// right-click ▸ Opsi on the toolbar icon, and the side panel's ⚙
// (the-icon-opens-the-panel-and-settings-is-the-extensions-page).
mountExtensionPage(<SettingsPage />, "options");
