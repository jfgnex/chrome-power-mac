# ChromePower (macOS Apple Silicon 原生版)

基于开源项目 [`zmzimpl/chrome-power-app`](https://github.com/zmzimpl/chrome-power-app)（AGPL-3.0 协议）深度重构的 **macOS Apple Silicon (`darwin-arm64`) 原生态** 多开指纹浏览器桌面端工作站。

## 直接下载安装包（macOS M1 / M2 / M3 / M4）

- **最新正式版（`.dmg` / `.zip`）**：前往 [GitHub Releases 页面](https://github.com/jfgnex/chrome-power-mac/releases/latest) 直接下载 `ChromePower-2.0.0-arm64-mac-*.dmg`。
- 双击 `.dmg` 将 `ChromePower.app` 拖入「应用程序（`/Applications`）」目录即可使用。
- 若首次打开提示“无法验证开发者”或“文件已损坏”（因开源构建未做苹果公证），在终端运行一次以下命令即可：
  ```bash
  xattr -cr /Applications/ChromePower.app
  ```

---

- 仅专注 macOS M 系列（Apple Silicon `arm64`）原生架构，全面剥离 Windows 遗留代码与原生 `sqlite3` C++ 编译依赖。
- 采用 **Electron 45 (`arm64`) + Node 内置 `node:sqlite` + 重编译 `window-addon.node` (`arm64`)** 底座。
- 集成 [`adryfish/fingerprint-chromium`](https://github.com/adryfish/fingerprint-chromium)（`arm64`）底层 C++ 指纹隔离内核与全套管理界面。

---

## 核心特性

### 1. 浏览器窗口与指纹防关联
- **多版本内核管理中心**：支持在「设置与内核」一键拉取并安装 `adryfish/fingerprint-chromium` macOS arm64 DMG 内核，亦支持导入本地 `.dmg` / `.app` 或切换本机 `Google Chrome.app`。
- **完整指纹参数体系**：Seed 种子、OS 平台/版本、浏览器品牌/版本、User-Agent、语言/界面语言、时区、经纬度、WebRTC 策略（替换出口 IP / 仅禁用非代理 UDP / 禁用）、屏幕分辨率与 DPR、Canvas/WebGL/AudioContext/ClientRects/字体隔离、硬件并发、内存、设备名、MAC 地址与端口扫描防护。
- **高效窗口工作流**：常用置顶、智能检索、克隆窗口、1–1000 批量创建、AdsPower/Excel 导入导出、回收站恢复与彻底清理。

### 2. 代理 IP 管理与防泄漏控制
- **全协议代理池**：支持 `HTTP`、`HTTPS`、`SOCKS5`（含 UDP 开关）、`SSH 隧道` 与 **API 动态提取**（支持重复检测与历史 IP 过滤、Refresh URL 刷新、多种 IP 归属通道 `IP2Location / GeoIP / ipinfo / ip-api`）。
- **三重防泄漏熔断**：断网禁止打开、出口 IP 变化禁止打开、出口国家变化禁止打开。
- **省流与资源绕过策略**：自定义域名 + 资源类型直连规则（Facebook/X/Google 一键预设）、全局禁图白名单、禁音视频与静音控制。

### 3. 工作台、伴侣扩展与云同步
- **内置窗口工作台 (`/start`)**：展示实时出口 IP/地区/时区/连通性延迟，集成平台账号密码复制与 **实时 6 位 2FA TOTP 动态码**。
- **自研 MV3 伴侣扩展 (`ChromePower Helper`)**：请求级省流禁图/禁媒体拦截、2FA 动态码弹窗与一键填充、标签页与书签同步。
- **数据同步与 Cookie Robot**：本地 ZIP 环境快照、WebDAV / S3 / Cloudflare R2 / Aliyun OSS 云端备份恢复、Cookie Robot 自动暖号与 macOS 多显示器宫格排列。

### 4. macOS 原生 UI 体验
- `hiddenInset` 原生红绿灯标题栏 + `sidebar` 毛玻璃（Vibrancy）侧边栏。
- 跟随 macOS 系统深浅色外观自动切换（支持手动覆盖浅色 / 深色 / 跟随系统）。

---

## 本地开发与打包（Apple Silicon macOS）

环境要求：macOS Apple Silicon (M1/M2/M3/M4)、Node.js 22+（支持内置 `node:sqlite`）、Xcode Command Line Tools。

```bash
# 1. 安装依赖（自动处理 macOS arm64 签名与浏览器列表）
npm install

# 2. 编译 macOS arm64 原生窗口管理插件 window-addon.node
npm run build:native-addon

# 3. 类型检查与构建
npm run typecheck
npm run build

# 4. 本地运行开发模式
npm run watch

# 5. 打包 Apple Silicon arm64 DMG 与 ZIP（输出到 dist/）
npm run package
```

---

## 本地 REST API

应用启动后在 `http://127.0.0.1:49156` 提供本地自动化控制接口（支持开启 Bearer Token 鉴权），可直接配合 `puppeteer-core` / `playwright` 接管已启动的指纹浏览器实例：

- `POST /profiles/list`：获取全部窗口列表
- `POST /profiles/open`：启动窗口并返回 `webSocketDebuggerUrl`
- `POST /profiles/close`：关闭运行中的窗口
- `POST /profiles/create` / `POST /profiles/update` / `POST /profiles/delete`

---

## 开源协议与致谢

本项目基于 AGPL-3.0 协议开源，保留并致谢以下上游项目：
- [`zmzimpl/chrome-power-app`](https://github.com/zmzimpl/chrome-power-app)（原始项目底座）
- [`adryfish/fingerprint-chromium`](https://github.com/adryfish/fingerprint-chromium)（开源底层指纹 Chromium 内核）

如需二次修改或分发，请严格遵守 `LICENSE`（AGPL-3.0）条款保持开源。
