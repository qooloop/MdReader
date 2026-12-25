package main

import (
	"context"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	wruntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

const (
	releasePage   = "https://github.com/qooloop/MdReader/releases"
	releaseAPI    = "https://api.github.com/repos/qooloop/MdReader/releases/latest"
	setupName     = "MdReader-Setup-x64.exe"
	portableName  = "MdReader.exe"
	maxUpdateSize = 128 << 20
)

//go:embed wails.json
var projectConfig []byte

var releaseVersion = regexp.MustCompile(`^v?(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$`)

func versionParts(version string) ([3]uint64, bool) {
	var parts [3]uint64
	matches := releaseVersion.FindStringSubmatch(version)
	if matches == nil {
		return parts, false
	}
	for i, part := range matches[1:] {
		number, err := strconv.ParseUint(part, 10, 64)
		if err != nil {
			return parts, false
		}
		parts[i] = number
	}
	return parts, true
}

func applicationVersion() string {
	var config struct {
		Info struct{ ProductVersion string }
	}
	if err := json.Unmarshal(projectConfig, &config); err != nil {
		return ""
	}
	return config.Info.ProductVersion
}

type AboutInfo struct {
	Version   string `json:"version"`
	Installed bool   `json:"installed"`
}

type UpdateInfo struct {
	State   string `json:"state"`
	Version string `json:"version,omitempty"`
	Notes   string `json:"notes,omitempty"`
	Size    int64  `json:"size,omitempty"`
}

type releaseAsset struct {
	Name   string `json:"name"`
	Size   int64  `json:"size"`
	Digest string `json:"digest"`
	URL    string `json:"browser_download_url"`
}

type updateState struct {
	mu       sync.Mutex
	checking bool
	cancel   context.CancelFunc
	asset    releaseAsset
	file     string
}

func (a *App) About() AboutInfo {
	return AboutInfo{Version: applicationVersion(), Installed: installedDirectory() != ""}
}

func updateClient(timeout time.Duration) *http.Client {
	return &http.Client{Timeout: timeout, CheckRedirect: func(req *http.Request, via []*http.Request) error {
		u := req.URL
		if len(via) >= 5 || u.Scheme != "https" || u.User != nil || u.Host != u.Hostname() {
			return errors.New("更新地址无效。")
		}
		switch u.Host {
		case "api.github.com", "github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com", "github-releases.githubusercontent.com":
			return nil
		}
		return errors.New("更新下载地址不属于 GitHub。")
	}}
}

func latestUpdate(client *http.Client, current, assetName string) (UpdateInfo, releaseAsset, error) {
	var info UpdateInfo
	var asset releaseAsset
	currentParts, valid := versionParts(current)
	if !valid {
		return info, asset, errors.New("无法读取当前版本。")
	}
	req, err := http.NewRequest(http.MethodGet, releaseAPI, nil)
	if err != nil {
		return info, asset, err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("X-GitHub-Api-Version", "2022-11-28")
	req.Header.Set("User-Agent", "MdReader/"+current)
	res, err := client.Do(req)
	if err != nil {
		return info, asset, errors.New("无法连接 GitHub，请稍后重试。")
	}
	defer res.Body.Close()
	switch res.StatusCode {
	case http.StatusNotFound:
		return UpdateInfo{State: "unpublished"}, asset, nil
	case http.StatusForbidden, http.StatusTooManyRequests:
		return info, asset, errors.New("GitHub 暂时限制了更新查询，请稍后重试。")
	case http.StatusOK:
	default:
		return info, asset, fmt.Errorf("GitHub 更新查询失败（HTTP %d）。", res.StatusCode)
	}
	var release struct {
		Tag        string         `json:"tag_name"`
		Body       string         `json:"body"`
		Draft      bool           `json:"draft"`
		Prerelease bool           `json:"prerelease"`
		Assets     []releaseAsset `json:"assets"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&release); err != nil {
		return info, asset, errors.New("无法读取 GitHub 发布信息。")
	}
	latest, valid := versionParts(release.Tag)
	if release.Draft || release.Prerelease {
		return UpdateInfo{State: "unpublished"}, asset, nil
	}
	if !valid {
		return info, asset, errors.New("GitHub 发布的版本号无效。")
	}
	for i := range latest {
		if latest[i] < currentParts[i] {
			return UpdateInfo{State: "current"}, asset, nil
		}
		if latest[i] > currentParts[i] {
			break
		}
	}
	if latest == currentParts {
		return UpdateInfo{State: "current"}, asset, nil
	}
	info = UpdateInfo{State: "missing", Version: strings.TrimPrefix(release.Tag, "v"), Notes: shortReleaseNotes(release.Body)}
	for _, item := range release.Assets {
		if item.Name != assetName {
			continue
		}
		if item.URL != releasePage+"/download/"+release.Tag+"/"+assetName || item.Size <= 0 || item.Size > maxUpdateSize {
			return info, asset, errors.New("GitHub 发布文件的地址或大小无效。")
		}
		if _, err := releaseDigest(item.Digest); err != nil {
			return info, asset, err
		}
		info.State, info.Size = "available", item.Size
		return info, item, nil
	}
	return info, asset, nil
}

func shortReleaseNotes(notes string) string {
	notes = strings.TrimSpace(notes)
	if len(notes) <= 1000 {
		return notes
	}
	end := 1000
	for !utf8.RuneStart(notes[end]) {
		end--
	}
	return strings.TrimSpace(notes[:end]) + "…"
}

func releaseDigest(value string) (string, error) {
	value, ok := strings.CutPrefix(value, "sha256:")
	if ok && len(value) == 2*sha256.Size {
		if _, err := hex.DecodeString(value); err == nil {
			return strings.ToLower(value), nil
		}
	}
	return "", errors.New("该发布文件缺少有效的 SHA-256 摘要。")
}

func (a *App) CheckUpdate() (UpdateInfo, error) {
	u := &a.updates
	u.mu.Lock()
	if u.checking || u.cancel != nil {
		u.mu.Unlock()
		return UpdateInfo{}, errors.New("更新操作正在进行。")
	}
	u.checking = true
	u.mu.Unlock()
	assetName := portableName
	if installedDirectory() != "" {
		assetName = setupName
	}
	info, asset, err := latestUpdate(updateClient(12*time.Second), applicationVersion(), assetName)
	u.mu.Lock()
	u.checking = false
	u.asset, u.file = asset, ""
	u.mu.Unlock()
	return info, err
}

type updateProgress struct {
	written int64
	report  func(int64)
}

func (p *updateProgress) Write(data []byte) (int, error) {
	p.written += int64(len(data))
	p.report(p.written)
	return len(data), nil
}

func downloadRelease(ctx context.Context, client *http.Client, asset releaseAsset, path string, progress func(int64)) error {
	expected, err := releaseDigest(asset.Digest)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, asset.URL, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Accept-Encoding", "identity")
	res, err := client.Do(req)
	if err != nil {
		return errors.New("无法下载更新，请检查网络后重试。")
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("下载更新失败（HTTP %d）。", res.StatusCode)
	}
	if res.ContentLength >= 0 && res.ContentLength != asset.Size {
		return errors.New("下载文件的大小与发布信息不符。")
	}
	file, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	digest := sha256.New()
	n, err := io.Copy(io.MultiWriter(file, digest, &updateProgress{report: progress}), io.LimitReader(res.Body, asset.Size+1))
	closeErr := file.Close()
	if err != nil || closeErr != nil {
		return errors.New("下载未完成，请重试。")
	}
	if n != asset.Size || hex.EncodeToString(digest.Sum(nil)) != expected {
		return errors.New("下载文件校验失败，请重新下载。")
	}
	return nil
}

func (a *App) DownloadUpdate() (bool, error) {
	u := &a.updates
	u.mu.Lock()
	if u.checking || u.cancel != nil || u.asset.Name == "" {
		u.mu.Unlock()
		return false, errors.New("请先检查更新。")
	}
	asset := u.asset
	ctx, cancel := context.WithCancel(a.ctx)
	u.cancel = cancel
	u.mu.Unlock()
	defer func() {
		cancel()
		u.mu.Lock()
		u.cancel = nil
		u.mu.Unlock()
	}()

	dir, err := os.MkdirTemp("", "MdReader-update-")
	if err != nil {
		return false, err
	}
	file := filepath.Join(dir, asset.Name)
	partial := file + ".part"
	defer func() {
		_ = os.Remove(partial)
		_ = os.Remove(dir)
	}()
	last := -1
	err = downloadRelease(ctx, updateClient(2*time.Minute), asset, partial, func(n int64) {
		percent := int(min(100, n*100/asset.Size))
		if percent != last {
			last = percent
			wruntime.EventsEmit(a.ctx, "mdreader:update-progress", percent)
		}
	})
	if ctx.Err() != nil {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if err = os.Rename(partial, file); err != nil {
		return false, err
	}
	u.mu.Lock()
	u.file = file
	u.mu.Unlock()
	return true, nil
}

func (a *App) CancelUpdateDownload() {
	a.updates.mu.Lock()
	defer a.updates.mu.Unlock()
	if cancel := a.updates.cancel; cancel != nil {
		cancel()
	}
}

func (a *App) OpenUpdateFolder() error {
	a.updates.mu.Lock()
	defer a.updates.mu.Unlock()
	if a.updates.file == "" {
		return errors.New("请先下载更新。")
	}
	return openUpdateFolder(filepath.Dir(a.updates.file))
}

func (a *App) OpenReleasePage() {
	wruntime.BrowserOpenURL(a.ctx, releasePage)
}

func (a *App) InstallUpdate() error {
	u := &a.updates
	u.mu.Lock()
	defer u.mu.Unlock()
	dir := installedDirectory()
	if u.checking || u.cancel != nil || u.file == "" || u.asset.Name != setupName || dir == "" || a.closing.Load() {
		return errors.New("请先下载适合当前安装版的更新。")
	}
	file, err := os.Open(u.file)
	if err != nil {
		return errors.New("下载文件已移走，请重新下载。")
	}
	digest := sha256.New()
	n, err := io.Copy(digest, io.LimitReader(file, u.asset.Size+1))
	_ = file.Close()
	expected, digestErr := releaseDigest(u.asset.Digest)
	if err != nil || digestErr != nil || n != u.asset.Size || hex.EncodeToString(digest.Sum(nil)) != expected {
		return errors.New("下载文件校验失败，请重新下载。")
	}
	if err := startUpdateInstaller(u.file, dir); err != nil {
		return fmt.Errorf("无法启动安装程序：%w", err)
	}
	a.CloseWindow()
	return nil
}
