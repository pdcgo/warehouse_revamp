// THE LABEL FILES the print page's stories draw (make-labels.mjs — synthetic, invented names only): each fixture order's
// label document, by its id. OrderLabels' stub links a story's documents to these once the story lends them
// (`orderLabelScenario.files`); any other document keeps the `example.invalid` link it always had.
import label101 from "./label-101.pdf?url";
import label103 from "./label-103.pdf?url";
import label105 from "./label-105.pdf?url";
import label110 from "./label-110.pdf?url";

export const LABEL_FILES: Record<string, string> = {
  "doc-101": label101,
  "doc-103": label103,
  "doc-105": label105,
  "doc-110": label110,
};

/**
 * A LABEL AS A PHOTO — a PNG the print page draws as it is (labelFile.ts `drawPhoto`), with no pdf.js. For a story whose
 * subject is what happens AROUND the drawn label — its Print, the badge it clears, the move it makes — not the PDF drawing,
 * which the print page's own stories pin with the PDFs above. A PDF's first draw in a story file is a COLD pdf.js: its
 * import and the worker each document starts took 6.6–18.8 s on a busy PC (#386), against the 15 s a story may run in
 * all; a photo is drawn in milliseconds. Drawn on a canvas at call time (100 × 150 mm at 4 px a mm) — the resi given,
 * invented bars, nothing real.
 */
export function labelPhoto(resi: string): string {
  const canvas = document.createElement("canvas");
  canvas.width = 400;
  canvas.height = 600;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000";
  ctx.font = "bold 28px sans-serif";
  ctx.fillText("LABEL · PHOTO", 24, 56);
  ctx.font = "24px monospace";
  ctx.fillText(resi, 24, 104);
  // Bars that follow the resi, so one resi is the same picture every run.
  let x = 24;
  for (let i = 0; x < canvas.width - 24; i++) {
    const width = 2 + ((resi.charCodeAt(i % resi.length) + i) % 5);
    ctx.fillRect(x, 132, width, 120);
    x += width + 3;
  }

  return canvas.toDataURL("image/png");
}
