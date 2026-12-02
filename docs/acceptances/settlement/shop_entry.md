# Acceptance — settlement / shop_entry

The settlement rows addressed to a shop rather than to an order — withdrawals, shop-level fees, and imported rows that
match no order — read on **Penyelesaian › Entri Toko** (`/settlement/shop-entries`) and corrected by a reversing row
(a row is never edited). The window is the day a row was learned, not the day it belongs to. Business:
[context.md](../../business/settlement/context.md) · rules: [guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own; `Shop 1` sells on Shopee, `Shop 2` on TikTok. Every entry
is the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`

## shop entries

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">1</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to see money not tied to an order<ul><li>withdrawal Rp 300.000 imported on <code>Shop 1</code></li><li>shop ads fee Rp 20.000 on <code>Shop 1</code></li><li>imported row with no order: payout Rp 75.000 on <code>Shop 1</code></li></ul></td><td rowspan="2" valign="top">open menu <code>Settlement ▸ Shop Entries</code></td><td>withdrawal, ads fee and unmatched row shown as rows</td><td>✅ ok</td></tr>
<tr><td>imported row links to its statement</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to see money not tied to an order<ul><li>withdrawal Rp 300.000 imported on <code>Shop 1</code></li><li>shop ads fee Rp 20.000 on <code>Shop 1</code></li><li>imported row with no order: payout Rp 75.000 on <code>Shop 1</code></li></ul></td><td>open menu <code>Settlement ▸ Shop Entries</code></td><td>unmatched row shows its Order ID with order not found</td><td>✅ ok</td></tr>
<tr><td>3</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to see money not tied to an order<ul><li>withdrawal Rp 300.000 imported on <code>Shop 1</code></li><li>shop ads fee Rp 20.000 on <code>Shop 1</code></li><li>imported row with no order: payout Rp 75.000 on <code>Shop 1</code></li></ul></td><td>call API <code>SettlementService/ShopSettlementEntryList</code></td><td>withdrawal counted in withdrawn, not in received</td><td>✅ ok</td></tr>
<tr><td>4</td><td><code>integration</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to see money not tied to an order<ul><li>imported row matching 2 active orders of <code>Shop 1</code>: payout Rp 50.000</li></ul></td><td>call API <code>SettlementImporterService/ShopeeSettlementImport</code></td><td>row shows its Order ID and both orders</td><td>✅ ok</td></tr>
<tr><td>5</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to see money not tied to an order<ul><li>payout Rp 40.000 on <code>Shop 1</code></li><li>entry belongs to 3 Nov</li><li>learned 10 Nov</li></ul></td><td>open menu <code>Settlement ▸ Shop Entries</code></td><td>shown on 10 Nov with for 3 Nov</td><td>✅ ok</td></tr>
<tr><td>6</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to find a shop's entries<ul><li><code>Shop 1</code>: withdrawal Rp 100.000, ads fees Rp 20.000 and Rp 7.000, payout Rp 60.000</li><li><code>Shop 2</code>: ads fee Rp 30.000, withdrawal Rp 50.000</li><li>filter shop: <code>Shop 1</code></li><li>filter kind: <code>ads fee</code></li></ul></td><td>filter shop entries</td><td>filter kept after reload</td><td>✅ ok</td></tr>
<tr><td>7</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to find a shop's entries<ul><li><code>Shop 1</code>: withdrawal Rp 100.000, ads fees Rp 20.000 and Rp 7.000, payout Rp 60.000</li><li><code>Shop 2</code>: ads fee Rp 30.000, withdrawal Rp 50.000</li><li>filter shop: <code>Shop 1</code></li><li>filter kind: <code>ads fee</code></li></ul></td><td>call API <code>SettlementService/ShopSettlementEntryList</code></td><td>cards total only the filtered rows</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">8</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to undo a wrong shop entry<ul><li>payout Rp 60.000 on <code>Shop 2</code></li><li>ads fee Rp 25.000 imported on <code>Shop 2</code>, the wrong shop</li></ul></td><td rowspan="2" valign="top">reverse shop entry</td><td>reversing row added on the same shop</td><td>✅ ok</td></tr>
<tr><td>original shown as reversed</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">9</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:owner</code> <code>selling:admin</code><br>wants to undo a wrong shop entry<ul><li>payout Rp 60.000 on <code>Shop 2</code></li><li>ads fee Rp 25.000 imported on <code>Shop 2</code>, the wrong shop</li></ul></td><td rowspan="2" valign="top">call API <code>SettlementWriteService/SettlementPost</code></td><td>received back to before</td><td>✅ ok</td></tr>
<tr><td>settlement analytic metric back to before</td><td>✅ ok</td></tr>
<tr><td>10</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to undo a wrong shop entry<ul><li>ads fee Rp 15.000 on <code>Shop 1</code></li><li>already reversed</li></ul></td><td>reverse shop entry</td><td>cannot reverse it again</td><td>✅ ok</td></tr>
<tr><td>11</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to undo a wrong shop entry<ul><li>ads fee Rp 18.000 on <code>Shop 1</code></li><li>reversed by 2 people at once</li></ul></td><td>call API <code>SettlementWriteService/SettlementPost</code></td><td>reversed once</td><td>✅ ok</td></tr>
</table>
