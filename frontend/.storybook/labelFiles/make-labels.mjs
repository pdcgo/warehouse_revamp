// SYNTHETIC COURIER LABELS for the print page's stories (Pages/Warehouse Order/Print Labels) — the shape of a
// marketplace's label: the courier's header, the resi and its bars, the buyer and the shop, the parcel's facts and, on
// two of them, a product table whose SKU column is EMPTY, as the marketplaces print it. Every name, address and number
// is invented: a real label carries a real buyer's name, phone and address, and this repository is public.
//
// Each file is the label of one fixture order, with that order's resi (fixtures.ts `receiptCode`), buyer and lines:
//
//   label-101.pdf   Melati Official · JNE REG · A6 (105 × 148 mm) · 3 lines
//   label-103.pdf   Melati Official · JNE YES · 100 × 150 mm      · 1 line
//   label-110.pdf   Kenanga Official · J&T EZ · 100 × 150 mm      · no table, "Barang :" in one line
//   label-105.pdf   Melati Store · JNE REG · 100 × 150 mm         · TWO pages — the label, then its packing list
//
// Each leaves its foot blank, as the real ones do — where the print page's warning goes.
//
// Run from frontend/: `node .storybook/labelFiles/make-labels.mjs` — rewrites the four PDFs beside this file.

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const MM = 72 / 25.4;
const here = dirname(fileURLToPath(import.meta.url));

// The fixture's resi: CARRIERS[n % 3] + (n × 8675309) to ten digits (fixtures.ts rowFacts).
function resiOf(n) {
  return ["JP", "SPX", "AJ"][n % 3] + String(n * 8675309).padStart(10, "0").slice(0, 10);
}

/** A PDF string literal's escapes; the labels are plain ASCII. */
function esc(s) {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/** A tiny repeatable hash — the bars and the QR's cells follow the resi, so a file is the same every run. */
function hash(s) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return () => {
    h ^= h << 13;
    h >>>= 0;
    h ^= h >> 17;
    h ^= h << 5;
    h >>>= 0;
    return h / 4294967296;
  };
}

// ONE PAGE, drawn from the top-left in mm — what a label is laid out in.
class Page {
  constructor(wMm, hMm) {
    this.wMm = wMm;
    this.hMm = hMm;
    this.ops = [];
  }

  x(mm) {
    return (mm * MM).toFixed(2);
  }

  y(mm) {
    return ((this.hMm - mm) * MM).toFixed(2);
  }

  /** Text on its baseline at `yMm`; `width` centres or right-aligns it in that many mm (Helvetica's widths, guessed). */
  text(xMm, yMm, size, str, { bold = false, white = false, align = "left", width = 0 } = {}) {
    const guess = (str.length * size * (bold ? 0.56 : 0.51)) / MM;
    const at = align === "center" ? xMm + (width - guess) / 2 : align === "right" ? xMm + width - guess : xMm;
    this.ops.push(`BT ${white ? 1 : 0} g /${bold ? "F2" : "F1"} ${size} Tf ${this.x(at)} ${this.y(yMm)} Td (${esc(str)}) Tj ET`);
  }

  rect(xMm, yMm, wMm, hMm, { fill = false, white = false, lw = 0.8 } = {}) {
    this.ops.push(
      `${fill ? `${white ? 1 : 0} g` : `0 G ${lw} w`} ${this.x(xMm)} ${this.y(yMm + hMm)} ${(wMm * MM).toFixed(2)} ${(hMm * MM).toFixed(2)} re ${fill ? "f" : "S"} 0 g`,
    );
  }

  line(x1, y1, x2, y2, { lw = 0.6, dash = "", gray = 0 } = {}) {
    this.ops.push(`${gray} G ${lw} w [${dash}] 0 d ${this.x(x1)} ${this.y(y1)} m ${this.x(x2)} ${this.y(y2)} l S [] 0 d 0 G`);
  }

  /** A barcode's look — bars and gaps one to three units wide, following the resi. Not a scannable code. */
  bars(xMm, yMm, wMm, hMm, seed) {
    const next = hash(seed);
    const units = [];
    for (let i = 0; i < 64; i++) units.push(1 + Math.floor(next() * 3));
    const total = units.reduce((a, b) => a + b, 0);
    const unit = wMm / total;
    let at = xMm;
    units.forEach((u, i) => {
      if (i % 2 === 0) this.rect(at, yMm, u * unit, hMm, { fill: true });
      at += u * unit;
    });
  }

  /** A QR code's look — the three corner squares and cells that follow the resi. Not a scannable code. */
  qr(xMm, yMm, sizeMm, seed) {
    const n = 21;
    const cell = sizeMm / n;
    const next = hash(seed + "qr");
    const finder = (cx, cy) => {
      this.rect(xMm + cx * cell, yMm + cy * cell, 7 * cell, 7 * cell, { fill: true });
      this.rect(xMm + (cx + 1) * cell, yMm + (cy + 1) * cell, 5 * cell, 5 * cell, { fill: true, white: true });
      this.rect(xMm + (cx + 2) * cell, yMm + (cy + 2) * cell, 3 * cell, 3 * cell, { fill: true });
    };
    const inFinder = (c, r) => (c < 8 && r < 8) || (c > n - 9 && r < 8) || (c < 8 && r > n - 9);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!inFinder(c, r) && next() < 0.48) this.rect(xMm + c * cell, yMm + r * cell, cell, cell, { fill: true });
      }
    }
    finder(0, 0);
    finder(n - 7, 0);
    finder(0, n - 7);
  }

  /** A product table — the marketplace's own, its SKU column left EMPTY. Returns where it ends. */
  table(xMm, yMm, wMm, items) {
    const col = { n: xMm + 1, name: xMm + 6, sku: xMm + wMm * 0.55, variant: xMm + wMm * 0.72, qty: xMm + wMm - 6 };
    this.text(col.n, yMm, 7, "#", { bold: true });
    this.text(col.name, yMm, 7, "Nama Produk", { bold: true });
    this.text(col.sku, yMm, 7, "SKU", { bold: true });
    this.text(col.variant, yMm, 7, "Variasi", { bold: true });
    this.text(col.qty, yMm, 7, "Qty", { bold: true });
    this.line(xMm, yMm + 1.4, xMm + wMm, yMm + 1.4, { lw: 0.9, gray: 0.55 });
    let at = yMm + 5;
    items.forEach((item, i) => {
      this.text(col.n, at, 7, String(i + 1));
      item.name.forEach((part, k) => this.text(col.name, at + k * 3.1, 7, part));
      this.text(col.variant, at, 7, item.variant);
      this.text(col.qty + 1, at, 7, String(item.qty));
      at += Math.max(1, item.name.length) * 3.1 + 1.2;
      if (i < items.length - 1) this.line(xMm, at - 2.6, xMm + wMm, at - 2.6, { lw: 0.6, gray: 0.6 });
    });
    return at;
  }

  stream() {
    return this.ops.join("\n");
  }
}

/** The PDF itself — a catalog, its pages, the two standard fonts, and a cross-reference table counted in bytes. */
function pdf(pages) {
  const objects = [];
  const add = (body) => objects.push(body);
  add(null); // 1 catalog
  add(null); // 2 pages
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"); // 3
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"); // 4
  const kids = [];
  for (const page of pages) {
    const stream = page.stream();
    add(`<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`);
    const content = objects.length;
    add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${(page.wMm * MM).toFixed(2)} ${(page.hMm * MM).toFixed(2)}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${content} 0 R >>`,
    );
    kids.push(objects.length);
  }
  objects[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;

  let out = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const at = Buffer.byteLength(out, "latin1");
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

// ── A marketplace label in the shape most of the samples share: the header, the resi and its bars, the buyer and the
// shop, the parcel's facts in a box, then the product table under it. ───────────────────────────────────────────────
function marketplaceLabel(o) {
  const p = new Page(o.w, o.h);
  const W = o.w;
  const resi = o.resi;
  p.text(14, 3.6, 6, resi, { bold: true });
  p.text(W - 40, 3.6, 6, resi, { bold: true });

  p.rect(3, 5, W - 6, 95, { lw: 1.4 });
  p.text(6, 12.5, 12, o.marketplace, { bold: true });
  p.text(0, 13, 15, o.service, { bold: true, align: "center", width: W });
  p.text(W - 22, 12.5, 12, o.courier, { bold: true });
  p.line(4, 15.5, W - 4, 15.5, { lw: 1.4, dash: "1 1.2" });

  p.rect(6, 17.5, 33, 7);
  p.text(6, 22.6, 10, o.sort, { bold: true, align: "center", width: 33 });
  p.rect(41, 17.5, W - 47, 7);
  p.text(41, 22.6, 8.5, `No. Resi: ${resi}`, { bold: true, align: "center", width: W - 47 });
  p.bars(9, 26.5, W - 18, 17, resi);
  p.line(4, 46.5, W - 4, 46.5, { lw: 1.4, dash: "1 1.2" });

  p.text(6, 51.5, 7.5, "Penerima:", { bold: true });
  p.text(20, 51.5, 7.5, o.buyer, { bold: true });
  p.text(W / 2 + 3, 51.5, 7.5, "Pengirim:", { bold: true });
  p.text(W / 2 + 17, 51.5, 7.5, o.shop, { bold: true });
  p.rect(6, 53.5, 13, 5, { lw: 0.8 });
  p.text(6, 57.2, 6.5, "HOME", { align: "center", width: 13 });
  o.address.forEach((line, i) => p.text(6, 62.5 + i * 3.3, 7, line));
  p.text(W / 2 + 3, 57.5, 7.5, o.shopPhone);
  p.text(W / 2 + 3, 61.5, 7.5, o.shopCity);

  p.rect(6, 73, (W - 14) / 2, 5.5);
  p.text(6, 77, 7.5, o.city, { align: "center", width: (W - 14) / 2 });
  p.rect(8 + (W - 14) / 2, 73, (W - 14) / 2, 5.5);
  p.text(8 + (W - 14) / 2, 77, 7.5, o.district, { align: "center", width: (W - 14) / 2 });
  p.rect(6, 80, W - 12, 5);
  p.text(9, 83.8, 7.5, "CASHLESS", { bold: true });
  p.text(30, 83.8, 6.5, "Penjual tidak perlu bayar ongkir ke kurir");

  p.text(6, 89.5, 7.5, "Berat:", { bold: true });
  p.text(16, 89.5, 7.5, o.weight);
  p.text(6, 93.5, 7.5, "Batas Kirim:", { bold: true });
  p.text(24, 93.5, 7.5, o.deadline);
  p.text(6, 97.6, 8, `No. Pesanan: ${o.ref}`, { bold: true });

  const end = p.table(4, 105, W - 8, o.items);
  p.text(5, end + 0.5, 7, `Pesan: (${o.ref})`, { bold: true });
  p.text(14, end + 6, 6, resi, { bold: true });
  p.text(W - 40, end + 6, 6, resi, { bold: true });

  return p;
}

// ── A J&T-style label: no product table, the goods in one line, a black band with the district, the sort code big. ──
function jntLabel(o) {
  const p = new Page(100, 150);
  p.rect(5, 2, 90, 108, { lw: 1.4 });
  p.text(8, 10, 13, "J&T EXPRESS", { bold: true });
  p.text(8, 14, 6.5, "Layanan pelanggan 0800-0000-000");
  p.text(0, 12, 20, "EZ", { bold: true, align: "center", width: 100 });
  p.qr(73, 4, 19, o.resi);

  p.text(8, 21, 7.5, "Pengirim :", { bold: true });
  p.text(22, 21, 7.5, o.shop);
  p.text(8, 24.5, 7.5, o.shopCity);
  p.text(52, 27.5, 7, o.shopPhone);
  p.text(8, 32, 7.5, "Penerima :", { bold: true });
  p.text(22, 32, 7.5, o.buyer);
  p.text(52, 32, 7, "(+62)08********01");
  p.text(8, 35.5, 7.5, o.region);
  o.address.forEach((line, i) => p.text(8, 41 + i * 4.6, 10.5, line, { bold: true }));

  p.line(5, 53, 95, 53, { lw: 1.2 });
  p.text(8, 57, 7, `Weight :   ${o.weight}`);
  p.line(52, 53, 52, 59, { lw: 1.2 });
  p.text(55, 57, 7, `Ship :  ${o.deadline}`);
  p.line(5, 59, 95, 59, { lw: 1.2 });
  p.text(8, 63.5, 7.5, `Jumlah : ${o.count}, Barang : ${o.goods}`);
  p.rect(5, 66, 90, 5.5, { fill: true });
  p.text(5, 70.2, 9, o.district, { white: true, align: "center", width: 90 });
  p.text(5, 79, 17, o.sort, { bold: true, align: "center", width: 90 });
  p.bars(10, 81.5, 80, 12, o.resi);
  p.text(5, 100.5, 15, o.resi, { bold: true, align: "center", width: 90 });
  p.text(5, 104, 5.5, "Syarat dan ketentuan pengiriman berlaku", { align: "center", width: 90 });
  p.line(5, 105, 95, 105, { lw: 1.2 });
  p.text(8, 108.6, 7.5, `Order Id : ${o.ref}`, { bold: true });

  return p;
}

// ── A label whose goods run onto a SECOND page — the label, then its packing list. ──────────────────────────────────
function twoPageLabel(o) {
  const first = new Page(100, 150);
  first.rect(3, 3, 94, 100, { lw: 1.2 });
  first.line(3, 16, 97, 16, { lw: 1.2 });
  for (const x of [27, 50, 73]) first.line(x, 3, x, 16, { lw: 1.2 });
  first.text(3, 11.5, 11, o.courier, { bold: true, align: "center", width: 24 });
  first.text(27, 11.5, 11, o.service, { bold: true, align: "center", width: 23 });
  first.text(50, 9, 8, o.deadline, { align: "center", width: 23 });
  first.text(50, 13.5, 8, "Drop-off", { align: "center", width: 23 });
  first.text(73, 11.5, 10, o.marketplace, { bold: true, align: "center", width: 24 });
  first.line(30, 16, 30, 48, { lw: 1.2 });
  first.line(3, 32, 30, 32, { lw: 1.2 });
  first.text(3, 26, 10, o.sort, { align: "center", width: 27 });
  first.text(3, 42, 9, o.hub, { align: "center", width: 27 });
  first.bars(34, 19, 59, 22, o.resi);
  first.text(30, 46, 9, o.resi, { align: "center", width: 67 });
  first.line(3, 48, 97, 48, { lw: 1.2 });
  first.text(5, 53, 7.5, "Pengirim:");
  first.text(5, 58, 7.5, o.shop);
  first.text(5, 63, 7.5, o.shopCity);
  first.text(38, 53, 7.5, `Penerima: ${o.buyer}`);
  o.address.forEach((line, i) => first.text(38, 58 + i * 3.6, 7.5, line));
  first.line(3, 76, 97, 76, { lw: 1.2 });
  for (const x of [33, 66]) first.line(x, 76, x, 86, { lw: 1.2 });
  first.text(3, 83, 11, o.weight, { align: "center", width: 30 });
  first.text(33, 83, 11, "Non-COD", { align: "center", width: 33 });
  first.text(66, 83, 11, "Rumah", { align: "center", width: 31 });
  first.line(3, 86, 97, 86, { lw: 1.2 });
  first.text(6, 90.5, 8, o.ref);
  first.bars(6, 92, 40, 9, o.ref);
  first.text(52, 97, 7, "Daftar barang di halaman berikutnya");

  const second = new Page(100, 150);
  second.rect(3, 3, 94, 26, { lw: 1 });
  second.text(5, 8, 7, "Nama Produk", { bold: true });
  second.text(60, 8, 7, "Qty", { bold: true });
  second.text(68, 8, 7, "SKU", { bold: true });
  second.text(82, 8, 7, "Variasi", { bold: true });
  second.line(3, 10, 97, 10, { lw: 0.8 });
  o.items.forEach((item, i) => {
    item.name.forEach((part, k) => second.text(5, 14 + i * 7 + k * 3.1, 7, part));
    second.text(61, 14 + i * 7, 7, String(item.qty));
    second.text(82, 14 + i * 7, 7, item.variant);
  });
  second.line(3, 22, 97, 22, { lw: 0.8 });
  second.text(3, 26.5, 8, `Nomor Order : ${o.ref}`, { align: "center", width: 94 });
  second.line(3, 100, 97, 100, { lw: 1.2, dash: "1.2 1.6" });

  return [first, second];
}

const LABELS = {
  "label-101.pdf": [
    marketplaceLabel({
      w: 105,
      h: 148,
      resi: resiOf(101),
      marketplace: "Shopee",
      service: "REG",
      courier: "JNE",
      sort: "BKI-CKR-A",
      buyer: "Bu Ani",
      shop: "Melati Official",
      shopPhone: "6281200000021",
      shopCity: "KOTA BANDUNG",
      address: ["Jl. Kenari Raya No. 12, RT 03/RW 05,", "Kel. Sukamaju, Kec. Cikarang Utara,", "KAB. BEKASI, JAWA BARAT"],
      city: "KAB. BEKASI",
      district: "CIKARANG UTARA",
      weight: "1100 gr",
      deadline: "04-12-2026",
      ref: "SP-2409-8841",
      items: [
        { name: ["Kaos Polos Hitam - M"], variant: "Hitam, M", qty: 2 },
        { name: ["Kaos Polos Putih - L"], variant: "Putih, L", qty: 1 },
        { name: ["Topi Rajut"], variant: "", qty: 1 },
      ],
    }),
  ],
  "label-103.pdf": [
    marketplaceLabel({
      w: 100,
      h: 150,
      resi: resiOf(103),
      marketplace: "Shopee",
      service: "YES",
      courier: "JNE",
      sort: "CGK-JGS-A",
      buyer: "Ibu Citra",
      shop: "Melati Official",
      shopPhone: "6281200000021",
      shopCity: "KOTA BANDUNG",
      address: ["Perum Griya Asri Blok C2 No. 7,", "Kel. Jagakarsa, Kec. Jagakarsa,", "KOTA JAKARTA SELATAN, DKI JAKARTA"],
      city: "JAKARTA SELATAN",
      district: "JAGAKARSA",
      weight: "300 gr",
      deadline: "03-12-2026",
      ref: "SP-2409-8852",
      items: [{ name: ["Kaos Polos Hitam - M"], variant: "Hitam, M", qty: 1 }],
    }),
  ],
  "label-110.pdf": [
    jntLabel({
      resi: resiOf(110),
      shop: "Kenanga Official",
      shopCity: "BANTEN, TANGERANG",
      shopPhone: "(+62)81300000024",
      buyer: "Pak Joko",
      region: "JAWA TIMUR, KAB. SIDOARJO, CANDI",
      address: ["Jl. Melati Gg. Mawar No. 3,", "Ngampelsari, Candi"],
      weight: "0.400 KG",
      deadline: "03-12-2026",
      count: "1pcs",
      goods: "Kaos Polos Hitam",
      district: "NGAMPELSARI",
      sort: "411-CDI02B-07",
      ref: "SP-2410-1002",
    }),
  ],
  "label-105.pdf": twoPageLabel({
    resi: resiOf(105),
    courier: "JNE",
    service: "REG",
    deadline: "05 Des",
    marketplace: "Tokopedia",
    sort: "BDO10200",
    hub: "2-REG-BDO",
    shop: "Melati Store",
    shopCity: "Jawa Barat, Kota Bandung",
    buyer: "Bu Eka",
    address: ["Jl. Cempaka Putih No. 21, RT 01/RW 02,", "Kel. Sukajadi, Kec. Sukajadi,", "Kota Bandung, Jawa Barat"],
    weight: "1 Kg",
    ref: "TK-88120388",
    items: [{ name: ["Sepatu Kanvas - 42"], variant: "42", qty: 1 }],
  }),
};

for (const [name, pages] of Object.entries(LABELS)) {
  writeFileSync(join(here, name), pdf(pages));
  console.log(`${name} — ${pages.length} page${pages.length > 1 ? "s" : ""}`);
}
