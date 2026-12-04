import { describe, expect, it } from "vitest";

import publicManifestText from "../../extension/public/manifest.json?raw";
import {
  DEV_CONTENT_SCRIPTS,
  DEV_HOST_PERMISSIONS,
  DEV_PERMISSIONS,
  SERVICE_CLIENT_MATCHES,
  backgroundEntry,
  builtManifestText,
  devManifest,
  isDevCopy,
  withApiHost,
} from "./buildManifest";

describe("devManifest", () => {
  const manifest = {
    manifest_version: 3,
    name: "San Warehouse Extension",
    short_name: "San Warehouse",
    action: { default_title: "San Warehouse Extension", default_popup: "popup.html" },
  };

  it("suffixes every name Chrome shows, and keeps the rest", () => {
    const dev = devManifest(manifest);
    expect(dev.name).toBe("San Warehouse Extension (dev)");
    expect(dev.short_name).toBe("San Warehouse (dev)");
    expect(dev.action.default_title).toBe("San Warehouse Extension (dev)");
    expect(dev.action.default_popup).toBe("popup.html");
    expect(dev.manifest_version).toBe(3);
  });

  it("never suffixes twice (a watch rebuild rewrites the same file)", () => {
    expect(devManifest(devManifest(manifest)).name).toBe("San Warehouse Extension (dev)");
  });
});

describe("withApiHost", () => {
  const manifest = {
    name: "San Warehouse Extension",
    host_permissions: ["http://localhost/*", "http://127.0.0.1/*", "https://seller.shopee.co.id/*"],
  };

  it("adds a non-local API's origin, any path", () => {
    expect(withApiHost(manifest, "https://api.example.test/").host_permissions).toEqual([
      ...manifest.host_permissions,
      "https://api.example.test/*",
    ]);
    expect(withApiHost(manifest, "http://192.168.1.100:8095").host_permissions).toContain("http://192.168.1.100:8095/*");
  });

  it("leaves it unchanged for no API, a local one (any port), or one already listed", () => {
    expect(withApiHost(manifest, undefined)).toBe(manifest);
    expect(withApiHost(manifest, "")).toBe(manifest);
    expect(withApiHost(manifest, "http://localhost:8095")).toBe(manifest);
    expect(withApiHost(manifest, "http://127.0.0.1:8080")).toBe(manifest);
    expect(withApiHost(manifest, "https://seller.shopee.co.id")).toBe(manifest);
  });
});

// THE TWO COPIES (the-dev-copy-carries-san-remote): the CS build stays as it is; only the dev copy carries San Remote —
// its permissions here, its service worker in entries/background/dev.ts.
describe("the CS build and the dev copy", () => {
  // The checkout may carry it with CRLF; the build has always written it back with LF.
  const publicText = publicManifestText.replace(/\r\n/g, "\n");
  type Built = { name: string; permissions: string[]; host_permissions: string[] } & Record<string, unknown>;
  const parse = (text: string) => JSON.parse(text) as Built;
  const cs = parse(publicText);

  it("the CS build writes extension/public/manifest.json as it is — no San Remote permission", () => {
    const built = builtManifestText(publicText, { dev: false, apiUrl: undefined });

    expect(built).toBe(publicText);
    for (const permission of ["userScripts", "alarms", "tabs"]) expect(parse(built).permissions).not.toContain(permission);
    expect(parse(built).host_permissions).not.toContain("<all_urls>");
    expect(parse(built).content_scripts).toBeUndefined();
    expect(built).not.toContain("service-clients");
  });

  it("the dev copy adds exactly userScripts, alarms (storage is there already) and <all_urls>", () => {
    const dev = parse(builtManifestText(publicText, { dev: true, apiUrl: undefined }));

    expect(DEV_PERMISSIONS).toEqual(["userScripts", "alarms", "storage"]);
    expect(DEV_HOST_PERMISSIONS).toEqual(["<all_urls>"]);
    expect(cs.permissions).toContain("storage");
    expect(dev.permissions).toEqual([...cs.permissions, "userScripts", "alarms"]);
    expect(dev.host_permissions).toEqual([...cs.host_permissions, "<all_urls>"]);
    // <all_urls> covers the CS file's optional hosts (a server saved in Settings): the dev copy leaves them out, so
    // Chrome does not warn "Optional permission 'https://*/*' is redundant with the required permissions".
    expect(cs.optional_host_permissions).toEqual(["http://*/*", "https://*/*"]);
    expect(dev).not.toHaveProperty("optional_host_permissions");
    // Everything else is the CS file's, the names suffixed.
    const rest = (m: Built) => {
      const { name, short_name, action, permissions, host_permissions, optional_host_permissions, content_scripts, ...others } = m;
      void [name, short_name, action, permissions, host_permissions, optional_host_permissions, content_scripts];

      return others;
    };
    expect(rest(dev)).toEqual(rest(cs));
    expect(dev.name).toBe(`${cs.name} (dev)`);
  });

  it("the dev copy adds storage when a manifest lacks it, and nothing twice", () => {
    const bare = { name: "X", permissions: ["sidePanel"], host_permissions: [] as string[] };

    expect(devManifest(bare).permissions).toEqual(["sidePanel", "userScripts", "alarms", "storage"]);
    expect(devManifest(devManifest(bare))).toEqual(devManifest(bare));
  });

  it("the dev copy drops optional hosts only because <all_urls> covers them, and keeps any other key", () => {
    const withOptional = { name: "X", host_permissions: ["https://seller.shopee.co.id/*"], optional_host_permissions: ["https://*/*"], minimum_chrome_version: "120" };
    const dev = devManifest(withOptional);

    expect(dev.host_permissions).toContain("<all_urls>");
    expect(dev).not.toHaveProperty("optional_host_permissions");
    expect(dev.minimum_chrome_version).toBe("120");
    expect(devManifest(dev)).toEqual(dev);
    // The CS build keeps them: it has no <all_urls>, and they are how a Settings server is asked for.
    expect(withApiHost(withOptional, undefined).optional_host_permissions).toEqual(["https://*/*"]);
  });

  // the-dev-copy-puts-serviceclient-in-the-page: the page clients (window.shopeeOrderServiceClient) on Seller Centre and
  // this computer's pages only.
  it("the dev copy adds the two page-client content scripts — MAIN world, then the isolated bridge — and nothing twice", () => {
    const dev = parse(builtManifestText(publicText, { dev: true, apiUrl: undefined }));
    const pages = ["https://seller.shopee.co.id/*", "http://localhost/*", "http://127.0.0.1/*"];

    expect(SERVICE_CLIENT_MATCHES).toEqual(pages);
    expect(dev.content_scripts).toEqual([
      { matches: pages, js: ["service-clients-main.js"], run_at: "document_start", world: "MAIN" },
      { matches: pages, js: ["service-clients-bridge.js"], run_at: "document_start", world: "ISOLATED" },
    ]);
    // A watch rebuild rewrites the file it wrote before.
    expect(parse(builtManifestText(JSON.stringify(dev), { dev: true, apiUrl: undefined })).content_scripts).toEqual(dev.content_scripts);
  });

  it("each content script is built from an entry that is there, under the file name the manifest lists", () => {
    const entries = Object.keys(import.meta.glob("./entries/content/*.ts")).map((p) => `src/extension/${p.slice(2)}`);

    expect(DEV_CONTENT_SCRIPTS.map((s) => s.file)).toEqual(["service-clients-main.js", "service-clients-bridge.js"]);
    for (const script of DEV_CONTENT_SCRIPTS) expect(entries).toContain(script.entry);
  });

  it("only --mode development is the dev copy", () => {
    expect(isDevCopy("development")).toBe(true);
    for (const mode of ["production", "staging", "test", ""]) expect(isDevCopy(mode)).toBe(false);
  });

  it("the dev copy's service worker is dev.ts, the CS build's main.ts — both files there", () => {
    const entries = Object.keys(import.meta.glob("./entries/background/*.ts")).map((p) => `src/extension/${p.slice(2)}`);

    expect(backgroundEntry(true)).toBe("src/extension/entries/background/dev.ts");
    expect(backgroundEntry(false)).toBe("src/extension/entries/background/main.ts");
    expect(entries).toContain(backgroundEntry(true));
    expect(entries).toContain(backgroundEntry(false));
  });
});
