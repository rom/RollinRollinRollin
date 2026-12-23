// Package web embeds the browser client.
package web

import "embed"

// Files holds static/: index.html, css, js, vendored Three.js, characters.
//
//go:embed static
var Files embed.FS
