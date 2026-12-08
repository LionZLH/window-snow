mod active_win;
mod updater;

use active_win::{CursorPos, DesktopWindow, OverlayOrigin};
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Condvar, LazyLock, Mutex};
use std::time::{Duration, Instant};
#[cfg(target_os = "macos")]
use tauri::image::Image;
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, PhysicalPosition, Position, Runtime, WebviewWindow,
};
#[cfg(not(target_os = "macos"))]
use tauri::{PhysicalSize, Size};

static OVERLAY_ORIGIN: Mutex<Option<OverlayOrigin>> = Mutex::new(None);
static FRONTEND_READY: AtomicBool = AtomicBool::new(false);
static PANEL_PLACED_ONCE: AtomicBool = AtomicBool::new(false);
static AUTOSTART_NOTICE: AtomicBool = AtomicBool::new(false);

static RUN_GATE: LazyLock<(Mutex<bool>, Condvar)> = LazyLock::new(|| (Mutex::new(true), Condvar::new()));

struct AutostartMenu(CheckMenuItem<tauri::Wry>);

struct TrayHandles {
    status_item: MenuItem<tauri::Wry>,
    light: CheckMenuItem<tauri::Wry>,
    normal: CheckMenuItem<tauri::Wry>,
    heavy: CheckMenuItem<tauri::Wry>,
    fs_pause: CheckMenuItem<tauri::Wry>,
    pause: CheckMenuItem<tauri::Wry>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopFrame {
    windows: Vec<DesktopWindow>,
    native_fullscreen: bool,
    menu_bar_bottom: f64,
    key_seq: u32,
    cursor: Option<CursorPos>,
}

fn current_overlay_origin() -> Option<OverlayOrigin> {
    OVERLAY_ORIGIN.lock().ok().and_then(|g| *g)
}

#[tauri::command]
fn ready(window: WebviewWindow) -> Result<DesktopFrame, String> {
    FRONTEND_READY.store(true, Ordering::Release);
    place_overlay(&window)?;
    window
        .set_ignore_cursor_events(true)
        .map_err(|e| e.to_string())?;
    window.show().map_err(|e| e.to_string())?;
    configure_native_overlay(&window);

    let origin = current_overlay_origin();
    let scan = origin.map(active_win::query_visible_windows);
    Ok(DesktopFrame {
        windows: scan.as_ref().map(|s| s.windows.clone()).unwrap_or_default(),
        native_fullscreen: scan.as_ref().is_some_and(|s| s.native_fullscreen),
        menu_bar_bottom: scan.as_ref().map(|s| s.menu_bar_bottom).unwrap_or(0.0),
        key_seq: 1,
        cursor: origin.and_then(active_win::cursor_logical),
    })
}

#[tauri::command]
fn snapshot() -> DesktopFrame {
    let origin = current_overlay_origin();
    let scan = origin.map(active_win::query_visible_windows);
    DesktopFrame {
        windows: scan.as_ref().map(|s| s.windows.clone()).unwrap_or_default(),
        native_fullscreen: scan.as_ref().is_some_and(|s| s.native_fullscreen),
        menu_bar_bottom: scan.as_ref().map(|s| s.menu_bar_bottom).unwrap_or(0.0),
        key_seq: 1,
        cursor: origin.and_then(active_win::cursor_logical),
    }
}

#[tauri::command]
fn set_intensity_from_panel(app: tauri::AppHandle, mode: String) {
    set_intensity_checks(&app, &mode);
}

#[tauri::command]
fn set_paused_from_panel(app: tauri::AppHandle, paused: bool) {
    apply_pause_state(&app, paused);
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

#[allow(dead_code)]
fn spawn_reaped(mut cmd: std::process::Command) {
    if let Ok(mut child) = cmd.spawn() {
        #[cfg(unix)]
        std::thread::spawn(move || {
            let _ = child.wait();
        });
        #[cfg(not(unix))]
        let _ = &mut child;
    }
}

/// macOS：未拖进「应用程序」直接在 DMG 内或 AppTranslocation 隔离目录运行时给出提示
fn install_location_issue_inner() -> Option<String> {
    #[cfg(target_os = "macos")]
    {
        let exe = std::env::current_exe().ok()?;
        let s = exe.to_string_lossy();
        if s.starts_with("/Volumes/") || s.contains("/AppTranslocation/") {
            return Some("请先将窗边四季拖进「应用程序」文件夹，再从那里打开".into());
        }
    }
    None
}

#[tauri::command]
fn install_location_issue() -> Option<String> {
    install_location_issue_inner()
}

#[allow(dead_code)]
pub(crate) fn has_install_location_issue() -> Option<String> {
    install_location_issue_inner()
}

#[tauri::command]
fn reveal_install_target() {
    #[cfg(target_os = "macos")]
    {
        let app = std::env::current_exe().ok().and_then(|exe| {
            exe.ancestors()
                .find(|p| p.extension().is_some_and(|x| x == "app"))
                .map(|p| p.to_path_buf())
        });
        if let Some(app) = app.filter(|p| p.starts_with("/Volumes/")) {
            let mut cmd = std::process::Command::new("/usr/bin/open");
            cmd.arg("-R").arg(&app);
            spawn_reaped(cmd);
        }
        let mut cmd = std::process::Command::new("/usr/bin/open");
        cmd.arg("/Applications");
        spawn_reaped(cmd);
    }
}

#[cfg(target_os = "macos")]
fn macos_major() -> u32 {
    static V: std::sync::OnceLock<u32> = std::sync::OnceLock::new();
    *V.get_or_init(|| {
        std::process::Command::new("/usr/bin/sw_vers")
            .arg("-productVersion")
            .output()
            .ok()
            .and_then(|o| String::from_utf8(o.stdout).ok())
            .and_then(|s| s.trim().split('.').next().and_then(|m| m.parse().ok()))
            .unwrap_or(0)
    })
}

#[tauri::command]
fn can_open_login_items() -> bool {
    if cfg!(windows) {
        return true;
    }
    #[cfg(target_os = "macos")]
    if macos_major() >= 13 {
        return true;
    }
    false
}

#[tauri::command]
fn open_login_items() -> bool {
    if !can_open_login_items() {
        return false;
    }
    #[cfg(target_os = "macos")]
    {
        let mut cmd = std::process::Command::new("/usr/bin/open");
        cmd.arg("x-apple.systempreferences:com.apple.LoginItems-Settings.extension");
        spawn_reaped(cmd);
    }
    #[cfg(windows)]
    {
        let explorer = std::env::var_os("SystemRoot")
            .map(|r| std::path::PathBuf::from(r).join("explorer.exe"))
            .unwrap_or_else(|| std::path::PathBuf::from("explorer.exe"));
        let mut cmd = std::process::Command::new(explorer);
        cmd.arg("ms-settings:startupapps");
        spawn_reaped(cmd);
    }
    true
}

fn can_autostart() -> bool {
    !cfg!(debug_assertions) && install_location_issue().is_none()
}

fn autostart_label() -> &'static str {
    if cfg!(debug_assertions) {
        "开机时自动启动（打包后的版本可用）"
    } else if install_location_issue().is_some() {
        "开机时自动启动（请先拖进应用程序）"
    } else {
        "开机时自动启动"
    }
}

fn autostart_enabled(app: &AppHandle) -> bool {
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch().is_enabled().unwrap_or(false)
}

fn autostart_first_run(app: &AppHandle) {
    if !can_autostart() {
        return;
    }
    let Ok(dir) = app.path().app_data_dir() else {
        return;
    };
    let marker = dir.join("autostart-init");
    if marker.exists() {
        return;
    }
    use tauri_plugin_autostart::ManagerExt;
    let ok = app.autolaunch().enable().is_ok();
    let _ = std::fs::create_dir_all(&dir);
    let _ = std::fs::write(&marker, if ok { "on" } else { "failed" });
    if ok {
        AUTOSTART_NOTICE.store(true, Ordering::Relaxed);
    }
}

fn toggle_autostart(app: &AppHandle) {
    use tauri_plugin_autostart::ManagerExt;
    let manager = app.autolaunch();
    let was = manager.is_enabled().unwrap_or(false);
    let _ = if was {
        manager.disable()
    } else {
        manager.enable()
    };
    let now = manager.is_enabled().unwrap_or(was);
    if let Some(m) = app.try_state::<AutostartMenu>() {
        let _ = m.0.set_checked(now);
    }
}

#[tauri::command]
fn take_autostart_notice() -> bool {
    AUTOSTART_NOTICE.swap(false, Ordering::Relaxed)
}

#[allow(dead_code)]
pub(crate) fn show_panel_window<R: Runtime>(app: &AppHandle<R>) {
    toggle_panel_window(app, true);
}

fn apply_pause_state(app: &tauri::AppHandle, paused: bool) {
    set_running(!paused);
    if let Some(h) = app.try_state::<TrayHandles>() {
        let _ = h.pause.set_checked(paused);
    }
    if let Some(win) = app.get_webview_window("main") {
        if paused {
            let _ = win.hide();
        } else {
            let _ = place_overlay(&win);
            let _ = win.show();
        }
    }
    let _ = app.emit_to("main", "snow-command", serde_json::json!({ "type": "pause", "value": paused }));
    let _ = app.emit_to("panel", "panel-sync", serde_json::json!({ "paused": paused }));
}

/// 唤出或隐藏「冬夜电台」悬浮胶囊窗（首次打开自动停靠在屏幕右上角菜单栏正下方）
fn toggle_panel_window<R: Runtime>(app: &AppHandle<R>, force_show: bool) {
    let Some(panel) = app.get_webview_window("panel") else {
        return;
    };
    let visible = panel.is_visible().unwrap_or(false);
    if visible && !force_show {
        let _ = panel.hide();
        return;
    }

    if !PANEL_PLACED_ONCE.swap(true, Ordering::Relaxed) {
        if let Ok(Some(mon)) = panel.primary_monitor() {
            let scale = mon.scale_factor().max(0.25);
            let work = mon.work_area();
            let px = work.position.x + work.size.width as i32 - (368.0 * scale).round() as i32;
            let py = work.position.y + (10.0 * scale).round() as i32;
            let _ = panel.set_position(Position::Physical(PhysicalPosition::new(px, py)));
        }
    }

    #[cfg(target_os = "macos")]
    {
        let p = panel.clone();
        let _ = panel.run_on_main_thread(move || unsafe {
            if let Ok(raw) = p.ns_window() {
                let ns = raw as *mut objc2::runtime::AnyObject;
                if !ns.is_null() {
                    let _: () = objc2::msg_send![ns, setLevel: 26isize];
                    let _: () = objc2::msg_send![ns, setHidesOnDeactivate: false];
                }
            }
        });
    }

    let _ = panel.show();
    let _ = panel.set_focus();
}

fn place_overlay(window: &WebviewWindow) -> Result<(), String> {
    let monitor = window
        .primary_monitor()
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "找不到主显示器".to_string())?;

    let scale = monitor.scale_factor().max(0.25);
    let mpos = *monitor.position();
    let msize = *monitor.size();
    let work = monitor.work_area();

    let mon_x = mpos.x as f64 / scale;
    let mon_y = mpos.y as f64 / scale;
    let mon_w = msize.width as f64 / scale;
    let mon_h = msize.height as f64 / scale;
    let work_x = work.position.x as f64 / scale;
    let work_y = work.position.y as f64 / scale;
    let work_w = work.size.width as f64 / scale;
    let work_h = work.size.height as f64 / scale;

    #[cfg(not(target_os = "macos"))]
    {
        // 底部留 1px 余量，避免 Windows DWM 将全屏透明置顶覆盖层误判为独占全屏应用
        let target_h = msize.height.saturating_sub(1);
        let cur_pos = window.outer_position().map_err(|e| e.to_string())?;
        let cur_size = window.outer_size().map_err(|e| e.to_string())?;
        if cur_pos.x != mpos.x || cur_pos.y != mpos.y {
            window
                .set_position(Position::Physical(PhysicalPosition::new(mpos.x, mpos.y)))
                .map_err(|e| e.to_string())?;
        }
        if cur_size.width != msize.width || cur_size.height != target_h {
            window
                .set_size(Size::Physical(PhysicalSize::new(msize.width, target_h)))
                .map_err(|e| e.to_string())?;
        }
    }

    let _ = window.set_visible_on_all_workspaces(true);
    let _ = window.set_ignore_cursor_events(true);

    if let Ok(mut g) = OVERLAY_ORIGIN.lock() {
        *g = Some(OverlayOrigin {
            x: mon_x,
            y: mon_y,
            w: mon_w,
            h: mon_h,
            mon_x,
            mon_y,
            mon_w,
            mon_h,
            work_x,
            work_y,
            work_w,
            work_h,
            scale,
        });
    }

    configure_native_overlay(window);
    Ok(())
}

fn sync_actual_origin(window: &WebviewWindow) {
    let (Ok(inner_pos), Ok(inner_size), Ok(scale)) = (
        window.inner_position(),
        window.inner_size(),
        window.scale_factor(),
    ) else {
        return;
    };
    if scale <= 0.0 || inner_size.width == 0 || inner_size.height == 0 {
        return;
    }
    let (mon_x, mon_y, mon_w, mon_h, work_x, work_y, work_w, work_h) = match window.primary_monitor() {
        Ok(Some(m)) => {
            let ms = m.scale_factor().max(0.25);
            let mp = *m.position();
            let mz = *m.size();
            let mw = m.work_area();
            (
                mp.x as f64 / ms,
                mp.y as f64 / ms,
                mz.width as f64 / ms,
                mz.height as f64 / ms,
                mw.position.x as f64 / ms,
                mw.position.y as f64 / ms,
                mw.size.width as f64 / ms,
                mw.size.height as f64 / ms,
            )
        }
        _ => {
            let ix = inner_pos.x as f64 / scale;
            let iy = inner_pos.y as f64 / scale;
            let iw = inner_size.width as f64 / scale;
            let ih = inner_size.height as f64 / scale;
            (ix, iy, iw, ih, ix, iy, iw, ih)
        }
    };
    if let Ok(mut g) = OVERLAY_ORIGIN.lock() {
        *g = Some(OverlayOrigin {
            x: inner_pos.x as f64 / scale,
            y: inner_pos.y as f64 / scale,
            w: inner_size.width as f64 / scale,
            h: inner_size.height as f64 / scale,
            mon_x,
            mon_y,
            mon_w,
            mon_h,
            work_x,
            work_y,
            work_w,
            work_h,
            scale,
        });
    }
}

fn configure_native_overlay(window: &WebviewWindow) {
    #[cfg(target_os = "macos")]
    {
        let w = window.clone();
        let _ = window.run_on_main_thread(move || unsafe {
            #[repr(C)]
            #[derive(Clone, Copy)]
            struct NSPoint {
                x: f64,
                y: f64,
            }
            #[repr(C)]
            #[derive(Clone, Copy)]
            struct NSSize {
                width: f64,
                height: f64,
            }
            #[repr(C)]
            #[derive(Clone, Copy)]
            struct NSRect {
                origin: NSPoint,
                size: NSSize,
            }
            unsafe impl objc2::encode::Encode for NSPoint {
                const ENCODING: objc2::encode::Encoding =
                    objc2::encode::Encoding::Struct("CGPoint", &[f64::ENCODING, f64::ENCODING]);
            }
            unsafe impl objc2::encode::Encode for NSSize {
                const ENCODING: objc2::encode::Encoding =
                    objc2::encode::Encoding::Struct("CGSize", &[f64::ENCODING, f64::ENCODING]);
            }
            unsafe impl objc2::encode::Encode for NSRect {
                const ENCODING: objc2::encode::Encoding =
                    objc2::encode::Encoding::Struct("CGRect", &[NSPoint::ENCODING, NSSize::ENCODING]);
            }

            let Ok(raw) = w.ns_window() else {
                return;
            };
            let ns = raw as *mut objc2::runtime::AnyObject;
            if ns.is_null() {
                return;
            }
            let _: () = objc2::msg_send![ns, setLevel: 25isize];
            let _: () = objc2::msg_send![ns, setHidesOnDeactivate: false];
            let _: () = objc2::msg_send![ns, setHasShadow: false];
            let behavior: usize = (1 << 0) | (1 << 4) | (1 << 6) | (1 << 8);
            let _: () = objc2::msg_send![ns, setCollectionBehavior: behavior];

            let screen: *mut objc2::runtime::AnyObject = objc2::msg_send![ns, screen];
            if !screen.is_null() {
                let s_frame: NSRect = objc2::msg_send![screen, frame];
                let _: () = objc2::msg_send![ns, setFrame: s_frame, display: true];
            }
            sync_actual_origin(&w);
        });
    }
    #[cfg(windows)]
    {
        let _ = window.set_always_on_top(true);
        let _ = window.set_skip_taskbar(true);
        let _ = window.set_ignore_cursor_events(true);
        if let Ok(hwnd_raw) = window.hwnd() {
            unsafe {
                #[link(name = "user32")]
                extern "system" {
                    fn GetWindowLongW(hwnd: *mut std::ffi::c_void, n_index: i32) -> i32;
                    fn SetWindowLongW(hwnd: *mut std::ffi::c_void, n_index: i32, dw_new_long: i32) -> i32;
                    fn SetWindowPos(
                        hwnd: *mut std::ffi::c_void,
                        hwnd_insert_after: *mut std::ffi::c_void,
                        x: i32,
                        y: i32,
                        cx: i32,
                        cy: i32,
                        u_flags: u32,
                    ) -> i32;
                }
                const GWL_EXSTYLE: i32 = -20;
                const WS_EX_TOOLWINDOW: i32 = 0x0000_0080;
                const WS_EX_TRANSPARENT: i32 = 0x0000_0020;
                const WS_EX_LAYERED: i32 = 0x0008_0000;
                const WS_EX_NOACTIVATE: i32 = 0x0800_0000;
                const SWP_NOMOVE: u32 = 0x0002;
                const SWP_NOSIZE: u32 = 0x0001;
                const SWP_NOACTIVATE: u32 = 0x0010;
                const SWP_FRAMECHANGED: u32 = 0x0020;
                let hwnd_topmost = -1isize as *mut std::ffi::c_void;
                let h = (hwnd_raw.0 as usize) as *mut std::ffi::c_void;
                let cur = GetWindowLongW(h, GWL_EXSTYLE);
                let _ = SetWindowLongW(
                    h,
                    GWL_EXSTYLE,
                    cur | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT | WS_EX_LAYERED,
                );
                let _ = SetWindowPos(
                    h,
                    hwnd_topmost,
                    0,
                    0,
                    0,
                    0,
                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED,
                );
            }
        }
    }
}

fn windows_moved(a: &[DesktopWindow], b: &[DesktopWindow]) -> bool {
    if a.len() != b.len() {
        return true;
    }
    a.iter().zip(b.iter()).any(|(x, y)| {
        x.id != y.id
            || (x.x - y.x).abs() > 0.35
            || (x.y - y.y).abs() > 0.35
            || (x.w - y.w).abs() > 0.35
            || (x.h - y.h).abs() > 0.35
    })
}

fn cursor_moved(a: &Option<CursorPos>, b: &Option<CursorPos>) -> bool {
    match (a, b) {
        (None, None) => false,
        (Some(_), None) | (None, Some(_)) => true,
        (Some(p), Some(q)) => (p.x - q.x).abs() > 1.5 || (p.y - q.y).abs() > 1.5,
    }
}

fn start_desktop_tracker(app: tauri::AppHandle) {
    let _ = std::thread::Builder::new()
        .name("desktop-snow-tracker".into())
        .spawn(move || {
            active_win::init_polling_thread();
            let mut last_wins: Vec<DesktopWindow> = Vec::new();
            let mut last_fs = false;
            let mut last_cursor: Option<CursorPos> = None;
            let mut last_status_label = String::new();
            let mut last_key_idle = 999.0f64;
            let mut key_seq: u32 = 1;
            let mut last_key_trigger = Instant::now() - Duration::from_secs(1);
            let mut fast_until = Instant::now();
            let mut key_fast_until = Instant::now();
            let mut last_tick = Instant::now();
            let mut last_monitor_check = Instant::now();

            loop {
                {
                    let (lock, cvar) = &*RUN_GATE;
                    let Ok(mut running) = lock.lock() else {
                        return;
                    };
                    while !*running {
                        running = match cvar.wait(running) {
                            Ok(g) => g,
                            Err(_) => return,
                        };
                        last_tick = Instant::now();
                    }
                }

                let loop_start = Instant::now();
                let mouse_down = active_win::is_primary_mouse_down();
                if mouse_down {
                    fast_until = loop_start + Duration::from_millis(320);
                }

                let loop_dt = last_tick.elapsed().as_secs_f64();
                last_tick = loop_start;

                // 高频（每 450ms，或在按住鼠标靠近 Dock 边缘时每 90ms）刷新 work_area，
                // 确保拖动 macOS Dock 分隔线改变尺寸时实时跟手同步，不再延迟 15 秒
                let near_dock_edge = last_cursor.as_ref().is_some_and(|c| {
                    current_overlay_origin().is_some_and(|o| {
                        c.y > o.h - 170.0 || c.x < 120.0 || c.x > o.w - 120.0
                    })
                });
                let monitor_interval = if mouse_down && near_dock_edge {
                    Duration::from_millis(90)
                } else {
                    Duration::from_millis(450)
                };
                if last_monitor_check.elapsed() >= monitor_interval {
                    last_monitor_check = loop_start;
                    if let Some(w) = app.get_webview_window("main") {
                        sync_actual_origin(&w);
                    }
                }

                let Some(origin) = current_overlay_origin() else {
                    std::thread::sleep(Duration::from_millis(30));
                    continue;
                };

                let scan = active_win::query_visible_windows(origin);
                let cursor = active_win::cursor_logical(origin);

                // 100% 无漏检按键脉冲判定：若无新按键，idle_secs 会线性增加 loop_dt；
                // 只要 idle_secs <= loop_dt + 0.03 且显著小于预期递增后的旧值，说明本轮刚敲下了键盘！
                let mut key_fired = false;
                if let Some(idle_secs) = active_win::seconds_since_last_keydown() {
                    let expected_if_no_key = last_key_idle + loop_dt * 0.55;
                    if idle_secs <= loop_dt + 0.035
                        && idle_secs < expected_if_no_key
                        && last_key_trigger.elapsed() >= Duration::from_millis(75)
                    {
                        let strength = if last_key_idle > 0.55 { 2 } else { 1 };
                        key_seq = key_seq.wrapping_add(strength);
                        last_key_trigger = Instant::now();
                        key_fast_until = Instant::now() + Duration::from_millis(450);
                        key_fired = true;
                    }
                    last_key_idle = idle_secs;
                }

                let w_changed = windows_moved(&last_wins, &scan.windows) || last_fs != scan.native_fullscreen;
                let c_changed = cursor_moved(&last_cursor, &cursor);

                if w_changed {
                    fast_until = Instant::now() + Duration::from_millis(700);
                    let app_win_count = scan.windows.iter().filter(|w| !w.is_dock).count();
                    let has_dock = scan.windows.iter().any(|w| w.is_dock);
                    let next_label = if scan.native_fullscreen {
                        "沉浸全屏自动避让中".to_string()
                    } else if has_dock {
                        format!("正覆盖 {} 个窗口 + Dock 栏", app_win_count)
                    } else {
                        format!("正覆盖 {} 个桌面窗口", app_win_count)
                    };
                    if next_label != last_status_label {
                        last_status_label = next_label.clone();
                        if let Some(handles) = app.try_state::<TrayHandles>() {
                            let _ = handles.status_item.set_text(format!("积雪范围：{next_label}"));
                        }
                        let _ = app.emit_to("panel", "panel-sync", serde_json::json!({ "statusText": next_label }));
                    }
                }

                if w_changed || c_changed || key_fired {
                    last_wins = scan.windows.clone();
                    last_fs = scan.native_fullscreen;
                    last_cursor = cursor;
                    let _ = app.emit_to(
                        "main",
                        "desktop-frame",
                        DesktopFrame {
                            windows: scan.windows,
                            native_fullscreen: scan.native_fullscreen,
                            menu_bar_bottom: scan.menu_bar_bottom,
                            key_seq,
                            cursor,
                        },
                    );
                }

                // 精准帧截止时间节拍：按下鼠标或拖动窗口时锁 8ms (~120Hz) 极低延迟追踪，
                // 彻底消除 55ms 起步滞后与 21ms 拍频抖动，让窗口顶部堆积元素紧贴跟手！
                let now = Instant::now();
                let target_interval = if mouse_down || now < fast_until {
                    Duration::from_millis(8)
                } else if now < key_fast_until {
                    Duration::from_millis(16)
                } else {
                    Duration::from_millis(32)
                };
                if let Some(rem) = target_interval.checked_sub(loop_start.elapsed()) {
                    std::thread::sleep(rem);
                }
            }
        });
}

fn set_running(running: bool) {
    let (lock, cvar) = &*RUN_GATE;
    if let Ok(mut g) = lock.lock() {
        *g = running;
        if running {
            cvar.notify_all();
        }
    }
}

fn build_edition() -> &'static str {
    if cfg!(debug_assertions) {
        "dev"
    } else if option_env!("WINDOWSNOW_EDITION") == Some("official") {
        "official"
    } else {
        "community"
    }
}

fn build_id() -> Option<&'static str> {
    option_env!("WINDOWSNOW_BUILD_ID").filter(|s| !s.is_empty())
}

#[tauri::command]
fn about_info(app: tauri::AppHandle) -> serde_json::Value {
    serde_json::json!({
        "version": app.package_info().version.to_string(),
        "edition": build_edition(),
        "buildId": build_id(),
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
    })
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let allowed = url == "https://github.com/LionZLH/window-snow"
        || url.starts_with("https://github.com/LionZLH/window-snow/");
    if !allowed {
        return Err("仅支持打开官方项目主页链接".into());
    }
    #[cfg(target_os = "macos")]
    {
        let mut cmd = std::process::Command::new("/usr/bin/open");
        cmd.arg(&url);
        spawn_reaped(cmd);
    }
    #[cfg(windows)]
    {
        let mut cmd = std::process::Command::new("rundll32");
        cmd.args(["url.dll,FileProtocolHandler", &url]);
        spawn_reaped(cmd);
    }
    Ok(())
}

fn open_about_window(app: &tauri::AppHandle) {
    if let Some(win) = app.get_webview_window("about") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        return;
    }
    if let Ok(win) = tauri::WebviewWindowBuilder::new(
        app,
        "about",
        tauri::WebviewUrl::App("about.html".into()),
    )
    .title("关于窗边四季")
    .inner_size(680.0, 446.0)
    .resizable(false)
    .maximizable(false)
    .minimizable(false)
    .background_color(tauri::window::Color(21, 23, 26, 255))
    .center()
    .focused(true)
    .build()
    {
        let _ = win.show();
        let _ = win.set_focus();
    }
}

#[tauri::command]
fn open_about(app: tauri::AppHandle) {
    open_about_window(&app);
}

fn set_intensity_checks(app: &tauri::AppHandle, mode: &str) {
    if let Some(h) = app.try_state::<TrayHandles>() {
        let _ = h.light.set_checked(mode == "light");
        let _ = h.normal.set_checked(mode == "normal");
        let _ = h.heavy.set_checked(mode == "heavy");
    }
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let open_panel = MenuItem::with_id(
        app,
        "open-panel",
        "打开窗边四季控制台…",
        true,
        None::<&str>,
    )?;
    let status_item = MenuItem::with_id(
        app,
        "status",
        "覆盖范围：正在扫描窗口与底部栏…",
        false,
        None::<&str>,
    )?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let light = CheckMenuItem::with_id(app, "intensity-light", "微雪 · 清透细雪", true, false, None::<&str>)?;
    let normal = CheckMenuItem::with_id(app, "intensity-normal", "瑞雪 · 标准冬夜", true, true, None::<&str>)?;
    let heavy = CheckMenuItem::with_id(
        app,
        "intensity-heavy",
        "暴雪 · 漫天纷飞",
        true,
        false,
        None::<&str>,
    )?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let shake = MenuItem::with_id(app, "shake-snow", "抖落全部窗口与 Dock 积雪", true, None::<&str>)?;
    let fs_pause = CheckMenuItem::with_id(
        app,
        "toggle-fs-pause",
        "沉浸全屏（看片/演示）自动避让",
        true,
        true,
        None::<&str>,
    )?;
    let pause = CheckMenuItem::with_id(app, "toggle-pause", "暂停下雪", true, false, None::<&str>)?;
    let sep3 = PredefinedMenuItem::separator(app)?;
    let autostart = CheckMenuItem::with_id(
        app,
        "autostart",
        autostart_label(),
        can_autostart(),
        autostart_enabled(app.handle()),
        None::<&str>,
    )?;
    app.manage(AutostartMenu(autostart.clone()));
    let version = app.package_info().version.to_string();
    let edition = build_edition();
    let update_label = if cfg!(feature = "updater") {
        format!("检查更新（当前 v{version}）")
    } else if edition == "official" {
        format!("v{version} · 官方版（独立发行）")
    } else {
        format!("v{version} · 开发版（不自动更新）")
    };
    let check_update = MenuItem::with_id(
        app,
        "check-update",
        update_label,
        cfg!(feature = "updater"),
        None::<&str>,
    )?;
    let about = MenuItem::with_id(app, "about", "关于窗边四季…", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "退出窗边四季", true, None::<&str>)?;

    app.manage(TrayHandles {
        status_item: status_item.clone(),
        light: light.clone(),
        normal: normal.clone(),
        heavy: heavy.clone(),
        fs_pause: fs_pause.clone(),
        pause: pause.clone(),
    });

    let menu = Menu::with_items(
        app,
        &[
            &open_panel,
            &status_item,
            &sep1,
            &light,
            &normal,
            &heavy,
            &sep2,
            &shake,
            &fs_pause,
            &pause,
            &sep3,
            &autostart,
            &check_update,
            &about,
            &quit,
        ],
    )?;

    // 左键单击托盘图标：直接展开/收起「窗边四季悬浮胶囊」；右键弹出完整菜单
    let mut tray = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("窗边四季 (WindowSnow) · 左键开关控制台 / 右键菜单")
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray_icon, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_panel_window(tray_icon.app_handle(), false);
            }
        })
        .on_menu_event(|app, ev| match ev.id().as_ref() {
            "open-panel" => {
                toggle_panel_window(app, true);
            }
            "intensity-light" => {
                set_intensity_checks(app, "light");
                let _ = app.emit_to("main", "snow-command", serde_json::json!({ "type": "intensity", "value": "light" }));
                let _ = app.emit_to("panel", "panel-sync", serde_json::json!({ "intensity": "light" }));
            }
            "intensity-normal" => {
                set_intensity_checks(app, "normal");
                let _ = app.emit_to("main", "snow-command", serde_json::json!({ "type": "intensity", "value": "normal" }));
                let _ = app.emit_to("panel", "panel-sync", serde_json::json!({ "intensity": "normal" }));
            }
            "intensity-heavy" => {
                set_intensity_checks(app, "heavy");
                let _ = app.emit_to("main", "snow-command", serde_json::json!({ "type": "intensity", "value": "heavy" }));
                let _ = app.emit_to("panel", "panel-sync", serde_json::json!({ "intensity": "heavy" }));
            }
            "shake-snow" => {
                let _ = app.emit_to("main", "snow-command", serde_json::json!({ "type": "shake" }));
            }
            "toggle-fs-pause" => {
                let on = app
                    .try_state::<TrayHandles>()
                    .and_then(|h| h.fs_pause.is_checked().ok())
                    .unwrap_or(true);
                let _ = app.emit_to("main", "snow-command", serde_json::json!({ "type": "fs-auto-pause", "value": on }));
            }
            "toggle-pause" => {
                let paused = app
                    .try_state::<TrayHandles>()
                    .and_then(|h| h.pause.is_checked().ok())
                    .unwrap_or(false);
                apply_pause_state(app, paused);
            }
            "autostart" => {
                toggle_autostart(app);
            }
            "check-update" => {
                toggle_panel_window(app, true);
                updater::check_from_menu(app);
            }
            "about" => {
                open_about_window(app);
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        });

    #[cfg(target_os = "macos")]
    {
        if let Ok(img) = Image::from_bytes(include_bytes!("../icons/tray-template.png")) {
            tray = tray.icon(img).icon_as_template(true);
        } else if let Some(icon) = app.default_window_icon() {
            tray = tray.icon(icon.clone());
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        if let Some(icon) = app.default_window_icon() {
            tray = tray.icon(icon.clone());
        }
    }

    tray.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            apply_pause_state(app, false);
            toggle_panel_window(app, true);
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ));
    updater::attach(builder)
        .invoke_handler(tauri::generate_handler![
            ready,
            snapshot,
            set_intensity_from_panel,
            set_paused_from_panel,
            quit_app,
            updater::check_update,
            updater::install_update,
            updater::app_version,
            updater::updater_enabled,
            install_location_issue,
            reveal_install_target,
            can_open_login_items,
            open_login_items,
            take_autostart_notice,
            about_info,
            open_external_url,
            open_about
        ])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            autostart_first_run(app.handle());
            setup_tray(app)?;

            if let Some(window) = app.get_webview_window("main") {
                let _ = place_overlay(&window);
                let _ = window.set_ignore_cursor_events(true);

                let win_for_events = window.clone();
                window.on_window_event(move |ev| {
                    if matches!(
                        ev,
                        tauri::WindowEvent::ScaleFactorChanged { .. } | tauri::WindowEvent::Resized(_)
                    ) {
                        let _ = place_overlay(&win_for_events);
                    }
                });

                let fallback = window.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_secs(2));
                    if !FRONTEND_READY.load(Ordering::Acquire) {
                        let _ = place_overlay(&fallback);
                        let _ = fallback.set_ignore_cursor_events(true);
                        let _ = fallback.show();
                    }
                });
            }

            // 启动后自动在右上角轻轻弹出「冬夜电台」悬浮胶囊，方便立即调壁炉/八音盒或点击 ✕ 收进状态栏
            let app_handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(450));
                toggle_panel_window(&app_handle, true);
            });

            updater::start(app.handle().clone());
            start_desktop_tracker(app.handle().clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("窗边雪启动失败");
}
