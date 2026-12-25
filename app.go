package main

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"

	wruntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

type App struct {
	updates  updateState
	mu       sync.Mutex
	ctx      context.Context
	docs     map[uint64]*documentSession
	nextID   uint64
	untitled uint64
	pending  []string
	closing  atomic.Bool
}

type documentSession struct {
	doc      *Document
	images   map[string]string
	revision uint64
}

type SaveResult struct {
	Conflict bool      `json:"conflict"`
	Document *Document `json:"document"`
}

type OpenResult struct {
	Document *Document `json:"document"`
	Error    string    `json:"error,omitempty"`
}

func (a *App) enqueue(args []string, dir string) int {
	a.mu.Lock()
	defer a.mu.Unlock()
	count := 0
	for _, value := range args {
		if strings.HasPrefix(value, "-") || value == "" {
			continue
		}
		if !filepath.IsAbs(value) {
			if dir == "" {
				continue
			}
			value = filepath.Join(dir, value)
		}
		if path, err := availablePath(value); err == nil {
			a.pending = append(a.pending, path)
			count++
		}
	}
	return count
}

func samePath(a, b string) bool {
	if strings.EqualFold(a, b) {
		return true
	}
	left, errA := filepath.EvalSymlinks(a)
	right, errB := filepath.EvalSymlinks(b)
	return errA == nil && errB == nil && strings.EqualFold(left, right)
}

func (a *App) OpenIncoming() *OpenResult {
	a.mu.Lock()
	defer a.mu.Unlock()
	if len(a.pending) == 0 {
		return nil
	}
	path := a.pending[0]
	a.pending = a.pending[1:]
	for _, session := range a.docs {
		if session.doc.Path != "" && samePath(session.doc.Path, path) {
			return &OpenResult{Document: session.doc}
		}
	}
	a.nextID++
	doc, err := loadDocument(path, a.nextID)
	if err != nil {
		return &OpenResult{Error: fmt.Sprintf("无法打开 %s：%v", filepath.Base(path), err)}
	}
	a.docs[doc.ID] = &documentSession{doc: doc}
	return &OpenResult{Document: doc}
}

func (a *App) NewDocument() *Document {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.nextID++
	a.untitled++
	doc := &Document{ID: a.nextID, Name: fmt.Sprintf("未命名 %d", a.untitled), Format: "UTF-8 · LF", newline: "\n"}
	a.docs[doc.ID] = &documentSession{doc: doc}
	return doc
}

var markdownFilter = []wruntime.FileFilter{{DisplayName: "Markdown 文档", Pattern: "*.md;*.markdown"}}

func (a *App) PickDocuments() error {
	paths, err := wruntime.OpenMultipleFilesDialog(a.ctx, wruntime.OpenDialogOptions{Title: "打开 Markdown 文件", Filters: markdownFilter})
	if err != nil {
		return err
	}
	if len(paths) != 0 && a.enqueue(paths, "") == 0 {
		return errors.New("请选择 .md 或 .markdown 文件。")
	}
	return nil
}

func (a *App) CloseDocuments(ids []uint64) {
	a.mu.Lock()
	defer a.mu.Unlock()
	for _, id := range ids {
		delete(a.docs, id)
	}
}

func (a *App) Reload(id uint64) (*Document, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	session := a.docs[id]
	if session == nil {
		return nil, errors.New("此文档已关闭。")
	}
	doc, err := loadDocument(session.doc.Path, id)
	if err != nil {
		return nil, err
	}
	session.doc, session.images = doc, nil
	return doc, nil
}

func (a *App) SaveDocument(id uint64, text string, copyFile bool) (SaveResult, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	session := a.docs[id]
	if session == nil {
		return SaveResult{}, errors.New("此文档已关闭。")
	}
	d := session.doc
	copyFile = copyFile || d.Path == ""
	if !copyFile && text == d.Text {
		return SaveResult{Document: d}, nil
	}
	data, err := d.encode(text)
	if err != nil {
		return SaveResult{}, err
	}
	path := d.Path
	if copyFile {
		name := d.Name + ".md"
		if d.Path != "" {
			name = strings.TrimSuffix(d.Name, filepath.Ext(d.Name)) + " - 副本" + filepath.Ext(d.Name)
		}
		directory := ""
		if d.Path != "" {
			directory = filepath.Dir(d.Path)
		}
		a.mu.Unlock()
		path, err = wruntime.SaveFileDialog(a.ctx, wruntime.SaveDialogOptions{Title: "另存为 Markdown", DefaultFilename: name,
			DefaultDirectory: directory, Filters: markdownFilter})
		a.mu.Lock()
		if path == "" || err != nil {
			return SaveResult{}, err
		}
		if a.docs[id] != session || session.doc != d {
			return SaveResult{}, errors.New("文档状态已变化，请重试保存。")
		}
		if filepath.Ext(path) == "" {
			path += ".md"
		}
		path, err = availablePath(path)
		if err != nil {
			return SaveResult{}, err
		}
		for _, other := range a.docs {
			if other.doc.Path != "" && samePath(other.doc.Path, path) {
				return SaveResult{}, errors.New("此路径已有打开的标签页，请选择其他位置。")
			}
		}
	}
	if err = saveBytes(path, data, d.original, !copyFile); errors.Is(err, errConflict) {
		return SaveResult{Conflict: true}, nil
	} else if err != nil {
		return SaveResult{}, fmt.Errorf("保存失败：%w", err)
	}
	saved := *d
	saved.Path, saved.Name, saved.Text, saved.original = path, filepath.Base(path), text, data
	saved.Format = documentFormat(saved.newline)
	if copyFile {
		saved.imageRoot, _ = filepath.EvalSymlinks(filepath.Dir(path))
	}
	session.doc = &saved
	return SaveResult{Document: &saved}, nil
}

func (a *App) RenderMarkdown(id, revision uint64, value string) (RenderResult, error) {
	if len(value) > maxDocumentSize {
		return RenderResult{}, errors.New("文档超过 16 MB，无法预览。")
	}
	result, images, err := renderMarkdown(value)
	if err != nil {
		return RenderResult{}, err
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	session := a.docs[id]
	if session == nil {
		return RenderResult{}, errors.New("此文档已关闭。")
	}
	if revision >= session.revision {
		session.revision, session.images = revision, images
	}
	return result, nil
}

func (a *App) ReadImage(id, revision uint64, key string) (string, error) {
	a.mu.Lock()
	session := a.docs[id]
	if session == nil || session.revision != revision || session.images[key] == "" {
		a.mu.Unlock()
		return "", errors.New("文档图片已失效。")
	}
	root, name := session.doc.imageRoot, session.images[key]
	a.mu.Unlock()
	mime, data, err := imageBytes(root, name)
	if err != nil {
		return "", err
	}
	return "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(data), nil
}

func (a *App) OpenExternal(raw string) {
	if externalURL(raw) {
		wruntime.BrowserOpenURL(a.ctx, raw)
	}
}

func (a *App) CloseWindow() {
	a.closing.Store(true)
	wruntime.Quit(a.ctx)
}
