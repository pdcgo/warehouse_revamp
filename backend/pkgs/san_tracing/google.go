package san_tracing

import (
	"context"
	"errors"
	"fmt"
	"net/url"

	"golang.org/x/oauth2/google"
	"google.golang.org/grpc/credentials"
	"google.golang.org/grpc/credentials/oauth"
)

// Deployed, spans go to Google Cloud Trace (a-trace-runs-from-the-click-to-the-listener): the SAME OTLP exporter, at
// Google's own OTLP endpoint (the Telemetry API), proving itself with the service's own credentials — on Cloud Run
// the service account the revision runs as, read from the metadata server. Never a key file in the repository.

// CredentialsGoogle is the `tracing.credentials` value that signs every export with Google's Application Default
// Credentials: on Cloud Run the revision's own service account (the metadata server); on a laptop the account
// `gcloud auth application-default login` stored, or the file GOOGLE_APPLICATION_CREDENTIALS names.
const CredentialsGoogle = "google"

// GoogleTelemetryEndpoint is Google Cloud Trace's OTLP endpoint — gRPC over TLS on 443, what `san deploy` sets.
const GoogleTelemetryEndpoint = "https://telemetry.googleapis.com"

// GoogleTraceScope is the narrowest OAuth scope Google's endpoint accepts for writing spans.
const GoogleTraceScope = "https://www.googleapis.com/auth/trace.append"

// googleTelemetryHost is GoogleTelemetryEndpoint's host: an endpoint there without Google credentials is refused at
// start, since every export would come back Unauthenticated.
const googleTelemetryHost = "telemetry.googleapis.com"

// projectIDAttribute is the resource attribute Google's endpoint files spans under — it refuses spans without it.
const projectIDAttribute = "gcp.project_id"

var (
	errCredentials      = errors.New(`tracing.credentials must be empty (no credentials: the local Jaeger) or "google"`)
	errCredentialsHTTPS = errors.New(`tracing.credentials "google" needs an https:// tracing.otlp_endpoint — ` +
		"the token never travels in plain text")
	errGoogleEndpoint = errors.New(`Google's OTLP endpoint needs tracing.credentials "google" (env OTLP_CREDENTIALS) — ` +
		"without it every export is refused")
	errProjectID = errors.New(`tracing.credentials "google" files spans under a project, and none is known — set ` +
		"tracing.project_id (env TRACE_PROJECT_ID)")
)

// checkCredentials refuses, at start, a credentials setting the exporter could only fail with later, span by span.
func checkCredentials(cfg Configuration) error {
	endpoint, err := url.Parse(cfg.OtlpEndpoint)
	if err != nil {
		return fmt.Errorf("%w — %q: %w", errEndpoint, cfg.OtlpEndpoint, err)
	}

	switch cfg.Credentials {
	case "":
		if endpoint.Hostname() == googleTelemetryHost {
			return errGoogleEndpoint
		}

		return nil
	case CredentialsGoogle:
		if endpoint.Scheme != "https" {
			return fmt.Errorf("%w — it is %q", errCredentialsHTTPS, cfg.OtlpEndpoint)
		}

		return nil
	default:
		return fmt.Errorf("%w — it is %q", errCredentials, cfg.Credentials)
	}
}

// googleCredentials finds the Application Default Credentials and the project the spans are filed under:
// tracing.project_id when set (the deploy sets it), else the credentials' own project. The token itself is fetched
// lazily, on the first export, and renewed before it expires — a token Google refuses fails that export (logged,
// its spans dropped), never a request.
func googleCredentials(ctx context.Context, projectID string) (credentials.PerRPCCredentials, string, error) {
	found, err := google.FindDefaultCredentials(ctx, GoogleTraceScope)
	if err != nil {
		return nil, "", fmt.Errorf(`tracing.credentials "google": no Application Default Credentials: %w`, err)
	}

	if projectID == "" {
		projectID = found.ProjectID
	}

	if projectID == "" {
		return nil, "", errProjectID
	}

	return oauth.TokenSource{TokenSource: found.TokenSource}, projectID, nil
}
