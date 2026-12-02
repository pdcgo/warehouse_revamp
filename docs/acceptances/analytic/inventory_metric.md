# Acceptance — analytic / inventory_metric

The five inventory metrics on **Analitik**, all in units — *Restok* (ordered on the day it is raised or edited and taken
back if cancelled, lost on the way, good units accepted, broken at the door, missing, and the courier's COD),
*Transfer* (sent, received, in transit), *Stok retur* (back on the shelf, broken, never came back), *Stok siap* (ready
at the period's edge) and *Stok hilang* (written off). A rupiah value beside a count is the seller's money and is
not shown to a warehouse, except ready and lost stock and the COD it paid. Rules: [guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own; `Selling 1` holds the product, `Warehouse 1` keeps its stock.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `product: Product 1` · `Selling 1`

## statistics

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="3" valign="top">1</td><td rowspan="3" valign="top"><code>e2e</code></td><td rowspan="3" valign="top"><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: restock</b></li><li>restock accepted today</li><li>8 good</li><li>1 broken</li><li>1 missing</li><li><code>Product 1</code> Rp 10.000 a unit</li></ul></td><td rowspan="3" valign="top">add analytic metric</td><td>accepted 8 with its value</td><td>✅ ok</td></tr>
<tr><td>broken 1</td><td>✅ ok</td></tr>
<tr><td>missing 1</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: restock</b></li><li>restock accepted today</li><li>8 good</li><li>1 broken</li><li>1 missing</li></ul></td><td>add analytic metric</td><td>value column not shown</td><td>✅ ok</td></tr>
<tr><td>3</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: transfer</b></li><li>5 units sent</li><li>3 received</li><li>2 in transit</li></ul></td><td>call API <code>InventoryAnalyticService/MetricData</code></td><td>sent 5, received 3, in transit 2</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">4</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: returned stock</b></li><li>return of 3 units</li><li>2 back on the shelf</li><li>1 broken</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryAnalyticService/MetricData</code></td><td>back 2</td><td>✅ ok</td></tr>
<tr><td>broken 1</td><td>✅ ok</td></tr>
<tr><td>5</td><td><code>unittest</code></td><td><code>selling:all</code> <code>warehouse:all</code><br>wants to see statistics<ul><li><b>group: warehouse</b></li><li>add <b>type: ready stock</b></li><li>20 units ready</li><li><code>Product 1</code> Rp 10.000 a unit</li></ul></td><td>call API <code>InventoryAnalyticService/MetricData</code></td><td>20 units ready with their value</td><td>✅ ok</td></tr>
<tr><td>6</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: lost stock</b></li><li>opname finds 2 units lost today</li><li><code>Product 1</code> Rp 10.000 a unit</li></ul></td><td>call API <code>InventoryAnalyticService/MetricData</code></td><td>lost 2 with their value</td><td>✅ ok</td></tr>
<tr><td>7</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: lost stock</b></li><li>1 unit adjusted as lost today</li><li><code>Product 1</code> Rp 10.000 a unit</li></ul></td><td>call API <code>InventoryAnalyticService/MetricData</code></td><td>lost 1 with its value</td><td>✅ ok</td></tr>
<tr><td>8</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: lost stock</b></li><li>2 units lost yesterday</li><li>1 found today</li></ul></td><td>call API <code>InventoryAnalyticService/MetricData</code></td><td>yesterday still shows lost 2</td><td>✅ ok</td></tr>
<tr><td>9</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: restock</b></li><li>restock of 10 units created today</li><li><code>Product 1</code> Rp 10.000 a unit</li></ul></td><td>call API <code>InventoryAnalyticService/MetricData</code></td><td>ordered 10 with its value</td><td>✅ ok</td></tr>
<tr><td>10</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: restock</b></li><li>2 units removed from a restock today</li><li><code>Product 1</code> Rp 10.000 a unit</li></ul></td><td>call API <code>InventoryAnalyticService/MetricData</code></td><td>ordered −2 with its value</td><td>✅ ok</td></tr>
<tr><td>11</td><td><code>unittest</code></td><td><code>selling:all</code> <code>warehouse:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: restock</b></li><li>restock with COD Rp 15.000 accepted today</li></ul></td><td>call API <code>InventoryAnalyticService/MetricData</code></td><td>COD Rp 15.000</td><td>✅ ok</td></tr>
<tr><td>12</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: restock</b></li><li>restock of 10 units marked lost today</li><li><code>Product 1</code> Rp 10.000 a unit</li></ul></td><td>call API <code>InventoryAnalyticService/MetricData</code></td><td>lost 10 with its value</td><td>✅ ok</td></tr>
<tr><td>13</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: restock</b></li><li>restock of 10 units cancelled today</li><li><code>Product 1</code> Rp 10.000 a unit</li></ul></td><td>call API <code>InventoryAnalyticService/MetricData</code></td><td>ordered −10 with its value</td><td>✅ ok</td></tr>
<tr><td>14</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: restock</b></li><li>lost restock of 10 units arrives today</li><li><code>Product 1</code> Rp 10.000 a unit</li></ul></td><td>call API <code>InventoryAnalyticService/MetricData</code></td><td>lost −10 with its value</td><td>✅ ok</td></tr>
<tr><td>15</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: restock</b></li><li>restock of 10 units created today</li></ul></td><td>add analytic metric</td><td>ordered 10, value not shown</td><td>✅ ok</td></tr>
</table>
