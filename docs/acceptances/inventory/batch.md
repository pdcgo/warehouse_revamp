# Acceptance — inventory / batch

A batch is one product's units that came in together at one price — one per product in each accepted restock, and
made by a return or a transfer too. The **Batch** screens (`/inventories/batches`, `/inventories/batches/:id`) are the
warehouse's, staff included: the list with what is left, its value and when it expires, and one batch with its
lifecycle, where it was put away and its history. A batch with nothing left keeps its row, marked *depleted* (*Habis* on
the Indonesian screen). The selling team sees its own batches on the product page, and its
owner and admin correct a batch's price there with a reason. *Adjust* on a batch is Stock Adjust —
[adjustment](adjustment.md). Business: [batch.md](../../business/inventory/batch.md) · rules: [guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own: `Selling 1`'s goods sit in `Warehouse 1`. Every batch, its
stock and its price are the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Selling 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `team: Warehouse 2`
- `user: User 1` · `Warehouse 1` · `role:admin`
- `product: Product 1` · `Selling 1`
- `rack: Rack 1` · `Warehouse 1`
- `rack: Rack 2` · `Warehouse 1`
- `rack: Rack 3` · `Warehouse 1`

## batches

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="3" valign="top">1</td><td rowspan="3" valign="top"><code>e2e</code></td><td rowspan="3" valign="top"><code>warehouse:owner</code><br>wants to find a batch<ul><li>restock of <code>Product 1</code> accepted today: 10 units at Rp 10.000</li><li>expires 27 Nov</li></ul></td><td rowspan="3" valign="top">open menu <code>Inventories ▸ Batches</code></td><td>batch listed with the restock it came from</td><td>✅ ok</td></tr>
<tr><td>ready 10 · Rp 10.000 a pc · ready value Rp 100.000</td><td>✅ ok</td></tr>
<tr><td>expires 27 Nov, with the days left</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to find a batch<ul><li>a batch of <code>Product 1</code> with nothing left</li></ul></td><td>open menu <code>Inventories ▸ Batches</code></td><td>"depleted" on its row</td><td>⬜ untested</td></tr>
<tr><td>3</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to find a batch<ul><li>2 batches of <code>Product 1</code> expire within 30 days: in 10 and 25 days</li><li>1 batch expires in 60 days</li><li>1 batch with no expiry</li></ul></td><td>call API <code>InventoryService/BatchList</code></td><td>2 batches counted as expiring within 30 days</td><td>⬜ untested</td></tr>
<tr><td>4</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to find a batch<ul><li><code>Product 1</code> 10 accepted: 6 on <code>Rack 1</code> and 4 on <code>Rack 2</code></li></ul></td><td>call API <code>InventoryService/BatchList</code></td><td>both racks on its row</td><td>⬜ untested</td></tr>
<tr><td>5</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to find a batch<ul><li>batches of <code>Selling 1</code> and <code>Selling 2</code></li><li>filter team: <code>Selling 1</code></li></ul></td><td>call API <code>InventoryService/BatchList</code></td><td>only <code>Selling 1</code>'s batches</td><td>⬜ untested</td></tr>
<tr><td>6</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to find a batch<ul><li>filter expiry: <code>expiring soon</code></li></ul></td><td>call API <code>InventoryService/BatchList</code></td><td>only batches expiring within 30 days</td><td>⬜ untested</td></tr>
<tr><td>7</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to find a batch<ul><li>filter arrived: <code>1–7 Nov</code></li></ul></td><td>call API <code>InventoryService/BatchList</code></td><td>only batches arrived that week</td><td>⬜ untested</td></tr>
</table>

## batch

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>8</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to see a batch<ul><li><code>Product 1</code> arrived 10</li><li>2 broken</li><li>1 lost</li><li>7 ready</li></ul></td><td>open batch</td><td>arrived 10 = broken 2 + lost 1 + used 0 + ready 7</td><td>✅ ok</td></tr>
<tr><td>9</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to see a batch<ul><li><code>Product 1</code> put away 6 on <code>Rack 1</code> and 4 on <code>Rack 2</code> when accepted</li><li>later all moved to <code>Rack 3</code></li></ul></td><td>call API <code>InventoryService/BatchPlacementList</code></td><td>put away at accept still shows <code>Rack 1</code> 6 and <code>Rack 2</code> 4, not <code>Rack 3</code></td><td>⬜ untested</td></tr>
<tr><td>10</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to see a batch<ul><li><code>Product 1</code> from a restock</li><li>accepted by <code>User 1</code></li></ul></td><td>call API <code>InventoryService/BatchDetail</code></td><td>from the restock, accepted by <code>User 1</code></td><td>⬜ untested</td></tr>
<tr><td>11</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to see a batch<ul><li><code>Product 1</code> 10 arrived</li><li>3 sold</li><li>1 lost at an opname</li></ul></td><td>call API <code>InventoryService/StockHistory</code></td><td>each in its history with the change and ready after</td><td>⬜ untested</td></tr>
<tr><td>12</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to see a batch<ul><li>batch of <code>Product 1</code> made by a return</li></ul></td><td>call API <code>InventoryService/BatchDetail</code></td><td>from a return</td><td>⬜ untested</td></tr>
</table>

## correct price

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>13</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to correct a batch's price<ul><li><code>Product 1</code> 7 ready at Rp 10.000</li><li>new price Rp 11.000</li><li>reason</li></ul></td><td>correct batch price</td><td>unit cost Rp 11.000</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">14</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:owner</code> <code>selling:admin</code><br>wants to correct a batch's price<ul><li><code>Product 1</code> 7 ready at Rp 10.000</li><li>new price Rp 11.000</li><li>reason</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryService/BatchRevalue</code></td><td>ready value up by Rp 7.000</td><td>⬜ untested</td></tr>
<tr><td>correction in the batch's history with its reason</td><td>⬜ untested</td></tr>
<tr><td>15</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to correct a batch's price<ul><li><code>Product 1</code> 7 ready at Rp 10.000</li><li>new price Rp 11.000</li><li>no reason</li></ul></td><td>correct batch price</td><td>cannot correct</td><td>⬜ untested</td></tr>
<tr><td>16</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to correct a batch's price<ul><li>batch of <code>Product 1</code> with nothing left</li></ul></td><td>correct batch price</td><td>cannot correct</td><td>⬜ untested</td></tr>
<tr><td>17</td><td><code>e2e</code></td><td><code>selling:cs</code><br>wants to correct a batch's price<ul><li><code>Product 1</code> 7 ready at Rp 10.000</li><li>on the product page's Batch tab</li></ul></td><td>correct batch price</td><td>cannot correct price</td><td>✅ ok</td></tr>
<tr><td>18</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to correct a batch's price<ul><li><code>Product 1</code> 7 ready at Rp 10.000</li><li>on the batch page</li></ul></td><td>correct batch price</td><td>cannot correct price</td><td>✅ ok</td></tr>
<tr><td>19</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to see its batches<ul><li><code>Product 1</code> at <code>Warehouse 1</code>: 6 at Rp 12.000, 4 ready</li><li><code>Product 1</code> at <code>Warehouse 2</code>: 5 at Rp 15.000</li></ul></td><td>open product</td><td>each batch with its warehouse, ready and cost</td><td>✅ ok</td></tr>
</table>
