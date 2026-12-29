# Acceptance — inventory / warehouse_transfer

A selling team moves its own stock from warehouse A to warehouse B: the team opens the transfer, A processes and ships it,
B signs for the box and counts it in. The units leave A's book at create and are in transit until B accepts; broken,
missing and lost are the team's loss; the shipping cost is the team's expense, and a courier's charge at B's door is the
team's debt to B. Business: [warehouse_transfer.md](../../business/inventory/warehouse_transfer.md) ·
[decisions](../../business/inventory/warehouse_transfer_decision.md) · rules: [guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own: `Selling 1` owns the products and holds the four accounts,
`Warehouse 1` sends and `Warehouse 2` receives. Stock, prices and balances are the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `team: Warehouse 2` · `role:owner` · `role:admin` · `role:staff`
- `account: Account 1` · `bank BCA` · `Rp 0`
- `account: Account 2` · `bank BNI` · `Rp 0`
- `account: Account 3` · `wallet ShopeePay` · `Rp 0`
- `account: Account 4` · `cash` · `Rp 0`
- `product: Product 1` · `Selling 1`
- `supplier: Supplier 1` · `Selling 1`
- `rack: Rack 1` · `Warehouse 1`
- `rack: Rack 2` · `Warehouse 1`
- `rack: Rack 3` · `Warehouse 2`

## create

The selling team opens a transfer, fills its shipping cost while it can, calls it off or gives the box up.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>1</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to move stock to another warehouse<ul><li><code>Product 1</code> on <code>Rack 1</code>: 2 at Rp 10.000, then 3 at Rp 12.000</li><li>3 from <code>Warehouse 1</code> to <code>Warehouse 2</code></li><li>no shipping cost</li></ul></td><td>create transfer</td><td>transfer created, status created</td><td>✅ ok</td></tr>
<tr><td rowspan="6" valign="top">2</td><td rowspan="6" valign="top"><code>unittest</code></td><td rowspan="6" valign="top"><code>selling:owner</code> <code>selling:admin</code> <code>selling:cs</code><br>wants to move stock to another warehouse<ul><li><code>Product 1</code> on <code>Rack 1</code>: 2 at Rp 10.000, then 3 at Rp 12.000</li><li>3 from <code>Warehouse 1</code> to <code>Warehouse 2</code></li><li>no shipping cost</li></ul></td><td rowspan="6" valign="top">call API <code>WarehouseTransferService/WarehouseTransferCreate</code></td><td>ready stock of 1 product at <code>Warehouse 1</code> decreases</td><td>✅ ok</td></tr>
<tr><td>in transit on the products page increases</td><td>✅ ok</td></tr>
<tr><td>outgoing at <code>Warehouse 1</code>, incoming at <code>Warehouse 2</code></td><td>✅ ok</td></tr>
<tr><td>value worked out from <code>Warehouse 1</code>'s batch prices</td><td>✅ ok</td></tr>
<tr><td>sent recorded in transfer analytic metric</td><td>✅ ok</td></tr>
<tr><td><code>Product 1</code> listed on <code>Warehouse 2</code>'s product list, 0 on hand</td><td>✅ ok</td></tr>
<tr><td>3</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to move stock to another warehouse<ul><li><code>Product 1</code> 5 on <code>Rack 1</code> at Rp 10.000</li><li>2 from <code>Warehouse 1</code> to <code>Warehouse 2</code></li><li>shipping cost Rp 20.000 paid from <code>Account 1</code></li><li><code>Account 1</code> Rp 1.000.000</li></ul></td><td>create transfer</td><td>transfer created with shipping cost</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">4</td><td rowspan="3" valign="top"><code>integration</code></td><td rowspan="3" valign="top"><code>selling:owner</code> <code>selling:admin</code> <code>selling:cs</code><br>wants to move stock to another warehouse<ul><li><code>Product 1</code> 5 on <code>Rack 1</code> at Rp 10.000</li><li>2 from <code>Warehouse 1</code> to <code>Warehouse 2</code></li><li>shipping cost Rp 20.000 paid from <code>Account 1</code></li><li><code>Account 1</code> Rp 1.000.000</li></ul></td><td rowspan="3" valign="top">call API <code>WarehouseTransferService/WarehouseTransferCreate</code></td><td><code>Account 1</code> decreases by shipping cost</td><td>✅ ok</td></tr>
<tr><td>recorded in <code>Account 1</code>'s history as expense, naming the transfer</td><td>✅ ok</td></tr>
<tr><td>recorded in finance analytic metric</td><td>✅ ok</td></tr>
<tr><td>5</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to move stock to another warehouse<ul><li><code>Product 1</code> 3 on <code>Rack 1</code> of <code>Warehouse 1</code></li><li>5 to <code>Warehouse 2</code>, more than <code>Warehouse 1</code> holds</li></ul></td><td>create transfer</td><td>cannot create, says counts within the stock at <code>Warehouse 1</code></td><td>✅ ok</td></tr>
<tr><td>6</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>selling:cs</code><br>wants to move stock to another warehouse<ul><li><code>Product 1</code> 3 on <code>Rack 1</code> of <code>Warehouse 1</code></li><li>stock opname running on <code>Rack 1</code></li><li>1 to <code>Warehouse 2</code></li></ul></td><td>call API <code>WarehouseTransferService/WarehouseTransferCreate</code></td><td>cannot create, names the rack and the stock opname holding it</td><td>✅ ok</td></tr>
<tr><td>7</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to record the shipping cost<ul><li>status: process</li><li>no shipping cost yet</li><li>shipping cost Rp 20.000 typed, paid from <code>Account 1</code></li><li><code>Account 1</code> Rp 1.000.000</li></ul></td><td>edit transfer cost</td><td>shipping cost shown on the transfer</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">8</td><td rowspan="3" valign="top"><code>integration</code></td><td rowspan="3" valign="top"><code>selling:owner</code> <code>selling:admin</code> <code>selling:cs</code><br>wants to record the shipping cost<ul><li>status: process</li><li>no shipping cost yet</li><li>shipping cost Rp 20.000 typed, paid from <code>Account 1</code></li><li><code>Account 1</code> Rp 1.000.000</li></ul></td><td rowspan="3" valign="top">call API <code>WarehouseTransferService/WarehouseTransferUpdate</code></td><td><code>Account 1</code> decreases by shipping cost</td><td>✅ ok</td></tr>
<tr><td>recorded in <code>Account 1</code>'s history</td><td>✅ ok</td></tr>
<tr><td>recorded in finance analytic metric</td><td>✅ ok</td></tr>
<tr><td>9</td><td><code>integration</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>selling:cs</code><br>wants to record the shipping cost<ul><li>status: process</li><li>shipping cost changed from Rp 20.000 to Rp 25.000</li><li>same account <code>Account 1</code></li></ul></td><td>call API <code>WarehouseTransferService/WarehouseTransferUpdate</code></td><td><code>Account 1</code> decreases by the difference</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">10</td><td rowspan="2" valign="top"><code>integration</code></td><td rowspan="2" valign="top"><code>selling:owner</code> <code>selling:admin</code> <code>selling:cs</code><br>wants to record the shipping cost<ul><li>status: process</li><li>shipping cost Rp 20.000 paid from <code>Account 1</code></li><li>account changed to <code>Account 3</code></li><li><code>Account 3</code> Rp 500.000</li></ul></td><td rowspan="2" valign="top">call API <code>WarehouseTransferService/WarehouseTransferUpdate</code></td><td>shipping cost back into <code>Account 1</code></td><td>✅ ok</td></tr>
<tr><td>shipping cost out of <code>Account 3</code></td><td>✅ ok</td></tr>
<tr><td>11</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to record the shipping cost<ul><li>status: accepted</li></ul></td><td>edit transfer cost</td><td>edit cost not offered</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">12</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to call a transfer off<ul><li>status: created</li><li>2 of <code>Product 1</code> from <code>Warehouse 1</code> to <code>Warehouse 2</code></li><li>shipping cost Rp 20.000 paid from <code>Account 1</code></li><li>reason</li></ul></td><td rowspan="2" valign="top">cancel transfer</td><td>status cancelled</td><td>✅ ok</td></tr>
<tr><td>reason recorded in transfer timeline</td><td>✅ ok</td></tr>
<tr><td>13</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>selling:cs</code><br>wants to call a transfer off<ul><li>status: created</li><li>2 of <code>Product 1</code> from <code>Warehouse 1</code> to <code>Warehouse 2</code></li><li>shipping cost Rp 20.000 paid from <code>Account 1</code></li><li>reason</li></ul></td><td>call API <code>WarehouseTransferService/WarehouseTransferCancel</code></td><td>ready stock of 1 product back at <code>Warehouse 1</code></td><td>✅ ok</td></tr>
<tr><td>14</td><td><code>integration</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>selling:cs</code><br>wants to call a transfer off<ul><li>status: created</li><li>2 of <code>Product 1</code> from <code>Warehouse 1</code> to <code>Warehouse 2</code></li><li>shipping cost Rp 20.000 paid from <code>Account 1</code></li><li>reason</li></ul></td><td>call API <code>WarehouseTransferService/WarehouseTransferCancel</code></td><td>shipping cost back into <code>Account 1</code></td><td>✅ ok</td></tr>
<tr><td>15</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to call a transfer off<ul><li>status: process</li></ul></td><td>cancel transfer</td><td>cancel not offered</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">16</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to give a box up<ul><li>status: shipped</li><li>2 of <code>Product 1</code> from <code>Warehouse 1</code> to <code>Warehouse 2</code></li><li>shipping cost Rp 20.000 paid from <code>Account 1</code></li><li>reason</li></ul></td><td rowspan="2" valign="top">mark lost transfer</td><td>status lost</td><td>✅ ok</td></tr>
<tr><td>reason recorded in transfer timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">17</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:owner</code> <code>selling:admin</code> <code>selling:cs</code><br>wants to give a box up<ul><li>status: shipped</li><li>2 of <code>Product 1</code> from <code>Warehouse 1</code> to <code>Warehouse 2</code></li><li>shipping cost Rp 20.000 paid from <code>Account 1</code></li><li>reason</li></ul></td><td rowspan="2" valign="top">call API <code>WarehouseTransferService/WarehouseTransferMarkLost</code></td><td>shipping cost not returned to <code>Account 1</code></td><td>✅ ok</td></tr>
<tr><td>units still in transit</td><td>✅ ok</td></tr>
</table>

## send

Warehouse A confirms the transfer, picks it, and hands the box over.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">18</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to send a transfer<ul><li><code>Warehouse 1</code></li><li>status: created</li><li><code>Product 1</code> 2 on <code>Rack 1</code> and 6 on <code>Rack 2</code></li><li>4 to <code>Warehouse 2</code></li></ul></td><td rowspan="2" valign="top">process transfer</td><td>status process</td><td>✅ ok</td></tr>
<tr><td>pick list names the racks to take from</td><td>✅ ok</td></tr>
<tr><td>19</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to send a transfer<ul><li><code>Warehouse 1</code></li><li>status: created</li><li><code>Product 1</code> 2 on <code>Rack 1</code> and 6 on <code>Rack 2</code></li><li>4 to <code>Warehouse 2</code></li></ul></td><td>call API <code>WarehouseTransferService/WarehouseTransferProcess</code></td><td>selling team can no longer cancel</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">20</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to send a transfer<ul><li><code>Warehouse 1</code></li><li>status: process</li><li>courier</li><li>tracking number</li><li>label photo</li></ul></td><td rowspan="2" valign="top">ship transfer</td><td>status shipped</td><td>✅ ok</td></tr>
<tr><td>label photo opens for the selling team and <code>Warehouse 2</code></td><td>✅ ok</td></tr>
<tr><td>21</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to send a transfer<ul><li><code>Warehouse 1</code></li><li>status: process</li><li>courier</li><li>tracking number</li><li>label photo</li></ul></td><td>call API <code>WarehouseTransferService/WarehouseTransferShip</code></td><td>courier and tracking number shown to the selling team and <code>Warehouse 2</code></td><td>✅ ok</td></tr>
<tr><td>22</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to send a transfer<ul><li><code>Warehouse 1</code></li><li>status: process</li><li>own vehicle</li><li>no courier, tracking number or label photo</li></ul></td><td>call API <code>WarehouseTransferService/WarehouseTransferShip</code></td><td>status shipped, without a courier</td><td>✅ ok</td></tr>
</table>

## receive

Warehouse B signs for the box, counts it in, and corrects a wrong count.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>23</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to receive a transfer<ul><li><code>Warehouse 2</code></li><li>status: shipped</li></ul></td><td>arrive transfer</td><td>status arrived</td><td>✅ ok</td></tr>
<tr><td>24</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to receive a transfer<ul><li><code>Warehouse 2</code></li><li>status: shipped</li></ul></td><td>call API <code>WarehouseTransferService/WarehouseTransferArrive</code></td><td>ready stock at <code>Warehouse 2</code> unchanged</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">25</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to receive a transfer<ul><li><code>Warehouse 2</code></li><li>status: lost</li><li>box turned up</li></ul></td><td rowspan="2" valign="top">call API <code>WarehouseTransferService/WarehouseTransferArrive</code></td><td>status arrived</td><td>✅ ok</td></tr>
<tr><td>lost, then arrived, in transfer timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">26</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to count a transfer in<ul><li><code>Warehouse 2</code></li><li>status: arrived</li><li>2 of <code>Product 1</code> sent at Rp 10.000 from <code>Supplier 1</code>, expiring 31 Mar 2027</li><li>all arrived</li><li>put away on <code>Rack 3</code></li><li>no courier charge</li></ul></td><td rowspan="2" valign="top">accept transfer</td><td>status accepted</td><td>✅ ok</td></tr>
<tr><td><code>Product 1</code> listed on <code>Warehouse 2</code>'s Produk with 2 on hand</td><td>✅ ok</td></tr>
<tr><td rowspan="5" valign="top">27</td><td rowspan="5" valign="top"><code>unittest</code></td><td rowspan="5" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to count a transfer in<ul><li><code>Warehouse 2</code></li><li>status: arrived</li><li>2 of <code>Product 1</code> sent at Rp 10.000 from <code>Supplier 1</code>, expiring 31 Mar 2027</li><li>all arrived</li><li>put away on <code>Rack 3</code></li><li>no courier charge</li></ul></td><td rowspan="5" valign="top">call API <code>WarehouseTransferService/WarehouseTransferAccept</code></td><td>ready stock of 1 product at <code>Warehouse 2</code> increases</td><td>✅ ok</td></tr>
<tr><td>units on the rack they were put away on</td><td>✅ ok</td></tr>
<tr><td>batch at <code>Warehouse 2</code> with <code>Warehouse 1</code>'s price, expiry and supplier</td><td>✅ ok</td></tr>
<tr><td>in transit on the products page decreases</td><td>✅ ok</td></tr>
<tr><td>received recorded in transfer analytic metric</td><td>✅ ok</td></tr>
<tr><td>28</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to count a transfer in<ul><li><code>Warehouse 2</code></li><li>status: shipped</li><li>all arrived</li></ul></td><td>call API <code>WarehouseTransferService/WarehouseTransferAccept</code></td><td>status accepted, without signing for the box first</td><td>✅ ok</td></tr>
<tr><td>29</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to count a transfer in<ul><li><code>Warehouse 2</code></li><li>status: arrived</li><li>4 of <code>Product 1</code> sent at Rp 10.000</li><li>1 broken</li><li>1 missing</li><li>notes</li></ul></td><td>accept transfer</td><td>broken and missing rows, with their notes</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">30</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to count a transfer in<ul><li><code>Warehouse 2</code></li><li>status: arrived</li><li>4 of <code>Product 1</code> sent at Rp 10.000</li><li>1 broken</li><li>1 missing</li><li>notes</li></ul></td><td rowspan="2" valign="top">call API <code>WarehouseTransferService/WarehouseTransferAccept</code></td><td>broken or missing value shown as the team's loss</td><td>✅ ok</td></tr>
<tr><td>ready stock at <code>Warehouse 2</code> increases by the good units only</td><td>✅ ok</td></tr>
<tr><td>31</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to count a transfer in<ul><li><code>Warehouse 2</code></li><li>status: arrived</li><li>courier charge Rp 15.000 at the door</li></ul></td><td>accept transfer</td><td>courier charge shown on the transfer</td><td>✅ ok</td></tr>
<tr><td>32</td><td><code>integration</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to count a transfer in<ul><li><code>Warehouse 2</code></li><li>status: arrived</li><li>courier charge Rp 15.000 at the door</li></ul></td><td>call API <code>WarehouseTransferService/WarehouseTransferAccept</code></td><td>selling team's debt to <code>Warehouse 2</code> increases</td><td>✅ ok</td></tr>
<tr><td>33</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to count a transfer in<ul><li><code>Warehouse 2</code></li><li>status: arrived</li><li>3 of <code>Product 1</code> from 2 batches at <code>Warehouse 1</code>: 2 at Rp 10.000, 1 at Rp 12.000</li></ul></td><td>call API <code>WarehouseTransferService/WarehouseTransferAccept</code></td><td>2 batches at <code>Warehouse 2</code>, each at its own price</td><td>✅ ok</td></tr>
<tr><td>34</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to correct a received count<ul><li><code>Warehouse 2</code></li><li>status: accepted</li><li>counted 5</li><li>really 4</li><li>reason</li></ul></td><td>correct received count transfer</td><td>arrived count 4</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">35</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to correct a received count<ul><li><code>Warehouse 2</code></li><li>status: accepted</li><li>counted 5</li><li>really 4</li><li>reason</li></ul></td><td rowspan="3" valign="top">call API <code>WarehouseTransferService/WarehouseTransferReceivedCountCorrect</code></td><td>ready stock at <code>Warehouse 2</code> decreases by 1</td><td>✅ ok</td></tr>
<tr><td>correction and its reason shown on the transfer</td><td>✅ ok</td></tr>
<tr><td>received adjusted in transfer analytic metric</td><td>✅ ok</td></tr>
</table>

## send several

Warehouse A ticks several transfers, picks them in one walk, scans the boxes into the *Pindai Paket* tab and ships them
together, each box's label scanned into its own field
([several-transfers-are-picked-in-one-walk](../../technical/frontend/warehouse_transfer_decision.md#several-transfers-are-picked-in-one-walk),
[scanned-boxes-sort-themselves-by-status](../../technical/frontend/warehouse_transfer_decision.md#scanned-boxes-sort-themselves-by-status),
[a-bulk-act-answers-box-by-box](../../technical/frontend/warehouse_transfer_decision.md#a-bulk-act-answers-box-by-box)).
Each transfer is its own process and ship call, as in [send](#send).

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">36</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to send several transfers<ul><li><code>Warehouse 1</code></li><li>status: created</li><li>2 transfers to <code>Warehouse 2</code></li><li><code>Product 1</code> on <code>Rack 1</code> and <code>Rack 2</code></li><li>both ticked</li></ul></td><td rowspan="2" valign="top">process transfer</td><td>both transfers status process</td><td>✅ ok</td></tr>
<tr><td>one pick list names the racks of both</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">37</td><td rowspan="3" valign="top"><code>e2e</code></td><td rowspan="3" valign="top"><code>warehouse:owner</code><br>wants to send several transfers<ul><li><code>Warehouse 1</code></li><li>status: process</li><li>2 transfers</li><li>courier</li><li>a label scanned for each</li></ul></td><td rowspan="3" valign="top">ship transfer</td><td>both transfers status shipped</td><td>✅ ok</td></tr>
<tr><td>each transfer with the tracking number scanned for it</td><td>✅ ok</td></tr>
<tr><td>courier on both</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">38</td><td rowspan="3" valign="top"><code>frontend</code></td><td rowspan="3" valign="top"><code>warehouse:owner</code><br>wants to send several transfers<ul><li><code>Warehouse 1</code></li><li>status: process</li><li>3 transfers waiting</li><li>labels scanned</li></ul></td><td rowspan="3" valign="top">ship transfer</td><td>each scan fills the next transfer with no number</td><td>✅ ok</td></tr>
<tr><td>same label scanned twice refused on the second transfer</td><td>✅ ok</td></tr>
<tr><td>transfer's own number scanned adds it, ticked, under <code>Outgoing - Processed</code></td><td>✅ ok</td></tr>
</table>

## corrected count on the list

Warehouse B corrects a received count on the transfer's page, as in [receive](#receive) — the transfer list keeps the
correction itself off its rows
([the-received-count-prototype-is-accepted](../../business/inventory/adjustment_decision.md#the-received-count-prototype-is-accepted)) —
and the transfer's row on B's list then counts the units the correction took out with the door's missing, under the
transfer's existing *Kurang* word
([a-wrong-stock-in-is-a-received-count-correction](../../business/inventory/adjustment_decision.md#a-wrong-stock-in-is-a-received-count-correction)),
as the restock list does ([restock.md given 86](restock.md#correct-from-the-list)).

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>39</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to correct a received count<ul><li><code>Warehouse 2</code></li><li>status: accepted</li><li>all arrived: 10 of 10</li><li>received count too high: 8</li><li><code>Product 1</code></li><li>reason</li></ul></td><td>correct received count transfer</td><td>missing items shown on its row</td><td>✅ ok</td></tr>
</table>
