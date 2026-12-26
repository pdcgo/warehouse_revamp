1. Restock

    field:
    - created count
    - created amount
    - created transaction
    - accepted count
    - accepted amount
    - accepted cod amount
    - accepted transaction
    - missing count
    - missing amount
    - broken count
    - broken amount
    - cancel count
    - cancel amount
    - cancel transaction

    group by:
    - team
    - supplier
    - product
	- warehouse
    - daily
    - weekly
    - monthly
    - yearly

2. Return Stock

    field:
    - created count
    - created amount
    - created transaction
    - accepted count
    - accepted amount
    - accepted cod amount
    - accepted transaction
    - missing count
    - missing amount
    - broken count
    - broken amount
    - cancel count
    - cancel amount
    - cancel transaction

    group by:
    - team
    - shop
    - user
    - product
	- warehouse
    - daily
    - weekly
    - monthly
    - yearly

3. Warehouse Transfer

    field:
    - transfer out created count
    - transfer out created amount
    - transfer out created transaction
    - transfer in created count
    - transfer in created amount
    - transfer in created transaction
    
    - transfer out accepted count
    - transfer out accepted amount
    - transfer out accepted transaction
    - transfer in accepted count
    - transfer in accepted amount
    - transfer in accepted transaction

    - missing count
    - missing amount
    - broken count
    - broken amount

    group by:
    - team
    - product
	- warehouse
    - daily
    - weekly
    - monthly
    - yearly


1. Profit Kotor
    - Profit Selling
        - Revenue **+**
        - Biaya Gudang **-**
        - Hpp ( Biaya Product ) **-**
        - Adjustment **-/+**


    - Profit Cross
        - Revenue **+**
        - Hpp ( Biaya Product ) **-**

2. Expenses
    - Internet **-**
    - Gapok **-**
    - Bonus **-**
    - Bank **-**
    - Lain2 **-/+**
    - ATK **-**
    - Listrik **-**
    - Foto **-**
    - Dapur **-**
    - Iuran **-**
    - Penyesuaian **-/+**

3. Profit Bersih
    - Profit Selling **+**
    - Profit Cross **+**
    - Expenses **-**

4. Assets
    - Account Balance **-/+**
        
        field:
        - amount

        group by:
        - account
        - team
        - daily
        - weekly
        - monthly
        - yearly


    - Dana Tertahan **-/+**
        
        field:
        - amount

        group by:
        - team
        - shop
        - daily
        - weekly
        - monthly
        - yearly

    - Ready Stock **-/+**

        field:
        - ready count
        - ready amount
        - change count
        - change amount

        group by:
        - team
        - supplier
        - product
	    - warehouse
        - daily
        - weekly
        - monthly
        - yearly

    - Ongoing Stock **-/+**
    
        field:
        - ongoing before transaction count
        - ongoing before count
        - ongoing before amount
        - ongoing after transaction count
        - ongoing after count
        - ongoing after amount


        group by:
        - team
        - supplier
        - product
        - daily
        - weekly
        - monthly
        - yearly

5. Hutang
    - Hutang Awal
    - Hutang Akhir
    - Perubahan Hutang

6. Piutang
    - Piutang Awal
    - Piutang Akhir
    - Perubahan Piutang
