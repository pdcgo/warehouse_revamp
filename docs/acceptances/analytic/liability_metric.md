# Acceptance — analytic / liability_metric

The **Hutang & Piutang** category on **Analitik** — two metrics, **Hutang** (what your team owes other teams) and
**Piutang** (what other teams owe yours), each as *Awal* (the position at the period's start), *Akhir* (at its end) and
*Perubahan* (*Akhir* − *Awal*); grouped daily, weekly, monthly, yearly or by team. Grouped by team, a row is the other
team of a pair, which counts on one side only; the root team reads every team, a row per team. Read by the owners and
admins of selling and warehouse teams. What posts to a balance is checked in the feature it comes from. Business:
[rpc_provide_decision.md](../../business/analytic/rpc_provide_decision.md#analytic-gains-a-hutang-and-piutang-category) · rules: [guide.md](../guide.md)

## seed

Every given starts from this.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs`
- `team: Selling 2` · `role:owner` · `role:admin`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `team: Warehouse 2` · `role:owner` · `role:admin`
- `team: Root` · `role:administrator`
- no team owes another `Rp 0`, unless the given says so

## statistics

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="3" valign="top">1</td><td rowspan="3" valign="top"><code>e2e</code></td><td rowspan="3" valign="top"><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: hutang</b></li><li><code>Selling 1</code> owes <code>Warehouse 1</code> Rp 1.000.000, posted today</li><li>a warehouse fee Rp 200.000 posts today</li></ul></td><td rowspan="3" valign="top">add analytic metric</td><td>Hutang Awal Rp 0</td><td>⬜ untested</td></tr>
<tr><td>Hutang Akhir Rp 1.200.000</td><td>⬜ untested</td></tr>
<tr><td>Perubahan Hutang +Rp 1.200.000</td><td>⬜ untested</td></tr>
<tr><td rowspan="3" valign="top">2</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: piutang</b></li><li><code>Selling 1</code> owes <code>Warehouse 1</code> Rp 1.000.000 at yesterday's end</li><li>a warehouse fee Rp 200.000 posts today</li></ul></td><td rowspan="3" valign="top">call API <code>LiabilityAnalyticService/MetricData</code></td><td>Piutang Awal Rp 1.000.000</td><td>⬜ untested</td></tr>
<tr><td>Piutang Akhir Rp 1.200.000</td><td>⬜ untested</td></tr>
<tr><td>Perubahan Piutang +Rp 200.000</td><td>⬜ untested</td></tr>
<tr><td>3</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to see statistics<ul><li><b>group: team</b></li><li>add <b>type: hutang</b></li><li><code>Selling 1</code> owes <code>Warehouse 1</code> Rp 1.000.000</li><li><code>Selling 1</code> owes <code>Warehouse 2</code> Rp 500.000</li></ul></td><td>call API <code>LiabilityAnalyticService/MetricData</code></td><td>one row per warehouse: <code>Warehouse 1</code> Hutang Akhir Rp 1.000.000, <code>Warehouse 2</code> Hutang Akhir Rp 500.000</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">4</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:owner</code> <code>selling:admin</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: hutang</b></li><li>add <b>type: piutang</b></li><li><code>Selling 1</code> owes <code>Warehouse 1</code> Rp 300.000 at yesterday's end</li><li><code>Warehouse 1</code> owes <code>Selling 1</code> Rp 200.000 at today's end</li></ul></td><td rowspan="2" valign="top">call API <code>LiabilityAnalyticService/MetricData</code></td><td>Hutang Awal Rp 300.000, Hutang Akhir Rp 0, Perubahan Hutang −Rp 300.000</td><td>⬜ untested</td></tr>
<tr><td>Piutang Awal Rp 0, Piutang Akhir Rp 200.000, Perubahan Piutang +Rp 200.000</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">5</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:owner</code> <code>selling:admin</code><br>wants to see statistics<ul><li><b>group: monthly</b></li><li>add <b>type: hutang</b></li><li><code>Selling 1</code> owes <code>Warehouse 1</code> Rp 1.000.000 at January's end</li><li>Rp 200.000 more in February</li></ul></td><td rowspan="2" valign="top">call API <code>LiabilityAnalyticService/MetricData</code></td><td>February's Hutang Awal Rp 1.000.000, equal to January's Hutang Akhir</td><td>⬜ untested</td></tr>
<tr><td>February's Hutang Akhir Rp 1.200.000, never a sum of its days</td><td>⬜ untested</td></tr>
<tr><td>6</td><td><code>integration</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: hutang</b></li><li><code>Selling 1</code> owes <code>Warehouse 1</code> Rp 1.000.000</li><li>payment Rp 500.000 accepted by <code>Warehouse 1</code> today</li></ul></td><td>call API <code>LiabilityPaymentService/LiabilityPaymentConfirm</code></td><td>Perubahan Hutang −Rp 500.000 today</td><td>⬜ untested</td></tr>
<tr><td>7</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: hutang</b></li><li><code>Selling 1</code> owes <code>Warehouse 1</code> Rp 1.000.000</li><li>payment Rp 500.000 recorded today, still <b>Menunggu</b></li></ul></td><td>call API <code>LiabilityAnalyticService/MetricData</code></td><td>Perubahan Hutang Rp 0 today</td><td>⬜ untested</td></tr>
<tr><td>8</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: hutang</b></li><li>a warehouse fee Rp 200.000 posts at 23:30 WIB</li></ul></td><td>call API <code>LiabilityAnalyticService/MetricData</code></td><td>counted in that day's Perubahan Hutang, not the next day's</td><td>⬜ untested</td></tr>
<tr><td>9</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to see statistics<ul><li><b>group: team</b></li><li>add <b>type: hutang</b></li><li><code>Selling 2</code> owes <code>Warehouse 1</code> Rp 700.000</li></ul></td><td>call API <code>LiabilityAnalyticService/MetricData</code></td><td>no row and no amount from <code>Selling 2</code>'s debt</td><td>⬜ untested</td></tr>
<tr><td>10</td><td><code>unittest</code></td><td><code>root:administrator</code><br>wants to see statistics<ul><li><b>group: team</b></li><li>add <b>type: hutang</b></li><li>add <b>type: piutang</b></li><li><code>Selling 1</code> owes <code>Warehouse 1</code> Rp 1.000.000</li><li><code>Selling 2</code> owes <code>Warehouse 2</code> Rp 500.000</li></ul></td><td>call API <code>LiabilityAnalyticService/MetricData</code></td><td>one row per team with its own total: <code>Selling 1</code> Hutang Rp 1.000.000, <code>Selling 2</code> Hutang Rp 500.000, <code>Warehouse 1</code> Piutang Rp 1.000.000, <code>Warehouse 2</code> Piutang Rp 500.000</td><td>⬜ untested</td></tr>
<tr><td>11</td><td><code>unittest</code></td><td><code>root:administrator</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: hutang</b></li><li>add <b>type: piutang</b></li><li><code>Selling 1</code> owes <code>Warehouse 1</code> Rp 1.000.000</li><li><code>Selling 2</code> owes <code>Warehouse 2</code> Rp 500.000</li></ul></td><td>call API <code>LiabilityAnalyticService/MetricData</code></td><td>every team's Hutang Akhir together equals every team's Piutang Akhir together, Rp 1.500.000</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">12</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li></ul></td><td rowspan="2" valign="top">add analytic metric</td><td>the category <b>Hutang &amp; Piutang</b> comes after <b>Finance</b></td><td>⬜ untested</td></tr>
<tr><td>it holds the metrics <b>Hutang</b> and <b>Piutang</b></td><td>⬜ untested</td></tr>
<tr><td>13</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to see statistics<ul><li><b>group: weekly</b></li><li>add <b>type: hutang</b></li><li><code>Selling 1</code> owes <code>Warehouse 1</code> Rp 1.000.000 at Sunday's end</li><li>Rp 200.000 more on Wednesday</li></ul></td><td>call API <code>LiabilityAnalyticService/MetricData</code></td><td>this week's Hutang Awal Rp 1.000.000, equal to last week's Hutang Akhir</td><td>⬜ untested</td></tr>
</table>
