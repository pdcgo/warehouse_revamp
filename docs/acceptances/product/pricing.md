# Acceptance — product / pricing

A product has no one price: each **batch** has its unit price, set when a restock is accepted, and stock leaves oldest
batch first (FIFO). A restock line is typed as its total, as the invoice prints it; a batch's unit price is the line's
total over its units plus the shipping and the courier's charge at the door, spread over **every** unit of the restock
([unit-price-is-line-price-plus-costs-per-unit](../../business/inventory/restock_decision.md#unit-price-is-line-price-plus-costs-per-unit)). An order costs what leaves the shelf — the batches it takes; another team's
product costs that plus its cross markup. The whens belong to other features (accept restock, create order); here they
check the price. A batch's price correction is [batch](../inventory/batch.md), a transfer keeping its price
[warehouse_transfer](../inventory/warehouse_transfer.md), a return at the order's cost [order](../inventory/order.md#return).
Business: [context.md](../../business/product/context.md#unit-pricing-system) · rules: [guide.md](../guide.md)

## seed

Every given starts from this, in teams of their own: `Selling 1` owns `Product 1` and `Product 2` and restocks them
into `Warehouse 1`; `Product 3` is `Selling 2`'s. A batch's price and stock are the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Selling 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `product: Product 1` · `Selling 1`
- `product: Product 2` · `Selling 1`
- `product: Product 3` · `Selling 2`

## price

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>1</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to accept a restock<ul><li><code>Product 1</code> 10 units, line total Rp 100.000</li><li>shipping Rp 20.000</li><li>courier's charge at the door Rp 10.000</li></ul></td><td>call API <code>RestockRequestService/RestockRequestAccept</code></td><td>batch unit price Rp 13.000: the shipping and the courier's charge spread over 10 units total</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to accept a restock<ul><li><code>Product 1</code> 10 units, line total Rp 100.000</li><li><code>Product 2</code> 5 units, line total Rp 100.000</li><li>shipping Rp 30.000</li></ul></td><td>call API <code>RestockRequestService/RestockRequestAccept</code></td><td>the shipping spread over 15 units total: <code>Product 1</code> Rp 12.000, <code>Product 2</code> Rp 22.000</td><td>✅ ok</td></tr>
<tr><td>3</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to accept a restock<ul><li><code>Product 1</code> already has a batch with price Rp 10.000</li><li>the new restock brings a batch with price Rp 12.000</li></ul></td><td>accept restock</td><td>the product list shows <code>Product 1</code>'s cost range Rp 10.000 – Rp 12.000</td><td>✅ ok</td></tr>
<tr><td>4</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to create an order<ul><li>own <code>Product 1</code></li><li>its oldest batch 3 left, with price Rp 10.000</li><li>its next batch with price Rp 12.000</li><li>5 ordered</li></ul></td><td>call API <code>OrderService/OrderCreate</code></td><td>order cost Rp 54.000: 3 from the oldest batch, 2 from the next</td><td>✅ ok</td></tr>
<tr><td>5</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to create an order<ul><li><code>Product 3</code> of <code>Selling 2</code></li><li>its batch with price Rp 10.000</li><li>cross markup 10% <a href="#the-old-system-priced-cross-differently">📝</a></li><li>1 ordered</li></ul></td><td>call API <code>OrderService/OrderCreate</code></td><td>order cost Rp 11.000, the 10% markup included</td><td>✅ ok</td></tr>
</table>

<a id="the-old-system-priced-cross-differently"></a>

> 📝 **The old system priced a cross unit differently** (the owner, 2026-11-26): `cross price = round(100 × cost /
> (100 − markup %))` — the markup taken as a share of the cross price, not added on top of the cost. For a cost of
> Rp 10.000 at 10%: the old system Rp 11.111, this one Rp 11.000 — the cost plus 10% of it, exact and never rounded
> ([context.md](../../business/product/context.md#crossshared-fee-markup): `fee = UnitPrice × Fee Markup`; the same in
> the order's take and the screens). Given 5 follows this system's rule; the old formula is only recorded here.
