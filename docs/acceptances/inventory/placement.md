# Acceptance — inventory / placement

The **Rak** screens: the list (`/inventories/racks`) — the warehouse's racks by the code painted on each, with what they
hold — and one rack (`/inventories/racks/:id`) with its products, its history, and its two acts: moving goods to other
racks and recording a sample. An owner and an admin set racks up; every member of the warehouse, staff included, moves
goods and records a sample; a selling team never sees them. Goods put on a rack at an accept are the accept's, checked
in [restock](restock.md) and [order](order.md). Business: [placement_decision.md](../../business/inventory/placement_decision.md)
· rules: [guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own: `Selling 1`'s goods sit in `Warehouse 1`, whose racks start
empty — what is on them is the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `product: Product 1` · `Selling 1`
- `product: Product 2` · `Selling 1`
- `rack: Rack 1` · `Warehouse 1`
- `rack: Rack 2` · `Warehouse 1`
- `rack: Rack 3` · `Warehouse 1`

## racks

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>1</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to set up the racks<ul><li>code "A-01-1"</li><li>no name</li></ul></td><td>create rack</td><td>rack listed as "a-01-1"</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to set up the racks<ul><li>code "A-01-1"</li><li>no name</li></ul></td><td>create rack</td><td>"empty" on its row</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">3</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to set up the racks<ul><li>code already used by <code>Rack 1</code></li></ul></td><td rowspan="2" valign="top">call API <code>RackService/RackCreate</code></td><td>cannot create rack</td><td>⬜ untested</td></tr>
<tr><td>message says the code already exists</td><td>⬜ untested</td></tr>
<tr><td>4</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to set up the racks<ul><li><code>Rack 1</code></li><li>name changed</li></ul></td><td>edit rack</td><td>rack shows the new name</td><td>✅ ok</td></tr>
<tr><td>5</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to set up the racks<ul><li><code>Rack 1</code> empty</li></ul></td><td>delete rack</td><td>rack gone from the list</td><td>✅ ok</td></tr>
<tr><td>6</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to set up the racks<ul><li><code>Rack 1</code> empty</li></ul></td><td>call API <code>RackService/RackDelete</code></td><td>its code can be used again</td><td>⬜ untested</td></tr>
<tr><td>7</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to set up the racks<ul><li><code>Product 1</code> 5 on <code>Rack 1</code></li></ul></td><td>call API <code>RackService/RackDelete</code></td><td>delete refused, message says to move the stock off first</td><td>⬜ untested</td></tr>
<tr><td>8</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to set up the racks<ul><li>stock opname running on <code>Rack 1</code></li></ul></td><td>call API <code>RackService/RackDelete</code></td><td>delete refused</td><td>⬜ untested</td></tr>
<tr><td>9</td><td><code>frontend</code></td><td><code>warehouse:staff</code><br>wants to set up the racks<ul><li>code "A-01-2"</li></ul></td><td>create rack</td><td>cannot create rack</td><td>⬜ untested</td></tr>
<tr><td>10</td><td><code>unittest</code></td><td><code>warehouse:staff</code><br>wants to set up the racks<ul><li>code "A-01-2"</li></ul></td><td>call API <code>RackService/RackCreate</code></td><td>cannot create rack</td><td>⬜ untested</td></tr>
<tr><td>11</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to see the racks<ul><li><code>Product 1</code> 7 on <code>Rack 1</code> and 5 on <code>Rack 2</code></li><li><code>Rack 3</code> empty</li></ul></td><td>open menu <code>Inventories ▸ Racks</code></td><td>racks 3 · holding stock 2 · empty 1 · 12 pcs</td><td>✅ ok</td></tr>
<tr><td>12</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to see the racks<ul><li><code>Product 1</code> 7 on <code>Rack 1</code> and 5 on <code>Rack 2</code></li><li><code>Rack 3</code> empty</li></ul></td><td>open menu <code>Inventories ▸ Racks</code></td><td>only the empty rack marked "empty"</td><td>⬜ untested</td></tr>
<tr><td>13</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to see the racks<ul><li>filter search: <code>a-01</code></li></ul></td><td>call API <code>RackService/RackList</code></td><td>only matching racks listed</td><td>⬜ untested</td></tr>
<tr><td>14</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to see the racks<ul><li><code>Product 1</code> of <code>Selling 1</code> on <code>Rack 1</code> of <code>Warehouse 1</code></li></ul></td><td>open racks</td><td>cannot see racks</td><td>⬜ untested</td></tr>
</table>

## rack

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>15</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to see what is on a rack<ul><li><code>Product 1</code> 5 at Rp 10.000 on <code>Rack 1</code></li><li><code>Product 2</code> 3 at Rp 20.000 on <code>Rack 1</code></li></ul></td><td>open rack</td><td>each product with its units and value</td><td>✅ ok</td></tr>
<tr><td>16</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to see what is on a rack<ul><li>restock of <code>Product 1</code> 10 accepted onto <code>Rack 1</code></li><li>3 moved to <code>Rack 2</code></li><li>1 given as a sample</li></ul></td><td>call API <code>RackService/RackHistory</code></td><td>each shown in its history with the change and what is on the shelf after</td><td>⬜ untested</td></tr>
<tr><td>17</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to tidy the racks<ul><li><code>Product 1</code> 4 on <code>Rack 1</code></li><li>all to <code>Rack 2</code></li></ul></td><td>move goods in rack</td><td><code>Rack 1</code> −4, <code>Rack 2</code> +4</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">18</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to tidy the racks<ul><li><code>Product 1</code> 4 on <code>Rack 1</code></li><li>all to <code>Rack 2</code></li></ul></td><td rowspan="2" valign="top">call API <code>RackService/RackMove</code></td><td>batches and value unchanged</td><td>⬜ untested</td></tr>
<tr><td>move in both racks' history with who moved it</td><td>⬜ untested</td></tr>
<tr><td>19</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to tidy the racks<ul><li><code>Product 1</code> 6 on <code>Rack 1</code></li><li>4 to <code>Rack 2</code>, 2 to <code>Rack 3</code></li></ul></td><td>call API <code>RackService/RackMove</code></td><td><code>Rack 2</code> +4, <code>Rack 3</code> +2</td><td>⬜ untested</td></tr>
<tr><td>20</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to tidy the racks<ul><li><code>Product 1</code> on <code>Rack 1</code> in a running stock opname</li></ul></td><td>call API <code>RackService/RackMove</code></td><td>move refused, message says it is being counted</td><td>⬜ untested</td></tr>
<tr><td>21</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to tidy the racks<ul><li><code>Product 1</code> 3 and <code>Product 2</code> 2 on <code>Rack 1</code></li><li>both moved to <code>Rack 2</code></li><li>1 of <code>Product 2</code> taken by an order while the dialog is open</li></ul></td><td>call API <code>RackService/RackMove</code></td><td>nothing moved, both stay on the rack</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">22</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>warehouse:owner</code><br>wants to give a sample<ul><li><code>Product 1</code> 5 on <code>Rack 1</code></li><li>1 to Pak Budi</li></ul></td><td rowspan="2" valign="top">record sample</td><td><code>Rack 1</code> 4</td><td>✅ ok</td></tr>
<tr><td>sample in the rack's history with who received it</td><td>✅ ok</td></tr>
<tr><td>23</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code> <code>warehouse:staff</code><br>wants to give a sample<ul><li><code>Product 1</code> 5 on <code>Rack 1</code></li><li>1 to Pak Budi</li></ul></td><td>call API <code>RackService/RackSample</code></td><td>ready stock down by 1</td><td>⬜ untested</td></tr>
</table>
