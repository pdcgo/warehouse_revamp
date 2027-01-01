# Acceptance — supplier / archive

A supplier, and each of its stores, can be **archived** and **unarchived**. An archived supplier leaves My Supplier,
Discover Supplier and every picker (a new restock, a restock request, a line's store) and waits on **Supplier
Archive**, a page of its own behind an *Archive* button; an archived store leaves the store pickers and sits folded
under the live stores. Past restocks, the figures and the Supplier Report still read it; a restock already naming it
goes on, a new one naming it is refused. Unarchiving brings it back, a supplier with exactly the stores that were
live. Delete stays as it is. Done by the selling team's owner and admin, by the root team, and by the admin team on
any selling team's supplier ([admin_manage.md](admin_manage.md)). Business:
[a-supplier-and-its-store-can-be-archived](../../business/supplier/context_decision.md#a-supplier-and-its-store-can-be-archived) ·
[the-admin-team-suppliers-prototype-is-accepted](../../business/supplier/context_decision.md#the-admin-team-suppliers-prototype-is-accepted) · rules:
[guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own. Every supplier and store is live until the case archives it.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs`
- `team: Selling 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `team: Admin 1` · `role:owner` · `role:administrator`
- `team: Root` · `role:administrator`
- `supplier: Supplier 1` · `Selling 1`
- `store: Store 1` · `store: Store 2` · `Supplier 1`
- `supplier: Supplier 2` · `Selling 2`
- `store: Store 3` · `Supplier 2`
- `product: Product 1` · `Selling 1`
- `account: Account 1` · `Selling 1` · `Rp 0`

## archive a supplier

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">1</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to stop buying from a supplier for now<ul><li><code>Supplier 1</code> with <code>Store 1</code> and <code>Store 2</code></li><li>named on a past restock of <code>Selling 1</code></li><li>its figures on the Supplier Report</li></ul></td><td rowspan="2" valign="top">archive supplier</td><td>gone from My Supplier</td><td>✅ ok</td></tr>
<tr><td>listed on Supplier Archive</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">2</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:owner</code> <code>selling:admin</code> <code>root:administrator</code><br>wants to stop buying from a supplier for now<ul><li><code>Supplier 1</code> with <code>Store 1</code> and <code>Store 2</code></li><li>named on a past restock of <code>Selling 1</code></li><li>its figures on the Supplier Report</li></ul></td><td rowspan="2" valign="top">call API <code>SupplierService/SupplierList</code></td><td>other teams no longer find it in Discover Supplier</td><td>⬜ untested</td></tr>
<tr><td>no longer offered in the supplier picker of a new restock or a restock request</td><td>⬜ untested</td></tr>
<tr><td>3</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>root:administrator</code><br>wants to stop buying from a supplier for now<ul><li><code>Supplier 1</code> with <code>Store 1</code> and <code>Store 2</code></li><li>named on a past restock of <code>Selling 1</code></li><li>its figures on the Supplier Report</li></ul></td><td>call API <code>SupplierService/SupplierByIds</code></td><td>past restocks still show its name</td><td>⬜ untested</td></tr>
<tr><td>4</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>root:administrator</code><br>wants to stop buying from a supplier for now<ul><li><code>Supplier 1</code> with <code>Store 1</code> and <code>Store 2</code></li><li>named on a past restock of <code>Selling 1</code></li><li>its figures on the Supplier Report</li></ul></td><td>call API <code>SupplierAnalyticService/MetricSearch</code></td><td>its figures still shown under its name on the Supplier Report</td><td>⬜ untested</td></tr>
<tr><td>5</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to stop buying from a supplier for now<ul><li><code>Supplier 1</code> with <code>Store 1</code> and <code>Store 2</code></li><li>named on a past restock of <code>Selling 1</code></li><li>its figures on the Supplier Report</li></ul></td><td>archive supplier</td><td>asks first</td><td>⬜ untested</td></tr>
<tr><td rowspan="4" valign="top">6</td><td rowspan="4" valign="top"><code>frontend</code></td><td rowspan="4" valign="top"><code>selling:owner</code><br>wants to stop buying from a supplier for now<ul><li><code>Supplier 1</code> with <code>Store 1</code> and <code>Store 2</code></li><li>named on a past restock of <code>Selling 1</code></li><li>its figures on the Supplier Report</li><li>archived from its page</li></ul></td><td rowspan="4" valign="top">archive supplier</td><td>Archive in its page's header, between Edit and Delete</td><td>⬜ untested</td></tr>
<tr><td>its page shows it archived, saying it is out of every picker</td><td>⬜ untested</td></tr>
<tr><td>only Unarchive and Delete offered</td><td>⬜ untested</td></tr>
<tr><td>back goes to Supplier Archive</td><td>⬜ untested</td></tr>
</table>

## restocks naming it

Effects of the archive on restocks: a new one is refused, one already under way goes on.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>7</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to restock<ul><li><code>Product 1</code></li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li><li><code>Supplier 1</code> archived</li></ul></td><td>call API <code>RestockRequestService/RestockRequestCreate</code></td><td>refused: <code>restock_supplier_archived</code></td><td>⬜ untested</td></tr>
<tr><td>8</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to restock<ul><li><code>Product 1</code></li><li><code>Warehouse 1</code></li><li><code>Account 1</code></li><li><code>Store 1</code> archived, <code>Supplier 1</code> live</li></ul></td><td>call API <code>RestockRequestService/RestockRequestCreate</code></td><td>refused: <code>restock_store_archived</code></td><td>⬜ untested</td></tr>
<tr><td>9</td><td><code>unittest</code></td><td><code>selling:all</code><br>wants to edit a restock<ul><li>status: ongoing</li><li>names <code>Supplier 1</code> and <code>Store 1</code></li><li><code>Supplier 1</code> and <code>Store 1</code> archived since</li><li>change shipping cost</li></ul></td><td>call API <code>RestockRequestService/RestockRequestUpdate</code></td><td>saved, still naming <code>Supplier 1</code> and <code>Store 1</code></td><td>⬜ untested</td></tr>
<tr><td>10</td><td><code>unittest</code></td><td><code>warehouse:all</code><br>wants to accept a restock<ul><li>status: arrived</li><li>all received</li><li>names <code>Supplier 1</code></li><li><code>Supplier 1</code> archived since</li></ul></td><td>call API <code>RestockRequestService/RestockRequestAccept</code></td><td>status changed from arrived to accepted</td><td>⬜ untested</td></tr>
</table>

## unarchive a supplier

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">11</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to buy from an archived supplier again<ul><li><code>Supplier 1</code> archived</li><li><code>Store 1</code> live</li><li><code>Store 2</code> archived before it</li><li>from Supplier Archive</li></ul></td><td rowspan="2" valign="top">unarchive supplier</td><td>back in My Supplier</td><td>✅ ok</td></tr>
<tr><td>gone from Supplier Archive</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">12</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:owner</code> <code>selling:admin</code> <code>root:administrator</code><br>wants to buy from an archived supplier again<ul><li><code>Supplier 1</code> archived</li><li><code>Store 1</code> live</li><li><code>Store 2</code> archived before it</li><li>from Supplier Archive</li></ul></td><td rowspan="2" valign="top">call API <code>SupplierService/SupplierList</code></td><td>other teams find it again in Discover Supplier</td><td>⬜ untested</td></tr>
<tr><td>offered again in the supplier picker of a new restock or a restock request</td><td>⬜ untested</td></tr>
<tr><td rowspan="2" valign="top">13</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>selling:owner</code> <code>selling:admin</code> <code>root:administrator</code><br>wants to buy from an archived supplier again<ul><li><code>Supplier 1</code> archived</li><li><code>Store 1</code> live</li><li><code>Store 2</code> archived before it</li><li>from Supplier Archive</li></ul></td><td rowspan="2" valign="top">call API <code>SupplierChannelService/SupplierChannelList</code></td><td><code>Store 1</code> offered again in the store picker</td><td>⬜ untested</td></tr>
<tr><td><code>Store 2</code> still archived</td><td>⬜ untested</td></tr>
<tr><td>14</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to buy from an archived supplier again<ul><li><code>Supplier 1</code> archived</li><li><code>Store 1</code> live</li><li><code>Store 2</code> archived before it</li><li>from Supplier Archive</li></ul></td><td>unarchive supplier</td><td>done without asking, a message says it is back</td><td>⬜ untested</td></tr>
</table>

## archive a store

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">15</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to stop buying from one of a supplier's stores<ul><li><code>Supplier 1</code> with <code>Store 1</code> and <code>Store 2</code></li><li><code>Store 1</code> named on a past restock line</li></ul></td><td rowspan="2" valign="top">archive supplier store</td><td>gone from the Stores tab's live stores</td><td>✅ ok</td></tr>
<tr><td>listed under its archived stores</td><td>✅ ok</td></tr>
<tr><td>16</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>root:administrator</code><br>wants to stop buying from one of a supplier's stores<ul><li><code>Supplier 1</code> with <code>Store 1</code> and <code>Store 2</code></li><li><code>Store 1</code> named on a past restock line</li></ul></td><td>call API <code>SupplierChannelService/SupplierChannelList</code></td><td>no longer offered in a line's store picker</td><td>⬜ untested</td></tr>
<tr><td>17</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>root:administrator</code><br>wants to stop buying from one of a supplier's stores<ul><li><code>Supplier 1</code> with <code>Store 1</code> and <code>Store 2</code></li><li><code>Store 1</code> named on a past restock line</li></ul></td><td>call API <code>SupplierService/SupplierList</code></td><td>gone from <code>Supplier 1</code>'s stores in My Supplier and Discover Supplier</td><td>⬜ untested</td></tr>
<tr><td>18</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>root:administrator</code><br>wants to stop buying from one of a supplier's stores<ul><li><code>Supplier 1</code> with <code>Store 1</code> and <code>Store 2</code></li><li><code>Store 1</code> named on a past restock line</li></ul></td><td>call API <code>SupplierChannelService/SupplierChannelByIds</code></td><td>past restock lines still show <code>Store 1</code></td><td>⬜ untested</td></tr>
<tr><td rowspan="3" valign="top">19</td><td rowspan="3" valign="top"><code>frontend</code></td><td rowspan="3" valign="top"><code>selling:owner</code><br>wants to stop buying from one of a supplier's stores<ul><li><code>Supplier 1</code> with <code>Store 1</code> and <code>Store 2</code></li><li><code>Store 1</code> named on a past restock line</li></ul></td><td rowspan="3" valign="top">archive supplier store</td><td>Archive labelled, between Edit and Delete</td><td>⬜ untested</td></tr>
<tr><td>asks first</td><td>⬜ untested</td></tr>
<tr><td>archived stores folded under the live ones, closed, with their count</td><td>⬜ untested</td></tr>
</table>

## unarchive a store

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>20</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to buy from an archived store again<ul><li><code>Store 1</code> archived</li><li><code>Supplier 1</code> live</li></ul></td><td>unarchive supplier store</td><td>back among the Stores tab's live stores</td><td>✅ ok</td></tr>
<tr><td>21</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>root:administrator</code><br>wants to buy from an archived store again<ul><li><code>Store 1</code> archived</li><li><code>Supplier 1</code> live</li></ul></td><td>call API <code>SupplierChannelService/SupplierChannelList</code></td><td>offered again in a line's store picker</td><td>⬜ untested</td></tr>
<tr><td>22</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to buy from an archived store again<ul><li><code>Store 1</code> archived</li><li><code>Supplier 1</code> live</li></ul></td><td>unarchive supplier store</td><td>done without asking, a message says it is back</td><td>⬜ untested</td></tr>
</table>

## delete an archived one

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>23</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to remove an archived supplier<ul><li><code>Supplier 1</code> archived</li></ul></td><td>delete supplier</td><td>gone from Supplier Archive</td><td>✅ ok</td></tr>
<tr><td>24</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code> <code>root:administrator</code><br>wants to remove an archived store<ul><li><code>Store 1</code> archived</li><li><code>Supplier 1</code> live</li></ul></td><td>call API <code>SupplierChannelService/SupplierChannelDelete</code></td><td>gone from the archived stores</td><td>⬜ untested</td></tr>
</table>

## the admin team

The same acts from the admin team's Suppliers page ([admin_manage.md](admin_manage.md)), on any selling team's supplier.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">25</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>admin:owner</code><br>wants a selling team's supplier out of use for now<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li><li><code>Store 1</code> and <code>Store 2</code></li></ul></td><td rowspan="2" valign="top">archive supplier</td><td>gone from the Suppliers list</td><td>✅ ok</td></tr>
<tr><td>listed on Supplier Archive with <code>Selling 1</code></td><td>✅ ok</td></tr>
<tr><td>26</td><td><code>unittest</code></td><td><code>admin:owner</code> <code>admin:administrator</code><br>wants a selling team's supplier out of use for now<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li><li><code>Store 1</code> and <code>Store 2</code></li></ul></td><td>call API <code>SupplierService/SupplierList</code></td><td>moved to <code>Selling 1</code>'s own Supplier Archive</td><td>⬜ untested</td></tr>
<tr><td>27</td><td><code>frontend</code></td><td><code>admin:owner</code><br>wants a selling team's supplier out of use for now<ul><li><code>Supplier 1</code> kept by <code>Selling 1</code></li><li><code>Store 1</code> and <code>Store 2</code></li></ul></td><td>archive supplier</td><td>asks first, naming <code>Selling 1</code></td><td>⬜ untested</td></tr>
<tr><td>28</td><td><code>e2e</code></td><td><code>admin:owner</code><br>wants a selling team's supplier back in use<ul><li><code>Supplier 1</code> archived, kept by <code>Selling 1</code></li><li>from Supplier Archive</li></ul></td><td>unarchive supplier</td><td>back in the Suppliers list</td><td>✅ ok</td></tr>
<tr><td>29</td><td><code>e2e</code></td><td><code>admin:owner</code><br>wants a selling team's supplier store out of use for now<ul><li><code>Store 1</code> of <code>Supplier 1</code> kept by <code>Selling 1</code></li><li>from Manage Stores</li></ul></td><td>archive supplier store</td><td>listed under the archived stores in Manage Stores</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">30</td><td rowspan="2" valign="top"><code>unittest</code></td><td rowspan="2" valign="top"><code>admin:owner</code> <code>admin:administrator</code><br>wants a selling team's supplier out of use for now<ul><li><code>Supplier 1</code> and <code>Store 1</code> kept by <code>Selling 1</code></li><li><code>Supplier 2</code> and <code>Store 3</code> kept by <code>Selling 2</code></li></ul></td><td rowspan="2" valign="top">call API <code>SupplierService/SupplierArchive</code> <code>SupplierService/SupplierUnarchive</code> <code>SupplierChannelService/SupplierChannelArchive</code> <code>SupplierChannelService/SupplierChannelUnarchive</code></td><td>a supplier of either team archived and brought back</td><td>⬜ untested</td></tr>
<tr><td>a store of either team archived and brought back</td><td>⬜ untested</td></tr>
<tr><td>31</td><td><code>unittest</code></td><td><code>admin:owner</code> <code>admin:administrator</code> <code>root:administrator</code><br>wants to find an archived supplier<ul><li><code>Supplier 1</code> archived, kept by <code>Selling 1</code></li><li><code>Supplier 2</code> archived, kept by <code>Selling 2</code></li><li>filter team: <code>Selling 1</code></li></ul></td><td>call API <code>SupplierService/SupplierList</code></td><td>only <code>Supplier 1</code> listed on Supplier Archive</td><td>⬜ untested</td></tr>
</table>
