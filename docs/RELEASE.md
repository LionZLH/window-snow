# 窗边四季（WindowSnow）发布指南

已按「屏幕碎纸机」的发布方案接入完整双端发布、自动更新、开机自启动与 Gitee 国内镜像同步能力。

---

## 一、日常发版流程

1. 确保 `窗边雪` 已初始化独立 Git 仓库并关联 GitHub 远端 `origin`（例如 `LionZLH/window-snow`）：

```bash
npm run release 0.2.0
```

脚本会自动完成：
- 校验版本号必须高于当前版本，且工作区干净
- 同步更新 `package.json`、`package-lock.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`
- 提交 `release: v0.2.0`，打 tag `v0.2.0` 并推送到 `origin`

2. GitHub Actions（[.github/workflows/release.yml](../.github/workflows/release.yml)）自动并发构建 3 个目标平台并生成草稿 Release：
   - macOS Apple Silicon (`aarch64-apple-darwin`)
   - macOS Intel (`x86_64-apple-darwin`)
   - Windows x64 (`windows-latest`)
   - 携带 `--features updater --config src-tauri/tauri.release.conf.json` 生成签名自动更新清单 `latest.json`

3. 在 GitHub Releases 页面检查产物并点击 **Publish release**。
4. [.github/workflows/sync-gitee-release.yml](../.github/workflows/sync-gitee-release.yml) 监听到正式发布后，自动下载附件、将 `latest.json` 中的下载地址改写为 Gitee 镜像源（`https://gitee.com/EvanWorks/window-snow-releases/releases/download/<TAG>/...`），上传所有安装包并更新仓库根目录 `latest.json`。

---

## 二、首次发布配置（只需做一次）

### 1. 创建 GitHub 与 Gitee 仓库
- GitHub 源码仓库（例如 `LionZLH/window-snow`）
- Gitee 公开镜像仓库：`EvanWorks/window-snow-releases`（存放发行版附件与 `latest.json`，无需源码）

### 2. 配置密钥与自动更新公钥

```bash
npm run release:setup
```

会交互式完成：
- 生成 `~/.tauri/window-snow.key` 更新签名密钥，将公钥写入 [src-tauri/tauri.release.conf.json](../src-tauri/tauri.release.conf.json)，并上传 `TAURI_SIGNING_PRIVATE_KEY` 与 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` 到 GitHub Secrets
- 可选生成免费 macOS 自签名证书（`~/.window-snow-signing/cert.p12`），上传 `MAC_SELF_CERT` 与 `MAC_SELF_CERT_PASSWORD`，保证同一证书跨版本签名
- 可选上传 Windows 代码签名证书 `WINDOWS_CERTIFICATE` / `WINDOWS_CERTIFICATE_PASSWORD`

### 3. 配置 Gitee 同步令牌
- 在 GitHub 仓库 Secrets 中添加 `GITEE_TOKEN`（勾选 `projects` 权限的 Gitee 私人令牌）
- 如镜像仓库名或所属人与默认值（`EvanWorks` / `window-snow-releases`）不同，可在 GitHub Repository Variables 设置 `GITEE_OWNER` 与 `GITEE_REPO`，并同步修改 [src-tauri/tauri.release.conf.json](../src-tauri/tauri.release.conf.json)

### 4. 本地兜底同步 Gitee
若 Actions 自动同步失败，可直接在本机补传：

```bash
bash scripts/sync-gitee-release.sh v0.2.0
```

---

## 三、客户端内置的发布态能力

- **自动更新（`src-tauri/src/updater.rs`）**：仅在启用 `--features updater` 时编译，开发模式（`npm run app`）零密钥门槛；启动 20 秒后首次静默检查，此后每 6 小时轮询一次；托盘菜单可手动「检查更新」。检查阶段 12 秒超时防卡死，下载安装阶段独立 15 分钟超时保障弱网完整下载。
- **macOS 安装位置保护**：若用户直接在挂载的 `.dmg` 或 `AppTranslocation` 沙盒中打开，控制台胶囊会提示「请先拖进应用程序再打开」，点击按钮即可一键定位并打开 `/Applications`。
- **开机自启动（`tauri-plugin-autostart`）**：正式版在正确安装路径下首次启动默认开启一次（可通过托盘勾选随时关闭），开发版禁用以防误登记测试二进制。
