import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Code, ConnectError } from "@connectrpc/connect";
import { makeClients, type Clients } from "./clients";
import { readKey, removeKey, writeKey } from "./storage";
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from "./settings";

interface StoredSession {
  token: string;
  username: string;
  /** The server the token came from — a token is only good on the server that issued it. */
  apiUrl: string;
}

type Status = "loading" | "signedOut" | "signedIn" | "unreachable";

interface SessionState {
  status: Status;
  settings: Settings;
  username: string;
  clients: Clients;
  /** Why the last check got no answer, when `status` is "unreachable". */
  problem: string;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  retry: () => void;
  updateSettings: (next: Settings) => Promise<void>;
}

const SESSION_KEY = "session";

const SessionContext = createContext<SessionState | null>(null);

/** A refusal about the token itself — the server's verdict, after which the token is dropped (as the web app's
 *  serverRefusedTheToken). Anything else (no answer, Internal) keeps it: the server may just be down. */
function tokenRefused(err: unknown): boolean {
  if (!(err instanceof ConnectError)) return false;
  return err.code === Code.Unauthenticated || err.code === Code.PermissionDenied;
}

export function describeError(err: unknown): string {
  const e = ConnectError.from(err);
  if (e.code === Code.Unavailable || e.code === Code.Unknown) {
    return `${e.rawMessage || e.message} — is the API running at the address in Settings?`;
  }
  return `${Code[e.code]}: ${e.rawMessage || e.message}`;
}

/**
 * The extension's sign-in — the web app's own login (AuthService.Login), its token kept in the extension's storage.
 * On every popup open the stored token is checked (CheckAccess) and the renewed one written back, the way the web app
 * keeps its sliding session.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [username, setUsername] = useState("");
  const [problem, setProblem] = useState("");
  const [attempt, setAttempt] = useState(0);
  const token = useRef<string | null>(null);

  const clients = useMemo(() => makeClients(settings.apiUrl, () => token.current), [settings.apiUrl]);

  useEffect(() => {
    let live = true;

    (async () => {
      const loaded = await loadSettings();
      if (!live) return;
      setSettings(loaded);

      const saved = await readKey<StoredSession>(SESSION_KEY);
      if (!saved || saved.apiUrl !== loaded.apiUrl) {
        token.current = null;
        setStatus("signedOut");
        return;
      }

      try {
        const res = await makeClients(loaded.apiUrl, () => null).auth.checkAccess({ token: saved.token });
        if (!live) return;
        const renewed = res.token || saved.token;
        token.current = renewed;
        const name = res.identity?.username || saved.username;
        setUsername(name);
        await writeKey<StoredSession>(SESSION_KEY, { token: renewed, username: name, apiUrl: loaded.apiUrl });
        setStatus("signedIn");
      } catch (err) {
        if (!live) return;
        if (tokenRefused(err)) {
          await removeKey(SESSION_KEY);
          token.current = null;
          setStatus("signedOut");
          return;
        }
        setProblem(describeError(err));
        setStatus("unreachable");
      }
    })();

    return () => {
      live = false;
    };
  }, [attempt]);

  const login = useCallback(
    async (name: string, password: string) => {
      const res = await clients.auth.login({ username: name, password });
      token.current = res.token;
      const shown = res.identity?.username || name;
      setUsername(shown);
      await writeKey<StoredSession>(SESSION_KEY, { token: res.token, username: shown, apiUrl: settings.apiUrl });
      setStatus("signedIn");
    },
    [clients, settings.apiUrl],
  );

  const logout = useCallback(async () => {
    try {
      // Best effort, as in the web app: it evicts the cached roles server-side; signing out never fails.
      await clients.auth.logout({});
    } catch {
      /* unreachable server — the local sign-out still happens */
    }
    token.current = null;
    await removeKey(SESSION_KEY);
    setUsername("");
    setStatus("signedOut");
  }, [clients]);

  const retry = useCallback(() => {
    setStatus("loading");
    setAttempt((n) => n + 1);
  }, []);

  // A new server address ends the session: the token belongs to the old server.
  const updateSettings = useCallback(
    async (next: Settings) => {
      const serverChanged = next.apiUrl !== settings.apiUrl;
      await saveSettings(next);
      setSettings(next);
      if (serverChanged) {
        token.current = null;
        await removeKey(SESSION_KEY);
        setUsername("");
        setStatus("signedOut");
      }
    },
    [settings.apiUrl],
  );

  const value: SessionState = {
    status,
    settings,
    username,
    clients,
    problem,
    login,
    logout,
    retry,
    updateSettings,
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}
