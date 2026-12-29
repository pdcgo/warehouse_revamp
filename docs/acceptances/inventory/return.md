# Acceptance — inventory / return

The parcel comes back: customer service or the warehouse returns the order, the return warehouse accepts it — and the
stock half of the accept: the batches the return warehouse makes, the missing and broken units the selling team bears,
the note copied to the order. The **Retur** menu (`/inventories/returns`) is not checked here: it is a preview on
invented rows, built before the return flow was decided
([return_decision.md](../../business/inventory/return_decision.md)), and no decision asks for it yet. Rules:
[guide.md](../guide.md)

## seed

Every given starts from this, in teams of their own. A product's stock, price and batch are the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Selling 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `team: Warehouse 2`
- `product: Product 1` · `Selling 1`
- `product: Product 2` · `Selling 2`
- `rack: Rack 1` · `Warehouse 1`

## return

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">1</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to return an order<ul><li>status: shipped</li><li>1 order</li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td rowspan="2" valign="top">return order</td><td>status changed from shipped to return</td><td>✅ ok</td></tr>
<tr><td>return recorded in order timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">2</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>selling:all</code><br>wants to return an order<ul><li>status: shipped</li><li>1 order</li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td rowspan="3" valign="top">call API <code>OrderService/OrderStatusChange</code></td><td>return warehouse sees order return</td><td>✅ ok</td></tr>
<tr><td>return recorded in analytic metric</td><td>✅ ok</td></tr>
<tr><td>return can be accepted</td><td>✅ ok</td></tr>
<tr><td>3</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to return an order<ul><li>status: shipping</li><li>1 order</li></ul></td><td>call API <code>OrderService/OrderStatusChange</code></td><td>status changed from shipping to return</td><td>✅ ok</td></tr>
<tr><td>4</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to return an order<ul><li>status: problem</li><li>1 order</li></ul></td><td>call API <code>OrderService/OrderStatusChange</code></td><td>status changed from problem to return</td><td>✅ ok</td></tr>
<tr><td>5</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to return an order<ul><li>status: completed</li><li>1 order</li></ul></td><td>call API <code>OrderService/OrderStatusChange</code></td><td>status changed from completed to return</td><td>✅ ok</td></tr>
<tr><td>6</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to return an order<ul><li>status: shipped</li><li>1 order</li><li>parcel in <code>Warehouse 1</code> before return claimed</li></ul></td><td>return order</td><td>status changed from shipped to return</td><td>✅ ok</td></tr>
<tr><td rowspan="4" valign="top">7</td><td rowspan="4" valign="top"><code>unittest</code></td><td rowspan="4" valign="top"><code>warehouse:all</code><br>wants to return an order<ul><li>status: shipped</li><li>1 order</li><li>parcel in <code>Warehouse 1</code> before return claimed</li></ul></td><td rowspan="4" valign="top">call API <code>OrderService/OrderStatusChange</code></td><td>return recorded in order timeline</td><td>✅ ok</td></tr>
<tr><td>selling team sees order return</td><td>✅ ok</td></tr>
<tr><td>return can be accepted</td><td>✅ ok</td></tr>
<tr><td>stock unchanged until the return is accepted</td><td>✅ ok</td></tr>
<tr><td>8</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to return an order<ul><li>status: picked</li><li>1 order</li></ul></td><td>call API <code>OrderService/OrderStatusChange</code></td><td>cannot return order</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">9</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product, 2 units</li><li>all returned</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li><li>no courier charge</li></ul></td><td rowspan="2" valign="top">accept return</td><td>status changed from return to return completed</td><td>✅ ok</td></tr>
<tr><td>accept recorded in order timeline</td><td>✅ ok</td></tr>
<tr><td rowspan="4" valign="top">10</td><td rowspan="4" valign="top"><code>unittest</code></td><td rowspan="4" valign="top"><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product, 2 units</li><li>all returned</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li><li>no courier charge</li></ul></td><td rowspan="4" valign="top">call API <code>OrderTransactionService/OrderTransactionReturn</code></td><td>ready stock of 1 product increases at return warehouse</td><td>✅ ok</td></tr>
<tr><td>stock on 1 rack increases</td><td>✅ ok</td></tr>
<tr><td>recorded in product history</td><td>✅ ok</td></tr>
<tr><td><code>Product 1</code> listed on <code>Warehouse 1</code>'s product list, its on hand up by 2</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">11</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product, 2 units</li><li>all returned</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li><li>no courier charge</li></ul></td><td rowspan="2" valign="top">call API <code>OrderService/OrderReturnAccept</code></td><td>selling team sees order return completed</td><td>✅ ok</td></tr>
<tr><td>return arrival recorded in analytic metric</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">12</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product, 3 units</li><li>1 broken, thrown away</li><li>1 missing</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td rowspan="3" valign="top">call API <code>OrderTransactionService/OrderTransactionReturn</code></td><td>ready stock increases by good items only</td><td>✅ ok</td></tr>
<tr><td>broken items thrown away</td><td>✅ ok</td></tr>
<tr><td>missing items recorded</td><td>✅ ok</td></tr>
<tr><td>13</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product, 3 units</li><li>1 broken, thrown away</li><li>1 missing</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td>call API <code>OrderService/OrderReturnAccept</code></td><td>broken and missing items shown in order timeline</td><td>✅ ok</td></tr>
<tr><td>14</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product</li><li>brokens on rack</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td>accept return<br><a href="order.md#brokens-on-rack-goes-against-a-business-decision">⚠ against a business decision</a></td><td>brokens on rack</td><td>🚧 unimplemented</td></tr>
<tr><td>15</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 2</code> of <code>Selling 2</code>, cross product</li><li>return map chosen: <code>Product 2</code> to <code>Product 1</code></li><li>all returned</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td>accept return</td><td>can print barcode of mapped own product</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">16</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 2</code> of <code>Selling 2</code>, cross product</li><li>return map chosen: <code>Product 2</code> to <code>Product 1</code></li><li>all returned</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td rowspan="2" valign="top">call API <code>OrderTransactionService/OrderTransactionReturn</code></td><td>ready stock of mapped own product increases</td><td>✅ ok</td></tr>
<tr><td>mapped own product listed on <code>Warehouse 1</code>'s product list</td><td>✅ ok</td></tr>
<tr><td>17</td><td><code>integration</code></td><td><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product</li><li>all returned</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li><li>courier charge Rp 10.000 with note</li></ul></td><td>call API <code>OrderService/OrderReturnAccept</code></td><td>courier charge recorded in liability to return warehouse</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">18</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product</li><li>return warehouse changed after order created, <code>Warehouse 1</code> to <code>Warehouse 2</code></li><li>parcel at old return warehouse <code>Warehouse 1</code></li></ul></td><td rowspan="3" valign="top">call API <code>OrderService/OrderReturnAccept</code></td><td>cannot accept return</td><td>✅ ok</td></tr>
<tr><td>message names new return warehouse</td><td>✅ ok</td></tr>
<tr><td>message says to keep parcel aside</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">19</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product</li><li><code>Warehouse 1</code> return warehouse</li><li>opname running on chosen rack <code>Rack 1</code></li></ul></td><td rowspan="2" valign="top">call API <code>OrderService/OrderReturnAccept</code></td><td>accept refused</td><td>✅ ok</td></tr>
<tr><td>message names opname</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">20</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product</li><li>3 units taken 2 from a Rp 10.000 batch and 1 from a Rp 12.000 batch</li><li>all returned</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td rowspan="2" valign="top">call API <code>OrderTransactionService/OrderTransactionReturn</code></td><td>2 batches made, each with its price, expiry and supplier</td><td>✅ ok</td></tr>
<tr><td>returned value Rp 32.000, the order's cost</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">21</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 2</code> of <code>Selling 2</code>, cross product</li><li>return map chosen: <code>Product 2</code> to <code>Product 1</code></li><li>borrowed at 20% markup: Rp 10.000 + 20% = Rp 12.000</li><li>all returned</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td rowspan="2" valign="top">call API <code>OrderTransactionService/OrderTransactionReturn</code></td><td>made at the price the team paid, markup included</td><td>✅ ok</td></tr>
<tr><td>the lender's batches untouched</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">22</td><td rowspan="3" valign="top"><code>unittest</code></td><td rowspan="3" valign="top"><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product</li><li>3 units from 2 batches</li><li>1 missing</li><li>1 broken</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td rowspan="3" valign="top">call API <code>OrderTransactionService/OrderTransactionReturn</code></td><td>broken and missing taken off the newest batches, newest first</td><td>✅ ok</td></tr>
<tr><td>missing and broken borne by the selling team, not the warehouse's debt</td><td>✅ ok</td></tr>
<tr><td>not counted in lost stock</td><td>✅ ok</td></tr>
<tr><td>23</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to accept a return<ul><li>status: return</li><li><code>Product 1</code> own product</li><li>1 broken</li><li>note "sobek di jahitan"</li><li><code>Rack 1</code></li><li><code>Warehouse 1</code> return warehouse</li></ul></td><td>call API <code>OrderService/OrderReturnAccept</code></td><td>note copied onto the order's warehouse note</td><td>✅ ok</td></tr>
</table>

> 📝 **Returns move to the warehouse's own screen** — the warehouse should manage returns at `/inventories/returns`, not
> through the order. A note for now, not a decision: the givens above follow today's flow, where a return is accepted on
> the order's page. It goes against
> [the-return-accept-page-is-accepted](../../business/inventory/return_decision.md#the-return-accept-page-is-accepted),
> which puts the accept at `/warehouse-orders/:orderId/accept-return`, opened from the pick page, the warehouse order
> detail and Receive a Return.

> 📝 These givens are the same as [order](order.md#return), ids 101–123 — a copy, so a change to one is made to
> the other too.
