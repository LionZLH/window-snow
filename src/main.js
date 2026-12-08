import { connectDesktop, isTauri } from './desktop.js';
import { initProMain } from './pro/loader.js';
import { SnowEngine } from './snow-engine.js';

const canvas = document.getElementById('snow-canvas');
const engine = new SnowEngine(canvas);

engine.onVisitorDiscovered = (kind, season) => {
  if (isTauri()) {
    import('@tauri-apps/api/event')
      .then(({ emitTo }) => emitTo('panel', 'visitor-discovered', { kind, season }))
      .catch(() => {});
  }
};

let rafId = 0;
let lastTs = performance.now();

function loop(now) {
  const dt = (now - lastTs) / 1000;
  lastTs = now;

  if (!engine.isEffectivelyPaused) {
    rafId = requestAnimationFrame(loop);
    try {
      engine.step(dt);
      engine.render();
    } catch (err) {
      console.error('[窗边雪] 渲染帧异常（已自动隔离恢复）:', err);
    }
  } else {
    rafId = 0;
  }
}

function ensureLoopRunning() {
  if (!rafId && !engine.isEffectivelyPaused) {
    lastTs = performance.now();
    rafId = requestAnimationFrame(loop);
  }
}

window.addEventListener('resize', () => {
  engine.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
});

connectDesktop({
  onFrame(frame) {
    engine.updateDesktopFrame(frame);
    ensureLoopRunning();
  },
  onCommand(cmd) {
    if (!cmd || typeof cmd !== 'object') return;
    switch (cmd.type) {
      case 'intensity':
        engine.setIntensity(cmd.value);
        break;
      case 'season':
        engine.setSeason(cmd.value);
        break;
      case 'break-cue':
        engine.triggerBreakCue(cmd.text || '');
        break;
      case 'shake':
        engine.shakeActiveSnow(1.0);
        break;
      case 'debug-fill':
        engine.debugFillLedge(19);
        break;
      case 'easter-eggs':
        engine.setEasterEggsEnabled(Boolean(cmd.value));
        break;
      case 'spawn-egg':
        if (!isTauri()) engine._trySpawnEasterEgg(true);
        break;
      case 'typing-shake':
        engine.setTypingShakeEnabled(Boolean(cmd.value));
        break;
      case 'wind-boost':
        engine.setRadioWindBoost(Number(cmd.value) || 1.0);
        break;
      case 'radio-levels':
        engine.setRadioLevels(cmd.value || {});
        break;
      case 'fs-auto-pause':
        engine.setFullscreenAutoPause(Boolean(cmd.value));
        ensureLoopRunning();
        break;
      case 'pause':
        engine.setPaused(Boolean(cmd.value));
        ensureLoopRunning();
        break;
      default:
        break;
    }
  },
}).then(() => {
  if (isTauri()) {
    import('@tauri-apps/api/event')
      .then(({ emitTo }) => emitTo('panel', 'main-ready', {}))
      .catch(() => {});
  }
});

initProMain({ engine, isTauri });

ensureLoopRunning();
