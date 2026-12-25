// WHAT A STOCK LIST'S SEARCH MATCHED ON A ROW, as the server matches it — the restock's and the transfer's searches alike
// (restock_list_scope.go applyRestockSearch, warehouse_transfer_list.go applyTransferSearch): the number WHOLE ("#31"
// never finds 310), a line's product code or name by any part. The order id and the resi are matched by any part too, and
// mark themselves (CopyText `highlight`).

/** Whether the term is this record's own number — *501* or *#501*. */
export function isRecordNumber(id: bigint, term: string | undefined): boolean {
  return (term ?? "").trim().replace(/^#/, "") === id.toString();
}

/** Whether the term sits anywhere in a value — an order id, a resi. */
export function isFoundIn(value: string, term: string | undefined): boolean {
  const word = (term ?? "").trim().toLowerCase();

  return word !== "" && value.toLowerCase().includes(word);
}

/**
 * The text of the first line the term matched — its SKU, else its name. None when the row is there for something else (its
 * order id, its resi, its number).
 */
export function searchedLine(items: { productCode: string; name: string }[], term: string | undefined): string | undefined {
  const word = (term ?? "").trim().toLowerCase();
  if (word === "") return undefined;

  for (const item of items) {
    if (item.productCode.toLowerCase().includes(word)) return item.productCode;
    if (item.name.toLowerCase().includes(word)) return item.name;
  }

  return undefined;
}
