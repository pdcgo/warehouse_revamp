package inventory_mutations

// NamedError is a refusal's sentence together with what it names by id — a product, an order, a parcel line, a rack, a
// paying account — so the service's typed refusal (inventory_v1/refusals.go, each-service-declares-its-refusals-as-one-error-oneof)
// carries them beside its case, not only inside the words. Its message is the sentence's, unchanged, and it unwraps to
// it, so errors.Is still answers the sentinel the sentence wraps. A zero field is one the sentence does not name; a name
// is set only where the writer already held it.
type NamedError struct {
	Err         error
	ProductID   uint64
	ProductName string
	OrderID     uint64
	LineID      uint64
	RackID      uint64
	AccountID   uint64
	AccountName string
	// Facts is what the sentence's words hold beyond the ids — counts, a status, a kind, the value typed: one of
	// refusal_facts.go's structs, or (set in inventory_v1) the case's own message with those fields filled. nil when the
	// words hold none.
	Facts any
}

func (e *NamedError) Error() string {
	return e.Err.Error()
}

func (e *NamedError) Unwrap() error {
	return e.Err
}
