import { create } from "@bufbuild/protobuf";
import type { MessageInitShape } from "@bufbuild/protobuf";
import { describe, expect, it } from "vitest";

import { emptyAddress } from "../../components/customers/AddressPicker";
import { emptyReceipt } from "../../components/orders/ReceiptUpload";
import type { PickedProduct } from "../../components/products/ProductSelect";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { OrderAddressSchema } from "../../gen/warehouse/selling/v1/order_pb";
import { OrderDraftItemSchema, OrderDraftSchema } from "../../gen/warehouse/selling/v1/order_draft_pb";
import type { OrderDraft } from "../../gen/warehouse/selling/v1/order_draft_pb";
import type { OrderForm, OrderFormAction, OrderRequest } from "./formState";
import { draftMarketplaceOf, initialOrderForm, isDirty, orderFormReducer, workOf } from "./formState";

// THE ORDER FORM'S REDUCER (no-global-store-every-read-is-a-query-hook — a many-field form keeps its state in one
// reducer). The rules pinned here are the ones the page's old effects kept by hand: a draft, a product page and the
// team's default each seed ONCE, a receipt file fills only what is empty and only for the file still attached, the
// leave-guard's "nothing changed" is the form as seeded, items OR bundles, and Create's lock.
//
// `npm run test:unit` (vitest.unit.config.ts — plain Node, no browser).

function run(state: OrderForm, ...actions: OrderFormAction[]): OrderForm {
  return actions.reduce(orderFormReducer, state);
}

const blank = () => initialOrderForm({ warehouseId: 0n });

const kopi: PickedProduct = { id: 71n, productCode: "KOPI-1", name: "Kopi Gayo" };
const teh: PickedProduct = { id: 72n, productCode: "TEH-1", name: "Teh Melati" };

function pushedDraft(over: MessageInitShape<typeof OrderDraftSchema> = {}): OrderDraft {
  return create(OrderDraftSchema, {
    id: 201n,
    source: "scraperx",
    externalId: "MEL-9001",
    shopId: 22n,
    warehouseId: 11n,
    customerName: "Bu Lestari",
    customerPhone: "0812",
    buyerUsername: "lestari88",
    shipmentChannelId: 3n,
    platformTotal: 0,
    platformCreatedAtUnix: 0n,
    platformShipmentDeadlineUnix: 0n,
    address: create(OrderAddressSchema, { kodePos: "16915", addressLine: "Jl. Raya 1" }),
    items: [
      create(OrderDraftItemSchema, { unitPrice: 55000, quantity: 2 }),
      create(OrderDraftItemSchema, { unitPrice: 25000.5, quantity: 1 }),
    ],
    ...over,
  });
}

const typed = (s: OrderForm, field: "customerName" | "receiptCode", value: string) =>
  orderFormReducer(s, { type: "set", field, value });

describe("the form as it opens", () => {
  it("is empty, with only a product page's warehouse filled", () => {
    const s = initialOrderForm({ warehouseId: 11n });

    expect(s.warehouseId).toBe(11n);
    expect(s.lines).toEqual([]);
    expect(s.address).toBe(emptyAddress);
    expect(s.receipt).toBe(emptyReceipt);
    expect(s.contents).toBe("items");
    expect(s.sent).toBeNull();
    expect(isDirty(s, false)).toBe(false);
  });

  it("is dirty once anything is typed — never for the warehouse alone, which arrives pre-filled", () => {
    expect(isDirty(initialOrderForm({ warehouseId: 11n }), false)).toBe(false);
    expect(isDirty(typed(blank(), "customerName", "Bu Ani"), false)).toBe(true);
    expect(isDirty(typed(blank(), "receiptCode", "JX1"), false)).toBe(true);
  });

  it("draws nothing for a value it already holds, as a useState setter", () => {
    const s = blank();

    expect(orderFormReducer(s, { type: "set", field: "customerName", value: "" })).toBe(s);
    expect(typed(s, "customerName", "Bu Ani").customerName).toBe("Bu Ani");
  });
});

describe("a draft seeds the form once", () => {
  it("fills the buyer, the shop, the marketplace's ref, the courier and its warehouse — and no line", () => {
    const s = run(blank(), { type: "seedDraft", draft: pushedDraft() });

    expect(s.customerName).toBe("Bu Lestari");
    expect(s.customerPhone).toBe("0812");
    expect(s.buyerUsername).toBe("lestari88");
    expect(s.shipmentChannelId).toBe(3n);
    expect(s.marketplace.shopId).toBe(22n);
    expect(s.marketplace.orderExternalRefId).toBe("MEL-9001");
    expect(s.warehouseId).toBe(11n);
    expect(s.address.addressLine).toBe("Jl. Raya 1");
    expect(s.lines).toEqual([]);
    expect(s.seededDraft).toBe("201");
  });

  it("prices it from the draft's platform_total, else the rows summed — exact, a fraction kept", () => {
    expect(run(blank(), { type: "seedDraft", draft: pushedDraft({ platformTotal: 99000.25 }) }).marketplace.platformTotal).toBe(
      "99000.25",
    );
    expect(run(blank(), { type: "seedDraft", draft: pushedDraft() }).marketplace.platformTotal).toBe("135000.5");
  });

  it("keeps a hand-written draft's reference out of the order's ref", () => {
    const s = run(blank(), { type: "seedDraft", draft: pushedDraft({ source: "manual" }) });

    expect(s.marketplace.orderExternalRefId).toBe("");
  });

  it("leaves the warehouse alone when the draft names none", () => {
    const s = run(initialOrderForm({ warehouseId: 0n }), { type: "defaultWarehouse", teamId: 12n, preferred: 14n }, {
      type: "seedDraft",
      draft: pushedDraft({ warehouseId: 0n }),
    });

    expect(s.warehouseId).toBe(14n);
  });

  it("is untouched as seeded, and dirty once changed", () => {
    const s = run(blank(), { type: "seedDraft", draft: pushedDraft() });

    expect(isDirty(s, true)).toBe(false);
    const changed = typed(s, "customerName", "Pak Budi");
    expect(isDirty(changed, true)).toBe(true);
  });

  it("takes a re-read of the same draft as nothing — what was typed stays", () => {
    const seeded = run(blank(), { type: "seedDraft", draft: pushedDraft() });
    const afterTyping = typed(seeded, "customerName", "Pak Budi");

    const reread = orderFormReducer(afterTyping, {
      type: "seedDraft",
      draft: pushedDraft({ customerName: "Bu Sekar", customerPhone: "0899", externalId: "MEL-9001-B" }),
    });

    expect(reread).toBe(afterTyping);
    expect(reread.customerName).toBe("Pak Budi");
  });

  it("counts a receipt attached before the draft arrived as work", () => {
    const attached = run(blank(), { type: "receipt", value: { documentId: "d1", filename: "a.pdf", mimeType: "x" } });
    const s = orderFormReducer(attached, { type: "seedDraft", draft: pushedDraft() });

    expect(isDirty(s, true)).toBe(true);
  });

  // THE DRAFT CARRIES THE RESI (the 2026-12-08 line of its-parts-talk-through-connectrpc-service-worker): the Resi field
  // starts with it — editable, and a resi already in the field wins.
  it("starts the Resi field with the draft's resi, untouched as seeded", () => {
    const s = run(blank(), { type: "seedDraft", draft: pushedDraft({ receiptCode: "JX0123456789" }) });

    expect(s.receiptCode).toBe("JX0123456789");
    expect(isDirty(s, true)).toBe(false);
    expect(run(blank(), { type: "seedDraft", draft: pushedDraft() }).receiptCode).toBe("");
  });

  it("lets the person type over the draft's resi, and a re-read of the draft keeps what they typed", () => {
    const seeded = run(blank(), { type: "seedDraft", draft: pushedDraft({ receiptCode: "JX0123456789" }) });
    const afterTyping = typed(seeded, "receiptCode", "SPXID0099887766");

    expect(isDirty(afterTyping, true)).toBe(true);

    const reread = orderFormReducer(afterTyping, {
      type: "seedDraft",
      draft: pushedDraft({ receiptCode: "JX0000000001" }),
    });

    expect(reread.receiptCode).toBe("SPXID0099887766");
  });

  it("keeps a resi typed before the draft arrived — and counts it as work", () => {
    const early = typed(blank(), "receiptCode", "JNE-777");
    const s = orderFormReducer(early, { type: "seedDraft", draft: pushedDraft({ receiptCode: "JX0123456789" }) });

    expect(s.receiptCode).toBe("JNE-777");
    expect(isDirty(s, true)).toBe(true);
  });

  // THE DRAFT CARRIES THE LABEL FILE (the-panel-uploads-the-label-file, owner A, 2026-12-09): the File resi starts with
  // it — seeded once, no label check (no bytes in hand), and a file already in the field wins.
  const draftLabel = { documentId: "doc-label-202", filename: "label-MEL-9002.pdf", mimeType: "application/pdf" };

  it("starts the File resi with the draft's file, untouched as seeded — and reads nothing off it", () => {
    const s = run(blank(), { type: "seedDraft", draft: pushedDraft({ receipt: draftLabel }) });

    expect(s.receipt).toEqual(draftLabel);
    expect(s.receiptFile).toBeNull();
    expect(s.scan).toBeNull();
    expect(s.filledFromFile).toBe(false);
    expect(isDirty(s, true)).toBe(false);
    expect(run(blank(), { type: "seedDraft", draft: pushedDraft() }).receipt).toBe(emptyReceipt);
    expect(
      run(blank(), { type: "seedDraft", draft: pushedDraft({ receipt: { filename: "x.pdf", mimeType: "x" } }) }).receipt,
    ).toBe(emptyReceipt);
  });

  it("keeps a file attached before the draft arrived — and counts it as work, the draft's own file or not", () => {
    const mine = { documentId: "d1", filename: "a.pdf", mimeType: "application/pdf" };
    const attached = run(blank(), { type: "receipt", value: mine });
    const s = orderFormReducer(attached, { type: "seedDraft", draft: pushedDraft({ receipt: draftLabel }) });

    expect(s.receipt).toBe(mine);
    expect(isDirty(s, true)).toBe(true);
  });

  it("lets the person remove or replace the draft's file, and a re-read of the draft never puts it back", () => {
    const seeded = run(blank(), { type: "seedDraft", draft: pushedDraft({ receipt: draftLabel }) });
    const removed = orderFormReducer(seeded, { type: "receipt", value: emptyReceipt });

    expect(removed.receipt).toBe(emptyReceipt);
    expect(isDirty(removed, true)).toBe(true);
    expect(orderFormReducer(removed, { type: "seedDraft", draft: pushedDraft({ receipt: draftLabel }) })).toBe(removed);

    const replaced = orderFormReducer(seeded, {
      type: "receipt",
      value: { documentId: "d2", filename: "new.jpg", mimeType: "image/jpeg" },
    });

    expect(replaced.receipt.documentId).toBe("d2");
    expect(isDirty(replaced, true)).toBe(true);
  });
});

describe("a product page seeds the form once", () => {
  it("starts with that product as the one line, at the quantity chosen there, untouched", () => {
    const s = run(blank(), { type: "seedPreset", productId: 73n, product: { ...kopi, id: 73n }, quantity: "3" });

    expect(s.lines.map((l) => [l.productId, l.quantity])).toEqual([[73n, "3"]]);
    expect(s.seedSignature).toBe(workOf(s));
    expect(isDirty(s, true)).toBe(false);
  });

  it("never re-seeds over a changed quantity", () => {
    const seeded = run(blank(), { type: "seedPreset", productId: 73n, product: { ...kopi, id: 73n }, quantity: "3" });
    const changed = orderFormReducer(seeded, { type: "patchLine", productId: 73n, patch: { quantity: "5" } });

    const reread = orderFormReducer(changed, {
      type: "seedPreset",
      productId: 73n,
      product: { ...kopi, id: 73n, name: "Kopi Baru" },
      quantity: "3",
    });

    expect(reread).toBe(changed);
    expect(reread.lines[0]!.quantity).toBe("5");
    expect(isDirty(reread, true)).toBe(true);
  });

  it("is not dirty before its product has arrived", () => {
    const s = blank();

    expect(isDirty(s, true)).toBe(false);
  });
});

describe("the team's default warehouse fills once", () => {
  it("fills an untouched field", () => {
    expect(run(blank(), { type: "defaultWarehouse", teamId: 12n, preferred: 14n }).warehouseId).toBe(14n);
  });

  it("never overwrites a warehouse already there — a product page's, or one picked", () => {
    expect(
      run(initialOrderForm({ warehouseId: 11n }), { type: "defaultWarehouse", teamId: 12n, preferred: 14n }).warehouseId,
    ).toBe(11n);
  });

  it("takes only the first answer: a later one with a default puts nothing back", () => {
    const s = run(
      blank(),
      { type: "defaultWarehouse", teamId: 12n, preferred: 0n },
      { type: "defaultWarehouse", teamId: 12n, preferred: 14n },
    );

    expect(s.warehouseId).toBe(0n);
  });

  it("loses to a draft's warehouse that arrives after it", () => {
    const s = run(blank(), { type: "defaultWarehouse", teamId: 12n, preferred: 14n }, { type: "seedDraft", draft: pushedDraft() });

    expect(s.warehouseId).toBe(11n);
  });
});

describe("the receipt file fills only what is empty, once, for the file still attached", () => {
  const label = { result: "read" as const, orderRefId: "240927QRST5821", trackingCode: "JX1234" };

  it("fills both empty boxes and says so", () => {
    const file = new File(["%PDF"], "label.pdf");
    const s = run(blank(), { type: "receiptFile", file }, { type: "scanned", file, found: label });

    expect(s.marketplace.orderExternalRefId).toBe("240927QRST5821");
    expect(s.receiptCode).toBe("JX1234");
    expect(s.scan).toBe(label);
    expect(s.filledFromFile).toBe(true);
  });

  it("never overwrites a typed box", () => {
    const file = new File(["%PDF"], "label.pdf");
    const s = run(blank(), { type: "set", field: "receiptCode", value: "TYPED-1" }, { type: "receiptFile", file }, {
      type: "scanned",
      file,
      found: label,
    });

    expect(s.receiptCode).toBe("TYPED-1");
    expect(s.marketplace.orderExternalRefId).toBe("240927QRST5821");
  });

  it("says it filled nothing when both boxes were typed", () => {
    const file = new File(["%PDF"], "label.pdf");
    const s = run(
      blank(),
      { type: "marketplacePatch", patch: { orderExternalRefId: "MINE" } },
      { type: "set", field: "receiptCode", value: "TYPED-1" },
      { type: "receiptFile", file },
      { type: "scanned", file, found: label },
    );

    expect(s.filledFromFile).toBe(false);
    expect(s.scan).toBe(label);
  });

  it("ignores the read of a file that was replaced before it answered", () => {
    const first = new File(["%PDF"], "first.pdf");
    const second = new File(["%PDF"], "second.pdf");
    const s = run(blank(), { type: "receiptFile", file: first }, { type: "receiptFile", file: second }, {
      type: "scanned",
      file: first,
      found: label,
    });

    expect(s.receiptCode).toBe("");
    expect(s.scan).toBeNull();
  });

  it("keeps what the file said when the same file is reported again", () => {
    const file = new File(["%PDF"], "label.pdf");
    const scanned = run(blank(), { type: "receiptFile", file }, { type: "scanned", file, found: label });

    expect(orderFormReducer(scanned, { type: "receiptFile", file })).toBe(scanned);
  });

  it("keeps a box cleared after the fill as cleared — typing after it stays", () => {
    const file = new File(["%PDF"], "label.pdf");
    const s = run(blank(), { type: "receiptFile", file }, { type: "scanned", file, found: label }, {
      type: "set",
      field: "receiptCode",
      value: "",
    });

    expect(s.receiptCode).toBe("");
    expect(s.filledFromFile).toBe(true);
  });

  it("drops what the file said when the receipt is removed, keeping the numbers it filled", () => {
    const file = new File(["%PDF"], "label.pdf");
    const attached = { documentId: "d1", filename: "label.pdf", mimeType: "application/pdf" };
    const s = run(
      blank(),
      { type: "receiptFile", file },
      { type: "receipt", value: attached },
      { type: "scanned", file, found: label },
      { type: "receipt", value: emptyReceipt },
    );

    expect(s.receiptFile).toBeNull();
    expect(s.scan).toBeNull();
    expect(s.filledFromFile).toBe(false);
    expect(s.receiptCode).toBe("JX1234");
  });
});

describe("the lines and the bundles", () => {
  it("reconciles a pick: a still-ticked product keeps its typed quantity", () => {
    const s = run(
      blank(),
      { type: "pickProducts", products: [kopi] },
      { type: "patchLine", productId: 71n, patch: { quantity: "4" } },
      { type: "pickProducts", products: [kopi, teh] },
    );

    expect(s.lines.map((l) => [l.productId, l.quantity])).toEqual([
      [71n, "4"],
      [72n, "1"],
    ]);
    expect(run(s, { type: "removeLine", productId: 71n }).lines.map((l) => l.productId)).toEqual([72n]);
  });

  it("switches from an empty card at once, and from a full one only after the confirm, emptying it", () => {
    expect(run(blank(), { type: "chooseContents", next: "bundles" }).contents).toBe("bundles");

    const holding = run(blank(), { type: "pickProducts", products: [kopi] }, { type: "chooseContents", next: "bundles" });
    expect(holding.contents).toBe("items");
    expect(holding.switchingTo).toBe("bundles");

    const kept = orderFormReducer(holding, { type: "cancelSwitch" });
    expect(kept.lines).toHaveLength(1);
    expect(kept.switchingTo).toBeNull();

    const switched = orderFormReducer(holding, { type: "confirmSwitch" });
    expect(switched.contents).toBe("bundles");
    expect(switched.lines).toEqual([]);
    expect(switched.switchingTo).toBeNull();
  });

  it("gives each added bundle its own key — the same bundle twice is two", () => {
    const picked = { id: 5n, name: "Hampers", slots: [] };
    const s = run(blank(), { type: "addBundle", picked }, { type: "addBundle", picked });

    expect(s.bundles.map((b) => b.key)).toEqual(["5-1", "5-2"]);
  });

  // bundle 13 — 3 bundles ordered put 3 bundles' goods on the order (a-bundle-line-carries-its-quantity, #268).
  it("scales the bundle's slots with its quantity — only that bundle's", () => {
    const picked = {
      id: 6n,
      name: "Paket Hemat",
      slots: [
        { productId: kopi.id, productCode: kopi.productCode, name: kopi.name, ruleQty: 2 },
        { productId: teh.id, productCode: teh.productCode, name: teh.name, ruleQty: 1 },
      ],
    };
    const s = run(
      blank(),
      { type: "addBundle", picked },
      { type: "addBundle", picked },
      { type: "bundleQuantity", key: "6-1", quantity: "3" },
    );

    expect(s.bundles[0]!.quantity).toBe("3");
    expect(s.bundles[0]!.slots.map((slot) => slot.fills.map((f) => f.quantity))).toEqual([["6"], ["3"]]);
    expect(s.bundles[1]!.slots.map((slot) => slot.fills.map((f) => f.quantity))).toEqual([["2"], ["1"]]);
  });
});

describe("Create's lock", () => {
  const request = { teamId: 12n, shopId: 22n, orderExternalRefId: "R1", orderDraftId: 0n } as OrderRequest;

  it("locks on the frozen request, clearing the last answer's notices", () => {
    const failed = run(blank(), { type: "send", request }, { type: "answered", refusal: null, error: "boom" });
    expect(failed.sent).toBeNull();
    expect(failed.error).toBe("boom");

    const again = orderFormReducer(failed, { type: "send", request });
    expect(again.sent).toEqual({ phase: "waiting", request });
    expect(again.error).toBe("");
  });

  it("stays locked with no answer, and Go Back from Try Again gives the form back", () => {
    const lost = run(blank(), { type: "send", request }, { type: "noAnswer", request });
    expect(lost.sent?.phase).toBe("noAnswer");

    const back = run(lost, { type: "set", field: "retry", value: { ref: "R1", orders: [], drafts: [] } }, {
      type: "goBackFromRetry",
    });
    expect(back.sent).toBeNull();
    expect(back.retry).toBeNull();
  });
});

// A DRAFT CARRIES ITS MARKETPLACE (an-extension-draft-carries-its-marketplace, owner, 2026-12-11): the form's Marketplace
// — the filter over the team's shops — starts with the draft's. ⚠ my spec: a draft with none takes its shop's; a shop on
// another marketplace wins (a seeded shop is never cleared); while the shop's marketplace is unknown the filter waits
// empty, and a pick the person made meanwhile is theirs.
describe("a draft's marketplace starts the Marketplace filter", () => {
  const seed = (draft: OrderDraft, shopMarketplace?: Marketplace | null): OrderFormAction => ({
    type: "seedDraft",
    draft,
    shopMarketplace,
  });

  it("takes a TikTok draft's marketplace when it names no shop — no wait", () => {
    const s = run(blank(), seed(pushedDraft({ shopId: 0n, marketplace: Marketplace.TIKTOK })));

    expect(s.marketplace.marketplace).toBe(Marketplace.TIKTOK);
    expect(s.marketplace.shopId).toBe(0n);
    expect(s.draftMarketplaceFor).toBe("201");
  });

  it("leaves it as it was when the draft has none and names no shop — as before", () => {
    expect(run(blank(), seed(pushedDraft({ shopId: 0n }))).marketplace.marketplace).toBe(Marketplace.UNSPECIFIED);
  });

  it("waits, empty, for the shop's marketplace — then takes it, once", () => {
    const early = run(blank(), seed(pushedDraft({ marketplace: Marketplace.TIKTOK, shopId: 25n })));

    expect(early.marketplace.marketplace).toBe(Marketplace.UNSPECIFIED);
    expect(early.marketplace.shopId).toBe(25n);
    expect(early.draftMarketplaceFor).toBe("");

    const settled = orderFormReducer(early, seed(pushedDraft({ marketplace: Marketplace.TIKTOK, shopId: 25n }), Marketplace.TIKTOK));
    expect(settled.marketplace.marketplace).toBe(Marketplace.TIKTOK);
    expect(settled.draftMarketplaceFor).toBe("201");
    expect(settled.marketplace.shopId).toBe(25n);

    // Settled: a later answer changes nothing.
    expect(orderFormReducer(settled, seed(pushedDraft({ shopId: 25n }), Marketplace.SHOPEE))).toBe(settled);
  });

  it("takes the shop's marketplace for a draft with only a shop", () => {
    const s = run(blank(), seed(pushedDraft({ shopId: 21n }), Marketplace.SHOPEE));

    expect(s.marketplace.marketplace).toBe(Marketplace.SHOPEE);
    expect(s.marketplace.shopId).toBe(21n);
  });

  it("lets the shop win when the two disagree — the seeded shop is kept", () => {
    const s = run(blank(), seed(pushedDraft({ marketplace: Marketplace.TIKTOK, shopId: 21n }), Marketplace.SHOPEE));

    expect(s.marketplace.marketplace).toBe(Marketplace.SHOPEE);
    expect(s.marketplace.shopId).toBe(21n);
  });

  it("takes the draft's own when its shop is on neither list (not the person's to write on, or gone)", () => {
    const s = run(blank(), seed(pushedDraft({ marketplace: Marketplace.TIKTOK, shopId: 99n }), null));

    expect(s.marketplace.marketplace).toBe(Marketplace.TIKTOK);
    expect(s.draftMarketplaceFor).toBe("201");
  });

  it("keeps a Marketplace the person picked while it waited", () => {
    const early = run(blank(), seed(pushedDraft({ marketplace: Marketplace.TIKTOK, shopId: 25n })));
    const picked = orderFormReducer(early, {
      type: "set",
      field: "marketplace",
      value: { ...early.marketplace, marketplace: Marketplace.LAZADA },
    });

    const s = orderFormReducer(picked, seed(pushedDraft({ marketplace: Marketplace.TIKTOK, shopId: 25n }), Marketplace.TIKTOK));
    expect(s.marketplace.marketplace).toBe(Marketplace.LAZADA);
    expect(s.draftMarketplaceFor).toBe("201");
  });

  it("is a filter, not work: the seeded form is still untouched", () => {
    const s = run(blank(), seed(pushedDraft({ marketplace: Marketplace.SHOPEE, shopId: 21n }), Marketplace.SHOPEE));

    expect(isDirty(s, true)).toBe(false);
  });

  it("names the marketplace the draft opens with — undefined while it must wait", () => {
    expect(draftMarketplaceOf(pushedDraft({ shopId: 0n, marketplace: Marketplace.TIKTOK }))).toBe(Marketplace.TIKTOK);
    expect(draftMarketplaceOf(pushedDraft({ shopId: 21n, marketplace: Marketplace.TIKTOK }))).toBeUndefined();
    expect(draftMarketplaceOf(pushedDraft({ shopId: 21n, marketplace: Marketplace.TIKTOK }), Marketplace.SHOPEE)).toBe(Marketplace.SHOPEE);
    expect(draftMarketplaceOf(pushedDraft({ shopId: 21n, marketplace: Marketplace.TIKTOK }), null)).toBe(Marketplace.TIKTOK);
    expect(draftMarketplaceOf(pushedDraft({ shopId: 21n }), Marketplace.UNSPECIFIED)).toBe(Marketplace.UNSPECIFIED);
  });
});
