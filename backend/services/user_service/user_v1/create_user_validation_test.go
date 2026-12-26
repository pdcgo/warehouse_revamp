package user_v1_test

import (
	"testing"

	"buf.build/go/protovalidate"

	userv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1"
)

// A username must be lowercase letters, digits and `_` (#87, widened by a-username-may-hold-an-underscore).
// The rule lives on the proto (buf.validate pattern ^[a-z0-9_]+$, on CreateUser and UpdateUser) and is
// enforced by the protovalidate interceptor before any handler runs — this asserts the contract directly,
// so the backend gate can't silently regress.
func TestCreateUserRequest_UsernameLowercaseAlnum(t *testing.T) {
	v, err := protovalidate.New()
	if err != nil {
		t.Fatalf("protovalidate.New: %v", err)
	}

	// Only username varies; password and name are the other constrained fields.
	req := func(username string) *userv1.CreateUserRequest {
		return &userv1.CreateUserRequest{Username: username, Password: "password1", Name: "Test"}
	}

	// ⚠ my spec: no shape rule beyond the characters — a `_` may lead, trail or repeat.
	for _, ok := range []string{"john", "john123", "abc", "user2024", "john_doe", "_heri", "heri__s", "heri_"} {
		err = v.Validate(req(ok))
		if err != nil {
			t.Errorf("valid username %q rejected: %v", ok, err)
		}
	}

	for _, bad := range []string{"John", "JOHN", "John_Doe", "john.doe", "john-doe", "john doe", "john!", "jöhn", "a b"} {
		err = v.Validate(req(bad))
		if err == nil {
			t.Errorf("invalid username %q was accepted, want rejected", bad)
		}
	}
}

// UpdateUser's optional username takes the same rule as create (the-username-is-editable), `_` included.
func TestUpdateUserRequest_UsernameSameRuleAsCreate(t *testing.T) {
	v, err := protovalidate.New()
	if err != nil {
		t.Fatalf("protovalidate.New: %v", err)
	}

	req := func(username string) *userv1.UpdateUserRequest {
		return &userv1.UpdateUserRequest{UserId: 2, Username: &username}
	}

	for _, ok := range []string{"ani", "ani_lestari", "_ani", "ani__2"} {
		err = v.Validate(req(ok))
		if err != nil {
			t.Errorf("valid username %q rejected: %v", ok, err)
		}
	}

	for _, bad := range []string{"Ani", "ani.lestari", "ani-lestari", "ani lestari", "an"} {
		err = v.Validate(req(bad))
		if err == nil {
			t.Errorf("invalid username %q was accepted, want rejected", bad)
		}
	}
}
