//go:build !stable

package stable

import "io/fs"

// builtScreens is nil in every build without the stable tag: the dev server serves no screens (Vite serves them on
// :5174), and Mount mounts nothing.
func builtScreens() fs.FS {
	return nil
}
