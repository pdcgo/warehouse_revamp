# Acceptance — analytic / settlement_metric

The two settlement metrics on **Analitik** — *Penyelesaian* (sales, received, withdrawn, gap, take rate, position to
date) and *Penyelesaian per jenis* (one column per settlement type) — read by a selling team only. They are the figures
[the settlement report](../settlement/report.md) shows, so the two screens agree. Business:
[analytic_context.md](../../business/settlement/analytic_context.md) · rules: [guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`

## statistics

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">1</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: settlement</b></li><li>sale Rp 1.000.000</li><li>payout Rp 900.000</li></ul></td><td rowspan="2" valign="top">add analytic metric</td><td>sales, received, gap and take rate shown on the day learned</td><td>✅ ok</td></tr>
<tr><td>figures match the settlement report for the same dates</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: shop</b></li><li>add <b>type: settlement</b></li><li><code>Shop 1</code>: sale Rp 1.000.000, payout Rp 900.000</li><li><code>Shop 2</code>: sale Rp 500.000, payout Rp 450.000</li></ul></td><td>call API <code>SettlementAnalyticService/MetricData</code></td><td>each shop's position shown</td><td>✅ ok</td></tr>
<tr><td>3</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: settlement per type</b></li><li>one order: payout Rp 900.000, ads fee Rp 50.000</li></ul></td><td>add analytic metric</td><td>payout and ads fee shown in their own columns</td><td>✅ ok</td></tr>
</table>
