//! 双端零权限获取屏幕上「所有可见常规窗口 + Dock/任务栏托盘」（按真实前后 Z 序排列）与全局鼠标坐标。

use serde::Serialize;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct OverlayOrigin {
    /// 覆盖画布在全局逻辑坐标系中的真实原点与宽高
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    /// 整块物理显示器的逻辑范围（含菜单栏与 Dock）
    pub mon_x: f64,
    pub mon_y: f64,
    pub mon_w: f64,
    pub mon_h: f64,
    /// 系统可用工作区逻辑范围（扣除菜单栏与常驻 Dock/任务栏）
    pub work_x: f64,
    pub work_y: f64,
    pub work_w: f64,
    pub work_h: f64,
    pub scale: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopWindow {
    /// 系统窗口唯一编号（Dock 固定为 0xD0C4_0001）
    pub id: u64,
    /// 相对全屏覆盖层左上角的逻辑坐标（CSS px）
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    /// 顶部圆角半径（macOS 窗口约 16px，macOS Dock 约 22px，Windows 约 8px）
    pub corner_radius: f64,
    /// 是否为桌面 Dock / 任务栏（Dock 层级高于普通窗口，且不开启阅读区净空遮罩）
    pub is_dock: bool,
    pub app_name: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct CursorPos {
    pub x: f64,
    pub y: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowScan {
    /// 按真实 Z 序从前到后排列：若 Dock 可见则排在最前（Z 层级高于普通窗口），随后为最前排活动窗口及各背景窗口
    pub windows: Vec<DesktopWindow>,
    pub native_fullscreen: bool,
    /// 顶部菜单栏安全底线（相对覆盖层的 CSS px），贴顶窗口积雪向上生长不超过该线以免遮挡菜单栏文字
    pub menu_bar_bottom: f64,
}

const MAX_TRACKED_WINDOWS: usize = 24;
pub const DOCK_SURFACE_ID: u64 = 0xD0C4_0001;

pub fn init_polling_thread() {
    #[cfg(windows)]
    win::ensure_thread_dpi_aware();
}

/// 零权限、零内容读取：返回距离最近一次按键敲击经过的秒数（仅用于触发窗顶积雪与窗户微光共振）
pub fn seconds_since_last_keydown() -> Option<f64> {
    #[cfg(target_os = "macos")]
    {
        mac::seconds_since_last_keydown()
    }
    #[cfg(windows)]
    {
        win::seconds_since_last_keydown()
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    {
        None
    }
}

pub fn is_primary_mouse_down() -> bool {
    #[cfg(target_os = "macos")]
    {
        mac::is_primary_mouse_down()
    }
    #[cfg(windows)]
    {
        win::is_primary_mouse_down()
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    {
        false
    }
}

pub fn cursor_logical(overlay: OverlayOrigin) -> Option<CursorPos> {
    #[cfg(target_os = "macos")]
    {
        mac::cursor_logical(overlay)
    }
    #[cfg(windows)]
    {
        win::cursor_logical(overlay)
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    {
        let _ = overlay;
        None
    }
}

pub fn query_visible_windows(overlay: OverlayOrigin) -> WindowScan {
    #[cfg(target_os = "macos")]
    {
        mac::query_visible_windows(overlay)
    }
    #[cfg(windows)]
    {
        win::query_visible_windows(overlay)
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    {
        let _ = overlay;
        WindowScan {
            windows: Vec::new(),
            native_fullscreen: false,
            menu_bar_bottom: 0.0,
        }
    }
}

// ============================================================================
// macOS 实现（CoreGraphics 窗口扫描 + 零权限 Dock 托盘几何推算）
// ============================================================================

#[cfg(target_os = "macos")]
mod mac {
    use super::{CursorPos, DesktopWindow, OverlayOrigin, WindowScan, DOCK_SURFACE_ID, MAX_TRACKED_WINDOWS};
    use std::ffi::{c_char, c_void, CStr};
    use std::sync::{LazyLock, Mutex, OnceLock};
    use std::time::{Duration, Instant};

    type CFTypeRef = *const c_void;

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct CGPoint {
        x: f64,
        y: f64,
    }

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventCreate(source: *const c_void) -> *mut c_void;
        fn CGEventGetLocation(event: *mut c_void) -> CGPoint;
        fn CGWindowListCopyWindowInfo(option: u32, relative_to_window: u32) -> CFTypeRef;
        fn CGEventSourceSecondsSinceLastEventType(state_id: i32, event_type: u32) -> f64;
        fn CGEventSourceButtonState(state_id: i32, button: u32) -> u8;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFArrayGetCount(the_array: CFTypeRef) -> isize;
        fn CFArrayGetValueAtIndex(the_array: CFTypeRef, idx: isize) -> CFTypeRef;
        fn CFDictionaryGetValue(the_dict: CFTypeRef, key: CFTypeRef) -> CFTypeRef;
        fn CFNumberGetValue(number: CFTypeRef, the_type: isize, value_ptr: *mut c_void) -> u8;
        fn CFStringCreateWithCString(alloc: CFTypeRef, c_str: *const c_char, encoding: u32) -> CFTypeRef;
        fn CFStringGetCString(the_string: CFTypeRef, buffer: *mut c_char, buffer_size: isize, encoding: u32) -> u8;
        fn CFGetTypeID(cf: CFTypeRef) -> usize;
        fn CFNumberGetTypeID() -> usize;
        fn CFDictionaryGetTypeID() -> usize;
        fn CFStringGetTypeID() -> usize;
        fn CFRelease(cf: CFTypeRef);
    }

    const K_CF_STRING_ENCODING_UTF8: u32 = 0x0800_0100;
    const K_CF_NUMBER_SINT64_TYPE: isize = 4;
    const K_CF_NUMBER_FLOAT64_TYPE: isize = 6;
    const WINDOW_LIST_OPTS: u32 = (1 << 0) | (1 << 4);

    struct OwnedCf(CFTypeRef);
    impl Drop for OwnedCf {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe { CFRelease(self.0) };
            }
        }
    }

    struct CfKeys {
        layer: usize,
        owner_pid: usize,
        alpha: usize,
        number: usize,
        bounds: usize,
        owner_name: usize,
        x: usize,
        y: usize,
        w: usize,
        h: usize,
    }

    fn make_cf_str(s: &CStr) -> usize {
        unsafe { CFStringCreateWithCString(std::ptr::null(), s.as_ptr(), K_CF_STRING_ENCODING_UTF8) as usize }
    }

    fn keys() -> &'static CfKeys {
        static KEYS: OnceLock<CfKeys> = OnceLock::new();
        KEYS.get_or_init(|| CfKeys {
            layer: make_cf_str(c"kCGWindowLayer"),
            owner_pid: make_cf_str(c"kCGWindowOwnerPID"),
            alpha: make_cf_str(c"kCGWindowAlpha"),
            number: make_cf_str(c"kCGWindowNumber"),
            bounds: make_cf_str(c"kCGWindowBounds"),
            owner_name: make_cf_str(c"kCGWindowOwnerName"),
            x: make_cf_str(c"X"),
            y: make_cf_str(c"Y"),
            w: make_cf_str(c"Width"),
            h: make_cf_str(c"Height"),
        })
    }

    unsafe fn dict_i64(dict: CFTypeRef, key: usize) -> Option<i64> {
        let val = CFDictionaryGetValue(dict, key as CFTypeRef);
        if val.is_null() || CFGetTypeID(val) != CFNumberGetTypeID() {
            return None;
        }
        let mut out: i64 = 0;
        if CFNumberGetValue(val, K_CF_NUMBER_SINT64_TYPE, &mut out as *mut i64 as *mut c_void) != 0 {
            Some(out)
        } else {
            None
        }
    }

    unsafe fn dict_f64(dict: CFTypeRef, key: usize) -> Option<f64> {
        let val = CFDictionaryGetValue(dict, key as CFTypeRef);
        if val.is_null() || CFGetTypeID(val) != CFNumberGetTypeID() {
            return None;
        }
        let mut out: f64 = 0.0;
        if CFNumberGetValue(val, K_CF_NUMBER_FLOAT64_TYPE, &mut out as *mut f64 as *mut c_void) != 0 {
            Some(out)
        } else {
            None
        }
    }

    unsafe fn dict_string(dict: CFTypeRef, key: usize) -> Option<String> {
        let val = CFDictionaryGetValue(dict, key as CFTypeRef);
        if val.is_null() || CFGetTypeID(val) != CFStringGetTypeID() {
            return None;
        }
        let mut buf = [0 as c_char; 256];
        if CFStringGetCString(val, buf.as_mut_ptr(), buf.len() as isize, K_CF_STRING_ENCODING_UTF8) != 0 {
            Some(CStr::from_ptr(buf.as_ptr()).to_string_lossy().into_owned())
        } else {
            None
        }
    }

    pub fn seconds_since_last_keydown() -> Option<f64> {
        unsafe {
            // 同时取 CombinedSessionState(0) 与 HIDSystemState(1) 的键盘按键及修饰键活动间隔最小值，确保蓝牙/外接/内置键盘与回车修饰键全部零漏检
            let s_comb = CGEventSourceSecondsSinceLastEventType(0, 10);
            let s_hid = CGEventSourceSecondsSinceLastEventType(1, 10);
            let s_flag = CGEventSourceSecondsSinceLastEventType(1, 12);
            let mut best = f64::INFINITY;
            for v in [s_comb, s_hid, s_flag] {
                if v.is_finite() && v >= 0.0 && v < best {
                    best = v;
                }
            }
            if best.is_finite() {
                Some(best)
            } else {
                None
            }
        }
    }

    pub fn cursor_logical(overlay: OverlayOrigin) -> Option<CursorPos> {
        unsafe {
            let ev = CGEventCreate(std::ptr::null());
            if ev.is_null() {
                return None;
            }
            let p = CGEventGetLocation(ev);
            CFRelease(ev as CFTypeRef);
            Some(CursorPos {
                x: p.x - overlay.x,
                y: p.y - overlay.y,
            })
        }
    }

    // ------------------------------------------------------------------------
    // macOS Dock 玻璃托盘矩形缓存推算（零权限，5 秒低频刷新应用数，30 秒刷新配置）
    // ------------------------------------------------------------------------

    #[derive(Clone)]
    struct DockPrefs {
        orientation: String,
        tilesize: f64,
        show_recents: bool,
        pinned_ids: Vec<String>,
        pinned_units: f64,
        others_units: f64,
        recent_ids: Vec<String>,
    }

    fn defaults_read(key: &str) -> Option<String> {
        let out = std::process::Command::new("/usr/bin/defaults")
            .args(["read", "com.apple.dock", key])
            .output()
            .ok()?;
        if !out.status.success() {
            return None;
        }
        Some(String::from_utf8_lossy(&out.stdout).trim().to_string())
    }

    fn plist_values(text: &str, key: &str) -> Vec<String> {
        let mut out = Vec::new();
        for line in text.lines() {
            let line = line.trim();
            let rest = if let Some(r) = line.strip_prefix(&format!("\"{key}\"")) {
                r
            } else if let Some(r) = line.strip_prefix(key) {
                r
            } else {
                continue;
            };
            let Some(v) = rest.trim_start().strip_prefix('=') else {
                continue;
            };
            out.push(v.trim().trim_end_matches(';').trim().trim_matches('"').to_string());
        }
        out
    }

    fn tile_units(text: &str) -> f64 {
        plist_values(text, "tile-type")
            .iter()
            .map(|t| if t == "small-spacer-tile" { 0.5 } else { 1.0 })
            .sum()
    }

    fn dock_plist_mtime() -> Option<std::time::SystemTime> {
        let home = std::env::var_os("HOME")?;
        std::fs::metadata(std::path::PathBuf::from(home).join("Library/Preferences/com.apple.dock.plist"))
            .ok()?
            .modified()
            .ok()
    }

    fn cached_dock_prefs(live_gap: f64) -> DockPrefs {
        static CACHE: LazyLock<Mutex<Option<(Instant, Option<std::time::SystemTime>, f64, DockPrefs)>>> =
            LazyLock::new(|| Mutex::new(None));
        let cur_mtime = dock_plist_mtime();
        if let Ok(g) = CACHE.lock() {
            if let Some((at, prev_mtime, prev_gap, p)) = g.as_ref() {
                let mtime_same = *prev_mtime == cur_mtime;
                let gap_same = (prev_gap - live_gap).abs() <= 1.5;
                if mtime_same && gap_same && at.elapsed() < Duration::from_secs(10) {
                    return p.clone();
                }
            }
        }
        let orientation = match defaults_read("orientation").as_deref() {
            Some("left") => "left".to_string(),
            Some("right") => "right".to_string(),
            _ => "bottom".to_string(),
        };
        let tilesize = defaults_read("tilesize")
            .and_then(|v| v.parse::<f64>().ok())
            .filter(|v| *v >= 16.0 && *v <= 128.0)
            .unwrap_or(48.0);
        let show_recents = defaults_read("show-recents").map(|v| v != "0").unwrap_or(true);
        let apps = defaults_read("persistent-apps").unwrap_or_default();
        let others = defaults_read("persistent-others").unwrap_or_default();
        let recents = defaults_read("recent-apps").unwrap_or_default();

        let prefs = DockPrefs {
            orientation,
            tilesize,
            show_recents,
            pinned_ids: plist_values(&apps, "bundle-identifier"),
            pinned_units: tile_units(&apps),
            others_units: tile_units(&others),
            recent_ids: plist_values(&recents, "bundle-identifier"),
        };
        if let Ok(mut g) = CACHE.lock() {
            *g = Some((Instant::now(), cur_mtime, live_gap, prefs.clone()));
        }
        prefs
    }

    fn cached_running_regular_apps() -> Vec<String> {
        static CACHE: LazyLock<Mutex<Option<(Instant, Vec<String>)>>> = LazyLock::new(|| Mutex::new(None));
        if let Ok(g) = CACHE.lock() {
            if let Some((at, list)) = g.as_ref() {
                if at.elapsed() < Duration::from_millis(350) {
                    return list.clone();
                }
            }
        }
        let run = std::panic::AssertUnwindSafe(|| {
            objc2::rc::autoreleasepool(|_| unsafe {
                use objc2::runtime::{AnyClass, AnyObject};
                let mut out = Vec::new();
                let Some(cls) = AnyClass::get(c"NSWorkspace") else {
                    return out;
                };
                let ws: *mut AnyObject = objc2::msg_send![cls, sharedWorkspace];
                if ws.is_null() {
                    return out;
                }
                let apps: *mut AnyObject = objc2::msg_send![ws, runningApplications];
                if apps.is_null() {
                    return out;
                }
                let n: usize = objc2::msg_send![apps, count];
                for i in 0..n {
                    let app: *mut AnyObject = objc2::msg_send![apps, objectAtIndex: i];
                    if app.is_null() {
                        continue;
                    }
                    let policy: isize = objc2::msg_send![app, activationPolicy];
                    if policy != 0 {
                        continue;
                    }
                    let bid: *mut AnyObject = objc2::msg_send![app, bundleIdentifier];
                    if !bid.is_null() {
                        let cstr: *const std::ffi::c_char = objc2::msg_send![bid, UTF8String];
                        if !cstr.is_null() {
                            out.push(CStr::from_ptr(cstr).to_string_lossy().into_owned());
                            continue;
                        }
                    }
                    let pid: i32 = objc2::msg_send![app, processIdentifier];
                    out.push(format!("__pid_{pid}"));
                }
                out
            })
        });
        let list = std::panic::catch_unwind(run).unwrap_or_default();
        if let Ok(mut g) = CACHE.lock() {
            *g = Some((Instant::now(), list.clone()));
        }
        list
    }

    fn query_dock_window(overlay: OverlayOrigin) -> Option<DesktopWindow> {
        let gap_bottom = (overlay.mon_y + overlay.mon_h) - (overlay.work_y + overlay.work_h);
        let gap_left = overlay.work_x - overlay.mon_x;
        let gap_right = (overlay.mon_x + overlay.mon_w) - (overlay.work_x + overlay.work_w);
        let live_gap_hint = gap_bottom.max(gap_left).max(gap_right);
        let p = cached_dock_prefs(live_gap_hint);

        let gap = match p.orientation.as_str() {
            "left" => gap_left,
            "right" => gap_right,
            _ => gap_bottom,
        };
        // Dock 开启了自动隐藏且当前收起时不显示 Dock 积雪
        if gap < 32.0 {
            return None;
        }

        let running = cached_running_regular_apps();
        let running_unpinned = running
            .iter()
            .filter(|id| id.as_str() != "com.apple.finder" && !p.pinned_ids.contains(*id))
            .count();
        let recents = if p.show_recents {
            p.recent_ids
                .iter()
                .filter(|id| !p.pinned_ids.contains(*id) && !running.contains(*id))
                .count()
                .min(3)
        } else {
            0
        };

        let items = 1.0 + p.pinned_units + running_unpinned as f64 + recents as f64 + p.others_units + 1.0;
        let middle = running_unpinned + recents;
        let seps = 1.0 + if p.show_recents && middle > 0 { 1.0 } else { 0.0 };

        let mut base_pitch = p.tilesize * 88.0 / 84.0;
        // 用户实时拖动 Dock 分隔线时，work_area (gap) 会先于 defaults plist 落盘更新；
        // 直接从实测工作区高度差同步实时 pitch，避免拖拽期间上下/左右长度错位
        if gap >= 39.0 {
            let live_pitch = (gap - 22.0).max(16.0);
            if (live_pitch - base_pitch).abs() > 3.5 {
                base_pitch = live_pitch;
            }
        }
        let slot_units = (items + 0.45 * seps).max(2.0);

        match p.orientation.as_str() {
            "left" | "right" => {
                let axis_len = (overlay.mon_h - (overlay.work_y - overlay.mon_y).max(0.0)).max(base_pitch * 2.0);
                let max_pitch = (axis_len - 16.0) / slot_units;
                let mut pitch = base_pitch.min(max_pitch).max(16.0);
                if gap >= 39.0 && slot_units * base_pitch > axis_len - 16.0 {
                    pitch = (gap - 22.0).min(max_pitch).max(16.0);
                }
                let span = (slot_units * pitch).min((axis_len - 24.0).max(pitch * 2.0));
                let platter_h = span + 16.0;
                let platter_w = pitch + 16.0;
                let mid_y = overlay.work_y + overlay.work_h * 0.5;
                let gy = mid_y - platter_h * 0.5;
                let gx = if p.orientation == "left" {
                    overlay.mon_x + 5.0
                } else {
                    overlay.mon_x + overlay.mon_w - 5.0 - platter_w
                };
                Some(DesktopWindow {
                    id: DOCK_SURFACE_ID,
                    x: gx - overlay.x,
                    y: gy - overlay.y,
                    w: platter_w,
                    h: platter_h,
                    corner_radius: 18.0,
                    is_dock: true,
                    app_name: "Dock".into(),
                })
            }
            _ => {
                let axis_len = overlay.mon_w.max(base_pitch * 2.0);
                let max_pitch = (axis_len - 20.0) / slot_units;
                let mut pitch = base_pitch.min(max_pitch).max(16.0);
                // 仅当 Dock 真正顶满屏幕宽度自动缩小时，再使用紧凑 pitch 与满屏 span
                if gap_bottom >= 39.0 && slot_units * base_pitch > axis_len - 20.0 {
                    pitch = (gap_bottom - 22.0).min(max_pitch).max(16.0);
                }
                let span = (slot_units * pitch).min((axis_len - 28.0).max(pitch * 2.0));
                let platter_h = pitch + 16.0;
                let platter_w = (span + 16.0).min(overlay.mon_w - 12.0);
                let gx = overlay.mon_x + (overlay.mon_w - platter_w) * 0.5;
                // Dock 玻璃背景板上沿在全局坐标下距离屏幕底边 5 + platter_h
                let gy = overlay.mon_y + overlay.mon_h - 5.0 - platter_h;

                Some(DesktopWindow {
                    id: DOCK_SURFACE_ID,
                    x: gx - overlay.x,
                    y: gy - overlay.y,
                    w: platter_w,
                    h: platter_h,
                    corner_radius: 22.0,
                    is_dock: true,
                    app_name: "Dock".into(),
                })
            }
        }
    }

    pub fn is_primary_mouse_down() -> bool {
        // kCGEventSourceStateCombinedSessionState = 0, kCGMouseButtonLeft = 0
        unsafe { CGEventSourceButtonState(0, 0) != 0 }
    }

    fn query_dock_window_cached(overlay: OverlayOrigin) -> Option<DesktopWindow> {
        static CACHE: LazyLock<Mutex<Option<(Instant, [i32; 6], Option<DesktopWindow>)>>> =
            LazyLock::new(|| Mutex::new(None));
        let key = [
            overlay.mon_w.round() as i32,
            overlay.mon_h.round() as i32,
            overlay.work_x.round() as i32,
            overlay.work_y.round() as i32,
            overlay.work_w.round() as i32,
            overlay.work_h.round() as i32,
        ];
        if let Ok(g) = CACHE.lock() {
            if let Some((at, prev_key, ref dock)) = *g {
                if prev_key == key && at.elapsed() < Duration::from_millis(120) {
                    return dock.clone();
                }
            }
        }
        let dock = query_dock_window(overlay);
        if let Ok(mut g) = CACHE.lock() {
            *g = Some((Instant::now(), key, dock.clone()));
        }
        dock
    }

    pub fn query_visible_windows(overlay: OverlayOrigin) -> WindowScan {
        let k = keys();
        let own_pid = std::process::id() as i64;
        let mut out = Vec::with_capacity(14);
        let mut native_fullscreen = false;

        unsafe {
            let raw_list = CGWindowListCopyWindowInfo(WINDOW_LIST_OPTS, 0);
            if !raw_list.is_null() {
                let _guard = OwnedCf(raw_list);
                let count = CFArrayGetCount(raw_list);
                let mut normal_seen = 0usize;
                let gap_bottom = (overlay.mon_y + overlay.mon_h) - (overlay.work_y + overlay.work_h);

                for i in 0..count {
                    if normal_seen >= MAX_TRACKED_WINDOWS {
                        break;
                    }
                    let item = CFArrayGetValueAtIndex(raw_list, i);
                    if item.is_null() || CFGetTypeID(item) != CFDictionaryGetTypeID() {
                        continue;
                    }
                    if dict_i64(item, k.layer) != Some(0) {
                        continue;
                    }
                    let Some(pid) = dict_i64(item, k.owner_pid) else {
                        continue;
                    };
                    if pid == own_pid {
                        continue;
                    }
                    if dict_f64(item, k.alpha).unwrap_or(1.0) < 0.15 {
                        continue;
                    }
                    let Some(win_id) = dict_i64(item, k.number).filter(|n| *n > 0) else {
                        continue;
                    };

                    let bounds = CFDictionaryGetValue(item, k.bounds as CFTypeRef);
                    if bounds.is_null() || CFGetTypeID(bounds) != CFDictionaryGetTypeID() {
                        continue;
                    }
                    let (Some(gx), Some(gy), Some(gw), Some(gh)) = (
                        dict_f64(bounds, k.x),
                        dict_f64(bounds, k.y),
                        dict_f64(bounds, k.w),
                        dict_f64(bounds, k.h),
                    ) else {
                        continue;
                    };

                    if gw < 160.0 || gh < 100.0 {
                        continue;
                    }

                    let owner_name = dict_string(item, k.owner_name).unwrap_or_default();
                    if matches!(
                        owner_name.as_str(),
                        "Window Server"
                            | "Dock"
                            | "Spotlight"
                            | "Control Center"
                            | "控制中心"
                            | "Notification Center"
                            | "通知中心"
                            | "Wallpaper"
                            | "WindowManager"
                            | "loginwindow"
                            | "SystemUIServer"
                            | "TextInputMenuAgent"
                            | "TextInputSwitcher"
                            | "CursorUIViewService"
                            | "AutoFill"
                            | "UniversalControl"
                    ) {
                        continue;
                    }

                    // 同时兼容外接屏（gy == mon_y）与刘海屏 MacBook Pro（绿灯全屏时 gy == 38 刘海下沿，但底边直达物理屏底覆盖原 Dock 留白）
                    if normal_seen == 0
                        && (gx - overlay.mon_x).abs() <= 2.0
                        && (gw - overlay.mon_w).abs() <= 4.0
                        && ((gy + gh) - (overlay.mon_y + overlay.mon_h)).abs() <= 4.0
                        && (gy <= overlay.mon_y + 2.0 || (gy <= overlay.mon_y + 44.0 && gap_bottom < 4.0))
                    {
                        native_fullscreen = true;
                    }

                    let overlap_w = (gx + gw).min(overlay.x + overlay.w) - gx.max(overlay.x);
                    if overlap_w < 64.0 {
                        continue;
                    }
                    if gy < overlay.mon_y - 8.0 || gy > overlay.y + overlay.h - 24.0 {
                        continue;
                    }

                    normal_seen += 1;
                    out.push(DesktopWindow {
                        id: win_id as u64,
                        x: gx - overlay.x,
                        y: gy - overlay.y,
                        w: gw,
                        h: gh,
                        // macOS Sequoia / Tahoe 标准应用窗口顶部大圆角
                        corner_radius: 15.5,
                        is_dock: false,
                        app_name: if owner_name.is_empty() {
                            "桌面窗口".into()
                        } else {
                            owner_name
                        },
                    });
                }
            }
        }

        // 非真全屏时，将可见的 macOS Dock 放在 Z 序最前面（kCGDockWindowLevel = 20 > 普通窗口 0）
        if !native_fullscreen {
            if let Some(dock) = query_dock_window_cached(overlay) {
                out.insert(0, dock);
            }
        }

        let menu_bar_h = (overlay.work_y - overlay.mon_y).max(0.0);
        let menu_bar_bottom = (overlay.mon_y + menu_bar_h - overlay.y).max(0.0);

        WindowScan {
            windows: out,
            native_fullscreen,
            menu_bar_bottom,
        }
    }
}

// ============================================================================
// Windows 实现（Win32 Z 序遍历 + 任务栏顶边）
// ============================================================================

#[cfg(windows)]
mod win {
    use super::{CursorPos, DesktopWindow, OverlayOrigin, WindowScan, DOCK_SURFACE_ID, MAX_TRACKED_WINDOWS};
    use std::ffi::c_void;
    use std::sync::{LazyLock, Mutex};
    use std::time::Instant;

    type HWND = *mut c_void;
    type HANDLE = *mut c_void;

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct POINT {
        x: i32,
        y: i32,
    }

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct RECT {
        left: i32,
        top: i32,
        right: i32,
        bottom: i32,
    }

    const GW_HWNDNEXT: u32 = 2;
    const GWL_EXSTYLE: i32 = -20;
    const WS_EX_TOOLWINDOW: i32 = 0x0000_0080;
    const WS_EX_APPWINDOW: i32 = 0x0004_0000;
    const WS_EX_NOACTIVATE: i32 = 0x0800_0000;
    const DWMWA_EXTENDED_FRAME_BOUNDS: u32 = 9;
    const DWMWA_CLOAKED: u32 = 14;
    const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;

    #[link(name = "user32")]
    extern "system" {
        fn GetCursorPos(lp_point: *mut POINT) -> i32;
        fn GetAsyncKeyState(v_key: i32) -> i16;
        fn FindWindowW(lp_class_name: *const u16, lp_window_name: *const u16) -> HWND;
        fn GetTopWindow(hwnd: HWND) -> HWND;
        fn GetWindow(hwnd: HWND, u_cmd: u32) -> HWND;
        fn IsWindowVisible(hwnd: HWND) -> i32;
        fn IsIconic(hwnd: HWND) -> i32;
        fn IsZoomed(hwnd: HWND) -> i32;
        fn GetWindowRect(hwnd: HWND, lp_rect: *mut RECT) -> i32;
        fn GetWindowLongW(hwnd: HWND, n_index: i32) -> i32;
        fn GetWindowThreadProcessId(hwnd: HWND, lpdw_process_id: *mut u32) -> u32;
        fn GetClassNameW(hwnd: HWND, lp_class_name: *mut u16, n_max_count: i32) -> i32;
        fn SetThreadDpiAwarenessContext(dpi_context: *mut c_void) -> *mut c_void;
    }

    #[link(name = "dwmapi")]
    extern "system" {
        fn DwmGetWindowAttribute(hwnd: HWND, dw_attribute: u32, pv_attribute: *mut c_void, cb_attribute: u32) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn OpenProcess(dw_desired_access: u32, b_inherit_handle: i32, dw_process_id: u32) -> HANDLE;
        fn QueryFullProcessImageNameW(h_process: HANDLE, dw_flags: u32, lp_exe_name: *mut u16, lpdw_size: *mut u32) -> i32;
        fn CloseHandle(h_object: HANDLE) -> i32;
    }

    struct KeyPollState {
        prev_down: [u64; 4],
        last_keydown: Option<Instant>,
    }

    /// 零挂钩、零按键内容采集：仅检测任意键盘键位的按下上升沿，用于驱动打字共振互动
    pub fn seconds_since_last_keydown() -> Option<f64> {
        static POLL: LazyLock<Mutex<KeyPollState>> = LazyLock::new(|| {
            Mutex::new(KeyPollState {
                prev_down: [0; 4],
                last_keydown: None,
            })
        });
        let Ok(mut st) = POLL.lock() else {
            return None;
        };
        let mut fired = false;
        unsafe {
            for vk in 0x08..=0xFEi32 {
                // 跳过保留/空段，减少无效调用
                if matches!(vk, 0x0A..=0x0B | 0x0E..=0x0F | 0x3A..=0x40 | 0x5E | 0x88..=0x8F | 0xB8..=0xB9 | 0xC1..=0xDA) {
                    continue;
                }
                let word = (vk as usize) >> 6;
                let bit = 1u64 << ((vk as usize) & 63);
                let is_down = ((GetAsyncKeyState(vk) as u16) & 0x8000) != 0;
                let was_down = (st.prev_down[word] & bit) != 0;
                if is_down && !was_down {
                    fired = true;
                }
                if is_down {
                    st.prev_down[word] |= bit;
                } else {
                    st.prev_down[word] &= !bit;
                }
            }
        }
        if fired {
            st.last_keydown = Some(Instant::now());
        }
        st.last_keydown.map(|t| t.elapsed().as_secs_f64())
    }

    pub fn ensure_thread_dpi_aware() {
        unsafe {
            let _ = SetThreadDpiAwarenessContext(-4isize as *mut c_void);
        }
    }

    pub fn cursor_logical(overlay: OverlayOrigin) -> Option<CursorPos> {
        let mut pt = POINT::default();
        if unsafe { GetCursorPos(&mut pt) } == 0 {
            return None;
        }
        let s = overlay.scale.max(0.25);
        Some(CursorPos {
            x: pt.x as f64 / s - overlay.x,
            y: pt.y as f64 / s - overlay.y,
        })
    }

    unsafe fn process_display_name(pid: u32) -> String {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return "桌面窗口".into();
        }
        let mut buf = [0u16; 260];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut len);
        let _ = CloseHandle(handle);
        if ok == 0 || len == 0 {
            return "桌面窗口".into();
        }
        let full = String::from_utf16_lossy(&buf[..len as usize]);
        std::path::Path::new(&full)
            .file_stem()
            .and_then(|s| s.to_str())
            .filter(|s| !s.is_empty())
            .unwrap_or("桌面窗口")
            .to_string()
    }

    unsafe fn window_corner_radius(hwnd: HWND) -> f64 {
        if IsZoomed(hwnd) != 0 {
            return 0.0;
        }
        let mut pref: u32 = 0;
        if DwmGetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &mut pref as *mut u32 as *mut c_void,
            std::mem::size_of::<u32>() as u32,
        ) == 0
        {
            match pref {
                1 => return 0.0, // DWMWCP_DONOTROUND
                3 => return 4.0, // DWMWCP_ROUNDSMALL
                _ => return 8.0, // DWMWCP_DEFAULT / DWMWCP_ROUND
            }
        }
        8.0
    }

    unsafe fn inspect_hwnd(hwnd: HWND, own_pid: u32, overlay: OverlayOrigin) -> Option<DesktopWindow> {
        if hwnd.is_null() || IsWindowVisible(hwnd) == 0 || IsIconic(hwnd) != 0 {
            return None;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == 0 || pid == own_pid {
            return None;
        }

        let mut cloaked: u32 = 0;
        if DwmGetWindowAttribute(
            hwnd,
            DWMWA_CLOAKED,
            &mut cloaked as *mut u32 as *mut c_void,
            std::mem::size_of::<u32>() as u32,
        ) == 0
            && cloaked != 0
        {
            return None;
        }

        let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE);
        let is_app_win = (ex_style & WS_EX_APPWINDOW) != 0;
        if !is_app_win && ((ex_style & WS_EX_TOOLWINDOW) != 0 || (ex_style & WS_EX_NOACTIVATE) != 0) {
            return None;
        }

        let mut cls_buf = [0u16; 96];
        let cls_len = GetClassNameW(hwnd, cls_buf.as_mut_ptr(), cls_buf.len() as i32);
        let cls = String::from_utf16_lossy(&cls_buf[..cls_len.max(0) as usize]);
        if matches!(
            cls.as_str(),
            "Progman"
                | "WorkerW"
                | "Shell_TrayWnd"
                | "Shell_SecondaryTrayWnd"
                | "Windows.UI.Core.CoreWindow"
                | "ApplicationManager_DesktopShellWindow"
                | "XamlExplorerHostIslandWindow"
                | "TopLevelWindowForOverflowXamlIsland"
                | "TaskListThumbnailWnd"
                | "NotifyIconOverflowWindow"
        ) {
            return None;
        }

        let mut rc = RECT::default();
        if DwmGetWindowAttribute(
            hwnd,
            DWMWA_EXTENDED_FRAME_BOUNDS,
            &mut rc as *mut RECT as *mut c_void,
            std::mem::size_of::<RECT>() as u32,
        ) != 0
        {
            if GetWindowRect(hwnd, &mut rc) == 0 {
                return None;
            }
        }

        let s = overlay.scale.max(0.25);
        let mut gx = rc.left as f64 / s;
        let mut gy = rc.top as f64 / s;
        let mut gw = (rc.right - rc.left) as f64 / s;
        let gh = (rc.bottom - rc.top) as f64 / s;

        // Windows 最大化窗口有时会有负扩展边框：平滑收束回物理屏幕范围，防止坐标负偏
        if IsZoomed(hwnd) != 0 {
            let max_r = overlay.mon_x + overlay.mon_w;
            let clamped_l = gx.max(overlay.mon_x);
            let clamped_r = (gx + gw).min(max_r);
            gx = clamped_l;
            gy = gy.max(overlay.mon_y);
            gw = (clamped_r - clamped_l).max(0.0);
        }

        if gw < 160.0 || gh < 100.0 {
            return None;
        }
        let overlap_w = (gx + gw).min(overlay.x + overlay.w) - gx.max(overlay.x);
        if overlap_w < 64.0 {
            return None;
        }
        if gy < overlay.y - 8.0 || gy > overlay.y + overlay.h - 24.0 {
            return None;
        }

        Some(DesktopWindow {
            id: hwnd as usize as u64,
            x: gx - overlay.x,
            y: gy - overlay.y,
            w: gw,
            h: gh,
            corner_radius: window_corner_radius(hwnd),
            is_dock: false,
            app_name: process_display_name(pid),
        })
    }

    unsafe fn query_taskbar_window(overlay: OverlayOrigin) -> Option<DesktopWindow> {
        static TRAY_CLS: LazyLock<Vec<u16>> = LazyLock::new(|| "Shell_TrayWnd\0".encode_utf16().collect());
        let tray_hwnd = FindWindowW(TRAY_CLS.as_ptr(), std::ptr::null());
        if !tray_hwnd.is_null() && IsWindowVisible(tray_hwnd) != 0 {
            let mut tr = RECT::default();
            if GetWindowRect(tray_hwnd, &mut tr) != 0 {
                let s = overlay.scale.max(0.25);
                let tx = tr.left as f64 / s;
                let ty = tr.top as f64 / s;
                let tw = (tr.right - tr.left) as f64 / s;
                let th = (tr.bottom - tr.top) as f64 / s;
                let mon_bot = overlay.mon_y + overlay.mon_h;
                // 仅当任务栏真正在主屏底边停靠且未被自动隐藏收起时，才作为底部承载平面
                let visible_bot = (ty + th).min(mon_bot) - ty.max(overlay.mon_y);
                if tw >= overlay.mon_w * 0.5 && visible_bot >= 24.0 && ty >= overlay.mon_y + overlay.mon_h * 0.65 {
                    return Some(DesktopWindow {
                        id: DOCK_SURFACE_ID,
                        x: tx.max(overlay.mon_x) - overlay.x,
                        y: ty - overlay.y,
                        w: tw.min(overlay.mon_w),
                        h: visible_bot,
                        corner_radius: 0.0,
                        is_dock: true,
                        app_name: "Taskbar".into(),
                    });
                }
            }
        }

        let gap_bottom = (overlay.mon_y + overlay.mon_h) - (overlay.work_y + overlay.work_h);
        if gap_bottom >= 28.0 {
            return Some(DesktopWindow {
                id: DOCK_SURFACE_ID,
                x: overlay.mon_x - overlay.x,
                y: (overlay.work_y + overlay.work_h) - overlay.y,
                w: overlay.mon_w,
                h: gap_bottom,
                corner_radius: 0.0,
                is_dock: true,
                app_name: "Taskbar".into(),
            });
        }
        None
    }

    pub fn is_primary_mouse_down() -> bool {
        // VK_LBUTTON = 0x01
        unsafe { (GetAsyncKeyState(0x01) as u16 & 0x8000) != 0 }
    }

    pub fn query_visible_windows(overlay: OverlayOrigin) -> WindowScan {
        let own_pid = std::process::id();
        let mut out = Vec::with_capacity(14);
        let mut native_fullscreen = false;
        unsafe {
            let mut cur = GetTopWindow(std::ptr::null_mut());
            let mut steps = 0;
            while !cur.is_null() && steps < 220 && out.len() < MAX_TRACKED_WINDOWS {
                if let Some(win) = inspect_hwnd(cur, own_pid, overlay) {
                    if out.is_empty()
                        && (win.x + overlay.x - overlay.mon_x).abs() <= 2.0
                        && (win.y + overlay.y - overlay.mon_y).abs() <= 2.0
                        && (win.w - overlay.mon_w).abs() <= 4.0
                        && (win.h - overlay.mon_h).abs() <= 4.0
                    {
                        native_fullscreen = true;
                    }
                    out.push(win);
                }
                cur = GetWindow(cur, GW_HWNDNEXT);
                steps += 1;
            }
            if !native_fullscreen {
                if let Some(taskbar) = query_taskbar_window(overlay) {
                    out.insert(0, taskbar);
                }
            }
        }
        let menu_bar_h = (overlay.work_y - overlay.mon_y).max(0.0);
        let menu_bar_bottom = (overlay.mon_y + menu_bar_h - overlay.y).max(0.0);

        WindowScan {
            windows: out,
            native_fullscreen,
            menu_bar_bottom,
        }
    }
}

#[cfg(all(test, windows))]
mod win_tests {
    use super::*;

    #[test]
    fn verify_windows_and_taskbar() {
        init_polling_thread();
        #[repr(C)]
        #[derive(Default)]
        struct RECT {
            left: i32,
            top: i32,
            right: i32,
            bottom: i32,
        }
        #[link(name = "user32")]
        extern "system" {
            fn GetSystemMetrics(n_index: i32) -> i32;
            fn SystemParametersInfoW(ui_action: u32, ui_param: u32, pv_param: *mut RECT, f_win_ini: u32) -> i32;
        }
        let mut work = RECT::default();
        unsafe {
            SystemParametersInfoW(48 /* SPI_GETWORKAREA */, 0, &mut work, 0);
        }
        let mon_w = unsafe { GetSystemMetrics(0) }.max(1280) as f64;
        let mon_h = unsafe { GetSystemMetrics(1) }.max(720) as f64;
        let overlay = OverlayOrigin {
            x: 0.0,
            y: 0.0,
            w: mon_w,
            h: mon_h,
            mon_x: 0.0,
            mon_y: 0.0,
            mon_w,
            mon_h,
            work_x: work.left as f64,
            work_y: work.top as f64,
            work_w: (work.right - work.left) as f64,
            work_h: (work.bottom - work.top) as f64,
            scale: 1.0,
        };
        let scan = query_visible_windows(overlay);
        let cur = cursor_logical(overlay);
        let key_poll = seconds_since_last_keydown();
        println!(
            "Windows surfaces ({}), native_fs={}, cursor={:?}, key_poll={:?}:",
            scan.windows.len(),
            scan.native_fullscreen,
            cur,
            key_poll
        );
        for (idx, w) in scan.windows.iter().enumerate() {
            println!(
                "  [{}] id=0x{:x} dock={} app={} r={} rect=({:.1}, {:.1}, {:.1}x{:.1})",
                idx, w.id, w.is_dock, w.app_name, w.corner_radius, w.x, w.y, w.w, w.h
            );
        }
        assert!(cur.is_some(), "Windows cursor_logical should succeed");
    }
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;

    #[test]
    fn verify_macos_windows_and_dock() {
        let overlay = OverlayOrigin {
            x: 0.0,
            y: 38.0,
            w: 1920.0,
            h: 1205.0,
            mon_x: 0.0,
            mon_y: 0.0,
            mon_w: 1920.0,
            mon_h: 1243.0,
            work_x: 0.0,
            work_y: 38.0,
            work_w: 1920.0,
            work_h: 1085.0,
            scale: 2.0,
        };
        let scan = query_visible_windows(overlay);
        println!("detected surfaces ({}):", scan.windows.len());
        for (idx, w) in scan.windows.iter().enumerate() {
            println!(
                "  [{}] id=0x{:x} dock={} app={} r={} rect=({:.1}, {:.1}, {:.1}x{:.1})",
                idx, w.id, w.is_dock, w.app_name, w.corner_radius, w.x, w.y, w.w, w.h
            );
        }
        assert!(scan.windows.iter().any(|w| w.is_dock), "Dock should be detected");
    }
}
