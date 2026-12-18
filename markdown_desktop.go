package main

import (
	"bytes"
	"encoding/hex"
	"fmt"
	"hash/fnv"
	"html"
	"net/url"
	"strings"
	"unicode"

	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/extension"
	"github.com/yuin/goldmark/parser"
	"github.com/yuin/goldmark/renderer"
	"github.com/yuin/goldmark/text"
	"github.com/yuin/goldmark/util"
)

type Heading struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	Line  int    `json:"line"`
	Level int    `json:"level"`
}

type RenderResult struct {
	HTML     string    `json:"html"`
	Headings []Heading `json:"headings"`
}

type markdownNodes struct {
	list    []Heading
	seen    map[string]bool
	pending map[string]string
	line    int
	lines   []int
}

func (m *markdownNodes) RegisterFuncs(r renderer.NodeRendererFuncRegisterer) {
	r.Register(ast.KindHeading, m.heading)
	r.Register(ast.KindImage, m.image)
	r.Register(ast.KindLink, m.link)
	r.Register(ast.KindAutoLink, m.autoLink)
	r.Register(ast.KindFencedCodeBlock, m.fence)
	r.Register(ast.KindRawHTML, safeInlineHTML)
	r.Register(kindMathInline, writeMath)
	r.Register(kindMathBlock, writeMath)
}

func safeInlineHTML(w util.BufWriter, source []byte, node ast.Node, entering bool) (ast.WalkStatus, error) {
	if entering {
		raw := node.(*ast.RawHTML)
		value := strings.ToLower(string(raw.Segments.Value(source)))
		switch value {
		case "<sup>", "</sup>", "<sub>", "</sub>", "<kbd>", "</kbd>", "<mark>", "</mark>":
			w.WriteString(value)
		}
	}
	return ast.WalkContinue, nil
}

func headingLabel(node ast.Node, source []byte) string {
	var words strings.Builder
	_ = ast.Walk(node, func(part ast.Node, entering bool) (ast.WalkStatus, error) {
		if entering {
			switch child := part.(type) {
			case *ast.Text:
				words.Write(child.Segment.Value(source))
				if child.SoftLineBreak() || child.HardLineBreak() {
					words.WriteByte(' ')
				}
			case *ast.String:
				words.Write(child.Value)
			}
		}
		return ast.WalkContinue, nil
	})
	return strings.TrimSpace(html.UnescapeString(words.String()))
}

func slug(label string) string {
	var b strings.Builder
	for _, char := range strings.ToLower(label) {
		switch {
		case unicode.IsLetter(char) || unicode.IsNumber(char) || unicode.IsMark(char) || char == '-' || char == '_':
			b.WriteRune(char)
		case unicode.IsSpace(char):
			b.WriteByte('-')
		}
	}
	if b.Len() == 0 {
		return "heading"
	}
	return b.String()
}

func (m *markdownNodes) heading(w util.BufWriter, source []byte, node ast.Node, entering bool) (ast.WalkStatus, error) {
	h := node.(*ast.Heading)
	if !entering {
		fmt.Fprintf(w, "</h%d>\n", h.Level)
		return ast.WalkContinue, nil
	}
	label := headingLabel(node, source)
	base := slug(label)
	id := base
	for i := 1; m.seen[id]; i++ {
		id = fmt.Sprintf("%s-%d", base, i)
	}
	m.seen[id] = true
	line := m.line
	if h.Lines().Len() > 0 {
		line = sourceLine(m.lines, h.Lines().At(0).Start)
	}
	m.list = append(m.list, Heading{ID: id, Label: label, Line: line, Level: h.Level})
	fmt.Fprintf(w, "<h%d id=%q data-line=%q>", h.Level, id, fmt.Sprint(line))
	return ast.WalkContinue, nil
}

func (m *markdownNodes) image(w util.BufWriter, source []byte, node ast.Node, entering bool) (ast.WalkStatus, error) {
	if !entering {
		return ast.WalkContinue, nil
	}
	img := node.(*ast.Image)
	alt := html.EscapeString(headingLabel(node, source))
	if path, ok := relativeImage(string(img.Destination)); ok {
		h := fnv.New64a()
		h.Write([]byte(path))
		key := hex.EncodeToString(h.Sum(nil))
		m.pending[key] = path
		fmt.Fprintf(w, "<img data-image=\"%s\" alt=\"%s\" decoding=\"async\">", key, alt)
	} else {
		fmt.Fprintf(w, "<span class=\"image-missing\">图片未加载：%s</span>", alt)
	}
	return ast.WalkSkipChildren, nil
}

func allowedLink(raw string) string {
	if externalURL(raw) {
		return raw
	}
	if strings.HasPrefix(raw, "#") {
		target, err := url.PathUnescape(raw[1:])
		if err == nil && target != "" {
			return "#" + target
		}
	}
	return ""
}

func writeLink(w util.BufWriter, raw string) {
	if raw = allowedLink(raw); raw != "" {
		fmt.Fprintf(w, "<a href=\"#\" data-link=\"%s\">", html.EscapeString(raw))
	} else {
		w.WriteString("<a>")
	}
}

func (m *markdownNodes) link(w util.BufWriter, _ []byte, node ast.Node, entering bool) (ast.WalkStatus, error) {
	if entering {
		writeLink(w, string(node.(*ast.Link).Destination))
	} else {
		w.WriteString("</a>")
	}
	return ast.WalkContinue, nil
}

func (m *markdownNodes) autoLink(w util.BufWriter, source []byte, node ast.Node, entering bool) (ast.WalkStatus, error) {
	if entering {
		link := node.(*ast.AutoLink)
		writeLink(w, string(link.URL(source)))
		w.WriteString(html.EscapeString(string(link.Label(source))))
		w.WriteString("</a>")
	}
	return ast.WalkContinue, nil
}

func (m *markdownNodes) fence(w util.BufWriter, source []byte, node ast.Node, entering bool) (ast.WalkStatus, error) {
	if !entering {
		return ast.WalkContinue, nil
	}
	code := node.(*ast.FencedCodeBlock)
	lang := strings.Fields(string(code.Language(source)))
	attribute := ""
	if len(lang) > 0 && strings.EqualFold(lang[0], "mermaid") {
		attribute = " class=\"language-mermaid\""
	}
	fmt.Fprintf(w, "<pre><code%s>", attribute)
	for i := 0; i < code.Lines().Len(); i++ {
		piece := code.Lines().At(i)
		w.WriteString(html.EscapeString(string(piece.Value(source))))
	}
	w.WriteString("</code></pre>\n")
	return ast.WalkContinue, nil
}

func sourceLine(lines []int, offset int) int {
	low, high := 0, len(lines)
	for low < high {
		mid := (low + high) / 2
		if lines[mid] <= offset {
			low = mid + 1
		} else {
			high = mid
		}
	}
	return low
}

func firstOffset(node ast.Node) int {
	if formula, ok := node.(*mathBlock); ok {
		return formula.start
	}
	if code, ok := node.(*ast.FencedCodeBlock); ok && code.Info != nil {
		return code.Info.Segment.Start
	}
	if node.Type() == ast.TypeBlock && node.Lines().Len() > 0 {
		return node.Lines().At(0).Start
	}
	for child := node.FirstChild(); child != nil; child = child.NextSibling() {
		if pos := firstOffset(child); pos >= 0 {
			return pos
		}
	}
	return -1
}

func renderMarkdown(markdown string) (RenderResult, map[string]string, error) {
	source := []byte(markdown)
	m := &markdownNodes{list: []Heading{}, seen: map[string]bool{}, pending: map[string]string{}, lines: []int{0}}
	for i, b := range source {
		if b == '\n' || (b == '\r' && (i+1 == len(source) || source[i+1] != '\n')) {
			m.lines = append(m.lines, i+1)
		}
	}
	md := goldmark.New(goldmark.WithExtensions(extension.GFM),
		goldmark.WithParserOptions(
			parser.WithBlockParsers(util.Prioritized(mathBlockParser{}, 600)),
			parser.WithInlineParsers(util.Prioritized(mathInlineParser{}, 300))),
		goldmark.WithRendererOptions(renderer.WithNodeRenderers(util.Prioritized(m, 100))))
	root := md.Parser().Parse(text.NewReader(source))
	var out bytes.Buffer
	m.line = 1
	for node := root.FirstChild(); node != nil; node = node.NextSibling() {
		if start := firstOffset(node); start >= 0 {
			m.line = sourceLine(m.lines, start)
		}
		class := "md-block"
		if node.Kind().String() == "Table" {
			class += " table-scroll"
		}
		fmt.Fprintf(&out, "<div class=\"%s\" data-line=\"%d\">", class, m.line)
		if err := md.Renderer().Render(&out, source, node); err != nil {
			return RenderResult{}, nil, err
		}
		out.WriteString("</div>\n")
	}
	return RenderResult{HTML: out.String(), Headings: m.list}, m.pending, nil
}
