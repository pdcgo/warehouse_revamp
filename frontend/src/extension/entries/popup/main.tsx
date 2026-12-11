import { Popup } from "../../pages/popup";
import { mountExtensionPage } from "../mount";

// The toolbar popup — manifest.json's action.default_popup (extension/popup.html).
mountExtensionPage(<Popup />, "popup");
