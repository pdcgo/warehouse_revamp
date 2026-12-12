import { useCallback } from "react";

import { useAuth } from "../../../features/auth/AuthContext";
import { markSignedOut } from "../../sharedStore";

/**
 * SIGN OUT EVERYWHERE — the settings page's Sign Out, and the sign-out a new API address brings (ServerCard): the app's
 * own logout (the token dropped), then the signed-out mark in the extension's shared store, which every open side panel
 * hears and answers by showing its login form (sharedStore.ts — the-icon-opens-the-panel-and-settings-is-the-extensions-
 * page, ⚠ *the open panels follow*).
 */
export function useSignOutEverywhere(): () => Promise<void> {
  const { logout } = useAuth();

  return useCallback(async () => {
    await logout();
    markSignedOut(window.localStorage);
  }, [logout]);
}
