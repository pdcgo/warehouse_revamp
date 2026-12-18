# Acceptance — analytic / report

The **Analitik** screen (`/analytic`): pick how the table is grouped, add metrics as its columns, narrow it by the
filters every chosen metric shares, sort it, read it as a table or a graph. The whole report lives in the link, so a
second tab is the compare view. A warehouse never sees a seller's money. Business:
[rpc_provide.md](../../business/analytic/rpc_provide.md) · rules: [guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`

## statistics

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>1</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to see statistics<ul><li>first open</li></ul></td><td>open menu <code>Analytic</code></td><td>grouped by shop over the last 30 days</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to see statistics<ul><li>first open</li></ul></td><td>open menu <code>Analytic</code></td><td><code>Orders created</code> shown, most orders first</td><td>✅ ok</td></tr>
<tr><td>3</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: orders created, ads expense</b></li></ul></td><td>add analytic metric</td><td>each metric shown as its own column</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">4</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: orders created, ads expense</b></li></ul></td><td rowspan="2" valign="top">add analytic metric</td><td>one row per day</td><td>✅ ok</td></tr>
<tr><td>as-of date and time shown</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">5</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li><b>type: ads expense</b></li><li>add <b>type: expenses</b></li><li>filter shop: <code>Shop 1</code></li></ul></td><td rowspan="2" valign="top">add analytic metric</td><td>shop filter removed</td><td>✅ ok</td></tr>
<tr><td>message says expenses cannot be filtered by shop</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">6</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>change to <b>group: shop</b></li><li><b>type: expenses</b></li></ul></td><td rowspan="2" valign="top">change analytic group</td><td>expenses removed</td><td>✅ ok</td></tr>
<tr><td>message says it cannot be grouped by shop</td><td>✅ ok</td></tr>
<tr><td>7</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: shop</b></li><li><b>type: orders created</b></li></ul></td><td>sort analytic report</td><td>rows ordered by orders created</td><td>✅ ok</td></tr>
<tr><td>8</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li><b>type: orders created</b></li></ul></td><td>view analytic as graph</td><td>the same rows drawn as a graph</td><td>✅ ok</td></tr>
<tr><td>9</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to see statistics<ul><li>report built</li><li>link opened in another tab</li></ul></td><td>open analytic link</td><td>the same report shown</td><td>✅ ok</td></tr>
<tr><td>10</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to see statistics<ul><li>range longer than a year</li></ul></td><td>change analytic period</td><td>report not loaded, message says a year at most</td><td>✅ ok</td></tr>
<tr><td>11</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to see statistics<ul><li><b>group: seller</b></li><li>add <b>type: restock</b></li></ul></td><td>add analytic metric</td><td>seller's money columns not shown</td><td>✅ ok</td></tr>
<tr><td rowspan="4" valign="top">12</td><td rowspan="4" valign="top"><code>frontend</code></td><td rowspan="4" valign="top"><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: product</b></li><li>period: <b>last 1 year</b></li></ul></td><td rowspan="4" valign="top">change analytic period</td><td>period shows last 1 year</td><td>✅ ok</td></tr>
<tr><td>report reads the last year, from the day after the same date a year back to today</td><td>✅ ok</td></tr>
<tr><td>still last 1 year after a refresh or the link opened again</td><td>✅ ok</td></tr>
<tr><td>still last 1 year on the next open of menu <code>Analytic</code></td><td>✅ ok</td></tr>
</table>
