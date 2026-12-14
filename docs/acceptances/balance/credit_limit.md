# Acceptance — balance / credit_limit

How much a team may owe the team it owes. A team's own limit is set on that team's page (`/liability/:id`, **Terms**);
the default for every team without one is **Default Terms** on the liability list. Empty is unlimited, 0 is no credit.
Business: [context.md](../../business/balance/context.md) · rules: [guide.md](../guide.md)

## seed

Every given starts from this, in teams of their own. What one team owes another, and its limit, are the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Selling 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`

## credit limit

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">1</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to cap a team's debt<ul><li><code>Selling 1</code>, no limit before</li><li>limit Rp 100.000</li></ul></td><td rowspan="2" valign="top">set credit limit</td><td>limit shown on the team</td><td>✅ ok</td></tr>
<tr><td>selling team sees the limit set on it</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>unittest</code></td><td><code>warehouse:owner</code><br>wants to cap a team's debt<ul><li><code>Selling 1</code>, no limit before</li><li>limit Rp 100.000</li></ul></td><td>call API <code>LiabilityTermsService/LiabilityTermsSet</code></td><td>limit recorded in history</td><td>✅ ok</td></tr>
<tr><td>3</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to cap a team's debt<ul><li>default limit Rp 100.000</li><li><code>Selling 1</code> without its own limit</li></ul></td><td>set credit limit</td><td>every team without its own limit follows the default</td><td>✅ ok</td></tr>
<tr><td>4</td><td><code>integration</code></td><td><code>warehouse:owner</code><br>wants to cap a team's debt<ul><li><code>Selling 1</code> owes us Rp 50.000</li><li>limit Rp 0</li></ul></td><td>call API <code>LiabilityTermsService/LiabilityTermsSet</code></td><td>the team cannot create orders with this warehouse</td><td>✅ ok</td></tr>
<tr><td>5</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to cap a team's debt<ul><li><code>Selling 1</code> owes us Rp 80.000</li><li>new limit Rp 100.000, debt at 80% of it</li></ul></td><td>set credit limit</td><td>warning shown on liability and in the order form</td><td>✅ ok</td></tr>
<tr><td>6</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to cap a team's debt<ul><li><code>Selling 2</code> owes us product fee Rp 24.000, no limit before</li><li>limit Rp 100.000</li></ul></td><td>call API <code>LiabilityTermsService/LiabilityTermsSet</code></td><td>limit shown on the team</td><td>✅ ok</td></tr>
<tr><td>7</td><td><code>integration</code></td><td><code>warehouse:owner</code><br>wants to cap a team's debt<ul><li><code>Selling 1</code> owes us Rp 100.000, at limit Rp 100.000</li><li>limit raised to Rp 200.000</li></ul></td><td>call API <code>LiabilityTermsService/LiabilityTermsSet</code></td><td>the team can create orders again</td><td>✅ ok</td></tr>
<tr><td>8</td><td><code>integration</code></td><td><code>warehouse:owner</code><br>wants to cap a team's debt<ul><li><code>Selling 1</code> owes us Rp 80.000</li><li>limit lowered to Rp 50.000, below debt</li></ul></td><td>call API <code>LiabilityTermsService/LiabilityTermsSet</code></td><td>the team cannot create orders with this warehouse</td><td>✅ ok</td></tr>
<tr><td>9</td><td><code>unittest</code></td><td><code>warehouse:owner</code><br>wants to cap a team's debt<ul><li>default limit Rp 100.000</li><li><code>Selling 1</code> set to no limit</li></ul></td><td>call API <code>LiabilityTermsService/LiabilityTermsSet</code></td><td>the team's own limit is used, not the default</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">10</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to lift a team's own limit<ul><li><code>Selling 1</code> limit Rp 50.000</li><li>default limit Rp 100.000</li></ul></td><td rowspan="2" valign="top">remove credit limit</td><td>the team follows the default again</td><td>✅ ok</td></tr>
<tr><td>removal recorded in history</td><td>✅ ok</td></tr>
<tr><td>11</td><td><code>unittest</code></td><td><code>warehouse:owner</code><br>wants to lift a team's own limit<ul><li><code>Selling 1</code> limit Rp 50.000</li><li>no default</li></ul></td><td>call API <code>LiabilityTermsService/LiabilityTermsDelete</code></td><td>the team has no limit</td><td>✅ ok</td></tr>
<tr><td>12</td><td><code>integration</code></td><td><code>selling:all</code><br>wants to create an order<ul><li>debt to <code>Warehouse 1</code> Rp 100.000 at limit Rp 100.000</li><li>payment Rp 100.000 pending</li></ul></td><td>call API <code>OrderService/OrderCreate</code></td><td>order refused until the payment is confirmed</td><td>✅ ok</td></tr>
</table>
