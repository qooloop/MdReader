package main

import (
	"errors"
	"slices"
	"sort"
	"strings"
	"unicode/utf8"
)

type previewEdit struct {
	From   int    `json:"from"`
	To     int    `json:"to"`
	Insert string `json:"insert"`
}

type PreviewRequest struct {
	Base    uint64        `json:"base"`
	Text    *string       `json:"text,omitempty"`
	Changes []previewEdit `json:"changes,omitempty"`
}

type PreviewReply struct {
	Retry        bool           `json:"retry,omitempty"`
	Reset        bool           `json:"reset,omitempty"`
	From         int            `json:"from"`
	Remove       int            `json:"remove"`
	Shift        int            `json:"shift,omitempty"`
	Blocks       []previewBlock `json:"blocks"`
	Headings     *[]Heading     `json:"headings,omitempty"`
	ImageVersion uint64         `json:"imageVersion"`
}

type previewSnapshot struct {
	id, revision, imageVersion uint64
	source                     string
	markdownPreview
}

var errPreviewSize = errors.New("文档超过 16 MB，无法预览。")

// CodeMirror offsets count UTF-16 code units. An offset inside a surrogate
// pair is rejected so the client can resync with a complete snapshot.
func byteOffset(source string, units int) (int, bool) {
	if units < 0 {
		return 0, false
	}
	for offset, r := range source {
		if units == 0 {
			return offset, true
		}
		units--
		if r > 0xffff {
			units--
		}
		if units < 0 {
			return 0, false
		}
	}
	return len(source), units == 0
}

func applyPreviewChanges(source string, changes []previewEdit) (string, int, bool, error) {
	if len(changes) == 0 {
		return source, 0, true, nil
	}
	var result strings.Builder
	var previousOffset, previousUnit, firstOffset int
	size := len(source)
	for i, change := range changes {
		if change.From < previousUnit || change.To < change.From || !utf8.ValidString(change.Insert) {
			return "", 0, false, nil
		}
		skip, ok := byteOffset(source[previousOffset:], change.From-previousUnit)
		if !ok {
			return "", 0, false, nil
		}
		from := previousOffset + skip
		removed, ok := byteOffset(source[from:], change.To-change.From)
		if !ok {
			return "", 0, false, nil
		}
		size += len(change.Insert) - removed
		if size > 2*maxDocumentSize {
			return "", 0, false, errPreviewSize
		}
		if i == 0 {
			firstOffset = from
			result.Grow(min(maxDocumentSize, size))
		}
		result.WriteString(source[previousOffset:from])
		result.WriteString(change.Insert)
		previousOffset, previousUnit = from+removed, change.To
	}
	if size > maxDocumentSize {
		return "", 0, false, errPreviewSize
	}
	result.WriteString(source[previousOffset:])
	return result.String(), firstOffset, true, nil
}

func samePreviewBlock(a, b previewBlock) bool {
	return a.Line == b.Line && a.Table == b.Table && a.HTML == b.HTML
}

func previewDiff(old, next markdownPreview) PreviewReply {
	first := 0
	for first < len(old.blocks) && first < len(next.blocks) && samePreviewBlock(old.blocks[first], next.blocks[first]) {
		first++
	}
	oldEnd, newEnd := len(old.blocks), len(next.blocks)
	shift := 0
	if oldEnd > first && newEnd > first {
		shift = next.blocks[newEnd-1].Line - old.blocks[oldEnd-1].Line
	}
	for oldEnd > first && newEnd > first {
		block := old.blocks[oldEnd-1]
		block.Line += shift
		if !samePreviewBlock(block, next.blocks[newEnd-1]) {
			break
		}
		oldEnd--
		newEnd--
	}
	reply := PreviewReply{From: first, Remove: oldEnd - first, Blocks: slices.Clone(next.blocks[first:newEnd])}
	if newEnd != len(next.blocks) {
		reply.Shift = shift
	}
	if !slices.Equal(old.headings, next.headings) {
		reply.Headings = &next.headings
	}
	return reply
}

// A standalone, top-level one-line paragraph bounded by blank lines can be
// parsed in isolation if it cannot define or consume document-wide references.
// Keep using the full Goldmark parser for structural or multiline changes.
func (p *previewSnapshot) paragraphEdit(source string, offset int, change previewEdit) (int, previewBlock, bool, error) {
	if strings.ContainsAny(change.Insert, "\r\n") {
		return 0, previewBlock{}, false, nil
	}
	start := strings.LastIndexByte(p.source[:offset], '\n') + 1
	if start > 1 && p.source[start-2] != '\n' {
		return 0, previewBlock{}, false, nil
	}
	end := strings.IndexByte(p.source[offset:], '\n')
	if end < 0 {
		end = len(p.source)
	} else {
		end += offset
		if end+1 < len(p.source) && p.source[end+1] != '\n' {
			return 0, previewBlock{}, false, nil
		}
	}
	old := p.source[start:end]
	to := end + len(source) - len(p.source)
	if to < start || to > len(source) {
		return 0, previewBlock{}, false, nil
	}
	line := source[start:to]
	if strings.ContainsAny(old, "[]\r") || strings.ContainsAny(line, "[]\r\n") {
		return 0, previewBlock{}, false, nil
	}
	number := strings.Count(p.source[:start], "\n") + 1
	index := sort.Search(len(p.blocks), func(i int) bool { return p.blocks[i].Line >= number })
	if index == len(p.blocks) || p.blocks[index].Line != number || !p.blocks[index].paragraph {
		return 0, previewBlock{}, false, nil
	}
	// Removing a newline can move the edit outside the original paragraph
	// even if the resulting substring still looks like ordinary prose.
	removed, ok := byteOffset(p.source[offset:end], change.To-change.From)
	if !ok || offset+removed > end {
		return 0, previewBlock{}, false, nil
	}
	fragment, err := parseMarkdown(source[start : to+min(1, len(source)-to)])
	if err != nil || len(fragment.blocks) != 1 || !fragment.blocks[0].paragraph {
		return 0, previewBlock{}, false, err
	}
	block := fragment.blocks[0]
	block.Line = number
	return index, block, true, nil
}

func (a *App) RenderMarkdown(id, revision uint64, request PreviewRequest) (PreviewReply, error) {
	a.previewMu.Lock()
	defer a.previewMu.Unlock()

	a.mu.Lock()
	session := a.docs[id]
	if session == nil {
		a.mu.Unlock()
		return PreviewReply{}, errors.New("此文档已关闭。")
	}
	document, version := session.doc, session.imageVersion
	a.mu.Unlock()

	previous := &a.preview
	matches := request.Base != 0 && previous.id == id &&
		previous.revision == request.Base && previous.imageVersion == version
	var source string
	var offset int
	switch {
	case request.Text != nil:
		source = *request.Text
	case matches:
		var ok bool
		var err error
		source, offset, ok, err = applyPreviewChanges(previous.source, request.Changes)
		if err != nil || !ok {
			return PreviewReply{Retry: !ok && err == nil}, err
		}
	case request.Base != 0:
		return PreviewReply{Retry: true}, nil
	default:
		source = document.Text
	}
	if len(source) > maxDocumentSize {
		return PreviewReply{}, errPreviewSize
	}

	reply := PreviewReply{ImageVersion: version}
	next := previous.markdownPreview
	index := -1
	var block previewBlock
	if matches && request.Text == nil && len(request.Changes) == 1 {
		var ok bool
		var err error
		index, block, ok, err = previous.paragraphEdit(source, offset, request.Changes[0])
		if err != nil {
			return PreviewReply{}, err
		}
		if !ok {
			index = -1
		}
	}
	switch {
	case index >= 0:
		reply.From = index
		if !samePreviewBlock(previous.blocks[index], block) {
			reply.Remove, reply.Blocks = 1, []previewBlock{block}
		}
	case matches && source == previous.source:
		// No reparse is needed after edits that cancel out.
	default:
		var err error
		next, err = parseMarkdown(source)
		if err != nil {
			return PreviewReply{}, err
		}
		if matches {
			reply = previewDiff(previous.markdownPreview, next)
		} else {
			// Wails encodes the reply after this method returns.
			reply = PreviewReply{Reset: true, Blocks: slices.Clone(next.blocks), Headings: &next.headings}
		}
		reply.ImageVersion = version
	}

	a.mu.Lock()
	defer a.mu.Unlock()
	if a.docs[id] != session || session.imageVersion != version || revision <= session.revision {
		return PreviewReply{}, errors.New("文档状态已变化，请重试预览。")
	}
	if index >= 0 {
		next.blocks[index] = block
	}
	session.revision, session.images = revision, next.images
	a.preview = previewSnapshot{id: id, revision: revision, imageVersion: version, source: source, markdownPreview: next}
	return reply, nil
}
