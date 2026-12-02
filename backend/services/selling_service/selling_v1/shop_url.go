package selling_v1

import (
	"errors"
	"net/url"
	"strings"
	"unicode/utf8"

	"connectrpc.com/connect"
)

// shopURLMax is the longest link a shop may carry, in characters — the proto's max_len, held here too because the
// validator reads the untrimmed request and an in-process caller skips it (a-shop-has-an-optional-url).
const shopURLMax = 500

var (
	errShopURLNotALink = errors.New("the shop's link must be a full address starting with http:// or https://")
	errShopURLTooLong  = errors.New("the shop's link is too long — up to 500 characters")
)

// shopURL is the rule a shop's link is written by (a-shop-has-an-optional-url): trimmed; "" is none; otherwise an
// absolute http:// or https:// link with a host, up to 500 characters — anything else InvalidArgument. It is never
// checked against the marketplace's domain, nor for being unique: a link is for a person to open the store, not an
// identity the system checks (the-picked-shop-is-trusted-no-platform-ref).
func shopURL(raw string) (string, error) {
	link := strings.TrimSpace(raw)
	if link == "" {
		return "", nil
	}

	if utf8.RuneCountInString(link) > shopURLMax {
		return "", connect.NewError(connect.CodeInvalidArgument, errShopURLTooLong)
	}

	parsed, err := url.Parse(link)
	if err != nil {
		return "", connect.NewError(connect.CodeInvalidArgument, errShopURLNotALink)
	}

	scheme := parsed.Scheme
	if scheme != "http" && scheme != "https" {
		return "", connect.NewError(connect.CodeInvalidArgument, errShopURLNotALink)
	}

	// "https:shopee.co.id" parses as an opaque link with no host; "https://:80" has a port but no host.
	if parsed.Hostname() == "" {
		return "", connect.NewError(connect.CodeInvalidArgument, errShopURLNotALink)
	}

	return link, nil
}
