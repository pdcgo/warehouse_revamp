# Acceptance — inventory / transaction

Every stock movement is one inventory transaction — a restock received, an order picked, a return, a sample, a transfer
out or in, a move, an adjustment, a broken, lost or found unit, a price correction — written to the batch ledger and the
rack ledger, and undone by a reversing entry, never deleted. A transaction has no action of its own: each is tested in
the feature that causes it. This file checks that the record reads right, on the warehouse's product page
(`/inventories/products/:id`): **Stock History** — every movement of the product here — and **Placement History** — the
put-aways and the moves between racks. Business: [transaction.md](../../business/inventory/transaction.md) · rules:
[guide.md](../guide.md)

## seed

Every given starts from this, in teams of their own. A product's stock, price and batch are the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `team: Warehouse 2`
- `product: Product 1` · `Selling 1`
- `rack: Rack 1` · `Warehouse 1`
- `rack: Rack 2` · `Warehouse 1`

## history

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">1</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to know what happened to a product's stock<ul><li><code>Product 1</code> 10 received onto <code>Rack 1</code> by a restock</li><li>2 picked for an order</li><li>5 moved from <code>Rack 1</code> to <code>Rack 2</code></li><li>1 taken from <code>Rack 2</code> as a sample</li></ul></td><td rowspan="2" valign="top">open stock history</td><td>every movement listed, newest first, with its kind: received, picked, moved, sample</td><td>✅ ok</td></tr>
<tr><td>each with its units, the stock after, who did it, its batch and its rack</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to know what happened to a product's stock<ul><li><code>Product 1</code> 10 on <code>Rack 1</code></li><li>3 taken for an order</li><li>the order then cancelled</li></ul></td><td>open stock history</td><td>the cancelled order's units shown coming back, as a cancel</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">3</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to know what happened to a product's stock<ul><li><code>Product 1</code> 10 on <code>Rack 1</code></li><li>1 damaged by adjust</li><li>1 found report approved</li></ul></td><td rowspan="2" valign="top">open stock history</td><td>the damaged unit shown as broken</td><td>⬜ untested</td></tr>
<tr><td>the found unit shown as found</td><td>⬜ untested</td></tr>
<tr><td>4</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to know what happened to a product's stock<ul><li><code>Product 1</code> 10 on <code>Rack 1</code>, its batch at Rp 10.000</li><li>3 transferred out to <code>Warehouse 2</code></li><li>2 transferred in from <code>Warehouse 2</code></li><li>2 returned by a buyer</li><li>recounted 1 short</li><li>price corrected to Rp 11.000</li></ul></td><td>open stock history</td><td>each shown with its own kind: transferred out, transferred in, returned, counted, price corrected</td><td>⬜ untested</td></tr>
<tr><td>5</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to know what happened to a product's stock<ul><li><code>Product 1</code> in batch #12 and batch #13</li><li>filter batch: <code>batch #12</code></li></ul></td><td>filter stock history</td><td>only batch #12's movements</td><td>⬜ untested</td></tr>
<tr><td rowspan="3" valign="top">6</td><td rowspan="3" valign="top"><code>e2e</code></td><td rowspan="3" valign="top"><code>warehouse:owner</code><br>wants to know what happened to a product's stock<ul><li>10 <code>Product 1</code> received onto <code>Rack 1</code></li><li>10 moved from <code>Rack 1</code> to <code>Rack 2</code></li><li>2 picked from <code>Rack 2</code> for an order</li></ul></td><td rowspan="3" valign="top">open placement history</td><td>a row: received onto <code>Rack 1</code>, +10, with who and when</td><td>✅ ok</td></tr>
<tr><td>a row: moved from <code>Rack 1</code> to <code>Rack 2</code>, 10, with who and when</td><td>✅ ok</td></tr>
<tr><td>the 2 picked from <code>Rack 2</code> not listed here, only in stock history</td><td>✅ ok</td></tr>
<tr><td>7</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to know what happened to a product's stock<ul><li><code>Product 1</code> moved on <code>Rack 1</code> and on <code>Rack 2</code></li><li>filter rack: <code>Rack 2</code></li></ul></td><td>filter placement history</td><td>only <code>Rack 2</code>'s movements</td><td>⬜ untested</td></tr>
</table>
