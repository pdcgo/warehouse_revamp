package san_biteship_test

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"time"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_biteship"
)

// The examples compile but do not run (no `// Output:`): they would call Biteship. The key comes from the
// environment — never from a committed file.

func ExampleNew() {
	client := san_biteship.New(os.Getenv("BITESHIP_API_KEY"))

	_ = client
}

func ExampleWithBaseURL() {
	// A test or the e2e server points the client at a fake Biteship.
	client := san_biteship.New("biteship_test.fake", san_biteship.WithBaseURL("http://localhost:9999"))

	_ = client
}

func ExampleWithHTTPClient() {
	client := san_biteship.New(os.Getenv("BITESHIP_API_KEY"),
		san_biteship.WithHTTPClient(&http.Client{Timeout: 5 * time.Second}),
	)

	_ = client
}

func ExampleClient_PublicTracking() {
	client := san_biteship.New(os.Getenv("BITESHIP_API_KEY"))

	tracking, err := client.PublicTracking(context.Background(), "0123082100003094", "jne")

	var apiErr *san_biteship.APIError

	switch {
	case errors.Is(err, san_biteship.ErrNoAPIKey):
		fmt.Println("tracking is not configured")
	case errors.Is(err, san_biteship.ErrNotFound):
		fmt.Println("Biteship does not know this resi yet")
	case errors.Is(err, san_biteship.ErrUnauthorized):
		fmt.Println("the key was refused")
	case errors.As(err, &apiErr):
		fmt.Println("Biteship said:", apiErr.Code, apiErr.Message)
	case err != nil:
		fmt.Println("the lookup failed:", err)
	default:
		fmt.Println(tracking.Status, tracking.Status.Final(), len(tracking.History))
	}
}

func ExampleStatus_Final() {
	status := san_biteship.ParseStatus("droppingOff")

	fmt.Println(status, status.Final())
}

func ExampleParseStatus() {
	fmt.Println(san_biteship.ParseStatus("returnInTransit") == san_biteship.StatusReturnInTransit)
}
