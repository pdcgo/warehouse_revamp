// APP_SERVICE'S STORYBOOK DATA — the apps the stub (appStub.ts) answers from, and what it was asked. Its own module, so a
// story imports it without pulling stubTransport.ts into `npm run typecheck` (sessionScenario.ts's reason). The stub
// keeps its table HERE and preview.tsx resets it before each story (resetAppStub → resetAppScenario).
//
// The seed is the accepted prototypes' (#242p, accepts/242; #251p, accepts/251): four apps — San Warehouse Extension
// (Selling + Warehouse, three versions, an icon and the full guide), Label Printer Helper (Warehouse, no icon — the
// letter tile — a short guide), Root Tool (Root, an icon whose file is gone — the letter tile — no guide), Draft App
// (Selling, no version yet, no icon, no guide). The descriptions are the short ≤ 300 *what it does*. The dates are fixed
// WIB moments, so a picture reads the same every day.

import type { AppKind } from "../src/gen/warehouse/app/v1/app_pb";
import { TeamType } from "../src/gen/warehouse/team/v1/team_pb";

/** One version — never edited; a fix is a new upload. `filename` is the STORED file's name, as the server keeps it. */
export interface AppSeedVersion {
  id: bigint;
  version: string;
  note: string;
  filename: string;
  sizeBytes: bigint;
  uploadedByUserId: bigint;
  uploadedByName: string;
  uploadedAtUnix: bigint;
}

export interface AppSeed {
  id: bigint;
  name: string;
  description: string;
  showTo: TeamType[];
  createdAtUnix: bigint;
  /** Newest first. */
  versions: AppSeedVersion[];
  /** The icon's public URL ("" = none) and the APP_ICON document it is ("" = none) — both or neither, as the DB holds. */
  iconUrl: string;
  iconDocumentId: string;
  /** Cara pakai, in Markdown — "" = none. Only AppGet answers it. */
  usage: string;
  /**
   * A BUILT-IN connector (the-mcp-is-a-built-in-app): `AppKind.CONNECTOR` and its fixed key (`mcp`) — no versions, shown
   * to its ticked types without one, listed first, never deleted. Absent: an uploaded (DOWNLOAD) app, key "".
   */
  kind?: AppKind;
  key?: string;
}

/** The extension's icon — a rose tile with a white puzzle piece, as an inline SVG (no request). */
export const EXTENSION_ICON =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'>" +
      "<defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#f43f5e'/><stop offset='1' stop-color='#be123c'/></linearGradient></defs>" +
      "<rect width='64' height='64' rx='14' fill='url(#g)'/>" +
      "<path fill='#fff' d='M18 22h9a5 5 0 1 1 10 0h9v9a5 5 0 1 1 0 10v9H37a5 5 0 1 0-10 0h-9V41a5 5 0 1 0 0-10z'/>" +
      "</svg>",
  );

/** An icon whose file is gone — the page must fall back to the letter tile, never a broken picture. */
export const BROKEN_ICON = "https://example.invalid/apps/icons/deleted.png";

/** The extension's guide — every mark a Root would reach for: headings, steps, bold, a link, code, a quote, a table, a checklist. */
export const EXTENSION_GUIDE = `## Pasang pertama kali

1. Klik **Unduh** di atas — file \`.zip\` versi terbaru.
2. Ekstrak zip-nya ke folder yang **tidak akan dihapus**, misalnya \`Dokumen/San Warehouse\`.
3. Buka \`chrome://extensions\`, lalu nyalakan *Mode pengembang* di kanan atas.
4. Klik **Muat yang belum dikemas** dan pilih folder tadi.

> Ekstensi ini membaca pesanan dari Seller Center — masuk dulu ke akun toko Anda di Chrome yang sama.

## Memperbarui ke versi baru

- Unduh versi terbaru dan timpa folder yang lama.
- Di \`chrome://extensions\`, klik ikon **muat ulang** pada kartu San Warehouse Extension.

## Marketplace yang didukung

| Marketplace | Baca pesanan | Cetak label |
| --- | :---: | :---: |
| Shopee | ✓ | ✓ |
| Tokopedia | ✓ | — |

## Sebelum mulai

- [x] Masuk ke Seller Center
- [ ] Pilih server di **Pengaturan** panel samping

Ada kendala? Lihat [panduan lengkapnya](https://example.com/panduan-ekstensi) atau hubungi tim Root.`;

/** Label Printer Helper's short guide — three steps. */
export const PRINTER_GUIDE =
  "1. Pasang file `.exe`-nya di komputer meja kemas.\n2. Pilih printer thermal di **Pengaturan**.\n3. Cetak label uji dari menu *Bantuan*.";

/** A guide long enough to scroll — the whole manual pasted in (still under the 5000 cap). */
export const LONG_GUIDE = [
  EXTENSION_GUIDE,
  ...Array.from(
    { length: 6 },
    (_, i) => `### Langkah lanjutan ${i + 1}

Bagian ini menjelaskan pengaturan ke-${i + 1} secara rinci: buka panel samping, pilih **Pengaturan**, lalu isi alamat server yang diberikan tim Root. Simpan, tutup panel, dan buka kembali agar perubahan terbaca.

\`\`\`
server: https://api.example.com
tim: ${i + 1}
\`\`\``,
  ),
].join("\n\n");

/** Unix seconds of a WIB wall-clock moment. */
const wib = (iso: string) => BigInt(Math.floor(new Date(`${iso}+07:00`).getTime() / 1000));
const MB = 1024 * 1024;
const mb = (n: number) => BigInt(Math.round(n * MB));

const HERI = { uploadedByUserId: 1n, uploadedByName: "Heri" };
const FAJAR = { uploadedByUserId: 2n, uploadedByName: "Fajar" };

/** The seed, as a fresh copy — a story's writes never leak into the next story. */
export function appSeed(): AppSeed[] {
  return [
    {
      id: 1n,
      name: "San Warehouse Extension",
      description: "Ekstensi Chrome untuk tim penjual dan gudang — membaca pesanan marketplace langsung ke San Warehouse.",
      showTo: [TeamType.SELLING, TeamType.WAREHOUSE],
      createdAtUnix: wib("2026-10-01T10:00:00"),
      iconUrl: EXTENSION_ICON,
      iconDocumentId: "seed-icon-1",
      usage: EXTENSION_GUIDE,
      versions: [
        {
          id: 13n,
          version: "1.2.0",
          note: "Memperbaiki cetak label untuk nama produk yang panjang.",
          filename: "san_warehouse_extension.zip",
          sizeBytes: mb(4.2),
          ...HERI,
          uploadedAtUnix: wib("2026-11-28T14:20:00"),
        },
        {
          id: 12n,
          version: "1.1.0",
          note: "Menambah Pengaturan di panel samping — pilih server yang dipakai.",
          filename: "san_warehouse_extension.zip",
          sizeBytes: mb(4.0),
          ...HERI,
          uploadedAtUnix: wib("2026-11-05T09:10:00"),
        },
        {
          id: 11n,
          version: "1.0.0",
          note: "Rilis pertama — membaca pesanan Shopee ke San Warehouse.",
          filename: "san_warehouse_extension.zip",
          sizeBytes: mb(3.6),
          ...FAJAR,
          uploadedAtUnix: wib("2026-10-02T16:45:00"),
        },
      ],
    },
    {
      id: 2n,
      name: "Label Printer Helper",
      description: "Mencetak label resi langsung ke printer thermal gudang.",
      showTo: [TeamType.WAREHOUSE],
      createdAtUnix: wib("2026-11-01T10:00:00"),
      iconUrl: "",
      iconDocumentId: "",
      usage: PRINTER_GUIDE,
      versions: [
        {
          id: 21n,
          version: "2.0.1",
          note: "Mendukung printer 58 mm.",
          filename: "label-printer-helper-setup.exe",
          sizeBytes: mb(12.5),
          ...FAJAR,
          uploadedAtUnix: wib("2026-11-20T10:05:00"),
        },
      ],
    },
    {
      id: 3n,
      name: "Root Tool",
      description: "Alat bantu tim Root untuk memeriksa data tim.",
      showTo: [TeamType.ROOT],
      createdAtUnix: wib("2026-11-10T10:00:00"),
      iconUrl: BROKEN_ICON,
      iconDocumentId: "seed-icon-3",
      usage: "",
      versions: [
        {
          id: 31n,
          version: "0.9.0",
          note: "",
          filename: "root-tool.zip",
          sizeBytes: mb(0.8),
          ...HERI,
          uploadedAtUnix: wib("2026-11-12T08:30:00"),
        },
      ],
    },
    {
      id: 4n,
      name: "Draft App",
      description: "Belum dirilis — versi pertamanya menyusul.",
      showTo: [TeamType.SELLING],
      createdAtUnix: wib("2026-11-25T10:00:00"),
      iconUrl: "",
      iconDocumentId: "",
      usage: "",
      versions: [],
    },
  ];
}

/** A confirmed APP_FILE upload, as document_service's stub recorded it (stubTransport.ts ConfirmUpload). */
export interface AppFileUpload {
  documentId: string;
  teamId: bigint;
  filename: string;
  sizeBytes: bigint;
}

/** A confirmed APP_ICON upload, as document_service's stub recorded it — public, its URL the picture's own bytes. */
export interface AppIconUpload {
  documentId: string;
  teamId: bigint;
  publicUrl: string;
}

/** AppCreate / AppUpdate as the stub received them — an unset `iconDocumentId` is `undefined`. */
export interface AppWriteAsk {
  appId?: bigint;
  name: string;
  description: string;
  showTo: TeamType[];
  usage: string;
  iconDocumentId: string | undefined;
  removeIcon: boolean;
}

export const appScenario = {
  /** The apps, as the server holds them now — a write changes them for the rest of the story. */
  apps: appSeed(),
  /** The files confirmed as APP_FILEs this story — what AppVersionCreate may name. */
  files: [] as AppFileUpload[],
  /** The icons confirmed as APP_ICONs this story — what AppCreate / AppUpdate may name. */
  icons: [] as AppIconUpload[],
  /** Every AppGet asked: the scoped team and the app. */
  getAsks: [] as { teamId: bigint; appId: bigint }[],
  /** Every AppCreate asked, in order. */
  creates: [] as AppWriteAsk[],
  /** Every AppUpdate asked, in order. */
  updates: [] as AppWriteAsk[],
  /** AppGet answers after this many ms — a story about what waits for it (Ubah's guide) sets it. */
  getLatencyMs: 0,
  /**
   * AppCreate / AppUpdate refuse the icon, as the server does: `"not-confirmed"` INVALID_ARGUMENT (not a confirmed app
   * icon), `"taken"` ALREADY_EXISTS (already another app's — the upload's fresh document posing as one an app holds).
   */
  refuseIcon: false as false | "not-confirmed" | "taken",
  /** Every AppList asked: the scoped team and the page. */
  listAsks: [] as { teamId: bigint; page: number; limit: number }[],
  /** Every AppVersionDownloadUrl asked — the version ids, in order. */
  downloadAsks: [] as bigint[],
  /** Every AppVersionCreate asked. */
  versionCreates: [] as { appId: bigint; version: string; note: string; documentId: string }[],
  /**
   * AppVersionCreate refuses the file, as the server does: `"not-confirmed"` INVALID_ARGUMENT (not a confirmed app file),
   * `"taken"` ALREADY_EXISTS (already another version's — a double submit).
   */
  refuseFile: false as false | "not-confirmed" | "taken",
  /** Who the stub records as a new version's uploader. */
  uploader: { userId: 1n, name: "Heri" },
};

export function resetAppScenario() {
  appScenario.apps = appSeed();
  appScenario.files = [];
  appScenario.icons = [];
  appScenario.getAsks = [];
  appScenario.creates = [];
  appScenario.updates = [];
  appScenario.getLatencyMs = 0;
  appScenario.refuseIcon = false;
  appScenario.listAsks = [];
  appScenario.downloadAsks = [];
  appScenario.versionCreates = [];
  appScenario.refuseFile = false;
}

/** A `beforeEach`: the server holds only the apps `keep` keeps (none when omitted). */
export function withApps(keep: (app: AppSeed) => boolean = () => false) {
  return () => {
    appScenario.apps = appScenario.apps.filter(keep);
  };
}

/** A `beforeEach`: app `appId` has `count` versions (1.0.0 … oldest first), one a day back from its newest. */
export function withVersions(appId: bigint, count: number) {
  return () => {
    const app = appScenario.apps.find((a) => a.id === appId);
    if (!app) return;
    const newest = app.versions[0]?.uploadedAtUnix ?? 1_795_000_000n;
    app.versions = Array.from({ length: count }, (_, i) => ({
      id: appId * 1000n + BigInt(count - i),
      version: `1.${count - 1 - i}.0`,
      note: `Versi 1.${count - 1 - i}.0`,
      filename: "build.zip",
      sizeBytes: BigInt(2 * MB + (count - i) * 1024),
      uploadedByUserId: 1n,
      uploadedByName: "Heri",
      uploadedAtUnix: newest - BigInt(i * 86_400),
    }));
  };
}

/** A `beforeEach`: AppVersionCreate refuses every file — not confirmed (the default) or already another version's. */
export function refuseAppFiles(how: "not-confirmed" | "taken" = "not-confirmed") {
  return () => {
    appScenario.refuseFile = how;
  };
}

/** A `beforeEach`: app `appId` changed as `change` says (its guide, its icon) before the page reads it. */
export function withApp(appId: bigint, change: (app: AppSeed) => void) {
  return () => {
    const app = appScenario.apps.find((a) => a.id === appId);
    if (app) change(app);
  };
}

/** A `beforeEach`: AppGet answers `ms` late — what waits for it shows its waiting state meanwhile. */
export function slowAppGet(ms: number) {
  return () => {
    appScenario.getLatencyMs = ms;
  };
}

/** A `beforeEach`: AppCreate / AppUpdate refuse every icon — not confirmed (the default) or already another app's. */
export function refuseAppIcons(how: "not-confirmed" | "taken" = "not-confirmed") {
  return () => {
    appScenario.refuseIcon = how;
  };
}
