# Acceptance — balance / position

Reading the **Kewajiban** screens: the list (`/liability`) — one row per team, what this team owes it (payable) and what
it owes this team (receivable), the summary cards over every team — and one team's page (`/liability/:id`) with its net
position and its history. Only an owner and an admin see them. Paying, accepting, rejecting and telling to pay are
[payment](payment.md); the limit and its warning are [credit_limit](credit_limit.md). Rules: [guide.md](../guide.md)

## seed

Every given starts from this, in teams of their own. What one team owes another is the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Selling 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`

## list

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="3" valign="top">1</td><td rowspan="3" valign="top"><code>e2e</code></td><td rowspan="3" valign="top"><code>selling:owner</code><br>wants to see what is owed<ul><li>owes <code>Warehouse 1</code> Rp 300.000</li><li><code>Selling 2</code> owes us Rp 100.000</li></ul></td><td rowspan="3" valign="top">open menu <code>Accounts ▸ Liability</code></td><td>total payable Rp 300.000</td><td>✅ ok</td></tr>
<tr><td>total receivable Rp 100.000</td><td>✅ ok</td></tr>
<tr><td><code>Warehouse 1</code> under payable, <code>Selling 2</code> under receivable</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">2</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to see what is owed<ul><li>owes <code>Selling 1</code> Rp 300.000 after an overpayment</li><li><code>Selling 2</code> owes us Rp 100.000</li></ul></td><td rowspan="3" valign="top">call API <code>LiabilityService/LiabilityPositionList</code></td><td>total payable Rp 300.000</td><td>✅ ok</td></tr>
<tr><td>total receivable Rp 100.000</td><td>✅ ok</td></tr>
<tr><td><code>Selling 1</code> under payable, <code>Selling 2</code> under receivable</td><td>✅ ok</td></tr>
<tr><td>3</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to see what is owed<ul><li><code>Selling 2</code> owes us Rp 100.000, oldest unsettled entry 30 days old</li></ul></td><td>open menu <code>Accounts ▸ Liability</code></td><td>oldest unsettled 30 days, in red</td><td>✅ ok</td></tr>
<tr><td>4</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to see what is owed<ul><li><code>Selling 2</code> owes us Rp 100.000, oldest unsettled entry 30 days old</li></ul></td><td>call API <code>LiabilityService/LiabilityPositionList</code></td><td>the team it belongs to named under it</td><td>✅ ok</td></tr>
<tr><td>5</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to see what is owed<ul><li>1 payment of Rp 50.000 from <code>Selling 2</code> awaiting our confirmation</li></ul></td><td>call API <code>LiabilityService/LiabilityPositionList</code></td><td>awaiting your confirmation 1</td><td>✅ ok</td></tr>
<tr><td>6</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to see what is owed<ul><li>owes <code>Warehouse 1</code> Rp 50.000</li><li><code>Warehouse 1</code> asked us to pay</li></ul></td><td>open menu <code>Accounts ▸ Liability</code></td><td>"asks you to pay" on its row</td><td>✅ ok</td></tr>
<tr><td>7</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to see what is owed<ul><li>owes <code>Selling 1</code> Rp 30.000 after an overpayment</li><li><code>Selling 1</code> asked us to pay</li></ul></td><td>call API <code>LiabilityService/LiabilityPositionList</code></td><td>"asks you to pay" on its row</td><td>✅ ok</td></tr>
<tr><td>8</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to see what is owed<ul><li>we set a limit of Rp 0 on <code>Selling 2</code></li></ul></td><td>open menu <code>Accounts ▸ Liability</code></td><td><code>Selling 2</code>'s row marked frozen, next order refused</td><td>✅ ok</td></tr>
<tr><td>9</td><td><code>frontend</code></td><td><code>selling:cs</code> <code>warehouse:staff</code><br>wants to see what is owed<ul><li><code>Selling 1</code> owes <code>Warehouse 1</code> Rp 50.000</li></ul></td><td>open menu <code>Accounts ▸ Liability</code></td><td>cannot see liability</td><td>✅ ok</td></tr>
<tr><td>10</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to see what is owed<ul><li>2 teams, one of them <code>Selling 2</code></li><li>filter search: <code>Selling 2</code></li></ul></td><td>call API <code>LiabilityService/LiabilityPositionList</code></td><td>only <code>Selling 2</code> listed</td><td>✅ ok</td></tr>
<tr><td>11</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to see what is owed<ul><li><code>Warehouse 1</code> and <code>Selling 2</code></li><li>filter team type: <code>warehouse</code></li></ul></td><td>call API <code>LiabilityService/LiabilityPositionList</code></td><td>only warehouse teams listed</td><td>✅ ok</td></tr>
<tr><td>12</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to see what is owed<ul><li>2 teams, <code>Selling 2</code> with a payment awaiting</li><li>filter awaiting my confirmation: <code>on</code></li></ul></td><td>call API <code>LiabilityService/LiabilityPositionList</code></td><td>only that team listed</td><td>✅ ok</td></tr>
<tr><td>13</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to see what is owed<ul><li><code>Selling 2</code> square</li><li>filter unsettled only: <code>off</code></li></ul></td><td>call API <code>LiabilityService/LiabilityPositionList</code></td><td>square team listed as square</td><td>✅ ok</td></tr>
</table>

## pair

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">14</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to see what is owed<ul><li>owes <code>Warehouse 1</code> Rp 300.000</li></ul></td><td rowspan="2" valign="top">open liability pair</td><td>net position Rp 300.000, "you owe them"</td><td>✅ ok</td></tr>
<tr><td>payable Rp 300.000</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">15</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to see what is owed<ul><li>owes <code>Selling 1</code> Rp 300.000 after an overpayment</li></ul></td><td rowspan="2" valign="top">call API <code>LiabilityService/LiabilityPositionList</code></td><td>net position Rp 300.000, "you owe them"</td><td>✅ ok</td></tr>
<tr><td>payable Rp 300.000</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">16</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:owner</code> <code>selling:admin</code> <code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to see what is owed<ul><li>order fee Rp 5.000</li><li>payment Rp 300.000 accepted</li></ul></td><td rowspan="2" valign="top">call API <code>LiabilityService/LiabilityLogList</code></td><td>each entry with what caused it, who recorded it and its amount</td><td>✅ ok</td></tr>
<tr><td>balance after runs row to row</td><td>✅ ok</td></tr>
<tr><td>17</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to see what is owed<ul><li>order fee Rp 5.000 to <code>Warehouse 1</code> reversed after a cancel</li></ul></td><td>open liability pair</td><td>reversal labelled</td><td>✅ ok</td></tr>
<tr><td>18</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to see what is owed<ul><li>entries both ways</li><li>filter tab: <code>receivable</code></li></ul></td><td>call API <code>LiabilityService/LiabilityLogList</code></td><td>only what they owe us listed</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">19</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:owner</code> <code>selling:admin</code> <code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to see what is owed<ul><li>entries in Oct and Nov</li><li>filter date: <code>1–7 Nov</code></li></ul></td><td rowspan="2" valign="top">call API <code>LiabilityService/LiabilityLogList</code></td><td>only that week's entries</td><td>✅ ok</td></tr>
<tr><td>net position still the whole pair's</td><td>✅ ok</td></tr>
</table>
