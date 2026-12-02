# Acceptance — financial_account / reconcile

**Cocokkan Saldo** (*Match Balance*) checks an account's books against the bank: the person types what the bank app
shows — or what a cash box counts — and the system works out the difference and posts it as an `adjustment`, the only
way an adjustment is ever made. Agreeing books post nothing and still mark the account checked; a difference needs a
reason. An unknown account has no statement to read and is not matched. An owner and an admin match — a warehouse
admin too. Business: [adjustment-is-for-reconciling-only](../../business/financial_account/context_decision.md#adjustment-is-for-reconciling-only)
· rules: [guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own; both teams hold the four accounts.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `account: Account 1` · `bank BCA` · `Rp 0`
- `account: Account 2` · `bank BNI` · `Rp 0`
- `account: Account 3` · `wallet ShopeePay` · `Rp 0`
- `account: Account 4` · `cash` · `Rp 0`

## match balance

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">1</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants the books to match the bank<ul><li><code>Account 1</code> books Rp 1.000.000</li><li>bank app shows Rp 1.000.000</li></ul></td><td rowspan="2" valign="top">match balance</td><td>says the books agree</td><td>✅ ok</td></tr>
<tr><td>last checked today</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>warehouse:owner</code> <code>warehouse:admin</code><br>wants the books to match the bank<ul><li><code>Account 1</code> books Rp 1.000.000</li><li>bank app shows Rp 1.000.000</li></ul></td><td>call API <code>FinancialAccountService/FinancialAccountReconcile</code></td><td>nothing posted</td><td>⬜ untested</td></tr>
<tr><td>3</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants the books to match the bank<ul><li><code>Account 1</code> books Rp 1.000.000</li><li>bank app shows Rp 990.000</li><li>reason "bank fee"</li></ul></td><td>match balance</td><td>difference −Rp 10.000 shown before saving</td><td>⬜ untested</td></tr>
<tr><td rowspan="3" valign="top">4</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>selling:owner</code> <code>selling:admin</code> <code>warehouse:owner</code> <code>warehouse:admin</code><br>wants the books to match the bank<ul><li><code>Account 1</code> books Rp 1.000.000</li><li>bank app shows Rp 990.000</li><li>reason "bank fee"</li></ul></td><td rowspan="3" valign="top">call API <code>FinancialAccountService/FinancialAccountReconcile</code></td><td>adjustment −Rp 10.000 posted with the reason</td><td>⬜ untested</td></tr>
<tr><td><code>Account 1</code> Rp 990.000, last checked today</td><td>⬜ untested</td></tr>
<tr><td>recorded in finance analytic metric</td><td>⬜ untested</td></tr>
<tr><td>5</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>warehouse:owner</code> <code>warehouse:admin</code><br>wants the books to match the bank<ul><li><code>Account 1</code> books Rp 1.000.000</li><li>bank app shows Rp 1.050.000</li><li>reason "transfer in not recorded"</li></ul></td><td>call API <code>FinancialAccountService/FinancialAccountReconcile</code></td><td>adjustment +Rp 50.000, <code>Account 1</code> Rp 1.050.000</td><td>⬜ untested</td></tr>
<tr><td>6</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants the books to match the bank<ul><li><code>Account 1</code> books Rp 1.000.000</li><li>bank app shows Rp 990.000</li><li>no reason</li></ul></td><td>match balance</td><td>cannot match, says a reason is needed</td><td>⬜ untested</td></tr>
<tr><td>7</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants the books to match the bank<ul><li><code>Account 4</code> books Rp 500.000</li><li>box counts Rp 480.000</li><li>reason "change given out"</li></ul></td><td>match balance</td><td>asks what the box counts, not the bank</td><td>⬜ untested</td></tr>
<tr><td>8</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>warehouse:owner</code> <code>warehouse:admin</code><br>wants the books to match the bank<ul><li><code>Account 4</code> books Rp 500.000</li><li>box counts Rp 480.000</li><li>reason "change given out"</li></ul></td><td>call API <code>FinancialAccountService/FinancialAccountReconcile</code></td><td>adjustment −Rp 20.000</td><td>⬜ untested</td></tr>
<tr><td>9</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants the books to match the bank<ul><li><code>Account 1</code> books −Rp 50.000</li><li>bank app shows Rp 0</li><li>reason "top-up recorded late"</li></ul></td><td>match balance</td><td>"below zero" gone from its row</td><td>⬜ untested</td></tr>
<tr><td>10</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>warehouse:owner</code> <code>warehouse:admin</code><br>wants the books to match the bank<ul><li><code>Account 1</code> books −Rp 50.000</li><li>bank app shows Rp 0</li><li>reason "top-up recorded late"</li></ul></td><td>call API <code>FinancialAccountService/FinancialAccountReconcile</code></td><td>adjustment +Rp 50.000</td><td>⬜ untested</td></tr>
<tr><td>11</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>warehouse:owner</code> <code>warehouse:admin</code><br>wants the books to match the bank<ul><li><code>Account 1</code> books Rp 1.000.000</li><li>bank app read on 3 Nov shows Rp 990.000</li><li>reason "bank fee"</li></ul></td><td>call API <code>FinancialAccountService/FinancialAccountReconcile</code></td><td>the adjustment row on 3 Nov</td><td>⬜ untested</td></tr>
<tr><td>12</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants the books to match the bank<ul><li>unknown account holding Rp 300.000 withdrawn by <code>Shop 1</code></li><li>its bank not named yet</li></ul></td><td>match balance</td><td>no Match Balance on the unknown account, only Set Account, Transfer Out and Archive</td><td>⬜ untested</td></tr>
<tr><td>13</td><td><code>frontend</code></td><td><code>selling:cs</code> <code>warehouse:staff</code><br>wants the books to match the bank<ul><li><code>Account 1</code> active</li></ul></td><td>match balance</td><td>no Match Balance button on the account</td><td>⬜ untested</td></tr>
</table>
