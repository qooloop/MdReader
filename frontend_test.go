package main

import (
	"archive/zip"
	"bytes"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	assets "github.com/wailsapp/wails/v2/pkg/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
)

func TestEmbeddedFrontend(t *testing.T) {
	files, err := zip.NewReader(bytes.NewReader(frontend), int64(len(frontend)))
	if err != nil {
		t.Fatal(err)
	}
	handler, err := assets.NewAssetHandler(assetserver.Options{Assets: files, Middleware: contentPolicy}, nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		path   string
		status int
		body   string
	}{
		{"/", 200, `<script type="module" src="app.js">`},
		{"/app.js", 200, "RenderMarkdown"},
		{"/katex.css", 200, "KaTeX_Main-Regular.woff2"},
		{"/fonts/KaTeX_Main-Regular.woff2", 200, "wOF2"},
		{"/fonts/KaTeX_Main-Regular.woff", 404, ""},
		{"/fonts/KaTeX_Main-Regular.ttf", 404, ""},
	} {
		t.Run(tc.path, func(t *testing.T) {
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, tc.path, nil))
			if response.Code != tc.status || !strings.Contains(response.Body.String(), tc.body) {
				t.Fatalf("expected status %d and body containing %q, got status %d and %d bytes", tc.status, tc.body, response.Code, response.Body.Len())
			}
			if response.Header().Get("Content-Security-Policy") == "" {
				t.Fatal("missing content security policy")
			}
		})
	}
}
