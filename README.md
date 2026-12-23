# OpenList for Magpie

在 Apple Silicon Mac 上用 [Magpie](https://usemagpie.ai/) 启动 [OpenList](https://github.com/OpenListTeam/OpenList)，在浏览器里用官方 Web UI 挂载网盘、浏览和传输文件，也可以通过 WebDAV 连接 Finder。

插件随 Magpie 的插件宿主启动和退出，无需 Docker 或常驻终端。Magpie 侧边栏不会新增页面，插件也不向智能体注册 MCP 工具。

**插件 v0.1.0** · **OpenList v4.2.10** · [安装](#安装) · [首次使用](#首次使用) · [常见问题](#常见问题) · [反馈问题](https://github.com/Timor88/magpie-plugin-openlist/issues)

## 安装

需要配备 Apple 芯片的 Mac 和已安装的 Magpie。Intel Mac、Windows 和 Linux 暂不支持。

### 从 GitHub 源码安装

准备好 Git、Node.js 22 和 npm。仓库只包含源码，**添加到 Magpie 前请先运行构建命令**。构建脚本下载 OpenList 官方 macOS ARM64 压缩包，校验压缩包和可执行文件的 SHA-256。无需安装 Go 或单独构建前端。

```sh
git clone https://github.com/Timor88/magpie-plugin-openlist.git "$HOME/MagpiePlugins/openlist"
cd "$HOME/MagpiePlugins/openlist"
npm run build
/Applications/magpie.app/Contents/MacOS/magpie plugin add "$PWD"
```

最后一条命令也可以在界面中完成。打开 Magpie 的「插件」，添加本地文件夹 `~/MagpiePlugins/openlist` 并启用。**Magpie 直接引用这个目录**，安装后请保留原路径。

### 从本地安装包安装

如果已经拿到用 `npm run release` 生成的 `magpie-plugin-openlist-0.1.0-darwin-arm64.zip`，解压后将整个 `openlist` 文件夹放到固定位置，在 Magpie 中添加该文件夹即可。目录中应同时有 `package.json`、`src/` 和 `bin/darwin-arm64/openlist`。此方式无需 Node.js。

GitHub 的 **Code → Download ZIP** 只含源码，解压后仍需执行 `npm run build`。官方可执行文件采用临时签名，本项目生成的 ZIP 未经 Apple 公证。

## 首次使用

1. 保持 Magpie 运行，启用插件后等待几秒，打开 [OpenList 首页](http://127.0.0.1:5244/)。
2. 在[初始化向导](http://127.0.0.1:5244/@init)中创建管理员账号并设置密码。共用 Mac 上的其他本机用户也能连接这个端口，请及时完成初始化。
3. 登录后进入[管理后台](http://127.0.0.1:5244/@manage)，在「存储」中添加网盘或本地目录，再回到首页查看文件。

在 Finder 中按 **⌘K**，输入 `http://127.0.0.1:5244/dav`，使用具有 WebDAV 权限的 OpenList 账号登录。

## 插件选项

在 Magpie 的插件选项中修改配置，停用再启用插件使改动生效。

```json
{
  "port": 5244,
  "openBrowser": false
}
```

| 选项 | 默认值 | 作用 |
| --- | --- | --- |
| `port` | `5244` | 本机 HTTP 端口，范围 1–65535。修改后，浏览器和 Finder 地址中的端口都要同步更新。 |
| `openBrowser` | `false` | 设为 `true` 后，服务就绪时自动用默认浏览器打开首页。插件宿主重启也会触发。 |

服务仅监听 `127.0.0.1`，适合在这台 Mac 上使用。每次启动都会按插件选项设置 HTTP 端口，将 CORS 限制为当前站点，并关闭 HTTPS、Unix socket、FTP、SFTP、独立 S3 服务和 OpenList MCP。

关闭浏览器标签页后服务仍会运行。退出 Magpie、停用插件或重启插件宿主会停止服务，可能中断传输。升级前请先等待任务完成。

## 数据与升级

默认数据目录为 `~/.config/magpie/openlist/`。如果迁移过 Magpie 数据，在终端执行 `/Applications/magpie.app/Contents/MacOS/magpie data`，查看 `files` 指向的目录，再进入其中的 `openlist/`。

| 文件 | 内容 |
| --- | --- |
| `data.db` | 账号、挂载和设置 |
| `config.json` | OpenList 服务配置 |
| `launcher.log` | 最近一次启动状态或错误 |
| `log/log.log` | OpenList 运行日志 |

升级时先停用插件，确认服务停止，再备份整个数据目录。源码安装可在项目目录执行 `git pull --ff-only` 和 `npm run build`。使用本地安装包时，在原路径替换插件文件夹。最后重新启用插件。

移除插件会保留数据目录。请勿让多个 OpenList 进程共用同一份数据库，也不要将数据库、配置或未经脱敏的日志上传到 Issues。

## 常见问题

**启用后找不到插件页面？** 直接在浏览器打开 [http://127.0.0.1:5244](http://127.0.0.1:5244/)。想在启动时自动打开，可以启用 `openBrowser`。

**浏览器提示无法连接？** 确认 Magpie 应用正在运行。短暂执行一次 CLI 命令不会让服务常驻。插件宿主可能按需加载，可在应用内停用再启用插件，然后查看 `launcher.log`。如果端口被占用，改用空闲端口，例如 `5245`。

**提示缺少 OpenList 可执行文件？** 在添加到 Magpie 的目录中执行 `npm run build`，确认输出包含 `SHA-256 OK`。如果校验失败，请核对下载来源和[构建脚本](scripts/build.mjs)中固定的版本与摘要。

## 开发与测试

构建成功后，在项目根目录运行以下命令。

```sh
npm test
npm run release
```

集成测试使用临时目录、随机回环端口和本机 Magpie 缓存中的 Bun 与插件宿主，覆盖官方页面加载、首次初始化、重启后账号保留、宿主异常退出、数据库关闭和端口冲突。若自动查找失败，可用 `MAGPIE_BUN` 和 `MAGPIE_HOST` 分别指定可执行文件和宿主脚本路径。

打包命令在 `release/` 生成包含官方二进制的 ZIP 和配套的 `.sha256` 文件。可在该目录执行 `shasum -a 256 -c *.sha256` 校验。

## 许可与致谢

本插件采用 [GNU AGPL v3](LICENSE)，独立开发。OpenList 及其前端版权归各自的作者和贡献者所有。

- [OpenList v4.2.10 官方发行包](https://github.com/OpenListTeam/OpenList/releases/tag/v4.2.10) · [后端源码与构建脚本](https://github.com/OpenListTeam/OpenList/tree/v4.2.10) · [前端源码](https://github.com/OpenListTeam/OpenList-Frontend/tree/v4.2.10)
- [OpenList 使用文档](https://doc.oplist.org/) · [Magpie 插件开发文档](https://usemagpie.ai/docs/zh/plugins)
