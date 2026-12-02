// A SHOP'S STOREFRONT LINK (a-shop-has-an-optional-url) — the rule the form checks before it sends, and how the link
// reads on a screen. The server holds the same rule (selling_v1/shop_url.go): trimmed; "" is none; otherwise an
// absolute http:// or https:// link with a host, up to 500 characters. Never checked against the marketplace's domain,
// never unique — a link is for a person to open the store.

/** The longest link a shop may carry, in characters — the proto's `max_len`. */
export const SHOP_URL_MAX = 500;

/** What is wrong with a typed link: nothing (`null` — a link, or none), not a full http(s) address, or too long. */
export type ShopUrlProblem = "invalid" | "tooLong" | null;

export function shopUrlProblem(raw: string): ShopUrlProblem {
  const link = raw.trim();
  if (link === "") {
    return null;
  }

  // Characters, as the server counts them (code points, not UTF-16 units).
  if ([...link].length > SHOP_URL_MAX) {
    return "tooLong";
  }

  // The browser's URL parser is lenient where Go's is not ("https:shopee.co.id" reads as https://shopee.co.id/), so the
  // two slashes are asked for first.
  if (!/^https?:\/\//i.test(link)) {
    return "invalid";
  }

  try {
    return new URL(link).hostname === "" ? "invalid" : null;
  } catch {
    return "invalid";
  }
}

/** The link as a person reads it — without its `https://` and a trailing `/` (`shopee.co.id/melati.official`). */
export function shopUrlText(url: string): string {
  return url.replace(/^https:\/\//i, "").replace(/\/$/, "");
}
