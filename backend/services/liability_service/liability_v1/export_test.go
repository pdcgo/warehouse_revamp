package liability_v1

// Test seams for the external test package: the record's owes-check, run inside a raceaudit interleaving's own
// transaction, and the refusal it returns.
var (
	PayerOwes       = payerOwes
	ErrNothingToPay = errNothingToPay

	// The two pure period readers — a series' required, bounded period and a list's optional one — for a table test
	// over every refusal they send.
	ParsePeriod = parsePeriod
	ListPeriod  = listPeriod
)
