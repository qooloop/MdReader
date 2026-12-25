package main

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestEncodingAndConflict(t *testing.T) {
	path := filepath.Join(t.TempDir(), "测试 文档.MARKDOWN")
	raw := []byte("\ufeff# 中文😀\r\n\r\n旧内容\r\n")
	if err := os.WriteFile(path, raw, 0600); err != nil {
		t.Fatal(err)
	}
	d, err := loadDocument(path, 42)
	if err != nil || d.Text != "# 中文😀\n\n旧内容\n" {
		t.Fatalf("load: %+v %v", d, err)
	}
	encoded, err := d.encode(strings.ReplaceAll(d.Text, "旧", "新"))
	expected := []byte("\ufeff# 中文😀\r\n\r\n新内容\r\n")
	if err != nil || !bytes.Equal(encoded, expected) {
		t.Fatalf("encoding: %q %v", encoded, err)
	}
	if err := saveBytes(path, encoded, d.original, true); err != nil {
		t.Fatal(err)
	}
	if err := saveBytes(path, raw, d.original, true); !errors.Is(err, errConflict) {
		t.Fatalf("external write was not detected: %v", err)
	}
	if actual, _ := os.ReadFile(path); !bytes.Equal(actual, expected) {
		t.Fatalf("original changed after conflict: %q", actual)
	}
}

func TestSaveMixedLineEndings(t *testing.T) {
	for _, tc := range []struct {
		name, raw, edited, expected string
	}{
		{"LF", "# 一\r\n\n二\n", "# 一\n\n修改\n", "# 一\n\n修改\n"},
		{"CRLF", "\ufeff# 一\r\n\r\n二\n", "# 一\n\n修改\n", "\ufeff# 一\r\n\r\n修改\r\n"},
		{"CR", "# 一\r二\r三\n", "# 一\n修改\n三\n", "# 一\r修改\r三\r"},
		{"tie", "# 一\r\n二\r三", "# 一\n修改\n三", "# 一\n修改\n三"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "混合换行.md")
			if err := os.WriteFile(path, []byte(tc.raw), 0600); err != nil {
				t.Fatal(err)
			}
			app := &App{docs: make(map[uint64]*documentSession)}
			app.enqueue([]string{path}, "")
			opened := app.OpenIncoming()
			if opened == nil || opened.Document == nil || opened.Document.Format != "UTF-8 · 混合换行" {
				t.Fatalf("mixed line endings not identified: %+v", opened)
			}
			doc := opened.Document
			if _, err := app.SaveDocument(doc.ID, doc.Text, false); err != nil {
				t.Fatal(err)
			}
			if actual, err := os.ReadFile(path); err != nil || string(actual) != tc.raw {
				t.Fatalf("unchanged save rewrote the file: %q, %v", actual, err)
			}
			if copyData, err := doc.encode(doc.Text); err != nil || strings.TrimPrefix(string(copyData), "\ufeff") != strings.ReplaceAll(doc.Text, "\n", doc.newline) {
				t.Fatalf("encoding an unedited copy failed: %q, %v", copyData, err)
			}
			result, err := app.SaveDocument(doc.ID, tc.edited, false)
			if err != nil || result.Document == nil || result.Document.Format == doc.Format {
				t.Fatalf("saving mixed line endings failed: %+v, %v", result, err)
			}
			if actual, err := os.ReadFile(path); err != nil || string(actual) != tc.expected {
				t.Fatalf("saved bytes: %q, want %q, error %v", actual, tc.expected, err)
			}
			reopened, err := loadDocument(path, doc.ID)
			if err != nil || result.Document.Format != reopened.Format || reopened.Text != tc.edited {
				t.Fatalf("saved format or content did not match on reopen: %+v, %v", reopened, err)
			}
			if _, err := app.SaveDocument(doc.ID, tc.edited+"再修改", false); err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestInvalidEncoding(t *testing.T) {
	path := filepath.Join(t.TempDir(), "file.md")
	if err := os.WriteFile(path, []byte{0xff, 0xfe, 0x00}, 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := loadDocument(path, 1); err == nil {
		t.Fatal("unsupported encoding accepted")
	}
}

func TestImageAndExternalLinkPolicy(t *testing.T) {
	for _, unsafe := range []string{"https://example.com/a.png", "//remote/a.png", "/outside/a.png", "C:/a.png", "../a.png", "folder/%2e%2e/a.png", "pic.svg", "image.png:alternate"} {
		if _, allowed := relativeImage(unsafe); allowed {
			t.Errorf("image accepted unexpectedly: %s", unsafe)
		}
	}
	if path, ok := relativeImage("assets/%E5%9B%BE.png"); !ok || path != filepath.Join("assets", "图.png") {
		t.Fatalf("image path: %q %v", path, ok)
	}
	for _, target := range []string{"javascript:void(0)", "file:///C:/info", "https://user@host.test/", "http:example.com", "https://host.test\\test"} {
		if externalURL(target) {
			t.Errorf("link accepted unexpectedly: %s", target)
		}
	}
	if !externalURL("https://typora.io/") {
		t.Fatal("ordinary HTTPS link rejected")
	}
}

func TestDocumentSessionsOpenDeduplicateAndSaveIndependently(t *testing.T) {
	dir := t.TempDir()
	one := filepath.Join(dir, "一.md")
	two := filepath.Join(dir, "二.MARKDOWN")
	for _, path := range []string{one, two} {
		if err := os.WriteFile(path, []byte("原文"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	app := &App{docs: make(map[uint64]*documentSession)}
	if count := app.enqueue([]string{one, filepath.Join(dir, "缺失.md"), two, one, "非文档.txt"}, dir); count != 4 {
		t.Fatalf("queued %d Markdown paths", count)
	}
	first := app.OpenIncoming().Document
	if failure := app.OpenIncoming(); failure.Error == "" {
		t.Fatal("missing document should be reported")
	}
	second := app.OpenIncoming().Document
	duplicate := app.OpenIncoming().Document
	if first.ID == second.ID || first.ID != duplicate.ID || app.OpenIncoming() != nil {
		t.Fatal("document sessions did not deduplicate")
	}
	if _, err := app.SaveDocument(first.ID, "只改第一份", false); err != nil {
		t.Fatal(err)
	}
	if buf, _ := os.ReadFile(two); string(buf) != "原文" {
		t.Fatal("save affected the second document")
	}
	app.CloseDocuments([]uint64{first.ID})
	if _, err := app.SaveDocument(first.ID, "已关闭", false); err == nil {
		t.Fatal("closed document was still writable")
	}
	if _, err := app.SaveDocument(second.ID, "仍然打开", false); err != nil {
		t.Fatal(err)
	}
}
