# Acceptance — analytic / asset_metric

The **Assets** category on **Analitik** — two metrics, [Ready Stock](#ready-stock) and **Ongoing Stock**: a selling team's stock on the way, as
*ongoing transaction count*, *ongoing count* (units) and *ongoing amount*, each the position at the period's end, never
summed. On the way: a restock from create until accepted, cancelled or lost (arrived still counts), a warehouse transfer
from create until accepted, cancelled or lost, and a return from the order's *return* mark until the return warehouse
accepts it. Grouped by team (the seller), supplier, product, warehouse (where the stock heads) or daily, weekly, monthly,
yearly. Read by every member; a warehouse gets the counts, not the amount. Business:
[rpc_provide_decision.md](../../business/analytic/rpc_provide_decision.md#analytic-gains-an-assets-category) · rules: [guide.md](../guide.md)

## seed

Every given starts from this.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1`
- `team: Selling 2` · `role:owner`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `team: Warehouse 2` · `role:owner`
- `supplier: Supplier 1` · `supplier: Supplier 2`
- `product: Product 1` · `product: Product 2` · Rp 10.000 a unit
- nothing on the way, unless the given says so

## statistics

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="3" valign="top">1</td><td rowspan="3" valign="top"><code>e2e</code></td><td rowspan="3" valign="top"><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: ongoing stock</b></li><li>restock of 10 <code>Product 1</code> from <code>Supplier 1</code> into <code>Warehouse 1</code>, ongoing</li></ul></td><td rowspan="3" valign="top">add analytic metric</td><td>ongoing transaction count 1</td><td>⬜ untested</td></tr>
<tr><td>ongoing count 10</td><td>⬜ untested</td></tr>
<tr><td>ongoing amount Rp 100.000</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">2</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: ongoing stock</b></li><li>restock of 10 <code>Product 1</code> made yesterday</li><li>accepted today</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryAnalyticService/MetricData</code></td><td>yesterday's ongoing count 10</td><td>✅ ok</td></tr>
<tr><td>today's ongoing count 0</td><td>✅ ok</td></tr>
<tr><td>3</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: ongoing stock</b></li><li>restock of 10 <code>Product 1</code> arrived today, not yet accepted</li></ul></td><td>call API <code>InventoryAnalyticService/MetricData</code></td><td>today's ongoing count 10</td><td>✅ ok</td></tr>
<tr><td>4</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: ongoing stock</b></li><li>restock of 10 <code>Product 1</code> cancelled today</li></ul></td><td>call API <code>InventoryAnalyticService/MetricData</code></td><td>today's ongoing count 0</td><td>✅ ok</td></tr>
<tr><td>5</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: ongoing stock</b></li><li>restock of 10 <code>Product 1</code> lost today</li></ul></td><td>call API <code>InventoryAnalyticService/MetricData</code></td><td>today's ongoing count 0</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">6</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: ongoing stock</b></li><li>transfer of 5 <code>Product 1</code> from <code>Warehouse 1</code> to <code>Warehouse 2</code>, not yet accepted</li></ul></td><td rowspan="3" valign="top">call API <code>InventoryAnalyticService/MetricData</code></td><td>ongoing transaction count 1</td><td>✅ ok</td></tr>
<tr><td>ongoing count 5</td><td>✅ ok</td></tr>
<tr><td>ongoing amount Rp 50.000</td><td>✅ ok</td></tr>
<tr><td>7</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: ongoing stock</b></li><li>transfer of 5 <code>Product 1</code> made yesterday</li><li>accepted at <code>Warehouse 2</code> today</li></ul></td><td>call API <code>InventoryAnalyticService/MetricData</code></td><td>today's ongoing count 0</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">8</td><td rowspan="3" valign="top"><code>integration</code></td><td rowspan="3" valign="top"><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: ongoing stock</b></li><li>order from <code>Shop 1</code> with 2 <code>Product 1</code> taken from a Rp 10.000 batch</li><li>marked <b>return</b> today</li></ul></td><td rowspan="3" valign="top">call API <code>OrderService/OrderStatusChange</code></td><td>ongoing transaction count 1</td><td>✅ ok</td></tr>
<tr><td>ongoing count 2</td><td>✅ ok</td></tr>
<tr><td>ongoing amount Rp 20.000</td><td>✅ ok</td></tr>
<tr><td>9</td><td><code>integration</code></td><td><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: ongoing stock</b></li><li>order with 2 <code>Product 1</code> marked <b>return</b> yesterday</li><li>return accepted at <code>Warehouse 1</code> today</li></ul></td><td>call API <code>OrderService/OrderReturnAccept</code></td><td>today's ongoing count 0</td><td>✅ ok</td></tr>
<tr><td>10</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: ongoing stock</b></li><li>one restock, one transfer and one return ongoing</li></ul></td><td>call API <code>InventoryAnalyticService/MetricData</code></td><td>ongoing transaction count 3</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">11</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to see statistics<ul><li><b>group: monthly</b></li><li>add <b>type: ongoing stock</b></li><li>restock of 10 <code>Product 1</code> ongoing at November's end</li><li>accepted on 5 December</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryAnalyticService/MetricData</code></td><td>November's ongoing count 10</td><td>✅ ok</td></tr>
<tr><td>December's ongoing count 0, never a sum of its days</td><td>✅ ok</td></tr>
<tr><td>12</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: weekly</b></li><li>add <b>type: ongoing stock</b></li><li>restock of 10 <code>Product 1</code> made on a Wednesday</li><li>accepted the next Tuesday</li></ul></td><td>call API <code>InventoryAnalyticService/MetricData</code></td><td>that week's ongoing count 10, what is on the way at its Sunday's end</td><td>✅ ok</td></tr>
<tr><td>13</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: yearly</b></li><li>add <b>type: ongoing stock</b></li><li>restock of 10 <code>Product 1</code> made this year, ongoing</li></ul></td><td>call API <code>InventoryAnalyticService/MetricData</code></td><td>this year's ongoing count 10, what is on the way today</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">14</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to see statistics<ul><li><b>group: product</b></li><li>add <b>type: ongoing stock</b></li><li>one restock of 10 <code>Product 1</code> and 5 <code>Product 2</code>, ongoing</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryAnalyticService/MetricData</code></td><td><code>Product 1</code> row: ongoing transaction count 1, ongoing count 10</td><td>✅ ok</td></tr>
<tr><td><code>Product 2</code> row: ongoing transaction count 1, ongoing count 5</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">15</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to see statistics<ul><li><b>group: supplier</b></li><li>add <b>type: ongoing stock</b></li><li>restock of 10 <code>Product 1</code> from <code>Supplier 1</code>, ongoing</li><li>return of 2 <code>Product 2</code> from a <code>Supplier 2</code> batch, ongoing</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryAnalyticService/MetricData</code></td><td><code>Supplier 1</code> row: ongoing count 10</td><td>✅ ok</td></tr>
<tr><td><code>Supplier 2</code> row: ongoing count 2</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">16</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to see statistics<ul><li><b>group: team</b></li><li>add <b>type: ongoing stock</b></li><li>restock of 10 <code>Product 1</code> by <code>Selling 1</code> into <code>Warehouse 1</code>, ongoing</li><li>restock of 5 <code>Product 1</code> by <code>Selling 2</code> into <code>Warehouse 1</code>, ongoing</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryAnalyticService/MetricData</code></td><td><code>Selling 1</code> row: ongoing count 10</td><td>✅ ok</td></tr>
<tr><td><code>Selling 2</code> row: ongoing count 5</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">17</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to see statistics<ul><li><b>group: warehouse</b></li><li>add <b>type: ongoing stock</b></li><li>restock of 10 <code>Product 1</code> into <code>Warehouse 1</code>, ongoing</li><li>transfer of 5 <code>Product 1</code> from <code>Warehouse 1</code> to <code>Warehouse 2</code>, ongoing</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryAnalyticService/MetricData</code></td><td><code>Warehouse 1</code> row: ongoing count 10</td><td>✅ ok</td></tr>
<tr><td><code>Warehouse 2</code> row: ongoing count 5, the warehouse it heads to</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">18</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: ongoing stock</b></li><li>restock of 10 <code>Product 1</code> by <code>Selling 1</code> into <code>Warehouse 1</code>, ongoing</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryAnalyticService/MetricData</code></td><td>ongoing count 10</td><td>✅ ok</td></tr>
<tr><td>ongoing amount not given</td><td>✅ ok</td></tr>
<tr><td>19</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: ongoing stock</b></li></ul></td><td>add analytic metric</td><td>no ongoing amount column</td><td>⬜ untested</td></tr>
</table>

## ready stock

Ready Stock moved here from Inventory (its earlier givens stay in [inventory_metric.md](inventory_metric.md)):
*ready count* and *ready amount*, the position at the period's end, and *change count* and *change amount*, the
end minus the start, which add up over days. A warehouse reads both amounts. Business:
[rpc_provide_decision.md](../../business/analytic/rpc_provide_decision.md#ready-stock-moves-to-assets-with-its-change)

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="4" valign="top">20</td><td rowspan="4" valign="top"><code>e2e</code></td><td rowspan="4" valign="top"><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: ready stock</b></li><li>20 <code>Product 1</code> ready at yesterday's end</li><li>restock of 10 <code>Product 1</code> accepted today</li></ul></td><td rowspan="4" valign="top">add analytic metric</td><td>ready count 30</td><td>⬜ untested</td></tr>
<tr><td>ready amount Rp 300.000</td><td>⬜ untested</td></tr>
<tr><td>change count +10</td><td>⬜ untested</td></tr>
<tr><td>change amount +Rp 100.000</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">21</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code> <code>warehouse:all</code><br>wants to see statistics<ul><li><b>group: monthly</b></li><li>add <b>type: ready stock</b></li><li>20 <code>Product 1</code> ready at November's end</li><li>10 accepted and 5 sold in December</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryAnalyticService/MetricData</code></td><td>December's ready count 25</td><td>⬜ untested</td></tr>
<tr><td>December's change count +5, the sum of its days' changes</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">22</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: ready stock</b></li><li>20 <code>Product 1</code> ready</li><li>revalued from Rp 10.000 to Rp 12.000 a unit today</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryAnalyticService/MetricData</code></td><td>change count 0</td><td>⬜ untested</td></tr>
<tr><td>change amount +Rp 40.000</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">23</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: ready stock</b></li><li>restock of 10 <code>Product 1</code> by <code>Selling 1</code> accepted into <code>Warehouse 1</code> today</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryAnalyticService/MetricData</code></td><td>change count +10</td><td>⬜ untested</td></tr>
<tr><td>change amount +Rp 100.000 given</td><td>⬜ untested</td></tr>
<tr><td>24</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: warehouse</b></li><li>add <b>type: ready stock</b></li><li>20 <code>Product 1</code> ready at <code>Warehouse 1</code></li><li>transfer of 5 <code>Product 1</code> from <code>Warehouse 1</code> to <code>Warehouse 2</code> made today</li></ul></td><td>call API <code>InventoryAnalyticService/MetricData</code></td><td><code>Warehouse 1</code> row: change count −5, the 5 now in Ongoing Stock</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">25</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to see statistics<ul><li><b>group: product</b></li><li>add <b>type: ready stock</b></li><li>10 <code>Product 1</code> and 5 <code>Product 2</code> accepted today</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryAnalyticService/MetricData</code></td><td><code>Product 1</code> row: change count +10</td><td>⬜ untested</td></tr>
<tr><td><code>Product 2</code> row: change count +5</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">26</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li></ul></td><td rowspan="2" valign="top">add analytic metric</td><td><b>Assets</b> lists <b>Ready Stock</b> first, then <b>Ongoing Stock</b></td><td>⬜ untested</td></tr>
<tr><td><b>Inventory</b> no longer lists Ready stock</td><td>⬜ untested</td></tr>
<tr><td>27</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to see statistics<ul><li>a saved Analitik link carrying Ready stock</li></ul></td><td>open the link</td><td>it opens with Ready Stock, now under <b>Assets</b></td><td>⬜ untested</td></tr>
</table>
