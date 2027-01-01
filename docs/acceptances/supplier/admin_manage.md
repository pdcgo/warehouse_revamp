# Acceptance — supplier / admin_manage

**Suppliers**, the admin team's page: every selling team's suppliers in one list, each with the team that keeps it,
edited, added and deleted, and their stores managed, by the admin team's Owner and Admin and by the root team. A
supplier stays with the selling team that keeps it: an edit never moves it, an add names the team first. It is the
admin team's one write outside itself, and only on a selling team's suppliers: every other write of another team
stays refused. Archiving from this page: [archive.md](archive.md#the-admin-team). Business:
[the-admin-team-manages-every-teams-suppliers](../../business/supplier/context_decision.md#the-admin-team-manages-every-teams-suppliers) ·
[the-admin-team-suppliers-prototype-is-accepted](../../business/supplier/context_decision.md#the-admin-team-suppliers-prototype-is-accepted) · rules:
[guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own. The admin team and the root team hold no role in `Selling 1` or
`Selling 2`.

- `team: Admin 1` · `role:owner` · `role:administrator`
- `team: Root` · `role:administrator`
- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs`
- `team: Selling 2`
- `team: Warehouse 1`
- `supplier: Supplier 1` · `Selling 1`
- `store: Store 1` · `Supplier 1`
- `supplier: Supplier 2` · `Selling 2`
- `product: Product 1` · `Selling 1`

## list

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="3" valign="top">1</td><td rowspan="3" valign="top"><code>e2e</code></td><td rowspan="3" valign="top"><code>admin:owner</code><br>wants to look after every selling team's suppliers<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li><li><code>Supplier 2</code> kept by <code>Selling 2</code></li><li><code>Supplier 1</code> opened from the list</li></ul></td><td rowspan="3" valign="top">open menu <code>Suppliers</code></td><td>Suppliers line in the menu right after Inventory</td><td>✅ ok</td></tr>
<tr><td><code>Supplier 1</code> and <code>Supplier 2</code> listed, each with the team that keeps it</td><td>✅ ok</td></tr>
<tr><td><code>Supplier 1</code>'s page names <code>Selling 1</code> as the team that keeps it</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>unittest</code></td><td><code>admin:owner</code> <code>admin:administrator</code> <code>root:administrator</code><br>wants to look after every selling team's suppliers<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li><li><code>Supplier 2</code> kept by <code>Selling 2</code></li></ul></td><td>call API <code>SupplierService/SupplierList</code></td><td>every selling team's suppliers listed, each with the team that keeps it</td><td>⬜ untested</td></tr>
<tr><td>3</td><td><code>unittest</code></td><td><code>admin:owner</code> <code>admin:administrator</code> <code>root:administrator</code><br>wants to look after every selling team's suppliers<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li><li><code>Supplier 2</code> kept by <code>Selling 2</code></li><li>filter team: <code>Selling 1</code></li></ul></td><td>call API <code>SupplierService/SupplierList</code></td><td>only <code>Supplier 1</code> listed</td><td>⬜ untested</td></tr>
<tr><td>4</td><td><code>unittest</code></td><td><code>admin:owner</code> <code>admin:administrator</code> <code>root:administrator</code><br>wants to look after every selling team's suppliers<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li><li><code>Supplier 2</code> kept by <code>Selling 2</code></li><li>filter search: <code>Supplier 2</code></li></ul></td><td>call API <code>SupplierService/SupplierList</code></td><td>only <code>Supplier 2</code> listed, with <code>Selling 2</code></td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">5</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>admin:owner</code> <code>admin:administrator</code> <code>root:administrator</code><br>wants to look after every selling team's suppliers<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li><li><code>Supplier 2</code> kept by <code>Selling 2</code></li></ul></td><td rowspan="2" valign="top">open menu <code>Suppliers</code></td><td>Suppliers line in the menu right after Inventory</td><td>⬜ untested</td></tr>
<tr><td>team filter offers the selling teams only</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">6</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>admin:owner</code> <code>admin:administrator</code><br>wants to look after every selling team's suppliers<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li><li><code>Supplier 1</code> opened from the list</li></ul></td><td rowspan="2" valign="top">open menu <code>Suppliers</code></td><td>no export on its Stores, Products and Statistics tabs</td><td>⬜ untested</td></tr>
<tr><td>back goes to the Suppliers list</td><td>⬜ untested</td></tr>
</table>

## edit

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>7</td><td><code>e2e</code></td><td><code>admin:owner</code><br>wants to keep a selling team's supplier right<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li><li>name changed</li></ul></td><td>edit supplier</td><td>new name shown in the list, still with <code>Selling 1</code></td><td>✅ ok</td></tr>
<tr><td>8</td><td><code>unittest</code></td><td><code>admin:owner</code> <code>admin:administrator</code> <code>root:administrator</code><br>wants to keep a selling team's supplier right<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li><li>name changed</li></ul></td><td>call API <code>SupplierService/SupplierUpdate</code></td><td><code>Selling 1</code> sees the new name in My Supplier</td><td>⬜ untested</td></tr>
<tr><td>9</td><td><code>frontend</code></td><td><code>admin:owner</code><br>wants to keep a selling team's supplier right<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li><li>name changed</li></ul></td><td>edit supplier</td><td>form names <code>Selling 1</code> as the team that keeps it, not changeable</td><td>⬜ untested</td></tr>
</table>

## create

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>10</td><td><code>e2e</code></td><td><code>admin:owner</code><br>wants a selling team to buy from a new supplier<ul><li>selling team: <code>Selling 2</code></li><li>name: <code>Supplier 3</code></li></ul></td><td>create supplier</td><td><code>Supplier 3</code> shown in the list with <code>Selling 2</code></td><td>✅ ok</td></tr>
<tr><td>11</td><td><code>unittest</code></td><td><code>admin:owner</code> <code>admin:administrator</code> <code>root:administrator</code><br>wants a selling team to buy from a new supplier<ul><li>selling team: <code>Selling 2</code></li><li>name: <code>Supplier 3</code></li></ul></td><td>call API <code>SupplierService/SupplierCreate</code></td><td><code>Selling 2</code> finds <code>Supplier 3</code> in My Supplier</td><td>⬜ untested</td></tr>
<tr><td rowspan="3" valign="top">12</td><td rowspan="3" valign="top"><code>frontend</code></td><td rowspan="3" valign="top"><code>admin:owner</code><br>wants a selling team to buy from a new supplier<ul><li>no selling team picked yet</li></ul></td><td rowspan="3" valign="top">create supplier</td><td>asks for the selling team first</td><td>⬜ untested</td></tr>
<tr><td>team picker offers the selling teams only</td><td>⬜ untested</td></tr>
<tr><td>saving stays off until a team and a name are given</td><td>⬜ untested</td></tr>
</table>

## delete

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>13</td><td><code>e2e</code></td><td><code>admin:owner</code><br>wants a selling team to stop buying from a supplier<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li><li>named on past restocks of <code>Selling 1</code></li></ul></td><td>delete supplier</td><td>gone from the list</td><td>✅ ok</td></tr>
<tr><td>14</td><td><code>unittest</code></td><td><code>admin:owner</code> <code>admin:administrator</code> <code>root:administrator</code><br>wants a selling team to stop buying from a supplier<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li><li>named on past restocks of <code>Selling 1</code></li></ul></td><td>call API <code>SupplierService/SupplierDelete</code></td><td>gone from <code>Selling 1</code>'s My Supplier</td><td>⬜ untested</td></tr>
<tr><td>15</td><td><code>unittest</code></td><td><code>admin:owner</code> <code>admin:administrator</code> <code>root:administrator</code><br>wants a selling team to stop buying from a supplier<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li><li>named on past restocks of <code>Selling 1</code></li></ul></td><td>call API <code>SupplierService/SupplierByIds</code></td><td>past restocks of <code>Selling 1</code> still show its name</td><td>⬜ untested</td></tr>
<tr><td>16</td><td><code>frontend</code></td><td><code>admin:owner</code><br>wants a selling team to stop buying from a supplier<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li><li>named on past restocks of <code>Selling 1</code></li></ul></td><td>delete supplier</td><td>asks first, naming <code>Selling 1</code></td><td>⬜ untested</td></tr>
</table>

## stores

A store's archive from Manage Stores: [archive.md](archive.md#the-admin-team).

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>17</td><td><code>e2e</code></td><td><code>admin:owner</code><br>wants a selling team's supplier to list a new store<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li><li>from Manage Stores</li><li>new store: <code>Store 2</code></li></ul></td><td>create supplier store</td><td><code>Store 2</code> shown in Manage Stores</td><td>✅ ok</td></tr>
<tr><td>18</td><td><code>unittest</code></td><td><code>admin:owner</code> <code>admin:administrator</code> <code>root:administrator</code><br>wants a selling team's supplier to list a new store<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li><li>from Manage Stores</li><li>new store: <code>Store 2</code></li></ul></td><td>call API <code>SupplierChannelService/SupplierChannelCreate</code></td><td><code>Selling 1</code> finds <code>Store 2</code> under <code>Supplier 1</code></td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">19</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>admin:owner</code><br>wants a selling team's supplier to list a new store<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li><li>from Manage Stores</li><li>new store: <code>Store 2</code></li></ul></td><td rowspan="2" valign="top">create supplier store</td><td>Manage Stores lists each store with Edit, Archive and Delete labelled</td><td>⬜ untested</td></tr>
<tr><td>Add Store at its foot</td><td>⬜ untested</td></tr>
<tr><td>20</td><td><code>e2e</code></td><td><code>admin:owner</code><br>wants a selling team's supplier store right<ul><li><code>Store 1</code> of <code>Supplier 1</code> kept by <code>Selling 1</code></li><li>from Manage Stores</li><li>name changed</li></ul></td><td>edit supplier store</td><td>new name shown in Manage Stores</td><td>✅ ok</td></tr>
<tr><td>21</td><td><code>unittest</code></td><td><code>admin:owner</code> <code>admin:administrator</code> <code>root:administrator</code><br>wants a selling team's supplier store right<ul><li><code>Store 1</code> of <code>Supplier 1</code> kept by <code>Selling 1</code></li><li>from Manage Stores</li><li>name changed</li></ul></td><td>call API <code>SupplierChannelService/SupplierChannelUpdate</code></td><td><code>Selling 1</code> sees the new store name under <code>Supplier 1</code></td><td>⬜ untested</td></tr>
<tr><td>22</td><td><code>e2e</code></td><td><code>admin:owner</code><br>wants a store off a selling team's supplier<ul><li><code>Store 1</code> of <code>Supplier 1</code> kept by <code>Selling 1</code></li><li>from Manage Stores</li></ul></td><td>delete supplier store</td><td>gone from Manage Stores</td><td>✅ ok</td></tr>
<tr><td>23</td><td><code>unittest</code></td><td><code>admin:owner</code> <code>admin:administrator</code> <code>root:administrator</code><br>wants a store off a selling team's supplier<ul><li><code>Store 1</code> of <code>Supplier 1</code> kept by <code>Selling 1</code></li><li>from Manage Stores</li></ul></td><td>call API <code>SupplierChannelService/SupplierChannelDelete</code></td><td><code>Selling 1</code> no longer finds <code>Store 1</code> under <code>Supplier 1</code></td><td>⬜ untested</td></tr>
</table>

## refusals

The admin team writes a supplier only where a selling team keeps it. These are the refusals the
decision states; Root and the Administrator are not limited by them.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>24</td><td><code>unittest</code></td><td><code>admin:owner</code> <code>admin:administrator</code><br>wants to manage suppliers outside a selling team<ul><li>sent scoped to <code>Warehouse 1</code>, the root team or <code>Admin 1</code></li></ul></td><td>call API <code>SupplierService/SupplierCreate</code> <code>SupplierService/SupplierUpdate</code> <code>SupplierService/SupplierDelete</code> <code>SupplierService/SupplierArchive</code> <code>SupplierService/SupplierUnarchive</code> <code>SupplierChannelService/SupplierChannelCreate</code> <code>SupplierChannelService/SupplierChannelUpdate</code> <code>SupplierChannelService/SupplierChannelDelete</code> <code>SupplierChannelService/SupplierChannelArchive</code> <code>SupplierChannelService/SupplierChannelUnarchive</code></td><td>refused: <code>permission denied</code></td><td>⬜ untested</td></tr>
<tr><td>25</td><td><code>unittest</code></td><td><code>admin:owner</code> <code>admin:administrator</code><br>wants to manage a selling team's suppliers<ul><li><code>Supplier 1</code> and <code>Store 1</code> kept by <code>Selling 1</code></li><li>sent with an AI agent's credential</li></ul></td><td>call API <code>SupplierService/SupplierCreate</code> <code>SupplierService/SupplierUpdate</code> <code>SupplierService/SupplierDelete</code> <code>SupplierService/SupplierArchive</code> <code>SupplierService/SupplierUnarchive</code> <code>SupplierChannelService/SupplierChannelCreate</code> <code>SupplierChannelService/SupplierChannelUpdate</code> <code>SupplierChannelService/SupplierChannelDelete</code> <code>SupplierChannelService/SupplierChannelArchive</code> <code>SupplierChannelService/SupplierChannelUnarchive</code></td><td>refused: <code>permission denied</code></td><td>⬜ untested</td></tr>
<tr><td>26</td><td><code>unittest</code></td><td><code>admin:owner</code> <code>admin:administrator</code><br>wants to change a selling team's product<ul><li><code>Product 1</code> of <code>Selling 1</code></li></ul></td><td>call API <code>ProductService/ProductUpdate</code></td><td>refused: <code>permission denied</code></td><td>⬜ untested</td></tr>
<tr><td>27</td><td><code>unittest</code></td><td><code>admin:owner</code> <code>admin:administrator</code><br>wants a selling team's supplier as a file<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li></ul></td><td>call API <code>SupplierChannelService/SupplierChannelExport</code> <code>SupplierChannelService/SupplierProductExport</code> <code>SupplierAnalyticService/SupplierFigureExport</code></td><td>refused: <code>permission denied</code></td><td>⬜ untested</td></tr>
</table>
