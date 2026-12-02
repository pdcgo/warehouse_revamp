# Acceptance — inventory / adjustment

**Adjust Stock** corrects one product's stock outside a stock opname, from the warehouse's product page or a batch's
page, by the warehouse owner or admin only. A **recount** sets one rack to the counted figure; **damaged** and **lost**
take units out of a named batch. A shortfall, a damaged and a lost unit are the warehouse's loss: it owes the selling
team for them. A found is not posted here — it is sent for approval ([opname's found](opname.md#found)). Business:
[adjustment_decision.md](../../business/inventory/adjustment_decision.md) ·
[opname decisions](../../business/inventory/opname_decision.md#an-adjustment-writes-the-same-problem-row) · rules:
[guide.md](../guide.md)

## seed

Every given starts from this, in teams of their own. A product's stock, price and batch are the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `product: Product 1` · `Selling 1`
- `rack: Rack 1` · `Warehouse 1`

## adjust

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>1</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to correct the stock on a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system</li><li>counted 5</li></ul></td><td>adjust recount</td><td>no stock or debt changes</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to correct the stock on a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system</li><li>counted 5</li></ul></td><td>adjust recount</td><td>last stock-take of <code>Product 1</code> shows today</td><td>⬜ untested</td></tr>
<tr><td rowspan="3" valign="top">3</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to correct the stock on a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system: 1 in an older batch at Rp 10.000, 4 in batch #12 at Rp 12.000</li><li>counted 3</li></ul></td><td rowspan="3" valign="top">call API <code>InventoryService/StockAdjust</code></td><td>ready stock of <code>Product 1</code> on <code>Rack 1</code> decreases by 2</td><td>⬜ untested</td></tr>
<tr><td>taken from <code>Product 1</code>'s oldest batches first</td><td>⬜ untested</td></tr>
<tr><td>recorded in lost stock analytic metric</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">4</td><td rowspan="2" valign="top"><code>integration</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to correct the stock on a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system: 1 in an older batch at Rp 10.000, 4 in batch #12 at Rp 12.000</li><li>counted 3</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryService/StockAdjust</code></td><td>the warehouse owes the selling team for the 2 units</td><td>⬜ untested</td></tr>
<tr><td>stock loss on the warehouse's daily statement</td><td>⬜ untested</td></tr>
<tr><td rowspan="3" valign="top">5</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to correct the stock on a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system: 1 in an older batch at Rp 10.000, 4 in batch #12 at Rp 12.000</li><li>counted 7</li></ul></td><td rowspan="3" valign="top">call API <code>InventoryService/StockAdjust</code></td><td>ready stock of <code>Product 1</code> on <code>Rack 1</code> increases by 2</td><td>⬜ untested</td></tr>
<tr><td>a new batch at <code>Product 1</code>'s newest price here</td><td>⬜ untested</td></tr>
<tr><td>no debt between the warehouse and the selling team changes</td><td>⬜ untested</td></tr>
<tr><td>6</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to correct the stock on a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system: 1 in an older batch at Rp 10.000, 4 in batch #12 at Rp 12.000</li><li>1 damaged from batch #12</li><li>note</li></ul></td><td>adjust damaged</td><td>ready stock of <code>Product 1</code> decreases by 1, from batch #12</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">7</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to correct the stock on a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system: 1 in an older batch at Rp 10.000, 4 in batch #12 at Rp 12.000</li><li>1 damaged from batch #12</li><li>note</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryService/StockAdjust</code></td><td>broken 1 recorded at batch #12's price</td><td>⬜ untested</td></tr>
<tr><td>not counted in lost stock</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">8</td><td rowspan="2" valign="top"><code>integration</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to correct the stock on a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system: 1 in an older batch at Rp 10.000, 4 in batch #12 at Rp 12.000</li><li>1 damaged from batch #12</li><li>note</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryService/StockAdjust</code></td><td>the warehouse owes the selling team for it</td><td>⬜ untested</td></tr>
<tr><td>stock loss on the warehouse's daily statement</td><td>⬜ untested</td></tr>
<tr><td>9</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to correct the stock on a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system: 1 in an older batch at Rp 10.000, 4 in batch #12 at Rp 12.000</li><li>1 lost from batch #12</li><li>note</li></ul></td><td>adjust lost</td><td>ready stock of <code>Product 1</code> decreases by 1, from batch #12</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">10</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to correct the stock on a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system: 1 in an older batch at Rp 10.000, 4 in batch #12 at Rp 12.000</li><li>1 lost from batch #12</li><li>note</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryService/StockAdjust</code></td><td>lost 1 recorded at batch #12's price</td><td>⬜ untested</td></tr>
<tr><td>recorded in lost stock analytic metric</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">11</td><td rowspan="2" valign="top"><code>integration</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to correct the stock on a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system: 1 in an older batch at Rp 10.000, 4 in batch #12 at Rp 12.000</li><li>1 lost from batch #12</li><li>note</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryService/StockAdjust</code></td><td>the warehouse owes the selling team for it</td><td>⬜ untested</td></tr>
<tr><td>stock loss on the warehouse's daily statement</td><td>⬜ untested</td></tr>
</table>
