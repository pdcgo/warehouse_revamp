# Acceptance — financial_account / transfer

**Transfer** moves money between two of the team's own accounts: one act, a `transfer` row out of one and a `transfer`
row into the other, on the day the money moved — never a day after today. Going below zero is warned, never refused.
The *To* picker offers only the team's active accounts, never an unknown one; an unknown account is only ever
transferred out of. A selling owner and admin, and a warehouse **owner**, move money; a warehouse admin keeps the
accounts but does not. Business: [context_decision.md](../../business/financial_account/context_decision.md) · rules:
[guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own; both teams hold the four accounts.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `account: Account 1` · `bank BCA` · `Rp 0`
- `account: Account 2` · `bank BNI` · `Rp 0`
- `account: Account 3` · `wallet ShopeePay` · `Rp 0`
- `account: Account 4` · `cash` · `Rp 0`

## transfer

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>1</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to move money between accounts<ul><li><code>Account 1</code> Rp 1.000.000</li><li><code>Account 3</code> Rp 0</li><li>Rp 200.000 from <code>Account 1</code> to <code>Account 3</code></li><li>today</li><li>note "ShopeePay top-up"</li></ul></td><td>transfer</td><td><code>Account 1</code> Rp 800.000, <code>Account 3</code> Rp 200.000</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">2</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>selling:owner</code> <code>selling:admin</code> <code>warehouse:owner</code><br>wants to move money between accounts<ul><li><code>Account 1</code> Rp 1.000.000</li><li><code>Account 3</code> Rp 0</li><li>Rp 200.000 from <code>Account 1</code> to <code>Account 3</code></li><li>today</li><li>note "ShopeePay top-up"</li></ul></td><td rowspan="3" valign="top">call API <code>FinancialAccountService/FinancialAccountTransfer</code></td><td>a transfer row in each account, with the note</td><td>⬜ untested</td></tr>
<tr><td>total balance unchanged</td><td>⬜ untested</td></tr>
<tr><td>recorded in finance analytic metric</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">3</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to move money between accounts<ul><li><code>Account 1</code> Rp 100.000</li><li>Rp 300.000 from <code>Account 1</code> to <code>Account 3</code></li></ul></td><td rowspan="2" valign="top">transfer</td><td>warned before saving that <code>Account 1</code> will be below zero</td><td>⬜ untested</td></tr>
<tr><td>saved, <code>Account 1</code> −Rp 200.000 marked below zero</td><td>⬜ untested</td></tr>
<tr><td>4</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>warehouse:owner</code><br>wants to move money between accounts<ul><li>from <code>Account 1</code> to <code>Account 3</code></li><li>money moved yesterday</li></ul></td><td>call API <code>FinancialAccountService/FinancialAccountTransfer</code></td><td>both rows on yesterday's date</td><td>⬜ untested</td></tr>
<tr><td>5</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to move money between accounts<ul><li>from <code>Account 1</code> to <code>Account 3</code></li><li>day tomorrow</li></ul></td><td>transfer</td><td>cannot pick a day after today</td><td>✅ ok</td></tr>
<tr><td>6</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>warehouse:owner</code><br>wants to move money between accounts<ul><li>from <code>Account 1</code> to <code>Account 3</code></li><li>amount Rp 0</li></ul></td><td>call API <code>FinancialAccountService/FinancialAccountTransfer</code></td><td>cannot transfer</td><td>⬜ untested</td></tr>
<tr><td>7</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>warehouse:owner</code><br>wants to move money between accounts<ul><li>transfer from <code>Account 1</code></li><li><code>Account 3</code> already archived</li></ul></td><td>call API <code>FinancialAccountService/FinancialAccountList</code></td><td><code>Account 3</code> cannot be picked as the account to transfer to</td><td>⬜ untested</td></tr>
<tr><td>8</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to move money between accounts<ul><li>transfer from <code>Account 1</code></li><li>an unknown account made by <code>Shop 1</code>'s withdrawal</li></ul></td><td>transfer</td><td>the unknown account cannot be picked as the account to transfer to</td><td>⬜ untested</td></tr>
<tr><td>9</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to move a withdrawal into its real account<ul><li>unknown account Rp 300.000 from <code>Shop 1</code></li><li>from the unknown account to <code>Account 2</code></li></ul></td><td>transfer out</td><td>unknown account Rp 0</td><td>✅ ok</td></tr>
<tr><td>10</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to move a withdrawal into its real account<ul><li>unknown account Rp 300.000 from <code>Shop 1</code></li><li>from the unknown account to <code>Account 2</code></li></ul></td><td>call API <code>FinancialAccountService/FinancialAccountTransfer</code></td><td><code>Account 2</code> +Rp 300.000</td><td>⬜ untested</td></tr>
<tr><td>11</td><td><code>frontend</code></td><td><code>warehouse:admin</code><br>wants to move money between accounts<ul><li><code>Account 1</code> Rp 1.000.000</li></ul></td><td>transfer</td><td>no Transfer button on the account, Match Balance still there</td><td>⬜ untested</td></tr>
<tr><td>12</td><td><code>frontend</code></td><td><code>selling:cs</code> <code>warehouse:staff</code><br>wants to move money between accounts<ul><li><code>Account 1</code> Rp 1.000.000</li></ul></td><td>transfer</td><td>no Transfer button on the account</td><td>⬜ untested</td></tr>
</table>
