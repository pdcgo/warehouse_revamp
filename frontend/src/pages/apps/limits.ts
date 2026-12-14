// THE APP'S LIMITS AND ITS DOWNLOAD NAME — what the Apps dialogs check before a request and say before a download
// (root-publishes-apps-and-the-teams-download-them). The server holds the same limits (app.proto's validation, document
// service's 50 MiB app file) and names the file itself; the screen only says, ahead of the click, what it will be.

/**
 * The decision's limits: name ≤ 80, description ≤ 300 (a short *what it does* — apps-get-a-detail-page-an-icon-and-a-
 * markdown-guide; it was ≤ 1000), version ≤ 40, note ≤ 1000, a file ≤ 50 MB (MiB, as stored); the Cara pakai guide
 * ≤ 5000 and an icon ≤ 1 MB (the detail prototype's, #251p — the server learns them in #250).
 */
export const APP_LIMITS = {
  name: 80,
  description: 300,
  version: 40,
  note: 1000,
  fileBytes: 50 * 1024 * 1024,
  usage: 5000,
  iconBytes: 1024 * 1024,
} as const;

/** The pictures an icon may be — PNG, JPG or WebP (*the icon*), by the type the browser gives the picked file. */
export const ICON_TYPES: readonly string[] = ["image/png", "image/jpeg", "image/webp"];

/** Why a picked icon is refused before any upload — `null` when it may go: its type first, then its size. */
export function iconRefusal(file: { type: string; size: number }): "type" | "size" | null {
  if (!ICON_TYPES.includes(file.type)) return "type";
  if (file.size > APP_LIMITS.iconBytes) return "size";

  return null;
}

/** The longest extension kept, its dot included (app_service's `maxExtLen`). */
const MAX_EXT_LEN = 16;

/** Each character a file system refuses in a name — `/ \ : * ? " < > |` and the control characters. */
// eslint-disable-next-line no-control-regex
const REFUSED = /[\u0000-\u001f\u007f/\\:*?"<>|]/g;

const cleanFileChars = (name: string) => name.replace(REFUSED, "-");

/** A stored filename's extension, its dot included — `""` when none; a `.tar` before the last one is kept (`.tar.gz`). */
export function fileExt(filename: string): string {
  const path = filename.replaceAll("\\", "/").replace(/\/+$/, "");
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  let ext = dot >= 0 ? name.slice(dot) : "";
  if (ext === "" || ext === "." || ext === name) return "";

  const stem = name.slice(0, name.length - ext.length);
  const innerDot = stem.lastIndexOf(".");
  const inner = innerDot >= 0 ? stem.slice(innerDot) : "";
  if (inner.toLowerCase() === ".tar" && inner !== stem) ext = inner + ext;

  ext = cleanFileChars(ext);

  return [...ext].length > MAX_EXT_LEN ? "" : ext;
}

/**
 * `<app name>-<version>.<ext>` — the name a version's file downloads as, built as the server builds it
 * (app_service's `downloadName`, docs/services/app_service/rpc.md *the download name*): each refused character becomes
 * `-`, spaces and dots come off the ends of the base name, the extension is the stored file's. `Tools: A/B` + `v2` +
 * `x.zip` → `Tools- A-B-v2.zip`.
 */
export function downloadName(appName: string, version: string, filename: string): string {
  const base = cleanFileChars(`${appName}-${version}`).replace(/^[ .]+|[ .]+$/g, "");

  return (base === "" ? "app" : base) + fileExt(filename);
}
