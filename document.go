package main

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"unicode/utf8"
)

const maxDocumentSize = 16 << 20
const maxImageSize = 12 << 20

var errConflict = errors.New("原文件已在其他程序中修改或移走。")

type Document struct {
	ID     uint64 `json:"id"`
	Name   string `json:"name"`
	Path   string `json:"path"`
	Text   string `json:"text"`
	Format string `json:"format"`

	original  [sha256.Size]byte
	bom       bool
	newline   string
	imageRoot string
}

func documentFingerprint(data []byte) [sha256.Size]byte {
	return sha256.Sum256(data)
}

func documentFormat(newline string) string {
	switch newline {
	case "\r\n":
		return "UTF-8 · CRLF"
	case "\r":
		return "UTF-8 · CR"
	default:
		return "UTF-8 · LF"
	}
}

func readLimited(file *os.File, size int64) ([]byte, error) {
	info, err := file.Stat()
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() || info.Size() > size {
		return nil, errors.New("文件类型或大小超出支持范围。")
	}
	data, err := io.ReadAll(io.LimitReader(file, size+1))
	if err == nil && int64(len(data)) > size {
		err = errors.New("文件大小超出支持范围。")
	}
	return data, err
}

func availablePath(path string) (string, error) {
	abs, err := filepath.Abs(path)
	if err != nil {
		return "", err
	}
	switch strings.ToLower(filepath.Ext(abs)) {
	case ".md", ".markdown":
		return abs, nil
	default:
		return "", errors.New("请选择 .md 或 .markdown 文件。")
	}
}

func loadDocument(path string, id uint64) (*Document, error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	raw, err := readLimited(file, maxDocumentSize)
	if err != nil {
		return nil, err
	}
	bom := []byte{0xef, 0xbb, 0xbf}
	content := bytes.TrimPrefix(raw, bom)
	if !utf8.Valid(content) || bytes.ContainsRune(content, 0) {
		return nil, errors.New("无法识别编码，请打开 UTF-8 Markdown 文件。")
	}
	text := string(content)
	lf := strings.Count(text, "\n")
	crlf, cr := 0, strings.Count(text, "\r")
	if cr != 0 {
		crlf = strings.Count(text, "\r\n")
		cr -= crlf
		lf -= crlf
		text = strings.NewReplacer("\r\n", "\n", "\r", "\n").Replace(text)
	}
	// Use the most common line ending for writes, with LF as the tie-breaker.
	sep := "\n"
	switch {
	case crlf > lf && crlf > cr:
		sep = "\r\n"
	case cr > lf && cr > crlf:
		sep = "\r"
	}
	format := documentFormat(sep)
	if crlf > 0 && lf+cr > 0 || lf > 0 && cr > 0 {
		format = "UTF-8 · 混合换行"
	}
	root, _ := filepath.EvalSymlinks(filepath.Dir(path))
	return &Document{
		ID: id, Name: filepath.Base(path), Path: path, Text: text,
		Format: format, original: documentFingerprint(raw), bom: len(content) != len(raw), newline: sep, imageRoot: root,
	}, nil
}

func (d *Document) encode(text string) ([]byte, error) {
	content := strings.ReplaceAll(text, "\n", d.newline)
	if d.bom {
		content = "\ufeff" + content
	}
	if len(content) > maxDocumentSize {
		return nil, errors.New("文档超过 16 MB，无法保存。")
	}
	return []byte(content), nil
}

func unchanged(path string, expected [sha256.Size]byte) error {
	f, err := os.Open(path)
	if errors.Is(err, os.ErrNotExist) {
		return errConflict
	}
	if err != nil {
		return err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() || info.Size() > maxDocumentSize {
		return errConflict
	}
	hash := sha256.New()
	size, err := io.Copy(hash, io.LimitReader(f, maxDocumentSize+1))
	if err != nil {
		return err
	}
	if size > maxDocumentSize || !bytes.Equal(hash.Sum(nil), expected[:]) {
		return errConflict
	}
	return nil
}

func saveBytes(path string, data []byte, expected [sha256.Size]byte, checkOriginal bool) error {
	target := path
	if checkOriginal {
		var err error
		target, err = filepath.EvalSymlinks(path)
		if err != nil {
			if errors.Is(err, os.ErrNotExist) {
				return errConflict
			}
			return err
		}
		if err = unchanged(target, expected); err != nil {
			return err
		}
	}
	info, err := os.Stat(target)
	if err == nil && (!info.Mode().IsRegular() || info.Mode().Perm()&0200 == 0) {
		return errors.New("目标文件为只读或不可写，草稿仍保留。")
	}
	temp, err := os.CreateTemp(filepath.Dir(target), ".mdreader-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(temp.Name())
	if _, err = temp.Write(data); err == nil {
		err = temp.Sync()
	}
	closeErr := temp.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	if checkOriginal {
		if err = unchanged(path, expected); err != nil {
			return err
		}
	}
	return replaceFile(temp.Name(), target)
}

func externalURL(raw string) bool {
	u, err := url.Parse(raw)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") &&
		u.Hostname() != "" && u.User == nil && !strings.Contains(raw, "\\")
}

func relativeImage(raw string) (string, bool) {
	u, err := url.Parse(raw)
	if err != nil || u.IsAbs() || u.Host != "" || u.RawQuery != "" || u.Fragment != "" || u.Path == "" {
		return "", false
	}
	if strings.ContainsAny(u.Path, "\\:\x00") || strings.HasPrefix(u.Path, "/") {
		return "", false
	}
	for _, part := range strings.Split(u.Path, "/") {
		if part == ".." {
			return "", false
		}
	}
	switch strings.ToLower(filepath.Ext(u.Path)) {
	case ".png", ".jpeg", ".jpg", ".gif", ".webp":
		return filepath.FromSlash(u.Path), true
	default:
		return "", false
	}
}

func inDirectory(root, path string) bool {
	rel, err := filepath.Rel(root, path)
	return err == nil && rel != "." && rel != ".." && !filepath.IsAbs(rel) &&
		!strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

func openImage(root, relative string) (*os.File, error) {
	if !localDrive(root) {
		return nil, errors.New("本地图片只允许从当前文档目录读取。")
	}
	path, err := filepath.EvalSymlinks(filepath.Join(root, relative))
	if err != nil || !inDirectory(root, path) {
		return nil, errors.New("图片不存在或超出文档目录。")
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	actualPath, err := openedPath(f)
	if err != nil || !inDirectory(root, actualPath) {
		f.Close()
		return nil, errors.New("图片超出文档目录。")
	}
	return f, nil
}
