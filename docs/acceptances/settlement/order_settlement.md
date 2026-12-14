# Acceptance — settlement / order_settlement

Every money row on one order — the sale, the payouts, the fees — read on **Penyelesaian › Daftar** and the order's
**Settlement** tab, added by hand with **Add Entry**, and corrected by a reversing row (a row is never edited). Business:
[context.md](../../business/settlement/context.md) · rules: [guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own; `Shop 1` sells on Shopee and `User 1` is a fourth member
of the team. Every order, its sale and its rows are the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `user: User 1` · `Selling 1` · `role:admin`

## order settlement

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="4" valign="top">1</td><td rowspan="4" valign="top"><code>e2e</code></td><td rowspan="4" valign="top"><code>selling:owner</code><br>wants to see what an order earned<ul><li>order on <code>Shop 1</code>, sale Rp 100.000 from the order</li><li>payout Rp 85.000 from import</li><li>ads fee Rp 5.000 added manually by <code>User 1</code></li></ul></td><td rowspan="4" valign="top">open order settlement</td><td>sale, payout and ads fee shown as rows</td><td>✅ ok</td></tr>
<tr><td>sale shown as order</td><td>✅ ok</td></tr>
<tr><td>payout shown as import</td><td>✅ ok</td></tr>
<tr><td>ads fee shown as manual with who added it</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to see what an order earned<ul><li>order on <code>Shop 1</code>, sale Rp 100.000</li><li>product with no recorded cost</li></ul></td><td>open order settlement</td><td>no margin shown</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">3</td><td rowspan="3" valign="top"><code>frontend</code></td><td rowspan="3" valign="top"><code>selling:owner</code><br>wants to see how the margin adds up<ul><li>order on <code>Shop 1</code>, sale Rp 100.000</li><li>total cost known: Rp 30.000</li><li>payouts arrived: Rp 50.000 and Rp 35.000</li><li>ads fees Rp 3.000 and Rp 2.000</li><li>marketplace adjustment +Rp 4.000</li></ul></td><td rowspan="3" valign="top">open margin breakdown</td><td>each type summed as a line</td><td>✅ ok</td></tr>
<tr><td>true margin shown with its share of the sale</td><td>✅ ok</td></tr>
<tr><td>deduction shown</td><td>✅ ok</td></tr>
<tr><td>4</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to see how the margin adds up<ul><li>order on <code>Shop 1</code>, sale Rp 100.000</li><li>total cost known: Rp 30.000</li><li>ads fee Rp 5.000</li><li>no payout yet</li></ul></td><td>open margin breakdown</td><td>no deduction shown</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">5</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to record money on an order<ul><li>order on <code>Shop 1</code>, sale Rp 100.000</li><li>payout Rp 60.000, reached us</li></ul></td><td rowspan="2" valign="top">add settlement entry</td><td>row added as manual with who added it</td><td>✅ ok</td></tr>
<tr><td>order balance increases by the amount</td><td>✅ ok</td></tr>
<tr><td>6</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to record money on an order<ul><li>order on <code>Shop 1</code>, sale Rp 100.000</li><li>payout Rp 60.000, reached us</li></ul></td><td>call API <code>SettlementWriteService/SettlementPost</code></td><td>recorded in settlement analytic metric</td><td>✅ ok</td></tr>
<tr><td>7</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to record money on an order<ul><li>order on <code>Shop 1</code>, sale Rp 100.000</li><li>ads fee Rp 5.000, taken from us</li></ul></td><td>add settlement entry</td><td>order balance decreases by the amount</td><td>✅ ok</td></tr>
<tr><td>8</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to record money on an order<ul><li>order on <code>Shop 1</code>, sale Rp 100.000</li><li>ads fee Rp 5.000, taken from us</li></ul></td><td>call API <code>SettlementWriteService/SettlementPost</code></td><td>row added as manual</td><td>✅ ok</td></tr>
<tr><td>9</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to record money on an order<ul><li>order on <code>Shop 1</code>, sale Rp 100.000</li><li>ads fee returned Rp 3.000, reached us</li></ul></td><td>call API <code>SettlementWriteService/SettlementPost</code></td><td>order balance increases by the amount</td><td>✅ ok</td></tr>
<tr><td>10</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to record money on an order<ul><li>order on <code>Shop 1</code>, sale Rp 100.000</li><li>payout Rp 70.000</li><li>submitted twice by double click</li></ul></td><td>add settlement entry</td><td>recorded once</td><td>✅ ok</td></tr>
<tr><td>11</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to record a missing sale<ul><li>order on <code>Shop 1</code> with no estimate</li><li>estimate Rp 100.000</li></ul></td><td>add settlement entry</td><td>estimate recorded on the order</td><td>✅ ok</td></tr>
<tr><td>12</td><td><code>unittest</code></td><td><code>selling:admin</code><br>wants to record a missing sale<ul><li>order on <code>Shop 1</code> with no estimate</li><li>estimate Rp 100.000</li></ul></td><td>call API <code>SettlementWriteService/SettlementPost</code></td><td>cannot add an estimate</td><td>✅ ok</td></tr>
<tr><td>13</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to record a missing sale<ul><li>order on <code>Shop 1</code></li><li>already has an estimate Rp 100.000</li></ul></td><td>add settlement entry</td><td>cannot add a second estimate</td><td>✅ ok</td></tr>
<tr><td>14</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:cs</code><br>wants to fix a wrong estimate<ul><li>order on <code>Shop 1</code>, estimate Rp 100.000 reversed</li><li>right estimate Rp 90.000</li></ul></td><td>call API <code>SettlementWriteService/SettlementPost</code></td><td>new estimate recorded on the order</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">15</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to undo a wrong entry<ul><li>order on <code>Shop 1</code>, sale Rp 100.000</li><li>manual payout Rp 65.000 with wrong amount</li></ul></td><td rowspan="2" valign="top">reverse settlement entry</td><td>reversing row added</td><td>✅ ok</td></tr>
<tr><td>original shown as reversed</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">16</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to undo a wrong entry<ul><li>order on <code>Shop 1</code>, sale Rp 100.000</li><li>manual payout Rp 65.000 with wrong amount</li></ul></td><td rowspan="2" valign="top">call API <code>SettlementWriteService/SettlementPost</code></td><td>order balance back to before</td><td>✅ ok</td></tr>
<tr><td>settlement analytic metric back to before</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">17</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to undo a wrong entry<ul><li>order on <code>Shop 1</code>, sale Rp 100.000</li><li>payout Rp 85.000 imported on the wrong order</li></ul></td><td rowspan="2" valign="top">call API <code>SettlementWriteService/SettlementPost</code></td><td>reversing row added</td><td>✅ ok</td></tr>
<tr><td>original shown as reversed</td><td>✅ ok</td></tr>
</table>
