# Acceptance — analytic / order_metric

The five order metrics on **Analitik** — orders created, cancelled, returns created, returns arrived, orders lost — each a
count, the orders' total cost and their marketplace total. A warehouse reads the count, never the seller's money. Beside
them *Order status moves*: one count per status an order moved to (confirmed, back to pending, picked, handed over,
shipped, problem, completed, disputes resolved — a resolved dispute counts in completed too), each on the day it moved, counts only, so a warehouse
reads all of it.
Business: [order_statistic_metric.md](../../business/order/order_statistic_metric.md) · rules: [guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own; `Selling 1` ships from `Warehouse 1`.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`

## statistics

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="3" valign="top">1</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: orders created</b></li><li>1 order today</li><li>total cost Rp 80.000</li><li>MP Rp 120.000</li></ul></td><td rowspan="3" valign="top">call API <code>OrderAnalyticService/MetricData</code></td><td>orders created 1 on today's row</td><td>✅ ok</td></tr>
<tr><td>total created Rp 80.000</td><td>✅ ok</td></tr>
<tr><td>MP total Rp 120.000</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: orders cancelled</b></li><li>1 order cancelled today</li><li>total cost Rp 80.000</li><li>MP Rp 120.000</li></ul></td><td>call API <code>OrderAnalyticService/MetricData</code></td><td>orders cancelled 1 with its totals</td><td>✅ ok</td></tr>
<tr><td>3</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: returns created</b></li><li>1 return made today</li><li>total cost Rp 80.000</li><li>MP Rp 120.000</li></ul></td><td>call API <code>OrderAnalyticService/MetricData</code></td><td>returns created 1 with its totals</td><td>✅ ok</td></tr>
<tr><td>4</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: returns arrived</b></li><li>1 return arrived today</li><li>total cost Rp 80.000</li><li>MP Rp 120.000</li></ul></td><td>call API <code>OrderAnalyticService/MetricData</code></td><td>returns arrived 1 with its totals</td><td>✅ ok</td></tr>
<tr><td>5</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: orders lost</b></li><li>1 order marked lost today</li><li>total cost Rp 80.000</li><li>MP Rp 120.000</li></ul></td><td>call API <code>OrderAnalyticService/MetricData</code></td><td>orders lost 1 with its totals</td><td>✅ ok</td></tr>
<tr><td>6</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: orders created</b></li><li>1 order at <code>Warehouse 1</code></li></ul></td><td>add analytic metric</td><td>totals not shown</td><td>✅ ok</td></tr>
<tr><td>7</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: orders created</b></li><li>1 order at <code>Warehouse 1</code></li></ul></td><td>call API <code>OrderAnalyticService/MetricData</code></td><td>orders created 1</td><td>✅ ok</td></tr>
<tr><td>8</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: order status moves</b></li><li>1 order confirmed today</li></ul></td><td>add analytic metric</td><td>confirmed 1 on today's row</td><td>✅ ok</td></tr>
<tr><td>9</td><td><code>unittest</code></td><td><code>selling:all</code> <code>warehouse:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: order status moves</b></li><li>1 order handed back to pending today</li></ul></td><td>call API <code>OrderAnalyticService/MetricData</code></td><td>back to pending 1</td><td>✅ ok</td></tr>
<tr><td>10</td><td><code>unittest</code></td><td><code>selling:all</code> <code>warehouse:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: order status moves</b></li><li>1 order picked today</li></ul></td><td>call API <code>OrderAnalyticService/MetricData</code></td><td>picked 1</td><td>⬜ untested</td></tr>
<tr><td>11</td><td><code>unittest</code></td><td><code>selling:all</code> <code>warehouse:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: order status moves</b></li><li>1 order handed over today</li></ul></td><td>call API <code>OrderAnalyticService/MetricData</code></td><td>handed over 1</td><td>✅ ok</td></tr>
<tr><td>12</td><td><code>unittest</code></td><td><code>selling:all</code> <code>warehouse:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: order status moves</b></li><li>1 order marked shipped today</li></ul></td><td>call API <code>OrderAnalyticService/MetricData</code></td><td>shipped 1</td><td>✅ ok</td></tr>
<tr><td>13</td><td><code>unittest</code></td><td><code>selling:all</code> <code>warehouse:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: order status moves</b></li><li>1 order completed today</li></ul></td><td>call API <code>OrderAnalyticService/MetricData</code></td><td>completed 1</td><td>✅ ok</td></tr>
<tr><td>14</td><td><code>unittest</code></td><td><code>selling:all</code> <code>warehouse:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: order status moves</b></li><li>1 order marked problem today</li></ul></td><td>call API <code>OrderAnalyticService/MetricData</code></td><td>problem 1</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">15</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code> <code>warehouse:all</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: order status moves</b></li><li>1 dispute resolved today</li></ul></td><td rowspan="2" valign="top">call API <code>OrderAnalyticService/MetricData</code></td><td>completed 1</td><td>✅ ok</td></tr>
<tr><td>disputes resolved 1</td><td>✅ ok</td></tr>
</table>
