# Acceptance — teams / warehouse_hours

A warehouse's **hours**: when it receives orders and when the building is open, each a weekly grid, plus its one-off
**closures** (a holiday) and its location. The warehouse's owner and admin set them in their own Settings, root and the
administrator on Teams → Edit warehouse. A selling team's order into a closed warehouse is still created, with a warning
naming the next opening; a warehouse with no hours set is not closed. Business:
[a-closed-day-warns-and-never-refuses](../../business/teams/warehouse/context_decision.md#a-closed-day-warns-and-never-refuses) ·
[a-warehouse-records-its-holidays](../../business/teams/warehouse/context_decision.md#a-warehouse-records-its-holidays) ·
[a-warehouse-with-no-hours-is-not-closed](../../business/teams/warehouse/context_decision.md#a-warehouse-with-no-hours-is-not-closed) ·
[the-warehouse-sets-its-own-hours-in-settings](../../business/teams/warehouse/context_decision.md#the-warehouse-sets-its-own-hours-in-settings) · rules:
[guide.md](../guide.md)

## seed

Every given starts from this, in a team of its own; the hours, the closures and the location are the case's.

- `team: Selling 1` · `role:owner` · `role:admin` · `role:cs` · `shop: Shop 1` · `shop: Shop 2`
- `team: Warehouse 1` · `role:owner` · `role:admin` · `role:staff`

## set up

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td>1</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to set their hours<ul><li>no hours set</li></ul></td><td>open menu <code>Settings</code></td><td>prompt to set hours</td><td>✅ ok</td></tr>
<tr><td>2</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to set their hours<ul><li>receiving Mon–Sat 08:00–17:00</li></ul></td><td>set receiving hours</td><td>Settings shows new hours</td><td>✅ ok</td></tr>
<tr><td>3</td><td><code>frontend</code></td><td><code>warehouse:owner</code><br>wants to set their hours<ul><li>receiving Mon–Sat 08:00–17:00</li></ul></td><td>set receiving hours</td><td>prompt gone</td><td>✅ ok</td></tr>
<tr><td>4</td><td><code>unittest</code></td><td><code>warehouse:owner</code> <code>warehouse:admin</code><br>wants to set their hours<ul><li>receiving Mon–Sat 08:00–17:00</li></ul></td><td>call API <code>WarehouseInfoService/WarehouseInfoUpdate</code></td><td>root's Edit warehouse shows same hours</td><td>✅ ok</td></tr>
<tr><td>5</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to set their hours<ul><li>operating Mon–Sun 07:00–20:00</li></ul></td><td>set operating hours</td><td>warehouse profile shows new hours</td><td>✅ ok</td></tr>
<tr><td>6</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to record a holiday<ul><li>30 Mar – 6 Apr</li><li>"Idul Fitri"</li></ul></td><td>add closure</td><td>closure listed in Settings</td><td>✅ ok</td></tr>
<tr><td>7</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to record a holiday<ul><li>closure listed</li></ul></td><td>delete closure</td><td>closure gone from Settings</td><td>✅ ok</td></tr>
<tr><td>8</td><td><code>e2e</code></td><td><code>warehouse:owner</code><br>wants to set their location<ul><li>new address</li></ul></td><td>set location</td><td>warehouse profile shows new location</td><td>✅ ok</td></tr>
<tr><td>9</td><td><code>frontend</code></td><td><code>warehouse:staff</code><br>wants to set their hours<ul><li>no hours set</li></ul></td><td>open settings</td><td>no hours editor</td><td>✅ ok</td></tr>
<tr><td>10</td><td><code>e2e</code></td><td><code>root:administrator</code><br>wants to set a warehouse's hours<ul><li><code>Warehouse 1</code></li><li>receiving Mon–Sat 08:00–17:00</li></ul></td><td>set receiving hours</td><td>warehouse's Settings shows same hours</td><td>✅ ok</td></tr>
</table>

## order warning

<table style="border-collapse: collapse; text-align: left;" border="1">
<tr><th>id</th><th>test_type</th><th>given</th><th>when</th><th>then</th><th>status</th></tr>
<tr><td rowspan="2" valign="top">11</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to create an order<ul><li><code>Warehouse 1</code> with no hours set</li></ul></td><td rowspan="2" valign="top">create order</td><td>no closed warning</td><td>✅ ok</td></tr>
<tr><td>picker shows no badge</td><td>✅ ok</td></tr>
<tr><td>12</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to create an order<ul><li><code>Warehouse 1</code> receiving Sat 08:00–17:00 only</li><li>closed now</li><li>opens Sat 08:00</li></ul></td><td>create order</td><td>order created</td><td>✅ ok</td></tr>
<tr><td rowspan="2" valign="top">13</td><td rowspan="2" valign="top"><code>frontend</code></td><td rowspan="2" valign="top"><code>selling:owner</code><br>wants to create an order<ul><li><code>Warehouse 1</code> receiving Sat 08:00–17:00 only</li><li>closed now</li><li>opens Sat 08:00</li></ul></td><td rowspan="2" valign="top">create order</td><td>warning names next opening</td><td>✅ ok</td></tr>
<tr><td>picker badges warehouse</td><td>✅ ok</td></tr>
<tr><td>14</td><td><code>e2e</code></td><td><code>selling:owner</code><br>wants to create an order<ul><li><code>Warehouse 1</code> receiving every day 08:00–17:00</li><li>in closure "Idul Fitri" from today to the day after tomorrow</li></ul></td><td>create order</td><td>order created</td><td>✅ ok</td></tr>
<tr><td>15</td><td><code>frontend</code></td><td><code>selling:owner</code><br>wants to create an order<ul><li><code>Warehouse 1</code> receiving every day 08:00–17:00</li><li>in closure "Idul Fitri" from today to the day after tomorrow</li></ul></td><td>create order</td><td>warning names Idul Fitri and the opening after it</td><td>✅ ok</td></tr>
</table>
