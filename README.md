# MdReader

**MdReader 是 Windows 11 x64 的本地 Markdown 阅读器。** 新文档打开后进入阅读模式。顶栏切换「阅读｜分栏｜编辑」，`F2` 在阅读与上一次使用的编辑布局之间切换。

## 运行和操作

- 安装 `build/bin/MdReader-Setup-x64.exe`，或运行便携版 `build/bin/MdReader.exe`。桌面应用需要 Microsoft Edge WebView2 Evergreen Runtime。离线电脑缺少运行时时，可在联网电脑上下载官方 x64 Evergreen Standalone Installer，再拷到离线电脑安装。[WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)
- 安装时可浏览或输入路径。通过「浏览」选中 `D:\Apps` 后，路径框会立即显示 `D:\Apps\MdReader`。直接选中 `MdReader` 文件夹时会沿用该目录。点击「安装」后，安装器会先创建缺失的目录，再写入程序文件。若目标已有 `MdReader.exe`，需确认才会覆盖。使用 `/S` 静默安装时，遇到已有程序会停止。
- 安装后，右键点击 `.md` 或 `.markdown` 文件，可在「显示更多选项」中使用「用 MdReader 打开」，也可从 Windows 的「打开方式」选择 MdReader。
- 安装完成时勾选「设置 .md 和 .markdown 的默认打开方式」，即可前往 Windows 设置为两个扩展名选择 MdReader。安装会保留已有默认应用，直到你在系统界面确认。便携版也可以从命令行打开，例如 `& .\build\bin\MdReader.exe '.\MdReader-验收样例.md'`。
- 顶栏左侧是目录和文件菜单，中间是文档标签，右侧是视图、外观和窗口控制。拖动顶栏空白可移动窗口，双击可最大化或还原。关闭按钮与 `Alt+F4` 共用未保存提示。
- 外观默认浅色。点击右上角的太阳或月亮图标，直接切换浅色和深色。应用会记住手动选择。
- 可将多个 Markdown 文件拖到窗口，也可在打开对话框中多选。标签超出显示范围时，可以用左右箭头逐页翻动。每个标签记住草稿、模式和位置。点击标签上的关闭按钮，或用标签菜单关闭其他、右侧或全部标签。批量关闭会逐份询问未保存的文档，取消时本次待关闭的标签会保留。
- `Ctrl+N` 新建，`Ctrl+O` 打开，`Ctrl+S` 保存当前文件，`Ctrl+Shift+S` 另存为，`Ctrl+W` 关闭当前标签，`Ctrl+Tab` 切换标签。分栏及编辑工具栏右侧也可保存。新建标签直接进入编辑，打开已有文件默认进入阅读。
- 打开第一份文档时默认显示目录。阅读区和编辑区使用剩余宽度，两侧留白随可用宽度调整。分栏时各自填满所在栏，并适当缩小留白。
- 分栏默认均分。横向布局可拖动分割线，也可聚焦到分割线，用左右方向键调整、按 `Enter` 或双击恢复均分。约 850 个逻辑像素及以下改为上源码、下预览。滚动条在对应区域滚动时短暂显示。
- 用 `mermaid` 代码围栏写 `flowchart` 或 `graph`，内置引擎会离线绘制。支持注释、子图、配色和标签内的 `<br/>` 换行，默认字号 13 px。图表和子图采用透明底色，节点和连线配色随应用外观调整。普通围栏代码仍显示源码。图片支持文档目录内的 PNG、JPEG、GIF 和 WebP。HTTP 和 HTTPS 链接由用户点击后交给默认浏览器。
- 分栏和编辑模式下，工具栏随窗口宽度逐个展开格式按钮，放不下的命令会收进「更多格式」。常用工具优先保留，保存始终在最右侧。使用 `$…$` 写行内公式，使用单独两行 `$$` 包围块级公式。KaTeX 和字体随应用打包。

## 构建与测试

需要 Windows x64、Go 1.26+、Node.js、npm、Wails v2.17.2 和 NSIS 3.13。以下命令从项目根目录运行。构建脚本默认从 `PATH` 找工具，也可用 `-Wails` 和 `-MakeNsis` 传入完整路径。安装包由项目的 NSIS 脚本生成，以便在注册「打开方式」时保留用户的现有默认应用。

```powershell
go install github.com/wailsapp/wails/v2/cmd/wails@v2.17.2
.\build-release.ps1
go test -mod=readonly ./...
npm --prefix desktop-ui test
```

`-SkipInstaller` 可只构建便携版。首次构建下载锁定的 Go 和 npm 依赖。前端每次从空目录构建，再将页面、Mermaid 模块、KaTeX 和 WOFF2 字体打入 ZIP。Wails 从可执行文件内读取这些资源，运行时无需开发服务器、Node、Go 或 CDN。构建也生成 `build/bin/THIRD-PARTY.txt`。

Go 测试会检查内嵌的前端资源。首次运行 Go 测试前先构建便携版，或在安装前端依赖后运行 `npm --prefix desktop-ui run build` 生成 `desktop-ui/dist.zip`。

应用图标的源文件是 `assets/book.svg`，16 和 20 像素版使用 `assets/book-small.svg`。更新源文件后，使用可加载 Sharp 的 Node 环境运行 `node build/render-icon.cjs`，再重新构建。常规构建直接使用已生成的 PNG 和 ICO，无需 Sharp。

## 源码结构

- `main.go` 启动 Wails，处理窗口事件并提供内嵌资源。
- `app.go` 管理打开的文档以及界面调用的操作。`document.go` 负责文件读取、编码及保存。
- `markdown_desktop.go` 和 `markdown_math.go` 负责安全的 Markdown 预览及公式语法。
- `desktop-ui/` 是正式界面的唯一入口。`src/app.js` 负责阅读、分栏、编辑和标签，各个小模块处理工具栏、图表、公式和布局。
- `build/` 包含安装脚本、Windows 资源和前端打包工具。`build/bin/` 保存发布产物。

## 首版文件限制

最大文档 16 MB，支持 UTF-8、UTF-8 BOM、统一的 LF、CRLF 或 CR 换行。混用换行的文档允许阅读和编辑预览，修改后保存会提示并保留草稿。程序保留原文件，以免静默改变换行。

体验样例见 [MdReader-验收样例.md](MdReader-验收样例.md)，视觉参考另见 [v4.2 独立演示](MdReader-v4.2-独立演示.html)。
