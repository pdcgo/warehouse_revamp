# San Postgres Partition

## General.
1. this libary supposed to manage partition on postgress
2. functionality that must exists:
    - `PartitionExistTable`, to create table partition from existing table.
    - `MaintainPartition`, to maintain partition table.
    - `MaintainPartitionTableProvision`

## Partition Manager
```go



manager := san_pgpartition.NewManager(db *gorm.DB, schemaconf string) // this schema used for save configuration of the partition

```
## What inside Partition Manager Schema
1. Configuration san postgress partition
2. Information of Table that been partitioned. it in table `partitioned_tables`


## Range Table Partition

1. range supported.
    
    for datetime:
    - daily
    - monthly
    - yearly

    for number related:
    - fixed, for example 0 - 3, 4 - 7

```go
type RangeType string

const (
    RangeTypeDaily RangeType = "daily"
    RangeTypeMonthly RangeType = "month"
    RangeTypeYearly RangeType = "year"
    FixedRange RangeType = "fixed"
)


type PartitionRangeConfig struct {
    Location *time.Location
    RangeType RangeType
    BlockSize int
    Key string
}

manager.PartitionExistTable(
    ctx context.Context,
    table san_pgpartition.TableName,
    pconf *PartitionRangeConfig,
) error

```

## Flow PartitionExistTable.
```mermaid
flowchart TD
s(("start"))
e(("end"))

s-->check["Check on `partitioned_tables`"]
check-->exist{"Exist"}
exist-->|yes|alr["Already partitioned Error"]
    alr-->e

exist-->create["Create Table Partition [tablename]_new"]
create-->index["Initiating index related. like unique and other"]



index-->is_old_foreign{"Is old table have foreign Key ?"}

is_old_foreign-->|yes|oldforeign["remove foreign key in old table"]

is_old_foreign-->|no|rename_old_1["rename [tablename] to [tablename]_old"]
rename_old_1-->rename_new_1["rename [tablename]_new to [tablename]"]
rename_new_1-->haved{"is old table have data ?"}


oldforeign-->rename_old["rename [tablename] to [tablename]_old"]
rename_old-->rename_new["rename [tablename]_new to [tablename]"]
rename_new-->newforeign["add foreign key in new partitioned table"]
newforeign-->haved
haved-->|no|e
haved-->|yes|seed

seed-->e
```