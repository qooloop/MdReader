package main

import (
	"encoding/json"
	"maps"
	"slices"
	"strings"
	"testing"
)

func TestPreviewEditsMatchFullParse(t *testing.T) {
	for _, tc := range []struct {
		name, source string
		edit         previewEdit
		incremental  bool
	}{
		{"paragraph with UTF-16 offsets", "# 标题😀\n\n编辑😀这段\n\n结束\n", previewEdit{From: 12, To: 14, Insert: "🌿"}, true},
		{"last paragraph with a hard break marker", "开头\n\n末尾  \n", previewEdit{From: 5, To: 6, Insert: "段"}, true},
		{"heading inserted with a line shift", "# 上\n\n正文\n\n## 下\n\n尾段\n", previewEdit{From: 5, To: 5, Insert: "## 新\n\n"}, false},
		{"changing a global reference", "[链接][ref]\n\n[ref]: https://old.example/\n", previewEdit{From: 24, To: 27, Insert: "new"}, false},
		{"remove paragraph boundary", "前文\n\n第二段\n\n后文", previewEdit{From: 7, To: 9, Insert: ""}, false},
		{"modify a list", "- 第一项\n- 第二项\n", previewEdit{From: 8, To: 9, Insert: "另"}, false},
		{"modify a fenced block", "~~~\n\n内容\n\n~~~\n", previewEdit{From: 5, To: 6, Insert: "新"}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			app := &App{docs: make(map[uint64]*documentSession)}
			doc := app.NewDocument()
			first, err := app.RenderMarkdown(doc.ID, 1, PreviewRequest{Text: &tc.source})
			if err != nil || !first.Reset {
				t.Fatalf("initial preview: %+v, %v", first, err)
			}
			source, offset, ok, err := applyPreviewChanges(tc.source, []previewEdit{tc.edit})
			if err != nil || !ok {
				t.Fatalf("applying edits: %v, %v", ok, err)
			}
			_, _, incremental, err := app.preview.paragraphEdit(source, offset, tc.edit)
			if err != nil || incremental != tc.incremental {
				t.Fatalf("incremental path: %v, %v", incremental, err)
			}
			patch, err := app.RenderMarkdown(doc.ID, 2, PreviewRequest{Base: 1, Changes: []previewEdit{tc.edit}})
			if err != nil || patch.Retry || patch.Reset {
				t.Fatalf("preview patch: %+v, %v", patch, err)
			}
			if tc.name == "heading inserted with a line shift" && (patch.Shift != 2 || patch.Remove != 0 || len(patch.Blocks) != 1) {
				t.Fatalf("unchanged suffix was resent: %+v", patch)
			}
			blocks := slices.Replace(slices.Clone(first.Blocks), patch.From, patch.From+patch.Remove, patch.Blocks...)
			for i := patch.From + len(patch.Blocks); i < len(blocks); i++ {
				blocks[i].Line += patch.Shift
			}
			headings := first.Headings
			if patch.Headings != nil {
				headings = patch.Headings
			}
			full, err := parseMarkdown(source)
			if err != nil || !slices.Equal(blocks, full.blocks) || !slices.Equal(*headings, full.headings) ||
				!maps.Equal(app.preview.images, full.images) {
				t.Fatalf("patch does not match a full parse: %+v, %+v, %v", blocks, full, err)
			}
		})
	}
}

func TestPreviewSnapshotResync(t *testing.T) {
	app := &App{docs: make(map[uint64]*documentSession)}
	doc := app.NewDocument()
	source := "😀开头\n"
	first, err := app.RenderMarkdown(doc.ID, 1, PreviewRequest{Text: &source})
	if err != nil || !first.Reset {
		t.Fatalf("initial preview: %+v, %v", first, err)
	}
	reply, err := app.RenderMarkdown(doc.ID, 2, PreviewRequest{Base: 1, Changes: []previewEdit{{From: 1, To: 2, Insert: "X"}}})
	if err != nil || !reply.Retry || app.preview.revision != 1 {
		t.Fatalf("surrogate split should request a new snapshot: %+v, %v", reply, err)
	}
	other := app.NewDocument()
	if _, err := app.RenderMarkdown(other.ID, 3, PreviewRequest{}); err != nil {
		t.Fatal(err)
	}
	reply, err = app.RenderMarkdown(doc.ID, 4, PreviewRequest{Base: 1})
	if err != nil || !reply.Retry {
		t.Fatalf("evicted backend snapshot should request resync: %+v, %v", reply, err)
	}
	reply, err = app.RenderMarkdown(doc.ID, 4, PreviewRequest{Text: &source})
	if err != nil || !reply.Reset || reply.Blocks[0].HTML != first.Blocks[0].HTML {
		t.Fatalf("full resync did not recover the preview: %+v, %v", reply, err)
	}
	app.CloseDocuments([]uint64{doc.ID})
	if app.preview.id != 0 {
		t.Fatal("closed document preview retained in memory")
	}
}

func BenchmarkPreview(b *testing.B) {
	const paragraph = "A standalone paragraph with enough text for the local preview benchmark.\n\n"
	source := strings.Repeat(paragraph, 10000)
	for _, mode := range []string{"Full", "SingleParagraph"} {
		b.Run(mode, func(b *testing.B) {
			app := &App{docs: make(map[uint64]*documentSession)}
			doc := app.NewDocument()
			if _, err := app.RenderMarkdown(doc.ID, 1, PreviewRequest{Text: &source}); err != nil {
				b.Fatal(err)
			}
			for b.Loop() {
				next := app.preview.revision + 1
				request := PreviewRequest{Text: &source}
				if mode == "SingleParagraph" {
					insert := "X"
					if next%2 == 0 {
						insert = "Y"
					}
					offset := len(paragraph)*5000 + 3
					request = PreviewRequest{Base: next - 1, Changes: []previewEdit{{From: offset, To: offset + 1, Insert: insert}}}
				}
				reply, err := app.RenderMarkdown(doc.ID, next, request)
				if err != nil || reply.Retry {
					b.Fatal(reply.Retry, err)
				}
				payload, err := json.Marshal(reply)
				if err != nil {
					b.Fatal(err)
				}
				b.ReportMetric(float64(len(payload)), "reply-B")
			}
		})
	}
}
