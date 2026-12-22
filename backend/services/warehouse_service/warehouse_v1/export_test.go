package warehouse_v1

// The refusal helpers (refusals.go), for refusals_test.go's table: each one's code, English sentence and case.
var (
	RefuseFeeNotSet              = feeNotSet
	RefuseFeeFloorAboveCap       = feeFloorAboveCap
	RefuseWeekdayInvalid         = weekdayInvalid
	RefuseWeekdayRepeated        = weekdayRepeated
	RefuseOpenTimeMalformed      = openTimeMalformed
	RefuseCloseTimeMalformed     = closeTimeMalformed
	RefuseOpensAfterClose        = opensAfterClose
	RefuseDayMalformed           = dayMalformed
	RefuseClosureEndsBeforeStart = closureEndsBeforeStart
	RefuseClosureReasonMissing   = closureReasonMissing
	RefuseClosureNotFound        = closureNotFound
)
