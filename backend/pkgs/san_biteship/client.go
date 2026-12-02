package san_biteship

import (
	"net/http"
	"strings"
	"time"
)

// DefaultBaseURL is Biteship's API (https://biteship.com/en/docs/api/base_url).
const DefaultBaseURL = "https://api.biteship.com"

// DefaultTimeout bounds one lookup when no *http.Client is given — the whole request, body included.
const DefaultTimeout = 10 * time.Second

// Configuration is how an app's config carries Biteship: the key and, for a test or the e2e server, a fake base.
// The env tags line up with backend/pkgs/san_config, which fills nested structs, so it loads the same layered way as
// the rest of the config. ⚠ Never commit a key — the repo is public: set BITESHIP_API_KEY, or put it in a
// gitignored config file.
type Configuration struct {
	// APIKey is Biteship's key (`biteship_live.…` / `biteship_test.…`). Empty = no tracking: the caller holds no
	// client, and New with an empty key answers ErrNoAPIKey without sending anything.
	APIKey string `env:"BITESHIP_API_KEY" yaml:"api_key"`
	// BaseURL overrides DefaultBaseURL. Empty = the default.
	BaseURL string `env:"BITESHIP_BASE_URL" yaml:"base_url"`
}

// Client calls Biteship. It holds the key and an *http.Client, and nothing else — no cache, no state between calls —
// so one Client is safe to share between goroutines.
type Client struct {
	apiKey  string
	baseURL string
	http    *http.Client
}

// Option changes a Client as New builds it.
type Option func(*Client)

// WithBaseURL points the client at another server — a fake one in a test. A trailing slash is dropped; an empty
// URL keeps DefaultBaseURL.
func WithBaseURL(baseURL string) Option {
	return func(c *Client) {
		baseURL = strings.TrimRight(strings.TrimSpace(baseURL), "/")
		if baseURL != "" {
			c.baseURL = baseURL
		}
	}
}

// WithHTTPClient swaps the transport. Its own Timeout applies; nil keeps the default (DefaultTimeout).
func WithHTTPClient(httpClient *http.Client) Option {
	return func(c *Client) {
		if httpClient != nil {
			c.http = httpClient
		}
	}
}

// New makes a Client for apiKey. An empty key is allowed — every call then answers ErrNoAPIKey and sends nothing.
func New(apiKey string, opts ...Option) *Client {
	c := &Client{
		apiKey:  strings.TrimSpace(apiKey),
		baseURL: DefaultBaseURL,
		http:    &http.Client{Timeout: DefaultTimeout},
	}

	for _, opt := range opts {
		opt(c)
	}

	return c
}
