package main

import (
	"context"
	"crypto/sha256"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type updateTransport func(*http.Request) (*http.Response, error)

func (transport updateTransport) RoundTrip(request *http.Request) (*http.Response, error) {
	return transport(request)
}

func TestLatestUpdate(t *testing.T) {
	if _, valid := versionParts(applicationVersion()); !valid {
		t.Fatalf("invalid application version: %q", applicationVersion())
	}
	for _, test := range []struct {
		name, tag, state, asset string
		status                  int
		prerelease              bool
	}{
		{name: "version order", tag: "v0.10.0", state: "available", asset: setupName, status: 200},
		{name: "portable", tag: "v0.3.0", state: "available", asset: portableName, status: 200},
		{name: "equal", tag: "0.2.0", state: "current", asset: setupName, status: 200},
		{name: "older", tag: "v0.1.8", state: "current", asset: setupName, status: 200},
		{name: "missing asset", tag: "v0.2.1", state: "missing", status: 200},
		{name: "prerelease", tag: "v0.2.1-beta", state: "unpublished", status: 200, prerelease: true},
		{name: "no releases", state: "unpublished", status: 404},
	} {
		t.Run(test.name, func(t *testing.T) {
			client := &http.Client{Transport: updateTransport(func(req *http.Request) (*http.Response, error) {
				if req.URL.String() != releaseAPI || req.Header.Get("Accept") != "application/vnd.github+json" {
					t.Fatal("unexpected release request")
				}
				body := fmt.Sprintf(`{"tag_name":%q,"prerelease":%t,"assets":[{"name":%q,"size":20,"digest":"sha256:%064x","browser_download_url":%q}]}`,
					test.tag, test.prerelease, test.asset, 0, releasePage+"/download/"+test.tag+"/"+test.asset)
				return &http.Response{StatusCode: test.status, Body: io.NopCloser(strings.NewReader(body))}, nil
			})}
			name := setupName
			if test.asset == portableName {
				name = portableName
			}
			info, asset, err := latestUpdate(client, "0.2.0", name)
			if err != nil || info.State != test.state {
				t.Fatalf("latestUpdate: %+v, %v", info, err)
			}
			if test.state == "available" && (asset.Name != test.asset || info.Size != 20) {
				t.Fatalf("wrong asset: %+v", asset)
			}
		})
	}
}

func TestDownloadReleaseIntegrity(t *testing.T) {
	const payload = "MdReader test asset"
	for _, test := range []struct {
		name, body string
		ready      bool
	}{
		{"complete", payload, true},
		{"partial", payload[:5], false},
		{"corrupt", strings.ToUpper(payload), false},
		{"extra data", payload + "!", false},
	} {
		t.Run(test.name, func(t *testing.T) {
			asset := releaseAsset{Size: int64(len(payload)), Digest: fmt.Sprintf("sha256:%x", sha256.Sum256([]byte(payload))), URL: "https://github.com/example"}
			client := &http.Client{Transport: updateTransport(func(*http.Request) (*http.Response, error) {
				return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(test.body)), ContentLength: -1}, nil
			})}
			path := filepath.Join(t.TempDir(), "update.part")
			var received int64
			err := downloadRelease(context.Background(), client, asset, path, func(n int64) { received = n })
			if (err == nil) != test.ready {
				t.Fatalf("unexpected validation result: %v", err)
			}
			if test.ready {
				data, err := os.ReadFile(path)
				if err != nil || string(data) != payload || received != asset.Size {
					t.Fatalf("download result: %q, %d, %v", data, received, err)
				}
			}
		})
	}
}
