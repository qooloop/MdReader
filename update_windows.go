package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strconv"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

func installedDirectory() string {
	key, err := registry.OpenKey(registry.CURRENT_USER, `Software\Microsoft\Windows\CurrentVersion\Uninstall\MdReader`, registry.QUERY_VALUE|registry.WOW64_64KEY)
	if err != nil {
		return ""
	}
	defer key.Close()
	dir, _, err := key.GetStringValue("InstallLocation")
	if err != nil || !filepath.IsAbs(dir) {
		return ""
	}
	exe, err := os.Executable()
	if err != nil || !samePath(exe, filepath.Join(dir, portableName)) {
		return ""
	}
	return dir
}

func openUpdateFolder(dir string) error {
	windowsDir, err := windows.GetWindowsDirectory()
	if err != nil {
		return err
	}
	return startDetached(exec.Command(filepath.Join(windowsDir, "explorer.exe"), dir))
}

func startUpdateInstaller(file, dir string) error {
	command := exec.Command(file, "/UPDATEPID="+strconv.Itoa(os.Getpid()))
	command.Env = append(os.Environ(), "MDREADER_UPDATE_DIR="+dir)
	return startDetached(command)
}

func startDetached(command *exec.Cmd) error {
	if err := command.Start(); err != nil {
		return err
	}
	go func() { _ = command.Wait() }()
	return nil
}
