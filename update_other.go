//go:build !windows

package main

import "errors"

func installedDirectory() string { return "" }

func openUpdateFolder(string) error { return errors.New("此功能仅支持 Windows。") }

func startUpdateInstaller(string, string) error { return errors.New("此功能仅支持 Windows。") }
