<div align="center">
  <img src="src/assets/app-icon.png" alt="窗边四季图标" width="88" />
  <h1>窗边四季 · WindowSnow</h1>
  <p><strong>把四季的雪、樱、萤、叶，铺满你正在工作的每一个窗口顶沿与底部栏</strong></p>
  <p>基于 Rust + Tauri v2 构建 · 零敏感权限纯本地运行 · macOS &amp; Windows 双平台支持</p>
  <p>
    <a href="https://github.com/LionZLH/window-snow/releases/latest">
      <img src="https://img.shields.io/github/v/release/LionZLH/window-snow?color=2563eb&label=Download&style=for-the-badge" alt="Download Latest" />
    </a>
    <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-2563eb?style=for-the-badge" alt="Platform" />
    <img src="https://img.shields.io/badge/License-Noncommercial%201.0-4b5563?style=for-the-badge" alt="License" />
  </p>
  <p>
    <a href="#-下载安装">📥 下载安装包</a> ·
    <a href="#-核心功能一览">✨ 核心功能</a> ·
    <a href="#%EF%B8%8F-本地开发与自编译">🛠️ 自行编译</a> ·
    <a href="#-隐私与权限">🔒 隐私安全</a> ·
    <a href="#-关于作者">📺 抖音 / 联系作者</a>
  </p>
</div>

---

## ✨ 核心功能一览

- **零权限原生桌面穿透**：macOS（`CoreGraphics` + Dock 几何推算）与 Windows（`DWM Extended Frame Bounds` + `Shell_TrayWnd` 任务栏 + `GetAsyncKeyState` 零挂钩打字共振）均**无需系统录屏或辅助功能权限**，鼠标 100% 穿透不挡操作。
- **四季差异化真实物理**：
  - **冬 · 窗边雪**：多形态晶莹冰晶飘落，窗沿真实安息角堆厚至 `130px`，鼠标推雪可滚成 3D 大雪球、从窗角摔碎；
  - **春 · 窗边樱**：3D 翻转漂浮樱花瓣与浅层花瓣堆积，鼠标轻掠即起樱风旋舞；
  - **夏 · 窗边萤**：夜间不堆积，360° 自主巡游、偶停窗沿小憩，鼠标化身暖灯聚萤或轻划炸开星芒；
  - **秋 · 窗边叶**：飒爽红枫与银杏落叶，干燥落叶松散堆叠，阵风掠过成片卷起。
- **双端交互共振**：
  - **隐形光标风场与扫雪**：推雪量、扬雪粒子与雪雾大小严格按实际积层厚度与体积守恒；
  - **跨窗口双向衔接与晃窗雪崩**：上下拖窗合并交接积雪，剧烈摇晃或最小化窗口时从外角倾泻雪瀑；
  - **打字声波共振**：码字时沿活动窗顶沿掠过微光脉动，雪冠跳珠、窗顶来客微晃、雪球微颤、底栏炉火助燃；
  - **12 位 Q 版动态来客 & 图鉴**：四季各 3 位独立行为的来客，支持跨窗飞翔、惊飞与落雪弹跳；
  - **四季声景电台 + 可移动底栏摆件**：实时合成炉火/细雨/虫鸣/风声/八音盒旋律，在 Dock / 任务栏顶沿点亮可左右推动的实体摆件；
  - **20 秒沉浸式「窗边小憩」**：定时温柔敞开窗幕提示喝水远眺，守护专注节奏；
  - **内置自动更新**：通过 GitHub Releases 检测新版本，确认后即可无感升级。

---

## 📥 下载安装

前往 [**GitHub Releases 发布页**](https://github.com/LionZLH/window-snow/releases/latest) 下载对应安装包，双击即可使用：

| 系统环境 | 下载文件名 | 适用设备 |
| :--- | :--- | :--- |
| **macOS (Apple Silicon)** | `*_aarch64.dmg` | M1 / M2 / M3 / M4 系列芯片 Mac |
| **macOS (Intel)** | `*_x64.dmg` | Intel 处理器 Mac |
| **Windows (64位)** | `*_x64-setup.exe` | Windows 10 / 11 系统一键安装 |

<details>
<summary>💡 <strong>首次打开遇到系统拦截怎么办？（点此展开 10 秒解决指南）</strong></summary>

* **macOS 首次打开**：先将 **WindowSnow** 拖进「应用程序」再打开；若提示「无法验证开发者」，前往 **系统设置 → 隐私与安全性** 拉到底部点击 **「仍要打开」**；若提示「已损坏」，打开终端执行：
  ```bash
  xattr -dr com.apple.quarantine /Applications/WindowSnow.app
  ```
* **Windows 首次打开**：若 SmartScreen 提示保护，点击 **「更多信息」→「仍要运行」** 即可。

</details>

---

## 🛠️ 本地开发与自编译

公开仓库代码可直接编译运行（**自编译版本默认同样启用自动更新，方便接收后续新功能推送**）：

```bash
# 1. 克隆仓库
git clone https://github.com/LionZLH/window-snow.git
cd window-snow

# 2. 安装前端依赖
npm install

# 3. 浏览器物理调试台（端口 1422）
npm run dev

# 4. 启动桌面原生穿透版
npm run app

# 5. 构建本机安装包
npm run tauri build
```

---

## 🔒 隐私与权限

**不联网、不上传、不记录任何键盘输入内容。** 没有账号体系，也没有用户行为追踪。唯一的网络请求是自动「检查更新」（访问 GitHub Releases）。

- **无需录屏或辅助功能权限**：仅读取系统窗口几何坐标与空闲时间间隔用于物理遮挡和打字脉动，绝不读取窗口内容或按键字符。
- **全屏看片/演示自动避让**：检测到独占全屏应用时自动隐藏覆盖层并降低资源占用。

---

## 📺 关于作者

<table>
  <tr>
    <td width="160" align="center">
      <img src="src/assets/douyin-qr.webp" alt="EVAN的AI实验室 抖音二维码" width="136" />
    </td>
    <td>
      <strong>EVAN的AI实验室</strong>（抖音号：<code>EvanAiLab</code>）<br/>
      AI 加持的全栈设计师 · 更多桌面效率工具、拟物硬件设计与限定商业版更新欢迎关注。<br/><br/>
      • 开源主仓库：<a href="https://github.com/LionZLH/window-snow">LionZLH/window-snow</a><br/>
      • 商用授权 / 商业定制联系：<a href="https://github.com/LionZLH/window-snow/issues">GitHub Issues</a>
    </td>
  </tr>
</table>

---

## 📄 授权协议

本项目采用 [**PolyForm Noncommercial License 1.0.0**](LICENSE)：

- ✅ **个人学习、研究、娱乐及非商业传播与使用：完全免费**
- ❌ **严禁任何商业用途**（公司内部部署、集成进商业产品、收费分发、商业定制或二改售卖等，均须事先获得作者书面授权）

<p align="center">
  <br/>
  如果「窗边四季」有陪伴和治愈到你，欢迎在右上角点一颗 ⭐️ <strong>Star</strong> 支持！
</p>
