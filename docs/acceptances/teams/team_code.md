# Acceptance — teams / team_code

A team's **code** — the prefix in front of every product code it owns (`ABC-SHOE-42`). Its owner and admin change it in
Settings, and the root team's administrator on the Teams page; the team's products then take the new code and are tagged `need_reprint_code`, since their printed stickers no
longer match, until each warehouse holding their stock reprints the labels. Business: [a-team-code-change-recomposes-its-product-codes](../../business/product/context_decision.md#a-team-code-change-recomposes-its-product-codes) ·
[products-have-their-own-tag-list](../../business/product/context_decision.md#products-have-their-own-tag-list) · rules:
[guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own: `Selling 1` owns the products, `Warehouse 1` holds their stock.
The team code and the stock are the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Selling 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `team: Warehouse 2`
- `product: Product 1` · `Selling 1`
- `product: Product 2` · `Selling 1`
- `product: Product 3` · `Selling 2`
- `rack: Rack 1` · `Warehouse 1`
- `rack: Rack 2` · `Warehouse 1`

## edit

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">1</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to change their team's code<ul><li>team code ABC</li><li>changed to XYZ</li><li><code>Product 1</code> and <code>Product 2</code></li><li>past orders and restocks</li><li><code>Warehouse 1</code> holding stock</li></ul></td><td rowspan="2" valign="top">edit team code</td><td>team code becomes XYZ</td><td>✅ ok</td></tr>
<tr><td>codes of 2 products start with XYZ</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to change their team's code<ul><li>team code ABC</li><li>changed to XYZ</li><li><code>Product 1</code> and <code>Product 2</code></li><li>past orders and restocks</li><li><code>Warehouse 1</code> holding stock</li></ul></td><td>call API <code>ProductService/ProductList</code></td><td>Products list filtered by <code>need_reprint_code</code> shows 2 products</td><td>✅ ok</td></tr>
<tr><td>3</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to change their team's code<ul><li>team code ABC</li><li>changed to XYZ</li><li><code>Product 1</code> and <code>Product 2</code></li><li>past orders and restocks</li><li><code>Warehouse 1</code> holding stock</li></ul></td><td>call API <code>ProductService/ProductLogList</code></td><td>product history shows old code and new code</td><td>✅ ok</td></tr>
<tr><td>4</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to change their team's code<ul><li>team code ABC</li><li>changed to XYZ</li><li><code>Product 1</code> and <code>Product 2</code></li><li>past orders and restocks</li><li><code>Warehouse 1</code> holding stock</li></ul></td><td>call API <code>TeamService/TeamList</code></td><td>Teams list shows XYZ</td><td>✅ ok</td></tr>
<tr><td>5</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to change their team's code<ul><li>team code ABC</li><li>changed to XYZ</li><li><code>Product 1</code> and <code>Product 2</code></li><li>past orders and restocks</li><li><code>Warehouse 1</code> holding stock</li></ul></td><td>call API <code>OrderService/OrderDetail</code> <code>RestockRequestService/RestockRequestDetail</code></td><td>past orders and restocks keep old code</td><td>✅ ok</td></tr>
<tr><td rowspan="3" valign="top">6</td><td rowspan="3" valign="top"><code>integration</code></td><td rowspan="3" valign="top"><code>selling:owner</code> <code>selling:admin</code><br>wants to change their team's code<ul><li>team code ABC</li><li>changed to XYZ</li><li><code>Product 1</code> and <code>Product 2</code></li><li>past orders and restocks</li><li><code>Warehouse 1</code> holding stock</li></ul></td><td rowspan="3" valign="top">call API <code>TeamService/TeamCodeUpdate</code></td><td>2 products tagged <code>need_reprint_code</code></td><td>✅ ok</td></tr>
<tr><td>other teams see new codes on Discover Product</td><td>✅ ok</td></tr>
<tr><td>warehouse holding stock sees <code>need_reprint_code</code></td><td>✅ ok</td></tr>
<tr><td>7</td><td><code>e2e</code></td><td><code>root:administrator</code><br>wants to change a selling team's code<ul><li><code>Selling 1</code> team code ABC</li><li>changed to XYZ</li><li><code>Product 1</code> and <code>Product 2</code></li><li>past orders and restocks</li><li><code>Warehouse 1</code> holding stock</li></ul></td><td>edit team code</td><td>team code becomes XYZ</td><td>✅ ok</td></tr>
<tr><td>8</td><td><code>unittest</code></td><td><code>root:administrator</code><br>wants to change a selling team's code<ul><li><code>Selling 1</code> team code ABC</li><li>changed to XYZ</li><li><code>Product 1</code> and <code>Product 2</code></li><li>past orders and restocks</li><li><code>Warehouse 1</code> holding stock</li></ul></td><td>call API <code>ProductService/ProductList</code></td><td>Products list filtered by <code>need_reprint_code</code> shows 2 products</td><td>✅ ok</td></tr>
<tr><td>9</td><td><code>unittest</code></td><td><code>root:administrator</code><br>wants to change a selling team's code<ul><li><code>Selling 1</code> team code ABC</li><li>changed to XYZ</li><li><code>Product 1</code> and <code>Product 2</code></li><li>past orders and restocks</li><li><code>Warehouse 1</code> holding stock</li></ul></td><td>call API <code>ProductService/ProductLogList</code></td><td>product history shows old code and new code</td><td>✅ ok</td></tr>
<tr><td>10</td><td><code>unittest</code></td><td><code>root:administrator</code><br>wants to change a selling team's code<ul><li><code>Selling 1</code> team code ABC</li><li>changed to XYZ</li><li><code>Product 1</code> and <code>Product 2</code></li><li>past orders and restocks</li><li><code>Warehouse 1</code> holding stock</li></ul></td><td>call API <code>TeamService/TeamDetail</code></td><td>team's Settings shows XYZ</td><td>✅ ok</td></tr>
<tr><td>11</td><td><code>unittest</code></td><td><code>root:administrator</code><br>wants to change a selling team's code<ul><li><code>Selling 1</code> team code ABC</li><li>changed to XYZ</li><li><code>Product 1</code> and <code>Product 2</code></li><li>past orders and restocks</li><li><code>Warehouse 1</code> holding stock</li></ul></td><td>call API <code>OrderService/OrderDetail</code> <code>RestockRequestService/RestockRequestDetail</code></td><td>past orders and restocks keep old code</td><td>✅ ok</td></tr>
<tr><td rowspan="4" valign="top">12</td><td rowspan="4" valign="top"><code>integration</code></td><td rowspan="4" valign="top"><code>root:administrator</code><br>wants to change a selling team's code<ul><li><code>Selling 1</code> team code ABC</li><li>changed to XYZ</li><li><code>Product 1</code> and <code>Product 2</code></li><li>past orders and restocks</li><li><code>Warehouse 1</code> holding stock</li></ul></td><td rowspan="4" valign="top">call API <code>TeamService/TeamCodeUpdate</code></td><td>codes of 2 products start with XYZ</td><td>✅ ok</td></tr>
<tr><td>2 products tagged <code>need_reprint_code</code></td><td>✅ ok</td></tr>
<tr><td>other teams see new codes on Discover Product</td><td>✅ ok</td></tr>
<tr><td>warehouse holding stock sees <code>need_reprint_code</code></td><td>✅ ok</td></tr>
</table>

## reprint

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">13</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to reprint changed product codes<ul><li><code>Product 1</code> and <code>Product 2</code> tagged <code>need_reprint_code</code></li><li>stock on 3 shelf spots of <code>Warehouse 1</code>: <code>Product 1</code> 2 on <code>Rack 1</code> and 3 on <code>Rack 2</code>, <code>Product 2</code> 4 on <code>Rack 1</code></li><li><code>Product 3</code> 6 on <code>Rack 1</code>, not tagged</li></ul></td><td rowspan="2" valign="top">reprint product code</td><td>3 labels printed, each with its new XYZ code, shelf spot and quantity</td><td>✅ ok</td></tr>
<tr><td>reprint shows only tagged products</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">14</td><td rowspan="2" valign="top"><code>integration</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to reprint changed product codes<ul><li><code>Product 1</code> and <code>Product 2</code> tagged <code>need_reprint_code</code></li><li>stock on 3 shelf spots of <code>Warehouse 1</code>: <code>Product 1</code> 2 on <code>Rack 1</code> and 3 on <code>Rack 2</code>, <code>Product 2</code> 4 on <code>Rack 1</code></li><li><code>Product 3</code> 6 on <code>Rack 1</code>, not tagged</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryService/ProductReprintRecord</code></td><td>2 products no longer tagged <code>need_reprint_code</code></td><td>✅ ok</td></tr>
<tr><td>owning team's Products list filtered by <code>need_reprint_code</code> shows none</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">15</td><td rowspan="2" valign="top"><code>integration</code></td><td rowspan="2" valign="top"><code>warehouse:all</code><br>wants to reprint changed product codes<ul><li><code>Product 1</code> tagged <code>need_reprint_code</code></li><li>stock in <code>Warehouse 1</code> and <code>Warehouse 2</code></li><li>only <code>Warehouse 1</code> has printed</li></ul></td><td rowspan="2" valign="top">call API <code>InventoryService/ProductReprintRecord</code></td><td>product still tagged <code>need_reprint_code</code></td><td>✅ ok</td></tr>
<tr><td>other warehouse still sees it in its reprint</td><td>✅ ok</td></tr>
</table>
