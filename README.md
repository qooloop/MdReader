# MdReader

MdReader 是一款 Windows 11 x64 桌面应用，用于离线阅读和编辑本地 Markdown 文档，适合查看技术文档、整理笔记和编写说明。

## 主要功能

- 通过拖放、`Ctrl+O` 或 Windows「打开方式」**打开文档**。每份 `.md` 或 `.markdown` 文件使用独立标签页。
- 打开已有文档时默认进入**阅读模式**，可从侧栏目录跳转到各节。顶栏可切换阅读、分栏和编辑模式，`F2` 可在阅读与上次使用的编辑模式之间切换。
- 在**分栏模式**下边写边看，拖动分割线可调整两栏宽度。支持表格、代码块、本地图片、Mermaid 流程图和 KaTeX 公式，可切换浅色和深色外观。
- 按 `Ctrl+N` **新建文档**，按 `Ctrl+S` 保存或 `Ctrl+Shift+S` 另存为。关闭有未保存修改的标签页时会提示。

## 开发与运行

应用使用 **Go 和 Wails** 处理文件及桌面窗口，界面采用 **HTML、CSS 和 JavaScript**，源码编辑使用 CodeMirror，Markdown 解析使用 Goldmark。

运行需要 Microsoft Edge WebView2。安装包和便携版生成在 `build/bin/`。从源码构建需要 Go 1.26+、Node.js、npm 和 Wails，在项目根目录运行 `.\build-release.ps1`。

生成安装包还需要 NSIS。脚本会从 `PATH`、Windows 默认安装目录或项目已有的 NSIS 缓存查找编译器。若 NSIS 安装在其他位置，可用 `-MakeNsis 'D:\Tools\NSIS\makensis.exe'` 指定路径。只生成便携版可运行 `.\build-release.ps1 -SkipInstaller`。

点击右下角版本号可打开「关于」，从 GitHub 检查和下载正式版。安装版可在应用内选择「安装并重启」，便携版可打开下载目录并替换 EXE。

## 界面截图

| 阅读模式 |
| --- |
| ![阅读模式与文档目录](Snapshot/1.png) | 

| 分栏预览 |
| --- |
| ![分栏模式下的 Markdown 源码与实时预览](Snapshot/2.png) |

| 源码编辑 |
| --- |
| ![编辑模式与格式工具栏](Snapshot/3.png) |

| 文件菜单 |
| --- |
| ![文件菜单中的新建、打开、保存和另存为](Snapshot/5.png) |
