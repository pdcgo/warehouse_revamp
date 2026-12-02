# Acceptance — inventory / order

Business: [order.md](../../business/inventory/order.md) · rules: [guide.md](../guide.md)

## seed

Every given starts from this, in teams of their own; `Selling 1` holds the account. A product's stock, price and
batch are the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Selling 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `team: Warehouse 2`
- `product: Product 1` · `Selling 1`
- `product: Product 2` · `Selling 2`
- `rack: Rack 1` · `Warehouse 1`
- `rack: Rack 2` · `Warehouse 1`
- `supplier: Supplier 1` · `Selling 1`
- `account: Account 1` · `bank BCA` · `Rp 0`

## create

The selling team places an order, and takes it back while it is still pending.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">1</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to create an order<ul><li><code>Product 1</code> own product, 1 unit Rp 10.000</li><li><code>Warehouse 1</code> fee Rp 1.000</li><li><code>Supplier 1</code></li><li>note</li><li>receipt label</li><li>typed in</li></ul></td><td rowspan="2" valign="top">create order</td><td>order created with 1 product</td><td>✅ ok</td></tr>
<tr><td>note shown in order timeline</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to create an order<ul><li><code>Product 1</code> own product, 1 unit Rp 10.000</li><li><code>Warehouse 1</code> fee Rp 1.000</li><li><code>Supplier 1</code></li><li>note</li><li>receipt label</li><li>typed in</li></ul></td><td>create order</td><td>order shows items cost and warehouse fee</td><td>⬜ untested</td></tr>
<tr><td rowspan="6" valign="top">3</td><td rowspan="6" valign="top"><code>unittest</code></td><td rowspan="6" valign="top"><code>selling:all</code><br>wants to create an order<ul><li><code>Product 1</code> own product, 1 unit Rp 10.000</li><li><code>Warehouse 1</code> fee Rp 1.000</li><li><code>Supplier 1</code></li><li>note</li><li>receipt label</li><li>typed in</li></ul></td><td rowspan="6" valign="top">call API <code>OrderService/OrderCreate</code></td><td>ready stock of 1 product decreases at 1 warehouse</td><td>⬜ untested</td></tr>
<tr><td>recorded in product history</td><td>⬜ untested</td></tr>
<tr><td>target warehouse sees order pending</td><td>⬜ untested</td></tr>
<tr><td>target warehouse can print receipt</td><td>⬜ untested</td></tr>
<tr><td>order recorded in analytic metric</td><td>⬜ untested</td></tr>
<tr><td>warehouse fee recorded in analytic metric</td><td>⬜ untested</td></tr>
<tr><td rowspan="3" valign="top">4</td><td rowspan="3" valign="top"><code>integration</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to create an order<ul><li><code>Product 1</code> own product, 1 unit Rp 10.000</li><li><code>Warehouse 1</code> fee Rp 1.000</li><li><code>Supplier 1</code></li><li>note</li><li>receipt label</li><li>typed in</li></ul></td><td rowspan="3" valign="top">call API <code>OrderService/OrderCreate</code></td><td>warehouse fee recorded in liability</td><td>⬜ untested</td></tr>
<tr><td>sale recorded in order settlement</td><td>⬜ untested</td></tr>
<tr><td>recorded at 1 supplier</td><td>⬜ untested</td></tr>
<tr><td rowspan="9" valign="top">5</td><td rowspan="9" valign="top"><code>unittest</code></td><td rowspan="9" valign="top"><code>selling:all</code><br>wants to create an order<ul><li><code>Product 2</code> of <code>Selling 2</code>, cross product, 1 unit Rp 12.000 with markup</li><li><code>Warehouse 1</code> fee Rp 1.000</li><li><code>Supplier 1</code></li><li>note</li><li>receipt label</li><li>typed in</li></ul></td><td rowspan="9" valign="top">call API <code>OrderService/OrderCreate</code></td><td>order created with 1 product</td><td>⬜ untested</td></tr>
<tr><td>note shown in order timeline</td><td>⬜ untested</td></tr>
<tr><td>ready stock of 1 product decreases at 1 warehouse</td><td>⬜ untested</td></tr>
<tr><td>cross team's ready stock decreases</td><td>⬜ untested</td></tr>
<tr><td>recorded in product history</td><td>⬜ untested</td></tr>
<tr><td>order shows items cost and warehouse fee</td><td>⬜ untested</td></tr>
<tr><td>target warehouse sees order pending</td><td>⬜ untested</td></tr>
<tr><td>target warehouse can print receipt</td><td>⬜ untested</td></tr>
<tr><td>order recorded in analytic metric</td><td>⬜ untested</td></tr>
<tr><td rowspan="4" valign="top">6</td><td rowspan="4" valign="top"><code>integration</code></td><td rowspan="4" valign="top"><code>selling:all</code><br>wants to create an order<ul><li><code>Product 2</code> of <code>Selling 2</code>, cross product, 1 unit Rp 12.000 with markup</li><li><code>Warehouse 1</code> fee Rp 1.000</li><li><code>Supplier 1</code></li><li>note</li><li>receipt label</li><li>typed in</li></ul></td><td rowspan="4" valign="top">call API <code>OrderService/OrderCreate</code></td><td>warehouse fee recorded in liability</td><td>⬜ untested</td></tr>
<tr><td>product fee recorded in liability to cross team</td><td>⬜ untested</td></tr>
<tr><td>sale recorded in order settlement</td><td>⬜ untested</td></tr>
<tr><td>recorded at 1 supplier</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">7</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to create an order<ul><li><code>Product 1</code> own product, 1 unit Rp 10.000</li><li><code>Warehouse 1</code> fee Rp 1.000</li><li><code>Supplier 1</code></li><li>note</li><li>receipt label</li><li>from draft</li></ul></td><td rowspan="2" valign="top">create order</td><td>order created with 1 product</td><td>✅ ok</td></tr>
<tr><td>draft removed from drafts</td><td>✅ ok</td></tr>
<tr><td rowspan="7" valign="top">8</td><td rowspan="7" valign="top"><code>unittest</code></td><td rowspan="7" valign="top"><code>selling:all</code><br>wants to create an order<ul><li><code>Product 1</code> own product, 1 unit Rp 10.000</li><li><code>Warehouse 1</code> fee Rp 1.000</li><li><code>Supplier 1</code></li><li>note</li><li>receipt label</li><li>from draft</li></ul></td><td rowspan="7" valign="top">call API <code>OrderService/OrderCreate</code></td><td>note shown in order timeline</td><td>⬜ untested</td></tr>
<tr><td>ready stock of 1 product decreases at 1 warehouse</td><td>⬜ untested</td></tr>
<tr><td>recorded in product history</td><td>⬜ untested</td></tr>
<tr><td>order shows items cost and warehouse fee</td><td>⬜ untested</td></tr>
<tr><td>target warehouse sees order pending</td><td>⬜ untested</td></tr>
<tr><td>target warehouse can print receipt</td><td>⬜ untested</td></tr>
<tr><td>order recorded in analytic metric</td><td>⬜ untested</td></tr>
<tr><td rowspan="3" valign="top">9</td><td rowspan="3" valign="top"><code>integration</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to create an order<ul><li><code>Product 1</code> own product, 1 unit Rp 10.000</li><li><code>Warehouse 1</code> fee Rp 1.000</li><li><code>Supplier 1</code></li><li>note</li><li>receipt label</li><li>from draft</li></ul></td><td rowspan="3" valign="top">call API <code>OrderService/OrderCreate</code></td><td>warehouse fee recorded in liability</td><td>⬜ untested</td></tr>
<tr><td>sale recorded in order settlement</td><td>⬜ untested</td></tr>
<tr><td>recorded at 1 supplier</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">10</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to create an order<ul><li><code>Shop 1</code></li><li><code>Product 1</code> own product</li><li><code>Warehouse 1</code></li><li>Order ID on 1 pending order of same shop</li></ul></td><td rowspan="2" valign="top">create order</td><td>warning names the used order in frontend</td><td>⬜ untested</td></tr>
<tr><td>can create but needs confirm in frontend</td><td>⬜ untested</td></tr>
<tr><td>11</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to create an order<ul><li><code>Shop 1</code></li><li><code>Product 1</code> own product</li><li><code>Warehouse 1</code></li><li>Order ID on 1 cancelled order of same shop</li></ul></td><td>create order</td><td>no warning in frontend</td><td>⬜ untested</td></tr>
<tr><td>12</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to create an order<ul><li><code>Shop 1</code></li><li><code>Product 1</code> own product</li><li><code>Warehouse 1</code></li><li>Order ID on 1 pending order of other shop <code>Shop 2</code></li></ul></td><td>create order</td><td>no warning in frontend</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">13</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to create an order<ul><li><code>Shop 1</code></li><li><code>Product 1</code> own product</li><li><code>Warehouse 1</code></li><li>Order ID on 1 draft of same shop</li></ul></td><td rowspan="2" valign="top">create order</td><td>warning names the draft in frontend</td><td>⬜ untested</td></tr>
<tr><td>can create but needs confirm in frontend</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">14</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to create an order<ul><li><code>Product 1</code> own product</li><li><code>Warehouse 1</code></li><li>debt to <code>Warehouse 1</code> Rp 100.000 at limit Rp 100.000</li></ul></td><td rowspan="2" valign="top">create order</td><td>order refused</td><td>✅ ok</td></tr>
<tr><td>message names team, debt and limit</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">15</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to create an order<ul><li><code>Product 2</code> of <code>Selling 2</code>, cross product</li><li><code>Warehouse 1</code></li><li>return map chosen</li><li>debt to <code>Selling 2</code> Rp 100.000 at limit Rp 100.000</li></ul></td><td rowspan="2" valign="top">call API <code>OrderService/OrderCreate</code></td><td>order refused</td><td>⬜ untested</td></tr>
<tr><td>message names team, debt and limit</td><td>⬜ untested</td></tr>
<tr><td>16</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to create an order<ul><li><code>Product 1</code> own product</li><li><code>Warehouse 1</code></li><li>debt to <code>Warehouse 1</code> Rp 80.000, 80% of limit Rp 100.000</li></ul></td><td>create order</td><td>order created</td><td>✅ ok</td></tr>
<tr><td>17</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to create an order<ul><li><code>Product 1</code> own product</li><li><code>Warehouse 1</code></li><li>debt to <code>Warehouse 1</code> Rp 80.000, 80% of limit Rp 100.000</li></ul></td><td>create order</td><td>has warning in frontend</td><td>⬜ untested</td></tr>
<tr><td>18</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to create an order<ul><li><code>Product 2</code> of <code>Selling 2</code>, cross product</li><li><code>Warehouse 1</code></li><li>no return map</li></ul></td><td>create order</td><td>reason shown in frontend</td><td>⬜ untested</td></tr>
<tr><td>19</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to create an order<ul><li><code>Product 2</code> of <code>Selling 2</code>, cross product</li><li><code>Warehouse 1</code></li><li>no return map</li></ul></td><td>call API <code>OrderService/OrderCreate</code></td><td>cannot create order</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">20</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to create an order<ul><li><code>Product 2</code> of <code>Selling 2</code>, cross product</li><li><code>Warehouse 1</code></li><li>return map chosen: <code>Product 2</code> to <code>Product 1</code></li></ul></td><td rowspan="2" valign="top">create order</td><td>return map saved and locked</td><td>✅ ok</td></tr>
<tr><td>return map used on next order</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">21</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to create an order<ul><li><code>Product 1</code> own product</li><li><code>Warehouse 1</code></li><li>no return warehouse set</li></ul></td><td rowspan="2" valign="top">call API <code>OrderService/OrderCreate</code></td><td>order refused</td><td>⬜ untested</td></tr>
<tr><td>message says to set return warehouse</td><td>⬜ untested</td></tr>
<tr><td>22</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to create an order<ul><li><code>Product 1</code> own product</li><li><code>Warehouse 1</code></li><li>ready stock less than ordered</li></ul></td><td>call API <code>OrderService/OrderCreate</code></td><td>order refused</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">23</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to cancel an order<ul><li>status: pending</li><li><code>Product 1</code> own product, 1 unit Rp 10.000</li><li><code>Warehouse 1</code> fee Rp 1.000</li><li><code>Rack 1</code></li><li><code>Supplier 1</code></li></ul></td><td rowspan="2" valign="top">cancel order</td><td>status changed from pending to cancelled</td><td>✅ ok</td></tr>
<tr><td>cancel recorded in order timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">24</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to cancel an order<ul><li>status: pending</li><li><code>Product 1</code> own product, 1 unit Rp 10.000</li><li><code>Warehouse 1</code> fee Rp 1.000</li><li><code>Rack 1</code></li><li><code>Supplier 1</code></li></ul></td><td rowspan="2" valign="top">call API <code>OrderService/OrderCancel</code></td><td>warehouse sees order cancelled</td><td>⬜ untested</td></tr>
<tr><td>cancel recorded in analytic metric</td><td>⬜ untested</td></tr>
<tr><td rowspan="6" valign="top">25</td><td rowspan="6" valign="top"><code>integration</code></td><td rowspan="6" valign="top"><code>selling:all</code><br>wants to cancel an order<ul><li>status: pending</li><li><code>Product 1</code> own product, 1 unit Rp 10.000</li><li><code>Warehouse 1</code> fee Rp 1.000</li><li><code>Rack 1</code></li><li><code>Supplier 1</code></li></ul></td><td rowspan="6" valign="top">call API <code>OrderService/OrderCancel</code></td><td>ready stock of 1 product increases at 1 warehouse</td><td>⬜ untested</td></tr>
<tr><td>stock on 1 rack increases</td><td>⬜ untested</td></tr>
<tr><td>recorded in product history</td><td>⬜ untested</td></tr>
<tr><td>warehouse fee reversed in liability</td><td>⬜ untested</td></tr>
<tr><td>sale cancelled in order settlement</td><td>⬜ untested</td></tr>
<tr><td>cancel recorded at 1 supplier</td><td>⬜ untested</td></tr>
<tr><td>26</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to cancel an order<ul><li>status: pending</li><li><code>Product 2</code> of <code>Selling 2</code>, cross product, 1 unit Rp 12.000 with markup</li><li><code>Warehouse 1</code></li><li><code>Rack 1</code></li><li><code>Supplier 1</code></li></ul></td><td>call API <code>OrderService/OrderCancel</code></td><td>status changed from pending to cancelled</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">27</td><td rowspan="2" valign="top"><code>integration</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to cancel an order<ul><li>status: pending</li><li><code>Product 2</code> of <code>Selling 2</code>, cross product, 1 unit Rp 12.000 with markup</li><li><code>Warehouse 1</code></li><li><code>Rack 1</code></li><li><code>Supplier 1</code></li></ul></td><td rowspan="2" valign="top">call API <code>OrderService/OrderCancel</code></td><td>cross team's ready stock increases</td><td>⬜ untested</td></tr>
<tr><td>product fee reversed in liability to cross team</td><td>⬜ untested</td></tr>
<tr><td rowspan="3" valign="top">28</td><td rowspan="3" valign="top"><code>integration</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to cancel an order<ul><li>status: pending</li><li><code>Product 1</code> own product</li><li><code>Warehouse 1</code></li><li>warehouse fee Rp 1.000 already paid from <code>Account 1</code></li></ul></td><td rowspan="3" valign="top">call API <code>OrderService/OrderCancel</code></td><td>warehouse fee reversed in liability</td><td>⬜ untested</td></tr>
<tr><td>warehouse owes the selling team the fee</td><td>⬜ untested</td></tr>
<tr><td>payment stays accepted, money not returned to the account</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">29</td><td rowspan="2" valign="top"><code>integration</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to cancel an order<ul><li>status: pending</li><li><code>Product 2</code> of <code>Selling 2</code>, cross product</li><li><code>Warehouse 1</code></li><li>product fee Rp 12.000 already paid</li></ul></td><td rowspan="2" valign="top">call API <code>OrderService/OrderCancel</code></td><td>product fee reversed in liability</td><td>⬜ untested</td></tr>
<tr><td>cross team owes the selling team the fee</td><td>⬜ untested</td></tr>
<tr><td>30</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to cancel an order<ul><li>status: processed</li><li><code>Product 1</code> own product</li><li><code>Warehouse 1</code></li></ul></td><td>call API <code>OrderService/OrderCancel</code></td><td>cannot cancel order</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">31</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to cancel an order<ul><li>status: pending</li><li><code>Product 1</code> own product</li><li><code>Warehouse 1</code></li><li>opname running on its rack <code>Rack 1</code></li></ul></td><td rowspan="2" valign="top">call API <code>OrderService/OrderCancel</code></td><td>cancel refused</td><td>⬜ untested</td></tr>
<tr><td>message names opname, who started it and when</td><td>⬜ untested</td></tr>
</table>

## draft

Drafts come in from a third-party app; the selling team finishes them in the order form, or clears them.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>32</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to see their drafts<ul><li>own drafts</li><li>colleague's drafts</li></ul></td><td>open menu <code>Orders ▸ Drafts</code></td><td>only own drafts shown</td><td>✅ ok</td></tr>
<tr><td>33</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to finish a draft<ul><li>1 draft from app</li><li><code>Product 1</code></li></ul></td><td>open draft order</td><td>draft opens in order form with its data</td><td>✅ ok</td></tr>
<tr><td>34</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to clear drafts<ul><li>1 draft</li></ul></td><td>call API <code>OrderDraftService/OrderDraftDelete</code></td><td>draft removed from drafts</td><td>⬜ untested</td></tr>
<tr><td>35</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to clear drafts<ul><li>multi drafts selected</li></ul></td><td>delete draft order</td><td>every selected draft removed</td><td>✅ ok</td></tr>
</table>

## edit

What can still change on an order after create: the resi, the shop, and notes added by either side.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">36</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to fix an order's resi<ul><li>status: pending</li><li>new resi</li></ul></td><td rowspan="2" valign="top">edit resi order</td><td>resi changed</td><td>✅ ok</td></tr>
<tr><td>old and new resi shown in order timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">37</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to fix an order's resi<ul><li>status: pending</li><li>new resi</li></ul></td><td rowspan="2" valign="top">call API <code>OrderService/OrderReceiptUpdate</code></td><td>warehouse sees new resi</td><td>⬜ untested</td></tr>
<tr><td>receipt scan finds order by new resi</td><td>⬜ untested</td></tr>
<tr><td>38</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to fix an order's resi<ul><li>status: processed</li><li>new label file</li></ul></td><td>edit resi order</td><td>label changed</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">39</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to fix an order's resi<ul><li>status: processed</li><li>new label file</li></ul></td><td rowspan="2" valign="top">call API <code>OrderService/OrderReceiptUpdate</code></td><td>label change shown in order timeline</td><td>⬜ untested</td></tr>
<tr><td>warehouse prints new label</td><td>⬜ untested</td></tr>
<tr><td>40</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to fix an order's resi<ul><li>status: picked</li><li>new resi</li><li>new label file</li></ul></td><td>call API <code>OrderService/OrderReceiptUpdate</code></td><td>resi and label changed</td><td>⬜ untested</td></tr>
<tr><td>41</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to fix an order's resi<ul><li>status: picked</li><li>label printed</li><li>wrong label uploaded</li><li>new label file</li></ul></td><td>edit resi order</td><td>warehouse told to reprint label</td><td>⬜ untested</td></tr>
<tr><td>42</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to fix an order's resi<ul><li>status: picked</li><li>label printed</li><li>wrong label uploaded</li><li>new label file</li></ul></td><td>call API <code>OrderService/OrderReceiptUpdate</code></td><td>label changed</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">43</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to fix an order's shop<ul><li>status: completed</li><li>order in wrong shop <code>Shop 1</code>, belongs to <code>Shop 2</code></li><li>statement import refused</li></ul></td><td rowspan="2" valign="top">edit shop order</td><td>shop changed</td><td>✅ ok</td></tr>
<tr><td>shop change shown in order timeline</td><td>✅ ok</td></tr>
<tr><td>44</td><td><code>integration</code></td><td><code>selling:all</code><br>wants to fix an order's shop<ul><li>status: completed</li><li>order in wrong shop <code>Shop 1</code>, belongs to <code>Shop 2</code></li><li>statement import refused</li></ul></td><td>call API <code>OrderService/OrderShopUpdate</code></td><td>statement import succeeds</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">45</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to leave a note on an order<ul><li>status: pending</li><li>1 order</li></ul></td><td rowspan="2" valign="top">add order note</td><td>note shown in order timeline</td><td>✅ ok</td></tr>
<tr><td>note shown as from selling team</td><td>✅ ok</td></tr>
<tr><td>46</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to leave a note on an order<ul><li>status: pending</li><li>1 order</li></ul></td><td>call API <code>OrderService/OrderNoteCreate</code></td><td>warehouse sees note</td><td>⬜ untested</td></tr>
<tr><td rowspan="3" valign="top">47</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>warehouse:all</code><br>wants to leave a note on an order<ul><li>status: processed</li><li>1 order</li></ul></td><td rowspan="3" valign="top">call API <code>OrderService/OrderNoteCreate</code></td><td>note shown in order timeline</td><td>⬜ untested</td></tr>
<tr><td>note shown as from warehouse</td><td>⬜ untested</td></tr>
<tr><td>selling team sees note</td><td>⬜ untested</td></tr>
</table>

## process

The order's way out: the warehouse confirms, picks, packs and hands it over, customer service marks it shipped and completes it.

### process: confirm

**pending → processed** — the warehouse takes the order on: prints the receipts and confirms. **processed / picked → pending** — it hands an order back.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">48</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to print receipts<ul><li>status: pending</li><li>multi orders</li><li>unboxing warning on</li></ul></td><td rowspan="2" valign="top">print receipt order</td><td>print page shows chosen orders</td><td>✅ ok</td></tr>
<tr><td>status of every order changed from pending to processed</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">49</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to print receipts<ul><li>status: pending</li><li>multi orders</li><li>unboxing warning on</li></ul></td><td rowspan="2" valign="top">call API <code>OrderService/OrderLabels</code></td><td>labels printed in one session</td><td>⬜ untested</td></tr>
<tr><td>unboxing video warning printed</td><td>⬜ untested</td></tr>
<tr><td>50</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to print receipts<ul><li>status: pending</li><li>multi orders</li><li>unboxing warning off</li></ul></td><td>call API <code>OrderService/OrderLabels</code></td><td>labels printed without unboxing warning</td><td>⬜ untested</td></tr>
<tr><td>51</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to print receipts<ul><li>status: pending</li><li>multi orders</li><li>1 order without label</li></ul></td><td>print receipt order</td><td>message names order without label</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">52</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to print receipts<ul><li>status: pending</li><li>multi orders</li><li>status change off</li></ul></td><td rowspan="2" valign="top">print receipt order</td><td>labels printed</td><td>⬜ untested</td></tr>
<tr><td>orders stay pending</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">53</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to print receipts<ul><li>status: processed</li><li>1 order</li><li>reprint</li></ul></td><td rowspan="2" valign="top">call API <code>OrderService/OrderLabels</code></td><td>label printed</td><td>⬜ untested</td></tr>
<tr><td>status unchanged</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">54</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to confirm an order<ul><li>status: pending</li><li>1 order</li></ul></td><td rowspan="2" valign="top">confirm order</td><td>status changed from pending to processed</td><td>✅ ok</td></tr>
<tr><td>confirm recorded in order timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">55</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>warehouse:all</code><br>wants to confirm an order<ul><li>status: pending</li><li>1 order</li></ul></td><td rowspan="3" valign="top">call API <code>OrderService/OrderStatusChange</code></td><td>selling team sees order processed</td><td>⬜ untested</td></tr>
<tr><td>confirm recorded in analytic metric</td><td>⬜ untested</td></tr>
<tr><td>package can be validated</td><td>⬜ untested</td></tr>
<tr><td>56</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to confirm an order<ul><li>status: pending</li><li>multi orders</li></ul></td><td>confirm order</td><td>status of every order changed from pending to processed</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">57</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to confirm an order<ul><li>status: pending</li><li>multi orders</li></ul></td><td rowspan="2" valign="top">call API <code>OrderService/OrderStatusChange</code></td><td>confirm recorded in each order timeline</td><td>⬜ untested</td></tr>
<tr><td>selling team sees every order processed</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">58</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to hand an order back to pending<ul><li>status: processed</li><li>goods missing on rack</li><li>note</li></ul></td><td rowspan="2" valign="top">back to pending order</td><td>status changed from processed to pending</td><td>✅ ok</td></tr>
<tr><td>note shown in order timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">59</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>warehouse:all</code><br>wants to hand an order back to pending<ul><li>status: processed</li><li>goods missing on rack</li><li>note</li></ul></td><td rowspan="3" valign="top">call API <code>OrderService/OrderStatusChange</code></td><td>selling team sees order pending</td><td>⬜ untested</td></tr>
<tr><td>back to pending recorded in analytic metric</td><td>⬜ untested</td></tr>
<tr><td>order can be cancelled</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">60</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to hand an order back to pending<ul><li>status: picked</li><li>cancelled on platform</li><li>goods back on rack</li><li>note</li></ul></td><td rowspan="2" valign="top">call API <code>OrderService/OrderStatusChange</code></td><td>status changed from picked to pending</td><td>⬜ untested</td></tr>
<tr><td>note shown in order timeline</td><td>⬜ untested</td></tr>
</table>

### process: pick and pack

**processed → picked** — the goods come off the racks, for many orders at once, and each package is validated by scanning every item.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>61</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to pick goods for many orders<ul><li>status: processed</li><li>multi orders</li><li>grouped by product</li></ul></td><td>bulk pick order</td><td>each product shown with total quantity and its racks</td><td>✅ ok</td></tr>
<tr><td>62</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to pick goods for many orders<ul><li>status: processed</li><li>multi orders</li><li>grouped by product</li></ul></td><td>call API <code>OrderService/OrderPickLines</code></td><td>order stays processed</td><td>⬜ untested</td></tr>
<tr><td>63</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to pick goods for many orders<ul><li>status: processed</li><li>multi orders</li><li>grouped by order</li></ul></td><td>bulk pick order</td><td>each order shown with its products and racks</td><td>⬜ untested</td></tr>
<tr><td rowspan="4" valign="top">64</td><td rowspan="4" valign="top"><code>e2e</code></td><td rowspan="4" valign="top"><code>warehouse:owner</code><br>wants to validate an order's package<ul><li>status: processed</li><li><code>Product 1</code></li><li><code>Rack 1</code></li><li>opened by receipt scan</li><li>all items scanned</li></ul></td><td rowspan="4" valign="top">validate package order</td><td>pick page opens from receipt scan</td><td>✅ ok</td></tr>
<tr><td>pick page shows 1 rack for 1 product</td><td>✅ ok</td></tr>
<tr><td>every scanned item correct</td><td>✅ ok</td></tr>
<tr><td>status changed from processed to picked</td><td>✅ ok</td></tr>
<tr><td rowspan="4" valign="top">65</td><td rowspan="4" valign="top"><code>unittest</code></td><td rowspan="4" valign="top"><code>warehouse:all</code><br>wants to validate an order's package<ul><li>status: processed</li><li><code>Product 1</code></li><li><code>Rack 1</code></li><li>opened by receipt scan</li><li>all items scanned</li></ul></td><td rowspan="4" valign="top">call API <code>OrderService/OrderStatusChange</code></td><td>pick recorded in order timeline</td><td>⬜ untested</td></tr>
<tr><td>selling team sees order picked</td><td>⬜ untested</td></tr>
<tr><td>pick recorded in analytic metric</td><td>⬜ untested</td></tr>
<tr><td>order can be handed over</td><td>⬜ untested</td></tr>
<tr><td>66</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to validate an order's package<ul><li>status: processed</li><li><code>Product 1</code></li><li>2 racks <code>Rack 1</code> and <code>Rack 2</code></li><li>all items scanned</li></ul></td><td>call API <code>InventoryService/StockPickLocations</code></td><td>pick page shows 2 racks with quantity of each</td><td>⬜ untested</td></tr>
<tr><td>67</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to validate an order's package<ul><li>status: processed</li><li><code>Product 1</code></li><li>2 racks <code>Rack 1</code> and <code>Rack 2</code></li><li>all items scanned</li></ul></td><td>call API <code>OrderService/OrderStatusChange</code></td><td>status changed from processed to picked</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">68</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to validate an order's package<ul><li>status: processed</li><li>item not on order scanned</li></ul></td><td rowspan="2" valign="top">validate package order</td><td>scan refused with wrong sound</td><td>⬜ untested</td></tr>
<tr><td>cannot set picked</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">69</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to validate an order's package<ul><li>status: processed</li><li>more items than ordered scanned</li></ul></td><td rowspan="2" valign="top">validate package order</td><td>scan refused with wrong sound</td><td>⬜ untested</td></tr>
<tr><td>item count stays at ordered quantity</td><td>⬜ untested</td></tr>
<tr><td>70</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to validate an order's package<ul><li>status: processed</li><li>not every item scanned</li></ul></td><td>validate package order</td><td>cannot set picked</td><td>⬜ untested</td></tr>
<tr><td>71</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to validate an order's package<ul><li>status: processed</li><li><code>Product 1</code></li><li>restock sticker scanned</li></ul></td><td>validate package order</td><td>every scanned item correct</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">72</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to validate an order's package<ul><li>status: processed</li><li>1 receipt on 2 orders</li><li>receipt scan</li></ul></td><td rowspan="2" valign="top">validate package order</td><td>both orders shown</td><td>⬜ untested</td></tr>
<tr><td>no pick page opened</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">73</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to validate an order's package<ul><li>status: cancel</li><li>receipt of cancelled order scanned</li></ul></td><td rowspan="2" valign="top">validate package order</td><td>scan marked with wrong sound</td><td>⬜ untested</td></tr>
<tr><td>no pick page opened</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">74</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to validate an order's package<ul><li>status: picked</li><li>set picked by another person</li></ul></td><td rowspan="2" valign="top">call API <code>OrderService/OrderStatusChange</code></td><td>set picked refused</td><td>⬜ untested</td></tr>
<tr><td>message says already picked</td><td>⬜ untested</td></tr>
</table>

### process: hand over

**picked → shipping** — the packed parcels go to the courier by scan. Finding one in the pile changes no status.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>75</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to hand an order to the courier<ul><li>status: picked</li><li>1 order</li><li>receipt scan</li><li>bulk handover off</li></ul></td><td>hand over order</td><td>status changed from picked to shipping</td><td>✅ ok</td></tr>
<tr><td rowspan="4" valign="top">76</td><td rowspan="4" valign="top"><code>unittest</code></td><td rowspan="4" valign="top"><code>warehouse:all</code><br>wants to hand an order to the courier<ul><li>status: picked</li><li>1 order</li><li>receipt scan</li><li>bulk handover off</li></ul></td><td rowspan="4" valign="top">call API <code>OrderService/OrderStatusChange</code></td><td>hand over recorded in order timeline</td><td>⬜ untested</td></tr>
<tr><td>selling team sees order shipping</td><td>⬜ untested</td></tr>
<tr><td>hand over recorded in analytic metric</td><td>⬜ untested</td></tr>
<tr><td>order can be marked shipped</td><td>⬜ untested</td></tr>
<tr><td>77</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to hand an order to the courier<ul><li>status: picked</li><li>multi orders</li><li>receipt scan</li><li>bulk handover on</li></ul></td><td>hand over order</td><td>status of every order changed from picked to shipping</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">78</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to hand an order to the courier<ul><li>status: picked</li><li>multi orders</li><li>receipt scan</li><li>bulk handover on</li></ul></td><td rowspan="2" valign="top">hand over order</td><td>scanned orders collected in list</td><td>⬜ untested</td></tr>
<tr><td>parcel count per courier shown</td><td>⬜ untested</td></tr>
<tr><td>79</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to hand an order to the courier<ul><li>status: picked</li><li>multi orders</li><li>receipt scan</li><li>bulk handover on</li></ul></td><td>call API <code>OrderService/OrderStatusChange</code></td><td>hand over recorded in each order timeline</td><td>⬜ untested</td></tr>
<tr><td>80</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to hand an order to the courier<ul><li>status: picked</li><li>multi orders</li><li>selected from list</li></ul></td><td>call API <code>OrderService/OrderStatusChange</code></td><td>status of every order changed from picked to shipping</td><td>⬜ untested</td></tr>
<tr><td>81</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to hand an order to the courier<ul><li>status: processed</li><li>receipt scan</li></ul></td><td>hand over order</td><td>scan marked error with wrong sound</td><td>⬜ untested</td></tr>
<tr><td>82</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to hand an order to the courier<ul><li>status: picked</li><li>same receipt scanned twice</li><li>bulk handover on</li></ul></td><td>hand over order</td><td>order listed once</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">83</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to hand an order to the courier<ul><li>status: picked</li><li>1 receipt on 2 orders</li><li>receipt scan</li></ul></td><td rowspan="2" valign="top">hand over order</td><td>both orders shown</td><td>⬜ untested</td></tr>
<tr><td>no order handed over</td><td>⬜ untested</td></tr>
<tr><td>84</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to hand an order to the courier<ul><li>status: picked and processed</li><li>multi orders</li><li>selected from list</li></ul></td><td>hand over order</td><td>picked orders changed from picked to shipping</td><td>✅ ok</td></tr>
<tr><td>85</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to hand an order to the courier<ul><li>status: picked and processed</li><li>multi orders</li><li>selected from list</li></ul></td><td>hand over order</td><td>processed orders skipped with warning</td><td>⬜ untested</td></tr>
<tr><td>86</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to hand an order to the courier<ul><li>receipt not found</li><li>receipt scan</li></ul></td><td>hand over order</td><td>scan marked not found with wrong sound</td><td>⬜ untested</td></tr>
<tr><td>87</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to hand an order to the courier<ul><li>status: picked</li><li>1 receipt on 1 order and 1 cancelled order</li><li>receipt scan</li></ul></td><td>hand over order</td><td>status changed from picked to shipping</td><td>⬜ untested</td></tr>
<tr><td>88</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to hand an order to the courier<ul><li>status: processed</li><li>bulk handover on</li><li>only error scans</li></ul></td><td>hand over order</td><td>cannot hand over</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">89</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to hand an order to the courier<ul><li>status: picked and processed</li><li>multi orders</li><li>receipt scan</li><li>bulk handover on</li></ul></td><td rowspan="2" valign="top">hand over order</td><td>only picked orders handed over</td><td>⬜ untested</td></tr>
<tr><td>processed scans marked error</td><td>⬜ untested</td></tr>
<tr><td>90</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to hand an order to the courier<ul><li>status: picked</li><li>resi changed after label printed</li><li>old label scanned</li></ul></td><td>call API <code>OrderService/OrderList</code></td><td>scan marked not found with wrong sound</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">91</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to find a parcel in a pile<ul><li>status: picked</li><li>1 order</li><li>its label scanned</li></ul></td><td rowspan="2" valign="top">find parcel</td><td>scan shows match with right sound</td><td>⬜ untested</td></tr>
<tr><td>order status unchanged</td><td>⬜ untested</td></tr>
<tr><td>92</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to find a parcel in a pile<ul><li>status: shipping</li><li>1 order</li><li>another order's label scanned</li></ul></td><td>find parcel</td><td>scan shows not this parcel with wrong sound</td><td>⬜ untested</td></tr>
<tr><td>93</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to find a parcel in a pile<ul><li>status: picked</li><li>1 order</li><li>no resi recorded</li><li>its Order ID scanned</li></ul></td><td>find parcel</td><td>scan shows match with right sound</td><td>⬜ untested</td></tr>
<tr><td>94</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to find a parcel in a pile<ul><li>status: picked</li><li>1 order</li><li>resi changed after label printed</li><li>old label scanned</li></ul></td><td>find parcel</td><td>scan shows not this parcel with wrong sound</td><td>⬜ untested</td></tr>
<tr><td>95</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to find a parcel in a pile<ul><li>status: shipping</li><li>2 orders with same Order ID</li><li>other order's label scanned</li></ul></td><td>find parcel<br><a href="#a-same-order-id-matches-another-parcel">⚠ a risk</a></td><td>scan shows match with right sound</td><td>⬜ untested</td></tr>
</table>

### process: delivery

**shipping → shipped → completed** — customer service follows the parcel on the platform.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>96</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to mark an order shipped<ul><li>status: shipping</li><li>1 order</li></ul></td><td>mark shipped order</td><td>status changed from shipping to shipped</td><td>✅ ok</td></tr>
<tr><td>97</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to mark an order shipped<ul><li>status: shipping</li><li>1 order</li></ul></td><td>mark shipped order</td><td>parcel tracking shown on order</td><td>⬜ untested</td></tr>
<tr><td rowspan="4" valign="top">98</td><td rowspan="4" valign="top"><code>unittest</code></td><td rowspan="4" valign="top"><code>selling:all</code><br>wants to mark an order shipped<ul><li>status: shipping</li><li>1 order</li></ul></td><td rowspan="4" valign="top">call API <code>OrderService/OrderStatusChange</code></td><td>shipped recorded in order timeline</td><td>⬜ untested</td></tr>
<tr><td>warehouse sees order shipped</td><td>⬜ untested</td></tr>
<tr><td>shipped recorded in analytic metric</td><td>⬜ untested</td></tr>
<tr><td>order can be completed</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">99</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to complete an order<ul><li>status: shipped</li><li>1 order</li></ul></td><td rowspan="2" valign="top">complete order</td><td>status changed from shipped to completed</td><td>✅ ok</td></tr>
<tr><td>complete recorded in order timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">100</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:all</code><br>wants to complete an order<ul><li>status: shipped</li><li>1 order</li></ul></td><td rowspan="2" valign="top">call API <code>OrderService/OrderStatusChange</code></td><td>warehouse sees order completed</td><td>⬜ untested</td></tr>
<tr><td>complete recorded in analytic metric</td><td>⬜ untested</td></tr>
</table>

## return

The parcel comes back: customer service or the warehouse returns the order, the return warehouse accepts it.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">101</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to return an order<ul><li>status: shipped</li><li>1 order</li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td rowspan="2" valign="top">return order</td><td>status changed from shipped to return</td><td>✅ ok</td></tr>
<tr><td>return recorded in order timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">102</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to return an order<ul><li>status: shipped</li><li>1 order</li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td rowspan="3" valign="top">call API <code>OrderService/OrderStatusChange</code></td><td>return warehouse sees order return</td><td>⬜ untested</td></tr>
<tr><td>return recorded in analytic metric</td><td>⬜ untested</td></tr>
<tr><td>return can be accepted</td><td>⬜ untested</td></tr>
<tr><td>103</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to return an order<ul><li>status: shipping</li><li>1 order</li></ul></td><td>call API <code>OrderService/OrderStatusChange</code></td><td>status changed from shipping to return</td><td>⬜ untested</td></tr>
<tr><td>104</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to return an order<ul><li>status: problem</li><li>1 order</li></ul></td><td>call API <code>OrderService/OrderStatusChange</code></td><td>status changed from problem to return</td><td>⬜ untested</td></tr>
<tr><td>105</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to return an order<ul><li>status: completed</li><li>1 order</li></ul></td><td>call API <code>OrderService/OrderStatusChange</code></td><td>status changed from completed to return</td><td>⬜ untested</td></tr>
<tr><td>106</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to return an order<ul><li>status: shipped</li><li>1 order</li><li>parcel in <code>Warehouse 1</code> before return claimed</li></ul></td><td>return order</td><td>status changed from shipped to return</td><td>✅ ok</td></tr>
<tr><td rowspan="4" valign="top">107</td><td rowspan="4" valign="top"><code>unittest</code></td><td rowspan="4" valign="top"><code>warehouse:all</code><br>wants to return an order<ul><li>status: shipped</li><li>1 order</li><li>parcel in <code>Warehouse 1</code> before return claimed</li></ul></td><td rowspan="4" valign="top">call API <code>OrderService/OrderStatusChange</code></td><td>return recorded in order timeline</td><td>⬜ untested</td></tr>
<tr><td>selling team sees order return</td><td>⬜ untested</td></tr>
<tr><td>return can be accepted</td><td>⬜ untested</td></tr>
<tr><td>stock unchanged until the return is accepted</td><td>⬜ untested</td></tr>
<tr><td>108</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to return an order<ul><li>status: picked</li><li>1 order</li></ul></td><td>call API <code>OrderService/OrderStatusChange</code></td><td>cannot return order</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">109</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product, 2 units</li><li>all returned</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li><li>no courier charge</li></ul></td><td rowspan="2" valign="top">accept return</td><td>status changed from return to return completed</td><td>✅ ok</td></tr>
<tr><td>accept recorded in order timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">110</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product, 2 units</li><li>all returned</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li><li>no courier charge</li></ul></td><td rowspan="3" valign="top">call API <code>OrderTransactionService/OrderTransactionReturn</code></td><td>ready stock of 1 product increases at return warehouse</td><td>⬜ untested</td></tr>
<tr><td>stock on 1 rack increases</td><td>⬜ untested</td></tr>
<tr><td>recorded in product history</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">111</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product, 2 units</li><li>all returned</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li><li>no courier charge</li></ul></td><td rowspan="2" valign="top">call API <code>OrderService/OrderReturnAccept</code></td><td>selling team sees order return completed</td><td>⬜ untested</td></tr>
<tr><td>return arrival recorded in analytic metric</td><td>⬜ untested</td></tr>
<tr><td rowspan="3" valign="top">112</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product, 3 units</li><li>1 broken, thrown away</li><li>1 missing</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td rowspan="3" valign="top">call API <code>OrderTransactionService/OrderTransactionReturn</code></td><td>ready stock increases by good items only</td><td>⬜ untested</td></tr>
<tr><td>broken items thrown away</td><td>⬜ untested</td></tr>
<tr><td>missing items recorded</td><td>⬜ untested</td></tr>
<tr><td>113</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product, 3 units</li><li>1 broken, thrown away</li><li>1 missing</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td>call API <code>OrderService/OrderReturnAccept</code></td><td>broken and missing items shown in order timeline</td><td>⬜ untested</td></tr>
<tr><td>114</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product</li><li>brokens on rack</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td>accept return<br><a href="#brokens-on-rack-goes-against-a-business-decision">⚠ against a business decision</a></td><td>brokens on rack</td><td>🚧 unimplemented</td></tr>
<tr><td>115</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 2</code> of <code>Selling 2</code>, cross product</li><li>return map chosen: <code>Product 2</code> to <code>Product 1</code></li><li>all returned</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td>accept return</td><td>can print barcode of mapped own product</td><td>⬜ untested</td></tr>
<tr><td>116</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 2</code> of <code>Selling 2</code>, cross product</li><li>return map chosen: <code>Product 2</code> to <code>Product 1</code></li><li>all returned</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td>call API <code>OrderTransactionService/OrderTransactionReturn</code></td><td>ready stock of mapped own product increases</td><td>⬜ untested</td></tr>
<tr><td>117</td><td><code>integration</code></td><td><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product</li><li>all returned</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li><li>courier charge Rp 10.000 with note</li></ul></td><td>call API <code>OrderService/OrderReturnAccept</code></td><td>courier charge recorded in liability to return warehouse</td><td>⬜ untested</td></tr>
<tr><td rowspan="3" valign="top">118</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product</li><li>return warehouse changed after order created, <code>Warehouse 1</code> to <code>Warehouse 2</code></li><li>parcel at old return warehouse <code>Warehouse 1</code></li></ul></td><td rowspan="3" valign="top">call API <code>OrderService/OrderReturnAccept</code></td><td>cannot accept return</td><td>⬜ untested</td></tr>
<tr><td>message names new return warehouse</td><td>⬜ untested</td></tr>
<tr><td>message says to keep parcel aside</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">119</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product</li><li><code>Warehouse 1</code> return warehouse</li><li>opname running on chosen rack <code>Rack 1</code></li></ul></td><td rowspan="2" valign="top">call API <code>OrderService/OrderReturnAccept</code></td><td>accept refused</td><td>⬜ untested</td></tr>
<tr><td>message names opname</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">120</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product</li><li>3 units taken 2 from a Rp 10.000 batch and 1 from a Rp 12.000 batch</li><li>all returned</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td rowspan="2" valign="top">call API <code>OrderTransactionService/OrderTransactionReturn</code></td><td>2 batches made, each with its price, expiry and supplier</td><td>⬜ untested</td></tr>
<tr><td>returned value Rp 32.000, the order's cost</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">121</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 2</code> of <code>Selling 2</code>, cross product</li><li>return map chosen: <code>Product 2</code> to <code>Product 1</code></li><li>borrowed at 20% markup: Rp 10.000 + 20% = Rp 12.000</li><li>all returned</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td rowspan="2" valign="top">call API <code>OrderTransactionService/OrderTransactionReturn</code></td><td>made at the price the team paid, markup included</td><td>⬜ untested</td></tr>
<tr><td>the lender's batches untouched</td><td>⬜ untested</td></tr>
<tr><td rowspan="3" valign="top">122</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product</li><li>3 units from 2 batches</li><li>1 missing</li><li>1 broken</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td rowspan="3" valign="top">call API <code>OrderTransactionService/OrderTransactionReturn</code></td><td>broken and missing taken off the newest batches, newest first</td><td>⬜ untested</td></tr>
<tr><td>missing and broken borne by the selling team, not the warehouse's debt</td><td>⬜ untested</td></tr>
<tr><td>not counted in lost stock</td><td>⬜ untested</td></tr>
<tr><td>123</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product</li><li>1 broken</li><li>note "sobek di jahitan"</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td>call API <code>OrderService/OrderReturnAccept</code></td><td>note copied onto the order's warehouse note</td><td>⬜ untested</td></tr>
</table>

## problem and lost

After the handover something goes wrong: customer service marks a problem and resolves it, or writes the parcel off as lost — and the warehouse puts a lost parcel that turns up back in stock.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">124</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to mark an order as problem<ul><li>status: shipped</li><li>1 order</li></ul></td><td rowspan="2" valign="top">mark problem order</td><td>status changed from shipped to problem</td><td>✅ ok</td></tr>
<tr><td>problem recorded in order timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">125</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to mark an order as problem<ul><li>status: shipped</li><li>1 order</li></ul></td><td rowspan="3" valign="top">call API <code>OrderService/OrderStatusChange</code></td><td>warehouse sees order problem</td><td>⬜ untested</td></tr>
<tr><td>problem recorded in analytic metric</td><td>⬜ untested</td></tr>
<tr><td>dispute can be resolved</td><td>⬜ untested</td></tr>
<tr><td>126</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to resolve a dispute<ul><li>status: problem</li><li>1 order</li></ul></td><td>resolve dispute order</td><td>status changed from problem to completed</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">127</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to resolve a dispute<ul><li>status: problem</li><li>1 order</li></ul></td><td rowspan="3" valign="top">call API <code>OrderService/OrderStatusChange</code></td><td>resolve recorded in order timeline</td><td>⬜ untested</td></tr>
<tr><td>warehouse sees order completed</td><td>⬜ untested</td></tr>
<tr><td>resolve recorded in analytic metric</td><td>⬜ untested</td></tr>
<tr><td>128</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to mark an order lost<ul><li>status: shipped</li><li>1 order</li></ul></td><td>mark lost order</td><td>status changed from shipped to lost</td><td>✅ ok</td></tr>
<tr><td>129</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to mark an order lost<ul><li>status: shipped</li><li>1 order</li></ul></td><td>mark lost order</td><td>no status change available on lost order</td><td>⬜ untested</td></tr>
<tr><td rowspan="3" valign="top">130</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to mark an order lost<ul><li>status: shipped</li><li>1 order</li></ul></td><td rowspan="3" valign="top">call API <code>OrderService/OrderStatusChange</code></td><td>lost recorded in order timeline</td><td>⬜ untested</td></tr>
<tr><td>warehouse sees order lost</td><td>⬜ untested</td></tr>
<tr><td>lost recorded in analytic metric</td><td>⬜ untested</td></tr>
<tr><td>131</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to mark an order lost<ul><li>status: problem</li><li>1 order</li></ul></td><td>call API <code>OrderService/OrderStatusChange</code></td><td>status changed from problem to lost</td><td>⬜ untested</td></tr>
<tr><td>132</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to mark an order lost<ul><li>status: return</li><li>1 order</li></ul></td><td>call API <code>OrderService/OrderStatusChange</code></td><td>status changed from return to lost</td><td>⬜ untested</td></tr>
<tr><td>133</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to put a found parcel back in stock<ul><li>status: lost</li><li>parcel back at warehouse <code>Warehouse 1</code></li><li><code>Product 1</code></li><li><code>Rack 1</code></li></ul></td><td>report found</td><td>found names the lost order</td><td>✅ ok</td></tr>
<tr><td>134</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to put a found parcel back in stock<ul><li>status: lost</li><li>parcel back at warehouse <code>Warehouse 1</code></li><li><code>Product 1</code></li><li><code>Rack 1</code></li></ul></td><td>call API <code>FoundRequestService/FoundRequestCreate</code></td><td>order stays lost</td><td>⬜ untested</td></tr>
</table>

## export

Either side takes the list it is looking at — its filter, every page — to a spreadsheet.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">135</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to take orders to a spreadsheet<ul><li>status tab: shipped</li><li>multi pages</li><li>each order <code>Product 1</code> Rp 10.000, <code>Warehouse 1</code> fee Rp 1.000</li></ul></td><td rowspan="2" valign="top">export order</td><td>file holds every order of the tab, all pages</td><td>✅ ok</td></tr>
<tr><td>progress shown while exporting</td><td>✅ ok</td></tr>
<tr><td>136</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to take orders to a spreadsheet<ul><li>status tab: shipped</li><li>multi pages</li><li>each order <code>Product 1</code> Rp 10.000, <code>Warehouse 1</code> fee Rp 1.000</li></ul></td><td>call API <code>OrderService/OrderExport</code></td><td>file shows money columns</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">137</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to take orders to a spreadsheet<ul><li>status tab: picked</li><li>filter search: <code>Order ID</code> of 3 picked orders</li></ul></td><td rowspan="2" valign="top">call API <code>OrderService/OrderExport</code></td><td>file holds only the filtered orders</td><td>⬜ untested</td></tr>
<tr><td>file shows no seller money</td><td>⬜ untested</td></tr>
</table>

## import

> ❓ **Open — no givens yet (2026-11-17).** Importing a marketplace file of orders is not decided, so it is held as
> questions until it is. The settlement import is the main import; this one has to be placed beside it.
>
> - **What does it change?** The order's status only, as the system does today (after handover), or also the order's
>   settlement — the sale total (*Terjual*), or the payout and deductions the settlement import already posts?
> - **How are the products in the file treated?** Matched to the order's lines, used to correct them, or ignored?
> - **An order in the file with no order here** — ignored, listed, or made into a draft? And one that belongs to
>   another shop?
> - **Which statuses may it move, and from when?** Only after handover today: shipped, completed, return, lost.
> - **One file, two imports?** If the platform's files overlap, which import owns which figure, so nothing is posted twice.

## Warnings

### a-same-order-id-matches-another-parcel

⚠ Find This Parcel matches a scan against the order's resi, its Order ID and its order number. An Order ID may sit on
two live orders of one shop (it is warned at create, not refused), so when both parcels are in the same pile, scanning
the OTHER order's label still reads *Match — this is the parcel* if the label carries the Order ID. A different resi
tells them apart; the Order ID does not. Recorded as a risk: the given checks the system as it is.

### brokens-on-rack-goes-against-a-business-decision

⚠ *brokens on rack* is written to match restock, where a broken unit may be thrown away or put on a rack. For a
return the owner decided the other way: a broken returned unit is **thrown away, never shelved**, because the stock
holds sellable units only, and shelving it is named as *not chosen*
([a-broken-returned-unit-is-thrown-away-at-the-door](../../business/inventory/return_decision.md#a-broken-returned-unit-is-thrown-away-at-the-door)).
The system follows that decision. The given stays 🚧 until the business owner settles which one holds.
