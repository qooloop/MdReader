package main

import (
	"archive/zip"
	"bytes"
	"context"
	_ "embed"
	"log"
	"net/http"
	"os"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
	wruntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

//go:embed desktop-ui/dist.zip
var frontend []byte

func main() {
	app := &App{docs: make(map[uint64]*documentSession)}
	if dir, err := os.Getwd(); err == nil {
		app.enqueue(os.Args[1:], dir)
	}
	files, err := zip.NewReader(bytes.NewReader(frontend), int64(len(frontend)))
	if err != nil {
		log.Fatal(err)
	}
	err = wails.Run(&options.App{
		Title: "MdReader", Width: 1200, Height: 820, MinWidth: 480, MinHeight: 460,
		Frameless:   true,
		AssetServer: &assetserver.Options{Assets: files, Middleware: contentPolicy, Handler: http.HandlerFunc(app.serveDocumentImage)},
		Windows:     &windows.Options{Theme: windows.SystemDefault, DisableWindowIcon: false},
		DragAndDrop: &options.DragAndDrop{EnableFileDrop: true},
		OnStartup: func(ctx context.Context) {
			app.mu.Lock()
			app.ctx = ctx
			app.mu.Unlock()
			wruntime.EventsOn(ctx, "wails:file-drop", func(data ...interface{}) {
				if len(data) != 3 {
					return
				}
				paths, ok := data[2].([]string)
				if !ok {
					return
				}
				if app.enqueue(paths, "") > 0 {
					wruntime.EventsEmit(ctx, "mdreader:incoming")
				} else if len(paths) > 0 {
					wruntime.EventsEmit(ctx, "mdreader:drop-empty")
				}
			})
		},
		OnBeforeClose: func(ctx context.Context) bool {
			if app.closing.Load() {
				return false
			}
			wruntime.EventsEmit(ctx, "mdreader:close")
			return true
		},
		SingleInstanceLock: &options.SingleInstanceLock{
			UniqueId: "9a13fcaa-bbb0-4c44-bccb-5882228eacab",
			OnSecondInstanceLaunch: func(data options.SecondInstanceData) {
				app.enqueue(data.Args, data.WorkingDirectory)
				app.mu.Lock()
				ctx := app.ctx
				app.mu.Unlock()
				if ctx != nil {
					// WindowShow already restores minimised windows on Windows.
					wruntime.WindowShow(ctx)
					wruntime.EventsEmit(ctx, "mdreader:incoming")
				}
			},
		},
		Bind: []interface{}{app},
	})
	if err != nil {
		log.Fatal(err)
	}
}

func contentPolicy(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'")
		w.Header().Set("Referrer-Policy", "no-referrer")
		next.ServeHTTP(w, r)
	})
}
