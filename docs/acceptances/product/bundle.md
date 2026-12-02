# Acceptance — product / bundle

A **bundle** is a recipe — "Paket Hemat = product A × 1 + product B × 2" — used only while an order is filled in: picked,
it puts its products on the order, and the order keeps the products, never the bundle. Any selling role creates one,
the CS included; the owner and admin change or delete any bundle, a CS only the ones it created. Another team's product
can be added while it is open to other teams. Business: [product_bundle.md](../../business/product/product_bundle.md) ·
[decisions](../../business/product/product_bundle_decision.md) · rules: [guide.md](../guide.md)

## seed

Every given starts from this, in teams of their own: `Selling 1` makes the bundles from its products, `Selling 2`
owns `Product 3`, `Warehouse 1` and `Warehouse 2` hold the stock. A bundle, its lines, the products' locks and their
stock are the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Selling 2`
- `team: Warehouse 1`
- `team: Warehouse 2`
- `product: Product 1` · `Selling 1`
- `product: Product 2` · `Selling 1`
- `product: Product 3` · `Selling 2`

## set up

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>1</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to sell products as a package<ul><li>name <code>Bundle 1</code></li><li><code>Product 1</code> × 1</li><li><code>Product 2</code> × 2</li></ul></td><td>create bundle</td><td>the bundle shown on Bundles with its 2 products: <code>Product 1</code> × 1, <code>Product 2</code> × 2</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to sell products as a package<ul><li>name <code>Bundle 1</code></li><li><code>Product 1</code> × 1</li><li><code>Product 2</code> × 2</li></ul></td><td>call API <code>BundleService/BundleCreate</code></td><td>can be chosen when making an order</td><td>✅ ok</td></tr>
<tr><td>3</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to sell products as a package<ul><li><code>Product 3</code> of <code>Selling 2</code>, open to other teams</li></ul></td><td>call API <code>BundleService/BundleCreate</code></td><td>it can be added to the bundle</td><td>✅ ok</td></tr>
<tr><td>4</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to sell products as a package<ul><li><code>Product 3</code> of <code>Selling 2</code>, locked by its owner</li></ul></td><td>call API <code>BundleService/BundleCreate</code></td><td>it cannot be added to the bundle</td><td>✅ ok</td></tr>
<tr><td>5</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to sell products as a package<ul><li>name <code>Bundle 1</code> already used by another bundle</li></ul></td><td>call API <code>BundleService/BundleCreate</code></td><td>a second <code>Bundle 1</code> shown on Bundles</td><td>✅ ok</td></tr>
<tr><td>6</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to fix a bundle<ul><li><code>Bundle 1</code></li><li><code>Product 2</code> changed from × 2 to × 3</li><li>orders already made with it</li></ul></td><td>edit bundle</td><td>the bundle shows <code>Product 2</code> × 3</td><td>✅ ok</td></tr>
<tr><td>7</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to fix a bundle<ul><li><code>Bundle 1</code></li><li><code>Product 2</code> changed from × 2 to × 3</li><li>orders already made with it</li></ul></td><td>call API <code>BundleService/BundleUpdate</code></td><td>orders made before keep their products</td><td>✅ ok</td></tr>
<tr><td>8</td><td><code>unittest</code></td><td><code>selling:cs</code><br>wants to fix a bundle<ul><li>bundle made by the same CS who edits it</li><li>a product's quantity changed</li></ul></td><td>call API <code>BundleService/BundleUpdate</code></td><td>the bundle shows the CS's change</td><td>✅ ok</td></tr>
<tr><td>9</td><td><code>frontend</code></td><td><code>selling:cs</code><br>wants to fix a bundle<ul><li>bundle made by another person</li></ul></td><td>edit bundle</td><td>cannot edit, the bundle read-only with "only the person who created it, or an admin, can change this bundle"</td><td>✅ ok</td></tr>
<tr><td>10</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to fix a bundle<ul><li><code>Product 3</code> of <code>Selling 2</code> in the bundle, locked by its owner since it was added</li><li>another product changed</li></ul></td><td>edit bundle</td><td>the locked product stays in the bundle when saving</td><td>✅ ok</td></tr>
<tr><td>11</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to remove a bundle<ul><li><code>Bundle 1</code></li><li>orders already made with it</li></ul></td><td>delete bundle</td><td>bundle deleted, gone from Bundles and cannot be chosen when making an order</td><td>✅ ok</td></tr>
<tr><td>12</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to remove a bundle<ul><li><code>Bundle 1</code></li><li>orders already made with it</li></ul></td><td>call API <code>BundleService/BundleDelete</code></td><td>orders made with it keep their products</td><td>✅ ok</td></tr>
</table>

## order

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">13</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to create an order<ul><li><code>Bundle 1</code>: <code>Product 1</code> × 1, <code>Product 2</code> × 2</li><li>3 bundles ordered</li></ul></td><td rowspan="2" valign="top">add bundle to order</td><td>the order gets 3 of <code>Product 1</code> and 6 of <code>Product 2</code></td><td><a href="#three-bundles-ordered-put-one-bundles-goods-on-the-order">❌ error</a></td></tr>
<tr><td>the order keeps the products, not the bundle</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">14</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to create an order<ul><li><code>Bundle 1</code> with <code>Product 3</code> of <code>Selling 2</code></li><li><code>Product 3</code> locked by its owner now</li><li>1 bundle ordered</li></ul></td><td rowspan="2" valign="top">add bundle to order</td><td><code>Product 3</code>'s slot shown unavailable</td><td>✅ ok</td></tr>
<tr><td>the slot can be filled with another product, up to its quantity × the bundles ordered</td><td>⬜ untested</td></tr>
</table>

## ready stock

What the product picker's *Siap* (ready) shows while a bundle's products are picked. A bundle has no warehouse, so it is
every warehouse's stock together, as an order would find it on the shelf — another team's product included (owner,
2026-12-01, A).

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">15</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to sell products as a package<ul><li><code>Product 1</code> in stock at <code>Warehouse 1</code> and <code>Warehouse 2</code></li><li><code>Product 3</code> of <code>Selling 2</code>, open to other teams, in stock at <code>Warehouse 1</code></li></ul></td><td rowspan="2" valign="top">add products to bundle</td><td><code>Product 1</code> ready shown as <code>Warehouse 1</code> and <code>Warehouse 2</code> together</td><td>🚧 unimplemented</td></tr>
<tr><td><code>Product 3</code> ready shown as on the shelf at <code>Warehouse 1</code></td><td>🚧 unimplemented</td></tr>
<tr><td>16</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to sell products as a package<ul><li><code>Product 2</code> in stock at no warehouse</li></ul></td><td>add products to bundle</td><td><code>Product 2</code> ready shown as none, not unknown</td><td>🚧 unimplemented</td></tr>
<tr><td>17</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to fix a bundle<ul><li><code>Bundle 1</code></li><li><code>Product 1</code> in stock at <code>Warehouse 1</code> and <code>Warehouse 2</code></li></ul></td><td>add products to bundle</td><td><code>Product 1</code> ready shown as <code>Warehouse 1</code> and <code>Warehouse 2</code> together</td><td>🚧 unimplemented</td></tr>
</table>

## Errors

### three-bundles-ordered-put-one-bundles-goods-on-the-order

| | |
| --- | --- |
| then | `selling:all` wants to create an order (`Bundle 1`: `Product 1` × 1, `Product 2` × 2 · 3 bundles ordered) · add bundle to order · the order gets 3 of `Product 1` and 6 of `Product 2` |
| expected | with the bundle's Qty at 3 the order is saved with `Product 1` × 3 and `Product 2` × 6 — a line is the units of ONE bundle, and the order holds the bundles ordered ([a-bundle-line-carries-its-quantity](../../business/product/product_bundle_decision.md#a-bundle-line-carries-its-quantity): *Paket Hemat x 3 on an order*, Kopi 6, Teh 3) |
| actual | the Qty moves only the slots' ceilings — they read 1 / 3 and 2 / 6 — while each slot keeps one bundle's units; Create is not held, and the order is saved as `Product 1` × 1, `Product 2` × 2. It reaches 3 and 6 only when each slot's quantity is typed by hand |
| cause | the `bundleQuantity` action sets only the bundle's quantity ([formState.ts](../../../frontend/src/pages/order-create/formState.ts#L440)); the slots were filled at the rule for one bundle when it was added (`bundleFor`, [bundles.ts](../../../frontend/src/features/orders/form/bundles.ts#L101)) and are never rescaled, and `canSave` does not look at a short slot ([index.tsx](../../../frontend/src/pages/order-create/index.tsx#L449)) |
| seen | the e2e run for owner (2026-11-29, [20261129-165056-acceptance-add-bundle-to-order.md](../../../e2e_report/tester/20261129-165056-acceptance-add-bundle-to-order.md)) |
| check | `selling:owner add bundle to order (Bundle 1 : Product 1 × 1, Product 2 × 2 · 3 bundles ordered) — the bundles ordered alone` in [bundle_selling_wants_to_add_to_order.spec.ts](../../../frontend/e2e/product/bundle_selling_wants_to_add_to_order.spec.ts), marked `test.fail` until this is fixed |
