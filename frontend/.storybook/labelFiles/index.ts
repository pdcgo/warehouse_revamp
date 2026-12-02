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
