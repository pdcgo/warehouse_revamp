import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import i18n from "../../i18n/config";
import { Markdown, description } from "./Markdown";

// FORMATTED TEXT, DRAWN SAFELY — every mark a guide uses, and the four safety rules, each a story that fails when its
// rule is broken: raw HTML never drawn, no pictures (an image mark is a link), links in a new tab with
// `rel="noopener noreferrer"`, a `javascript:` link inert.

const EVERY_MARK = `# Pasang ekstensi

## Langkah

Teks **tebal**, *miring* dan ~~coret~~, dengan \`kode\` di tengah kalimat.

1. Unduh zip-nya
2. Ekstrak foldernya
3. Muat di chrome://extensions

- satu
- dua

> Masuk dulu ke Seller Center.

\`\`\`
server: https://api.example.com
\`\`\`

| Marketplace | Baca | Label |
| --- | :---: | ---: |
| Shopee | ✓ | ✓ |

- [x] Masuk ke Seller Center
- [ ] Pilih server

[panduan lengkap](https://example.com/panduan) · www.example.org

---

### Penutup`;

const RAW_HTML = `Sebelum <b onclick="alert(1)">tebal mentah</b> sesudah.

<script>window.__mdHacked = true</script>

<img src="x" onerror="window.__mdHacked = true">

<div style="color:red">div mentah</div>

<a href="https://example.com">a mentah</a>

Baris aman terakhir.`;

const meta = {
  title: "Components/Markdown/Markdown",
  component: Markdown,
  parameters: { docs: { description: { component: description } } },
  args: { children: EVERY_MARK, testId: "md" },
} satisfies Meta<typeof Markdown>;

export default meta;
type Story = StoryObj<typeof meta>;

const md = (canvasElement: HTMLElement) => within(canvasElement).getByTestId("md");

// EVERY MARK: headings two below the page's (# → h3), bold / italic / strike, inline code, a numbered and a bulleted
// list, a quote, a code block, a GFM table with its alignments, a task list (ticked / open, never a control), a link,
// a bare web address linked, a rule.
export const EveryMark: Story = {
  name: "Every mark",
  play: async ({ canvasElement }) => {
    const root = md(canvasElement);
    await expect(root.querySelector("h3")).toHaveTextContent("Pasang ekstensi");
    await expect(root.querySelector("h4")).toHaveTextContent("Langkah");
    await expect(root.querySelector("h5")).toHaveTextContent("Penutup");
    await expect(root.querySelector("h1, h2")).toBeNull();
    await expect(root.querySelector("strong")).toHaveTextContent("tebal");
    await expect(root.querySelector("em")).toHaveTextContent("miring");
    await expect(root.querySelector("del")).toHaveTextContent("coret");
    await expect(root.querySelector("[data-md='code']")).toHaveTextContent("kode");
    const ol = root.querySelector("ol[data-md='ol']")!;
    await expect(ol.querySelectorAll("li")).toHaveLength(3);
    await expect(root.querySelector("ul[data-md='ul'] li")).toHaveTextContent("satu");
    await expect(root.querySelector("[data-md='quote']")).toHaveTextContent("Seller Center");
    await expect(root.querySelector("pre[data-md='pre']")).toHaveTextContent("server: https://api.example.com");
    const table = root.querySelector("[data-md='table'] table")!;
    await expect(table.querySelectorAll("th")).toHaveLength(3);
    await expect(table.querySelector("td")).toHaveTextContent("Shopee");
    await expect(root.querySelector("[data-md-task='done']")).toHaveAccessibleName(i18n.t("markdown.taskDone"));
    await expect(root.querySelector("[data-md-task='open']")).toHaveAccessibleName(i18n.t("markdown.taskOpen"));
    await expect(root.querySelector("input")).toBeNull();
    const links = [...root.querySelectorAll<HTMLAnchorElement>("a")];
    await expect(links.map((a) => a.getAttribute("href"))).toEqual(["https://example.com/panduan", "http://www.example.org"]);
    await expect(root.querySelector("[data-md='hr']")).not.toBeNull();
  },
};

// LINKS leave the app in a NEW TAB, and the page they open gets no handle back to ours.
export const LinksOpenInANewTab: Story = {
  name: "Links — a new tab, noopener",
  args: { children: "Lihat [panduan](https://example.com/a), [surat](mailto:root@example.com) dan https://example.com/b." },
  play: async ({ canvasElement }) => {
    const links = [...md(canvasElement).querySelectorAll<HTMLAnchorElement>("a")];
    await expect(links).toHaveLength(3);
    for (const a of links) {
      await expect(a).toHaveAttribute("target", "_blank");
      await expect(a).toHaveAttribute("rel", "noopener noreferrer");
      await expect(a).toHaveAttribute("data-md-link");
    }
  },
};

// RAW HTML IS NEVER DRAWN — not as HTML (no <b>, <script>, <img>, <div>, <a> from it) and not as its tags in the text;
// nothing it carried ran. The Markdown around it still draws.
export const RawHtmlIsInert: Story = {
  name: "Raw HTML — dropped, never drawn",
  args: { children: RAW_HTML },
  play: async ({ canvasElement }) => {
    const root = md(canvasElement);
    await expect(root.querySelector("b, script, img, div div[style], a")).toBeNull();
    await expect(root).not.toHaveTextContent("<");
    await expect(root).not.toHaveTextContent("onclick");
    await expect(root).not.toHaveTextContent("div mentah");
    await expect((window as unknown as { __mdHacked?: boolean }).__mdHacked).toBeUndefined();
    await expect(root).toHaveTextContent("Sebelum");
    await expect(root).toHaveTextContent("Baris aman terakhir.");
  },
};

// A `javascript:` LINK (and other unsafe addresses) keeps its words but no address — plain text, nothing to click.
export const AJavascriptLinkIsInert: Story = {
  name: "A javascript: link — inert",
  args: { children: "Klik [di sini](javascript:alert(1)) atau [ini](JaVaScRiPt:alert(2)) atau [data](data:text/html,hi)." },
  play: async ({ canvasElement }) => {
    const root = md(canvasElement);
    await expect(root.querySelector("a")).toBeNull();
    const inert = [...root.querySelectorAll("[data-md-inert]")].map((el) => el.textContent);
    await expect(inert).toEqual(["di sini", "ini", "data"]);
    await expect(root.innerHTML.toLowerCase()).not.toContain("javascript:");
  },
};

// NO PICTURES: an image mark is a LINK to its address, named by its alt text (the address when it has none), a picture
// icon before it — the picture is never loaded.
export const AnImageMarkIsALink: Story = {
  name: "An image mark — a link, never a picture",
  args: { children: "Layar: ![halaman pengaturan](https://example.com/shot.png) dan ![](https://example.com/b.png)" },
  play: async ({ canvasElement }) => {
    const root = md(canvasElement);
    await expect(root.querySelector("img")).toBeNull();
    const pics = [...root.querySelectorAll<HTMLAnchorElement>("a[data-md-image]")];
    await expect(pics.map((a) => [a.getAttribute("href"), a.textContent])).toEqual([
      ["https://example.com/shot.png", "halaman pengaturan"],
      ["https://example.com/b.png", "https://example.com/b.png"],
    ]);
    for (const a of pics) await expect(a).toHaveAttribute("rel", "noopener noreferrer");
  },
};
