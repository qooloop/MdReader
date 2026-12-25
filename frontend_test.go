package main

import (
	"archive/zip"
	"bytes"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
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

func TestDocumentImageResponse(t *testing.T) {
	dir := t.TempDir()
	png, err := os.ReadFile("build/appicon.png")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "图.png"), png, 0600); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "文件.md")
	if err := os.WriteFile(path, []byte("![本地图](%E5%9B%BE.png)"), 0600); err != nil {
		t.Fatal(err)
	}
	app := &App{docs: make(map[uint64]*documentSession)}
	app.enqueue([]string{path}, "")
	doc := app.OpenIncoming().Document
	if _, err := app.RenderMarkdown(doc.ID, 1, PreviewRequest{}); err != nil {
		t.Fatal(err)
	}
	var key string
	for key = range app.preview.images {
		break
	}
	request := httptest.NewRequest(http.MethodGet, documentImagePrefix+"1/0/"+key, nil)
	response := httptest.NewRecorder()
	contentPolicy(http.HandlerFunc(app.serveDocumentImage)).ServeHTTP(response, request)
	if response.Code != http.StatusOK || response.Header().Get("Content-Type") != "image/png" ||
		!bytes.Equal(response.Body.Bytes(), png) {
		t.Fatalf("original binary image not served: %d %s", response.Code, response.Header())
	}
	if _, err := app.Reload(doc.ID); err != nil {
		t.Fatal(err)
	}
	response = httptest.NewRecorder()
	app.serveDocumentImage(response, request)
	if response.Code != http.StatusNotFound {
		t.Fatalf("image URL remained valid after reload: %d", response.Code)
	}
}
