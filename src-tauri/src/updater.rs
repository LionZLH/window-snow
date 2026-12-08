//! 自动更新（tauri-plugin-updater）
//!
//! 只在打开 cargo feature `updater` 时启用：发布构建由 CI 打开（见 docs/RELEASE.md），
//! 本地开发默认关闭，不需要配置签名公钥，也不受插件对 Rust 版本的要求影响。
//!
//! 流程：启动 20 秒后检查一次，之后每 6 小时检查一次；托盘菜单「检查更新」立即检查。
//! 有新版本时发 `update-status` 事件给控制胶囊（"panel"），并在需要交互时唤醒控制胶囊；
//! 用户点击确认后才下载安装，装完自动重启。

use serde::Serialize;
use tauri::{AppHandle, Emitter, Runtime};

#[derive(Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStatus {
    /// disabled | checking | none | available | downloading | installing | error
    pub state: String,
    pub version: Option<String>,
    pub notes: Option<String>,
    /// 下载进度 0..=1
    pub progress: Option<f64>,
    pub error: Option<String>,
    /// 是否由用户手动点击「检查更新」（手动时「已是最新」也提示）
    pub manual: bool,
}

fn send<R: Runtime>(app: &AppHandle<R>, st: UpdateStatus) {
    #[cfg(debug_assertions)]
    if std::env::var_os("WINDOWSNOW_TEST_UPDATE").is_some() {
        println!(
            "[TEST_UPDATER_STATUS] state={}, version={:?}, error={:?}",
            st.state, st.version, st.error
        );
    }
    let _ = app.emit_to("panel", "update-status", st);
}

#[cfg(feature = "updater")]
mod imp {
    use super::*;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Mutex;
    use std::time::Duration;
    use tauri::Manager;
    use tauri_plugin_updater::UpdaterExt;

    pub struct Pending(pub Mutex<Option<tauri_plugin_updater::Update>>);

    static INSTALLING: AtomicBool = AtomicBool::new(false);

    struct InstallGuard;
    impl Drop for InstallGuard {
        fn drop(&mut self) {
            INSTALLING.store(false, Ordering::Release);
        }
    }

    pub fn attach<R: Runtime>(builder: tauri::Builder<R>) -> tauri::Builder<R> {
        builder
            .plugin(tauri_plugin_updater::Builder::new().build())
            .manage(Pending(Mutex::new(None)))
    }

    pub fn start<R: Runtime>(app: AppHandle<R>) {
        #[cfg(debug_assertions)]
        {
            if std::env::var_os("WINDOWSNOW_TEST_RESTARTED").is_some() {
                println!("[TEST_UPDATER] Successfully restarted into newly installed version!");
                std::thread::sleep(Duration::from_millis(300));
                std::process::exit(0);
            }

            if let Some(mode_os) = std::env::var_os("WINDOWSNOW_TEST_UPDATE") {
                let mode = mode_os.to_string_lossy().to_string();
                let app = app.clone();
                let _ = std::thread::Builder::new()
                    .name("test-updater".into())
                    .spawn(move || {
                        std::thread::sleep(Duration::from_millis(600));
                        println!("[TEST_UPDATER] Triggering check (mode: {mode})...");
                        tauri::async_runtime::block_on(check(app.clone(), true));
                        println!("[TEST_UPDATER] Check completed.");

                        if mode == "install" {
                            println!("[TEST_UPDATER] Triggering download and install...");
                            std::env::set_var("WINDOWSNOW_TEST_RESTARTED", "1");
                            std::env::remove_var("WINDOWSNOW_TEST_UPDATE");
                            let res = tauri::async_runtime::block_on(install(app.clone()));
                            println!("[TEST_UPDATER] Install returned: {res:?}");
                        }
                        std::thread::sleep(Duration::from_millis(400));
                        std::process::exit(0);
                    });
                return;
            }
        }

        // 开发版（tauri dev）仅保留托盘手动点检查，不在后台自动弹窗抢占调试；正式包与自编译发行版每 6 小时自动检查。
        #[cfg(not(debug_assertions))]
        let _ = std::thread::Builder::new().name("updater".into()).spawn(move || {
            std::thread::sleep(Duration::from_secs(20));
            loop {
                tauri::async_runtime::block_on(check(app.clone(), false));
                std::thread::sleep(Duration::from_secs(6 * 60 * 60));
            }
        });
        #[cfg(debug_assertions)]
        let _ = app;
    }

    pub async fn check<R: Runtime>(app: AppHandle<R>, manual: bool) {
        if INSTALLING.load(Ordering::Acquire) {
            return;
        }
        #[cfg(not(debug_assertions))]
        if let Some(msg) = crate::has_install_location_issue() {
            if manual {
                send(
                    &app,
                    UpdateStatus {
                        state: "error".into(),
                        error: Some(msg),
                        manual,
                        ..Default::default()
                    },
                );
            }
            return;
        }
        if manual {
            send(
                &app,
                UpdateStatus {
                    state: "checking".into(),
                    manual,
                    ..Default::default()
                },
            );
        }

        #[allow(unused_mut)]
        let mut builder = app.updater_builder().timeout(Duration::from_secs(12));

        #[cfg(debug_assertions)]
        let builder = if let Ok(endpoints_str) = std::env::var("WINDOWSNOW_TEST_UPDATER_ENDPOINTS") {
            let urls: Vec<tauri::Url> = endpoints_str
                .split(',')
                .filter_map(|s| s.trim().parse().ok())
                .collect();
            if !urls.is_empty() {
                builder.endpoints(urls).unwrap_or_else(|e| {
                    eprintln!("[windowsnow/update] test endpoints error: {e}");
                    app.updater_builder().timeout(Duration::from_secs(12))
                })
            } else {
                builder
            }
        } else {
            builder
        };

        let found = match builder.build() {
            Ok(u) => u.check().await,
            Err(err) => Err(err),
        };

        match found {
            Ok(Some(update)) => {
                let st = UpdateStatus {
                    state: "available".into(),
                    version: Some(update.version.clone()),
                    notes: update.body.clone(),
                    manual,
                    ..Default::default()
                };
                if let Some(p) = app.try_state::<Pending>() {
                    if let Ok(mut g) = p.0.lock() {
                        *g = Some(update);
                    }
                }
                if !manual {
                    crate::show_panel_window(&app);
                }
                send(&app, st);
            }
            Ok(None) => {
                if manual {
                    send(
                        &app,
                        UpdateStatus {
                            state: "none".into(),
                            version: Some(app.package_info().version.to_string()),
                            manual,
                            ..Default::default()
                        },
                    );
                }
            }
            Err(err) => {
                let msg = err.to_string();
                eprintln!("[windowsnow/update] 检查更新失败：{msg}");
                if manual {
                    send(
                        &app,
                        UpdateStatus {
                            state: "error".into(),
                            error: Some(msg),
                            manual,
                            ..Default::default()
                        },
                    );
                }
            }
        }
    }

    pub async fn install<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
        #[cfg(not(debug_assertions))]
        if let Some(msg) = crate::has_install_location_issue() {
            return Err(msg);
        }
        if INSTALLING
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .is_err()
        {
            return Err("正在下载安装更新，请稍候".into());
        }
        let _guard = InstallGuard;

        let mut update = app
            .try_state::<Pending>()
            .and_then(|p| p.0.lock().ok().and_then(|g| g.clone()))
            .ok_or("没有可以安装的更新，请先检查更新")?;

        // 检查阶段用 12s 防网络假死；下载安装包阶段显式覆盖为 15 分钟，避免弱网下载被掐断
        update.timeout = Some(Duration::from_secs(15 * 60));

        let version = update.version.clone();
        send(
            &app,
            UpdateStatus {
                state: "downloading".into(),
                version: Some(version.clone()),
                progress: Some(0.0),
                ..Default::default()
            },
        );

        let mut got: u64 = 0;
        let mut last_pct: i64 = -1;
        let mut reported_indeterminate = false;
        let app_p = app.clone();
        let app_f = app.clone();
        let v1 = version.clone();
        let v2 = version.clone();

        update
            .download_and_install(
                move |chunk, total| {
                    got += chunk as u64;
                    if let Some(t) = total.filter(|t| *t > 0) {
                        let p = (got as f64 / t as f64).min(1.0);
                        let pct = (p * 100.0) as i64;
                        if pct != last_pct {
                            last_pct = pct;
                            send(
                                &app_p,
                                UpdateStatus {
                                    state: "downloading".into(),
                                    version: Some(v1.clone()),
                                    progress: Some(p),
                                    ..Default::default()
                                },
                            );
                        }
                    } else if !reported_indeterminate {
                        reported_indeterminate = true;
                        send(
                            &app_p,
                            UpdateStatus {
                                state: "downloading".into(),
                                version: Some(v1.clone()),
                                progress: None,
                                ..Default::default()
                            },
                        );
                    }
                },
                move || {
                    send(
                        &app_f,
                        UpdateStatus {
                            state: "installing".into(),
                            version: Some(v2.clone()),
                            ..Default::default()
                        },
                    );
                },
            )
            .await
            .map_err(|err| {
                let msg = err.to_string();
                send(
                    &app,
                    UpdateStatus {
                        state: "error".into(),
                        version: Some(version.clone()),
                        error: Some(msg.clone()),
                        ..Default::default()
                    },
                );
                msg
            })?;

        app.restart();
    }
}

#[cfg(not(feature = "updater"))]
mod imp {
    use super::*;

    pub fn attach<R: Runtime>(builder: tauri::Builder<R>) -> tauri::Builder<R> {
        builder
    }

    pub fn start<R: Runtime>(_app: AppHandle<R>) {}

    pub async fn check<R: Runtime>(app: AppHandle<R>, manual: bool) {
        if manual {
            send(
                &app,
                UpdateStatus {
                    state: "disabled".into(),
                    version: Some(app.package_info().version.to_string()),
                    manual,
                    ..Default::default()
                },
            );
        }
    }

    pub async fn install<R: Runtime>(_app: AppHandle<R>) -> Result<(), String> {
        Err("当前构建未启用自动更新".into())
    }
}

pub use imp::{attach, start};

/// 托盘菜单「检查更新」触发
pub fn check_from_menu<R: Runtime>(app: &AppHandle<R>) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move { imp::check(app, true).await });
}

#[tauri::command]
pub async fn check_update(app: AppHandle) {
    imp::check(app, true).await;
}

#[tauri::command]
pub async fn install_update(app: AppHandle) -> Result<(), String> {
    imp::install(app).await
}

#[tauri::command]
pub fn app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
pub fn updater_enabled() -> bool {
    cfg!(feature = "updater")
}
