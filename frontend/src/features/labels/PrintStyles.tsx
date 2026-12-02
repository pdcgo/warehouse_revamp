import type { LabelSettings } from "./settings";

// SHARED by every product label print (Cetak Label, a return's relabel): mount it beside a `.labels-print-root` of
// LabelPapers and call `window.print()` — the browser's own dialog, which is where a PDF is saved too
// (cetak-is-the-one-print-button).
//
// The page's print rules — the page's size IS the paper's, no margin; the app and everything but the run's papers is
// dropped; one paper a page. Written with the settings in it, because `@page` takes no variables.
export function PrintStyles({ settings }: { settings: LabelSettings }) {
  return <PaperPrintStyles width={settings.paperWidth} height={settings.paperHeight} root="labels-print-root" paper="label-paper" />;
}

/**
 * THE SAME RULES FOR ANY PAPER — a `root` of `paper`s, each printed alone on a page exactly its size. Cetak Label's papers
 * (above) and the print page's resi (pages/print-receipts, the-labels-print-through-the-browser) both print this way.
 */
export function PaperPrintStyles({ width, height, root, paper }: { width: number; height: number; root: string; paper: string }) {
  return (
    <style>{`
      .${root} { display: none; }
      @media print {
        @page { size: ${width}mm ${height}mm; margin: 0; }
        html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; }
        body > *:not(.${root}) { display: none !important; }
        .${root} { display: block !important; }
        .${root} .${paper} { break-after: page; page-break-after: always; }
        .${root} .${paper}:last-child { break-after: auto; page-break-after: auto; }
        * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      }
    `}</style>
  );
}
