# Acceptance — settlement / report

What the marketplace actually paid against what buyers paid, over time and by shop or person — **Penyelesaian ›
Laporan** (`/settlement/report`), for the owner and admin of a selling team. Read only. The window is the day a row was
learned, and every figure is folded behind the scenes, so a new entry can take a moment to appear. Business:
[analytic_context.md](../../business/settlement/analytic_context.md) · rules: [guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own; `User 1` and `User 2` are two more CS of the team. Every
order, payout and withdrawal is the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `user: User 1` · `Selling 1` · `role:cs`
- `user: User 2` · `Selling 1` · `role:cs`

## report

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">1</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to see how much of the sales reached us<ul><li>sales Rp 1.000.000</li><li>received Rp 900.000</li><li>withdrawn Rp 500.000</li></ul></td><td rowspan="2" valign="top">open menu <code>Settlement ▸ Report</code></td><td>sales, received and withdrawn shown</td><td>✅ ok</td></tr>
<tr><td>gap Rp 100.000 and take rate 10%</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">2</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to see how much of the sales reached us<ul><li>sales Rp 1.000.000</li><li>received Rp 900.000</li><li>withdrawn Rp 500.000</li></ul></td><td rowspan="2" valign="top">open menu <code>Settlement ▸ Report</code></td><td>each day shown as a row over time</td><td>✅ ok</td></tr>
<tr><td>as-of date and time shown</td><td>✅ ok</td></tr>
<tr><td>3</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to see how much of the sales reached us<ul><li>sales Rp 1.000.000</li><li>received Rp 900.000</li><li>withdrawn Rp 500.000</li></ul></td><td>call API <code>SettlementAnalyticService/MetricData</code></td><td>withdrawal counted in position, not in received</td><td>✅ ok</td></tr>
<tr><td>4</td><td><code>integration</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to see how much of the sales reached us<ul><li>1 order Rp 250.000 cancelled</li><li>1 order Rp 100.000 live</li></ul></td><td>call API <code>OrderService/OrderCancel</code></td><td>cancelled order not counted in sales</td><td>✅ ok</td></tr>
<tr><td>5</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to compare periods<ul><li>month</li><li>3 months</li></ul></td><td>change report period</td><td>3 rows, one per month</td><td>✅ ok</td></tr>
<tr><td>6</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to compare periods<ul><li>range longer than a year: 401 days</li></ul></td><td>change report period</td><td>report not loaded, message says a year at most</td><td>✅ ok</td></tr>
<tr><td>7</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to know who carries the gap<ul><li>order by <code>User 1</code> Rp 200.000</li><li>order by <code>User 2</code> Rp 500.000</li><li>withdrawal Rp 400.000 imported by <code>User 2</code> as a <code>Shop 1</code> row</li><li><code>User 1</code> primary CS of <code>Shop 1</code></li></ul></td><td>group report by person</td><td>each person's position shown, largest first</td><td>✅ ok</td></tr>
<tr><td>8</td><td><code>integration</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to know who carries the gap<ul><li>order by <code>User 1</code> Rp 200.000</li><li>order by <code>User 2</code> Rp 500.000</li><li>withdrawal Rp 400.000 imported by <code>User 2</code> as a <code>Shop 1</code> row</li><li><code>User 1</code> primary CS of <code>Shop 1</code></li></ul></td><td>call API <code>SettlementImporterService/ShopeeSettlementImport</code></td><td>imported shop row counted to the shop's primary CS</td><td>✅ ok</td></tr>
<tr><td>9</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to know who carries the gap<ul><li>withdrawal Rp 300.000 imported as a <code>Shop 1</code> row</li><li><code>Shop 1</code> has no primary CS</li></ul></td><td>call API <code>SettlementImporterService/ShopeeSettlementImport</code></td><td>the import is refused, nothing counted</td><td>✅ ok</td></tr>
<tr><td>10</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to check a shop's entries<ul><li>by shop</li><li>last month</li><li>entries on <code>Shop 1</code> and <code>Shop 2</code></li></ul></td><td>open shop entries from report</td><td>shop entries opened on that shop and last month</td><td>✅ ok</td></tr>
</table>
