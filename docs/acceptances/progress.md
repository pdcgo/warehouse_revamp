# Acceptance progress

Every action, under the day it was discussed. The counts are the statuses today of the thens of all its givens. Rules:
[progress-is-by-day](guide.md#progress-is-by-day).

## 2026-11-11

- `selling:all` wants to restock · [create restock](inventory/restock.md#create) (30 thens: ✅ 30)
- `warehouse:all` wants to receive a restock · [mark arrived restock](inventory/restock.md#receive) (8 thens: ✅ 8)
- `warehouse:all` wants to accept a restock · [accept restock](inventory/restock.md#receive) (40 thens: ✅ 39, 🚧 1)
- `selling:all` wants to edit a restock · [edit restock](inventory/restock.md#create) (66 thens: ✅ 66)

## 2026-11-14

- `selling:all` wants to cancel a restock · [cancel restock](inventory/restock.md#cancel-and-lost) (14 thens: ✅ 14)
- `selling:all` wants to report a lost restock · [mark lost restock](inventory/restock.md#cancel-and-lost) (8 thens: ✅ 8)
- `warehouse:owner` · `warehouse:admin` wants to correct a received count · [correct received count restock](inventory/restock.md#receive) (18 thens: ✅ 18)
- `selling:all` wants to create an order · [create order](inventory/order.md#create) (56 thens: ✅ 56)
- `warehouse:all` wants to confirm an order · [confirm order](inventory/order.md#process-confirm) (8 thens: ✅ 8)
- `warehouse:all` wants to validate an order's package · [validate package order](inventory/order.md#process-pick-and-pack) (22 thens: ✅ 22)
- `warehouse:all` wants to hand an order to the courier · [hand over order](inventory/order.md#process-hand-over) (22 thens: ✅ 22)

## 2026-11-16

- `selling:all` wants to mark an order shipped · [mark shipped order](inventory/order.md#process-delivery) (6 thens: ✅ 6)
- `selling:all` wants to complete an order · [complete order](inventory/order.md#process-delivery) (4 thens: ✅ 4)
- `selling:all` wants to cancel an order · [cancel order](inventory/order.md#create) (21 thens: ✅ 21)
- `selling:all` · `warehouse:all` wants to return an order · [return order](inventory/order.md#return) (14 thens: ✅ 14)
- `warehouse:all` wants to accept a return · [accept return](inventory/order.md#return) (28 thens: ✅ 27, 🚧 1)
- `selling:all` wants to mark an order lost · [mark lost order](inventory/order.md#problem-and-lost) (7 thens: ✅ 7)
- `warehouse:all` wants to put a found parcel back in stock · [report found](inventory/order.md#problem-and-lost) (2 thens: ✅ 2)
- `selling:all` wants to mark an order as problem · [mark problem order](inventory/order.md#problem-and-lost) (5 thens: ✅ 5)
- `selling:all` wants to resolve a dispute · [resolve dispute order](inventory/order.md#problem-and-lost) (4 thens: ✅ 4)
- `selling:all` wants to follow up restock problems · [list problem restock](inventory/restock.md#resolve) (1 then: ✅ 1)
- `selling:all` wants to follow up lost restocks · [list lost restock](inventory/restock.md#resolve) (1 then: ✅ 1)
- `selling:all` wants to record the supplier's solution · [resolve restock problem](inventory/restock.md#resolve) (10 thens: ✅ 7, 🚧 3)
- `selling:all` wants to record the platform's solution · [resolve lost restock](inventory/restock.md#resolve) (5 thens: ✅ 4, 🚧 1)
- `warehouse:all` wants to hand an order back to pending · [back to pending order](inventory/order.md#process-confirm) (7 thens: ✅ 7)
- `selling:all` wants to fix an order's resi · [edit resi order](inventory/order.md#edit) (10 thens: ✅ 10)
- `selling:all` wants to fix an order's shop · [edit shop order](inventory/order.md#edit) (3 thens: ✅ 3)

## 2026-11-17

- `selling:all` · `warehouse:all` wants to leave a note on an order · [add order note](inventory/order.md#edit) (6 thens: ✅ 6)
- `warehouse:all` wants to find a parcel in a pile · [find parcel](inventory/order.md#process-hand-over) (6 thens: ✅ 6)
- `warehouse:all` wants to print receipts · [print receipt order](inventory/order.md#process-confirm) (10 thens: ✅ 10)
- `warehouse:all` wants to pick goods for many orders · [bulk pick order](inventory/order.md#process-pick-and-pack) (3 thens: ✅ 3)
- `selling:all` wants to see their drafts · [list draft order](inventory/order.md#draft) (1 then: ✅ 1)
- `selling:all` wants to finish a draft · [open draft order](inventory/order.md#draft) (1 then: ✅ 1)
- `selling:all` wants to clear drafts · [delete draft order](inventory/order.md#draft) (2 thens: ✅ 2)
- `selling:all` · `warehouse:all` wants to take orders to a spreadsheet · [export order](inventory/order.md#export) (5 thens: ✅ 5)
- `selling:owner` · `selling:admin` · `warehouse:owner` · `warehouse:admin` wants to pay a debt · [make payment](balance/payment.md) (15 thens: ✅ 15)
- `warehouse:owner` · `warehouse:admin` · `selling:owner` · `selling:admin` wants to accept a payment · [confirm payment](balance/payment.md) (17 thens: ✅ 17)
- `warehouse:owner` · `warehouse:admin` · `selling:owner` · `selling:admin` wants a team to pay its debt · [tell to make payment](balance/payment.md) (7 thens: ✅ 7)
- `warehouse:owner` · `warehouse:admin` · `selling:owner` · `selling:admin` wants to refuse a wrong payment · [reject payment](balance/payment.md) (7 thens: ✅ 7)
- `selling:owner` · `selling:admin` wants to take back a wrong payment · [cancel payment](balance/payment.md) (5 thens: ✅ 5)
- `warehouse:owner` · `selling:owner` · `selling:admin` wants to cap a team's debt · [set credit limit](balance/credit_limit.md) (10 thens: ✅ 10)
- `warehouse:owner` wants to lift a team's own limit · [remove credit limit](balance/credit_limit.md) (3 thens: ✅ 3)
- `selling:all` wants to create an order · [create order at the credit limit](balance/credit_limit.md) (1 then: ✅ 1)
- `selling:all` wants to record the platform's payouts · [import settlement](settlement/settlement_importer.md) (17 thens: ✅ 17)
- `selling:all` wants to check what an import did · [open import detail](settlement/settlement_importer.md) (1 then: ✅ 1)
- `selling:all` wants to see what an order earned · [open order settlement](settlement/order_settlement.md) (5 thens: ✅ 5)
- `selling:all` wants to see how the margin adds up · [open margin breakdown](settlement/order_settlement.md) (4 thens: ✅ 4)
- `selling:all` wants to record money on an order · [add settlement entry](settlement/order_settlement.md) (10 thens: ✅ 10)
- `selling:all` wants to undo a wrong entry · [reverse settlement entry](settlement/order_settlement.md) (6 thens: ✅ 6)

## 2026-11-18

- `selling:owner` · `selling:admin` wants to see money not tied to an order · [open shop entries](settlement/shop_entry.md) (6 thens: ✅ 6)
- `selling:owner` · `selling:admin` wants to find a shop's entries · [filter shop entries](settlement/shop_entry.md) (2 thens: ✅ 2)
- `selling:owner` · `selling:admin` wants to undo a wrong shop entry · [reverse shop entry](settlement/shop_entry.md) (6 thens: ✅ 6)
- `selling:owner` · `selling:admin` wants to record a cost · [record expense](financial_account/expense.md#record) (62 thens: ✅ 62)
- `selling:owner` · `selling:admin` wants to correct a cost · [adjust expense](financial_account/expense.md#adjust-and-cancel) (6 thens: ✅ 6)
- `selling:owner` · `selling:admin` wants to take back a cost · [cancel expense](financial_account/expense.md#adjust-and-cancel) (5 thens: ✅ 5)
- `selling:owner` · `selling:admin` wants to see what was spent in a month · [open expenses](financial_account/expense.md#read) (4 thens: ✅ 4)
- `selling:owner` · `selling:admin` wants to find a kind of cost · [filter expenses](financial_account/expense.md#read) (2 thens: ✅ 2)

## 2026-11-19

- `selling:owner` · `selling:admin` wants to see how much of the sales reached us · [open settlement report](settlement/report.md) (6 thens: ✅ 6)
- `selling:owner` · `selling:admin` wants to compare periods · [change report period](settlement/report.md) (2 thens: ✅ 2)
- `selling:owner` · `selling:admin` wants to know who carries the gap · [group report by person](settlement/report.md) (3 thens: ✅ 2, ⬜ 1)
- `selling:owner` · `selling:admin` wants to check a shop's entries · [open shop entries from report](settlement/report.md) (1 then: ✅ 1)
- `selling:all` wants to see statistics · [open analytic](analytic/report.md) (2 thens: ✅ 2)
- `selling:all` · `warehouse:all` wants to see statistics · [add analytic metric](analytic/report.md) (6 thens: ✅ 6)
- `selling:all` wants to see statistics · [change analytic group](analytic/report.md) (2 thens: ✅ 2)
- `selling:all` wants to see statistics · [sort analytic report](analytic/report.md) (1 then: ✅ 1)
- `selling:all` wants to see statistics · [view analytic as graph](analytic/report.md) (1 then: ✅ 1)
- `selling:all` wants to see statistics · [open analytic link](analytic/report.md) (1 then: ✅ 1)
- `selling:all` wants to see statistics · [change analytic period](analytic/report.md) (1 then: ✅ 1)
- `selling:all` · `warehouse:all` wants to see statistics · [add analytic metric](analytic/order_metric.md) (18 thens: ✅ 18)
- `selling:all` wants to see statistics · [add analytic metric](analytic/settlement_metric.md) (4 thens: ✅ 4)
- `selling:all` · `warehouse:all` wants to see statistics · [add analytic metric](analytic/inventory_metric.md) (18 thens: ✅ 18)
- `selling:all` · `warehouse:all` wants to see statistics · [add analytic metric](analytic/expense_metric.md) (40 thens: ✅ 40)

## 2026-11-20

- `selling:all` · `warehouse:all` wants to see statistics · [add analytic metric](analytic/finance_metric.md) (17 thens: ✅ 17)
- `selling:owner` · `selling:admin` · `warehouse:owner` · `warehouse:admin` wants to see what is owed · [open liability](balance/position.md#list) (9 thens: ✅ 9)
- `selling:cs` · `warehouse:staff` wants to see what is owed · [open liability](balance/position.md#list) (9 thens: ✅ 9)
- `selling:owner` · `selling:admin` · `warehouse:owner` · `warehouse:admin` wants to see what is owed · [filter liability](balance/position.md#list) (4 thens: ✅ 4)
- `selling:owner` · `selling:admin` · `warehouse:owner` · `warehouse:admin` wants to see what is owed · [open liability pair](balance/position.md#pair) (5 thens: ✅ 5)
- `selling:owner` · `selling:admin` · `warehouse:owner` · `warehouse:admin` wants to see what is owed · [filter liability history](balance/position.md#pair) (3 thens: ✅ 3)
- `warehouse:owner` · `warehouse:admin` wants to set up the racks · [create rack](inventory/placement.md#racks) (5 thens: ✅ 5)
- `warehouse:staff` wants to set up the racks · [create rack](inventory/placement.md#racks) (5 thens: ✅ 5)
- `warehouse:owner` · `warehouse:admin` wants to set up the racks · [edit rack](inventory/placement.md#racks) (1 then: ✅ 1)
- `warehouse:owner` · `warehouse:admin` wants to set up the racks · [delete rack](inventory/placement.md#racks) (4 thens: ✅ 4)
- `warehouse:all` wants to see the racks · [open racks](inventory/placement.md#racks) (3 thens: ✅ 3)
- `selling:all` wants to see the racks · [open racks](inventory/placement.md#racks) (3 thens: ✅ 3)
- `warehouse:all` wants to see the racks · [filter racks](inventory/placement.md#racks) (1 then: ✅ 1)
- `warehouse:all` wants to see what is on a rack · [open rack](inventory/placement.md#rack) (2 thens: ✅ 2)
- `warehouse:all` wants to tidy the racks · [move goods in rack](inventory/placement.md#rack) (6 thens: ✅ 6)
- `warehouse:all` wants to give a sample · [record sample](inventory/placement.md#rack) (3 thens: ✅ 3)
- `warehouse:all` wants to find a batch · [open batches](inventory/batch.md#batches) (6 thens: ✅ 6)
- `warehouse:all` wants to find a batch · [filter batches](inventory/batch.md#batches) (3 thens: ✅ 3)
- `warehouse:all` wants to see a batch · [open batch](inventory/batch.md#batch) (5 thens: ✅ 5)
- `selling:owner` · `selling:admin` wants to correct a batch's price · [correct batch price](inventory/batch.md#correct-price) (6 thens: ✅ 6)
- `selling:cs` · `warehouse:all` wants to correct a batch's price · [correct batch price](inventory/batch.md#correct-price) (6 thens: ✅ 6)
- `selling:all` wants to see its batches · [open product](inventory/batch.md#correct-price) (1 then: ✅ 1)

## 2026-11-21

- `selling:all` · `warehouse:all` wants to know where the money is · [open menu `Accounts ▸ Accounts`](financial_account/account.md#accounts) (6 thens: ✅ 6)
- `selling:owner` · `selling:admin` · `warehouse:owner` · `warehouse:admin` wants to add an account · [create account](financial_account/account.md#set-up) (9 thens: ✅ 9)
- `selling:owner` · `selling:admin` · `warehouse:owner` · `warehouse:admin` wants to fix an account's details · [edit account](financial_account/account.md#set-up) (1 then: ✅ 1)
- `selling:owner` · `selling:admin` · `warehouse:owner` · `warehouse:admin` wants to close an account · [archive account](financial_account/account.md#set-up) (2 thens: ✅ 2)
- `selling:owner` · `selling:admin` · `warehouse:owner` · `warehouse:admin` wants to use a closed account again · [restore account](financial_account/account.md#set-up) (1 then: ✅ 1)
- `selling:owner` · `selling:admin` · `warehouse:owner` · `warehouse:admin` wants to choose which accounts pay · [mark operational](financial_account/account.md#set-up) (3 thens: ✅ 2, ⬜ 1)
- `selling:owner` · `selling:admin` wants to name where a withdrawal landed · [set account](financial_account/account.md#set-up) (4 thens: ✅ 4)
- `selling:owner` · `selling:admin` wants a shop's withdrawals to land in an account · [point a shop here](financial_account/account.md#set-up) (4 thens: ⬜ 4)
- `selling:cs` · `warehouse:staff` wants to add an account · [create account](financial_account/account.md#set-up) (9 thens: ✅ 9)
- `selling:all` · `warehouse:all` wants to read an account's rows · [open account](financial_account/account.md#account) (4 thens: ✅ 4)
- `selling:all` wants to read an account's rows · [filter account rows](financial_account/account.md#account) (1 then: ✅ 1)
- `selling:owner` · `selling:admin` · `warehouse:owner` wants to move money between accounts · [transfer](financial_account/transfer.md) (13 thens: ✅ 13)
- `selling:owner` · `selling:admin` wants to move a withdrawal into its real account · [transfer out](financial_account/transfer.md) (2 thens: ✅ 2)
- `warehouse:admin` wants to move money between accounts · [transfer](financial_account/transfer.md) (13 thens: ✅ 13)
- `selling:cs` · `warehouse:staff` wants to move money between accounts · [transfer](financial_account/transfer.md) (13 thens: ✅ 13)
- `selling:owner` · `selling:admin` · `warehouse:owner` · `warehouse:admin` wants the books to match the bank · [match balance](financial_account/reconcile.md) (16 thens: ✅ 15, ⬜ 1)
- `selling:cs` · `warehouse:staff` wants the books to match the bank · [match balance](financial_account/reconcile.md) (16 thens: ✅ 15, ⬜ 1)

## 2026-11-23

- `selling:owner` · `selling:admin` · `warehouse:owner` wants to record the owner's capital · [add capital](financial_account/capital.md#add) (16 thens: ✅ 16)
- `warehouse:admin` wants to record the owner's capital · [add capital](financial_account/capital.md#add) (16 thens: ✅ 16)
- `selling:cs` · `warehouse:staff` wants to record the owner's capital · [add capital](financial_account/capital.md#add) (16 thens: ✅ 16)
- `selling:owner` · `selling:admin` · `warehouse:owner` wants to record the owner's capital · [withdraw capital](financial_account/capital.md#withdraw) (12 thens: ✅ 11, ⬜ 1)
- `selling:all` · `warehouse:all` wants to know what moved the money · [open account report](financial_account/report.md#open) (25 thens: ✅ 25)
- `selling:all` · `warehouse:all` wants to compare periods · [change report period](financial_account/report.md#periods) (2 thens: ✅ 2)
- `selling:all` · `warehouse:all` wants to compare periods · [group report by month](financial_account/report.md#periods) (1 then: ✅ 1)
- `selling:all` · `warehouse:all` wants to see one account's money · [filter report by account](financial_account/report.md#account) (3 thens: ✅ 3)
- `selling:all` wants to see what the change is made of · [open change detail](financial_account/report.md#detail) (2 thens: ✅ 2)
- `selling:all` · `warehouse:all` wants to see what the change is made of · [open account movers](financial_account/report.md#detail) (2 thens: ✅ 1, ⬜ 1)
- `selling:all` wants to see what the change is made of · [open report breakdown](financial_account/report.md#detail) (2 thens: ✅ 2)
- `selling:all` · `warehouse:all` wants to keep the report as a file · [export account report](financial_account/report.md#export) (2 thens: ✅ 2)

## 2026-11-24

- `selling:owner` · `selling:admin` · `warehouse:owner` · `warehouse:admin` wants to choose which accounts pay · [unmark operational](financial_account/account.md#set-up) (3 thens: ✅ 2, ⬜ 1)
- `selling:all` wants to move stock to another warehouse · [create transfer](inventory/warehouse_transfer.md#create) (12 thens: ✅ 12)
- `selling:all` wants to record the shipping cost · [edit transfer cost](inventory/warehouse_transfer.md#create) (8 thens: ✅ 8)
- `selling:all` wants to call a transfer off · [cancel transfer](inventory/warehouse_transfer.md#create) (5 thens: ✅ 5)
- `selling:all` wants to give a box up · [mark lost transfer](inventory/warehouse_transfer.md#create) (4 thens: ✅ 4)
- `warehouse:all` wants to send a transfer · [process transfer](inventory/warehouse_transfer.md#send) (3 thens: ✅ 3)
- `warehouse:all` wants to send a transfer · [ship transfer](inventory/warehouse_transfer.md#send) (4 thens: ✅ 4)
- `warehouse:all` wants to receive a transfer · [arrive transfer](inventory/warehouse_transfer.md#receive) (4 thens: ✅ 4)
- `warehouse:all` wants to count a transfer in · [accept transfer](inventory/warehouse_transfer.md#receive) (13 thens: ✅ 13)
- `warehouse:owner` · `warehouse:admin` wants to correct a received count · [correct received count transfer](inventory/warehouse_transfer.md#receive) (4 thens: ✅ 4)
- `warehouse:owner` · `warehouse:admin` wants to check the shelves against the system · [create opname](inventory/opname.md#create) (12 thens: ✅ 12)
- `warehouse:all` wants to count a rack · [count row](inventory/opname.md#count) (6 thens: ✅ 6)
- `warehouse:all` wants to count a rack · [recount row](inventory/opname.md#count) (2 thens: ✅ 2)
- `warehouse:all` wants to count a rack · [mark row counted](inventory/opname.md#count) (7 thens: ✅ 7)
- `warehouse:all` wants to count a rack · [add found product](inventory/opname.md#count) (3 thens: ✅ 3)
- `warehouse:owner` · `warehouse:admin` wants a row counted again · [send back row](inventory/opname.md#count) (5 thens: ✅ 5)
- `warehouse:owner` · `warehouse:admin` wants to settle a count · [finalize opname](inventory/opname.md#finalize) (21 thens: ✅ 21)
- `warehouse:owner` · `warehouse:admin` wants to call a count off · [cancel opname](inventory/opname.md#cancel) (3 thens: ✅ 3)
- `warehouse:all` wants to put found units back in stock · [report found](inventory/opname.md#found) (3 thens: ✅ 3)
- `warehouse:owner` · `warehouse:admin` wants to put found units back in stock · [adjust found](inventory/opname.md#found) (2 thens: ✅ 2)
- `warehouse:owner` · `warehouse:admin` wants to decide on a found report · [approve found](inventory/opname.md#found) (9 thens: ✅ 9)
- `warehouse:owner` · `warehouse:admin` wants to decide on a found report · [reject found](inventory/opname.md#found) (2 thens: ✅ 2)
- `warehouse:all` wants to take back a found report · [cancel own found report](inventory/opname.md#found) (2 thens: ✅ 2)

## 2026-11-25

- `warehouse:owner` · `warehouse:admin` wants to correct the stock on a rack · [adjust recount](inventory/adjustment.md) (10 thens: ✅ 9, ⬜ 1)
- `warehouse:owner` · `warehouse:admin` wants to correct the stock on a rack · [adjust damaged](inventory/adjustment.md) (5 thens: ✅ 4, ⬜ 1)
- `warehouse:owner` · `warehouse:admin` wants to correct the stock on a rack · [adjust lost](inventory/adjustment.md) (5 thens: ✅ 5)
- `warehouse:all` wants to know what happened to a product's stock · [open stock history](inventory/transaction.md) (6 thens: ✅ 6)
- `warehouse:all` wants to know what happened to a product's stock · [filter stock history](inventory/transaction.md) (1 then: ✅ 1)
- `warehouse:all` wants to know what happened to a product's stock · [open placement history](inventory/transaction.md) (3 thens: ✅ 3)
- `warehouse:all` wants to know what happened to a product's stock · [filter placement history](inventory/transaction.md) (1 then: ✅ 1)
- `selling:owner` · `selling:admin` wants to sell a new product · [create product](product/catalogue.md#create) (13 thens: ✅ 12, ❌ 1)
- `selling:owner` · `selling:admin` wants to fix a product's details · [edit product](product/catalogue.md#edit) (15 thens: ✅ 15)

## 2026-11-26

- `selling:all` wants to find products to sell · [open discover product](product/cross.md) (5 thens: ✅ 3, 🚧 2)
- `selling:all` wants to find products to sell · [filter discover product](product/cross.md) (11 thens: ✅ 9, 🚧 2)
- `selling:all` wants to find products to sell · [open discover product detail](product/cross.md#discover-product) (5 thens: ✅ 5)
- `selling:owner` · `selling:admin` wants to buy from a new supplier · [create supplier](supplier/manage.md#create) (5 thens: ✅ 5)
- `selling:owner` · `selling:admin` wants to keep a supplier's details right · [edit supplier](supplier/manage.md#edit) (4 thens: ✅ 4)

- `selling:owner` · `selling:admin` wants to stop using a product · [archive product](product/catalogue.md#archive-and-delete) (3 thens: ✅ 3)
- `selling:owner` · `selling:admin` wants to use a product again · [restore product](product/catalogue.md#archive-and-delete) (1 then: ✅ 1)
- `selling:owner` · `selling:admin` wants to remove a product made by mistake · [delete product](product/catalogue.md#archive-and-delete) (3 thens: ✅ 3)
- `warehouse:all` wants to accept a restock · [accept restock](product/pricing.md) (3 thens: ✅ 3)
- `selling:all` wants to create an order · [create order](product/pricing.md) (2 thens: ✅ 2)
- `selling:all` wants to sell products as a package · [create bundle](product/bundle.md#set-up) (5 thens: ✅ 5)
- `selling:owner` · `selling:admin` wants to fix a bundle · [edit bundle](product/bundle.md#set-up) (5 thens: ✅ 5)
- `selling:cs` wants to fix a bundle · [edit bundle](product/bundle.md#set-up) (5 thens: ✅ 5)
- `selling:owner` · `selling:admin` wants to remove a bundle · [delete bundle](product/bundle.md#set-up) (2 thens: ✅ 2)
- `selling:all` wants to create an order · [add bundle to order](product/bundle.md#order) (4 thens: ✅ 3, ❌ 1)

## 2026-11-27

- `selling:owner` · `selling:admin` wants to change their team's code · [edit team code](teams/team_code.md#edit) (18 thens: ✅ 18)
- `root:administrator` wants to change a selling team's code · [edit team code](teams/team_code.md#edit) (18 thens: ✅ 18)
- `warehouse:all` wants to reprint changed product codes · [reprint product code](teams/team_code.md#reprint) (6 thens: ✅ 6)
- `selling:owner` · `selling:admin` wants to restock · [create restock](inventory/restock.md#create) (30 thens: ✅ 30)
- `selling:cs` wants to restock · [create restock](inventory/restock.md#create) (30 thens: ✅ 30)
- `warehouse:owner` · `warehouse:admin` wants to set their hours · [open settings](teams/warehouse_hours.md#set-up) (2 thens: ✅ 2)
- `warehouse:owner` · `warehouse:admin` wants to set their hours · [set receiving hours](teams/warehouse_hours.md#set-up) (4 thens: ✅ 4)
- `warehouse:owner` · `warehouse:admin` wants to set their hours · [set operating hours](teams/warehouse_hours.md#set-up) (1 then: ✅ 1)
- `warehouse:owner` · `warehouse:admin` wants to record a holiday · [add closure](teams/warehouse_hours.md#set-up) (1 then: ✅ 1)
- `warehouse:owner` · `warehouse:admin` wants to record a holiday · [delete closure](teams/warehouse_hours.md#set-up) (1 then: ✅ 1)
- `warehouse:owner` · `warehouse:admin` wants to set their location · [set location](teams/warehouse_hours.md#set-up) (1 then: ✅ 1)
- `warehouse:staff` wants to set their hours · [open settings](teams/warehouse_hours.md#set-up) (2 thens: ✅ 2)
- `root:administrator` wants to set a warehouse's hours · [set receiving hours](teams/warehouse_hours.md#set-up) (4 thens: ✅ 4)
- `selling:all` wants to create an order · [create order](teams/warehouse_hours.md#order-warning) (7 thens: ✅ 7)
- `selling:owner` · `selling:admin` wants to stop buying from a supplier · [delete supplier](supplier/manage.md#delete) (6 thens: ✅ 6)

## 2026-11-30

- `selling:all` · `warehouse:all` wants to know where the money is · [call API `FinancialAccountService/FinancialAccountOverview`](financial_account/account.md#accounts) (3 thens: ⬜ 3)
- `selling:all` · `warehouse:all` wants to know where the money is · [call API `FinancialAccountService/FinancialAccountList`](financial_account/account.md#accounts) (7 thens: ⬜ 7)
