package old_model

// ProductCategory is one category an old product is filed under: a row of the old system's public.categories, reached
// through public.product_category. A product's categories, ordered by level, are its category path.
type ProductCategory struct {
	Level    int
	Name     string
	TopLevel bool // no parent in the old tree
}
