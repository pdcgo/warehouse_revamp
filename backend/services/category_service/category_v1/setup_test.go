package category_v1_test

import (
	"context"
	"testing"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/services/category_service/category_service_models"
	category_v1 "github.com/pdcgo/warehouse_revamp/backend/services/category_service/category_v1"
)

// newService builds the service with a filed-products reader that finds NONE — every category is empty of products,
// so a test about something else deletes as before. The product rule's own tests pass their own (filedProducts).
func newService(t *testing.T, db *gorm.DB) *category_v1.Service {
	t.Helper()

	return category_v1.NewService(db, filedProducts{})
}

// filedProducts is product_service as the delete sees it: how many live products are filed on each category. It also
// records the db it was asked on, so a test can see the count is read inside the delete's transaction.
type filedProducts struct {
	live  map[uint64]int64
	asked *[]*gorm.DB
}

func (f filedProducts) LiveProductsFiled(_ context.Context, tx *gorm.DB, categoryID uint64) (int64, error) {
	if f.asked != nil {
		*f.asked = append(*f.asked, tx)
	}

	return f.live[categoryID], nil
}

// insertCategory seeds an active category directly and returns its id. A nil parentID makes it
// top-level.
func insertCategory(t *testing.T, db *gorm.DB, name string, parentID *uint64) uint64 {
	t.Helper()

	c := category_service_models.Category{Name: name, ParentID: parentID}

	err := db.Create(&c).Error
	if err != nil {
		t.Fatalf("insert category: %v", err)
	}

	return c.ID
}
