package migration

import (
	"strings"
	"testing"
)

// Accounts whose new usernames meet are all set aside, as is a new username outside 3 to 100 characters; every
// other account keeps going, its name rewritten as newUsername says.
func TestSetAsideUsernames(t *testing.T) {
	got := setAsideUsernames([]string{
		"heri.s", "heris", "Heri.S", // three old accounts, one new username
		"Siti", "siti", // a case-only pair
		"a.b",                       // "ab": too short
		strings.Repeat("x", 101),    // too long
		"budi", "Ani_X", "dewi-ayu", // each alone: migrate as budi, ani_x, dewiayu
	})

	for _, old := range []string{"heri.s", "heris", "Heri.S", "Siti", "siti", "a.b", strings.Repeat("x", 101)} {
		if got[old] == "" {
			t.Errorf("%q not set aside", old)
		}
	}

	for _, old := range []string{"budi", "Ani_X", "dewi-ayu"} {
		if why, ok := got[old]; ok {
			t.Errorf("%q set aside: %s", old, why)
		}
	}

	if len(got) != 7 {
		t.Errorf("%d set aside, want 7: %v", len(got), got)
	}

	if why := got["heris"]; why != `"heris" is the new username of Heri.S, heri.s, heris` {
		t.Errorf("heris set aside saying %q, want every account that meets there named", why)
	}

	if newUsername("dewi-ayu") != "dewiayu" || newUsername("Ani_X") != "ani_x" {
		t.Errorf("newUsername: dewi-ayu → %q, Ani_X → %q", newUsername("dewi-ayu"), newUsername("Ani_X"))
	}
}
