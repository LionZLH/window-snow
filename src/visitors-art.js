/**
 * 窗边四季 · 卡通 Q 版可动窗台来客绘制器（零 Emoji 敷衍 · 全关节程序化动画）
 *
 * 统一绘本 Q 版风格：
 * - 柔和深可可描边 (#3b2a26) + 柔和体积高光 + 粉嫩腮红 + 灵动眨眼大眼；
 * - 所有动物与摆件均带独立部位动画（松鼠蓬松摆尾/啃松果/小脚奔跑、小猫呼噜呼吸/尾巴摇摆/闭眼与睁眼、
 *   小鸟振翅跳跃/尾羽轻翘、青蛙鼓腮呼吸/蹬腿蛙跳、雪人挥手/围巾飘动、萤火罐内萤光游动、风铃铃舌与短册分节摆动等）。
 */

const INK = '#3d2c28';

function safeRoundRect(ctx, x, y, w, h, r) {
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  const rad = Array.isArray(r) ? r[0] : r;
  const cr = Math.min(rad, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
  ctx.moveTo(x + cr, y);
  ctx.lineTo(x + w - cr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + cr);
  ctx.lineTo(x + w, y + h - cr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
  ctx.lineTo(x + cr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - cr);
  ctx.lineTo(x, y + cr);
  ctx.quadraticCurveTo(x, y, x + cr, y);
  ctx.closePath();
}

function drawBlush(ctx, x, y, rx = 3.1, ry = 1.9) {
  ctx.fillStyle = 'rgba(255, 130, 148, 0.52)';
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawChibiEye(ctx, x, y, r = 2.2, blink = false, happy = false) {
  if (happy || blink) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (happy) {
      ctx.arc(x, y + 0.6, r * 0.95, Math.PI * 1.15, Math.PI * 1.85);
    } else {
      ctx.moveTo(x - r, y);
      ctx.lineTo(x + r, y);
    }
    ctx.stroke();
    return;
  }
  ctx.fillStyle = '#251b1a';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  // 灵动高光点
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x - r * 0.34, y - r * 0.36, r * 0.38, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + r * 0.32, y + r * 0.32, r * 0.18, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * 以 (0, 0) 为脚底中心点，面向右侧 (+X) 绘制 12 位卡通 Q 版动态来客。
 * 调用方可叠加 translate / rotate / scale(facing, 1)。
 */
export function drawChibiVisitor(ctx, kind, anim = {}) {
  const t = anim.time || 0;
  const phase = anim.phase || 0;
  const moving = Boolean(anim.moving);
  const hopY = anim.hopY || 0;
  const wind = anim.wind || 0;
  // 每隔约 4 秒自然眨眼一次
  const blinkCycle = (t + (anim.seed || 0)) % 4.3;
  const isBlink = blinkCycle > 4.12;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  switch (kind) {
    case 'squirrel': {
      // 🐿️ 抱果小松鼠：大蓬松尾巴独立摆动 + 奔跑小脚 + 停下啃松果
      const tailSwing = Math.sin(phase * 1.7) * 0.24 + (moving ? -0.18 : 0);
      const nibble = moving ? 0 : Math.sin(phase * 3.8);
      const legStride = moving ? Math.sin(phase * 4.5) * 3.6 : 0;

      // 1. 超级蓬松大尾巴（独立摇摆）
      ctx.save();
      ctx.translate(-8, -11);
      ctx.rotate(-0.32 + tailSwing);
      const tGrad = ctx.createRadialGradient(-4, -10, 2, -3, -8, 15);
      tGrad.addColorStop(0, '#f4a862');
      tGrad.addColorStop(0.65, '#d87638');
      tGrad.addColorStop(1, '#b55622');
      ctx.fillStyle = tGrad;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.bezierCurveTo(-14, 2, -16, -18, -3, -22);
      ctx.bezierCurveTo(6, -24, 9, -12, 3, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 尾尖浅奶油毛簇
      ctx.fillStyle = '#fde4c2';
      ctx.beginPath();
      ctx.ellipse(-2, -17, 4.2, 3.2, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 2. 交替奔跑小短脚
      ctx.fillStyle = '#c8642b';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(-3 - legStride * 0.6, -2.5, 4.2, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(4 + legStride * 0.7, -2.5, 4.4, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 3. 圆滚滚 Q 版身躯与奶油小肚皮
      ctx.fillStyle = '#e08242';
      ctx.beginPath();
      ctx.ellipse(0, -11.5, 9.5, 9.2, 0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff0d8';
      ctx.beginPath();
      ctx.ellipse(3.6, -10.5, 5.4, 6.6, 0.1, 0, Math.PI * 2);
      ctx.fill();

      // 4. Q 版大圆头 + 灵动尖耳朵
      ctx.save();
      ctx.translate(2.5, -22 + nibble * 0.7);
      ctx.rotate(nibble * 0.06);
      // 后耳
      ctx.fillStyle = '#c9682e';
      ctx.beginPath();
      ctx.ellipse(-4.5, -7.8, 3.2, 4.6, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 前耳
      ctx.fillStyle = '#e08242';
      ctx.beginPath();
      ctx.ellipse(1.5, -8.2, 3.4, 4.8, 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8bfa8';
      ctx.beginPath();
      ctx.ellipse(1.6, -8, 1.6, 2.6, 0.12, 0, Math.PI * 2);
      ctx.fill();
      // 圆脸蛋
      ctx.fillStyle = '#e88e4e';
      ctx.beginPath();
      ctx.ellipse(0.5, 0, 8.8, 7.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 鼓鼓腮帮子
      ctx.fillStyle = '#fff2de';
      ctx.beginPath();
      ctx.ellipse(5.5, 2.6, 4.2, 3.3, 0, 0, Math.PI * 2);
      ctx.fill();
      drawBlush(ctx, 3.8, 2.4, 2.7, 1.6);
      drawChibiEye(ctx, 4.2, -1.2, 2.1, isBlink, false);
      // 小鼻尖
      ctx.fillStyle = '#4a2820';
      ctx.beginPath();
      ctx.arc(9.0, 0.6, 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 5. 小手抱着松果（啃松果时上下微动）
      ctx.save();
      ctx.translate(9.5, -12.5 + nibble * 1.1);
      ctx.fillStyle = '#8b4e24';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 4.2, 5.2, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#5c3012';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-2.5, -1.5);
      ctx.lineTo(2.5, 1.5);
      ctx.moveTo(-2, 2);
      ctx.lineTo(2.5, -1);
      ctx.stroke();
      // 小爪抱住松果
      ctx.fillStyle = '#e88e4e';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(-2.5, 1.2, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'cat': {
      // 🐱 打盹三花 Q 版小猫：独立摇尾 + 呼吸起伏 + 闭眼眯笑 / 踱步睁眼 + 浮动小 z
      const tailWave = Math.sin(phase * 1.15) * 0.28;
      const earTwitch = Math.sin(t * 2.1) > 0.94 ? 0.16 : 0;
      const step = moving ? Math.sin(phase * 3.2) * 2.8 : 0;

      // 1. 独立摇摆的橘色小尾巴
      ctx.save();
      ctx.translate(-12, -8);
      ctx.rotate(tailWave);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-9, -7, -5, -16);
      ctx.stroke();
      ctx.strokeStyle = '#f29e52';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-9, -7, -5, -16);
      ctx.stroke();
      ctx.restore();

      // 2. 小猫软糯白胖身躯 + 三花斑块
      ctx.fillStyle = '#fffaf2';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.ellipse(-2, -9.5, 13.5, 9.0, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 橘斑 & 深棕斑
      ctx.fillStyle = '#f29e52';
      ctx.beginPath();
      ctx.ellipse(-7, -13.5, 5.2, 3.8, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#53433e';
      ctx.beginPath();
      ctx.ellipse(0.5, -15, 3.8, 2.8, 0.2, 0, Math.PI * 2);
      ctx.fill();

      // 小肉垫爪子
      ctx.fillStyle = '#fffaf2';
      ctx.beginPath();
      ctx.ellipse(-7 - step, -2.2, 3.6, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(7 + step, -2.2, 3.6, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 3. Q 版圆润猫头 + 粉耳蜗尖耳
      ctx.save();
      ctx.translate(8, -16);
      // 左耳（带偶发抖动）
      ctx.save();
      ctx.rotate(-earTwitch);
      ctx.fillStyle = '#f29e52';
      ctx.beginPath();
      ctx.moveTo(-6, -5);
      ctx.lineTo(-5, -13);
      ctx.lineTo(0, -7.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      // 右耳
      ctx.fillStyle = '#53433e';
      ctx.beginPath();
      ctx.moveTo(1, -7.5);
      ctx.lineTo(6.5, -13);
      ctx.lineTo(7, -4.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 圆脸
      ctx.fillStyle = '#fffaf2';
      ctx.beginPath();
      ctx.ellipse(0.5, 0, 9.0, 7.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawBlush(ctx, -3.6, 2.2, 2.4, 1.4);
      drawBlush(ctx, 5.8, 2.2, 2.4, 1.4);
      // 睡觉时开心弯弯眼，走路时睁开亮晶晶圆眼
      drawChibiEye(ctx, -1.8, -0.5, 1.9, isBlink, !moving);
      drawChibiEye(ctx, 4.2, -0.5, 1.9, isBlink, !moving);
      // 樱花粉小鼻头 + ω 猫嘴
      ctx.fillStyle = '#f48fa2';
      ctx.beginPath();
      ctx.arc(1.3, 1.4, 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(0.1, 2.6, 1.4, 0, Math.PI);
      ctx.arc(2.6, 2.6, 1.4, 0, Math.PI);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'robin':
    case 'swallow': {
      // 🐦 雪团肥啾 & 🕊️ 窗檐春燕：圆团麻薯身 + 跳跃时真实振翅 + 翘尾羽
      const isSwallow = kind === 'swallow';
      const flap = hopY > 1 || moving ? Math.sin(phase * 6.5) * 0.72 - 0.35 : Math.sin(phase * 0.9) * 0.06;
      const tailBob = Math.sin(phase * 2.1) * 0.14;

      // 小细爪
      ctx.strokeStyle = '#c87e3a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-2, -4);
      ctx.lineTo(-3, 0);
      ctx.moveTo(3, -4);
      ctx.lineTo(4, 0);
      ctx.stroke();

      // 尾羽（燕子剪刀尾 / 肥啾小翘尾）
      ctx.save();
      ctx.translate(-9, -10);
      ctx.rotate(tailBob);
      ctx.fillStyle = isSwallow ? '#2a4168' : '#7b6258';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (isSwallow) {
        ctx.moveTo(0, -1);
        ctx.lineTo(-12, -8);
        ctx.lineTo(-5, 0);
        ctx.lineTo(-11, 5);
        ctx.closePath();
      } else {
        ctx.moveTo(0, 0);
        ctx.lineTo(-9, -6);
        ctx.lineTo(-7, 2);
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // 圆滚滚麻薯身躯
      ctx.fillStyle = isSwallow ? '#2e4770' : '#f7f9fc';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.ellipse(0, -12, 11.2, 9.8, -0.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 肚皮色块（肥啾橘红圆肚 / 春燕雪白肚皮+暖橘喉）
      ctx.fillStyle = isSwallow ? '#fff8f2' : '#f0714d';
      ctx.beginPath();
      ctx.ellipse(2.8, -9.8, 7.6, 6.6, 0.08, 0, Math.PI * 2);
      ctx.fill();
      if (isSwallow) {
        ctx.fillStyle = '#e8684c';
        ctx.beginPath();
        ctx.arc(8.2, -13.2, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // 肥啾小棕头冠
        ctx.fillStyle = '#8b6f60';
        ctx.beginPath();
        ctx.arc(-1, -18, 7.5, Math.PI * 1.05, Math.PI * 1.92);
        ctx.fill();
      }

      // 独立振翅小翅膀
      ctx.save();
      ctx.translate(-3.5, -13);
      ctx.rotate(flap);
      ctx.fillStyle = isSwallow ? '#23385b' : '#856b5e';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(-2.5, 1.5, 6.8, 4.2, -0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // 亮晶晶大眼 + 腮红 + 小尖嘴
      drawBlush(ctx, 5.5, -11.5, 2.3, 1.4);
      drawChibiEye(ctx, 5.2, -15.2, 2.1, isBlink, false);
      ctx.fillStyle = '#f8b93c';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(10.2, -15.5);
      ctx.lineTo(15.2, -13.6);
      ctx.lineTo(10.2, -11.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'frog': {
      // 🐸 乘凉 Q 版小绿蛙：大眼眨眼 + 呼吸鼓腮 + 跳跃时蹬直小蛙腿
      const leapKick = hopY > 2 ? clampVal(hopY / 16, 0, 1) : 0;
      const throatPuff = hopY > 2 ? 0 : Math.max(0, Math.sin(phase * 1.05)) * 2.2;

      // 蛙后腿（起跳时向后蹬直！）
      ctx.fillStyle = '#53b868';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.55;
      ctx.beginPath();
      ctx.ellipse(-8.5 - leapKick * 5, -3.5 + leapKick * 4, 5.5 + leapKick * 3, 3.2, -0.2 - leapKick * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 胖圆青蛙身体
      ctx.fillStyle = '#62c976';
      ctx.beginPath();
      ctx.ellipse(0, -9.5, 12.2, 8.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 鼓腮奶白肚皮
      ctx.fillStyle = '#e7f9c8';
      ctx.beginPath();
      ctx.ellipse(2.5, -7.2, 7.6 + throatPuff * 0.5, 5.2 + throatPuff * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();

      // 两只顶在头上的 Q 版大眼包
      [-4.8, 5.2].forEach((ex) => {
        ctx.fillStyle = '#62c976';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.55;
        ctx.beginPath();
        ctx.arc(ex, -18, 4.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex, -18.2, 3.2, 0, Math.PI * 2);
        ctx.fill();
        drawChibiEye(ctx, ex + 0.5, -18.2, 1.85, isBlink, false);
      });

      drawBlush(ctx, -6.2, -11, 2.5, 1.5);
      drawBlush(ctx, 7.4, -11, 2.5, 1.5);
      // 呆萌微笑嘴
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.arc(1.2, -12.2, 4.2, 0.2, Math.PI - 0.2);
      ctx.stroke();
      break;
    }

    case 'snowman': {
      // ⛄ 围巾 Q 版小雪人：开心挥舞小树枝手臂 + 迎风飘动的红围巾尾 + 腮红圆眼
      const armWave = Math.sin(phase * 1.8) * 0.28;
      const scarfFlutter = Math.sin(phase * 2.2) * 0.22 + clampVal(wind * 0.008, -0.3, 0.3);

      // 小树枝双臂（轻微挥舞）
      ctx.strokeStyle = '#754c29';
      ctx.lineWidth = 2.0;
      ctx.save();
      ctx.translate(-9, -15);
      ctx.rotate(-0.4 + armWave);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-7, -4);
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.translate(9, -15);
      ctx.rotate(0.35 - armWave);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(7, -5);
      ctx.stroke();
      ctx.restore();

      // 胖圆下半身
      ctx.fillStyle = '#f8fbff';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, -10.5, 10.8, 9.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 圆圆雪人头
      ctx.beginPath();
      ctx.arc(0, -23, 8.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 迎风飘动的红色围巾
      ctx.save();
      ctx.translate(5.5, -16.5);
      ctx.rotate(scarfFlutter);
      ctx.fillStyle = '#e5484d';
      ctx.beginPath();
      ctx.roundRect(-2, -1.5, 9.5, 4.6, 2.3);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#e5484d';
      ctx.beginPath();
      ctx.roundRect(-7.8, -18.6, 15.6, 4.4, 2.2);
      ctx.fill();
      ctx.stroke();

      // 歪戴小毛线帽
      ctx.fillStyle = '#3b6ea8';
      ctx.beginPath();
      ctx.arc(0, -28.5, 6.8, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, -35.8, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      drawBlush(ctx, -4.6, -21.2, 2.2, 1.3);
      drawBlush(ctx, 4.6, -21.2, 2.2, 1.3);
      drawChibiEye(ctx, -3.0, -23.5, 1.65, isBlink, false);
      drawChibiEye(ctx, 3.0, -23.5, 1.65, isBlink, false);
      // 胡萝卜小鼻子
      ctx.fillStyle = '#f48636';
      ctx.beginPath();
      ctx.moveTo(0, -22.2);
      ctx.lineTo(5.2, -21.2);
      ctx.lineTo(0, -20.2);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'pine': {
      // 🌲 覆雪 Q 版小松树 + 闪烁小星灯
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.fillStyle = '#8b5734';
      ctx.fillRect(-3.2, -7, 6.4, 7);
      ctx.strokeRect(-3.2, -7, 6.4, 7);

      const tiers = [
        { y: -6, w: 14, h: 12 },
        { y: -14, w: 11.5, h: 11 },
        { y: -22, w: 8.5, h: 10 },
      ];
      for (const tier of tiers) {
        ctx.fillStyle = '#2d7a56';
        ctx.beginPath();
        ctx.moveTo(0, tier.y - tier.h);
        ctx.lineTo(tier.w, tier.y);
        ctx.quadraticCurveTo(0, tier.y + 2.5, -tier.w, tier.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // 层顶柔和积雪帽
        ctx.fillStyle = '#f4f9ff';
        ctx.beginPath();
        ctx.moveTo(0, tier.y - tier.h);
        ctx.lineTo(tier.w * 0.52, tier.y - tier.h * 0.42);
        ctx.quadraticCurveTo(0, tier.y - tier.h * 0.22, -tier.w * 0.52, tier.y - tier.h * 0.42);
        ctx.closePath();
        ctx.fill();
      }
      // 树顶微闪暖黄小星
      const starGlow = 0.72 + 0.28 * Math.sin(t * 3.2);
      ctx.fillStyle = `rgba(255, 224, 108, ${starGlow})`;
      ctx.beginPath();
      ctx.arc(0, -33.5, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'teacup': {
      // 🍵 樱花暖茶杯：柔和描边 + 樱花瓣贴花 + 动态飘升热气
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      // 杯耳
      ctx.beginPath();
      ctx.arc(9.5, -10.5, 4.2, -Math.PI * 0.48, Math.PI * 0.48);
      ctx.stroke();
      // 圆润茶杯身
      ctx.fillStyle = '#fff6f9';
      ctx.beginPath();
      safeRoundRect(ctx, -10.5, -18.5, 20, 16.5, 6);
      ctx.fill();
      ctx.stroke();
      // 樱花茶液
      ctx.fillStyle = '#f8b9cf';
      ctx.beginPath();
      ctx.ellipse(-0.5, -17.5, 8.2, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
      // 杯身小樱花图案
      ctx.fillStyle = '#ff9ec0';
      ctx.beginPath();
      ctx.arc(-0.5, -10.2, 2.8, 0, Math.PI * 2);
      ctx.fill();
      // 动态摆动热气丝
      const sOff = Math.sin(t * 2.5) * 2.2;
      ctx.strokeStyle = 'rgba(255, 240, 246, 0.85)';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(-4, -22);
      ctx.quadraticCurveTo(-7 + sOff, -27, -3 - sOff * 0.5, -32);
      ctx.moveTo(3, -22);
      ctx.quadraticCurveTo(6 - sOff, -27, 2 + sOff * 0.5, -33);
      ctx.stroke();
      break;
    }

    case 'fireflyJar': {
      // 🫙 萤火玻璃罐：罐内 3 只小萤火虫实时绕圈游动发光！
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.55;
      ctx.fillStyle = 'rgba(220, 250, 246, 0.45)';
      ctx.beginPath();
      ctx.roundRect(-9.5, -24, 19, 23, 6.5);
      ctx.fill();
      ctx.stroke();
      // 木塞
      ctx.fillStyle = '#b47c4c';
      ctx.beginPath();
      ctx.roundRect(-6.2, -28.5, 12.4, 5, 2);
      ctx.fill();
      ctx.stroke();
      // 瓶内实时飞舞发光的小萤火虫
      for (let i = 0; i < 3; i++) {
        const ang = t * (1.8 + i * 0.55) + i * 2.1;
        const fx = Math.cos(ang) * 4.5;
        const fy = -12.5 + Math.sin(ang * 1.3) * 5.2;
        const glow = 0.65 + 0.35 * Math.sin(t * 4 + i * 1.7);
        ctx.fillStyle = `rgba(255, 248, 152, ${glow})`;
        ctx.beginPath();
        ctx.arc(fx, fy, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      // 玻璃高光条
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-6, -20);
      ctx.lineTo(-6, -7);
      ctx.stroke();
      break;
    }

    case 'windchime': {
      // 🎐 玻璃风铃：铃罩与下方红纸短册分节摇摆
      const tagSwing = Math.sin(phase * 1.9) * 0.32 + clampVal(wind * 0.008, -0.35, 0.35);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      // 挂架小弧
      ctx.fillStyle = 'rgba(150, 232, 246, 0.78)';
      ctx.beginPath();
      ctx.arc(0, -24, 10, Math.PI, 0);
      ctx.lineTo(10, -17);
      ctx.quadraticCurveTo(0, -14, -10, -17);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 玻璃高光
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.ellipse(-4, -25, 2.6, 4.2, 0.4, 0, Math.PI * 2);
      ctx.fill();
      // 独立摇摆短册
      ctx.save();
      ctx.translate(0, -16);
      ctx.rotate(tagSwing);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 14);
      ctx.stroke();
      ctx.fillStyle = '#f26d6d';
      ctx.beginPath();
      ctx.roundRect(-3.6, 4, 7.2, 11.5, 1.5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'mushroom': {
      // 🍄 红顶 Q 版小蘑菇（带呆萌小表情和摇摆菌盖）
      const capBob = Math.sin(phase * 1.1) * 0.07;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      // 胖胖奶白菌柄
      ctx.fillStyle = '#fff3df';
      ctx.beginPath();
      ctx.roundRect(-6.2, -15, 12.4, 14.5, 5);
      ctx.fill();
      ctx.stroke();
      drawBlush(ctx, -3.5, -7.2, 1.8, 1.1);
      drawBlush(ctx, 3.5, -7.2, 1.8, 1.1);
      drawChibiEye(ctx, -2.4, -9.2, 1.35, isBlink, false);
      drawChibiEye(ctx, 2.4, -9.2, 1.35, isBlink, false);
      // 摇摆红蘑菇盖
      ctx.save();
      ctx.translate(0, -14);
      ctx.rotate(capBob);
      ctx.fillStyle = '#e25243';
      ctx.beginPath();
      ctx.arc(0, 1, 13.2, Math.PI, 0);
      ctx.quadraticCurveTo(0, 4.5, -13.2, 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff7e8';
      [[-5.5, -5.5, 2.5], [4.5, -7, 2.1], [0.5, -2.5, 1.9]].forEach(([x, y, r]) => {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
      break;
    }

    case 'lantern':
    default: {
      // 🏮 暖光小纸灯笼：呼吸暖芯 + 底部流苏独立飘摆
      const tasselSwing = Math.sin(phase * 1.7) * 0.28 + clampVal(wind * 0.008, -0.3, 0.3);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.55;
      // 灯笼身
      ctx.fillStyle = '#f69c3e';
      ctx.beginPath();
      ctx.ellipse(0, -17, 10.5, 11.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 暖光透芯
      const pulse = 0.78 + 0.22 * Math.sin(t * 2.8);
      ctx.fillStyle = `rgba(255, 240, 174, ${pulse})`;
      ctx.beginPath();
      ctx.ellipse(0, -17, 5.4, 9.6, 0, 0, Math.PI * 2);
      ctx.fill();
      // 上下木盖
      ctx.fillStyle = '#472c1e';
      ctx.fillRect(-5.5, -29.5, 11, 3.2);
      ctx.fillRect(-5.5, -6.5, 11, 3.2);
      // 独立摇摆红流苏
      ctx.save();
      ctx.translate(0, -3.5);
      ctx.rotate(tasselSwing);
      ctx.strokeStyle = '#d9483b';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 5.5);
      ctx.stroke();
      ctx.restore();
      break;
    }
  }

  ctx.restore();
}

function clampVal(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
