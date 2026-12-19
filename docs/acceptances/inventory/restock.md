# Acceptance — inventory / restock

Business: [restock.md](../../business/inventory/restock.md) · rules: [guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own; `Selling 1` and `Warehouse 1` hold the four accounts, `Selling 1`
the products and the suppliers, `Warehouse 1` the rack.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Selling 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `team: Warehouse 2`
- `account: Account 1` · `bank BCA` · `Rp 0`
- `account: Account 2` · `bank BNI` · `Rp 0`
- `account: Account 3` · `wallet ShopeePay` · `Rp 0`
- `account: Account 4` · `cash` · `Rp 0`
- `product: Product 1` · `product: Product 2`
- `rack: Rack 1`
- `supplier: Supplier 1` · `supplier: Supplier 2`

## create

The selling team orders goods for a warehouse, and changes the restock while it can.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>1</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to restock<ul><li><code>Product 1</code> 10 pcs Rp 100.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li><li>no shipping cost</li></ul></td><td>create restock</td><td>restock created with 1 product</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">2</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to restock<ul><li><code>Product 1</code> 10 pcs Rp 100.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li><li>no shipping cost</li></ul></td><td rowspan="3" valign="top">call API <code>RestockRequestService/RestockRequestCreate</code></td><td>1 product recorded at warehouse</td><td>✅ ok</td></tr>
<tr><td>ongoing stock of 1 product increases</td><td>✅ ok</td></tr>
<tr><td>restock recorded in analytic metric</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">3</td><td rowspan="2" valign="top"><code>integration</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to restock<ul><li><code>Product 1</code> 10 pcs Rp 100.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li><li>no shipping cost</li></ul></td><td rowspan="2" valign="top">call API <code>RestockRequestService/RestockRequestCreate</code></td><td>paying account balance decreases by product total</td><td>✅ ok</td></tr>
<tr><td>recorded in paying account history</td><td>✅ ok</td></tr>
<tr><td rowspan="4" valign="top">4</td><td rowspan="4" valign="top"><code>unittest</code></td><td rowspan="4" valign="top"><code>selling:all</code><br>wants to restock<ul><li><code>Product 1</code> 10 pcs Rp 100.000</li><li><code>Product 2</code> 10 pcs Rp 100.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li><li>no shipping cost</li></ul></td><td rowspan="4" valign="top">call API <code>RestockRequestService/RestockRequestCreate</code></td><td>restock created with 2 products</td><td>✅ ok</td></tr>
<tr><td>2 products recorded at warehouse</td><td>✅ ok</td></tr>
<tr><td>ongoing stock of 2 products increases</td><td>✅ ok</td></tr>
<tr><td>restock recorded in analytic metric</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">5</td><td rowspan="2" valign="top"><code>integration</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to restock<ul><li><code>Product 1</code> 10 pcs Rp 100.000</li><li><code>Product 2</code> 10 pcs Rp 100.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li><li>no shipping cost</li></ul></td><td rowspan="2" valign="top">call API <code>RestockRequestService/RestockRequestCreate</code></td><td>paying account balance decreases by product total</td><td>✅ ok</td></tr>
<tr><td>recorded in paying account history</td><td>✅ ok</td></tr>
<tr><td rowspan="4" valign="top">6</td><td rowspan="4" valign="top"><code>unittest</code></td><td rowspan="4" valign="top"><code>selling:all</code><br>wants to restock<ul><li><code>Product 1</code> 10 pcs Rp 100.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li><li>shipping cost Rp 15.000</li></ul></td><td rowspan="4" valign="top">call API <code>RestockRequestService/RestockRequestCreate</code></td><td>restock created with 1 product and shipping cost</td><td>✅ ok</td></tr>
<tr><td>1 product recorded at warehouse</td><td>✅ ok</td></tr>
<tr><td>ongoing stock of 1 product increases</td><td>✅ ok</td></tr>
<tr><td>restock recorded in analytic metric</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">7</td><td rowspan="2" valign="top"><code>integration</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to restock<ul><li><code>Product 1</code> 10 pcs Rp 100.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li><li>shipping cost Rp 15.000</li></ul></td><td rowspan="2" valign="top">call API <code>RestockRequestService/RestockRequestCreate</code></td><td>paying account balance decreases by product total + shipping cost</td><td>✅ ok</td></tr>
<tr><td>recorded in paying account history</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">8</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to edit a restock<ul><li>status: ongoing</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>add product: <code>Product 2</code> 5 pcs Rp 50.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="2" valign="top">edit restock</td><td>new product added</td><td>✅ ok</td></tr>
<tr><td>edit recorded in restock timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">9</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to edit a restock<ul><li>status: ongoing</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>add product: <code>Product 2</code> 5 pcs Rp 50.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="3" valign="top">call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>ongoing total adjusted</td><td>✅ ok</td></tr>
<tr><td>total warehouse receive changes</td><td>✅ ok</td></tr>
<tr><td>restock analytic metric adjusted</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">10</td><td rowspan="3" valign="top"><code>integration</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to edit a restock<ul><li>status: ongoing</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>add product: <code>Product 2</code> 5 pcs Rp 50.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="3" valign="top">call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>paying account balance adjusted (decrease)</td><td>✅ ok</td></tr>
<tr><td>edit recorded in account history</td><td>✅ ok</td></tr>
<tr><td>edit recorded in finance analytic metric</td><td>✅ ok</td></tr>
<tr><td rowspan="5" valign="top">11</td><td rowspan="5" valign="top"><code>unittest</code></td><td rowspan="5" valign="top"><code>selling:all</code><br>wants to edit a restock<ul><li>status: ongoing</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>change product: <code>Product 1</code> to 12 pcs Rp 120.000, with a note</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="5" valign="top">call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>restock shows new count, total and note</td><td>✅ ok</td></tr>
<tr><td>edit recorded in restock timeline</td><td>✅ ok</td></tr>
<tr><td>ongoing total adjusted</td><td>✅ ok</td></tr>
<tr><td>total warehouse receive changes</td><td>✅ ok</td></tr>
<tr><td>restock analytic metric adjusted</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">12</td><td rowspan="3" valign="top"><code>integration</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to edit a restock<ul><li>status: ongoing</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>change product: <code>Product 1</code> to 12 pcs Rp 120.000, with a note</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="3" valign="top">call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>paying account balance adjusted (decrease/increase)</td><td>✅ ok</td></tr>
<tr><td>edit recorded in account history</td><td>✅ ok</td></tr>
<tr><td>edit recorded in finance analytic metric</td><td>✅ ok</td></tr>
<tr><td rowspan="5" valign="top">13</td><td rowspan="5" valign="top"><code>unittest</code></td><td rowspan="5" valign="top"><code>selling:all</code><br>wants to edit a restock<ul><li>status: ongoing</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li><code>Product 2</code> 4 pcs Rp 40.000</li><li>remove product: <code>Product 2</code></li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="5" valign="top">call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>product removed</td><td>✅ ok</td></tr>
<tr><td>edit recorded in restock timeline</td><td>✅ ok</td></tr>
<tr><td>ongoing total adjusted</td><td>✅ ok</td></tr>
<tr><td>total warehouse receive changes</td><td>✅ ok</td></tr>
<tr><td>restock analytic metric adjusted</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">14</td><td rowspan="3" valign="top"><code>integration</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to edit a restock<ul><li>status: ongoing</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li><code>Product 2</code> 4 pcs Rp 40.000</li><li>remove product: <code>Product 2</code></li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="3" valign="top">call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>paying account balance adjusted (increase)</td><td>✅ ok</td></tr>
<tr><td>edit recorded in account history</td><td>✅ ok</td></tr>
<tr><td>edit recorded in finance analytic metric</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">15</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to edit a restock<ul><li>status: ongoing</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>change supplier and store</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="2" valign="top">call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>restock shows new supplier and store</td><td>✅ ok</td></tr>
<tr><td>edit recorded in restock timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="5" valign="top">16</td><td rowspan="5" valign="top"><code>unittest</code></td><td rowspan="5" valign="top"><code>selling:all</code><br>wants to edit a restock<ul><li>status: ongoing</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>change warehouse: <code>Warehouse 1</code> to <code>Warehouse 2</code></li><li><code>Account 1</code></li></ul></td><td rowspan="5" valign="top">call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>restock shows new warehouse</td><td>✅ ok</td></tr>
<tr><td>edit recorded in restock timeline</td><td>✅ ok</td></tr>
<tr><td>recorded at new warehouse</td><td>✅ ok</td></tr>
<tr><td>removed from old warehouse</td><td>✅ ok</td></tr>
<tr><td>restock analytic metric adjusted</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">17</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to edit a restock<ul><li>status: ongoing</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>change account: <code>Account 1</code> to <code>Account 2</code></li><li><code>Warehouse 1</code></li><li><code>Account 1</code> and <code>Account 2</code></li></ul></td><td rowspan="2" valign="top">call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>restock shows new account</td><td>✅ ok</td></tr>
<tr><td>edit recorded in restock timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="5" valign="top">18</td><td rowspan="5" valign="top"><code>integration</code></td><td rowspan="5" valign="top"><code>selling:all</code><br>wants to edit a restock<ul><li>status: ongoing</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>change account: <code>Account 1</code> to <code>Account 2</code></li><li><code>Warehouse 1</code></li><li><code>Account 1</code> and <code>Account 2</code></li></ul></td><td rowspan="5" valign="top">call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>old account balance back up</td><td>✅ ok</td></tr>
<tr><td>new account balance decreases</td><td>✅ ok</td></tr>
<tr><td>move recorded in old account history</td><td>✅ ok</td></tr>
<tr><td>move recorded in new account history</td><td>✅ ok</td></tr>
<tr><td>move recorded in finance analytic metric</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">19</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to edit a restock<ul><li>status: ongoing</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>change order ID, courier, tracking and receipt photo</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="3" valign="top">call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>restock shows new order ID, courier, tracking and photo</td><td>✅ ok</td></tr>
<tr><td>edit recorded in restock timeline</td><td>✅ ok</td></tr>
<tr><td>target warehouse sees new courier and tracking</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">20</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to edit a restock<ul><li>status: ongoing</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>change shipping cost: Rp 10.000 to Rp 25.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="3" valign="top">call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>restock shows new shipping cost</td><td>✅ ok</td></tr>
<tr><td>edit recorded in restock timeline</td><td>✅ ok</td></tr>
<tr><td>restock analytic metric adjusted</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">21</td><td rowspan="3" valign="top"><code>integration</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to edit a restock<ul><li>status: ongoing</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>change shipping cost: Rp 10.000 to Rp 25.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="3" valign="top">call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>paying account balance follows difference</td><td>✅ ok</td></tr>
<tr><td>edit recorded in account history</td><td>✅ ok</td></tr>
<tr><td>edit recorded in finance analytic metric</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">22</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to add a restock note<ul><li>status: ongoing</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>1 earlier note</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="2" valign="top">call API <code>RestockRequestService/RestockRequestNoteAdd</code></td><td>new note first in the notes list, newest first, with writer and time</td><td>✅ ok</td></tr>
<tr><td>target warehouse sees new note</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">23</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to edit a restock<ul><li>status: arrived</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>add product: <code>Product 2</code> 5 pcs Rp 50.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="2" valign="top">edit restock</td><td>new product added</td><td>✅ ok</td></tr>
<tr><td>edit recorded in restock timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">24</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to edit a restock<ul><li>status: arrived</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>add product: <code>Product 2</code> 5 pcs Rp 50.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="3" valign="top">call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>ongoing total adjusted</td><td>✅ ok</td></tr>
<tr><td>total warehouse receive changes</td><td>✅ ok</td></tr>
<tr><td>restock analytic metric adjusted</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">25</td><td rowspan="3" valign="top"><code>integration</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to edit a restock<ul><li>status: arrived</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>add product: <code>Product 2</code> 5 pcs Rp 50.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="3" valign="top">call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>paying account balance adjusted (decrease)</td><td>✅ ok</td></tr>
<tr><td>edit recorded in account history</td><td>✅ ok</td></tr>
<tr><td>edit recorded in finance analytic metric</td><td>✅ ok</td></tr>
<tr><td rowspan="5" valign="top">26</td><td rowspan="5" valign="top"><code>unittest</code></td><td rowspan="5" valign="top"><code>selling:all</code><br>wants to edit a restock<ul><li>status: arrived</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>change product: <code>Product 1</code> to 12 pcs Rp 120.000, with a note</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="5" valign="top">call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>restock shows new count, total and note</td><td>✅ ok</td></tr>
<tr><td>edit recorded in restock timeline</td><td>✅ ok</td></tr>
<tr><td>ongoing total adjusted</td><td>✅ ok</td></tr>
<tr><td>total warehouse receive changes</td><td>✅ ok</td></tr>
<tr><td>restock analytic metric adjusted</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">27</td><td rowspan="3" valign="top"><code>integration</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to edit a restock<ul><li>status: arrived</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>change product: <code>Product 1</code> to 12 pcs Rp 120.000, with a note</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="3" valign="top">call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>paying account balance adjusted (decrease/increase)</td><td>✅ ok</td></tr>
<tr><td>edit recorded in account history</td><td>✅ ok</td></tr>
<tr><td>edit recorded in finance analytic metric</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">28</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to restock<ul><li><code>Product 1</code></li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li><li>no supplier in any team</li></ul></td><td rowspan="2" valign="top">create restock</td><td>supplier popup links to Create Supplier</td><td>✅ ok</td></tr>
<tr><td>back on the form, new supplier can be picked, lines kept</td><td>✅ ok</td></tr>
<tr><td>29</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to restock<ul><li><code>Product 1</code></li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li><li>no supplier in any team</li></ul></td><td>call API <code>RestockRequestService/RestockRequestCreate</code></td><td>restock created without a supplier</td><td>✅ ok</td></tr>
<tr><td>30</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to restock<ul><li><code>Product 1</code></li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li><li>other teams have suppliers: <code>Supplier 1</code> is <code>Selling 2</code>'s</li><li>none of its own</li></ul></td><td>create restock</td><td>no helper, other teams' suppliers listed</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">31</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to restock<ul><li><code>Product 1</code></li><li><code>Warehouse 1</code></li><li>no account</li></ul></td><td rowspan="2" valign="top">create restock</td><td>link opens Financial Accounts</td><td>✅ ok</td></tr>
<tr><td>back on the form, new account can be picked, lines kept</td><td>✅ ok</td></tr>
<tr><td>32</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to restock<ul><li><code>Product 1</code></li><li><code>Warehouse 1</code></li><li>no account</li></ul></td><td>create restock</td><td>account box says create one</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">33</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to restock<ul><li><code>Product 1</code></li><li><code>Warehouse 1</code></li><li><code>Account 1</code> … <code>Account 4</code>, none operational</li></ul></td><td rowspan="2" valign="top">create restock</td><td><a href="../../business/financial_account/context_decision.md#any-active-account-pays">⛔ replaced by any-active-account-pays</a>: <code>Account 1</code> … <code>Account 4</code> offered as <i>Paid from</i></td><td>✅ ok</td></tr>
<tr><td><a href="../../business/financial_account/context_decision.md#any-active-account-pays">⛔ replaced by any-active-account-pays</a>: no link to Financial Accounts</td><td>✅ ok</td></tr>
<tr><td>34</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to restock<ul><li><code>Product 1</code></li><li><code>Warehouse 1</code></li><li><code>Account 1</code> … <code>Account 4</code>, none operational</li></ul></td><td>create restock</td><td><a href="../../business/financial_account/context_decision.md#any-active-account-pays">⛔ replaced by any-active-account-pays</a>: the account box offers them, nothing to mark</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">35</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>selling:cs</code><br>wants to restock<ul><li><code>Product 1</code></li><li><code>Warehouse 1</code></li><li>no account</li></ul></td><td rowspan="2" valign="top">create restock</td><td>account box says ask owner or admin</td><td>✅ ok</td></tr>
<tr><td>no link to Financial Accounts</td><td>✅ ok</td></tr>
</table>

## receive

The warehouse signs for the box, counts it in, and corrects a count found wrong afterwards.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>36</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to receive a restock<ul><li>status: ongoing</li><li>no COD</li></ul></td><td>mark arrived restock</td><td>status changed from ongoing to arrived</td><td>✅ ok</td></tr>
<tr><td>37</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to receive a restock<ul><li>status: ongoing</li><li>no COD</li></ul></td><td>mark arrived restock</td><td>can print barcode</td><td>✅ ok</td></tr>
<tr><td>38</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to receive a restock<ul><li>status: ongoing</li><li>no COD</li></ul></td><td>call API <code>RestockRequestService/RestockRequestArrive</code></td><td>receiver and time recorded</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">39</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to receive a restock<ul><li>status: lost</li><li>no COD</li></ul></td><td rowspan="2" valign="top">call API <code>RestockRequestService/RestockRequestArrive</code></td><td>status changed from lost to arrived</td><td>✅ ok</td></tr>
<tr><td>receiver and time recorded</td><td>✅ ok</td></tr>
<tr><td>40</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to receive a restock<ul><li>status: ongoing</li><li>COD</li></ul></td><td>call API <code>RestockRequestService/RestockRequestArrive</code></td><td>COD recorded on restock</td><td>✅ ok</td></tr>
<tr><td>41</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to accept a restock<ul><li>status: arrived</li><li>all received</li><li>new product: <code>Product 1</code></li><li>no COD</li><li><code>Supplier 1</code></li></ul></td><td>accept restock</td><td>status changed from arrived to accepted</td><td>✅ ok</td></tr>
<tr><td>42</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to accept a restock<ul><li>status: arrived</li><li>all received</li><li>new product: <code>Product 1</code></li><li>no COD</li><li><code>Supplier 1</code></li></ul></td><td>accept restock</td><td>can print barcode</td><td>✅ ok</td></tr>
<tr><td rowspan="7" valign="top">43</td><td rowspan="7" valign="top"><code>unittest</code></td><td rowspan="7" valign="top"><code>warehouse:all</code><br>wants to accept a restock<ul><li>status: arrived</li><li>all received</li><li>new product: <code>Product 1</code></li><li>no COD</li><li><code>Supplier 1</code></li></ul></td><td rowspan="7" valign="top">call API <code>RestockRequestService/RestockRequestAccept</code></td><td>ready stock increases by all received</td><td>✅ ok</td></tr>
<tr><td>ongoing stock decreases by all received</td><td>✅ ok</td></tr>
<tr><td>all received on rack</td><td>✅ ok</td></tr>
<tr><td>price set on batch</td><td>✅ ok</td></tr>
<tr><td>recorded in product history</td><td>✅ ok</td></tr>
<tr><td>new product listed in warehouse</td><td>✅ ok</td></tr>
<tr><td>all received recorded in analytic metric</td><td>✅ ok</td></tr>
<tr><td>44</td><td><code>integration</code></td><td><code>warehouse:all</code><br>wants to accept a restock<ul><li>status: arrived</li><li>all received</li><li>new product: <code>Product 1</code></li><li>no COD</li><li><code>Supplier 1</code></li></ul></td><td>call API <code>RestockRequestService/RestockRequestAccept</code></td><td>recorded at 1 supplier</td><td>✅ ok</td></tr>
<tr><td rowspan="10" valign="top">45</td><td rowspan="10" valign="top"><code>unittest</code></td><td rowspan="10" valign="top"><code>warehouse:all</code><br>wants to accept a restock<ul><li>status: ongoing</li><li>all received</li><li>new product: <code>Product 1</code></li><li>no COD</li><li><code>Supplier 1</code></li></ul></td><td rowspan="10" valign="top">call API <code>RestockRequestService/RestockRequestAccept</code></td><td>status changed from ongoing to accepted</td><td>✅ ok</td></tr>
<tr><td>ready stock increases by all received</td><td>✅ ok</td></tr>
<tr><td>ongoing stock decreases by all received</td><td>✅ ok</td></tr>
<tr><td>all received on rack</td><td>✅ ok</td></tr>
<tr><td>price set on batch</td><td>✅ ok</td></tr>
<tr><td>receiver and time recorded</td><td>✅ ok</td></tr>
<tr><td>recorded in product history</td><td>✅ ok</td></tr>
<tr><td>new product listed in warehouse</td><td>✅ ok</td></tr>
<tr><td>can print barcode</td><td>✅ ok</td></tr>
<tr><td>all received recorded in analytic metric</td><td>✅ ok</td></tr>
<tr><td>46</td><td><code>integration</code></td><td><code>warehouse:all</code><br>wants to accept a restock<ul><li>status: ongoing</li><li>all received</li><li>new product: <code>Product 1</code></li><li>no COD</li><li><code>Supplier 1</code></li></ul></td><td>call API <code>RestockRequestService/RestockRequestAccept</code></td><td>recorded at 1 supplier</td><td>✅ ok</td></tr>
<tr><td rowspan="4" valign="top">47</td><td rowspan="4" valign="top"><code>unittest</code></td><td rowspan="4" valign="top"><code>warehouse:all</code><br>wants to accept a restock<ul><li>status: ongoing</li><li>brokens thrown away</li><li>new product: <code>Product 1</code></li><li>no COD</li><li><code>Supplier 1</code></li></ul></td><td rowspan="4" valign="top">call API <code>RestockRequestService/RestockRequestAccept</code></td><td>status changed from ongoing to accepted</td><td>✅ ok</td></tr>
<tr><td>ready stock increases, brokens excluded</td><td>✅ ok</td></tr>
<tr><td>brokens thrown away recorded</td><td>✅ ok</td></tr>
<tr><td>brokens recorded in analytic metric</td><td>✅ ok</td></tr>
<tr><td>48</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to accept a restock<ul><li>status: ongoing</li><li>brokens on rack</li><li>new product: <code>Product 1</code></li><li>no COD</li><li><code>Supplier 1</code></li></ul></td><td>accept restock</td><td>brokens on rack</td><td>🚧 unimplemented</td></tr>
<tr><td>49</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to accept a restock<ul><li>status: ongoing</li><li>brokens on rack</li><li>new product: <code>Product 1</code></li><li>no COD</li><li><code>Supplier 1</code></li></ul></td><td>call API <code>RestockRequestService/RestockRequestAccept</code></td><td>brokens recorded in analytic metric</td><td>✅ ok</td></tr>
<tr><td rowspan="4" valign="top">50</td><td rowspan="4" valign="top"><code>unittest</code></td><td rowspan="4" valign="top"><code>warehouse:all</code><br>wants to accept a restock<ul><li>status: ongoing</li><li>missing items</li><li>new product: <code>Product 1</code></li><li>no COD</li><li><code>Supplier 1</code></li></ul></td><td rowspan="4" valign="top">call API <code>RestockRequestService/RestockRequestAccept</code></td><td>status changed from ongoing to accepted</td><td>✅ ok</td></tr>
<tr><td>ready stock increases, missing items excluded</td><td>✅ ok</td></tr>
<tr><td>missing items recorded</td><td>✅ ok</td></tr>
<tr><td>missing items recorded in analytic metric</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">51</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to accept a restock<ul><li>status: ongoing</li><li>all received</li><li>listed product: <code>Product 1</code></li><li>no COD</li><li><code>Supplier 1</code></li></ul></td><td rowspan="2" valign="top">call API <code>RestockRequestService/RestockRequestAccept</code></td><td>listed product not listed again</td><td>✅ ok</td></tr>
<tr><td>all received recorded in analytic metric</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">52</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to accept a restock<ul><li>status: ongoing</li><li>all received</li><li>new product: <code>Product 1</code></li><li>COD</li><li><code>Supplier 1</code></li></ul></td><td rowspan="2" valign="top">call API <code>RestockRequestService/RestockRequestAccept</code></td><td>COD recorded on restock</td><td>✅ ok</td></tr>
<tr><td>COD recorded in analytic metric</td><td>✅ ok</td></tr>
<tr><td>53</td><td><code>integration</code></td><td><code>warehouse:all</code><br>wants to accept a restock<ul><li>status: ongoing</li><li>all received</li><li>new product: <code>Product 1</code></li><li>COD</li><li><code>Supplier 1</code></li></ul></td><td>call API <code>RestockRequestService/RestockRequestAccept</code></td><td>COD recorded in liability</td><td>✅ ok</td></tr>
<tr><td>54</td><td><code>integration</code></td><td><code>warehouse:all</code><br>wants to accept a restock<ul><li>status: ongoing</li><li>all received</li><li>new product: <code>Product 1</code></li><li>no COD</li><li>multi suppliers: <code>Supplier 1</code> and <code>Supplier 2</code></li></ul></td><td>call API <code>RestockRequestService/RestockRequestAccept</code></td><td>recorded at each supplier</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">55</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to correct a received count<ul><li>status: accepted</li><li>all received: 10 of 10</li><li>received count too high: 8</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li><code>Rack 1</code></li><li><code>Supplier 1</code></li></ul></td><td rowspan="2" valign="top">correct received count restock</td><td>restock shows corrected received count</td><td>✅ ok</td></tr>
<tr><td>correction recorded in restock timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="6" valign="top">56</td><td rowspan="6" valign="top"><code>unittest</code></td><td rowspan="6" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to correct a received count<ul><li>status: accepted</li><li>all received: 10 of 10</li><li>received count too high: 8</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li><code>Rack 1</code></li><li><code>Supplier 1</code></li></ul></td><td rowspan="6" valign="top">call API <code>RestockRequestService/RestockReceivedCountCorrect</code></td><td>ready stock decreases</td><td>✅ ok</td></tr>
<tr><td>stock on 1 rack decreases</td><td>✅ ok</td></tr>
<tr><td>missing items increase</td><td>✅ ok</td></tr>
<tr><td>selling team sees correction value</td><td>✅ ok</td></tr>
<tr><td>correction recorded in product history</td><td>✅ ok</td></tr>
<tr><td>missing items recorded in analytic metric</td><td>✅ ok</td></tr>
<tr><td>57</td><td><code>integration</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to correct a received count<ul><li>status: accepted</li><li>all received: 10 of 10</li><li>received count too high: 8</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li><code>Rack 1</code></li><li><code>Supplier 1</code></li></ul></td><td>call API <code>RestockRequestService/RestockReceivedCountCorrect</code></td><td>recorded at 1 supplier</td><td>✅ ok</td></tr>
<tr><td rowspan="8" valign="top">58</td><td rowspan="8" valign="top"><code>unittest</code></td><td rowspan="8" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to correct a received count<ul><li>status: accepted</li><li>missing items: 7 of 10</li><li>received count too low: 9</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li><code>Rack 1</code></li><li><code>Supplier 1</code></li></ul></td><td rowspan="8" valign="top">call API <code>RestockRequestService/RestockReceivedCountCorrect</code></td><td>restock shows corrected received count</td><td>✅ ok</td></tr>
<tr><td>correction recorded in restock timeline</td><td>✅ ok</td></tr>
<tr><td>ready stock increases</td><td>✅ ok</td></tr>
<tr><td>stock on 1 rack increases</td><td>✅ ok</td></tr>
<tr><td>missing items decrease</td><td>✅ ok</td></tr>
<tr><td>selling team sees correction value</td><td>✅ ok</td></tr>
<tr><td>correction recorded in product history</td><td>✅ ok</td></tr>
<tr><td>missing items recorded in analytic metric</td><td>✅ ok</td></tr>
<tr><td>59</td><td><code>integration</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to correct a received count<ul><li>status: accepted</li><li>missing items: 7 of 10</li><li>received count too low: 9</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li><code>Rack 1</code></li><li><code>Supplier 1</code></li></ul></td><td>call API <code>RestockRequestService/RestockReceivedCountCorrect</code></td><td>recorded at 1 supplier</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">60</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to accept a restock<ul><li>status: arrived</li><li>all received</li><li>no COD</li><li>no rack in <code>Warehouse 1</code></li></ul></td><td rowspan="2" valign="top">accept restock</td><td>placement picker links to Racks</td><td>✅ ok</td></tr>
<tr><td>back on the accept page, new rack can be picked, counts kept</td><td>✅ ok</td></tr>
<tr><td>61</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to accept a restock<ul><li>status: arrived</li><li>all received</li><li>no COD</li><li>no rack in <code>Warehouse 1</code></li></ul></td><td>call API <code>RestockRequestService/RestockRequestAccept</code></td><td>accept cannot finish</td><td>✅ ok</td></tr>
<tr><td>62</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to receive a restock<ul><li>status: lost</li><li>no COD</li></ul></td><td>mark arrived restock</td><td>can print barcode</td><td>✅ ok</td></tr>
<tr><td>63</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to receive a restock<ul><li>status: ongoing</li><li>COD</li></ul></td><td>mark arrived restock</td><td>can print barcode</td><td>✅ ok</td></tr>
</table>

## cancel and lost

The selling team ends a restock before the box arrives: it is called off, or given up as lost.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">64</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to cancel a restock<ul><li>status: ongoing</li><li>money returned</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>shipping cost Rp 10.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="2" valign="top">cancel restock<br><a href="#cancel-restock-is-yes-or-no">⚠ yes or no only</a></td><td>status changed from ongoing to cancelled</td><td>✅ ok</td></tr>
<tr><td>cancel recorded in restock timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">65</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to cancel a restock<ul><li>status: ongoing</li><li>money returned</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>shipping cost Rp 10.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="3" valign="top">call API <code>RestockRequestService/RestockRequestCancel</code><br><a href="#cancel-restock-is-yes-or-no">⚠ yes or no only</a></td><td>ongoing stock of 1 product decreases</td><td>✅ ok</td></tr>
<tr><td>target warehouse sees restock cancelled</td><td>✅ ok</td></tr>
<tr><td>total warehouse receive decreases</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">66</td><td rowspan="3" valign="top"><code>integration</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to cancel a restock<ul><li>status: ongoing</li><li>money returned</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>shipping cost Rp 10.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="3" valign="top">call API <code>RestockRequestService/RestockRequestCancel</code><br><a href="#cancel-restock-is-yes-or-no">⚠ yes or no only</a></td><td>paying account balance increases by product total + shipping cost</td><td>✅ ok</td></tr>
<tr><td>cancel recorded in paying account history</td><td>✅ ok</td></tr>
<tr><td>cancel recorded in finance analytic metric</td><td>✅ ok</td></tr>
<tr><td rowspan="5" valign="top">67</td><td rowspan="5" valign="top"><code>unittest</code></td><td rowspan="5" valign="top"><code>selling:all</code><br>wants to cancel a restock<ul><li>status: ongoing</li><li>money not returned</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>shipping cost Rp 10.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="5" valign="top">call API <code>RestockRequestService/RestockRequestCancel</code><br><a href="#cancel-restock-is-yes-or-no">⚠ yes or no only</a></td><td>status changed from ongoing to cancelled</td><td>✅ ok</td></tr>
<tr><td>cancel recorded in restock timeline</td><td>✅ ok</td></tr>
<tr><td>ongoing stock of 1 product decreases</td><td>✅ ok</td></tr>
<tr><td>target warehouse sees restock cancelled</td><td>✅ ok</td></tr>
<tr><td>total warehouse receive decreases</td><td>✅ ok</td></tr>
<tr><td>68</td><td><code>integration</code></td><td><code>selling:all</code><br>wants to cancel a restock<ul><li>status: ongoing</li><li>money not returned</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>shipping cost Rp 10.000</li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td>call API <code>RestockRequestService/RestockRequestCancel</code><br><a href="#cancel-restock-is-yes-or-no">⚠ yes or no only</a></td><td>paying account balance unchanged</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">69</td><td rowspan="3" valign="top"><code>e2e</code></td><td rowspan="3" valign="top"><code>selling:owner</code><br>wants to report a lost restock<ul><li>status: ongoing</li><li>reason given</li><li><code>Product 1</code></li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="3" valign="top">mark lost restock</td><td>status changed from ongoing to lost</td><td>✅ ok</td></tr>
<tr><td>lost recorded in restock timeline</td><td>✅ ok</td></tr>
<tr><td>reason shown in restock timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="5" valign="top">70</td><td rowspan="5" valign="top"><code>unittest</code></td><td rowspan="5" valign="top"><code>selling:all</code><br>wants to report a lost restock<ul><li>status: ongoing</li><li>reason given</li><li><code>Product 1</code></li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li></ul></td><td rowspan="5" valign="top">call API <code>RestockRequestService/RestockRequestMarkLost</code></td><td>ongoing stock of 1 product decreases</td><td>✅ ok</td></tr>
<tr><td>target warehouse sees restock lost</td><td>✅ ok</td></tr>
<tr><td>total warehouse receive decreases</td><td>✅ ok</td></tr>
<tr><td>paying account balance unchanged</td><td>✅ ok</td></tr>
<tr><td>lost recorded in analytic metric</td><td>✅ ok</td></tr>
</table>

## resolve

What happens after a problem: missing and broken units are settled with the supplier, a lost restock with the platform.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>71</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to follow up restock problems<ul><li>status: accepted</li><li>missing items</li><li>broken items</li></ul></td><td>list problem restock</td><td>restock listed with missing and broken count</td><td>✅ ok</td></tr>
<tr><td>72</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to follow up lost restocks<ul><li>status: lost</li></ul></td><td>call API <code>RestockRequestService/RestockRequestList</code></td><td>restock listed in lost tab</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">73</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to record the supplier's solution<ul><li>status: accepted</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>missing items: 2</li><li>money refunded Rp 20.000</li><li><code>Account 1</code></li></ul></td><td rowspan="2" valign="top">resolve restock problem</td><td>solution recorded on restock</td><td>✅ ok</td></tr>
<tr><td>solution shown in restock timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">74</td><td rowspan="2" valign="top"><code>integration</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to record the supplier's solution<ul><li>status: accepted</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>missing items: 2</li><li>money refunded Rp 20.000</li><li><code>Account 1</code></li></ul></td><td rowspan="2" valign="top">call API <code>RestockRequestService/RestockResolutionCreate</code></td><td>paying account balance increases by refund</td><td>✅ ok</td></tr>
<tr><td>refund recorded in paying account history</td><td>✅ ok</td></tr>
<tr><td>75</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to record the supplier's solution<ul><li>status: accepted</li><li>broken items</li><li>goods resent</li></ul></td><td>resolve restock problem</td><td>resent goods arrive as new restock</td><td>🚧 unimplemented</td></tr>
<tr><td>76</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to record the supplier's solution<ul><li>status: accepted</li><li>broken items</li><li>goods resent</li></ul></td><td>call API <code>RestockRequestService/RestockResolutionCreate</code></td><td>solution recorded on restock</td><td>✅ ok</td></tr>
<tr><td>77</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to record the platform's solution<ul><li>status: lost</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>money refunded Rp 100.000</li><li><code>Account 1</code></li></ul></td><td>call API <code>RestockRequestService/RestockResolutionCreate</code></td><td>solution recorded on restock</td><td>✅ ok</td></tr>
<tr><td>78</td><td><code>integration</code></td><td><code>selling:all</code><br>wants to record the platform's solution<ul><li>status: lost</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>money refunded Rp 100.000</li><li><code>Account 1</code></li></ul></td><td>call API <code>RestockRequestService/RestockResolutionCreate</code></td><td>paying account balance increases by refund</td><td>✅ ok</td></tr>
<tr><td>79</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to record the supplier's solution<ul><li>status: accepted</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>5 missing items</li><li>3 resent</li><li>2 refunded Rp 20.000</li><li><code>Account 1</code></li></ul></td><td>resolve restock problem</td><td>resent goods arrive as new restock</td><td>🚧 unimplemented</td></tr>
<tr><td>80</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to record the supplier's solution<ul><li>status: accepted</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>5 missing items</li><li>3 resent</li><li>2 refunded Rp 20.000</li><li><code>Account 1</code></li></ul></td><td>call API <code>RestockRequestService/RestockResolutionCreate</code></td><td>both solutions recorded on restock</td><td>✅ ok</td></tr>
<tr><td>81</td><td><code>integration</code></td><td><code>selling:all</code><br>wants to record the supplier's solution<ul><li>status: accepted</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>5 missing items</li><li>3 resent</li><li>2 refunded Rp 20.000</li><li><code>Account 1</code></li></ul></td><td>call API <code>RestockRequestService/RestockResolutionCreate</code></td><td>paying account balance increases by refund</td><td>✅ ok</td></tr>
<tr><td>82</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to record the supplier's solution<ul><li>status: accepted</li><li>5 missing items</li><li>3 resent</li><li>2 not settled yet</li></ul></td><td>resolve restock problem</td><td>restock stays listed with 2 missing left</td><td>🚧 unimplemented</td></tr>
<tr><td rowspan="2" valign="top">83</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to record the platform's solution<ul><li>status: lost</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>part refunded: 4 pcs Rp 40.000</li><li>rest resent: 6 pcs</li><li><code>Account 1</code></li></ul></td><td rowspan="2" valign="top">resolve lost restock</td><td>both solutions recorded on restock</td><td>✅ ok</td></tr>
<tr><td>resent goods arrive as new restock</td><td>🚧 unimplemented</td></tr>
<tr><td>84</td><td><code>integration</code></td><td><code>selling:all</code><br>wants to record the platform's solution<ul><li>status: lost</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li>part refunded: 4 pcs Rp 40.000</li><li>rest resent: 6 pcs</li><li><code>Account 1</code></li></ul></td><td>call API <code>RestockRequestService/RestockResolutionCreate</code></td><td>paying account balance increases by refund</td><td>✅ ok</td></tr>
</table>

> 📝 **A note from a discussion (2026-11-16), not a decision.** Missing and broken units at the door are settled with
> the supplier, and a lost restock with the platform — by goods sent again, money back, or another way. The system
> should record it: the restocks with missing or broken units, the lost restocks, the solution, and its money in an
> account when there is any. Only the Lost tab exists today; nothing in the business docs asks for the rest yet, so
> these givens record the discussion as it stood. Goods sent again are proposed as a **new restock** that names the one
> it settles, so they are counted at the door like any other. One problem can be settled by **more than one solution**
> (part resent, part refunded), and a restock leaves the problem list only once every unit is covered.

## ready stock

What the product picker's *Siap* (ready) shows before the restock's warehouse is picked: what the team owns at every
warehouse together — the picker's every-warehouse total, agreed with the bundle form's (owner, 2026-12-01).

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>85</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to restock<ul><li>no warehouse picked</li><li><code>Product 1</code> owned at <code>Warehouse 1</code> and <code>Warehouse 2</code></li></ul></td><td>add products to restock</td><td><code>Product 1</code> ready shown as owned at <code>Warehouse 1</code> and <code>Warehouse 2</code> together</td><td>🚧 unimplemented</td></tr>
</table>

## correct from the list

The receiving warehouse corrects a received count from a *Diterima* row's ⋯ on the restock list — the same correction
as on the restock's page ([receive](#receive)), its form over the list
([the-list-corrects-a-received-count-from-its-menu](../../technical/frontend/restock_decision.md#the-list-corrects-a-received-count-from-its-menu)).

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="4" valign="top">86</td><td rowspan="4" valign="top"><code>e2e</code></td><td rowspan="4" valign="top"><code>warehouse:owner</code><br>wants to correct a received count<ul><li>status: accepted</li><li>all received: 10 of 10</li><li>received count too high: 8</li><li><code>Product 1</code> 10 pcs Rp 100.000</li><li><code>Rack 1</code></li><li><code>Supplier 1</code></li><li>on the restock list</li></ul></td><td rowspan="4" valign="top">correct received count restock</td><td>stays on restock list</td><td>✅ ok</td></tr>
<tr><td>missing items shown on its row</td><td><a href="#a-corrected-restock-shows-no-missing-on-the-list-row">❌ error</a></td></tr>
<tr><td>restock shows corrected received count</td><td>✅ ok</td></tr>
<tr><td>correction recorded in restock timeline</td><td>✅ ok</td></tr>
</table>

## notes

How a restock page draws its notes: each page oldest first, the newest at the foot, right over the box it was typed in
([the-restock-pages-notes-read-like-a-chat](../../technical/frontend/restock_decision.md#the-restock-pages-notes-read-like-a-chat)).
The server still answers newest first — [given 22](#create).

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>87</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to add a restock note<ul><li>status: ongoing</li><li>1 earlier note</li><li>on the restock page</li></ul></td><td>add restock note</td><td>new note last, right over the box</td><td>✅ ok</td></tr>
</table>

## Warnings

### cancel-restock-is-yes-or-no

⚠ The cancel asks one question, *did the money come back?* Yes puts the whole amount, product total + shipping cost,
back into the paying account; no posts nothing. Money that comes back in part, or more than was paid, is not
handled: the team answers yes or no (owner A, 2026-12-09: a cancel is just a cancel, nobody reviews it). The cancel
givens above check exactly that.

## Errors

### a-corrected-restock-shows-no-missing-on-the-list-row

| | |
| --- | --- |
| then | `warehouse:owner` wants to correct a received count (status: accepted · all received: 10 of 10 · received count too high: 8 · Product 1 10 pcs Rp 100.000 · Rack 1 · Supplier 1 · on the restock list) · correct received count restock · missing items shown on its row |
| expected | after the correction 10 → 8 from the list's ⋯, the restock's row shows *2 missing* — units a correction takes out read under the restock's existing *Kurang* word, marked (koreksi) ([a-wrong-stock-in-is-a-received-count-correction](../../business/inventory/adjustment_decision.md#a-wrong-stock-in-is-a-received-count-correction)) |
| actual | the row shows no missing at all, right after the save and on a fresh load alike. The restock's own page reads the correction right (*Received 8 · corrected from 10*, the timeline row) |
| cause | the row's *N missing* adds the door's MISSING problems and the line's `missing_by_correction` ([summary.ts](../../../frontend/src/features/restock/summary.ts#L36)), but `RestockRequestList` fills only the door's problem counts (`withRestockProblemCounts`, [restock_request_list.go](../../../backend/services/inventory_service/inventory_v1/restock_request_list.go#L175)); `missing_by_correction` is filled by `RestockRequestDetail` alone ([restock_request_detail.go](../../../backend/services/inventory_service/inventory_v1/restock_request_detail.go#L75)). The service doc says so on purpose — *a list row's kurang is the door's* ([rpc.md](../../services/inventory_service/rpc.md)) — written before this then |
| seen | the e2e run for owner (2026-12-19, [20261219-072732-478-acceptance-hfrada-screens.md](../../../e2e_report/tester/20261219-072732-478-acceptance-hfrada-screens.md)) |
| check | `warehouse:owner correct received count restock (status: accepted · all received: 10 of 10 · received count too high: 8 · Product 1 10 pcs Rp 100.000 · Rack 1 · Supplier 1 · on the restock list) — missing on its row` in [restock_warehouse_wants_to_correct_count.spec.ts](../../../frontend/e2e/inventory/restock_warehouse_wants_to_correct_count.spec.ts), marked `test.fail` until this is fixed |
