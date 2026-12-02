# Acceptance — inventory / opname

A **Stock Opname** checks the shelves against the system: the warehouse owner or admin starts a count over all racks, one
team, one product or one rack; the rows it takes are locked — goods do not move on them — until the count is finalized
or cancelled. One count runs per warehouse at a time. Business: [opname.md](../../business/inventory/opname.md) ·
[decisions](../../business/inventory/opname_decision.md) · rules: [guide.md](../guide.md)

## seed

Every given starts from this, in teams of their own. A product's stock, price and batch are the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Selling 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `team: Warehouse 2`
- `product: Product 1` · `Selling 1`
- `product: Product 2` · `Selling 1`
- `product: Product 3` · `Selling 1`
- `product: Product 4` · `Selling 2`
- `rack: Rack 1` · `Warehouse 1`
- `rack: Rack 2` · `Warehouse 1`
- `rack: Rack 3` · `Warehouse 1`

## create

The owner or admin plans a count; its rows are taken from what the system records and locked.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">1</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to check the shelves against the system<ul><li>plan: all racks</li><li><code>Rack 1</code>, <code>Rack 2</code> and <code>Rack 3</code>, <code>Rack 3</code> empty</li><li><code>Product 1</code> 5 on <code>Rack 1</code></li><li><code>Product 2</code> at 0 in system on <code>Rack 1</code>, 3 on <code>Rack 2</code></li></ul></td><td rowspan="2" valign="top">create opname</td><td>count started, status active</td><td>✅ ok</td></tr>
<tr><td>every rack listed, the empty one too</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>frontend</code></td><td><code>warehouse:staff</code><br>wants to check the shelves against the system<ul><li>plan: all racks</li><li><code>Rack 1</code>, <code>Rack 2</code> and <code>Rack 3</code>, <code>Rack 3</code> empty</li><li><code>Product 1</code> 5 on <code>Rack 1</code></li><li><code>Product 2</code> at 0 in system on <code>Rack 1</code>, 3 on <code>Rack 2</code></li></ul></td><td>create opname</td><td>staff see its racks to count</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">3</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to check the shelves against the system<ul><li>plan: all racks</li><li><code>Rack 1</code>, <code>Rack 2</code> and <code>Rack 3</code>, <code>Rack 3</code> empty</li><li><code>Product 1</code> 5 on <code>Rack 1</code></li><li><code>Product 2</code> at 0 in system on <code>Rack 1</code>, 3 on <code>Rack 2</code></li></ul></td><td rowspan="2" valign="top">call API <code>OpnameService/OpnameSessionCreate</code></td><td>a row per product on each rack, those at 0 in system included</td><td>⬜ untested</td></tr>
<tr><td>nothing else can be done to it there: no move, sample, adjustment, put-away or found report</td><td>⬜ untested</td></tr>
<tr><td>4</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to order a product being counted<ul><li>count of all racks active in <code>Warehouse 1</code></li><li><code>Product 1</code> 5 on <code>Rack 1</code>, only there</li></ul></td><td>call API <code>OrderTransactionService/OrderTransactionCreate</code></td><td>a product on a counted rack cannot be ordered, the refusal names the count</td><td>⬜ untested</td></tr>
<tr><td>5</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to move a product being counted<ul><li>count of all racks active in <code>Warehouse 1</code></li><li><code>Product 1</code> 5 on <code>Rack 1</code>, only there</li><li>an order of <code>Product 1</code> taken before the count</li><li>transfer to <code>Warehouse 2</code></li></ul></td><td>call API <code>WarehouseTransferService/WarehouseTransferCreate</code> <code>OrderTransactionService/OrderTransactionRelease</code></td><td>nothing else can be done to it there: no transfer or cancel</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">6</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to check the shelves against the system<ul><li>plan: one team, <code>Selling 1</code></li><li><code>Product 1</code> 5 on <code>Rack 1</code>, <code>Product 2</code> 5 on <code>Rack 2</code></li><li><code>Selling 2</code>'s <code>Product 4</code> 5 on <code>Rack 1</code></li></ul></td><td rowspan="2" valign="top">call API <code>OpnameService/OpnameSessionCreate</code></td><td>only team <code>Selling 1</code>'s products in the rows</td><td>⬜ untested</td></tr>
<tr><td>the other team's product not locked</td><td>⬜ untested</td></tr>
<tr><td>7</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to check the shelves against the system<ul><li>plan: one product, <code>Product 1</code></li><li><code>Product 1</code> 2 on <code>Rack 1</code>, 3 on <code>Rack 2</code></li></ul></td><td>call API <code>OpnameService/OpnameSessionCreate</code></td><td>both racks listed with the product</td><td>⬜ untested</td></tr>
<tr><td>8</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to check the shelves against the system<ul><li>plan: one rack, <code>Rack 1</code></li><li><code>Rack 1</code> holds <code>Product 1</code></li><li><code>Product 1</code> also on <code>Rack 2</code></li></ul></td><td>call API <code>OpnameService/OpnameSessionCreate</code></td><td><code>Product 1</code> counted on <code>Rack 2</code> too</td><td>⬜ untested</td></tr>
<tr><td>9</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to check the shelves against the system<ul><li>plan: one rack, <code>Rack 3</code></li><li><code>Rack 3</code> empty</li></ul></td><td>create opname</td><td>cannot start, nothing to count</td><td>⬜ untested</td></tr>
<tr><td>10</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to check the shelves against the system<ul><li>an earlier count in this warehouse not yet finalized or cancelled</li></ul></td><td>create opname</td><td>cannot start, names the earlier count</td><td>⬜ untested</td></tr>
</table>

## count

Anyone in the warehouse counts rack by rack, blind: the system figure shows only once a count is in, a difference
becomes a draft that needs its reason, and the owner or admin can send a counted row back.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">11</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to count a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system</li><li>counted 5</li></ul></td><td rowspan="2" valign="top">count row</td><td>system figure shown only after the count is in</td><td>✅ ok</td></tr>
<tr><td>says it matches the system, nothing to explain</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">12</td><td rowspan="3" valign="top"><code>frontend</code></td><td rowspan="3" valign="top"><code>warehouse:owner</code><br>wants to count a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system</li><li>counted 3</li></ul></td><td rowspan="3" valign="top">count row</td><td>system figure and difference −2 shown</td><td>⬜ untested</td></tr>
<tr><td>a lost draft of 2 from the system, waiting for its reason</td><td>⬜ untested</td></tr>
<tr><td>can count again one more time (recount once)</td><td>⬜ untested</td></tr>
<tr><td>13</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to count a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system</li><li>counted 7</li></ul></td><td>call API <code>OpnameService/OpnameRowCount</code></td><td>a surplus draft of 2, waiting for its reason</td><td>⬜ untested</td></tr>
<tr><td>14</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to count a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system</li><li>counted 3</li><li>recounted 4</li></ul></td><td>recount row</td><td>the recount replaces the count, difference −1</td><td>✅ ok</td></tr>
<tr><td>15</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to count a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system</li><li>counted 3</li><li>recounted 4</li></ul></td><td>recount row</td><td>cannot count a third time, recount once no longer shown</td><td>⬜ untested</td></tr>
<tr><td rowspan="3" valign="top">16</td><td rowspan="3" valign="top"><code>e2e</code></td><td rowspan="3" valign="top"><code>warehouse:owner</code><br>wants to count a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system</li><li>counted 3</li><li>1 broken</li><li>reasons for broken and lost</li></ul></td><td rowspan="3" valign="top">mark row counted</td><td>row counted</td><td>✅ ok</td></tr>
<tr><td>read-only to the counter</td><td>✅ ok</td></tr>
<tr><td>the admin sees it counted, with who counted it</td><td>✅ ok</td></tr>
<tr><td>17</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to count a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system</li><li>counted 3</li><li>1 broken</li><li>reasons for broken and lost</li></ul></td><td>call API <code>OpnameService/OpnameRowMarkCounted</code></td><td>drafts broken 1 and lost 1, each with its reason</td><td>⬜ untested</td></tr>
<tr><td>18</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to count a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system</li><li>counted 3</li><li>no reason for lost</li></ul></td><td>mark row counted</td><td>cannot mark counted, says every draft needs a reason</td><td>⬜ untested</td></tr>
<tr><td>19</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to count a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system</li><li>counted 7</li><li>reason for surplus</li></ul></td><td>call API <code>OpnameService/OpnameRowMarkCounted</code></td><td>surplus draft 2 with its reason</td><td>⬜ untested</td></tr>
<tr><td>20</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to count a rack<ul><li><code>Rack 1</code></li><li><code>Product 1</code> 5 in system</li><li>counted 5</li></ul></td><td>call API <code>OpnameService/OpnameRowMarkCounted</code></td><td>row counted, no drafts</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">21</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to count a rack<ul><li><code>Rack 1</code></li><li><code>Product 2</code> not in <code>Rack 1</code>'s list</li><li><code>Product 2</code> on <code>Rack 2</code> in system</li></ul></td><td rowspan="2" valign="top">add found product</td><td><code>Product 2</code> added on <code>Rack 1</code> at 0 in system</td><td>✅ ok</td></tr>
<tr><td><code>Product 2</code> on <code>Rack 2</code> joins the count</td><td>✅ ok</td></tr>
<tr><td>22</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to count a rack<ul><li><code>Rack 1</code></li><li><code>Product 3</code></li><li>its team never had it in this warehouse</li></ul></td><td>add found product</td><td><code>Product 3</code> not offered to pick, only products this warehouse has held</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">23</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants a row counted again<ul><li><code>Rack 1</code></li><li><code>Product 1</code> counted</li><li>drafts written</li></ul></td><td rowspan="2" valign="top">send back row</td><td>row back to not counted</td><td>✅ ok</td></tr>
<tr><td><code>Product 1</code> needs to be counted again</td><td>✅ ok</td></tr>
<tr><td>24</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants a row counted again<ul><li><code>Rack 1</code></li><li><code>Product 1</code> counted</li><li>drafts written</li></ul></td><td>call API <code>OpnameService/OpnameRowSendBack</code></td><td>its count and drafts cleared</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">25</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants a row counted again<ul><li><code>Rack 1</code></li><li><code>Product 1</code> counted 3</li><li>recounted 4</li><li>no third count left</li><li>marked counted</li></ul></td><td rowspan="2" valign="top">call API <code>OpnameService/OpnameRowSendBack</code></td><td>row back to not counted</td><td>⬜ untested</td></tr>
<tr><td><code>Product 1</code> needs to be counted again, with one recount</td><td>⬜ untested</td></tr>
</table>

## finalize

An owner or admin who counted nothing in the count settles it: broken and lost are recorded at their batch price and the
warehouse owes the selling team for them, a surplus first claims an old loss back, a −1 and a +1 of one product is a move.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>26</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to settle a count<ul><li>every row counted</li><li>all match the system</li></ul></td><td>finalize opname</td><td>says it only releases the racks, no stock or debt changes</td><td>⬜ untested</td></tr>
<tr><td>27</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to settle a count<ul><li>every row counted</li><li>all match the system</li></ul></td><td>call API <code>OpnameService/OpnameSessionFinalize</code></td><td>count finalized, status finished</td><td>⬜ untested</td></tr>
<tr><td>28</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to order a product after a count<ul><li>every row counted</li><li>all match the system</li><li>count finalized</li><li><code>Product 1</code> 5 on <code>Rack 1</code></li></ul></td><td>call API <code>OrderTransactionService/OrderTransactionCreate</code></td><td>the counted products can be ordered again</td><td>⬜ untested</td></tr>
<tr><td>29</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to settle a count<ul><li><code>Product 1</code> 5 in system, its batch at Rp 10.000</li><li>counted 3</li><li>1 broken</li><li>1 lost</li><li>reasons written</li></ul></td><td>finalize opname</td><td>preview shows what posts and what the warehouse owes, before confirming</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">30</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to settle a count<ul><li><code>Product 1</code> 5 in system, its batch at Rp 10.000</li><li>counted 3</li><li>1 broken</li><li>1 lost</li><li>reasons written</li></ul></td><td rowspan="3" valign="top">call API <code>OpnameService/OpnameSessionFinalize</code></td><td>ready stock of <code>Product 1</code> decreases by 2</td><td>⬜ untested</td></tr>
<tr><td>broken 1 and lost 1 recorded at their batch price</td><td>⬜ untested</td></tr>
<tr><td>recorded in lost stock analytic metric</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">31</td><td rowspan="2" valign="top"><code>integration</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to settle a count<ul><li><code>Product 1</code> 5 in system, its batch at Rp 10.000</li><li>counted 3</li><li>1 broken</li><li>1 lost</li><li>reasons written</li></ul></td><td rowspan="2" valign="top">call API <code>OpnameService/OpnameSessionFinalize</code></td><td>the warehouse owes the selling team for broken and lost</td><td>⬜ untested</td></tr>
<tr><td>stock loss on the warehouse's daily statement</td><td>⬜ untested</td></tr>
<tr><td rowspan="3" valign="top">32</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to settle a count<ul><li><code>Product 1</code></li><li><code>Rack 1</code> 1 under</li><li><code>Rack 2</code> 1 over</li></ul></td><td rowspan="3" valign="top">call API <code>OpnameService/OpnameSessionFinalize</code></td><td>recorded as a move between racks, no debt changes</td><td>⬜ untested</td></tr>
<tr><td>ready stock of <code>Product 1</code> unchanged</td><td>⬜ untested</td></tr>
<tr><td><code>Rack 1</code> and <code>Rack 2</code> corrected</td><td>⬜ untested</td></tr>
<tr><td>33</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to settle a count<ul><li><code>Product 1</code> 1 over</li><li>an old lost of 1 <code>Product 1</code> at Rp 10.000 not found yet</li><li>the warehouse owes the selling team Rp 10.000 for it</li></ul></td><td>call API <code>OpnameService/OpnameSessionFinalize</code></td><td>the surplus claims the old loss, back into its batch at its price</td><td>⬜ untested</td></tr>
<tr><td>34</td><td><code>integration</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to settle a count<ul><li><code>Product 1</code> 1 over</li><li>an old lost of 1 <code>Product 1</code> at Rp 10.000 not found yet</li><li>the warehouse owes the selling team Rp 10.000 for it</li></ul></td><td>call API <code>OpnameService/OpnameSessionFinalize</code></td><td>the warehouse's debt to the selling team decreases</td><td>⬜ untested</td></tr>
<tr><td rowspan="3" valign="top">35</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to settle a count<ul><li><code>Product 1</code> 1 over</li><li>no old loss</li><li><code>Product 1</code>'s newest batch here at Rp 10.000</li></ul></td><td rowspan="3" valign="top">call API <code>OpnameService/OpnameSessionFinalize</code></td><td>a new batch at Rp 10.000</td><td>⬜ untested</td></tr>
<tr><td>ready stock of <code>Product 1</code> increases by 1</td><td>⬜ untested</td></tr>
<tr><td>no debt between the warehouse and the selling team changes</td><td>⬜ untested</td></tr>
<tr><td>36</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to settle a count<ul><li>a row not counted yet</li></ul></td><td>finalize opname</td><td>finalize not offered, says how many rows are left</td><td>⬜ untested</td></tr>
<tr><td>37</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to settle a count<ul><li>this owner or admin counted a row in this count</li></ul></td><td>finalize opname</td><td>cannot finalize, says another owner or admin finalizes</td><td>⬜ untested</td></tr>
</table>

> 📝 **An order created but not yet picked** — its units left the system when the order was created, but they are still
> on the rack until they are picked. A count that runs before the pick finds them as a **surplus**, and finalizing would
> post it. Nothing in the system checks for this: the rule is to start a count once order processing is done
> ([a-count-starts-when-order-processing-is-done](../../business/inventory/opname_decision.md#a-count-starts-when-order-processing-is-done)).
> Orders already created keep being confirmed, picked and handed over during a count; only a new order and a cancel are
> refused.

## cancel

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>38</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to call a count off<ul><li>count active</li><li>some rows counted</li></ul></td><td>cancel opname</td><td>status cancelled</td><td>✅ ok</td></tr>
<tr><td>39</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to call a count off<ul><li>count active</li><li>some rows counted</li></ul></td><td>call API <code>OpnameService/OpnameSessionCancel</code></td><td>no stock or debt changes, the counts dropped</td><td>⬜ untested</td></tr>
<tr><td>40</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to order a product after a count<ul><li>count active</li><li>some rows counted</li><li>count cancelled</li><li><code>Product 1</code> 5 on <code>Rack 1</code></li></ul></td><td>call API <code>OrderTransactionService/OrderTransactionCreate</code></td><td>the counted products can be ordered again</td><td>⬜ untested</td></tr>
</table>

## found

Units found on a rack outside a count are reported — from the rack page, or by an owner or admin through Adjust — and
wait until another owner or admin approves them. Approved, they first claim an old loss back, else they become a new
batch. A count that counts the same product on the same rack closes the waiting report. A lost order's parcel that comes
back is [order's report found](order.md#problem-and-lost).

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">41</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to put found units back in stock<ul><li><code>Rack 1</code></li><li><code>Product 1</code></li><li>2 found</li><li>note</li></ul></td><td rowspan="2" valign="top">report found</td><td>found report waiting, with its note</td><td>✅ ok</td></tr>
<tr><td>shows on Found Stock for the owner and admin to decide</td><td>✅ ok</td></tr>
<tr><td>42</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to put found units back in stock<ul><li><code>Rack 1</code></li><li><code>Product 1</code></li><li>2 found</li><li>note</li></ul></td><td>call API <code>FoundRequestService/FoundRequestCreate</code></td><td>ready stock of <code>Product 1</code> unchanged until approved</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">43</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to put found units back in stock<ul><li><code>Product 1</code></li><li><code>Rack 1</code></li><li>2 found</li><li>note</li></ul></td><td rowspan="2" valign="top">adjust found</td><td>the found units are sent for approval, and ready stock of <code>Product 1</code> stays the same until they are approved</td><td>✅ ok</td></tr>
<tr><td>waits to be approved by another owner or admin, not the one who sent it</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">44</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to decide on a found report<ul><li>2 of <code>Product 1</code> found on <code>Rack 1</code></li><li>an old lost of 2 <code>Product 1</code> at Rp 10.000 not found yet</li><li>the warehouse owes the selling team Rp 20.000</li></ul></td><td rowspan="2" valign="top">approve found</td><td>status approved</td><td>✅ ok</td></tr>
<tr><td>the units claim the old loss, back into its batch at its price</td><td>✅ ok</td></tr>
<tr><td>45</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to decide on a found report<ul><li>2 of <code>Product 1</code> found on <code>Rack 1</code></li><li>an old lost of 2 <code>Product 1</code> at Rp 10.000 not found yet</li><li>the warehouse owes the selling team Rp 20.000</li></ul></td><td>call API <code>FoundRequestService/FoundRequestApprove</code></td><td>ready stock of <code>Product 1</code> on <code>Rack 1</code> increases by 2</td><td>⬜ untested</td></tr>
<tr><td>46</td><td><code>integration</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to decide on a found report<ul><li>2 of <code>Product 1</code> found on <code>Rack 1</code></li><li>an old lost of 2 <code>Product 1</code> at Rp 10.000 not found yet</li><li>the warehouse owes the selling team Rp 20.000</li></ul></td><td>call API <code>FoundRequestService/FoundRequestApprove</code></td><td>the warehouse's debt to the selling team decreases</td><td>⬜ untested</td></tr>
<tr><td>47</td><td><code>integration</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to decide on a found report<ul><li>2 of <code>Product 1</code> found on <code>Rack 1</code></li><li>an old lost of 2 <code>Product 1</code> at Rp 10.000 not found yet</li><li>the warehouse's debt of Rp 20.000 for the 2 lost <code>Product 1</code> already paid</li></ul></td><td>call API <code>FoundRequestService/FoundRequestApprove</code></td><td>the selling team owes the warehouse the value of the 2 units</td><td>⬜ untested</td></tr>
<tr><td rowspan="3" valign="top">48</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to decide on a found report<ul><li>2 of <code>Product 1</code> found on <code>Rack 1</code></li><li>no old loss</li><li><code>Product 1</code>'s newest batch here at Rp 10.000</li></ul></td><td rowspan="3" valign="top">call API <code>FoundRequestService/FoundRequestApprove</code></td><td>a new batch at Rp 10.000</td><td>⬜ untested</td></tr>
<tr><td>ready stock of <code>Product 1</code> increases by 2</td><td>⬜ untested</td></tr>
<tr><td>no debt between the warehouse and the selling team changes</td><td>⬜ untested</td></tr>
<tr><td>49</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to decide on a found report<ul><li>this owner or admin reported it</li></ul></td><td>approve found</td><td>cannot approve their own report</td><td>⬜ untested</td></tr>
<tr><td>50</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to decide on a found report<ul><li>found report waiting</li><li>reason</li></ul></td><td>reject found</td><td>status rejected, the reason shown to the reporter</td><td>✅ ok</td></tr>
<tr><td>51</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to decide on a found report<ul><li>found report waiting</li><li>reason</li></ul></td><td>call API <code>FoundRequestService/FoundRequestReject</code></td><td>no stock or debt changes</td><td>⬜ untested</td></tr>
<tr><td>52</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to take back a found report<ul><li>own found report waiting</li><li>reason</li></ul></td><td>cancel own found report</td><td>status withdrawn, cancelled by the reporter</td><td>✅ ok</td></tr>
<tr><td>53</td><td><code>frontend</code></td><td><code>warehouse:staff</code><br>wants to take back a found report<ul><li>own found report waiting</li><li>reason</li></ul></td><td>cancel own found report</td><td>no Approve button on Found Stock, only Withdraw</td><td>⬜ untested</td></tr>
<tr><td>54</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to take back a found report<ul><li>own found report waiting</li><li>reason</li></ul></td><td>call API <code>FoundRequestService/FoundRequestReject</code></td><td>no stock or debt changes</td><td>⬜ untested</td></tr>
<tr><td>55</td><td><code>unittest</code></td><td><code>warehouse:staff</code><br>wants to take back a found report<ul><li>own found report waiting</li><li>reason</li><li>another member's found report waiting</li></ul></td><td>call API <code>FoundRequestService/FoundRequestList</code></td><td>only their own found reports listed</td><td>⬜ untested</td></tr>
<tr><td>56</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to settle a count<ul><li>found report of 2 <code>Product 1</code> on <code>Rack 1</code> waiting</li><li>the count found <code>Product 1</code> on <code>Rack 1</code> 2 over</li></ul></td><td>finalize opname</td><td>found report closed, settled by the count</td><td>⬜ untested</td></tr>
<tr><td>57</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to settle a count<ul><li>found report of 2 <code>Product 1</code> on <code>Rack 1</code> waiting</li><li>the count found <code>Product 1</code> on <code>Rack 1</code> 2 over</li></ul></td><td>call API <code>OpnameService/OpnameSessionFinalize</code></td><td>ready stock of <code>Product 1</code> rises by 2 once, through the count, not again through the report</td><td>⬜ untested</td></tr>
</table>
