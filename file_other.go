//go:build !windows

package main

import (
	"os"
	"path/filepath"
)

func replaceFile(from, to string) error     { return os.Rename(from, to) }
func openedPath(f *os.File) (string, error) { return filepath.EvalSymlinks(f.Name()) }
func localDrive(path string) bool           { return filepath.IsAbs(path) }
