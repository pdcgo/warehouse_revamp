# Acceptance — supplier / manage

**My Supplier**: a selling team's own suppliers — the vendors it buys from, each with its online stores — created,
changed and deleted by its owner and admin, and by the admin team for every selling team
([admin_manage.md](admin_manage.md)); one no longer bought from is archived ([archive.md](archive.md)). A warehouse has
no supplier. A supplier one team keeps is found by every
other selling team on **Discover Supplier** and can be named on any team's restock. Business:
[context.md](../../business/supplier/context.md) · [decisions](../../business/supplier/context_decision.md) · rules:
[guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own. `Supplier 1` is the name a create gives; every other given
starts with it kept by `Selling 1`.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Selling 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`
- `supplier: Supplier 1` · `Selling 1`

## create

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">1</td><td rowspan="2" valign="top"><code>e2e</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to buy from a new supplier<ul><li>name <code>Supplier 1</code></li><li>contact</li><li>address</li></ul></td><td rowspan="2" valign="top">create supplier</td><td>shown in My Supplier</td><td>✅ ok</td></tr>
<tr><td>can be chosen for a restock by this team and by other teams, named with the team that keeps it</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to buy from a new supplier<ul><li>name <code>Supplier 1</code></li><li>contact</li><li>address</li></ul></td><td>call API <code>SupplierService/SupplierList</code></td><td>other teams find it in Discover Supplier</td><td>✅ ok</td></tr>
<tr><td>3</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to buy from a new supplier<ul><li>a name only</li><li>no contact, address or description</li></ul></td><td>create supplier</td><td>created, shown in My Supplier with its name only</td><td>✅ ok</td></tr>
<tr><td>4</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to buy from a new supplier<ul><li>no store yet</li></ul></td><td>create supplier</td><td>on a restock it can be chosen with "no store, bought offline" already picked</td><td>✅ ok</td></tr>
</table>

## edit

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>5</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to keep a supplier's details right<ul><li><code>Supplier 1</code></li><li>name changed</li><li>already named on restocks</li></ul></td><td>edit supplier</td><td>the new name shown in My Supplier and on its page</td><td>✅ ok</td></tr>
<tr><td>6</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to keep a supplier's details right<ul><li><code>Supplier 1</code></li><li>name changed</li><li>already named on restocks</li></ul></td><td>call API <code>SupplierService/SupplierUpdate</code></td><td>other teams see the new name on Discover Supplier</td><td>✅ ok</td></tr>
<tr><td>7</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to keep a supplier's details right<ul><li><code>Supplier 1</code></li><li>name changed</li><li>already named on restocks</li></ul></td><td>call API <code>SupplierService/SupplierByIds</code></td><td>past restocks show the new name</td><td>✅ ok</td></tr>
<tr><td>8</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to keep a supplier's details right<ul><li><code>Supplier 1</code></li><li>contact and address changed</li></ul></td><td>call API <code>SupplierService/SupplierUpdate</code></td><td>the new contact and address on its page and on Discover Supplier</td><td>✅ ok</td></tr>
</table>

## delete

A delete hides the supplier, it does not erase it: whatever named it before keeps its name.

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>9</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to stop buying from a supplier<ul><li><code>Supplier 1</code> with 2 stores</li><li>named on restocks of <code>Selling 1</code> and of <code>Selling 2</code></li></ul></td><td>delete supplier</td><td>gone from My Supplier, Discover Supplier and the supplier picker on create restock</td><td>✅ ok</td></tr>
<tr><td>10</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to stop buying from a supplier<ul><li><code>Supplier 1</code> with 2 stores</li><li>named on restocks of <code>Selling 1</code> and of <code>Selling 2</code></li></ul></td><td>delete supplier</td><td>asks first</td><td>✅ ok</td></tr>
<tr><td>11</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to stop buying from a supplier<ul><li><code>Supplier 1</code> with 2 stores</li><li>named on restocks of <code>Selling 1</code> and of <code>Selling 2</code></li></ul></td><td>call API <code>SupplierChannelService/SupplierChannelList</code></td><td>its 2 stores can no longer be chosen on create restock either</td><td>✅ ok</td></tr>
<tr><td>12</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to stop buying from a supplier<ul><li><code>Supplier 1</code> with 2 stores</li><li>named on restocks of <code>Selling 1</code> and of <code>Selling 2</code></li></ul></td><td>call API <code>SupplierService/SupplierByIds</code></td><td>past restocks of every team still show its name</td><td>✅ ok</td></tr>
<tr><td>13</td><td><code>unittest</code></td><td><code>selling:owner</code> <code>selling:admin</code><br>wants to stop buying from a supplier<ul><li><code>Supplier 1</code> with 2 stores</li><li>named on restocks of <code>Selling 1</code> and of <code>Selling 2</code></li></ul></td><td>call API <code>SupplierAnalyticService/MetricSearch</code></td><td>its figures still shown under its name on the Supplier Report</td><td>✅ ok</td></tr>
<tr><td>14</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to stop buying from a supplier<ul><li><code>Supplier 1</code></li><li>named on a restock to <code>Warehouse 1</code> still ongoing</li></ul></td><td>delete supplier</td><td>the ongoing restock keeps it and can still be edited and accepted</td><td>✅ ok</td></tr>
</table>
