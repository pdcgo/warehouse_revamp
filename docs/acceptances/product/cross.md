# Acceptance — product / cross

Another team's products, found on **Discover Product** (`/products/discover`) and sold on one's own orders, under the owner's
cross markup and lock ([catalogue](catalogue.md)): the **division** each product carries, and the **Discover Product** screen
and a product's page there. Selling another team's product on an order is [order](../inventory/order.md#create). Business:
[context.md](../../business/product/context.md) · rules: [guide.md](../guide.md)

## seed

Every given starts from this, in teams of their own: `Selling 1` finds the products `Selling 2` owns, held in
`Warehouse 1` and `Warehouse 2`. A product's stock, cost, markup and lock are the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Selling 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `team: Warehouse 2`
- `product: Product 1` · `Selling 2`
- `product: Product 2` · `Selling 2`
- `product: Product 3` · `Selling 2`
- `category: Category 1` · `category: Category 2` · under `Category 1`

## division

A product is **Prioritas**, **Riset** or **Umum**, set per product; Discover Product opens on Prioritas.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">1</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to find products to sell<ul><li>products of other teams</li><li>some Prioritas, some Riset, some Umum</li></ul></td><td rowspan="2" valign="top">open menu <code>Products ▸ Discover Product</code></td><td>only Prioritas products shown at first</td><td>🚧 unimplemented</td></tr>
<tr><td>each product shows its division badge: Prioritas, Riset or Umum</td><td>🚧 unimplemented</td></tr>
<tr><td>2</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to find products to sell<ul><li>products of other teams</li><li>some Prioritas, some Riset, some Umum</li><li>filter division: <code>Prioritas</code></li></ul></td><td>call API <code>ProductService/ProductDiscover</code></td><td>only Prioritas products shown</td><td>🚧 unimplemented</td></tr>
<tr><td>3</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to find products to sell<ul><li>products of other teams</li><li>some Prioritas, some Riset, some Umum</li><li>filter division: <code>Riset</code></li></ul></td><td>call API <code>ProductService/ProductDiscover</code></td><td>only Riset products shown</td><td>🚧 unimplemented</td></tr>
</table>

> 📝 **The division is not in the business context yet.** It was asked for on the Discover Product screen (2026-10-26,
> [discover-opens-on-priority](../../technical/frontend/products_decision.md#discover-opens-on-priority)): Prioritas ·
> Riset · Umum, set per product, Discover Product opening on Prioritas. The chips and the product badges are on screen but marked
> pending — the pick narrows nothing and the badges are samples. The system has only a **team** flag,
> `Team.priority_product`, set by root (how is not designed yet): every product of such a team is priority, and there
> is no Riset. Per product with three values against per team with two is recorded as a contradiction in that decision.
> Who sets a product's division, and where, is not designed.

## discover product

Every selling role finds other teams' products on Discover Product — each product with its stock and its cross price, a locked one
marked — and opens one to read it, never its cost.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>4</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to find products to sell<ul><li><code>Product 1</code> of <code>Selling 2</code>: ready 20, ongoing 5, cost Rp 10.000, markup 10%</li><li><code>Product 2</code> of <code>Selling 2</code>: always locked</li><li><code>Product 3</code> of <code>Selling 2</code>: minimum stock 10, ready 8</li></ul></td><td>open menu <code>Products ▸ Discover Product</code></td><td>each product shows its ready stock, its ongoing stock and its cross price</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">5</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to find products to sell<ul><li><code>Product 1</code> of <code>Selling 2</code>: ready 20, ongoing 5, cost Rp 10.000, markup 10%</li><li><code>Product 2</code> of <code>Selling 2</code>: always locked</li><li><code>Product 3</code> of <code>Selling 2</code>: minimum stock 10, ready 8</li></ul></td><td rowspan="2" valign="top">open menu <code>Products ▸ Discover Product</code></td><td>the always locked one marked Locked</td><td>✅ ok</td></tr>
<tr><td>the one under its minimum marked Locked · Min N</td><td>✅ ok</td></tr>
<tr><td>6</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to find products to sell<ul><li>products of other teams</li><li>filter search: <code>Product 1</code></li></ul></td><td>call API <code>ProductService/ProductDiscover</code></td><td>only products whose name or code matches</td><td>✅ ok</td></tr>
<tr><td>7</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to find products to sell<ul><li>products of several teams</li><li>filter owner selling team: <code>Selling 2</code></li></ul></td><td>call API <code>ProductService/ProductDiscover</code></td><td>only team <code>Selling 2</code>'s products</td><td>✅ ok</td></tr>
<tr><td>8</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to find products to sell<ul><li>products of other teams and of its own</li><li>filter hide own products: <code>on</code></li></ul></td><td>call API <code>ProductService/ProductDiscover</code></td><td>the team's own products not listed</td><td>✅ ok</td></tr>
<tr><td>9</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to find products to sell<ul><li>products with ready stock in <code>Warehouse 1</code> or <code>Warehouse 2</code></li><li>filter warehouse: <code>Warehouse 1</code></li></ul></td><td>call API <code>ProductService/ProductDiscover</code></td><td>only products with ready stock in <code>Warehouse 1</code></td><td>✅ ok</td></tr>
<tr><td>10</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to find products to sell<ul><li>products with ready stock in <code>Warehouse 1</code> or <code>Warehouse 2</code></li><li>filter warehouse: <code>Warehouse 1</code></li></ul></td><td>call API <code>InventoryService/DiscoverStockByIds</code></td><td>each product shows <code>Warehouse 1</code>'s stock</td><td>✅ ok</td></tr>
<tr><td>11</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to find products to sell<ul><li>products with ready stock 5, 20 and 80</li><li>filter ready stock: <code>10–50</code></li></ul></td><td>call API <code>ProductService/ProductDiscover</code></td><td>only the product with ready stock 20</td><td>✅ ok</td></tr>
<tr><td>12</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to find products to sell<ul><li>products with cross prices Rp 8.000, Rp 15.000 and Rp 25.000</li><li>filter cross price: <code>Rp 10.000–20.000</code></li></ul></td><td>call API <code>ProductService/ProductDiscover</code></td><td>only the product with cross price Rp 15.000</td><td>✅ ok</td></tr>
<tr><td>13</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to find products to sell<ul><li><code>Category 1</code> with a subcategory <code>Category 2</code></li><li>filter category: <code>Category 1</code></li></ul></td><td>call API <code>ProductService/ProductDiscover</code></td><td>the products of <code>Category 1</code> and of <code>Category 2</code></td><td>✅ ok</td></tr>
<tr><td>14</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to find products to sell<ul><li><code>Product 2</code> always locked</li><li><code>Product 3</code> minimum stock 10, ready 8</li><li><code>Product 1</code> open</li><li>filter lock: <code>Locked</code></li></ul></td><td>call API <code>ProductService/ProductDiscover</code></td><td>only the two other teams cannot order now</td><td>✅ ok</td></tr>
<tr><td rowspan="5" valign="top">15</td><td rowspan="5" valign="top"><code>e2e</code></td><td rowspan="5" valign="top"><code>selling:owner</code><br>wants to find products to sell<ul><li><code>Product 1</code> of <code>Selling 2</code></li><li>cost Rp 10.000 in <code>Warehouse 1</code>, Rp 12.000 in <code>Warehouse 2</code></li><li>markup 10%</li></ul></td><td rowspan="5" valign="top">open discover product detail</td><td>its photos</td><td>✅ ok</td></tr>
<tr><td>its cross price per warehouse, never its cost or its markup</td><td>✅ ok</td></tr>
<tr><td>its stock history, without prices or names</td><td>✅ ok</td></tr>
<tr><td>its suppliers, without costs</td><td>✅ ok</td></tr>
<tr><td>its stock in and out per day</td><td>✅ ok</td></tr>
</table>
