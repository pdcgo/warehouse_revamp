package region_v1_test

import (
	"context"
	"errors"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"

	regionv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/region/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// refusalOf is the RegionServiceError a refusal carries as its detail (each-service-declares-its-refusals-as-one-error-oneof)
// — the case the screen says. It fails the test when the error carries none.
func refusalOf(t *testing.T, err error) *regionv1.RegionServiceError {
	t.Helper()

	var connectErr *connect.Error
	if !errors.As(err, &connectErr) {
		t.Fatalf("%v is not a Connect error", err)
	}

	for _, detail := range connectErr.Details() {
		msg, valueErr := detail.Value()
		if valueErr != nil {
			continue
		}

		typed, ok := msg.(*regionv1.RegionServiceError)
		if ok {
			return typed
		}
	}

	t.Fatalf("%v carries no RegionServiceError detail", err)

	return nil
}

// Every refusal of RegionService (refusals.go — one today): today's Connect code, today's English sentence BYTE FOR
// BYTE as the message, its sentinel still answering errors.Is, and its case. A case of the proto with no row here fails.
func TestRegionRefusals(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	seedTree(t, db)

	_, unknown := svc.RegionResolve(context.Background(), connect.NewRequest(&regionv1.RegionResolveRequest{
		Code: "99.99.99.9999",
	}))

	cases := []struct {
		name     string
		err      error
		code     connect.Code
		sentence string
		sentinel error
		want     *regionv1.RegionServiceError
	}{
		{"region_not_found", unknown, connect.CodeNotFound, "record not found", gorm.ErrRecordNotFound,
			&regionv1.RegionServiceError{
				Err: &regionv1.RegionServiceError_RegionNotFound{RegionNotFound: &regionv1.RegionNotFoundError{}},
			}},
	}

	seen := map[string]bool{}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var connectErr *connect.Error
			if !errors.As(c.err, &connectErr) {
				t.Fatalf("%v is not a Connect error", c.err)
			}

			if connectErr.Code() != c.code {
				t.Errorf("code %v, want %v", connectErr.Code(), c.code)
			}

			if connectErr.Message() != c.sentence {
				t.Errorf("sentence changed:\n got %q\nwant %q", connectErr.Message(), c.sentence)
			}

			if !errors.Is(c.err, c.sentinel) {
				t.Errorf("errors.Is(%v, %v) = false — the sentinel no longer answers", c.err, c.sentinel)
			}

			if got := refusalOf(t, c.err); !proto.Equal(got, c.want) {
				t.Errorf("detail %v, want %v", got, c.want)
			}
		})

		seen[c.name] = true
	}

	oneof := (&regionv1.RegionServiceError{}).ProtoReflect().Descriptor().Oneofs().ByName("err")
	for i := 0; i < oneof.Fields().Len(); i++ {
		name := string(oneof.Fields().Get(i).Name())
		if !seen[name] {
			t.Errorf("RegionServiceError.%s has no row here", name)
		}
	}
}
