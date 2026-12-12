import { createContext, useCallback, useContext, useState } from "react";
import type { ReactNode } from "react";

import { TeamProvider } from "../features/team/TeamContext";

// THE EXTENSION'S CURRENT TEAM — the app's own TeamProvider, told which team by id.
//
// The web app keeps its team per TAB (sessionStorage, CURRENT_TEAM_KEY), and its switcher reloads the page at "/".
// Neither fits an extension: the settings page and the side panel are two pages with a sessionStorage each, and an
// extension page has no "/" to reload to. So the extension keeps the team the person picked in ITS OWN localStorage
// (shared by the settings page and the panels, as the sign-in token is), and hands it to TeamProvider's `teamId` — the
// same door the root team's scope uses (RootTeamScope) — which resolves it against the memberships, or by id for Root
// and the Administrator, exactly as the app does. Nothing picked yet → the app's default, the person's first team.
export const EXTENSION_TEAM_KEY = "san_warehouse_extension.team";

export function storedExtensionTeam(): bigint | undefined {
  const raw = window.localStorage.getItem(EXTENSION_TEAM_KEY);

  return raw !== null && /^\d+$/.test(raw) ? BigInt(raw) : undefined;
}

const ChooseTeamContext = createContext<((teamId: bigint) => void) | null>(null);

export function ExtensionTeamProvider({ children }: { children: ReactNode }) {
  const [teamId, setTeamId] = useState<bigint | undefined>(storedExtensionTeam);

  const choose = useCallback((next: bigint) => {
    window.localStorage.setItem(EXTENSION_TEAM_KEY, next.toString());
    setTeamId(next);
  }, []);

  return (
    <ChooseTeamContext.Provider value={choose}>
      <TeamProvider teamId={teamId}>{children}</TeamProvider>
    </ChooseTeamContext.Provider>
  );
}

/** Picks the extension's team — remembered for the settings page and the panels. */
export function useChooseExtensionTeam(): (teamId: bigint) => void {
  const choose = useContext(ChooseTeamContext);

  if (!choose) {
    throw new Error("useChooseExtensionTeam must be used inside ExtensionTeamProvider");
  }

  return choose;
}
