package main

import (
	"bytes"
	"html"
	"strings"

	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/parser"
	"github.com/yuin/goldmark/text"
	"github.com/yuin/goldmark/util"
)

var kindMathInline = ast.NewNodeKind("MathInline")
var kindMathBlock = ast.NewNodeKind("MathBlock")

type mathInline struct {
	ast.BaseInline
	content []byte
	display bool
}

func (n *mathInline) Kind() ast.NodeKind            { return kindMathInline }
func (n *mathInline) Dump(source []byte, level int) { ast.DumpHelper(n, source, level, nil, nil) }

type mathBlock struct {
	ast.BaseBlock
	start  int
	closed bool
}

func (n *mathBlock) Kind() ast.NodeKind            { return kindMathBlock }
func (n *mathBlock) Dump(source []byte, level int) { ast.DumpHelper(n, source, level, nil, nil) }
func (n *mathBlock) IsRaw() bool                   { return true }

type mathInlineParser struct{}

func (mathInlineParser) Trigger() []byte { return []byte{'$'} }
func (mathInlineParser) Parse(_ ast.Node, reader text.Reader, _ parser.Context) ast.Node {
	line, segment := reader.PeekLine()
	line = bytes.TrimRight(line, "\r\n")
	open := 1
	if bytes.HasPrefix(line, []byte("$$")) {
		open++
	}
	if len(line) <= open || util.IsSpace(line[open]) ||
		(segment.Start > 0 && reader.Source()[segment.Start-1] == '$') || line[open] == '$' {
		return nil
	}
	for i := open; i < len(line); i++ {
		if line[i] == '\\' {
			i++
			continue
		}
		if line[i] != '$' {
			continue
		}
		end := i + 1
		for end < len(line) && line[end] == '$' {
			end++
		}
		if end-i == open && i > open && !util.IsSpace(line[i-1]) &&
			(open != 1 || end == len(line) || !util.IsNumeric(line[end])) {
			reader.Advance(end)
			return &mathInline{content: line[open:i], display: open == 2}
		}
		i = end - 1
	}
	return nil
}

type mathBlockParser struct{}

func (mathBlockParser) Trigger() []byte { return []byte{'$'} }
func (mathBlockParser) Open(_ ast.Node, reader text.Reader, context parser.Context) (ast.Node, parser.State) {
	line, seg := reader.PeekLine()
	if !bytes.Equal(bytes.TrimSpace(line), []byte("$$")) {
		return nil, parser.NoChildren
	}
	return &mathBlock{start: seg.Start + context.BlockIndent()}, parser.NoChildren
}

func (mathBlockParser) Continue(node ast.Node, reader text.Reader, _ parser.Context) parser.State {
	line, seg := reader.PeekLine()
	if bytes.Equal(bytes.TrimSpace(line), []byte("$$")) {
		node.(*mathBlock).closed = true
		reader.AdvanceToEOL()
		return parser.Close
	}
	node.Lines().Append(seg)
	reader.AdvanceToEOL()
	return parser.Continue | parser.NoChildren
}

func (mathBlockParser) Close(ast.Node, text.Reader, parser.Context) {}
func (mathBlockParser) CanInterruptParagraph() bool                 { return true }
func (mathBlockParser) CanAcceptIndentedLine() bool                 { return false }

func writeMath(w util.BufWriter, source []byte, node ast.Node, entering bool) (ast.WalkStatus, error) {
	if !entering {
		return ast.WalkContinue, nil
	}
	switch n := node.(type) {
	case *mathInline:
		if n.display {
			w.WriteString("<span data-math=\"block\">" + html.EscapeString(string(n.content)) + "</span>")
		} else {
			w.WriteString("<span data-math=\"inline\">" + html.EscapeString(string(n.content)) + "</span>")
		}
	case *mathBlock:
		var latex strings.Builder
		for i := 0; i < n.Lines().Len(); i++ {
			segment := n.Lines().At(i)
			latex.Write(segment.Value(source))
		}
		if n.closed {
			w.WriteString("<div data-math=\"block\">" + html.EscapeString(latex.String()) + "</div>\n")
		} else {
			w.WriteString("<pre>$$\n" + html.EscapeString(latex.String()) + "</pre>\n")
		}
	}
	return ast.WalkContinue, nil
}
