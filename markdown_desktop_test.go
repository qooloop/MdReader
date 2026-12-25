package main

import (
	"strings"
	"testing"
)

func TestMarkdownHeadingsAndPolicy(t *testing.T) {
	source := "目录😀\r\n=====\r\n\r\n### 同一标题\r\n\r\n~~~text\r\n# 假标题\r\n~~~\r\n\r\n### 同一标题\r\n\r\n~~~mermaid sample\r\nflowchart LR\r\nA-->B\r\n~~~\r\n\r\n" +
		"![允许](assets/a.png) ![外部](https://example.com/image.png) <script>alert(1)</script> [网页](https://example.com/)\r\n\r\n- [x] 勾选\r\n\r\n| a | b |\r\n| --- | --- |\r\n| c | d |\r\n"
	result, err := parseMarkdown(source)
	if err != nil {
		t.Fatal(err)
	}
	if len(result.headings) != 3 || result.headings[0].Line != 1 || result.headings[1].Line != 4 ||
		result.headings[2].Line != 10 || result.headings[1].ID == result.headings[2].ID {
		t.Fatalf("heading map: %+v", result.headings)
	}
	content := previewHTML(result)
	for _, want := range []string{`class="language-mermaid"`, "flowchart LR", "<table>", `type="checkbox"`, `data-link="https://example.com/"`} {
		if !strings.Contains(content, want) {
			t.Errorf("missing %q in output", want)
		}
	}
	if !result.blocks[len(result.blocks)-1].Table {
		t.Fatal("missing scrollable table block")
	}
	if len(result.images) != 1 || strings.Contains(content, "<script>") || strings.Contains(content, "https://example.com/image.png") {
		t.Fatalf("unexpected content: refs=%v %s", result.images, content)
	}
}

func TestSafeInlineTagsAndMath(t *testing.T) {
	source := "x<sup>2</sup> <kbd>F2</kbd> <mark>提示</mark> <sub id=x>3</sub>\n\n" +
		"行内 $\\frac{1}{2}$ 和 `$a$`，价格 $5 and $10。\n\n$$\n\\frac{1}{2}mv^2\n$$\n"
	result, err := parseMarkdown(source)
	if err != nil {
		t.Fatal(err)
	}
	content := previewHTML(result)
	for _, expected := range []string{"<sup>2</sup>", "<kbd>F2</kbd>", "<mark>提示</mark>", `data-math="inline">\frac{1}{2}`, `data-math="block">\frac{1}{2}mv^2`, "<code>$a$</code>", "$5 and $10"} {
		if !strings.Contains(content, expected) {
			t.Errorf("missing %q in %s", expected, content)
		}
	}
	if strings.Contains(content, "id=x") {
		t.Fatal("arbitrary raw HTML attribute rendered")
	}
}

func previewHTML(result markdownPreview) string {
	var out strings.Builder
	for _, block := range result.blocks {
		out.WriteString(block.HTML)
	}
	return out.String()
}
