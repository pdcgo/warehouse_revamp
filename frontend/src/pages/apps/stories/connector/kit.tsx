import type { RouteObject } from "react-router-dom";

import { appScenario } from "../../../../../.storybook/appScenario";
import { asTeam, routedPage } from "../../../../../.storybook/pageStory";
import { asRole, sessionScenario } from "../../../../../.storybook/sessionScenario";
import { MCP_APP_HREF, MCP_APP_KEY } from "../../../../features/apps/connector";
import { AppKind } from "../../../../gen/warehouse/app/v1/app_pb";
import { Role } from "../../../../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../../../../gen/warehouse/team/v1/team_pb";
import { AppsPage } from "../..";
import { AppPage } from "../../detail";
import { SELLING_TEAM, WAREHOUSE_TEAM } from "../kit";

// The Agen AI (MCP) built-in app (the-mcp-is-a-built-in-app, drawn as the-mcp-app-prototype-is-accepted) in Storybook:
// the LIVE pages — AppsPage at `/apps`, AppPage at `/apps/<id>` and `/apps/mcp` — against the stubs, the connector a
// row of the apps stub's table as the migration makes it (kind CONNECTOR, key `mcp`, no version). Beside it: the
// uploaded apps (appScenario), Agen saya (agentStub: Ani's ChatGPT on Toko Melati and her every-team Claude), the team's
// switch (Toko Melati off, Toko Kenanga on). Its id here is the stubs' own — the screens never find it by id (by its
// kind, and by the key `mcp`).

/** The connector's id in the stubs' data. */
export const MCP_ID = 5n;
export const MCP_NAME = "Agen AI (MCP)";
/** *its name, text, icon* — the decision's words. */
export const MCP_DESCRIPTION = "Hubungkan ChatGPT atau Claude ke data tim — agen hanya membaca.";

/**
 * The guide the migration writes (*the guide*: in Indonesian — the steps for ChatGPT and for Claude, what an agent can read
 * — the five tools — that it only reads, and that buyer data reaches it whole). ⚠ A DRAFT for the picture: #365 writes the
 * migration's own text from the providers' help pages at its build time (OpenAI: *Connecting custom MCP servers in
 * ChatGPT*; Anthropic: *Get started with custom connectors using remote MCP*).
 */
export const MCP_GUIDE = `## Apa ini

**Agen AI (MCP)** menghubungkan **ChatGPT** atau **Claude** ke data tim Anda, jadi Anda bisa bertanya dengan bahasa sehari-hari — *"berapa pesanan Shopee minggu ini?"*, *"berapa saldo yang masih terutang?"*. Agen **hanya membaca**: tidak bisa menambah, mengubah, atau menghapus apa pun.

## Hubungkan ChatGPT

1. Di ChatGPT, buka **Plugins**, klik **+**, lalu pilih **Add custom MCP server**.
2. Isi nama, misalnya \`San Warehouse\`, lalu tempel URL dari kartu **Hubungkan Agen** di kolom **Server URL**.
3. Pilih **OAuth** sebagai cara masuk, centang **I understand and want to continue**, lalu klik **Create**.
4. Halaman San Warehouse terbuka: masuk, pilih tim yang dibaca, beri nama koneksinya, lalu klik **Izinkan**.
5. Di percakapan, ketik \`@\` dan pilih **San Warehouse**.

> Custom MCP server hanya ada di sebagian paket ChatGPT (Business, Enterprise, Edu). Bila menunya tidak ada, minta admin workspace Anda menyalakannya.

## Hubungkan Claude

1. Di Claude, buka **Settings › Connectors**, klik **Add**, lalu **Add custom connector**.
2. Tempel URL dari kartu **Hubungkan Agen**, klik **Continue**, lalu **Add**.
3. Klik **Connect** — halaman San Warehouse terbuka: masuk, pilih tim, beri nama koneksinya, lalu klik **Izinkan**.
4. Di percakapan, nyalakan **San Warehouse** dari menu konektor.

> Di paket Team atau Enterprise, pemilik organisasi Claude menambahkan konektornya dulu di **Organization settings › Connectors**.

## Yang bisa dibaca agen

| Alat | Yang dibaca |
| --- | --- |
| \`list_metrics\` | daftar metrik — pesanan, penyelesaian, pemasok |
| \`read_metric\` | angka satu metrik untuk rentang tanggal (paling lama setahun), filter, dan kelompok |
| \`search_products\` | produk menurut nama atau SKU |
| \`find_orders\` | pesanan menurut nomor pesanan marketplace — utuh |
| \`balance_positions\` | posisi saldo tim — yang terutang dan yang ditagih |

## Perlu diketahui

- Setiap koneksi membaca **satu tim**; koneksi Root membaca **semua tim**.
- Pesanan sampai ke agen **utuh** — termasuk nama, telepon, dan alamat pembeli — dan dikirim ke penyedia agennya.
- Koneksi berlaku **90 hari**; setelah itu hubungkan lagi.
- Cabut koneksi kapan saja di **Agen Saya** di halaman ini. Pemilik tim bisa mencabut koneksi siapa pun di **Pengaturan › Agen AI**.
- CS dan staf baru bisa menghubungkan agen setelah pemilik tim menyalakannya di **Pengaturan › Agen AI**.`;

/** Unix seconds of a WIB wall-clock moment. */
const wib = (iso: string) => BigInt(Math.floor(new Date(`${iso}+07:00`).getTime() / 1000));
/** Made by the migration — before any app Root uploaded. */
const MCP_CREATED = wib("2026-09-01T00:00:00");
const SHOW_TO = [TeamType.ROOT, TeamType.SELLING, TeamType.WAREHOUSE];

/**
 * A `beforeEach`: the connector is a row of the apps stub's table as the migration makes it in every database — kind
 * CONNECTOR, key `mcp`, no version, no icon, its guide — so AppList lists it first, AppGet answers it, Root's Ubah
 * reads and saves it, and AppDelete / AppVersionCreate refuse it, all through the stub as the server does.
 */
export function withMcpInStub() {
  appScenario.apps = [
    ...appScenario.apps,
    {
      id: MCP_ID,
      name: MCP_NAME,
      description: MCP_DESCRIPTION,
      showTo: SHOW_TO,
      createdAtUnix: MCP_CREATED,
      versions: [],
      iconUrl: "",
      iconDocumentId: "",
      usage: MCP_GUIDE,
      kind: AppKind.CONNECTOR,
      key: MCP_APP_KEY,
    },
  ];
}

/** A member of every fixture team holding `role` — undoing the meta's root-team-only Root (the apps kit's way). */
const inEveryTeamAs = (role: Role) => {
  asRole(role)();
  sessionScenario.memberOf = null;
};

/** Toko Melati's owner — connects without asking. */
export const asSellingOwner = () => {
  inEveryTeamAs(Role.SELLING_OWNER);
  asTeam(SELLING_TEAM)();
};
/** Toko Melati's CS — its owner has NOT turned the switch on: the line instead of the URL. */
export const asSellingCsSwitchOff = () => {
  inEveryTeamAs(Role.SELLING_CS);
  asTeam(SELLING_TEAM)();
};
/** Toko Kenanga's CS — its owner HAS turned the switch on: the URL and Salin. */
export const KENANGA_TEAM = 13n;
export const asSellingCsSwitchOn = () => {
  inEveryTeamAs(Role.SELLING_CS);
  asTeam(KENANGA_TEAM)();
};
/** Gudang Pusat's owner. */
export const asWarehouseOwner = () => {
  inEveryTeamAs(Role.WAREHOUSE_OWNER);
  asTeam(WAREHOUSE_TEAM)();
};

const routes: RouteObject[] = [
  { path: "/apps", element: <AppsPage /> },
  { path: "/apps/:appId", element: <AppPage /> },
];

/** The list at `/apps` with the connector first — built once, at module scope (pageStory.tsx's reason). */
export const ConnectorList = routedPage(routes, "/apps");
/** The connector's page, by its id — as Aplikasi's rows link it. */
export const ConnectorPage = routedPage(routes, `/apps/${MCP_ID}`);
/** The connector's page by its KEY — `/apps/mcp`, Settings' *Cara menghubungkan* link. */
export const ConnectorByKeyPage = routedPage(routes, MCP_APP_HREF);
