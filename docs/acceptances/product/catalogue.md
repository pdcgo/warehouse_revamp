# Acceptance — product / catalogue

A selling team's own products: its owner and admin create, edit, archive, restore and delete them; a warehouse owns no
product and a CS does not change the catalogue. A product's code is the team's code in front of the part typed
(`ABC-SHOE-42`), unique over every product, archived ones included. Its cross markup and its **lock** — *open*, *under a
minimum stock* (other teams stop ordering while the stock in every warehouse is under it; the team's own orders never
stop), or *always locked* — are set at create and changed by edit, both checked here; a lock stops only new orders, and a
locked product still shows on other teams' Discover Product, marked Locked, but cannot be chosen for their orders. How
another team finds and sells it belongs to cross. Business: [context.md](../../business/product/context.md) ·
[decisions](../../business/product/context_decision.md) · rules: [guide.md](../guide.md)

## seed

Every given starts from this, in teams of their own: `Selling 1` holds the products, `Selling 2` is the other team
that finds and orders them, `Warehouse 1` holds the stock. A product's stock and lock are the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Selling 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `product: Product 1` · `Selling 1`
- `category: Category 1` · `category: Category 2`
- `rack: Rack 1` · `Warehouse 1`

## create

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">1</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to sell a new product<ul><li>team code ABC</li><li>code SHOE-42</li><li>name</li><li>category <code>Category 1</code></li><li>2 images</li></ul></td><td rowspan="2" valign="top">create product</td><td>product created with code ABC-SHOE-42, the team's code put in front</td><td>✅ ok</td></tr>
<tr><td>shown in the product list, the first photo as its main photo</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to sell a new product<ul><li>team code ABC</li><li>code SHOE-42</li><li>name</li><li>category <code>Category 1</code></li><li>2 images</li></ul></td><td>create product</td><td>can be chosen for an order, shown with stock 0</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">3</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:owner</code> <code>selling:admin</code><br>wants to sell a new product<ul><li>team code ABC</li><li>code SHOE-42</li><li>name</li><li>category <code>Category 1</code></li><li>2 images</li></ul></td><td rowspan="2" valign="top">call API <code>ProductService/ProductCreate</code></td><td>can be chosen for a restock or a bundle</td><td>✅ ok</td></tr>
<tr><td>can be chosen when mapping a borrowed product for returns</td><td>✅ ok</td></tr>
<tr><td>4</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to sell a new product<ul><li>team code ABC</li><li>code SHOE-42</li><li>ABC-SHOE-42 already used by another product, archived ones included</li></ul></td><td>create product</td><td>cannot create, says the code is taken</td><td>✅ ok</td></tr>
<tr><td>5</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to sell a new product<ul><li>no image</li></ul></td><td>create product</td><td>shown in the product list without a main photo</td><td>✅ ok</td></tr>
<tr><td>6</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to sell a new product<ul><li>lock: open</li><li>cross markup 12.5%</li></ul></td><td>call API <code>ProductService/ProductCreate</code></td><td>other teams find it in Discover Product with the 12.5% markup, and can order it</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">7</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:owner</code> <code>selling:admin</code><br>wants to sell a new product<ul><li>lock: always locked</li></ul></td><td rowspan="2" valign="top">call API <code>ProductService/ProductCreate</code></td><td>other teams see it on Discover Product marked Locked</td><td>✅ ok</td></tr>
<tr><td>other teams cannot choose it when making an order</td><td>✅ ok</td></tr>
<tr><td>8</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to sell a new product<ul><li>lock: under minimum stock 10</li><li>stock 0, as every new product</li></ul></td><td>create product</td><td>marked Locked</td><td><a href="#a-new-product-under-its-minimum-is-not-marked-locked-at-home">❌ error</a></td></tr>
<tr><td rowspan="2" valign="top">9</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:owner</code> <code>selling:admin</code><br>wants to sell a new product<ul><li>lock: under minimum stock 10</li><li>stock 0, as every new product</li></ul></td><td rowspan="2" valign="top">call API <code>ProductService/ProductCreate</code></td><td>other teams cannot order it</td><td>✅ ok</td></tr>
<tr><td>other teams can order it later, once its stock in all warehouses reaches 10</td><td>✅ ok</td></tr>
</table>

## edit

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>10</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to fix a product's details<ul><li><code>Product 1</code></li><li>name changed</li><li>main photo changed</li></ul></td><td>edit product</td><td>the new name and main photo shown in the product list and when choosing a product for a restock, an order or a bundle</td><td>✅ ok</td></tr>
<tr><td>11</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to fix a product's details<ul><li><code>Product 1</code> category changed from <code>Category 1</code> to <code>Category 2</code></li></ul></td><td>call API <code>ProductService/ProductUpdate</code></td><td>listed under <code>Category 2</code></td><td>✅ ok</td></tr>
<tr><td>12</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to fix a product's details<ul><li>team code ABC</li><li><code>Product 1</code> code changed to SHOE-43</li><li><code>Product 1</code> never used</li></ul></td><td>call API <code>ProductService/ProductUpdate</code></td><td>code becomes ABC-SHOE-43</td><td>✅ ok</td></tr>
<tr><td>13</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to fix a product's details<ul><li><code>Product 1</code> code changed</li><li><code>Product 1</code> already in a restock, an order or stock</li></ul></td><td>edit product</td><td>cannot change the code, says it is fixed once used</td><td>✅ ok</td></tr>
<tr><td>14</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to fix a product's details<ul><li><code>Product 1</code> already in a restock, an order or stock</li><li>only the name changed</li></ul></td><td>call API <code>ProductService/ProductUpdate</code></td><td>saved, code unchanged</td><td>✅ ok</td></tr>
<tr><td>15</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to fix a product's details<ul><li><code>Product 1</code> cross markup changed from 12.5% to 15%</li><li>orders already made by <code>Selling 2</code></li></ul></td><td>edit product</td><td>other teams see 15% in Discover Product</td><td>✅ ok</td></tr>
<tr><td>16</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to fix a product's details<ul><li><code>Product 1</code> cross markup changed from 12.5% to 15%</li><li>orders already made by <code>Selling 2</code></li></ul></td><td>call API <code>ProductService/ProductUpdate</code></td><td>orders already made keep 12.5%</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">17</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to fix a product's details<ul><li><code>Product 1</code> lock: open → always locked</li><li>orders already made by <code>Selling 2</code></li></ul></td><td rowspan="2" valign="top">edit product</td><td>other teams see it on Discover Product marked Locked</td><td>✅ ok</td></tr>
<tr><td>other teams cannot choose it when making an order</td><td>✅ ok</td></tr>
<tr><td>18</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to fix a product's details<ul><li><code>Product 1</code> lock: open → always locked</li><li>orders already made by <code>Selling 2</code></li></ul></td><td>call API <code>ProductService/ProductUpdate</code></td><td>their orders already made go on</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">19</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:owner</code> <code>selling:admin</code><br>wants to fix a product's details<ul><li><code>Product 1</code> lock: always locked → open</li></ul></td><td rowspan="2" valign="top">call API <code>ProductService/ProductUpdate</code></td><td>the Locked mark gone on Discover Product</td><td>✅ ok</td></tr>
<tr><td>other teams can choose it again when making an order</td><td>✅ ok</td></tr>
<tr><td>20</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to fix a product's details<ul><li><code>Product 1</code> lock: minimum stock 5 → 10</li><li>total stock in all warehouses 8</li></ul></td><td>edit product</td><td>marked Locked</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">21</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:owner</code> <code>selling:admin</code><br>wants to fix a product's details<ul><li><code>Product 1</code> lock: minimum stock 5 → 10</li><li>total stock in all warehouses 8</li></ul></td><td rowspan="2" valign="top">call API <code>ProductService/ProductUpdate</code></td><td>other teams cannot order it</td><td>✅ ok</td></tr>
<tr><td>the team's own orders still go through</td><td>✅ ok</td></tr>
</table>

## archive and delete

A product in use is archived, never deleted: it leaves the list and the pickers and can come back. Only a product never
used is deleted, and its code is free again.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>22</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to stop using a product<ul><li><code>Product 1</code> still has stock on <code>Rack 1</code></li></ul></td><td>archive product</td><td>gone from the product list, and cannot be chosen for a restock, an order or a bundle</td><td>✅ ok</td></tr>
<tr><td>23</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to stop using a product<ul><li><code>Product 1</code> still has stock on <code>Rack 1</code></li></ul></td><td>archive product</td><td>a warehouse holding it still sees it, labelled archived</td><td>✅ ok</td></tr>
<tr><td>24</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to stop using a product<ul><li><code>Product 1</code> still has stock on <code>Rack 1</code></li></ul></td><td>call API <code>ProductService/ProductArchive</code></td><td>its stock on the rack and its history stay as they are</td><td>✅ ok</td></tr>
<tr><td>25</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to use a product again<ul><li><code>Product 1</code> archived</li></ul></td><td>restore product</td><td>back in the product list and can be chosen again, with the same code</td><td>✅ ok</td></tr>
<tr><td>26</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to remove a product made by mistake<ul><li><code>Product 1</code> never used</li></ul></td><td>delete product</td><td>product deleted</td><td>✅ ok</td></tr>
<tr><td>27</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to remove a product made by mistake<ul><li><code>Product 1</code> never used</li></ul></td><td>call API <code>ProductService/ProductDelete</code></td><td>its code can be used again</td><td>✅ ok</td></tr>
<tr><td>28</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to remove a product made by mistake<ul><li><code>Product 1</code> already in a restock, an order or stock</li></ul></td><td>delete product</td><td>cannot delete, says to archive it instead</td><td>✅ ok</td></tr>
</table>

## Errors

### a-new-product-under-its-minimum-is-not-marked-locked-at-home

| | |
| --- | --- |
| then | `selling:owner` · `selling:admin` wants to sell a new product (lock: under minimum stock 10 · stock 0, as every new product) · create product · marked Locked |
| expected | the team's own product list row and the product's page show the **Locked** badge beside *Min 10 pcs* — the product is locked: other teams' orders are refused and their Discover Product says *Locked · Min 10 pcs* ([exactly-the-reserve-stays-open](../../business/product/context_decision.md#exactly-the-reserve-stays-open) names that badge on the product list and the product's page) |
| actual | both own screens show *Min 10 pcs* with no Locked badge while the stock is 0; the badge appears only once a first unit lands (at 6 of 10 it shows). Other teams' Discover Product does mark it Locked |
| cause | `lockedByMinimumNow` answers *unknown* when it gets no total ([ProductLock.tsx](../../../frontend/src/features/products/ProductLock.tsx#L71)), and the own screens take the total from OwnerStockByIds, which has no row for a product that never had a batch — so stock 0 reads as unknown, not 0 |
| seen | the e2e run for owner and admin (2026-11-29, [20261129-130046-acceptance-create-product.md](../../../e2e_report/tester/20261129-130046-acceptance-create-product.md)) |
| check | `selling:owner create product (lock: under minimum stock 10 · stock 0, as every new product) — its own product list and page at stock 0` in [product_selling_wants_to_create_with_a_lock.spec.ts](../../../frontend/e2e/product_selling_wants_to_create_with_a_lock.spec.ts), marked `test.fail` until this is fixed |
