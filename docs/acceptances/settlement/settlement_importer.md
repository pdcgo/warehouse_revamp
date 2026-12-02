# Acceptance — settlement / settlement_importer

A shop's statement from the platform, uploaded on **Penyelesaian › Impor**: each row posts to the order its ref finds, or
to the shop. Business: [settlement_importer.md](../../business/settlement/settlement_importer.md) · rules:
[guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own; `Shop 1` sells on Shopee, `Shop 2` on TikTok, each with a
primary CS. Every statement and the orders it names are the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`

## import

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>1</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to record the platform's payouts<ul><li><code>Shop 1</code> Shopee statement</li><li>refs on 2 orders of <code>Shop 1</code>, each sold Rp 100.000</li><li>payouts Rp 85.000 and Rp 90.000</li></ul></td><td>import settlement</td><td>payout shown in each order's settlement as from import</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to record the platform's payouts<ul><li><code>Shop 1</code> Shopee statement</li><li>refs on 2 orders of <code>Shop 1</code>, each sold Rp 100.000</li><li>payouts Rp 85.000 and Rp 90.000</li></ul></td><td>import settlement</td><td>deductions shown after the payout arrives</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">3</td><td rowspan="2" valign="top"><code>integration</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to record the platform's payouts<ul><li><code>Shop 1</code> Shopee statement</li><li>refs on 2 orders of <code>Shop 1</code>, each sold Rp 100.000</li><li>payouts Rp 85.000 and Rp 90.000</li></ul></td><td rowspan="2" valign="top">call API <code>SettlementImporterService/ShopeeSettlementImport</code></td><td>report recorded by shop and period</td><td>✅ ok</td></tr>
<tr><td>recorded in settlement analytic metric</td><td>✅ ok</td></tr>
<tr><td>4</td><td><code>integration</code></td><td><code>selling:all</code><br>wants to record the platform's payouts<ul><li><code>Shop 1</code> Shopee statement</li><li>payout Rp 60.000 on a ref with no order</li></ul></td><td>call API <code>SettlementImporterService/ShopeeSettlementImport</code></td><td>row posted to the shop</td><td>✅ ok</td></tr>
<tr><td>5</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to record the platform's payouts<ul><li><code>Shop 1</code> Shopee statement</li><li>payout Rp 80.000 on an order of <code>Shop 1</code></li><li>same file twice</li></ul></td><td>call API <code>SettlementImporterService/ShopeeSettlementImport</code></td><td>nothing posted twice</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">6</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to record the platform's payouts<ul><li><code>Shop 1</code> Shopee statement</li><li>payout Rp 70.000 on an order of <code>Shop 1</code></li><li>payout Rp 60.000 on an order of <code>Shop 2</code></li></ul></td><td rowspan="2" valign="top">import settlement</td><td>whole file refused</td><td>✅ ok</td></tr>
<tr><td>message names the other shop</td><td>✅ ok</td></tr>
<tr><td>7</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to record the platform's payouts<ul><li><code>Shop 1</code> Shopee statement</li><li>payout Rp 70.000 on an order of <code>Shop 1</code></li><li>payout Rp 60.000 on an order of <code>Shop 2</code></li></ul></td><td>call API <code>SettlementImporterService/ShopeeSettlementImport</code></td><td>nothing posted</td><td>✅ ok</td></tr>
<tr><td>8</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to record the platform's payouts<ul><li><code>Shop 1</code> Shopee statement</li><li>failed withdrawal Rp 50.000 and its return</li></ul></td><td>call API <code>SettlementImporterService/ShopeeSettlementImport</code></td><td>both skipped</td><td>✅ ok</td></tr>
<tr><td>9</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to record the platform's payouts<ul><li><code>Shop 2</code> TikTok statement</li><li>order row Rp 97.000 and logistics reimbursement Rp 8.000, both with the order's related order ID</li></ul></td><td>call API <code>SettlementImporterService/TiktokSettlementImport</code></td><td>rows matched by related order ID</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">10</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to record the platform's payouts<ul><li><code>Shop 1</code> Shopee statement</li><li>page closed / reloaded / changed during import</li></ul></td><td rowspan="2" valign="top">call API <code>SettlementImporterService/ShopeeSettlementImport</code></td><td>import still processed until finish</td><td>✅ ok</td></tr>
<tr><td>result shown in the import list</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">11</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to record the platform's payouts<ul><li><code>Shop 1</code> Shopee shop</li><li>TikTok statement</li></ul></td><td rowspan="2" valign="top">call API <code>SettlementImporterService/ShopeeSettlementImport</code></td><td>file refused</td><td>✅ ok</td></tr>
<tr><td>nothing posted</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">12</td><td rowspan="2" valign="top"><code>integration</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to record the platform's payouts<ul><li><code>Shop 1</code> Shopee statement</li><li>successful withdrawal Rp 150.000</li></ul></td><td rowspan="2" valign="top">call API <code>SettlementImporterService/ShopeeSettlementImport</code></td><td>withdrawal recorded to the shop</td><td>✅ ok</td></tr>
<tr><td>withdrawal recorded in finance analytic metric</td><td>✅ ok</td></tr>
<tr><td>13</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to check what an import did<ul><li><code>Shop 1</code> Shopee statement imported</li><li>payouts Rp 85.000 and Rp 90.000 on 2 orders of <code>Shop 1</code></li><li>payout Rp 60.000 on a ref with no order</li><li>failed withdrawal Rp 50.000 and its return</li><li>fee Rp 1.500 of a type nobody has mapped</li></ul></td><td>open import detail</td><td>each row shown with its result</td><td>✅ ok</td></tr>
</table>
