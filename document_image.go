package main

import (
	"encoding/hex"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

const documentImagePrefix = "/document-image/"

func (a *App) serveDocumentImage(w http.ResponseWriter, r *http.Request) {
	path, ok := strings.CutPrefix(r.URL.Path, documentImagePrefix)
	parts := strings.Split(path, "/")
	if !ok || len(parts) != 3 || len(parts[2]) != 16 ||
		(r.Method != http.MethodGet && r.Method != http.MethodHead) {
		http.NotFound(w, r)
		return
	}
	id, idErr := strconv.ParseUint(parts[0], 10, 64)
	version, versionErr := strconv.ParseUint(parts[1], 10, 64)
	if idErr != nil || versionErr != nil {
		http.NotFound(w, r)
		return
	}
	if _, err := hex.DecodeString(parts[2]); err != nil {
		http.NotFound(w, r)
		return
	}

	a.mu.Lock()
	session := a.docs[id]
	var root, relative string
	if session != nil && session.imageVersion == version {
		root, relative = session.doc.imageRoot, session.images[parts[2]]
	}
	a.mu.Unlock()
	if relative == "" {
		http.NotFound(w, r)
		return
	}

	file, err := openImage(root, relative)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxImageSize {
		http.NotFound(w, r)
		return
	}
	// Sniff and serve from the same verified file handle and size limit.
	stream := io.NewSectionReader(file, 0, info.Size())
	var header [512]byte
	read, _ := stream.ReadAt(header[:], 0)
	mime := http.DetectContentType(header[:read])
	switch mime {
	case "image/png", "image/jpeg", "image/gif", "image/webp":
		w.Header().Set("Content-Type", mime)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "no-store")
		http.ServeContent(w, r, "", time.Time{}, stream)
	default:
		http.NotFound(w, r)
	}
}
