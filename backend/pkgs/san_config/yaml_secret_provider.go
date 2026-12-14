package san_config

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"strings"

	"gopkg.in/yaml.v3"
)

// YamlSecretProvider reads configuration from a YAML file.
//
// Keys absent from the document leave their fields untouched, which is exactly the layering
// contract in [ConfigProvider].
type YamlSecretProvider struct {
	Path string

	// Optional makes a MISSING file a no-op rather than an error. Use it for a local
	// override file that exists only on a developer's machine. A file that exists but is
	// malformed is always an error — that is a mistake, not an absence.
	Optional bool

	// Required are top-level keys the document must set itself. A file that leaves one out —
	// absent, or a key with no value — is an error naming the file and every key it lacks, and
	// dst is not written. For a file that must say everything on its own, where a key left to the
	// layer below would quietly be a wrong value (the stable build's config.yaml: without
	// database_url it would read the DEV database's default). A key set to an empty string IS set.
	Required []string
}

func NewYamlSecretProvider(path string) *YamlSecretProvider {
	return &YamlSecretProvider{Path: path}
}

// NewOptionalYamlSecretProvider tolerates the file not existing.
func NewOptionalYamlSecretProvider(path string) *YamlSecretProvider {
	return &YamlSecretProvider{Path: path, Optional: true}
}

// Unmarshal implements [ConfigProvider].
func (p *YamlSecretProvider) Unmarshal(dst any) error {
	raw, err := os.ReadFile(p.Path)
	if err != nil {
		if p.Optional && errors.Is(err, fs.ErrNotExist) {
			return nil
		}

		return fmt.Errorf("reading %s: %w", p.Path, err)
	}

	missing, err := missingKeys(raw, p.Required)
	if err != nil {
		return fmt.Errorf("parsing %s: %w", p.Path, err)
	}

	if len(missing) > 0 {
		return fmt.Errorf("%s does not set %s", p.Path, strings.Join(missing, ", "))
	}

	err = yaml.Unmarshal(raw, dst)
	if err != nil {
		return fmt.Errorf("parsing %s: %w", p.Path, err)
	}

	return nil
}

// missingKeys lists the required top-level keys the document does not set: absent, or present
// with no value (null). An empty document sets none of them.
func missingKeys(raw []byte, required []string) ([]string, error) {
	if len(required) == 0 {
		return nil, nil
	}

	var doc map[string]yaml.Node

	err := yaml.Unmarshal(raw, &doc)
	if err != nil {
		return nil, err
	}

	var missing []string

	for _, key := range required {
		node, found := doc[key]
		if !found || node.Tag == "!!null" {
			missing = append(missing, key)
		}
	}

	return missing, nil
}
