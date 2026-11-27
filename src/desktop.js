/**
 * 桌面环境适配层：
 * - Tauri 桌面版：连接 Rust 后端，接收全桌面 Z 序可见窗口列表、真全屏状态与托盘命令
 * - 浏览器预览版：提供双窗口前后层叠模拟台（两个窗口同时积雪，且活动窗口内部自动净空不飘雪）
 */

export const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export async function connectDesktop({ onFrame, onCommand }) {
  if (isTauri()) {
    const [{ invoke }, { listen }] = await Promise.all([
      import('@tauri-apps/api/core'),
      import('@tauri-apps/api/event'),
    ]);

    await listen('desktop-frame', (ev) => {
      if (ev && ev.payload) {
        onFrame(ev.payload);
      }
    });

    await listen('snow-command', (ev) => {
      if (ev && ev.payload) {
        onCommand(ev.payload);
      }
    });

    try {
      const initial = await invoke('ready');
      if (initial) {
        onFrame(initial);
      }
    } catch (err) {
      console.error('[窗边雪] 初始化原生覆盖层失败:', err);
    }
    return { mode: 'tauri' };
  }

  return setupBrowserMockStage({ onFrame, onCommand });
}

function setupBrowserMockStage({ onFrame, onCommand }) {
  document.body.classList.add('is-browser-preview');
  const stage = document.getElementById('browser-stage');
  const restoreBtn = document.getElementById('btn-restore-wins');
  if (stage) stage.hidden = false;

  const winEls = Array.from(document.querySelectorAll('.mock-win'));
  // zOrder[0] 为最前排活动窗口，其余为后排非活动窗口（全部参与积雪）
  let zOrder = [...winEls];
  let cursor = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };

  const idFor = (el) => (el.id === 'mock-win-a' ? 101 : 202);

  let mockKeySeq = 1;
  window.addEventListener('keydown', () => {
    mockKeySeq += 2;
    emitMockState();
  });

  const emitMockState = () => {
    const visibleWins = [];
    for (const el of zOrder) {
      if (el.hidden) continue;
      const rect = el.getBoundingClientRect();
      visibleWins.push({
        id: idFor(el),
        x: rect.left,
        y: rect.top,
        w: rect.width,
        h: rect.height,
        cornerRadius: 15.5,
        isDock: false,
        appName: el.id === 'mock-win-a' ? 'Cursor' : 'Safari',
      });
    }
    const dockEl = document.getElementById('mock-dock');
    if (dockEl) {
      const dr = dockEl.getBoundingClientRect();
      visibleWins.push({
        id: 0xd0c40001,
        x: dr.left,
        y: dr.top,
        w: dr.width,
        h: dr.height,
        cornerRadius: 22,
        isDock: true,
        appName: 'Dock',
      });
    }

    onFrame({
      windows: visibleWins,
      nativeFullscreen: false,
      keySeq: mockKeySeq,
      cursor,
    });
  };

  const focusWin = (el) => {
    if (!el || el.hidden) return;
    zOrder = [el, ...zOrder.filter((w) => w !== el)];
    zOrder.forEach((w, idx) => {
      const isFront = idx === 0;
      w.classList.toggle('is-focused', isFront);
      w.style.zIndex = String(25 - idx);
      const badge = w.querySelector('.mock-title');
      if (badge && w.id === 'mock-win-a') {
        badge.textContent = isFront ? 'Cursor — snow-engine.js（当前活动窗口 · 正文净空）' : 'Cursor — snow-engine.js（后排窗口 · 同样持续积雪）';
      }
      if (badge && w.id === 'mock-win-b') {
        badge.textContent = isFront ? 'Safari — 冬日歌单（当前活动窗口 · 正文净空）' : 'Safari — 冬日歌单（后排窗口 · 同样持续积雪）';
      }
    });
    emitMockState();
  };

  const syncRestoreVisibility = () => {
    if (!restoreBtn) return;
    restoreBtn.hidden = !winEls.some((w) => w.hidden);
  };

  for (const winEl of winEls) {
    winEl.addEventListener('pointerdown', () => focusWin(winEl));

    const handle = winEl.querySelector('[data-drag-handle]');
    if (handle) {
      handle.addEventListener('pointerdown', (e) => {
        if (e.target.closest('[data-minimize]')) return;
        e.preventDefault();
        focusWin(winEl);
        const startX = e.clientX;
        const startY = e.clientY;
        const origLeft = winEl.offsetLeft;
        const origTop = winEl.offsetTop;
        handle.setPointerCapture(e.pointerId);

        const onMove = (me) => {
          cursor = { x: me.clientX, y: me.clientY };
          winEl.style.left = `${origLeft + (me.clientX - startX)}px`;
          winEl.style.top = `${Math.max(58, origTop + (me.clientY - startY))}px`;
          emitMockState();
        };
        const onUp = () => {
          handle.removeEventListener('pointermove', onMove);
          handle.removeEventListener('pointerup', onUp);
          handle.removeEventListener('pointercancel', onUp);
        };
        handle.addEventListener('pointermove', onMove);
        handle.addEventListener('pointerup', onUp);
        handle.addEventListener('pointercancel', onUp);
      });
    }

    const resizer = winEl.querySelector('[data-resize-handle]');
    if (resizer) {
      resizer.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        focusWin(winEl);
        const startX = e.clientX;
        const startY = e.clientY;
        const origW = winEl.offsetWidth;
        const origH = winEl.offsetHeight;
        resizer.setPointerCapture(e.pointerId);

        const onMove = (me) => {
          cursor = { x: me.clientX, y: me.clientY };
          winEl.style.width = `${Math.max(260, origW + (me.clientX - startX))}px`;
          winEl.style.height = `${Math.max(180, origH + (me.clientY - startY))}px`;
          emitMockState();
        };
        const onUp = () => {
          resizer.removeEventListener('pointermove', onMove);
          resizer.removeEventListener('pointerup', onUp);
          resizer.removeEventListener('pointercancel', onUp);
        };
        resizer.addEventListener('pointermove', onMove);
        resizer.addEventListener('pointerup', onUp);
        resizer.addEventListener('pointercancel', onUp);
      });
    }

    for (const minBtn of winEl.querySelectorAll('[data-minimize]')) {
      minBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        winEl.hidden = true;
        const nextFront = zOrder.find((w) => !w.hidden) || null;
        if (nextFront) {
          focusWin(nextFront);
        } else {
          emitMockState();
        }
        syncRestoreVisibility();
      });
    }
  }

  if (restoreBtn) {
    restoreBtn.addEventListener('click', () => {
      for (const w of winEls) w.hidden = false;
      focusWin(winEls[0]);
      syncRestoreVisibility();
    });
  }

  window.addEventListener('pointermove', (e) => {
    cursor = { x: e.clientX, y: e.clientY };
    onFrame({ cursor });
  });

  window.addEventListener('resize', emitMockState);

  let currentSeason = 'winter';
  const seasonBtns = Array.from(document.querySelectorAll('[data-season]'));
  for (const btn of seasonBtns) {
    btn.addEventListener('click', () => {
      const value = btn.dataset.season;
      currentSeason = value;
      for (const b of seasonBtns) b.classList.toggle('is-active', b === btn);
      if (browserRadio) browserRadio.setSeason(value);
      onCommand({ type: 'season', value });
    });
  }

  const intensityBtns = Array.from(document.querySelectorAll('[data-intensity]'));
  for (const btn of intensityBtns) {
    btn.addEventListener('click', () => {
      const value = btn.dataset.intensity;
      for (const b of intensityBtns) b.classList.toggle('is-active', b === btn);
      onCommand({ type: 'intensity', value });
    });
  }

  document.getElementById('btn-fast-fill')?.addEventListener('click', () => {
    onCommand({ type: 'debug-fill' });
  });

  document.getElementById('btn-egg')?.addEventListener('click', () => {
    onCommand({ type: 'spawn-egg' });
  });

  document.getElementById('btn-break')?.addEventListener('click', async () => {
    if (!browserRadio) {
      const { WinterRadio } = await import('./audio-radio.js');
      browserRadio = new WinterRadio();
      browserRadio.setSeason(currentSeason);
    }
    browserRadio.playBreakChime();
    onCommand({ type: 'break-cue' });
  });

  let isMockMaximized = false;
  let savedWinRect = null;
  document.getElementById('btn-max-win')?.addEventListener('click', (e) => {
    const front = zOrder.find((w) => !w.hidden);
    if (!front) return;
    isMockMaximized = !isMockMaximized;
    e.currentTarget.classList.toggle('is-active', isMockMaximized);
    if (isMockMaximized) {
      savedWinRect = {
        left: front.style.left,
        top: front.style.top,
        width: front.style.width,
        height: front.style.height,
      };
      front.style.left = '0px';
      front.style.top = '58px';
      front.style.width = `${window.innerWidth}px`;
      front.style.height = `${window.innerHeight - 58}px`;
    } else if (savedWinRect) {
      front.style.left = savedWinRect.left;
      front.style.top = savedWinRect.top;
      front.style.width = savedWinRect.width;
      front.style.height = savedWinRect.height;
    }
    emitMockState();
  });

  let browserRadio = null;
  let radioOn = false;
  document.getElementById('btn-radio')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!browserRadio) {
      const { WinterRadio } = await import('./audio-radio.js');
      browserRadio = new WinterRadio();
      browserRadio.setSeason(currentSeason);
    }
    radioOn = !radioOn;
    btn.classList.toggle('is-active', radioOn);
    btn.textContent = radioOn ? '关闭电台' : '四季电台';
    const levels = radioOn
      ? { fireplace: 0.65, wind: 0.45, musicBox: 0.55 }
      : { fireplace: 0, wind: 0, musicBox: 0 };
    browserRadio.setLevels(levels);
    onCommand({ type: 'radio-levels', value: levels });
  });

  document.getElementById('btn-shake')?.addEventListener('click', () => {
    onCommand({ type: 'shake' });
  });

  document.getElementById('btn-theme')?.addEventListener('click', (e) => {
    const isLight = document.body.classList.toggle('light-wins');
    document.body.classList.toggle('light-Stage', isLight);
    e.currentTarget.textContent = isLight ? '深色窗' : '浅色窗';
  });

  focusWin(zOrder[0]);
  return { mode: 'browser' };
}
