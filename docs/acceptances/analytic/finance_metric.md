# Acceptance — analytic / finance_metric

The two finance metrics on **Analitik** — *Account changes* (the opening balance, one column per change type, the net
change and the closing balance) and *Change types* (the same money, one row per type). Money in is positive, money out is
negative, and every team reads only its own accounts, a warehouse included. The action that moves an account is checked
in its own feature too (*recorded in finance analytic metric*). Business:
[rpc_provide_decision.md](../../business/analytic/rpc_provide_decision.md#financial-accounts-serve-their-changes-and-their-types)
· rules: [guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own; both teams hold the four accounts.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `account: Account 1` · `bank BCA` · `Rp 0`
- `account: Account 2` · `bank BNI` · `Rp 0`
- `account: Account 3` · `wallet ShopeePay` · `Rp 0`
- `account: Account 4` · `cash` · `Rp 0`

## statistics

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">1</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: daily</b></li><li>add <b>type: account changes</b></li><li>opening Rp 1.000.000</li><li>Rp 300.000 out today</li></ul></td><td rowspan="2" valign="top">add analytic metric</td><td>net change −Rp 300.000</td><td>✅ ok</td></tr>
<tr><td>closing balance Rp 700.000</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>integration</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: account</b></li><li>add <b>type: account changes</b></li><li>expense Rp 200.000 from <code>Account 1</code></li></ul></td><td>call API <code>ExpenseService/ExpenseCreate</code></td><td>expense −Rp 200.000 on <code>Account 1</code></td><td>✅ ok</td></tr>
<tr><td>3</td><td><code>integration</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: account</b></li><li>add <b>type: account changes</b></li><li>ads expense Rp 150.000 from <code>Account 1</code></li></ul></td><td>call API <code>ExpenseService/ExpenseCreate</code></td><td>ads expense −Rp 150.000 on <code>Account 1</code></td><td>✅ ok</td></tr>
<tr><td>4</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: account</b></li><li>add <b>type: account changes</b></li><li>reconcile finds <code>Account 1</code> Rp 10.000 short</li></ul></td><td>call API <code>FinancialAccountAnalyticService/MetricData</code></td><td>adjustment −Rp 10.000 on <code>Account 1</code></td><td>✅ ok</td></tr>
<tr><td>5</td><td><code>integration</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: account</b></li><li>add <b>type: account changes</b></li><li>withdrawal of Rp 1.000.000 from <code>Shop 1</code> imported</li></ul></td><td>call API <code>SettlementImporterService/ShopeeSettlementImport</code></td><td>withdrawal +Rp 1.000.000 on the shop's account</td><td>✅ ok</td></tr>
<tr><td>6</td><td><code>integration</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: account</b></li><li>add <b>type: account changes</b></li><li>restock Rp 300.000 paid from <code>Account 1</code></li></ul></td><td>call API <code>RestockRequestService/RestockRequestCreate</code></td><td>restock −Rp 300.000 on <code>Account 1</code></td><td>✅ ok</td></tr>
<tr><td>7</td><td><code>integration</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: account</b></li><li>add <b>type: account changes</b></li><li>restock shipping cost raised Rp 50.000</li></ul></td><td>call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>restock −Rp 50.000 on the edit day</td><td>✅ ok</td></tr>
<tr><td>8</td><td><code>integration</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: account</b></li><li>add <b>type: account changes</b></li><li>restock Rp 300.000 payment moved from <code>Account 1</code> to <code>Account 2</code></li></ul></td><td>call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>restock +Rp 300.000 on <code>Account 1</code>, −Rp 300.000 on <code>Account 2</code></td><td>✅ ok</td></tr>
<tr><td>9</td><td><code>integration</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: account</b></li><li>add <b>type: account changes</b></li><li>restock Rp 300.000 cancelled</li></ul></td><td>call API <code>RestockRequestService/RestockRequestCancel</code></td><td>restock +Rp 300.000 on the cancel day</td><td>✅ ok</td></tr>
<tr><td>10</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: account</b></li><li>add <b>type: account changes</b></li><li>new account opened with Rp 1.000.000</li></ul></td><td>call API <code>FinancialAccountAnalyticService/MetricData</code></td><td>account opened +Rp 1.000.000</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">11</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to see statistics<ul><li><b>group: account</b></li><li>add <b>type: account changes</b></li><li>Rp 100.000 transferred from <code>Account 1</code> to <code>Account 3</code></li></ul></td><td rowspan="2" valign="top">call API <code>FinancialAccountAnalyticService/MetricData</code></td><td>transfer −Rp 100.000 on <code>Account 1</code>, +Rp 100.000 on <code>Account 3</code></td><td>✅ ok</td></tr>
<tr><td>team's transfer total 0</td><td>✅ ok</td></tr>
<tr><td>12</td><td><code>integration</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: account</b></li><li>add <b>type: account changes</b></li><li>payment Rp 500.000 accepted by <code>Warehouse 1</code></li></ul></td><td>call API <code>LiabilityPaymentService/LiabilityPaymentConfirm</code></td><td>team payment −Rp 500.000 on the paying account</td><td>✅ ok</td></tr>
<tr><td>13</td><td><code>integration</code></td><td><code>warehouse:all</code><br>wants to see statistics<ul><li><b>group: account</b></li><li>add <b>type: account changes</b></li><li>payment Rp 500.000 from <code>Selling 1</code> accepted</li></ul></td><td>call API <code>LiabilityPaymentService/LiabilityPaymentConfirm</code></td><td>team payment +Rp 500.000 on the receiving account</td><td>✅ ok</td></tr>
<tr><td>14</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to see statistics<ul><li><b>group: account</b></li><li>add <b>type: account changes</b></li><li>owner adds capital Rp 2.000.000</li></ul></td><td>call API <code>FinancialAccountAnalyticService/MetricData</code></td><td>capital +Rp 2.000.000</td><td>✅ ok</td></tr>
<tr><td>15</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to see statistics<ul><li><b>group: change type</b></li><li>add <b>type: change types</b></li><li>expense Rp 200.000 from <code>Account 1</code> this month</li><li>restock Rp 300.000 paid from <code>Account 1</code> this month</li><li>team payment Rp 500.000 from <code>Account 1</code> this month</li></ul></td><td>add analytic metric</td><td>one row per change type with its amount</td><td>✅ ok</td></tr>
</table>

> 📝 **Capital (id 14)** — capital is recorded on the account itself, while prive and deposit are coming as expense types
> ([expense](../financial_account/expense.md), ids 36–39). Which of the two records the owner's money is not settled here.
