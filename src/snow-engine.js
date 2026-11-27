/**
 * 窗边雪 · 晶莹颗粒真雪材质 + 雪堆彩蛋 + 跨窗口/Dock 物理引擎 v5
 *
 * 视觉与物理突破：
 * 1. 告别“白面粉”——五层真雪体积材质（全程 0 shadowBlur，锁满高帧率）：
 *    - 飘雪图集：实拍级「星状树枝冰晶」「六角星盘晶」「立体交错鹅毛雪簇」「微棱冰尘」多形态半透明冰晶；
 *    - 积雪第 1 层：贴窗冷玻璃半透明冰霜釉底（Frost Glaze）+ 接触暗缝；
 *    - 积雪第 2 层：次表面散射体积雪层（顶冠暖白 → 中层粉雪 → 底层冰川浅蓝）；
 *    - 积雪第 3 层：128×128 预烘焙无缝「冰晶微粒与气孔阴影」纹理贴图（CanvasPattern 硬件平铺，0.02ms）；
 *    - 积雪第 4 层：基于水平法线斜率 ∂h/∂x 的三维受光（左迎光坡亮暖白，右背光坡与铲雪凹槽呈冰蓝阴影）；
 *    - 积雪第 5 层：雪冠钻石星芒微闪（Diamond Dust Glints）。
 * 2. 雪堆生命力彩蛋（可开关）：
 *    - 厚雪静置处悄悄冒出精致迷你「红围巾小雪人」「覆雪小松树」「圣诞小礼盒」；
 *    - 鼠标一扫或晃窗时，小彩蛋跟着雪团一起翻滚坠落，落到下层窗口或底部 Dock 雪堆上会弹一下重新稳稳站住！
 * 3. 码字微震落雪（零隐私、零权限）：
 *    - 感知键盘敲击脉冲时，当前活动窗口顶沿厚雪轻微震颤并抖落几粒晶莹冰屑。
 */

import { drawChibiVisitor } from './visitors-art.js';

const BIN_PX = 3;
// 放开至 130px 深冬厚雪上限，配合柔和渐近增长让雪堆自然隆起、绝无生硬平顶限高感
const MAX_SNOW_HEIGHT = 130;
const CRITICAL_SLOPE = 2.62;
// 春樱/秋叶单瓣单叶标准守恒质量：堆积保持丰厚层次感（单片即有明显厚度），但吹/抖/滑落同样按同一份单片质量 1:1 吹出 1 片！
const LEAF_UNIT_MASS = {
  spring: 5.2,
  autumn: 6.4,
};

const INTENSITY_PRESETS = {
  light: {
    count: 250,
    deposit: 3.2,
    windAmp: 20,
    speedScale: 0.9,
  },
  normal: {
    count: 440,
    deposit: 4.9,
    windAmp: 28,
    speedScale: 1.06,
  },
  heavy: {
    count: 700,
    deposit: 7.4,
    windAmp: 45,
    speedScale: 1.26,
  },
};

export const SEASON_THEMES = {
  winter: {
    id: 'winter',
    name: '冬 · 窗边雪',
    short: '冬雪',
    noun: '积雪',
    accumulates: true,
    maxDepth: 130,
    slopeMul: 1.0,
    visitors: ['snowman', 'pine', 'robin'],
    breakText: '雪幕轻落 · 起来喝口温水，远眺 20 秒',
    breakGlow: 'rgba(210, 234, 255, 0.11)',
    rimShadow: 'rgba(14, 30, 56, 0.23)',
    bodyStops: ['#ffffff', '#f9fbff', '#dfeaf8', '#c3d7ef'],
    shadeColor: 'rgba(148, 182, 224, 0.30)',
    litColor: 'rgba(255, 254, 250, 0.96)',
  },
  spring: {
    id: 'spring',
    name: '春 · 窗边樱',
    short: '春樱',
    noun: '樱瓣',
    accumulates: true,
    maxDepth: 20,
    slopeMul: 0.46,
    visitors: ['cat', 'swallow', 'teacup'],
    breakText: '樱雨漫窗 · 喝口水、远眺 20 秒，舒展下肩膀',
    breakGlow: 'rgba(255, 200, 224, 0.11)',
    rimShadow: 'rgba(110, 42, 68, 0.22)',
    bodyStops: ['#fff7fa', '#ffe3ed', '#f9bfd5', '#e496b5'],
    shadeColor: 'rgba(196, 108, 144, 0.28)',
    litColor: 'rgba(255, 246, 250, 0.96)',
  },
  summer: {
    id: 'summer',
    name: '夏 · 窗边萤',
    short: '夏萤',
    noun: '萤火',
    accumulates: false,
    maxDepth: 0,
    slopeMul: 0,
    visitors: ['fireflyJar', 'windchime', 'frog'],
    breakText: '萤火拂窗 · 喝口水、远眺 20 秒，让眼睛歇一会儿',
    breakGlow: 'rgba(182, 244, 178, 0.10)',
    rimShadow: 'rgba(12, 42, 44, 0.26)',
    bodyStops: ['#e4fbf1', '#b4ebd6', '#72c2b2', '#448986'],
    shadeColor: 'rgba(42, 112, 108, 0.30)',
    litColor: 'rgba(232, 255, 224, 0.92)',
  },
  autumn: {
    id: 'autumn',
    name: '秋 · 窗边叶',
    short: '秋叶',
    noun: '落叶',
    accumulates: true,
    maxDepth: 34,
    slopeMul: 0.64,
    visitors: ['squirrel', 'mushroom', 'lantern'],
    breakText: '秋叶漫窗 · 起身倒杯热茶，远眺 20 秒放松颈肩',
    breakGlow: 'rgba(252, 194, 118, 0.11)',
    rimShadow: 'rgba(72, 28, 12, 0.26)',
    bodyStops: ['#ffe79e', '#f5b841', '#d9732e', '#a64521'],
    shadeColor: 'rgba(132, 52, 18, 0.30)',
    litColor: 'rgba(255, 244, 204, 0.94)',
  },
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function hash01(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * 预烘焙冰晶雪花、立体碎雪块、无缝雪晶颗粒贴图与迷你雪堆彩蛋精灵
 */
function createMaterialBank() {
  const make = (w, h, fn) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    fn(c.getContext('2d'), w, h);
    return c;
  };

  // 1. 远景棱晶冰尘（带清脆十字微芒，替代糊白点）
  const diamondSpeck = make(24, 24, (g, w) => {
    const c = w / 2;
    const glow = g.createRadialGradient(c, c, 0, c, c, c * 0.82);
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
    glow.addColorStop(0.28, 'rgba(235, 246, 255, 0.72)');
    glow.addColorStop(1, 'rgba(205, 228, 255, 0)');
    g.fillStyle = glow;
    g.beginPath();
    g.arc(c, c, c * 0.82, 0, Math.PI * 2);
    g.fill();

    g.strokeStyle = 'rgba(255, 255, 255, 0.82)';
    g.lineWidth = 1.1;
    g.lineCap = 'round';
    for (const a of [0, Math.PI / 2, Math.PI / 4]) {
      const len = a === Math.PI / 4 ? c * 0.34 : c * 0.56;
      g.beginPath();
      g.moveTo(c - Math.cos(a) * len, c - Math.sin(a) * len);
      g.lineTo(c + Math.cos(a) * len, c + Math.sin(a) * len);
      g.stroke();
    }
  });

  // 2. 星状树枝冰晶（Stellar Dendrite，含 3 种三维透视倾角，半透明冰棱折射质感）
  const dendriteFrames = [
    { squash: 1.0, rot: 0.1 },
    { squash: 0.76, rot: 0.62 },
    { squash: 0.56, rot: 1.15 },
  ].map(({ squash, rot }) =>
    make(48, 48, (g, w) => {
      const c = w / 2;
      g.translate(c, c);
      g.rotate(rot);
      g.scale(1, squash);
      const R = w * 0.41;

      // 极淡冰蓝折射光晕（薄而通透，绝不糊成粉团）
      const aura = g.createRadialGradient(0, 0, 1, 0, 0, R * 0.95);
      aura.addColorStop(0, 'rgba(255, 255, 255, 0.78)');
      aura.addColorStop(0.35, 'rgba(218, 238, 255, 0.24)');
      aura.addColorStop(1, 'rgba(200, 226, 255, 0)');
      g.fillStyle = aura;
      g.beginPath();
      g.arc(0, 0, R * 0.95, 0, Math.PI * 2);
      g.fill();

      // 中心六角冰盘
      g.fillStyle = 'rgba(240, 248, 255, 0.55)';
      g.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      g.lineWidth = 1.05;
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const px = Math.cos(a) * R * 0.24;
        const py = Math.sin(a) * R * 0.24;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.fill();
      g.stroke();

      // 六条主冰针 + 双层羽状侧枝（上左受光亮白，下右微泛冰青立体感）
      g.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const lit = ca - sa > -0.2;
        g.strokeStyle = lit ? 'rgba(255, 255, 255, 0.95)' : 'rgba(214, 235, 255, 0.86)';
        g.lineWidth = 1.45;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(ca * R, sa * R);
        g.stroke();

        for (const [frac, bLen] of [
          [0.44, 0.34],
          [0.7, 0.24],
        ]) {
          const bx = ca * R * frac;
          const by = sa * R * frac;
          g.lineWidth = 1.1;
          for (const dir of [-1, 1]) {
            const ba = a + dir * (Math.PI / 3);
            g.beginPath();
            g.moveTo(bx, by);
            g.lineTo(bx + Math.cos(ba) * R * bLen, by + Math.sin(ba) * R * bLen);
            g.stroke();
          }
        }
      }
    })
  );

  // 3. 六角星盘晶（Sectored Star Plate，半透明片状晶体切面）
  const plateFrames = [1.0, 0.68].map((squash, idx) =>
    make(42, 42, (g, w) => {
      const c = w / 2;
      g.translate(c, c);
      g.rotate(idx * 0.48);
      g.scale(1, squash);
      const R = w * 0.38;

      // 外六角半透明冰片
      g.fillStyle = 'rgba(222, 240, 255, 0.28)';
      g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      g.lineWidth = 1.15;
      g.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        const rad = i % 2 === 0 ? R : R * 0.58;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.fill();
      g.stroke();

      // 内部晶体棱线
      g.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      g.lineWidth = 0.9;
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(Math.cos(a) * R * 0.88, Math.sin(a) * R * 0.88);
        g.stroke();
      }
    })
  );

  // 4. 真实立体鹅毛雪花团簇（由多枚细小冰晶交错抱团，带左上受光面与右下冰蓝背光面，绝非面粉圆点！）
  const flocFrames = [0, 1, 2].map((seed) =>
    make(40, 40, (g, w) => {
      const c = w / 2;
      const subCenters = [
        [-3.2, -2.5, 8.5, '#ffffff'],
        [3.4, 2.8, 8.0, '#d8e8fb'],
        [-1.8, 3.2, 6.8, '#eaf3fd'],
        [2.6, -2.8, 6.5, '#ffffff'],
        [0, 0, 9.2, '#f7fbff'],
      ];
      g.translate(c, c);
      g.rotate(seed * 0.95);

      for (const [ox, oy, rad, tint] of subCenters) {
        const grad = g.createRadialGradient(ox - 1, oy - 1, 0.5, ox, oy, rad);
        grad.addColorStop(0, tint);
        grad.addColorStop(0.52, tint === '#d8e8fb' ? 'rgba(196, 220, 248, 0.58)' : 'rgba(248, 252, 255, 0.68)');
        grad.addColorStop(1, 'rgba(210, 230, 252, 0)');
        g.fillStyle = grad;
        g.beginPath();
        g.arc(ox, oy, rad, 0, Math.PI * 2);
        g.fill();
      }

      // 团簇内嵌细微冰针棱角
      g.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      g.lineWidth = 0.95;
      g.lineCap = 'round';
      for (let k = 0; k < 5; k++) {
        const a = seed * 1.3 + k * 1.25;
        const ox = Math.cos(a * 1.7) * 2.5;
        const oy = Math.sin(a * 1.7) * 2.5;
        g.beginPath();
        g.moveTo(ox - Math.cos(a) * 6.5, oy - Math.sin(a) * 6.5);
        g.lineTo(ox + Math.cos(a) * 6.5, oy + Math.sin(a) * 6.5);
        g.stroke();
      }
    })
  );

  // 5. 脱落的立体不规则雪块（左上纯白受光、右下冰蓝背阴、边缘碎晶羽化）
  const chunkFrames = [0, 1].map((v) =>
    make(38, 38, (g, w) => {
      const c = w / 2;
      g.translate(c, c);
      g.rotate(v * 1.1);
      // 背光冰蓝体积底
      const sh = g.createRadialGradient(2.2, 2.6, 1, 1.5, 1.8, 12.5);
      sh.addColorStop(0, 'rgba(168, 198, 234, 0.85)');
      sh.addColorStop(0.65, 'rgba(182, 208, 238, 0.42)');
      sh.addColorStop(1, 'rgba(182, 208, 238, 0)');
      g.fillStyle = sh;
      g.beginPath();
      g.arc(1.5, 1.8, 12.5, 0, Math.PI * 2);
      g.fill();

      // 左上受光颗粒雪峰
      for (const [ox, oy, r] of [
        [-2.2, -2.0, 9.5],
        [2.0, -1.2, 7.8],
        [-0.8, 2.0, 8.2],
      ]) {
        const hl = g.createRadialGradient(ox - 1.5, oy - 1.5, 0.5, ox, oy, r);
        hl.addColorStop(0, 'rgba(255, 255, 255, 0.99)');
        hl.addColorStop(0.58, 'rgba(242, 249, 255, 0.78)');
        hl.addColorStop(1, 'rgba(225, 238, 255, 0)');
        g.fillStyle = hl;
        g.beginPath();
        g.arc(ox, oy, r, 0, Math.PI * 2);
        g.fill();
      }
    })
  );

  // 6. 128×128 无缝积雪冰晶颗粒与气孔凹凸纹理贴图（让整条雪脊拥有细腻真实的砂糖/新雪颗粒触感！）
  const grainTile = make(128, 128, (g, s) => {
    g.clearRect(0, 0, s, s);
    // 细微风吹雪纹横丝
    for (let i = 0; i < 28; i++) {
      const y = hash01(i * 3.1) * s;
      const x = hash01(i * 7.7) * s;
      const len = 14 + hash01(i * 11.3) * 26;
      const grad = g.createLinearGradient(x, y, x + len, y + 2);
      grad.addColorStop(0, 'rgba(165, 195, 230, 0)');
      grad.addColorStop(0.5, 'rgba(162, 194, 232, 0.16)');
      grad.addColorStop(1, 'rgba(165, 195, 230, 0)');
      g.strokeStyle = grad;
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + len, y + 1.5);
      g.stroke();
    }
    // 成对的冰晶微凸点（上白高光 + 下冰蓝气孔微窝），平铺处理四边无缝循环
    for (let i = 0; i < 240; i++) {
      const px = hash01(i * 17.3 + 1.2) * s;
      const py = hash01(i * 29.9 + 4.7) * s;
      const r = 0.7 + hash01(i * 41.1) * 1.15;

      for (const dx of [-s, 0, s]) {
        for (const dy of [-s, 0, s]) {
          const x = px + dx;
          const y = py + dy;
          if (x < -4 || x > s + 4 || y < -4 || y > s + 4) continue;
          g.fillStyle = 'rgba(136, 172, 214, 0.24)';
          g.beginPath();
          g.arc(x + 0.65, y + 0.75, r, 0, Math.PI * 2);
          g.fill();

          g.fillStyle = 'rgba(255, 255, 255, 0.78)';
          g.beginPath();
          g.arc(x, y, r * 0.92, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
  });

  // 7. 星芒闪烁精灵（用于雪冠钻石星尘微闪）
  const glintStar = make(24, 24, (g, w) => {
    const c = w / 2;
    const rad = g.createRadialGradient(c, c, 0, c, c, c * 0.6);
    rad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    rad.addColorStop(0.35, 'rgba(255, 250, 230, 0.55)');
    rad.addColorStop(1, 'rgba(255, 250, 230, 0)');
    g.fillStyle = rad;
    g.beginPath();
    g.arc(c, c, c * 0.6, 0, Math.PI * 2);
    g.fill();

    g.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    g.lineWidth = 1.15;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(c - 8, c);
    g.lineTo(c + 8, c);
    g.moveTo(c, c - 8);
    g.lineTo(c, c + 8);
    g.stroke();
  });

  // 8. 迷你雪堆彩蛋精灵（红围巾小雪人 / 覆雪小松树 / 圣诞小礼盒）
  const propSnowman = make(56, 64, (g) => {
    // 身体下球（带冰蓝立体背光）
    const bodyGrad = g.createRadialGradient(24, 42, 2, 28, 45, 13);
    bodyGrad.addColorStop(0, '#ffffff');
    bodyGrad.addColorStop(0.68, '#eef5fc');
    bodyGrad.addColorStop(1, '#bfd5ee');
    g.fillStyle = bodyGrad;
    g.beginPath();
    g.arc(28, 46, 12.5, 0, Math.PI * 2);
    g.fill();

    // 树枝小手
    g.strokeStyle = '#6b4c35';
    g.lineWidth = 1.6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(17, 42);
    g.lineTo(9, 36);
    g.moveTo(39, 42);
    g.lineTo(47, 35);
    g.stroke();

    // 头部上球
    const headGrad = g.createRadialGradient(25, 24, 1.5, 28, 27, 9.5);
    headGrad.addColorStop(0, '#ffffff');
    headGrad.addColorStop(0.7, '#f0f6fd');
    headGrad.addColorStop(1, '#c4d9f0');
    g.fillStyle = headGrad;
    g.beginPath();
    g.arc(28, 27, 9.2, 0, Math.PI * 2);
    g.fill();

    // 暖红针织围巾
    g.strokeStyle = '#d9383a';
    g.lineWidth = 4.2;
    g.beginPath();
    g.arc(28, 28.5, 8.2, 0.22 * Math.PI, 0.78 * Math.PI);
    g.stroke();
    g.fillStyle = '#e64547';
    g.beginPath();
    g.roundRect(31, 33, 4.5, 10, 2);
    g.fill();

    // 煤球眼睛与纽扣
    g.fillStyle = '#232b38';
    g.beginPath();
    g.arc(25, 25.2, 1.3, 0, Math.PI * 2);
    g.arc(31, 25.2, 1.3, 0, Math.PI * 2);
    g.arc(28, 43, 1.25, 0, Math.PI * 2);
    g.arc(28, 48.5, 1.25, 0, Math.PI * 2);
    g.fill();

    // 胡萝卜小鼻子
    g.fillStyle = '#f27d24';
    g.beginPath();
    g.moveTo(28, 27);
    g.lineTo(35.5, 28.4);
    g.lineTo(28, 29.5);
    g.closePath();
    g.fill();

    // 小红帽/冬帽
    g.fillStyle = '#2c3e58';
    g.beginPath();
    g.roundRect(21, 16.5, 14, 3, 1.5);
    g.roundRect(23.5, 9.5, 9, 7.5, 2);
    g.fill();
    g.fillStyle = '#d9383a';
    g.fillRect(23.5, 14.5, 9, 2.2);
  });

  const propPine = make(56, 68, (g) => {
    // 树干
    g.fillStyle = '#63432b';
    g.beginPath();
    g.roundRect(25, 51, 6, 9, 1.5);
    g.fill();

    // 三层松针 + 枝头厚白雪帽
    const tiers = [
      { topY: 28, botY: 53, halfW: 17 },
      { topY: 18, botY: 40, halfW: 13.5 },
      { topY: 9, botY: 27, halfW: 9.5 },
    ];
    for (const t of tiers) {
      const grad = g.createLinearGradient(28 - t.halfW, t.topY, 28 + t.halfW, t.botY);
      grad.addColorStop(0, '#2e6f56');
      grad.addColorStop(0.55, '#215440');
      grad.addColorStop(1, '#163b2d');
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(28, t.topY);
      g.lineTo(28 + t.halfW, t.botY);
      g.lineTo(28 - t.halfW, t.botY);
      g.closePath();
      g.fill();

      // 树枝覆雪花边
      g.fillStyle = '#f7fbff';
      g.beginPath();
      g.moveTo(28, t.topY);
      g.lineTo(28 + t.halfW * 0.56, t.topY + (t.botY - t.topY) * 0.52);
      g.quadraticCurveTo(28 + t.halfW * 0.22, t.topY + (t.botY - t.topY) * 0.62, 28, t.topY + (t.botY - t.topY) * 0.46);
      g.quadraticCurveTo(28 - t.halfW * 0.25, t.topY + (t.botY - t.topY) * 0.6, 28 - t.halfW * 0.56, t.topY + (t.botY - t.topY) * 0.52);
      g.closePath();
      g.fill();
    }

    // 树顶暖金小星芒
    g.fillStyle = '#ffd56b';
    g.beginPath();
    g.arc(28, 8.5, 3.2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff9e6';
    g.beginPath();
    g.arc(28, 8.5, 1.5, 0, Math.PI * 2);
    g.fill();
  });

  const propGift = make(48, 48, (g) => {
    g.translate(24, 30);
    g.rotate(-0.08);
    // 红色礼盒主体
    const boxGrad = g.createLinearGradient(-10, -8, 10, 10);
    boxGrad.addColorStop(0, '#e04444');
    boxGrad.addColorStop(1, '#a92626');
    g.fillStyle = boxGrad;
    g.beginPath();
    g.roundRect(-10, -7, 20, 17, 2.5);
    g.fill();

    // 金色丝带与蝴蝶结
    g.fillStyle = '#f6cb62';
    g.fillRect(-2.2, -7, 4.4, 17);
    g.fillRect(-10, -0.5, 20, 3.6);

    g.strokeStyle = '#f6cb62';
    g.lineWidth = 2.2;
    g.beginPath();
    g.ellipse(-4, -9.2, 4, 2.4, -0.35, 0, Math.PI * 2);
    g.ellipse(4, -9.2, 4, 2.4, 0.35, 0, Math.PI * 2);
    g.stroke();

    // 盒顶一小撮落雪
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.roundRect(-10.5, -8.8, 13, 3.5, 2);
    g.fill();
  });

  // 8. 128x128 高清 3D 滚动大雪球双层精灵（支持一路滚到直径 108px 巨型雪球依然锐利有质感！）：
  //    - snowballBody 随滚动角度真实旋转（层叠滚雪接缝 + 凹凸雪团边缘 + 晶莹颗粒）
  //    - snowballShade 固定天光方向不旋转（左上暖白受光 + 右下冰川蓝背光体积感）
  const snowballBody = make(128, 128, (g) => {
    const cx = 64;
    const cy = 64;
    g.fillStyle = '#eff6fd';
    g.beginPath();
    for (let k = 0; k <= 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      const bump =
        54.0 +
        2.3 * Math.sin(a * 5 + 0.7) +
        1.5 * Math.cos(a * 8 - 1.2) +
        0.9 * Math.sin(a * 13 + 2.1);
      const px = cx + Math.cos(a) * bump;
      const py = cy + Math.sin(a) * bump;
      if (k === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fill();

    // 滚雪层叠弧形压纹（滚动时能清晰感知球体角速度与重量感）
    g.lineCap = 'round';
    for (let s = 0; s < 5; s++) {
      const baseA = (s * Math.PI * 2) / 5 + 0.3;
      const rArc = 16 + s * 7.2;
      g.strokeStyle = s % 2 === 0 ? 'rgba(145, 182, 220, 0.36)' : 'rgba(255, 255, 255, 0.78)';
      g.lineWidth = 2.8;
      g.beginPath();
      g.arc(cx, cy, rArc, baseA, baseA + 1.45);
      g.stroke();
    }

    // 凹凸雪团块与晶粒气孔
    for (let i = 0; i < 85; i++) {
      const ang = hash01(i * 3.7) * Math.PI * 2;
      const rad = Math.sqrt(hash01(i * 7.3 + 2)) * 48;
      const x = cx + Math.cos(ang) * rad;
      const y = cy + Math.sin(ang) * rad;
      const pr = 1.4 + (i % 4) * 0.85;
      g.fillStyle =
        i % 3 === 0
          ? 'rgba(255, 255, 255, 0.94)'
          : i % 3 === 1
            ? 'rgba(156, 192, 228, 0.38)'
            : 'rgba(220, 236, 252, 0.65)';
      g.beginPath();
      g.arc(x, y, pr, 0, Math.PI * 2);
      g.fill();
    }
  });

  const snowballShade = make(128, 128, (g) => {
    const grad = g.createRadialGradient(44, 38, 8, 64, 64, 56);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.70)');
    grad.addColorStop(0.48, 'rgba(235, 245, 255, 0.06)');
    grad.addColorStop(0.80, 'rgba(135, 178, 220, 0.32)');
    grad.addColorStop(1, 'rgba(84, 130, 178, 0.48)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(64, 64, 55.5, 0, Math.PI * 2);
    g.fill();
  });

  const powderMist = make(48, 48, (g) => {
    const grad = g.createRadialGradient(24, 24, 1.5, 24, 24, 23);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.88)');
    grad.addColorStop(0.35, 'rgba(240, 248, 255, 0.48)');
    grad.addColorStop(0.7, 'rgba(210, 232, 252, 0.14)');
    grad.addColorStop(1, 'rgba(195, 222, 248, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 48, 48);
  });

  // 9. 四季主题飘落精灵 + 彩雾 + 碎块（春樱 / 夏萤 / 秋叶）
  const makeMist = (c0, c1, c2) =>
    make(48, 48, (g) => {
      const grad = g.createRadialGradient(24, 24, 1.5, 24, 24, 23);
      grad.addColorStop(0, c0);
      grad.addColorStop(0.4, c1);
      grad.addColorStop(1, c2);
      g.fillStyle = grad;
      g.fillRect(0, 0, 48, 48);
    });

  const springMist = makeMist('rgba(255, 240, 246, 0.85)', 'rgba(255, 198, 220, 0.42)', 'rgba(245, 165, 195, 0)');
  const summerMist = makeMist('rgba(240, 255, 210, 0.82)', 'rgba(165, 236, 198, 0.38)', 'rgba(95, 195, 175, 0)');
  const autumnMist = makeMist('rgba(255, 238, 186, 0.84)', 'rgba(240, 166, 78, 0.42)', 'rgba(198, 92, 36, 0)');

  const sakuraFrames = [0, 1, 2].map((v) =>
    make(28, 28, (g) => {
      g.translate(14, 14);
      g.rotate(v * 0.9 - 0.5);
      const grad = g.createLinearGradient(0, -10, 0, 10);
      grad.addColorStop(0, '#fff5f8');
      grad.addColorStop(0.55, v === 1 ? '#ffc5d9' : '#ffd5e4');
      grad.addColorStop(1, '#f493b5');
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(0, 9);
      g.bezierCurveTo(-9, 4, -8, -7, -2, -9);
      g.lineTo(0, -5.5);
      g.lineTo(2, -9);
      g.bezierCurveTo(8, -7, 9, 4, 0, 9);
      g.closePath();
      g.fill();
    })
  );

  const fireflyFrames = [0, 1, 2].map((v) =>
    make(28, 28, (g) => {
      const r = 10 + v * 1.4;
      const grad = g.createRadialGradient(14, 14, 1, 14, 14, r);
      grad.addColorStop(0, 'rgba(255, 255, 235, 1)');
      grad.addColorStop(0.32, v === 2 ? 'rgba(186, 255, 175, 0.88)' : 'rgba(255, 236, 128, 0.9)');
      grad.addColorStop(0.7, 'rgba(170, 235, 120, 0.28)');
      grad.addColorStop(1, 'rgba(140, 220, 110, 0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(14, 14, r, 0, Math.PI * 2);
      g.fill();
    })
  );

  const autumnFrames = [0, 1, 2].map((v) =>
    make(30, 30, (g) => {
      g.translate(15, 15);
      g.rotate(v * 0.85 - 0.4);
      if (v === 0) {
        // 银杏金叶
        const grad = g.createLinearGradient(0, -10, 0, 10);
        grad.addColorStop(0, '#ffe88c');
        grad.addColorStop(1, '#e89d24');
        g.fillStyle = grad;
        g.beginPath();
        g.moveTo(0, 9);
        g.bezierCurveTo(-11, 2, -10, -8, -1.5, -9.5);
        g.lineTo(0, -5.5);
        g.lineTo(1.5, -9.5);
        g.bezierCurveTo(10, -8, 11, 2, 0, 9);
        g.fill();
      } else {
        // 红/橙枫叶
        const grad = g.createLinearGradient(0, -10, 0, 10);
        grad.addColorStop(0, v === 1 ? '#ff9f45' : '#f26049');
        grad.addColorStop(1, v === 1 ? '#c84b1c' : '#9c241b');
        g.fillStyle = grad;
        g.beginPath();
        g.moveTo(0, -10);
        g.lineTo(3, -4);
        g.lineTo(10, -5);
        g.lineTo(5, 1);
        g.lineTo(8, 7);
        g.lineTo(0, 5);
        g.lineTo(-8, 7);
        g.lineTo(-5, 1);
        g.lineTo(-10, -5);
        g.lineTo(-3, -4);
        g.closePath();
        g.fill();
      }
      g.strokeStyle = 'rgba(98, 42, 16, 0.72)';
      g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(0, 5);
      g.lineTo(0, 11);
      g.stroke();
    })
  );

  // 10. 其余 9 位四季窗台小来客（冬：肥啾；春：三花猫/春燕/樱茶；夏：萤火罐/风铃/青蛙；秋：松鼠/红蘑菇/小灯笼）
  const propRobin = make(48, 48, (g) => {
    g.translate(24, 38);
    // 圆滚滚雪团肥啾身体
    g.fillStyle = '#e7edf5';
    g.beginPath();
    g.ellipse(0, -10, 11.5, 9.5, 0, 0, Math.PI * 2);
    g.fill();
    // 暖橘红圆肚皮
    g.fillStyle = '#e46042';
    g.beginPath();
    g.ellipse(2, -8, 7.2, 6.4, 0.1, 0, Math.PI * 2);
    g.fill();
    // 棕色小翅膀与尾巴
    g.fillStyle = '#6f5c52';
    g.beginPath();
    g.ellipse(-6.5, -10, 6.2, 4.2, -0.35, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(-10, -8);
    g.lineTo(-17, -13);
    g.lineTo(-14, -6);
    g.closePath();
    g.fill();
    // 小嘴与黑豆眼
    g.fillStyle = '#f5b038';
    g.beginPath();
    g.moveTo(10, -12);
    g.lineTo(15, -10.5);
    g.lineTo(10, -9);
    g.closePath();
    g.fill();
    g.fillStyle = '#1b2430';
    g.beginPath();
    g.arc(6.5, -13.5, 1.5, 0, Math.PI * 2);
    g.fill();
  });

  const propCat = make(54, 48, (g) => {
    g.translate(27, 40);
    // 打盹三花小猫
    g.fillStyle = '#fff9f0';
    g.beginPath();
    g.ellipse(-2, -9, 13, 8.5, 0, 0, Math.PI * 2);
    g.fill();
    // 橘色花斑
    g.fillStyle = '#e8904a';
    g.beginPath();
    g.arc(-6, -12, 5.2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#473c38';
    g.beginPath();
    g.arc(3, -13, 3.8, 0, Math.PI * 2);
    g.fill();
    // 猫头与双耳
    g.fillStyle = '#fff9f0';
    g.beginPath();
    g.arc(8, -14, 7.2, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(3, -19);
    g.lineTo(5, -26);
    g.lineTo(9, -20);
    g.moveTo(9, -20);
    g.lineTo(13, -26);
    g.lineTo(14, -18);
    g.fill();
    // 闭眼眯笑
    g.strokeStyle = '#332824';
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(6.2, -14, 1.8, 0.2, Math.PI - 0.2);
    g.stroke();
    g.beginPath();
    g.arc(10.8, -14, 1.8, 0.2, Math.PI - 0.2);
    g.stroke();
    // 卷曲小尾巴
    g.strokeStyle = '#e8904a';
    g.lineWidth = 3.2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-14, -7);
    g.quadraticCurveTo(-20, -14, -15, -19);
    g.stroke();
  });

  const propSwallow = make(48, 44, (g) => {
    g.translate(24, 34);
    g.fillStyle = '#253959';
    g.beginPath();
    g.ellipse(0, -10, 11, 6.2, -0.2, 0, Math.PI * 2);
    g.fill();
    // 剪刀尾
    g.beginPath();
    g.moveTo(-9, -7);
    g.lineTo(-19, -14);
    g.lineTo(-12, -5);
    g.lineTo(-18, -2);
    g.closePath();
    g.fill();
    // 浅白肚皮与橘红喉
    g.fillStyle = '#f5f8fc';
    g.beginPath();
    g.ellipse(2, -7.5, 6.5, 3.8, -0.1, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#e0664c';
    g.beginPath();
    g.arc(8.5, -11, 2.8, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#111824';
    g.beginPath();
    g.arc(7.5, -13, 1.2, 0, Math.PI * 2);
    g.fill();
  });

  const propTeacup = make(48, 48, (g) => {
    g.translate(24, 40);
    // 樱花粉瓷茶杯
    g.fillStyle = '#fff5f8';
    g.beginPath();
    g.roundRect(-10, -16, 18, 14, [2, 2, 7, 7]);
    g.fill();
    g.strokeStyle = '#f2a4be';
    g.lineWidth = 2.2;
    g.beginPath();
    g.arc(8.5, -9, 4.2, -Math.PI * 0.45, Math.PI * 0.45);
    g.stroke();
    // 樱花茶面与袅袅热气
    g.fillStyle = '#f9c2d4';
    g.beginPath();
    g.ellipse(-1, -15, 7.5, 2.2, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255, 240, 246, 0.8)';
    g.lineWidth = 1.6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-4, -20);
    g.quadraticCurveTo(-7, -25, -3, -29);
    g.moveTo(2, -20);
    g.quadraticCurveTo(5, -25, 1, -30);
    g.stroke();
  });

  const propFireflyJar = make(48, 52, (g) => {
    g.translate(24, 44);
    // 暖黄萤火光晕
    const glow = g.createRadialGradient(0, -14, 2, 0, -14, 18);
    glow.addColorStop(0, 'rgba(255, 245, 150, 0.92)');
    glow.addColorStop(0.55, 'rgba(170, 240, 145, 0.35)');
    glow.addColorStop(1, 'rgba(140, 220, 140, 0)');
    g.fillStyle = glow;
    g.beginPath();
    g.arc(0, -14, 18, 0, Math.PI * 2);
    g.fill();
    // 玻璃瓶与木塞
    g.fillStyle = 'rgba(220, 248, 255, 0.42)';
    g.strokeStyle = 'rgba(235, 255, 255, 0.85)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.roundRect(-8.5, -24, 17, 22, 6);
    g.fill();
    g.stroke();
    g.fillStyle = '#a8764c';
    g.fillRect(-5.5, -28, 11, 4.5);
    // 瓶中三点萤光
    g.fillStyle = '#fff9a8';
    [[-3, -15], [3, -11], [0, -19]].forEach(([x, y]) => {
      g.beginPath();
      g.arc(x, y, 2.0, 0, Math.PI * 2);
      g.fill();
    });
  });

  const propWindchime = make(48, 56, (g) => {
    g.translate(24, 48);
    // 玻璃风铃罩
    const grad = g.createRadialGradient(-3, -28, 2, 0, -24, 12);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
    grad.addColorStop(0.6, 'rgba(145, 226, 240, 0.72)');
    grad.addColorStop(1, 'rgba(72, 175, 205, 0.85)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, -25, 10, Math.PI, 0);
    g.lineTo(10, -18);
    g.quadraticCurveTo(0, -15, -10, -18);
    g.closePath();
    g.fill();
    // 垂线与红纸短册
    g.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(0, -18);
    g.lineTo(0, -3);
    g.stroke();
    g.fillStyle = '#f26a6a';
    g.fillRect(-3.2, -13, 6.4, 11);
  });

  const propFrog = make(48, 44, (g) => {
    g.translate(24, 36);
    g.fillStyle = '#5bb86b';
    g.beginPath();
    g.ellipse(0, -8, 11.5, 7.8, 0, 0, Math.PI * 2);
    g.fill();
    // 浅黄肚皮
    g.fillStyle = '#d8f2b8';
    g.beginPath();
    g.ellipse(0, -5.5, 7.5, 4.5, 0, 0, Math.PI * 2);
    g.fill();
    // 两只大眼睛
    [-5.5, 5.5].forEach((ex) => {
      g.fillStyle = '#5bb86b';
      g.beginPath();
      g.arc(ex, -15.5, 4.2, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(ex, -15.8, 2.6, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#18241c';
      g.beginPath();
      g.arc(ex + 0.5, -15.8, 1.3, 0, Math.PI * 2);
      g.fill();
    });
  });

  const propSquirrel = make(52, 52, (g) => {
    g.translate(26, 44);
    // 蓬松大尾巴
    g.fillStyle = '#c46a32';
    g.beginPath();
    g.ellipse(-10, -16, 7.5, 13, -0.35, 0, Math.PI * 2);
    g.fill();
    // 身体与浅色肚皮
    g.fillStyle = '#d97b3e';
    g.beginPath();
    g.ellipse(1, -11, 8.5, 10, 0.1, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#f7dec2';
    g.beginPath();
    g.ellipse(4, -10, 4.8, 6.8, 0.1, 0, Math.PI * 2);
    g.fill();
    // 头部与尖耳
    g.fillStyle = '#d97b3e';
    g.beginPath();
    g.arc(4, -22, 6.5, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(0, -27);
    g.lineTo(2, -33);
    g.lineTo(5, -27);
    g.fill();
    // 抱着的松果
    g.fillStyle = '#6e3d1e';
    g.beginPath();
    g.ellipse(9.5, -12, 3.8, 4.8, 0.25, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#1e1612';
    g.beginPath();
    g.arc(6.5, -23, 1.3, 0, Math.PI * 2);
    g.fill();
  });

  const propMushroom = make(46, 46, (g) => {
    g.translate(23, 38);
    g.fillStyle = '#f5ead6';
    g.beginPath();
    g.roundRect(-4.5, -14, 9, 13, 3);
    g.fill();
    g.fillStyle = '#d9483b';
    g.beginPath();
    g.arc(0, -13, 12.5, Math.PI, 0);
    g.closePath();
    g.fill();
    g.fillStyle = '#fff7e8';
    [[-5, -18, 2.2], [4, -20, 1.9], [0.5, -15.5, 1.7]].forEach(([x, y, r]) => {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    });
  });

  const propLantern = make(48, 52, (g) => {
    g.translate(24, 44);
    const glow = g.createRadialGradient(0, -15, 2, 0, -15, 19);
    glow.addColorStop(0, 'rgba(255, 214, 118, 0.92)');
    glow.addColorStop(0.55, 'rgba(245, 138, 62, 0.34)');
    glow.addColorStop(1, 'rgba(220, 90, 35, 0)');
    g.fillStyle = glow;
    g.beginPath();
    g.arc(0, -15, 19, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#f59e42';
    g.beginPath();
    g.ellipse(0, -15, 9.5, 11.5, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffe59c';
    g.beginPath();
    g.ellipse(0, -15, 4.8, 9.5, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#3b2416';
    g.fillRect(-5, -27.5, 10, 3);
    g.fillRect(-5, -4.5, 10, 3);
  });

  return {
    diamondSpeck,
    dendriteFrames,
    plateFrames,
    flocFrames,
    chunkFrames,
    sakuraFrames,
    fireflyFrames,
    autumnFrames,
    grainTile,
    glintStar,
    snowballBody,
    snowballShade,
    powderMist,
    springMist,
    summerMist,
    autumnMist,
    props: {
      snowman: { img: propSnowman, w: 28, h: 32, sink: 4 },
      pine: { img: propPine, w: 28, h: 34, sink: 4 },
      gift: { img: propGift, w: 22, h: 22, sink: 3 },
      robin: { img: propRobin, w: 28, h: 28, sink: 4 },
      cat: { img: propCat, w: 32, h: 28, sink: 4 },
      swallow: { img: propSwallow, w: 28, h: 26, sink: 4 },
      teacup: { img: propTeacup, w: 26, h: 26, sink: 3 },
      fireflyJar: { img: propFireflyJar, w: 26, h: 30, sink: 4 },
      windchime: { img: propWindchime, w: 26, h: 32, sink: 4 },
      frog: { img: propFrog, w: 28, h: 24, sink: 3 },
      squirrel: { img: propSquirrel, w: 30, h: 30, sink: 4 },
      mushroom: { img: propMushroom, w: 26, h: 26, sink: 4 },
      lantern: { img: propLantern, w: 26, h: 30, sink: 4 },
    },
  };
}

function pointInRoundedRect(px, py, x, y, w, h, r) {
  if (px < x || px > x + w || py < y || py > y + h) return false;
  const cr = clamp(r || 15.5, 0, Math.min(w, h) * 0.5);
  const lx = px - x;
  const ly = py - y;
  if (lx < cr && ly < cr) {
    return (lx - cr) * (lx - cr) + (ly - cr) * (ly - cr) <= cr * cr;
  }
  if (lx > w - cr && ly < cr) {
    const dx = lx - (w - cr);
    return dx * dx + (ly - cr) * (ly - cr) <= cr * cr;
  }
  if (lx < cr && ly > h - cr) {
    const dy = ly - (h - cr);
    return (lx - cr) * (lx - cr) + dy * dy <= cr * cr;
  }
  if (lx > w - cr && ly > h - cr) {
    const dx = lx - (w - cr);
    const dy = ly - (h - cr);
    return dx * dx + dy * dy <= cr * cr;
  }
  return true;
}

export class SnowEngine {
  constructor(canvas) {
    this.canvas = canvas;
    // 在 macOS 透明 WKWebView 上关闭 desynchronized，使用双缓冲 CoreAnimation 合成彻底消除撕裂闪动！
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.bank = createMaterialBank();
    this.grainPattern = this.ctx.createPattern(this.bank.grainTile, 'repeat');

    this.width = 1;
    this.height = 1;
    this.dpr = 1;

    this.season = 'winter';
    this.intensity = 'normal';
    this.paused = false;
    this.fullscreenAutoPause = true;
    this.nativeFullscreen = false;
    this.easterEggsEnabled = true;
    this.typingShakeEnabled = true;
    // 来自白噪音电台的三轨音量联动（壁炉融雪火星 / 窗外强风掀雪 / 八音盒音符与来客律动）
    this.radioWindBoost = 1.0;
    this.radioLevels = { fireplace: 0, wind: 0, musicBox: 0 };
    this.hearthEmbers = [];
    this.springRain = [];
    this.musicNotes = [];
    this.nextMusicNoteAt = 0;
    this.nextWindSweepAt = 0;
    this.pendingSprayMass = 0;
    this.dockHearth = {
      relX: 0.24,
      appear: 0,
      stokeBoost: 0,
      steamDamp: 0,
      flameLean: 0,
      vx: 0,
      tilt: 0,
      tiltVel: 0,
      rippleTimer: 0,
      ripples: [],
      x: 0,
      y: 0,
      active: false,
    };
    /** 四季丝滑物理过渡态（旧季风拂散去 + 积层扫净/融化 + 来客告别 + 新季随风飘入） */
    this.seasonTransition = null;
    this.departingFlakes = [];
    this.departingProps = [];
    this.onVisitorDiscovered = null;
    this.breakBanner = null;

    this.menuBarBottom = 38;
    this.lastKeySeq = 0;
    this.typingQuiver = 0;
    this.typingCombo = 0;
    this.lastTypingAt = -10;
    this.typingRimPulse = 0;

    this.time = 0;
    this.welcomeBoost = 3.5;
    // 自然彩蛋克制稀有化：首次等待约 55 秒厚雪静置，之后每 60~110 秒偶发，全屏自然上限最多 2 个
    this.nextPropCheckAt = 55;

    this.flakes = [];
    this.snowDrops = [];
    this.puffs = [];
    /** 站在某窗口积雪上的彩蛋挂件：{ kind, winId, bin, grow, tilt } */
    this.perchedProps = [];
    /** 被鼠标扫下或窗口抖落正在空中翻滚下坠的彩蛋：{ kind, x, y, vx, vy, rot, rotSpeed, age } */
    this.fallingProps = [];
    /** 自主展翅跨窗口飞行的鸟类来客（雪团肥啾 / 窗檐春燕） */
    this.flyingBirds = [];
    /** 推雪凝聚出的 3D 滚动大雪球：{ id, winId, x, vx, radius, mass, rot, idleBuildTimer, activeRolled } */
    this.snowballs = [];
    /** 从窗角滚落空中的立体大雪球 */
    this.fallingSnowballs = [];
    this._nextSnowballId = 1;
    /** 四季专属特色交互效果状态：春樱旋风 / 秋日疾风带 / 夏夜提灯聚萤 */
    this.sakuraVortices = [];
    this.autumnGusts = [];
    this.summerLanternPower = 0;
    this.lastVortexAt = -10;
    this.lastGustAt = -10;

    this.orderedWindows = [];
    this.ledges = new Map();
    this.visDirty = true;
    this._avgFrameMs = 16.6;
    this._frameDockWin = null;
    this._frameBreakCue = 0;

    this.cursor = null;
    this.prevCursor = null;

    this.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
    this._syncFlakePopulation(true);
  }

  get isEffectivelyPaused() {
    return this.paused || (this.fullscreenAutoPause && this.nativeFullscreen);
  }

  resize(w, h, dpr = 1) {
    this.width = Math.max(1, Math.round(w));
    this.height = Math.max(1, Math.round(h));
    // 大分辨率屏幕（如 1920x1200+）锁定 1.0x 主画布 DPR，直降 ~41% 透明覆盖层显存与录屏合成带宽
    const area = this.width * this.height;
    const maxDpr = area > 1800000 ? 1.0 : area > 1200000 ? 1.2 : 1.5;
    this.dpr = clamp(dpr, 1, maxDpr);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.visDirty = true;
    for (const ledge of this.ledges.values()) {
      ledge.urgentDirty = true;
    }
  }

  setSeason(season) {
    if (!SEASON_THEMES[season]) return;
    const targetActive = this.seasonTransition ? this.seasonTransition.toSeason : this.season;
    if (targetActive === season) return;

    // 首次初始化（尚无窗口/未首帧渲染）直接切换
    if (this.width <= 1 || this.orderedWindows.length === 0) {
      this._applySeasonImmediate(season);
      return;
    }

    const fromSeason = this.season;
    const dir = 1; // 温柔自左向右拂过的换季清风

    // 1. 将当前空中所有旧季元素快照进 departingFlakes，保留它们原本的四季形态，让换季清风把它们真实吹散，绝不原地突变！
    const cap = Math.min(this.flakes.length, 140);
    for (let i = 0; i < cap; i++) {
      const f = this.flakes[i];
      if (this.departingFlakes.length >= 200) break;
      this.departingFlakes.push({
        season: fromSeason,
        x: f.x,
        y: f.y,
        vx: (f.vx || 0) + dir * (110 + Math.random() * 140),
        vy: (f.vy || 10) - (18 + Math.random() * 36),
        radius: f.radius,
        kind: f.kind,
        swingPhase: f.swingPhase || 0,
        flutterPhase: f.flutterPhase || 0,
        alpha: f.alpha || 0.85,
        life: 0,
        maxLife: 0.72 + Math.random() * 0.45,
      });
    }
    // 阶段一先让主粒子池暂隐屏外，画面上只保留正在随清风飘散的旧季元素（绝不重影），待风幕扫清后新季再轻盈飘入！
    for (let i = 0; i < this.flakes.length; i++) {
      this.flakes[i].y = -180 - Math.random() * 220;
    }

    // 2. 旧季来客优雅告别：小鸟立刻展翅飞离屏幕，动物小跳挥别淡出，摆件轻化作季节微雾
    for (let pi = this.perchedProps.length - 1; pi >= 0; pi--) {
      const p = this.perchedProps[pi];
      const ledge = this.ledges.get(p.winId);
      if (!ledge) continue;
      const b = clamp(p.bin, 0, ledge.bins - 1);
      const posBin = typeof p.posBin === 'number' ? p.posBin : b;
      const wx = ledge.x + posBin * BIN_PX;
      const wy = ledge.y + ledge.archDrop[b] - ledge.renderH[b] - (p.hopY || 0);
      if (p.kind === 'robin' || p.kind === 'swallow') {
        this._launchBirdFlight(p, ledge, wx, wy, true, dir);
      } else {
        const isAnimal = p.kind === 'cat' || p.kind === 'squirrel' || p.kind === 'frog';
        this.departingProps.push({
          kind: p.kind,
          x: wx,
          y: wy,
          vx: isAnimal ? dir * (58 + Math.random() * 35) : dir * 16,
          vy: isAnimal ? -(75 + Math.random() * 35) : -14,
          facing: p.facing || dir,
          rot: p.tilt || 0,
          isAnimal,
          life: 0,
          maxLife: isAnimal ? 0.58 : 0.48,
        });
        this._spawnPuff(wx, wy - 8, dir * 24, -18, 4.5, 0.45);
      }
    }
    this.perchedProps.length = 0;
    this.fallingProps.length = 0;

    // 3. 冬日雪球温柔化雾散去
    for (let si = 0; si < this.snowballs.length; si++) {
      const sb = this.snowballs[si];
      const ledge = this.ledges.get(sb.winId);
      const sy = ledge ? ledge.y - sb.radius : this.height - 60;
      for (let k = 0; k < 4; k++) {
        this._spawnPuff(
          sb.x + (Math.random() - 0.5) * sb.radius,
          sy + (Math.random() - 0.5) * sb.radius * 0.5,
          dir * (35 + Math.random() * 55),
          -22 - Math.random() * 26,
          5.2,
          0.62
        );
      }
    }
    this.snowballs.length = 0;
    this.fallingSnowballs.length = 0;

    this.sakuraVortices.length = 0;
    this.autumnGusts.length = 0;
    this.summerLanternPower = 0;

    // 启动 1.45 秒两段式物理换季清风过渡（0~0.52：风幕扫净旧积层并送走旧季；0.52~1.0：新季随风轻盈飘入！）
    this.seasonTransition = {
      fromSeason,
      toSeason: season,
      dir,
      age: 0,
      duration: 1.45,
      swapped: false,
      prevWaveX: -120,
    };
  }

  _applySeasonImmediate(season) {
    this.season = season;
    const theme = SEASON_THEMES[season];
    this.snowballs.length = 0;
    this.fallingSnowballs.length = 0;
    this.perchedProps.length = 0;
    this.fallingProps.length = 0;
    this.flyingBirds.length = 0;
    this.sakuraVortices.length = 0;
    this.autumnGusts.length = 0;
    this.summerLanternPower = 0;
    this.pendingSprayMass = 0;
    this.nextPropCheckAt = this.time + 18;
    this.snowDrops.length = 0;

    for (const ledge of this.ledges.values()) {
      ledge.heights.fill(0);
      ledge.fresh.fill(0);
      ledge.packed.fill(0);
      ledge.renderH.fill(0);
      ledge.leftCornice = 0;
      ledge.rightCornice = 0;
      ledge.urgentDirty = true;
    }

    if (!theme.accumulates) {
      // 夏夜萤火虫从暗夜中柔和苏醒漫游
      for (let i = 0; i < this.flakes.length; i++) {
        const f = this.flakes[i];
        f.wanderAng = Math.random() * Math.PI * 2;
        f.restWinId = 0;
        f.restTimer = 0;
        f.x = Math.random() * this.width;
        f.y = Math.random() * this.height;
        f.vx = Math.cos(f.wanderAng) * 24;
        f.vy = Math.sin(f.wanderAng) * 24;
      }
    } else {
      // 新季飘落物从屏幕上方与迎风侧自然飘入，绝不凭空闪现覆盖屏幕！
      for (let i = 0; i < this.flakes.length; i++) {
        const f = this.flakes[i];
        f.restWinId = 0;
        f.restTimer = 0;
        f.x = Math.random() * this.width;
        f.y = -18 - Math.random() * (this.height * 0.65);
        f.gustVx = 65 + Math.random() * 55;
        f.gustVy = 0;
      }
    }
  }

  _stepSeasonTransition(dt) {
    // 1. 步进离场中的旧季空中粒子（保持旧季造型随风飘散淡出）
    for (let i = this.departingFlakes.length - 1; i >= 0; i--) {
      const df = this.departingFlakes[i];
      df.life += dt;
      df.swingPhase += dt * 4.2;
      df.flutterPhase += dt * 6.5;
      df.vx += 95 * dt;
      df.vy += (df.season === 'summer' ? -25 : 22) * dt;
      df.x += df.vx * dt;
      df.y += (df.vy + Math.sin(df.swingPhase) * 18) * dt;
      if (df.life >= df.maxLife || df.x > this.width + 80 || df.x < -80) {
        this.departingFlakes.splice(i, 1);
      }
    }

    // 2. 步进离场中的旧季来客（小动物轻跳跑开淡出，摆件轻化淡出）
    for (let i = this.departingProps.length - 1; i >= 0; i--) {
      const dp = this.departingProps[i];
      dp.life += dt;
      dp.x += dp.vx * dt;
      dp.y += dp.vy * dt;
      if (dp.isAnimal) dp.vy += 320 * dt;
      if (dp.life >= dp.maxLife) {
        this.departingProps.splice(i, 1);
      }
    }

    const tr = this.seasonTransition;
    if (!tr) return;
    tr.age += dt;
    const u = clamp(tr.age / tr.duration, 0, 1);

    // 阶段一 (0..0.52)：隐形换季清风波前自左向右横扫所有窗沿与 Dock，把旧积层物理吹飞/融清！
    if (!tr.swapped) {
      const sweepU = clamp(u / 0.52, 0, 1);
      const easeSweep = sweepU < 0.5 ? 2 * sweepU * sweepU : 1 - Math.pow(-2 * sweepU + 2, 2) / 2;
      const waveX = -80 + easeSweep * (this.width + 200);

      for (const ledge of this.ledges.values()) {
        let touched = false;
        for (let b = 0; b < ledge.bins; b++) {
          const bx = ledge.x + b * BIN_PX;
          if (bx <= waveX && ledge.heights[b] > 0.05) {
            const oldH = ledge.heights[b];
            ledge.heights[b] = 0;
            ledge.fresh[b] = 0;
            ledge.packed[b] = 0;
            ledge.renderH[b] = 0;
            touched = true;
            // 在风幕扫过积层的瞬间掀起真实旧季碎屑/花瓣/雪雾飞走！
            if (oldH > 1.5 && b % 5 === 0 && this.departingFlakes.length < 220) {
              this.departingFlakes.push({
                season: tr.fromSeason,
                x: bx,
                y: ledge.y - oldH * 0.6,
                vx: 155 + Math.random() * 145,
                vy: -(45 + Math.random() * 75),
                radius: 2.2 + Math.random() * 1.8,
                kind: 2,
                swingPhase: Math.random() * Math.PI * 2,
                flutterPhase: Math.random() * 3,
                alpha: 0.9,
                life: 0,
                maxLife: 0.65 + Math.random() * 0.35,
              });
              if (Math.random() < 0.45) {
                this._spawnPuff(bx, ledge.y - oldH * 0.5, 95, -26, 4.2, 0.48);
              }
            }
          }
        }
        if (touched) {
          ledge.leftCornice = 0;
          ledge.rightCornice = 0;
          ledge.urgentDirty = true;
        }
      }
      tr.prevWaveX = waveX;

      // Dock 实体摆件在阶段一柔和熄灭/隐去
      if (this.dockHearth) {
        this.dockHearth.appear = Math.max(0, this.dockHearth.appear - dt * 3.8);
      }

      if (u >= 0.52) {
        tr.swapped = true;
        this._applySeasonImmediate(tr.toSeason);
      }
    }

    if (u >= 1) {
      this.seasonTransition = null;
    }
  }

  _drawSeasonTransition(ctx) {
    const { diamondSpeck, dendriteFrames, sakuraFrames, fireflyFrames, autumnFrames } = this.bank;

    // 1. 绘制随换季清风飘散的旧季空中元素（保留旧季真实造型，与新季飘落自然交叠！）
    if (this.departingFlakes.length > 0) {
      for (let i = 0; i < this.departingFlakes.length; i++) {
        const df = this.departingFlakes[i];
        const t = df.life / df.maxLife;
        const alpha = df.alpha * Math.pow(Math.max(0, 1 - t), 1.35);
        if (alpha <= 0.015) continue;
        const frame = Math.abs(df.flutterPhase | 0) % 3;
        if (df.season === 'spring' || df.season === 'autumn') {
          const img = df.season === 'spring' ? sakuraFrames[frame] : autumnFrames[frame];
          const r = df.radius * (df.season === 'spring' ? 2.1 : 2.3);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(df.x, df.y);
          ctx.rotate(Math.sin(df.swingPhase) * 1.1 + 0.45);
          ctx.scale(1, 0.55 + 0.45 * Math.abs(Math.cos(df.swingPhase)));
          ctx.drawImage(img, -r, -r, r * 2, r * 2);
          ctx.restore();
        } else if (df.season === 'summer') {
          const r = df.radius * 2.2;
          ctx.globalAlpha = alpha;
          ctx.drawImage(fireflyFrames[frame], df.x - r, df.y - r, r * 2, r * 2);
        } else {
          const img = df.kind === 2 ? dendriteFrames[frame] : diamondSpeck;
          const r = df.radius * 1.75;
          ctx.globalAlpha = alpha;
          ctx.drawImage(img, df.x - r, df.y - r, r * 2, r * 2);
        }
      }
      ctx.globalAlpha = 1;
    }

    // 2. 绘制优雅挥别淡出的旧季来客
    if (this.departingProps.length > 0) {
      for (let i = 0; i < this.departingProps.length; i++) {
        const dp = this.departingProps[i];
        const t = dp.life / dp.maxLife;
        const alpha = Math.pow(Math.max(0, 1 - t), 1.4);
        const s = dp.isAnimal ? 1 - t * 0.15 : 1 - t * 0.45;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(dp.x, dp.y);
        ctx.rotate(dp.rot);
        ctx.scale((dp.facing || 1) * s, s);
        drawChibiVisitor(ctx, dp.kind, {
          time: this.time,
          phase: this.time * 9,
          moving: dp.isAnimal,
          hopY: dp.isAnimal ? 12 : 0,
        });
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    // 3. 极克制的换季光晕轻纱（随风幕柔和掠过全屏，绝不喧宾夺主）
    const tr = this.seasonTransition;
    if (tr) {
      const u = clamp(tr.age / tr.duration, 0, 1);
      const veilAlpha = Math.sin(u * Math.PI) * 0.085;
      if (veilAlpha > 0.004) {
        const sweepX = -this.width * 0.25 + u * this.width * 1.5;
        const bandW = Math.max(260, this.width * 0.34);
        const grad = ctx.createLinearGradient(sweepX - bandW, 0, sweepX + bandW, 0);
        const rgb =
          tr.toSeason === 'spring'
            ? '255, 212, 228'
            : tr.toSeason === 'summer'
              ? '216, 255, 178'
              : tr.toSeason === 'autumn'
                ? '255, 204, 146'
                : '216, 236, 255';
        grad.addColorStop(0, `rgba(${rgb}, 0)`);
        grad.addColorStop(0.5, `rgba(${rgb}, ${veilAlpha.toFixed(4)})`);
        grad.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, this.width, this.height);
      }
    }
  }

  triggerBreakCue(customText = '') {
    const theme = SEASON_THEMES[this.season] || SEASON_THEMES.winter;
    const extraFlakes = [];
    for (let i = 0; i < 72; i++) {
      extraFlakes.push({
        x: Math.random() * this.width,
        y: -20 - Math.random() * (this.height * 0.85),
        vx: (Math.random() - 0.5) * 26,
        vy: 30 + Math.random() * 34,
        radius: 3.4 + Math.random() * 3.4,
        phase: Math.random() * Math.PI * 2,
        freq: 0.9 + Math.random() * 1.1,
        sway: 18 + Math.random() * 28,
        kind: (i % 3) + 1,
        alpha: 0.55 + Math.random() * 0.35,
      });
    }
    this.breakBanner = {
      text: customText || theme.breakText,
      age: 0,
      duration: 20.0,
      extraFlakes,
    };
    // 窗顶积雪/花瓣/落叶温柔轻震飘落一缕，像一阵清风推开了窗
    this.triggerTypingTremor(1.8);
  }

  _getBreakCueStrength() {
    const b = this.breakBanner;
    if (!b) return 0;
    const fadeIn = clamp(b.age / 2.2, 0, 1);
    const fadeOut = clamp((b.duration - b.age) / 2.6, 0, 1);
    const easeIn = 1 - Math.pow(1 - fadeIn, 3);
    const easeOut = 1 - Math.pow(1 - fadeOut, 2);
    return Math.min(easeIn, easeOut);
  }

  setIntensity(mode) {
    if (!INTENSITY_PRESETS[mode]) return;
    this.intensity = mode;
    this._syncFlakePopulation(false);
  }

  setPaused(paused) {
    this.paused = !!paused;
    if (this.isEffectivelyPaused) {
      this.ctx.clearRect(0, 0, this.width, this.height);
    }
  }

  setFullscreenAutoPause(enabled) {
    this.fullscreenAutoPause = !!enabled;
    if (this.isEffectivelyPaused) {
      this.ctx.clearRect(0, 0, this.width, this.height);
    }
  }

  setEasterEggsEnabled(enabled) {
    this.easterEggsEnabled = !!enabled;
    if (!this.easterEggsEnabled) {
      this.perchedProps.length = 0;
      this.fallingProps.length = 0;
      this.flyingBirds.length = 0;
    } else {
      this.nextPropCheckAt = this.time + 45;
    }
  }

  setTypingShakeEnabled(enabled) {
    this.typingShakeEnabled = !!enabled;
  }

  setRadioWindBoost(boost) {
    this.radioWindBoost = clamp(Number(boost) || 1.0, 1.0, 2.2);
  }

  setRadioLevels({ fireplace, wind, musicBox } = {}) {
    if (typeof fireplace === 'number') this.radioLevels.fireplace = clamp(fireplace, 0, 1);
    if (typeof wind === 'number') {
      this.radioLevels.wind = clamp(wind, 0, 1);
      this.radioWindBoost = 1.0 + this.radioLevels.wind * 1.15;
    }
    if (typeof musicBox === 'number') this.radioLevels.musicBox = clamp(musicBox, 0, 1);
  }

  updateDesktopFrame({ windows, activeWindow, nativeFullscreen, menuBarBottom, keySeq, cursor }) {
    if (typeof menuBarBottom === 'number' && Number.isFinite(menuBarBottom)) {
      this.menuBarBottom = Math.max(0, menuBarBottom);
    }
    if (typeof nativeFullscreen === 'boolean') {
      const wasPaused = this.isEffectivelyPaused;
      this.nativeFullscreen = nativeFullscreen;
      if (!wasPaused && this.isEffectivelyPaused) {
        this.ctx.clearRect(0, 0, this.width, this.height);
      }
    }
    if (Array.isArray(windows)) {
      let changed = windows.length !== this.orderedWindows.length;
      if (!changed) {
        for (let i = 0; i < windows.length; i++) {
          const a = windows[i];
          const b = this.orderedWindows[i];
          const wTol = a.isDock ? 4.5 : 0.4;
          if (
            a.id !== b.id ||
            Math.abs(a.x - b.x) > wTol ||
            Math.abs(a.y - b.y) > 0.4 ||
            Math.abs(a.w - b.w) > wTol ||
            Math.abs(a.h - b.h) > 0.4
          ) {
            changed = true;
            break;
          }
        }
      }
      if (changed) {
        this.orderedWindows = windows.map((w) => ({ ...w }));
        this.visDirty = true;
      }
    } else if (activeWindow !== undefined) {
      this.orderedWindows = activeWindow ? [{ ...activeWindow }] : [];
      this.visDirty = true;
    }
    if (cursor !== undefined) {
      this.cursor = cursor ? { ...cursor } : null;
    }
    if (typeof keySeq === 'number' && keySeq > 0) {
      if (this.lastKeySeq > 0 && keySeq !== this.lastKeySeq && this.typingShakeEnabled) {
        const delta = clamp(keySeq - this.lastKeySeq, 1, 4);
        this.triggerTypingTremor(delta);
      }
      this.lastKeySeq = keySeq;
    }
  }

  /**
   * 桌面打字声波共振互动（作用于整扇「窗户」的全方位物理反馈）：
   * 1. 窗沿微光呼吸脉动：每次敲击沿活动窗口顶沿掠过一缕极克制的季节微光（裸窗也能感受到窗户的物理回应）；
   * 2. 窗沿声波微风：轻轻推拂靠近活动窗框四周的飘雪 / 樱瓣 / 落叶，夏夜则惊起窗沿停驻萤火虫轻舞；
   * 3. 窗顶来客随敲击律动：摆件（风铃/灯笼/茶杯/松树）随节拍微晃、茶杯多冒一缕热气；小动物轻点微震，连打心流时还会跟着小跳，极速连打会惊飞停在活动窗上的小鸟；
   * 4. 雪球微颤：活动窗上的雪球随敲击轻微来回滚动；
   * 5. Dock 电台联动：连续打字心流会轻轻助燃 Dock 柴火/炭火溅起一两颗火星，春日则在水钵荡开细微涟漪；
   * 6. 积层鼓面跳珠与檐角雪瀑：窗顶积雪/花瓣/落叶向上轻跳，连打时左右檐角抖落一缕更欢快的碎雪/花雨！
   */
  triggerTypingTremor(intensity = 1) {
    if (this.isEffectivelyPaused || !this.typingShakeEnabled) return;
    const nowGap = this.time - this.lastTypingAt;
    this.typingCombo = nowGap < 0.85 ? Math.min(28, this.typingCombo + intensity) : Math.min(4, intensity);
    this.lastTypingAt = this.time;
    const flowFactor = clamp(this.typingCombo / 14, 0, 1);

    this.typingQuiver = clamp(this.typingQuiver + (0.48 + flowFactor * 0.25) * intensity, 0, 1.45);
    this.typingRimPulse = clamp(this.typingRimPulse + 0.55 + flowFactor * 0.35, 0, 1);

    const activeWin = this._getActiveAppWindow();

    // A. 活动窗口四周声波微风：轻拂窗框附近 54px 内的空中飘落物（四季皆生效）
    if (activeWin) {
      const awL = activeWin.x - 54;
      const awR = activeWin.x + activeWin.w + 54;
      const awT = activeWin.y - 54;
      const awB = activeWin.y + activeWin.h + 24;
      const cx = activeWin.x + activeWin.w * 0.5;
      for (let i = 0; i < this.flakes.length; i++) {
        const f = this.flakes[i];
        if (this.season === 'summer' && f.restWinId === activeWin.id && Math.random() < 0.65) {
          f.restWinId = 0;
          f.vx = (Math.random() - 0.5) * 58;
          f.vy = -(38 + Math.random() * 42);
          f.wanderAng = Math.atan2(f.vy, f.vx);
          continue;
        }
        if (f.x >= awL && f.x <= awR && f.y >= awT && f.y <= awB) {
          // 靠近窗沿顶边或两侧的飘落物受到极轻的向外/向上声波震拂
          const nearTop = Math.abs(f.y - activeWin.y) < 52;
          const nearSide = Math.abs(f.x - activeWin.x) < 44 || Math.abs(f.x - (activeWin.x + activeWin.w)) < 44;
          if (nearTop || nearSide) {
            const outDir = f.x >= cx ? 1 : -1;
            const kick = (16 + flowFactor * 24) * (0.6 + Math.random() * 0.5);
            if (this.season === 'summer') {
              f.vx += outDir * kick * 0.65;
              f.vy -= kick * 0.55;
            } else {
              f.gustVx = clamp((f.gustVx || 0) + outDir * kick, -140, 140);
              f.gustVy = clamp((f.gustVy || 0) - kick * 0.72, -120, 80);
            }
          }
        }
      }
    }

    // B. 活动窗口与 Dock 上的来客随打字节拍真实互动（即使裸窗零积雪也完全生效！）
    for (let pi = this.perchedProps.length - 1; pi >= 0; pi--) {
      const p = this.perchedProps[pi];
      const ledge = this.ledges.get(p.winId);
      if (!ledge) continue;
      const onActive = activeWin && p.winId === activeWin.id;
      const onDock = ledge.isDock;
      if (!onActive && !onDock) continue;

      const amp = onActive ? 1.0 : 0.45;
      const isAnimal = p.kind === 'cat' || p.kind === 'squirrel' || p.kind === 'frog';
      const isBird = p.kind === 'robin' || p.kind === 'swallow';

      if (isBird) {
        p.scaleX = 1.06;
        p.scaleY = 0.93;
        if (onActive && this.typingCombo >= 18 && Math.random() < 0.35 && p.grow > 0.8) {
          const bWx = ledge.x + (p.posBin ?? p.bin) * BIN_PX;
          const bWy = ledge.y + ledge.archDrop[p.bin] - ledge.renderH[p.bin];
          if (this._launchBirdFlight(p, ledge, bWx, bWy, false, 0)) {
            this.perchedProps.splice(pi, 1);
            continue;
          }
        } else if ((p.hopY || 0) === 0 && this.typingCombo >= 7 && Math.random() < 0.45 * amp) {
          p.hopVy = 54 + Math.random() * 24;
        }
      } else if (isAnimal) {
        p.scaleX = 1.06 + flowFactor * 0.05;
        p.scaleY = 0.94 - flowFactor * 0.04;
        if ((p.hopY || 0) === 0 && this.typingCombo >= 8 && Math.random() < 0.38 * amp) {
          p.hopVy = (p.kind === 'frog' ? 78 : 52) * amp;
        }
      } else {
        // 摆件类（风铃 / 灯笼 / 小松树 / 小雪人 / 暖茶 / 蘑菇 / 萤火罐）：机械微震摇摆
        const dir = Math.random() < 0.5 ? -1 : 1;
        const kick = (p.kind === 'windchime' || p.kind === 'lantern' ? 2.8 : 1.7) * amp * (0.7 + flowFactor * 0.6);
        p.tiltVel = clamp((p.tiltVel || 0) + dir * kick, -6.5, 6.5);
        if (p.kind === 'teacup' && Math.random() < 0.55) {
          const tx = ledge.x + (p.posBin ?? p.bin) * BIN_PX;
          const ty = ledge.y + ledge.archDrop[p.bin] - ledge.renderH[p.bin] - 18;
          this._spawnPuff(tx, ty, (Math.random() - 0.5) * 10, -22, 3.0, 0.55);
        }
      }
    }

    // C. 活动窗口上的雪球随敲击微微滚颤
    if (activeWin && this.snowballs.length > 0) {
      for (let si = 0; si < this.snowballs.length; si++) {
        const sb = this.snowballs[si];
        if (sb.winId === activeWin.id) {
          const jolt = (Math.random() < 0.5 ? -1 : 1) * (16 + flowFactor * 22);
          sb.vx = clamp(sb.vx + jolt, -95, 95);
        }
      }
    }

    // D. 连打心流与 Dock 柴火/炭火/水钵共振（写字时火炉微微噼啪助燃，春日水钵泛起细微涟漪！）
    const h = this.dockHearth;
    if (h && h.active && h.appear > 0.35 && this.typingCombo >= 3) {
      if ((this.season === 'winter' || this.season === 'autumn') && Math.random() < 0.42 + flowFactor * 0.35) {
        h.stokeBoost = Math.min(1.4, h.stokeBoost + 0.14);
        if (this.hearthEmbers.length < 56) {
          this.hearthEmbers.push({
            x: h.x + (Math.random() - 0.5) * 16,
            y: h.y - 10,
            vx: h.flameLean * 34 + (Math.random() - 0.5) * 28,
            vy: -(62 + Math.random() * 58),
            size: 1.4 + Math.random() * 1.6,
            life: 0,
            maxLife: 1.0 + Math.random() * 0.8,
            phase: Math.random() * Math.PI * 2,
          });
        }
      } else if (this.season === 'spring' && h.ripples.length < 6 && Math.random() < 0.5) {
        h.ripples.push({ ox: (Math.random() - 0.5) * 16, r: 1.0, maxR: 11, alpha: 0.75 });
      }
    }

    if (this.season === 'summer') return;

    for (let k = 0; k < this.orderedWindows.length; k++) {
      const win = this.orderedWindows[k];
      const ledge = this.ledges.get(win.id);
      if (!ledge) continue;

      const isPrimary = (activeWin && win.id === activeWin.id) || win.isDock;
      const scale = (isPrimary ? 1.0 : 0.65) * (1 + flowFactor * 0.35);
      const { heights, archDrop, vis, bins } = ledge;

      // 寻找当前该窗口/Dock 上真正有可见积雪/花瓣/落叶的格点列表，并计算实际平均厚度
      const snowyBins = [];
      let snowySum = 0;
      for (let b = 2; b < bins - 2; b += 2) {
        if (vis[b] && heights[b] >= 1.0) {
          snowyBins.push(b);
          snowySum += heights[b];
        }
      }
      if (snowyBins.length === 0) continue;
      const avgSnowH = snowySum / snowyBins.length;
      const thickFactor = clamp(avgSnowH / 26, 0.14, 2.4);

      // 1. 积层鼓面跳珠：冬雪按厚度扬起碎雪粒；春樱/秋叶按真实单片质量扣减，绝不凭空倍增叶片数
      const isLeafSeason = this.season === 'spring' || this.season === 'autumn';
      const interiorSnowy = snowyBins.filter((b) => b >= 5 && b <= bins - 6);
      if (interiorSnowy.length > 0) {
        if (isLeafSeason) {
          const leafUnit = this.season === 'spring' ? LEAF_UNIT_MASS.spring : LEAF_UNIT_MASS.autumn;
          const hopCount = thickFactor > 0.35 && intensity > 0.65 ? 2 : 1;
          for (let n = 0; n < hopCount; n++) {
            const b = interiorSnowy[Math.floor(Math.random() * interiorSnowy.length)];
            // 统计该处邻域 5 格的真实叶片质量，攒够约 1 片叶子的量才抖起 1 片
            let avail = 0;
            for (let k = -2; k <= 2; k++) {
              const idx = b + k;
              if (idx >= 1 && idx < bins - 1) avail += heights[idx];
            }
            if (avail < leafUnit * 0.72) continue;
            const take = Math.min(avail, leafUnit);
            const ratio = take / avail;
            for (let k = -2; k <= 2; k++) {
              const idx = b + k;
              if (idx >= 1 && idx < bins - 1) {
                const dec = heights[idx] * ratio;
                heights[idx] -= dec;
                fresh[idx] = Math.min(fresh[idx], heights[idx]);
              }
            }
            ledge.dirtyDelta += take;
            const wx = ledge.x + b * BIN_PX + (Math.random() - 0.5) * 4;
            const wy = ledge.y + archDrop[b] - heights[b] - 2.5;
            this._emitSnowParcel(
              wx,
              wy,
              take,
              (Math.random() - 0.5) * (38 + thickFactor * 16),
              -(62 + Math.random() * 52) * (0.8 + intensity * 0.16),
              0,
              0.28,
              true
            );
          }
        } else {
          const hopCount = clamp(Math.round((1 + intensity * 1.4) * scale * (0.45 + thickFactor * 0.75)), 1, 9);
          for (let n = 0; n < hopCount; n++) {
            const b = interiorSnowy[Math.floor(Math.random() * interiorSnowy.length)];
            const shave = Math.min(heights[b] * 0.25, clamp(heights[b] * (0.045 + thickFactor * 0.03), 0.18, 1.85));
            if (shave <= 0.08) continue;
            heights[b] -= shave;
            ledge.dirtyDelta += shave;
            const wx = ledge.x + b * BIN_PX + (Math.random() - 0.5) * 4;
            const wy = ledge.y + archDrop[b] - heights[b] - 2.5;
            this._emitSnowParcel(
              wx,
              wy,
              shave,
              (Math.random() - 0.5) * (34 + thickFactor * 16),
              -(72 + Math.random() * 64) * (0.78 + intensity * 0.18 + flowFactor * 0.2 + thickFactor * 0.1),
              0,
              0.03,
              true
            );
          }
        }
      }

      // 2. 敲击震动将积雪向窗口两侧边缘微推蓄力，两侧檐角掉落量与局部积雪厚度正比
      const shoulderBins = Math.min(Math.floor(bins * 0.35), Math.ceil((ledge.cornerRadius + 10) / BIN_PX));
      const cornicePush = (0.1 + thickFactor * 0.22) * intensity * scale;
      ledge.leftCornice += cornicePush;
      ledge.rightCornice += cornicePush;

      if (!ledge.isDock) {
        const spillProb = clamp((0.45 + thickFactor * 0.22 + flowFactor * 0.22) * scale, 0.2, 0.96);
        const leftEdgeBin = Math.min(bins - 2, Math.max(2, shoulderBins));
        const rightEdgeBin = Math.max(1, Math.min(bins - 3, bins - 1 - shoulderBins));
        if (vis[leftEdgeBin] && heights[leftEdgeBin] >= 1.2 && Math.random() < spillProb) {
          const localThick = clamp(heights[leftEdgeBin] / 24, 0.15, 2.2);
          const dropMass = Math.min(heights[leftEdgeBin] * 0.26, 0.42 + localThick * (1.8 + flowFactor * 0.8));
          heights[leftEdgeBin] -= dropMass;
          ledge.urgentDirty = true;
          this._spillSnowAtWindowEdge(ledge, -1, dropMass, -48 - thickFactor * 16, 16, k);
        }
        if (vis[rightEdgeBin] && heights[rightEdgeBin] >= 1.2 && Math.random() < spillProb) {
          const localThick = clamp(heights[rightEdgeBin] / 24, 0.15, 2.2);
          const dropMass = Math.min(heights[rightEdgeBin] * 0.26, 0.42 + localThick * (1.8 + flowFactor * 0.8));
          heights[rightEdgeBin] -= dropMass;
          ledge.urgentDirty = true;
          this._spillSnowAtWindowEdge(ledge, 1, dropMass, 48 + thickFactor * 16, 16, k);
        }
      }
    }
  }

  shakeActiveSnow(strength = 1.0) {
    // 夏夜模式没有积雪：点击「抖落」化作一阵清凉夏夜微风，惊起窗沿停驻萤火虫并带起满屏微光齐舞！
    if (this.season === 'summer') {
      const gustDir = Math.random() < 0.5 ? -1 : 1;
      for (let i = 0; i < this.flakes.length; i++) {
        const f = this.flakes[i];
        f.restWinId = 0;
        f.restTimer = 0;
        f.vx += gustDir * (90 + Math.random() * 140) * strength;
        f.vy -= (28 + Math.random() * 65) * strength;
        f.wanderAng = Math.atan2(f.vy, f.vx);
      }
      for (let k = 0; k < this.orderedWindows.length; k++) {
        this._detachPropsOnWindow(this.orderedWindows[k].id, gustDir * 90, -90, true);
      }
      return;
    }

    const isLeafSeason = this.season === 'spring' || this.season === 'autumn';
    for (let k = 0; k < this.orderedWindows.length; k++) {
      const ledge = this.ledges.get(this.orderedWindows[k].id);
      if (!ledge) continue;
      this._detachPropsOnWindow(ledge.id, (Math.random() - 0.5) * 140, -110, true);

      if (isLeafSeason) {
        // 春樱 / 秋叶点击「抖落」：全窗均匀卷起，粒子数严格按实际积层总量与厚度守恒（薄层稀落几片，厚堆漫天旋舞）
        const { heights, fresh, archDrop, vis, bins } = ledge;
        const isSpring = this.season === 'spring';
        const dir = Math.random() < 0.5 ? -1 : 1;
        const liftRatio = clamp(0.84 * strength, 0.42, 0.96);

        // 严格按单瓣/单叶标准质量 1:1 换算数量：窗上积了多少片就抖起多少片，不再凭空倍增
        let estTotal = 0;
        for (let b = 1; b < bins - 1; b++) {
          if (vis[b] && heights[b] > 0.12) estTotal += heights[b] * liftRatio;
        }
        const leafUnit = isSpring ? LEAF_UNIT_MASS.spring : LEAF_UNIT_MASS.autumn;
        if (estTotal < leafUnit * 0.45) continue;
        const naturalCount = Math.max(1, Math.round(estTotal / leafUnit));
        const desiredCount = clamp(naturalCount, 1, 140);
        const unitMass = Math.max(leafUnit, estTotal / desiredCount);

        let accMass = 0;
        let emitted = 0;
        for (let b = 1; b < bins - 1; b++) {
          if (!vis[b] || heights[b] < 0.12) continue;
          const lifted = heights[b] * liftRatio;
          heights[b] -= lifted;
          fresh[b] = Math.min(fresh[b], heights[b]);
          accMass += lifted;
          while (accMass >= unitMass) {
            accMass -= unitMass;
            emitted++;
            const wx = ledge.x + b * BIN_PX + (Math.random() - 0.5) * 4;
            const wy = ledge.y + archDrop[b] - heights[b] - 2;
            this._emitSnowParcel(
              wx,
              wy,
              unitMass,
              dir * (52 + Math.random() * 125) + (Math.random() - 0.5) * 68,
              -(62 + Math.random() * 110),
              0,
              0.35,
              true
            );
          }
        }
        if (accMass >= leafUnit * 0.55 || (emitted === 0 && accMass >= leafUnit * 0.45)) {
          const midB = clamp(Math.floor(bins * 0.5), 1, bins - 2);
          this._emitSnowParcel(
            ledge.x + midB * BIN_PX,
            ledge.y + archDrop[midB] - 2,
            accMass,
            dir * (45 + Math.random() * 90),
            -(55 + Math.random() * 80),
            0,
            0.35,
            true
          );
        }
        ledge.urgentDirty = true;
        continue;
      }

      for (let si = this.snowballs.length - 1; si >= 0; si--) {
        if (this.snowballs[si].winId === ledge.id) {
          const sb = this.snowballs.splice(si, 1)[0];
          const edgeDir = sb.x < ledge.x + ledge.w * 0.5 ? -1 : 1;
          this.fallingSnowballs.push({
            x: edgeDir > 0 ? ledge.x + ledge.w + sb.radius * 0.6 : ledge.x - sb.radius * 0.6,
            y: ledge.y + 6,
            vx: edgeDir * (75 + Math.random() * 60),
            vy: -25,
            radius: sb.radius,
            mass: sb.mass,
            rot: sb.rot,
            rotSpeed: edgeDir * 4.5,
            age: 0,
            sourceY: ledge.y,
          });
        }
      }
      this._shedFromLedgeToEdges(ledge, clamp(0.88 * strength, 0.35, 0.98), 165 * strength, k);
    }
  }

  debugFillLedge(targetThickness = 18) {
    this._syncAllWindows(0.016);
    this._rebuildVisibilityMasks();
    for (let k = 0; k < this.orderedWindows.length; k++) {
      const ledge = this.ledges.get(this.orderedWindows[k].id);
      if (!ledge) continue;
      const { heights, capProfile, capTaper, vis, bins } = ledge;
      for (let i = 0; i < bins; i++) {
        if (!vis[i]) continue;
        const u = i / Math.max(1, bins - 1);
        const dune =
          0.76 +
          0.17 * Math.sin(u * Math.PI * 5.2 + ledge.seed) +
          0.1 * Math.cos(u * Math.PI * 11.4 - ledge.seed);
        const val = targetThickness * dune * capTaper[i];
        heights[i] = Math.min(capProfile[i] * capTaper[i], Math.max(heights[i], val));
      }
      this._relaxLedge(ledge, false, k, 0.016);
      ledge.urgentDirty = true;
    }
    if (this.easterEggsEnabled) {
      this._trySpawnEasterEgg(true);
    }
  }

  /** 原地重置雪花属性（0 堆内存分配，彻底消除 GC 抖动！） */
  _resetFlake(f, scatterScreen = false) {
    const roll = Math.random();
    if (roll < 0.34) {
      f.depth = 0.2 + Math.random() * 0.24;
      f.kind = 0;
      f.radius = 1.6 + Math.random() * 1.2;
      f.alpha = 0.52 + Math.random() * 0.3;
    } else if (roll < 0.7) {
      f.depth = 0.44 + Math.random() * 0.36;
      f.kind = 1;
      f.radius = 2.8 + Math.random() * 2.1;
      f.alpha = 0.78 + Math.random() * 0.2;
    } else if (roll < 0.9) {
      f.depth = 0.58 + Math.random() * 0.38;
      f.kind = 2;
      f.radius = 4.2 + Math.random() * 2.4;
      f.alpha = 0.76 + Math.random() * 0.2;
    } else {
      f.depth = 0.65 + Math.random() * 0.32;
      f.kind = 3;
      f.radius = 3.8 + Math.random() * 2.0;
      f.alpha = 0.72 + Math.random() * 0.2;
    }

    f.x = Math.random() * (this.width + 150) - 75;
    f.y = scatterScreen ? Math.random() * this.height : -12 - Math.random() * 90;
    f.vx = 0;
    f.vy = 0;
    f.gustVx = 0;
    f.gustVy = 0;
    f.baseVy = 46 + f.depth * 64 + Math.random() * 18;
    f.swingPhase = Math.random() * Math.PI * 2;
    f.swingFreq = 1.1 + Math.random() * 1.5;
    f.glideAmp = 12 + f.depth * 22;
    f.flutterPhase = Math.random() * 6;
    f.flutterSpeed = 1.5 + Math.random() * 2.2;
    return f;
  }

  _makeFlake(scatterScreen = false) {
    return this._resetFlake(
      {
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        baseVy: 60,
        depth: 0.5,
        radius: 3,
        alpha: 0.8,
        swingPhase: 0,
        swingFreq: 1.5,
        glideAmp: 20,
        flutterPhase: 0,
        flutterSpeed: 2,
        kind: 1,
      },
      scatterScreen
    );
  }

  _syncFlakePopulation(scatterScreen) {
    const want = INTENSITY_PRESETS[this.intensity].count;
    while (this.flakes.length < want) {
      this.flakes.push(this._makeFlake(scatterScreen));
    }
    if (this.flakes.length > want) {
      this.flakes.length = want;
    }
  }

  _windAt(x, y, baseAmp) {
    const amp = baseAmp * this.radioWindBoost;
    const t = this.time;
    const macroGust = Math.sin(t * 0.34) * amp + Math.sin(t * 0.79 + 1.7) * (amp * 0.34);
    const eddy =
      Math.sin(x * 0.003 + y * 0.002 - t * 0.68) * (amp * 0.38) +
      Math.cos(y * 0.0052 - x * 0.0015 - t * 0.98) * (amp * 0.2);
    return macroGust + eddy;
  }

  _computeCornerTables(bins, widthPx, cornerRadius, seed) {
    const archDrop = new Float32Array(bins);
    const capTaper = new Float32Array(bins);
    const capProfile = new Float32Array(bins);
    // 归一化起伏雪丘形态因子（0.28 ~ 1.0）：即使在贴紧 Menu Bar 的矮限高窗口上，也能塑造出高低错落、有深浅雪谷的自然风吹雪丘，绝不变成平顶白条！
    const duneFactor = new Float32Array(bins);

    const R = clamp(cornerRadius || 15.5, 0, Math.min(widthPx * 0.35, 34));
    const outerCut = R > 4 ? Math.max(3.5, R * 0.22) : 1.5;
    const domeSpan = Math.max(outerCut + 4, R + 9);

    for (let i = 0; i < bins; i++) {
      const lx = Math.min(widthPx, i * BIN_PX);
      const distEdge = Math.min(lx, Math.max(0, widthPx - lx));

      if (R > 1 && distEdge < R) {
        const u = R - distEdge;
        archDrop[i] = R - Math.sqrt(Math.max(0, R * R - u * u));
      } else {
        archDrop[i] = 0;
      }

      if (distEdge <= outerCut) {
        capTaper[i] = 0;
      } else if (distEdge < domeSpan) {
        const t = (distEdge - outerCut) / (domeSpan - outerCut);
        capTaper[i] = Math.pow(0.5 - 0.5 * Math.cos(Math.PI * t), 0.72);
      } else {
        capTaper[i] = 1;
      }

      // 三重非公度空间波叠加：长波大雪垄 + 中波起伏丘 + 短波绒雪包（范围约 0.30 ~ 1.00）
      const w1 = Math.sin(lx * 0.014 + seed * 1.3);
      const w2 = Math.cos(lx * 0.039 - seed * 2.1);
      const w3 = Math.sin(lx * 0.097 + seed * 3.7);
      const undulation = clamp(0.63 + 0.21 * w1 + 0.13 * w2 + 0.08 * w3, 0.28, 1.0);
      duneFactor[i] = undulation;

      // 普通窗口/Dock 的深雪承载轮廓同样带显著雪峰雪谷错落感
      capProfile[i] = MAX_SNOW_HEIGHT * (0.48 + 0.52 * undulation);
    }

    return { archDrop, capTaper, capProfile, duneFactor, outerCut };
  }

  _createLedge(win) {
    const bins = Math.max(12, Math.ceil(win.w / BIN_PX) + 1);
    const seed = ((win.id % 9973) + 1) * 0.173;
    const cr = win.cornerRadius ?? (win.isDock ? 22 : 15.5);
    const { archDrop, capTaper, capProfile, duneFactor, outerCut } = this._computeCornerTables(bins, win.w, cr, seed);

    return {
      id: win.id,
      x: win.x,
      y: win.y,
      w: win.w,
      h: win.h,
      isDock: !!win.isDock,
      cornerRadius: cr,
      outerCut,
      bins,
      heights: new Float32Array(bins),
      fresh: new Float32Array(bins),
      packed: new Float32Array(bins),
      renderH: new Float32Array(bins),
      vis: new Uint8Array(bins).fill(1),
      archDrop,
      capTaper,
      capProfile,
      duneFactor,
      vx: 0,
      vy: 0,
      sloshCarry: 0,
      calmTime: 0,
      plowRunDist: 0,
      plowRunDir: 0,
      lastPlowAt: -10,
      nextBallAllowedAt: 0,
      // 左右窗角悬挑蓄力载荷：积雪过厚往两侧挤压，攒够阈值后像屋檐雪块一样整撮咔嚓滑落！
      leftCornice: 0,
      rightCornice: 0,
      leftSnapAt: 2.8 + Math.random() * 2.6,
      rightSnapAt: 2.8 + Math.random() * 2.6,
      // 离屏雪条纹理缓存：将五层复杂材质烘焙进窄画布，常规帧仅需 1 次 drawImage 贴图！
      cacheCanvas: null,
      cacheCtx: null,
      cacheW: 0,
      cacheH: 0,
      cachePeak: 0,
      urgentDirty: true,
      dirtyDelta: 99,
      lastBakeAt: -10,
      seed,
    };
  }

  _isOccludedByFront(px, py, winOrderIdx) {
    for (let j = 0; j < winOrderIdx; j++) {
      const fw = this.orderedWindows[j];
      if (pointInRoundedRect(px, py, fw.x, fw.y, fw.w, fw.h, fw.cornerRadius)) {
        return true;
      }
    }
    return false;
  }

  _rebuildVisibilityMasks() {
    if (!this.visDirty) return;
    this.visDirty = false;

    const wins = this.orderedWindows;
    for (let k = 0; k < wins.length; k++) {
      const win = wins[k];
      const ledge = this.ledges.get(win.id);
      if (!ledge) continue;
      const baseY = ledge.y;
      const { vis, archDrop, bins } = ledge;
      const lx = ledge.x;
      const lw = ledge.w;
      const lx2 = lx + lw;

      if (k === 0 || win.isDock) {
        let changed = false;
        for (let i = 0; i < bins; i++) {
          if (vis[i] !== 1) {
            vis[i] = 1;
            changed = true;
          }
        }
        if (changed) ledge.urgentDirty = true;
        continue;
      }

      // 先做 AABB 快速预过滤，只保留真正与当前窗沿顶部带重叠的前方窗口，避免拖动时做数万次无效圆角检测
      const bandTop = baseY - 2.0;
      const bandBot = baseY + ledge.cornerRadius + 6.0;
      let occluders = null;
      for (let f = 0; f < k; f++) {
        const fw = wins[f];
        if (fw.x >= lx2 || fw.x + fw.w <= lx || fw.y >= bandBot || fw.y + fw.h <= bandTop) {
          continue;
        }
        if (!occluders) occluders = [];
        occluders.push(fw);
      }

      if (!occluders) {
        let changed = false;
        for (let i = 0; i < bins; i++) {
          if (vis[i] !== 1) {
            vis[i] = 1;
            changed = true;
          }
        }
        if (changed) ledge.urgentDirty = true;
        continue;
      }

      let changed = false;
      const occLen = occluders.length;
      for (let i = 0; i < bins; i++) {
        const wx = lx + Math.min(lw, i * BIN_PX);
        const wyInside = baseY + archDrop[i] + 3.0;
        const wyRim = baseY + archDrop[i] + 0.5;
        let blocked = 0;
        for (let j = 0; j < occLen; j++) {
          const fw = occluders[j];
          if (wx < fw.x || wx > fw.x + fw.w) continue;
          if (
            pointInRoundedRect(wx, wyInside, fw.x, fw.y, fw.w, fw.h, fw.cornerRadius) ||
            pointInRoundedRect(wx, wyRim, fw.x, fw.y, fw.w, fw.h, fw.cornerRadius)
          ) {
            blocked = 1;
            break;
          }
        }
        const nv = blocked ? 0 : 1;
        if (vis[i] !== nv) {
          vis[i] = nv;
          changed = true;
        }
      }
      // 只有可见掩码真正发生变化时才重烘该背景窗的离屏积雪缓存，拖动活动窗时背景窗零重绘！
      if (changed) {
        ledge.urgentDirty = true;
      }
    }
  }

  _getActiveAppWindow() {
    for (let i = 0; i < this.orderedWindows.length; i++) {
      if (!this.orderedWindows[i].isDock) {
        return this.orderedWindows[i];
      }
    }
    return null;
  }

  _activeShieldVisibility(px, py, activeWin) {
    if (!activeWin) return 1;
    if (!pointInRoundedRect(px, py, activeWin.x, activeWin.y, activeWin.w, activeWin.h, activeWin.cornerRadius)) {
      return 1;
    }
    // 当窗口最大化或贴近屏幕左右边缘时，允许雪花/樱瓣/萤火/落叶在窗口最左右约 64~96px 边缘柔和渐隐飘入，
    // 窗口中央工作与阅读区依然保持 100% 净空不挡字！
    const isNearFullWidth = activeWin.w >= this.width * 0.84;
    const touchesLeft = isNearFullWidth || activeWin.x <= 32;
    const touchesRight = isNearFullWidth || this.width - (activeWin.x + activeWin.w) <= 32;

    let edgeAlpha = 0;
    if (touchesLeft || touchesRight) {
      const edgeBand = clamp(this.width * 0.062, 64, 96);
      const distLeft = px - activeWin.x;
      const distRight = activeWin.x + activeWin.w - px;
      if (touchesLeft && distLeft >= 0 && distLeft < edgeBand) {
        const t = 1 - distLeft / edgeBand;
        edgeAlpha = Math.max(edgeAlpha, Math.pow(t, 1.65) * 0.72);
      }
      if (touchesRight && distRight >= 0 && distRight < edgeBand) {
        const t = 1 - distRight / edgeBand;
        edgeAlpha = Math.max(edgeAlpha, Math.pow(t, 1.65) * 0.72);
      }
    }

    // 底部 Dock 位于普通应用窗口前方：直接复用每帧缓存的 _frameDockWin / _frameBreakCue，避免对 500 颗粒子重复遍历窗口列表
    const dw = this._frameDockWin;
    if (dw && px >= dw.x - 40 && px <= dw.x + dw.w + 40 && py >= dw.y - 96) {
      const dockT = clamp((py - (dw.y - 96)) / 44, 0, 1);
      edgeAlpha = Math.max(edgeAlpha, dockT * 0.92);
    }

    const cueStrength = this._frameBreakCue;
    if (cueStrength > 0.01) {
      edgeAlpha = Math.max(edgeAlpha, cueStrength * 0.78);
    }
    return edgeAlpha;
  }

  // ==========================================================================
  // 雪堆迷你彩蛋系统（小雪人 / 小松树 / 圣诞礼盒：自然生长 + 扫落翻滚 + 下层接住重立！）
  // ==========================================================================

  _trySpawnEasterEgg(forceImmediate = false) {
    if (!this.easterEggsEnabled) return;
    // 自然生长全屏最多保留 2 个（稀有偶遇感）；手动点击「召唤来客」最多允许 6 个，满额时顶替最早的确保每次必出！
    const globalCap = forceImmediate ? 6 : 2;
    if (!forceImmediate && this.perchedProps.length + this.flyingBirds.length >= globalCap) return;
    if (!forceImmediate && Math.random() > 0.55) return;

    const theme = SEASON_THEMES[this.season] || SEASON_THEMES.winter;
    const kinds = theme.visitors || ['snowman', 'pine', 'robin'];

    // 手动召唤时若已满 6 个，先移除最早的 1 个，确保按钮每次点击都能立刻见到新来客
    if (forceImmediate && this.perchedProps.length >= globalCap) {
      this.perchedProps.shift();
    }

    const candidates = [];
    for (let k = 0; k < this.orderedWindows.length; k++) {
      const win = this.orderedWindows[k];
      const ledge = this.ledges.get(win.id);
      if (!ledge) continue;
      // 严禁来客出现在贴紧屏幕顶部的全屏/最大化窗口顶沿（绝不遮挡顶部菜单栏）
      if (!ledge.isDock && ledge.y < this.menuBarBottom + 36) continue;
      if (!forceImmediate && ledge.calmTime < 28.0) continue;

      const existingOnWin = this.perchedProps.filter((p) => p.winId === ledge.id);
      const maxOnWin = forceImmediate ? 4 : 1;
      if (existingOnWin.length >= maxOnWin) continue;

      // 无论窗顶是否有积雪/花瓣/落叶，所有来客都可直接稳稳停驻在干净窗沿或积层之上
      const minSnowH = 0;
      const minSpacingPx = forceImmediate ? 72 : 180;
      const minMarginBins = Math.ceil((ledge.cornerRadius + 24) / BIN_PX);
      for (let b = minMarginBins; b < ledge.bins - minMarginBins; b += 4) {
        if (!ledge.vis[b] || ledge.renderH[b] < minSnowH) continue;
        const tooClose = existingOnWin.some((p) => Math.abs((p.posBin ?? p.bin) - b) * BIN_PX < minSpacingPx);
        if (!tooClose) {
          candidates.push({ ledge, bin: b, score: ledge.renderH[b] });
        }
      }
    }

    if (candidates.length === 0) return;

    // 优先召唤当前屏幕上还没出现过的当季来客（连点 3 次必出齐本季全部 3 位！）
    const presentKinds = new Set([
      ...this.perchedProps.map((p) => p.kind),
      ...this.flyingBirds.map((b) => b.kind),
    ]);
    const missingKinds = kinds.filter((k) => !presentKinds.has(k));
    const pickPool = missingKinds.length > 0 ? missingKinds : kinds;
    const kind = pickPool[Math.floor(Math.random() * pickPool.length)];

    // 若召唤的是小雪人且屏幕上有积雪位置，优先选有雪处；否则任何干净窗沿皆可稳稳落脚，不再凭空垫出假雪包
    const snowyCandidates = kind === 'snowman' ? candidates.filter((c) => c.score >= 6) : [];
    const finalPool = snowyCandidates.length > 0 ? snowyCandidates : candidates;
    const pick = finalPool[Math.floor(Math.random() * finalPool.length)];

    this.perchedProps.push({
      kind,
      winId: pick.ledge.id,
      bin: pick.bin,
      posBin: pick.bin,
      facing: Math.random() < 0.5 ? 1 : -1,
      state: 'idle',
      stateTimer: 1.2 + Math.random() * 2.2,
      animPhase: Math.random() * Math.PI * 2,
      hopY: 0,
      hopVy: 0,
      vx: 0,
      tiltVel: 0,
      moveSpeed: 0,
      scaleX: 1,
      scaleY: 1,
      steamTimer: 0.8,
      grow: 0.01,
      tilt: (Math.random() - 0.5) * 0.08,
    });
    if (typeof this.onVisitorDiscovered === 'function') {
      this.onVisitorDiscovered(kind, this.season);
    }
  }

  _launchBirdFlight(p, fromLedge, startX, startY, flyAway = false, awayDir = 0) {
    if (flyAway) {
      const dir = awayDir !== 0 ? awayDir : startX < this.width * 0.5 ? -1 : 1;
      const targetX = dir > 0 ? this.width + 70 : -70;
      const targetY = Math.max(-55, startY - (140 + Math.random() * 160));
      const dist = Math.hypot(targetX - startX, targetY - startY);
      this.flyingBirds.push({
        kind: p.kind,
        x: startX,
        y: startY,
        startX,
        startY,
        targetWinId: 0,
        targetBin: 0,
        targetX,
        targetY,
        flyAway: true,
        t: 0,
        duration: clamp(dist / 360, 0.85, 1.9),
        arcHeight: clamp(dist * 0.14 + 28, 36, 110),
        facing: dir,
        phase: p.animPhase || 0,
        tilt: 0,
        startleCount: (p.startleCount || 0) + 1,
      });
      this._spawnPuff(startX, startY - 4, -dir * 32, -22, 4.8, 0.38);
      return true;
    }

    // 鸟类可直接落脚在任意可见的干净窗沿或积层上，无需等待积雪
    const minSnowH = 0;
    const otherWinSpots = [];
    const sameWinSpots = [];

    for (let k = 0; k < this.orderedWindows.length; k++) {
      const ledge = this.ledges.get(this.orderedWindows[k].id);
      if (!ledge) continue;
      if (!ledge.isDock && ledge.y < this.menuBarBottom + 36) continue;
      const minMargin = Math.max(8, Math.ceil((ledge.cornerRadius + 24) / BIN_PX));
      for (let b = minMargin; b < ledge.bins - minMargin; b += 6) {
        if (!ledge.vis[b] || ledge.renderH[b] < minSnowH) continue;
        const wx = ledge.x + b * BIN_PX;
        if (fromLedge && ledge.id === fromLedge.id) {
          if (Math.abs(wx - startX) >= 150) {
            sameWinSpots.push({ winId: ledge.id, bin: b, x: wx, y: ledge.y - ledge.renderH[b] });
          }
        } else {
          otherWinSpots.push({ winId: ledge.id, bin: b, x: wx, y: ledge.y - ledge.renderH[b] });
        }
      }
    }

    const pool = otherWinSpots.length > 0 ? otherWinSpots : sameWinSpots;
    if (pool.length === 0) return this._launchBirdFlight(p, fromLedge, startX, startY, true, awayDir);
    const target = pool[Math.floor(Math.random() * pool.length)];
    const dist = Math.hypot(target.x - startX, target.y - startY);

    this.flyingBirds.push({
      kind: p.kind,
      x: startX,
      y: startY,
      startX,
      startY,
      targetWinId: target.winId,
      targetBin: target.bin,
      targetX: target.x,
      targetY: target.y,
      flyAway: false,
      t: 0,
      duration: clamp(dist / 230, 0.72, 1.85),
      arcHeight: clamp(dist * 0.28 + 38, 52, 168),
      facing: target.x >= startX ? 1 : -1,
      phase: p.animPhase || 0,
      tilt: 0,
      startleCount: p.startleCount || 0,
      shooLimit: p.shooLimit || 2 + Math.floor(Math.random() * 3),
    });
    this._spawnPuff(startX, startY - 4, (target.x >= startX ? -1 : 1) * 24, -18, 4.4, 0.35);
    return true;
  }

  _detachPropAt(propIdx, vx, vy, edgeDir = 0, fleeing = false) {
    const p = this.perchedProps[propIdx];
    if (!p) return;
    this.perchedProps.splice(propIdx, 1);
    const ledge = this.ledges.get(p.winId);
    if (!ledge) return;

    const b = clamp(p.bin, 0, ledge.bins - 1);
    const posBin = typeof p.posBin === 'number' ? p.posBin : b;
    const rawWx = ledge.x + posBin * BIN_PX;
    // 从来客真实脚下位置自然滑出或纵身跃离，绝不生硬瞬移
    const wx = fleeing
      ? rawWx
      : edgeDir > 0
        ? Math.max(rawWx, ledge.x + ledge.w - 6) + 2
        : edgeDir < 0
          ? Math.min(rawWx, ledge.x + 6) - 2
          : rawWx;
    const wy = ledge.y + ledge.archDrop[b] - ledge.renderH[b] - (p.hopY || 0);

    // 会飞的小鸟（肥啾 / 春燕）绝不会像重物一样摔落，而是立刻展翅飞往另一处窗口或 Dock 停驻！
    if (p.kind === 'robin' || p.kind === 'swallow') {
      if (this._launchBirdFlight(p, ledge, wx, wy, fleeing, edgeDir || (vx >= 0 ? 1 : -1))) return;
    }

    const dir = edgeDir !== 0 ? edgeDir : vx >= 0 ? 1 : -1;
    const baseOutVx = fleeing
      ? dir * clamp(Math.max(Math.abs(vx), 210 + Math.random() * 75), 210, 340)
      : edgeDir !== 0
        ? dir * clamp(Math.abs(vx) * 0.58 + 38 + Math.random() * 26, 42, 180)
        : vx + (Math.random() - 0.5) * 45;

    // 按物种区分真实起跳/滑落初速度与旋转力矩
    let initVy = fleeing
      ? Math.min(vy, -230)
      : edgeDir !== 0
        ? Math.min(20, vy * 0.4 - 28)
        : vy - 32;
    let initRotSpeed = dir * clamp(3.4 + Math.abs(baseOutVx) * 0.028, 3.2, 8.2);
    if (p.kind === 'cat') {
      initVy = Math.min(initVy, -95);
      initRotSpeed = dir * 2.8;
    } else if (p.kind === 'squirrel') {
      initVy = Math.min(initVy, -112);
      initRotSpeed = dir * 1.9;
    } else if (p.kind === 'frog') {
      initVy = Math.min(initVy, fleeing ? -245 : -158);
      initRotSpeed = dir * 1.4;
    }

    // 离开平台瞬间的边缘蹬踏微尘 / 带落少许碎雪屑（真实从积层扣减，不凭空多生叶片）
    this._spawnPuff(wx - dir * 3, wy - 2, -dir * 24, -14, 3.6, 0.34);
    const isLeafKick = this.season === 'spring' || this.season === 'autumn';
    const minKickH = isLeafKick ? 1.8 : 1.5;
    if (ledge.heights[b] > minKickH) {
      const kickMass = Math.min(isLeafKick ? (this.season === 'spring' ? LEAF_UNIT_MASS.spring : LEAF_UNIT_MASS.autumn) : 1.6, ledge.heights[b] * 0.35);
      ledge.heights[b] -= kickMass;
      ledge.fresh[b] = Math.min(ledge.fresh[b], ledge.heights[b]);
      ledge.urgentDirty = true;
      this._emitSnowParcel(wx, wy, kickMass, baseOutVx * 0.65, -32, 0, isLeafKick ? 0.25 : 0.04);
    }

    this.fallingProps.push({
      kind: p.kind,
      x: wx,
      y: wy,
      vx: baseOutVx,
      vy: initVy,
      facing: p.facing || dir,
      rot: p.tilt || 0,
      rotSpeed: initRotSpeed,
      scaleX: 0.92,
      scaleY: 1.1,
      bounces: 0,
      age: 0,
      sourceY: ledge.y,
      sourceWinId: ledge.id,
      fleeing: Boolean(fleeing),
    });
  }

  _detachPropsOnWindow(winId, vxBase = 0, vyBase = -65, pushToEdge = false) {
    for (let i = this.perchedProps.length - 1; i >= 0; i--) {
      if (this.perchedProps[i].winId === winId) {
        let edgeDir = 0;
        if (pushToEdge) {
          const ledge = this.ledges.get(winId);
          edgeDir = ledge && this.perchedProps[i].bin < ledge.bins * 0.5 ? -1 : 1;
        }
        this._detachPropAt(i, vxBase, vyBase, edgeDir);
      }
    }
  }

  _manageSnowDropPool(softCap, hardCap) {
    const len = this.snowDrops.length;
    if (len < softCap) return;

    const activeAppWin = this._getActiveAppWindow();
    const edgeBottomY = this.height * 0.76;
    const edgeRightX = this.width - 72;

    let fadingCount = 0;
    let checked = 0;
    let bestFadeIdx = -1;
    let bestFadeScore = -Infinity;
    let bestHardIdx = -1;
    let bestHardScore = -Infinity;

    for (let i = 0; i < len; i++) {
      const d = this.snowDrops[i];
      if (d.fadeRate > 0) {
        fadingCount++;
        const hardScore = 1000 + (d.fadeOut || 0) * 500 + d.age * 2;
        if (hardScore > bestHardScore) {
          bestHardScore = hardScore;
          bestHardIdx = i;
        }
        continue;
      }

      if (checked < 80) {
        checked++;
        let score = d.age * 4 - i * 0.25;
        if (d.y > edgeBottomY || d.x < 72 || d.x > edgeRightX) {
          score += 110;
        }
        if (
          !d.isInteractive &&
          activeAppWin &&
          d.y > activeAppWin.y + activeAppWin.cornerRadius + 4 &&
          this._activeShieldVisibility(d.x, d.y, activeAppWin) <= 0.05
        ) {
          score += 90;
        }
        if (score > bestFadeScore) {
          bestFadeScore = score;
          bestFadeIdx = i;
        }
        if (score > bestHardScore) {
          bestHardScore = score;
          bestHardIdx = i;
        }
      }
    }

    const liveCount = len - fadingCount;
    if (liveCount >= softCap && bestFadeIdx !== -1) {
      // 柔和淡出而非瞬间消失（约 0.6s 透明化消散），优先选择屏幕边缘或最早滞空粒子
      this.snowDrops[bestFadeIdx].fadeRate = 1.65;
    }

    if (len >= hardCap && bestHardIdx !== -1) {
      const removed = this.snowDrops.splice(bestHardIdx, 1)[0];
      if (removed && !removed.isLightLeaf && this.snowDrops.length > 0) {
        const remAlpha = Math.max(0, 1 - (removed.fadeOut || 0));
        this.snowDrops[0].mass += removed.mass * remAlpha * 0.5;
      }
    }
  }

  _emitSnowParcel(x, y, mass, vx, vy, ignoreWinId = 0, minCatchAge = 0.09, isInteractive = false) {
    if (mass <= 0.08) return;

    const isSpring = this.season === 'spring';
    const isAutumn = this.season === 'autumn';
    const isLightLeaf = isSpring || isAutumn;

    // 春樱/秋叶滞空久且视觉显眼，给足容量上限，超软上限时优先让边缘/最老粒子柔和淡出，绝不硬删闪消
    const softCap = isLightLeaf ? 780 : 520;
    const hardCap = isLightLeaf ? 1120 : 720;
    if (this.snowDrops.length >= softCap) {
      this._manageSnowDropPool(softCap, hardCap);
    }

    const isHeavy = !isLightLeaf && mass >= 1.35;
    const leafRatio = isLightLeaf
      ? mass / (isSpring ? LEAF_UNIT_MASS.spring : LEAF_UNIT_MASS.autumn)
      : 1;
    const radius = isLightLeaf
      ? clamp(2.7 + Math.pow(Math.max(0.25, leafRatio), 0.32) * 1.15 + (Math.random() - 0.5) * 0.65, 2.7, 5.1)
      : isHeavy
        ? clamp(1.9 + Math.pow(mass, 0.36) * 1.15, 2.3, 8.6)
        : clamp(1.3 + Math.sqrt(mass) * 0.85, 1.4, 3.0);

    this.snowDrops.push({
      x,
      y,
      vx,
      vy,
      mass,
      radius,
      isHeavy,
      isLightLeaf,
      isInteractive,
      variant: Math.floor(Math.random() * 3),
      gravity: isSpring
        ? 46 + Math.random() * 28
        : isAutumn
          ? 84 + Math.random() * 44
          : isHeavy
            ? 560 + Math.random() * 90
            : 320 + Math.random() * 80,
      drag: isSpring ? 0.14 : isAutumn ? 0.24 : isHeavy ? 0.5 : 0.22,
      maxVy: isSpring ? 44 + Math.random() * 24 : isAutumn ? 74 + Math.random() * 28 : isHeavy ? 740 : 340,
      windFactor: isSpring ? 1.55 : isAutumn ? 1.65 : isHeavy ? 0.25 : 0.68,
      flutterAmp: isSpring ? 68 : isAutumn ? 56 : isHeavy ? 0 : 16,
      flutterPhase: Math.random() * Math.PI * 2,
      rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() < 0.5 ? -1 : 1) * (isSpring ? 2.4 + Math.random() * 3.2 : isAutumn ? 3.2 + Math.random() * 4.2 : 1.0),
      age: 0,
      fadeOut: 0,
      fadeRate: 0,
      minCatchAge: isSpring ? Math.max(minCatchAge, 0.42) : isAutumn ? Math.max(minCatchAge, 0.28) : minCatchAge,
      ignoreWinId,
      sourceY: y,
    });
  }

  _burstSnowMass(x, y, totalMass, vx, vy) {
    if (totalMass <= 0.1) return;
    if (this.season === 'spring' || this.season === 'autumn') {
      const leafUnit = this.season === 'spring' ? LEAF_UNIT_MASS.spring : LEAF_UNIT_MASS.autumn;
      const count = totalMass <= leafUnit * 1.45 ? 1 : clamp(Math.round(totalMass / leafUnit), 2, 6);
      const perLeaf = totalMass / count;
      for (let s = 0; s < count; s++) {
        this._emitSnowParcel(
          x + (Math.random() - 0.5) * (count > 1 ? 10 : 4),
          y + (Math.random() - 0.5) * 4,
          perLeaf,
          vx * (0.75 + Math.random() * 0.45) + (Math.random() - 0.5) * 65,
          vy * 0.85 - Math.random() * 24
        );
      }
      return;
    }
    if (totalMass < 1.2) {
      this._emitSnowParcel(x, y, totalMass, vx, vy);
      return;
    }

    const mainMass = totalMass * 0.64;
    const subMass = totalMass * 0.36;

    this._emitSnowParcel(
      x + (Math.random() - 0.5) * 4,
      y,
      mainMass,
      vx + (Math.random() - 0.5) * 44,
      vy + (Math.random() - 0.5) * 26
    );

    const splits = subMass > 1.3 ? 2 : 1;
    for (let s = 0; s < splits; s++) {
      this._emitSnowParcel(
        x + (Math.random() - 0.5) * 8,
        y + (Math.random() - 0.5) * 4,
        subMass / splits,
        vx * (0.72 + Math.random() * 0.48) + (Math.random() - 0.5) * 85,
        vy * 0.82 - Math.random() * 34
      );
    }

    if (totalMass > 2.4 && Math.random() < 0.5) {
      this._spawnPuff(x, y, vx * 0.4, vy * 0.35 - 14, clamp(2.0 + totalMass * 0.22, 2.2, 4.4));
    }
  }

  _spawnPuff(x, y, vx, vy, size = 4.2, maxLife = 0.42) {
    if (this.puffs.length >= 260) return;
    this.puffs.push({
      x,
      y,
      vx,
      vy,
      size,
      life: 0,
      maxLife: maxLife * (0.78 + Math.random() * 0.45),
    });
  }

  _syncAllWindows(dt) {
    const safeDt = clamp(dt, 0.008, 0.08);
    const aliveIds = new Set();

    for (let k = 0; k < this.orderedWindows.length; k++) {
      const next = this.orderedWindows[k];
      aliveIds.add(next.id);

      let cur = this.ledges.get(next.id);
      if (!cur) {
        cur = this._createLedge(next);
        this.ledges.set(next.id, cur);
        this.visDirty = true;
        continue;
      }

      const dx = next.x - cur.x;
      const dy = next.y - cur.y;
      const dw = next.w - cur.w;

      const instVx = dx / safeDt;
      const instVy = dy / safeDt;
      const jerkX = instVx - cur.vx;
      const jerkY = instVy - cur.vy;
      const speed = Math.hypot(instVx, instVy);
      const jerk = Math.hypot(jerkX, jerkY);

      if (speed < 25) {
        cur.calmTime += dt;
      } else {
        cur.calmTime = 0;
      }

      if (Math.abs(dw) >= 0.5) {
        const newBins = Math.max(12, Math.ceil(next.w / BIN_PX) + 1);
        const cr = next.cornerRadius ?? cur.cornerRadius;
        const { archDrop, capTaper, capProfile, duneFactor, outerCut } = this._computeCornerTables(
          newBins,
          next.w,
          cr,
          cur.seed
        );
        const newHeights = new Float32Array(newBins);
        const newFresh = new Float32Array(newBins);
        const newPacked = new Float32Array(newBins);

        if (cur.isDock) {
          // Dock 随图标增减或尺寸放大缩小时总是绕中心对称伸缩：
          // 按相对宽度比例线性重采样积雪与来客位置，避免左右两侧错位或中央留缺口
          const maxOld = Math.max(1, cur.bins - 1);
          const maxNew = Math.max(1, newBins - 1);
          for (let i = 0; i < newBins; i++) {
            const src = (i / maxNew) * maxOld;
            const i0 = Math.floor(src);
            const i1 = Math.min(cur.bins - 1, i0 + 1);
            const f = src - i0;
            newHeights[i] = cur.heights[i0] * (1 - f) + cur.heights[i1] * f;
            newFresh[i] = cur.fresh[i0] * (1 - f) + cur.fresh[i1] * f;
            newPacked[i] = cur.packed[i0] * (1 - f) + cur.packed[i1] * f;
          }
          for (let pi = this.perchedProps.length - 1; pi >= 0; pi--) {
            const p = this.perchedProps[pi];
            if (p.winId !== cur.id) continue;
            p.bin = clamp(Math.round((p.bin / maxOld) * maxNew), 4, Math.max(4, newBins - 5));
          }
        } else {
          const leftMoved = Math.abs(dx) > Math.abs(dx + dw);
          const binShift = leftMoved ? Math.round(dx / BIN_PX) : 0;
          const baseY = cur.y;

          const isLeafResize = this.season === 'spring' || this.season === 'autumn';
          const leafUnitResize = this.season === 'spring' ? LEAF_UNIT_MASS.spring : LEAF_UNIT_MASS.autumn;
          let clippedAcc = 0;
          let clippedX = cur.x;
          let clippedY = baseY;
          for (let oldIdx = 0; oldIdx < cur.bins; oldIdx++) {
            const hVal = cur.heights[oldIdx];
            const targetIdx = oldIdx - binShift;
            if (targetIdx >= 0 && targetIdx < newBins) {
              newHeights[targetIdx] = hVal;
              newFresh[targetIdx] = cur.fresh[oldIdx];
              newPacked[targetIdx] = cur.packed[oldIdx];
            } else if (isLeafResize) {
              if (hVal > 0.05) {
                clippedAcc += hVal;
                clippedX = cur.x + oldIdx * BIN_PX;
                clippedY = baseY + cur.archDrop[oldIdx] - hVal * 0.45;
                while (clippedAcc >= leafUnitResize) {
                  clippedAcc -= leafUnitResize;
                  this._emitSnowParcel(clippedX, clippedY, leafUnitResize, (Math.random() - 0.5) * 45, 18);
                }
              }
            } else if (hVal > 0.35) {
              const wx = cur.x + oldIdx * BIN_PX;
              const wy = baseY + cur.archDrop[oldIdx] - hVal * 0.45;
              this._emitSnowParcel(wx, wy, hVal, (Math.random() - 0.5) * 45, 18);
            }
          }
          if (isLeafResize && clippedAcc >= leafUnitResize * 0.6) {
            this._emitSnowParcel(clippedX, clippedY, clippedAcc, (Math.random() - 0.5) * 45, 18);
          }

          // 同步或剥离被缩窄裁掉区域的彩蛋
          for (let pi = this.perchedProps.length - 1; pi >= 0; pi--) {
            const p = this.perchedProps[pi];
            if (p.winId !== cur.id) continue;
            p.bin -= binShift;
            if (p.bin < 4 || p.bin >= newBins - 4) {
              this._detachPropAt(pi, (Math.random() - 0.5) * 50, 15, p.bin < 4 ? -1 : 1);
            }
          }
        }

        cur.cornerRadius = cr;
        cur.bins = newBins;
        cur.heights = newHeights;
        cur.fresh = newFresh;
        cur.packed = newPacked;
        cur.renderH = new Float32Array(newBins);
        cur.vis = new Uint8Array(newBins).fill(1);
        cur.archDrop = archDrop;
        cur.capTaper = capTaper;
        cur.capProfile = capProfile;
        cur.duneFactor = duneFactor;
        cur.outerCut = outerCut;
        cur.urgentDirty = true;
        this.visDirty = true;
      }

      // 拖动窗口或 Dock 伸缩时同步雪球位置：Dock 按比例重映射保持居中对齐，普通窗口跟随平移
      if (Math.abs(dx) > 0.1 || (cur.isDock && Math.abs(dw) >= 0.5)) {
        for (let si = 0; si < this.snowballs.length; si++) {
          const sb = this.snowballs[si];
          if (sb.winId === cur.id) {
            if (cur.isDock && Math.abs(dw) >= 0.5) {
              const rel = clamp((sb.x - cur.x) / Math.max(1, cur.w), 0.04, 0.96);
              sb.x = clamp(next.x + rel * next.w, next.x + sb.radius + 2, next.x + next.w - sb.radius - 2);
            } else {
              sb.x += dx;
              sb.vx -= clamp(dx, -18, 18) * 0.65;
            }
          }
        }
      }

      if (!cur.isDock) {
        if (Math.hypot(dx, dy) > 0.6 || Math.abs(dw) > 0.6 || Math.abs(next.h - cur.h) > 0.6) {
          this.lastWindowDragAt = this.time;
        }

        // 1. 先执行跨窗口顶沿积雪双向融合与边框刮雪（确保上下穿过另一窗口时完整抬起或交接积雪！）
        if (Math.hypot(dx, dy) > 0.35 || Math.abs(dw) > 0.35 || Math.abs(next.h - cur.h) > 0.35) {
          this._scrapeOtherLedgesWithWindow(cur, next, instVx, instVy, k);
        }

        // 2. 仅在剧烈左右摇晃窗口或极高速猛甩时抖落积雪（正常流畅拖动窗口或偶发掉帧绝不误甩散积雪与来客）
        const isRapidShake = cur.vx * instVx < -55000 && Math.abs(jerkX) > 1150;
        if (instVy > 1350 && dy > 16) {
          const liftRatio = clamp((instVy - 1350) * 0.0014, 0.14, 0.62);
          this._shedFromLedgeToEdges(cur, liftRatio * 0.42, Math.abs(instVx) * 0.35 + 60, k);
        }

        if (isRapidShake || speed > 2100) {
          const ratio = clamp(
            (isRapidShake ? Math.abs(jerkX - 1150) * 0.00035 + 0.16 : 0) +
              Math.max(0, speed - 2100) * 0.00038,
            0.1,
            0.68
          );
          if (ratio > 0.26) {
            this._detachPropsOnWindow(cur.id, instVx * 0.4, -65, true);
          }
          this._shedFromLedgeToEdges(cur, ratio, Math.abs(instVx) * 0.35 + 95, k);
        }

        cur.sloshCarry += -dx * 0.14;
        cur.sloshCarry = clamp(cur.sloshCarry, -BIN_PX * 3, BIN_PX * 3);
        while (Math.abs(cur.sloshCarry) >= BIN_PX) {
          const step = cur.sloshCarry > 0 ? 1 : -1;
          cur.sloshCarry -= step * BIN_PX;
          this._shiftSnowMass(cur, step, 0.18, instVx, k);
        }
      }

      if (Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2) {
        this.visDirty = true;
      }

      cur.x = next.x;
      cur.y = next.y;
      cur.w = next.w;
      cur.h = next.h;
      cur.isDock = !!next.isDock;
      cur.vx = cur.vx * 0.35 + instVx * 0.65;
      cur.vy = cur.vy * 0.35 + instVy * 0.65;
    }

    for (const [winId, oldLedge] of this.ledges.entries()) {
      if (!aliveIds.has(winId)) {
        this._detachPropsOnWindow(winId, 0, -20, false);
        for (let si = this.snowballs.length - 1; si >= 0; si--) {
          if (this.snowballs[si].winId === winId) {
            const sb = this.snowballs.splice(si, 1)[0];
            this.fallingSnowballs.push({
              x: sb.x,
              y: oldLedge.y - sb.radius * 0.6,
              vx: (Math.random() - 0.5) * 45,
              vy: 15,
              radius: sb.radius,
              mass: sb.mass,
              rot: sb.rot,
              rotSpeed: (Math.random() - 0.5) * 4,
              age: 0,
              sourceY: oldLedge.y,
            });
          }
        }
        this._collapseEntireLedge(oldLedge);
        this.ledges.delete(winId);
        this.visDirty = true;
      }
    }
  }

  /**
   * 仅从窗口顶部左/右外边缘释放瀑布雪块（所有雪粒严格携带朝向窗外的横向初速度，绝不穿过窗口中部下落）
   */
  _spillSnowAtWindowEdge(ledge, dir, totalMass, speedVx = 0, speedVy = 14, orderIdx = 0) {
    if (totalMass <= 0.09) return;
    const edgeDir = dir >= 0 ? 1 : -1;
    const edgeBin = edgeDir > 0 ? Math.max(0, ledge.bins - 3) : Math.min(2, ledge.bins - 1);
    const edgeX = edgeDir > 0 ? ledge.x + ledge.w + 3 : ledge.x - 3;
    const edgeY = ledge.y + Math.min(10, ledge.cornerRadius * 0.48);

    if (!ledge.vis[edgeBin] || this._isOccludedByFront(edgeX, edgeY + 4, orderIdx)) {
      return;
    }

    const baseOutSpeed = clamp(24 + Math.abs(speedVx) * 0.24, 24, 230);
    // 春樱/秋叶按单瓣/单叶标准质量 1:1 换算；冬雪按溢出总量递增
    const isLeafSpill = this.season === 'spring' || this.season === 'autumn';
    const pieces = isLeafSpill
      ? clamp(Math.round(totalMass / (this.season === 'spring' ? LEAF_UNIT_MASS.spring : LEAF_UNIT_MASS.autumn)), 1, 20)
      : totalMass < 1.1
        ? 1
        : clamp(Math.round(1 + Math.sqrt(totalMass) * 0.95), 2, 34);
    const perPiece = totalMass / pieces;

    for (let p = 0; p < pieces; p++) {
      const spreadT = pieces > 1 ? p / (pieces - 1) : 0.5;
      const ox = edgeX + edgeDir * (Math.random() * (4.5 + Math.min(12, pieces * 0.35)));
      const oy = edgeY + (Math.random() - 0.35) * 6;
      const outVx = edgeDir * (baseOutSpeed * (0.66 + Math.random() * 0.58) + spreadT * 26);
      const outVy = clamp(speedVy * 0.22 + 8 + spreadT * 38 + Math.random() * 24, 4, 175);
      this._emitSnowParcel(ox, oy, perPiece * (0.78 + Math.random() * 0.44), outVx, outVy);
    }

    if (totalMass > 1.8 && Math.random() < 0.72) {
      this._spawnPuff(
        edgeX + edgeDir * 3,
        edgeY - 2,
        edgeDir * 28,
        -10,
        clamp(2.4 + Math.sqrt(totalMass) * 0.38, 2.4, 8.2)
      );
    }
  }

  _snowballRadiusForMass(mass) {
    // 半径平方与消耗的二维截面积 (mass * BIN_PX) 严格成正比，绝不空洞虚胖！
    return clamp(3.2 + Math.sqrt(Math.max(1, mass) * 0.85), 5.8, 42.0);
  }

  /**
   * 仅在附近已有雪球时把多余推雪喂给它；只有在长距离蓄意推雪触发 `allowCreate = true` 时才允许生成新雪球！
   * 严格限制：单窗口最多 1 颗雪球，全屏最多 2 颗雪球，彻底杜绝随手划过误生一堆雪球！
   */
  _addOrGrowSnowball(ledge, worldX, dir, addMass, speedVx = 0, allowCreate = false) {
    if (this.season !== 'winter') return false;
    if (addMass <= 0.1) return false;
    const clampedX = clamp(worldX, ledge.x + 10, ledge.x + ledge.w - 10);

    // 1. 若本窗口附近已有雪球，直接平滑喂胖它
    for (let i = 0; i < this.snowballs.length; i++) {
      const sb = this.snowballs[i];
      if (sb.winId === ledge.id && Math.abs(sb.x - clampedX) <= sb.radius + 56) {
        sb.mass = Math.min(4800, sb.mass + addMass);
        const invWeight = 1 / (1 + sb.radius * 0.055);
        const pushVx = dir * clamp(Math.abs(speedVx) * 0.55, 24, 240);
        if (dir * (pushVx - sb.vx) > 0) {
          sb.vx += (pushVx - sb.vx) * (0.18 * invWeight);
        }
        return true;
      }
    }

    if (!allowCreate) return false;
    if (this.time < (ledge.nextBallAllowedAt || 0)) return false;
    // 全屏最多同时存在 2 颗雪球，且每个窗口严格最多 1 颗！
    if (this.snowballs.length + this.fallingSnowballs.length >= 2) return false;
    for (let i = 0; i < this.snowballs.length; i++) {
      if (this.snowballs[i].winId === ledge.id) return false;
    }

    const initMass = Math.max(55, addMass);
    const targetR = this._snowballRadiusForMass(initMass);
    this.snowballs.push({
      id: this._nextSnowballId++,
      winId: ledge.id,
      x: clampedX,
      vx: dir * clamp(Math.abs(speedVx) * 0.52, 32, 195),
      radius: Math.max(6.5, targetR * 0.76),
      mass: initMass,
      rot: Math.random() * Math.PI * 2,
    });
    ledge.nextBallAllowedAt = this.time + 12.0;
    ledge.plowRunDist = 0;
    this._spawnPuff(clampedX, ledge.y - targetR * 0.8, dir * 22, -20, 2.8);
    return true;
  }

  /**
   * 有机圆润的横向推雪浪：
   * - 采用前置钟形雪脊分布（峰值自然落在接触点前方 3~6 格，而非紧贴鼠标生硬竖起一根锯齿柱）；
   * - 局部堆满后多余雪量顺势往前滚落摊开，直抵窗口左右外缘时才堆成雪檐并自然滑落。
   */
  _pushLateralSnowWave(
    ledge,
    startBin,
    dir,
    totalMass,
    speedVx = 0,
    speedVy = 0,
    orderIdx = 0,
    allowFeedBall = true
  ) {
    if (totalMass <= 0.015) return;
    const stepDir = dir >= 0 ? 1 : -1;
    const { heights, fresh, packed, capProfile, capTaper, vis, bins } = ledge;
    const ceilingCap = this._ledgeHeadroom(ledge);
    const isMenuConstrained = ceilingCap <= 16;

    let remMass = totalMass;
    const originBin = clamp(startBin, 1, bins - 2);
    let hitOuterEdge = false;
    let hitWallBin = -1;

    // 1. 第一阶段：在前方 10~15 格内按自然雪脊钟形曲线铺设圆润隆起雪堆（带轻微自然起伏）
    const bellSpan = clamp(Math.round(10 + Math.abs(speedVx) * 0.008), 10, 16);
    const bellBins = [];
    const bellWeights = [];
    let bellWeightSum = 0;

    for (let m = 0; m < bellSpan; m++) {
      const b = originBin + stepDir * m;
      if (b <= 1 || b >= bins - 2 || capTaper[b] <= 0.09) {
        hitOuterEdge = true;
        break;
      }
      if (!vis[b]) {
        hitWallBin = b - stepDir;
        break;
      }
      // 钟形雪浪权重：靠近接触面缓升、前方 35% 处达圆润顶峰、远端柔和拖尾
      const u = (m + 0.75) / (bellSpan + 0.5);
      const bell = Math.pow(Math.sin(u * Math.PI), 1.35) * (1.12 - u * 0.25);
      const organic = 0.9 + 0.14 * Math.sin(b * 0.7 + ledge.seed * 4);
      const w = bell * organic;
      bellBins.push(b);
      bellWeights.push(w);
      bellWeightSum += w;
    }

    if (bellWeightSum > 0.001) {
      const distributeMass = remMass;
      for (let idx = 0; idx < bellBins.length; idx++) {
        const b = bellBins[idx];
        const taper = capTaper[b];
        const allowedTop = isMenuConstrained
          ? Math.min(23, Math.max(ceilingCap + 12.5, ledge.y - 3))
          : Math.min(MAX_SNOW_HEIGHT, Math.max(capProfile[b], ceilingCap * 0.96));
        const localMax =
          taper < 0.999 ? Math.min(18.5 + taper * 12.0, allowedTop) * taper : allowedTop;

        const want = distributeMass * (bellWeights[idx] / bellWeightSum);
        const add = Math.min(Math.max(0, localMax - heights[b]), want);
        if (add > 0.001) {
          heights[b] += add;
          fresh[b] = 0;
          packed[b] = Math.max(packed[b], 0.86);
          remMass -= add;
          ledge.urgentDirty = true;
        }
      }
    }

    // 2. 第二阶段：若钟形区域局部已接近上限，余量柔和向前继续滚动摊开（最多 28 格）
    let b = originBin + stepDir * bellBins.length;
    let marched = bellBins.length;
    const MAX_WAVE_BINS = 28;
    while (b >= 1 && b < bins - 1 && marched < MAX_WAVE_BINS && remMass > 0.025 && !hitOuterEdge && hitWallBin === -1) {
      const taper = capTaper[b];
      if (taper <= 0.09 || b <= 1 || b >= bins - 2) {
        hitOuterEdge = true;
        break;
      }
      if (!vis[b]) {
        hitWallBin = b - stepDir;
        break;
      }
      const allowedTop = isMenuConstrained
        ? Math.min(23, Math.max(ceilingCap + 12.5, ledge.y - 3))
        : Math.min(MAX_SNOW_HEIGHT, Math.max(capProfile[b], ceilingCap * 0.96));
      const localMax =
        taper < 0.999 ? Math.min(18.5 + taper * 12.0, allowedTop) * taper : allowedTop;

      const add = Math.min(Math.max(0, localMax - heights[b]), remMass * 0.28);
      if (add > 0.001) {
        heights[b] += add;
        fresh[b] = 0;
        packed[b] = Math.max(packed[b], 0.86);
        remMass -= add;
        ledge.urgentDirty = true;
      }
      b += stepDir;
      marched++;
    }

    if (remMass <= 0.025) return;

    if (hitOuterEdge || b <= 2 || b >= bins - 3) {
      const toCornice = Math.min(remMass * 0.2, 0.85);
      if (stepDir > 0) {
        ledge.rightCornice += toCornice;
      } else {
        ledge.leftCornice += toCornice;
      }
      const directSpill = remMass - toCornice;
      if (directSpill > 0.06) {
        this._spillSnowAtWindowEdge(ledge, stepDir, directSpill, speedVx, speedVy, orderIdx);
      }
    } else if (hitWallBin >= 1 && hitWallBin < bins - 1) {
      let backB = hitWallBin;
      let backSteps = 0;
      while (backB >= 1 && backB < bins - 1 && backSteps < 18 && remMass > 0.025) {
        const taper = capTaper[backB];
        if (taper <= 0.09 || backB <= 1 || backB >= bins - 2) {
          this._spillSnowAtWindowEdge(ledge, -stepDir, remMass, -speedVx * 0.5, speedVy, orderIdx);
          remMass = 0;
          break;
        }
        if (!vis[backB]) break;
        const allowedTop = isMenuConstrained
          ? Math.min(23, Math.max(ceilingCap + 12.5, ledge.y - 3))
          : MAX_SNOW_HEIGHT;
        const localMax = taper < 0.999 ? Math.min(18.5 + taper * 12.0, allowedTop) * taper : allowedTop;
        const add = Math.min(Math.max(0, localMax - heights[backB]), remMass * 0.5);
        if (add > 0.001) {
          heights[backB] += add;
          fresh[backB] = 0;
          packed[backB] = 1.0;
          remMass -= add;
          ledge.urgentDirty = true;
        }
        backB -= stepDir;
        backSteps++;
      }
      if (remMass > 0.25 && allowFeedBall) {
        this._addOrGrowSnowball(ledge, ledge.x + hitWallBin * BIN_PX, -stepDir, remMass, -speedVx * 0.4, false);
      }
    } else if (allowFeedBall) {
      const ballX = ledge.x + clamp(startBin + stepDir * 4, 4, bins - 5) * BIN_PX;
      this._addOrGrowSnowball(ledge, ballX, stepDir, remMass, speedVx, false);
    }
  }

  /**
   * 检测某窗口顶沿在 `(wx, shoulderY)` 处是否未被更前方的其他窗口（可排除 `ignoreWinId`）遮挡，
   * 采样点与 `_rebuildVisibilityMasks()` 完全对齐（+0.5 / +3.0），确保交接前后零闪烁零吞雪。
   */
  _isLedgeBinUnoccluded(orderIdx, wx, shoulderY, ignoreWinId = -1) {
    for (let f = 0; f < orderIdx; f++) {
      const fw = this.orderedWindows[f];
      if (fw.id === ignoreWinId) continue;
      if (
        pointInRoundedRect(wx, shoulderY + 3.0, fw.x, fw.y, fw.w, fw.h, fw.cornerRadius) ||
        pointInRoundedRect(wx, shoulderY + 0.5, fw.x, fw.y, fw.w, fw.h, fw.cornerRadius)
      ) {
        return false;
      }
    }
    return true;
  }

  /**
   * 将跨窗融合的积雪写入目标窗顶 `destBin`，提升紧实度 `packed` 使合并厚雪堆稳立不塌，并返回超出峰值上限的溢出雪量。
   */
  _mergeSnowIntoBin(destLedge, destBin, addHeight) {
    if (addHeight <= 0.005 || destBin <= 0 || destBin >= destLedge.bins - 1) return addHeight;
    const taper = destLedge.capTaper[destBin];
    if (taper <= 0.08) return addHeight;

    const ceilingCap = this._ledgeHeadroom(destLedge);
    const isMenuConstrained = ceilingCap <= 16;
    const allowedTop = isMenuConstrained
      ? Math.min(23, Math.max(ceilingCap + 12.5, destLedge.y - 3))
      : Math.min(MAX_SNOW_HEIGHT, Math.max(destLedge.capProfile[destBin], ceilingCap * 0.96));
    const localMax =
      taper < 0.999 ? Math.min(18.5 + taper * 12.0, allowedTop) * taper : allowedTop;

    const room = Math.max(0, localMax - destLedge.heights[destBin]);
    const put = Math.min(room, addHeight);
    if (put > 0.001) {
      destLedge.heights[destBin] += put;
      destLedge.fresh[destBin] = Math.min(destLedge.heights[destBin], destLedge.fresh[destBin] + put * 0.22);
      destLedge.packed[destBin] = Math.max(destLedge.packed[destBin], 0.92);
      destLedge.urgentDirty = true;
    }
    return Math.max(0, addHeight - put);
  }

  /**
   * 跨窗口真实积雪物理（双向顶沿融合 + 侧壁/底边推雪）：
   * 1. 下窗从下往上穿过另一窗口顶沿：两层积雪在接触段渐进压缩合并，越过顶沿后完整铲起融合抬高（雪球与彩蛋同步抬升）；
   * 2. 上窗从上往下穿过另一窗口顶沿：穿过重叠雪层时平滑吸纳合并，下沉越过另一窗顶时将重叠段积雪完整交接留在上层窗顶，非重叠侧翼继续随原窗口下沉；
   * 3. 窗口侧边横扫或高处窗口底边下压切入下层窗口/Dock 雪堆时：真实横向排雪至两侧窗角滑落，而层叠窗口中部滑过绝不误擦除后窗积雪。
   */
  _scrapeOtherLedgesWithWindow(moverLedge, nextMover, mvx, mvy, moverOrderIdx = 0) {
    const prevX = moverLedge.x;
    const prevY = moverLedge.y;
    const prevW = moverLedge.w;
    const prevH = moverLedge.h;

    const dx = nextMover.x - prevX;
    const dy = nextMover.y - prevY;
    const dw = nextMover.w - prevW;
    const dh = nextMover.h - prevH;
    const dist = Math.hypot(dx, dy);

    // 预过滤全帧扫掠包络盒：如果本次拖动完全没有碰到任何其他窗口顶沿带，立即 0 开销返回
    const sweepMinX = Math.min(prevX, nextMover.x);
    const sweepMaxX = Math.max(prevX + prevW, nextMover.x + nextMover.w);
    const sweepMinY = Math.min(prevY, nextMover.y);
    const sweepMaxY = Math.max(prevY + prevH, nextMover.y + nextMover.h);
    const candidateTargets = [];
    for (let k = 0; k < this.orderedWindows.length; k++) {
      const targetWin = this.orderedWindows[k];
      if (targetWin.id === nextMover.id) continue;
      const ledge = this.ledges.get(targetWin.id);
      if (!ledge) continue;
      if (sweepMaxX < ledge.x || sweepMinX > ledge.x + ledge.w) continue;
      if (sweepMaxY < ledge.y - MAX_SNOW_HEIGHT - 12 || sweepMinY > ledge.y + MAX_SNOW_HEIGHT + ledge.cornerRadius + 20) {
        continue;
      }
      candidateTargets.push({ k, targetWin, ledge });
    }
    if (candidateTargets.length === 0) return;

    const steps = clamp(Math.ceil(dist / 12.0), 1, 10);
    const horizDir = dx > 0.4 ? 1 : dx < -0.4 ? -1 : 0;
    const VIS_CROSS = 3.2;

    for (let s = 1; s <= steps; s++) {
      const t0 = (s - 1) / steps;
      const t1 = s / steps;
      const px0 = prevX + dx * t0;
      const py0 = prevY + dy * t0;
      const pw0 = prevW + dw * t0;
      const ph0 = prevH + dh * t0;

      const mx = prevX + dx * t1;
      const my = prevY + dy * t1;
      const mw = prevW + dw * t1;
      const mh = prevH + dh * t1;
      const mr = clamp(nextMover.cornerRadius || 15.5, 0, 28);

      for (let ci = 0; ci < candidateTargets.length; ci++) {
        const { k, targetWin, ledge } = candidateTargets[ci];

        const minX = Math.min(px0, mx);
        const maxX = Math.max(px0 + pw0, mx + mw);
        if (maxX < ledge.x || minX > ledge.x + ledge.w) continue;

        const minY = Math.min(py0, my);
        const maxY = Math.max(py0 + ph0, my + mh);
        if (maxY < ledge.y - MAX_SNOW_HEIGHT - 12 || minY > ledge.y + MAX_SNOW_HEIGHT + ledge.cornerRadius + 20) {
          continue;
        }

        const bStart = clamp(Math.floor((mx - ledge.x) / BIN_PX), 0, ledge.bins - 1);
        const bEnd = clamp(Math.ceil((mx + mw - ledge.x) / BIN_PX), 0, ledge.bins - 1);
        const bMid = (bStart + bEnd) * 0.5;

        let moverLeftOverflow = 0;
        let moverRightOverflow = 0;
        let targetLeftOverflow = 0;
        let targetRightOverflow = 0;
        let mStartBin = moverLedge.bins - 2;
        let mEndBin = 1;
        let seamTransferMass = 0;

        // ====================================================================
        // A. 从下往上靠近并穿过另一窗口顶沿：渐进顶起 -> 跨沿完整融合抬升！
        // ====================================================================
        if (
          dy < -0.04 &&
          py0 >= ledge.y - 4 &&
          my <= ledge.y + MAX_SNOW_HEIGHT + 24
        ) {
          for (let tb = bStart; tb <= bEnd; tb++) {
            if (tb <= 0 || tb >= ledge.bins - 1 || ledge.capTaper[tb] <= 0.08) continue;
            const wx = ledge.x + tb * BIN_PX;
            const lxNow = wx - mx;
            if (lxNow < 1.5 || lxNow > mw - 1.5) continue;

            const mb = clamp(
              Math.round(((lxNow / Math.max(1, mw)) * nextMover.w) / BIN_PX),
              1,
              moverLedge.bins - 2
            );
            const mTaper = moverLedge.capTaper[mb];
            if (mTaper <= 0.08) continue;

            if (mb < mStartBin) mStartBin = mb;
            if (mb > mEndBin) mEndBin = mb;

            const tShoulder = ledge.y + ledge.archDrop[tb];
            const mArch = moverLedge.archDrop[mb];
            const mTopPrev = py0 + mArch;
            const mTopNow = my + mArch;
            const crossY = tShoulder + VIS_CROSS;

            if (moverOrderIdx < k && mTopNow > crossY) {
              // 1A. 尚未越过顶沿，但下窗雪峰已抵住上窗底沿：将高出间距的积雪无损向上顶入上窗雪堆
              const gap = mTopNow - tShoulder;
              const mH = moverLedge.heights[mb];
              if (mH > gap + 0.05 && this._isLedgeBinUnoccluded(k, wx, tShoulder, nextMover.id)) {
                const pushUp = (mH - gap) * Math.min(1, ledge.capTaper[tb]);
                if (pushUp > 0.02) {
                  moverLedge.heights[mb] -= pushUp;
                  moverLedge.fresh[mb] = Math.min(moverLedge.fresh[mb], moverLedge.heights[mb]);
                  moverLedge.urgentDirty = true;
                  const rem = this._mergeSnowIntoBin(ledge, tb, pushUp);
                  if (rem > 0.02) {
                    if (tb <= bMid) targetLeftOverflow += rem;
                    else targetRightOverflow += rem;
                  }
                }
              }
            } else if (mTopPrev >= tShoulder - 2.5 && mTopNow <= crossY) {
              // 1B. 下窗顶沿向上越过上窗顶沿：将上窗重叠段积雪顺滑铲起融合到移动窗口顶上一起抬升！
              const tH = ledge.heights[tb];
              if (tH > 0.02 && this._isLedgeBinUnoccluded(moverOrderIdx, wx, mTopNow, targetWin.id)) {
                const scoopFrac = mTaper < 0.95 ? mTaper : 1.0;
                const scooped = tH * scoopFrac;
                ledge.heights[tb] = Math.max(0, tH - scooped);
                ledge.fresh[tb] = Math.min(ledge.fresh[tb], ledge.heights[tb]);
                ledge.urgentDirty = true;

                const rem = this._mergeSnowIntoBin(moverLedge, mb, scooped);
                seamTransferMass += scooped;
                if (rem > 0.02) {
                  if (tb <= bMid) moverLeftOverflow += rem;
                  else moverRightOverflow += rem;
                }
              }
            }
          }

          // 顶沿向上越过瞬间：目标窗重叠区内的雪球与迷你彩蛋一起乘着合并雪堆抬升到移动窗口上
          if (py0 >= ledge.y - 3 && my <= ledge.y + VIS_CROSS + 1) {
            for (let si = 0; si < this.snowballs.length; si++) {
              const sb = this.snowballs[si];
              if (sb.winId !== ledge.id) continue;
              if (sb.x >= mx + 8 && sb.x <= mx + mw - 8) {
                if (this._isLedgeBinUnoccluded(moverOrderIdx, sb.x, my, targetWin.id)) {
                  sb.winId = moverLedge.id;
                }
              }
            }
            for (let pi = 0; pi < this.perchedProps.length; pi++) {
              const p = this.perchedProps[pi];
              if (p.winId !== ledge.id) continue;
              const px = ledge.x + p.bin * BIN_PX;
              if (px >= mx + 14 && px <= mx + mw - 14) {
                if (this._isLedgeBinUnoccluded(moverOrderIdx, px, my, targetWin.id)) {
                  p.winId = moverLedge.id;
                  p.bin = clamp(Math.round((px - mx) / BIN_PX), 5, moverLedge.bins - 6);
                }
              }
            }
          }
        }

        // ====================================================================
        // B. 从上往下靠近并穿过另一窗口顶沿：穿层融合 -> 跨沿无缝交接留在上层窗顶！
        // ====================================================================
        if (
          dy > 0.04 &&
          py0 <= ledge.y + VIS_CROSS + 6 &&
          my >= ledge.y - MAX_SNOW_HEIGHT - 8
        ) {
          for (let tb = bStart; tb <= bEnd; tb++) {
            if (tb <= 0 || tb >= ledge.bins - 1 || ledge.capTaper[tb] <= 0.08) continue;
            const wx = ledge.x + tb * BIN_PX;
            const lxNow = wx - mx;
            if (lxNow < 1.5 || lxNow > mw - 1.5) continue;

            const mb = clamp(
              Math.round(((lxNow / Math.max(1, mw)) * nextMover.w) / BIN_PX),
              1,
              moverLedge.bins - 2
            );
            const mTaper = moverLedge.capTaper[mb];
            if (mTaper <= 0.08) continue;

            if (mb < mStartBin) mStartBin = mb;
            if (mb > mEndBin) mEndBin = mb;

            const tShoulder = ledge.y + ledge.archDrop[tb];
            const mArch = moverLedge.archDrop[mb];
            const mTopPrev = py0 + mArch;
            const mTopNow = my + mArch;
            const crossY = tShoulder + VIS_CROSS;

            if (moverOrderIdx < k && mTopNow <= crossY) {
              // 2A. 移动窗顶正向下穿过后窗原有的高耸积雪层：按高度逐帧吸纳合拢，使合并雪顶零跳变平滑增厚
              const tH = ledge.heights[tb];
              const gapBelow = Math.max(0, tShoulder - mTopNow);
              if (tH > gapBelow + 0.05 && this._isLedgeBinUnoccluded(moverOrderIdx, wx, mTopNow, targetWin.id)) {
                const absorb = (tH - gapBelow) * (mTaper < 0.95 ? mTaper : 1.0);
                if (absorb > 0.02) {
                  ledge.heights[tb] = Math.max(0, tH - absorb);
                  ledge.fresh[tb] = Math.min(ledge.fresh[tb], ledge.heights[tb]);
                  ledge.urgentDirty = true;
                  const rem = this._mergeSnowIntoBin(moverLedge, mb, absorb);
                  if (rem > 0.02) {
                    if (tb <= bMid) moverLeftOverflow += rem;
                    else moverRightOverflow += rem;
                  }
                }
              }
            } else if (mTopPrev <= crossY + 2.5 && mTopNow > crossY) {
              // 2B. 移动窗顶下沉越过另一窗顶：重叠段积雪被较高的静止窗顶托住并融合留在上层，非重叠侧翼继续随原窗下沉！
              const mH = moverLedge.heights[mb];
              if (mH > 0.02 && this._isLedgeBinUnoccluded(k, wx, tShoulder, nextMover.id)) {
                const catchFrac = ledge.capTaper[tb] < 0.95 ? ledge.capTaper[tb] : 1.0;
                const caught = mH * catchFrac;
                moverLedge.heights[mb] = Math.max(0, mH - caught);
                moverLedge.fresh[mb] = Math.min(moverLedge.fresh[mb], moverLedge.heights[mb]);
                moverLedge.urgentDirty = true;

                const rem = this._mergeSnowIntoBin(ledge, tb, caught);
                seamTransferMass += caught;
                if (rem > 0.02) {
                  if (tb <= bMid) targetLeftOverflow += rem;
                  else targetRightOverflow += rem;
                }
              }
            }
          }

          // 顶沿向下沉过瞬间：移动窗口重叠区内的雪球与迷你彩蛋同样被上层窗沿稳稳托住留存
          if (py0 <= ledge.y + VIS_CROSS + 3 && my > ledge.y + VIS_CROSS) {
            for (let si = 0; si < this.snowballs.length; si++) {
              const sb = this.snowballs[si];
              if (sb.winId !== moverLedge.id) continue;
              if (sb.x >= ledge.x + 8 && sb.x <= ledge.x + ledge.w - 8) {
                if (this._isLedgeBinUnoccluded(k, sb.x, ledge.y, nextMover.id)) {
                  sb.winId = ledge.id;
                }
              }
            }
            for (let pi = 0; pi < this.perchedProps.length; pi++) {
              const p = this.perchedProps[pi];
              if (p.winId !== moverLedge.id) continue;
              const px = mx + p.bin * BIN_PX;
              if (px >= ledge.x + 14 && px <= ledge.x + ledge.w - 14) {
                if (this._isLedgeBinUnoccluded(k, px, ledge.y, nextMover.id)) {
                  p.winId = ledge.id;
                  p.bin = clamp(Math.round((px - ledge.x) / BIN_PX), 5, ledge.bins - 6);
                }
              }
            }
          }
        }

        if (moverLeftOverflow > 0.06 && mStartBin <= mEndBin) {
          this._pushLateralSnowWave(moverLedge, Math.max(2, mStartBin - 1), -1, moverLeftOverflow, -55, mvy, moverOrderIdx, false);
        }
        if (moverRightOverflow > 0.06 && mStartBin <= mEndBin) {
          this._pushLateralSnowWave(moverLedge, Math.min(moverLedge.bins - 3, mEndBin + 1), 1, moverRightOverflow, 55, mvy, moverOrderIdx, false);
        }
        if (targetLeftOverflow > 0.06) {
          this._pushLateralSnowWave(ledge, Math.max(2, bStart - 1), -1, targetLeftOverflow, -55, mvy, k, false);
        }
        if (targetRightOverflow > 0.06) {
          this._pushLateralSnowWave(ledge, Math.min(ledge.bins - 3, bEnd + 1), 1, targetRightOverflow, 55, mvy, k, false);
        }

        // 两窗宽度错开切过时，在剪切分界角点泛起轻柔雪粉雾
        if (seamTransferMass > 14 && s === steps) {
          if (mx > ledge.x + 8 && mx < ledge.x + ledge.w - 8) {
            this._spawnPuff(mx, ledge.y - 6, -24, -14, 2.6);
          }
          if (mx + mw > ledge.x + 8 && mx + mw < ledge.x + ledge.w - 8) {
            this._spawnPuff(mx + mw, ledge.y - 6, 24, -14, 2.6);
          }
          if (ledge.x > mx + 8 && ledge.x < mx + mw - 8) {
            this._spawnPuff(ledge.x, ledge.y - 6, -24, -14, 2.6);
          }
          if (ledge.x + ledge.w > mx + 8 && ledge.x + ledge.w < mx + mw - 8) {
            this._spawnPuff(ledge.x + ledge.w, ledge.y - 6, 24, -14, 2.6);
          }
        }

        // ====================================================================
        // C. 前窗侧边横扫 & 高处前窗底边下压刮雪（仅当前窗位于目标窗前方且非顶沿交会时生效！）
        // ====================================================================
        if (moverOrderIdx >= k) continue;

        // 若高处窗口底边或侧壁切向目标窗上的迷你彩蛋/雪球，真实推开或压碎成雪堆
        if (my < ledge.y - MAX_SNOW_HEIGHT * 0.5) {
          for (let pi = this.perchedProps.length - 1; pi >= 0; pi--) {
            const p = this.perchedProps[pi];
            if (p.winId !== ledge.id) continue;
            const px = ledge.x + p.bin * BIN_PX;
            const py = ledge.y + ledge.archDrop[p.bin] - ledge.renderH[p.bin] - 10;
            const wasInsideHoriz = px >= px0 - 4 && px <= px0 + pw0 + 4;
            const cameFromAbove = py0 + ph0 <= ledge.y + 8;
            if (
              (!wasInsideHoriz || cameFromAbove) &&
              pointInRoundedRect(px, py, mx - 4, my - 4, mw + 8, mh + 8, mr)
            ) {
              const pushSide = horizDir !== 0 ? horizDir : px < mx + mw * 0.5 ? -1 : 1;
              const nextBin =
                pushSide > 0
                  ? Math.ceil((mx + mw + 8 - ledge.x) / BIN_PX)
                  : Math.floor((mx - 8 - ledge.x) / BIN_PX);
              if (nextBin <= 4 || nextBin >= ledge.bins - 5) {
                this._detachPropAt(pi, mvx * 0.45 + pushSide * 85, mvy * 0.3 - 45, pushSide);
              } else {
                p.bin = nextBin;
                p.tilt = clamp(pushSide * 0.18, -0.25, 0.25);
              }
            }
          }

          for (let si = this.snowballs.length - 1; si >= 0; si--) {
            const sb = this.snowballs[si];
            if (sb.winId !== ledge.id) continue;
            if (sb.x < mx - sb.radius * 0.5 || sb.x > mx + mw + sb.radius * 0.5) continue;
            const sbBin = clamp(Math.round((sb.x - ledge.x) / BIN_PX), 1, ledge.bins - 2);
            const tSurfY = ledge.y + ledge.archDrop[sbBin] - ledge.renderH[sbBin] * 0.4;
            if (py0 + ph0 <= ledge.y + 8 && my + mh >= tSurfY - sb.radius * 1.15) {
              if (mvy > 25 && my + mh >= tSurfY - sb.radius * 0.7) {
                const crushed = this.snowballs.splice(si, 1)[0];
                this._shatterSnowballIntoLedge(ledge, crushed.x, tSurfY, crushed, k);
              } else if (horizDir !== 0) {
                sb.vx += horizDir * 65;
              }
            } else if ((sb.x <= px0 || sb.x >= px0 + pw0) && my + mh > tSurfY - sb.radius) {
              const sideDir = horizDir !== 0 ? horizDir : sb.x < mx + mw * 0.5 ? -1 : 1;
              sb.vx = sideDir * Math.max(Math.abs(sb.vx), Math.max(60, Math.abs(mvx) * 0.75));
            }
          }
        }

        let leftEdgePlow = 0;
        let rightEdgePlow = 0;

        for (let b = bStart; b <= bEnd; b++) {
          const h = ledge.heights[b];
          if (h < 0.35) continue;

          const wx = ledge.x + b * BIN_PX;
          const lxInMover = wx - mx;
          if (lxInMover < 1 || lxInMover > mw - 1) continue;

          const edgeDist = Math.min(lxInMover, mw - lxInMover);
          let cDrop = 0;
          if (mr > 1 && edgeDist < mr) {
            const u = mr - edgeDist;
            cDrop = mr - Math.sqrt(Math.max(0, mr * mr - u * u));
          }
          const moverTop = my + cDrop;
          const moverBot = my + mh - cDrop;

          const prevLx = wx - px0;
          const wasHorizInside = prevLx >= 1.5 && prevLx <= pw0 - 1.5;
          const prevEdgeDist = Math.min(clamp(prevLx, 0, pw0), Math.max(0, pw0 - clamp(prevLx, 0, pw0)));
          let prevCDrop = 0;
          if (mr > 1 && prevEdgeDist < mr) {
            const u0 = mr - prevEdgeDist;
            prevCDrop = mr - Math.sqrt(Math.max(0, mr * mr - u0 * u0));
          }
          const prevMoverTop = py0 + prevCDrop;
          const prevMoverBot = py0 + ph0 - prevCDrop;

          const shoulderY = ledge.y + ledge.archDrop[b];
          const snowTopY = shoulderY - h;

          // 顶沿交会区域完全交由上方 A/B 融合逻辑处理，绝不当作窗体擦除！
          if (moverTop >= snowTopY - 2 || prevMoverTop >= shoulderY - 4) continue;
          if (moverBot <= snowTopY + 0.3) continue;

          const enteredFromSide = !wasHorizInside;
          const pressedFromAbove = prevMoverBot <= shoulderY + 4;
          // 若两窗原本就是上下层叠状态（前窗底边早已在目标窗顶下方），前窗向下平移时保持后窗积雪完好以供顶沿交会融合！
          if (!enteredFromSide && !pressedFromAbove) continue;

          let remainH = h;
          if (pressedFromAbove && moverBot < shoulderY) {
            remainH = clamp(shoulderY - moverBot, 0, h);
          } else {
            remainH = 0;
          }

          const scraped = h - remainH;
          if (scraped <= 0.08) continue;

          ledge.heights[b] = remainH;
          ledge.fresh[b] = Math.min(ledge.fresh[b], remainH);
          ledge.urgentDirty = true;

          if (enteredFromSide) {
            if (prevLx < 1.5) {
              leftEdgePlow += scraped;
            } else if (prevLx > pw0 - 1.5) {
              rightEdgePlow += scraped;
            } else if (horizDir >= 0) {
              rightEdgePlow += scraped;
            } else {
              leftEdgePlow += scraped;
            }
          } else if (horizDir > 0) {
            rightEdgePlow += scraped * 0.84;
            leftEdgePlow += scraped * 0.16;
          } else if (horizDir < 0) {
            leftEdgePlow += scraped * 0.84;
            rightEdgePlow += scraped * 0.16;
          } else if (lxInMover < mw * 0.5) {
            leftEdgePlow += scraped;
          } else {
            rightEdgePlow += scraped;
          }
        }

        if (rightEdgePlow > 0.06) {
          this._pushLateralSnowWave(ledge, bEnd + 1, 1, rightEdgePlow, Math.max(40, mvx), mvy, k);
        }
        if (leftEdgePlow > 0.06) {
          this._pushLateralSnowWave(ledge, bStart - 1, -1, leftEdgePlow, Math.min(-40, mvx), mvy, k);
        }
      }
    }
  }

  _shiftSnowMass(ledge, dir, fraction, winVx, orderIdx = 0) {
    const { heights, bins } = ledge;
    if (dir > 0) {
      const spill = heights[bins - 2] * fraction;
      if (spill > 0.2) {
        this._spillSnowAtWindowEdge(ledge, 1, spill, 32 + Math.max(0, winVx * 0.2), 10, orderIdx);
      }
      for (let i = bins - 1; i >= 1; i--) {
        heights[i] = heights[i] * (1 - fraction) + heights[i - 1] * fraction;
      }
      heights[0] *= 1 - fraction;
    } else {
      const spill = heights[1] * fraction;
      if (spill > 0.2) {
        this._spillSnowAtWindowEdge(ledge, -1, spill, -32 + Math.min(0, winVx * 0.2), 10, orderIdx);
      }
      for (let i = 0; i < bins - 1; i++) {
        heights[i] = heights[i] * (1 - fraction) + heights[i + 1] * fraction;
      }
      heights[bins - 1] *= 1 - fraction;
    }
    ledge.urgentDirty = true;
  }

  /**
   * 抖窗或手动「抖落积雪」：中段积雪向两侧分流甩出，所有下落雪块严格从窗口顶部左右外角飞落，绝不穿过窗口内容区！
   */
  _shedFromLedgeToEdges(ledge, ratio, outSpeed = 120, orderIdx = 0) {
    const { heights, fresh, archDrop, bins } = ledge;
    const mid = bins * 0.5;
    let leftMass = 0;
    let rightMass = 0;

    for (let i = 0; i < bins; i++) {
      const h = heights[i];
      if (h < 0.35) continue;
      const localRatio = clamp(ratio * (0.65 + (h / MAX_SNOW_HEIGHT) * 0.65), 0.08, 0.98);
      const removed = h * localRatio;
      heights[i] = h - removed;
      fresh[i] *= 1 - localRatio;
      ledge.urgentDirty = true;

      if (i < mid) {
        leftMass += removed;
      } else {
        rightMass += removed;
      }

      if (removed > 1.2 && i % 16 === 8) {
        const dirSign = i < mid ? -1 : 1;
        this._spawnPuff(
          ledge.x + i * BIN_PX,
          ledge.y + archDrop[i] - heights[i] - 2,
          dirSign * 38,
          -26,
          2.8
        );
      }
    }

    // 若只是中轻度晃动（ratio < 0.72），一部分雪推聚到两侧肩部，其余从左右窗角飞溅落下
    if (ratio < 0.72) {
      this._pushLateralSnowWave(ledge, Math.max(2, Math.floor(bins * 0.18)), -1, leftMass * 0.45, -outSpeed, 16, orderIdx);
      this._pushLateralSnowWave(ledge, Math.min(bins - 3, Math.ceil(bins * 0.82)), 1, rightMass * 0.45, outSpeed, 16, orderIdx);
      leftMass *= 0.55;
      rightMass *= 0.55;
    }

    if (leftMass > 0.25) {
      this._spillSnowAtWindowEdge(ledge, -1, leftMass, -outSpeed, 18, orderIdx);
    }
    if (rightMass > 0.25) {
      this._spillSnowAtWindowEdge(ledge, 1, rightMass, outSpeed, 18, orderIdx);
    }
  }

  _collapseEntireLedge(ledge) {
    const { heights, archDrop, bins } = ledge;
    const baseY = ledge.y;
    // 按窗口宽度自适应分组（<=68组），既守恒全部积雪质量又绝不撑爆 snowDrops 上限
    const groupBins = clamp(Math.ceil(bins / 68), 2, 8);
    let accMass = 0;
    for (let i = 0; i < bins; i++) {
      const h = heights[i];
      heights[i] = 0;
      accMass += h;
      if (i % groupBins === groupBins - 1 || i === bins - 1) {
        if (accMass > 0.28) {
          const wx = ledge.x + Math.max(0, i - groupBins * 0.4) * BIN_PX;
          const wy = baseY + archDrop[i] - h * 0.4 + 2;
          const edgePush = i < 6 ? -32 : i > bins - 7 ? 32 : (Math.random() - 0.5) * 36;
          this._burstSnowMass(wx, wy, accMass, edgePush, 6 + Math.random() * 26);
        }
        accMass = 0;
      }
    }
  }

  _applyCursorSnowplow(dt) {
    const c = this.cursor;
    if (!c) {
      this.prevCursor = null;
      return;
    }
    // 当用户正在按住窗口标题栏拖动或缩放窗口时，鼠标指针处于拖拽窗口状态，绝不可把窗顶或交会窗口的积雪误铲出一个豁口！
    if (this.time - (this.lastWindowDragAt || -10) < 0.14) {
      this.prevCursor = { ...c };
      return;
    }
    if (!this.prevCursor) {
      this.prevCursor = { ...c };
      return;
    }

    const dx = c.x - this.prevCursor.x;
    const dy = c.y - this.prevCursor.y;
    const segLen = Math.hypot(dx, dy);
    // 在达到 0.5px 位移前保留 prevCursor 不覆盖，彻底修复 120Hz ProMotion 触控板慢推掉步问题！
    if (segLen < 0.5) return;

    const prev = this.prevCursor;
    this.prevCursor = { ...c };

    const safeDt = clamp(dt, 0.006, 0.06);
    const cvx = dx / safeDt;
    const cvy = dy / safeDt;
    const cSpeed = Math.hypot(cvx, cvy);
    if (cSpeed < 16) return;
    const plowDir = dx >= 0 ? 1 : -1;

    // 0. 隐形鼠标气流场（纯物理风场，绝不画任何生硬线条！）：
    //    让空中所有飘落物（this.flakes）以及已被扬起的空中雪块/花瓣/落叶（this.snowDrops）都能被鼠标反复吹拂、卷起与旋舞；
    //    不同移动速度呈现不同风态：微风轻拂 → 清风弯曲尾流 → 疾风涡旋卷起！
    if (this.season !== 'summer' && cSpeed >= 24) {
      const windRadius = clamp(92 + cSpeed * 0.13, 96, 245);
      const speedNorm = clamp((cSpeed - 24) / 1100, 0, 1);
      const isLightAir = this.season === 'spring' || this.season === 'autumn';
      const airResponse = isLightAir ? 1.38 : 0.88;
      const dirX = cvx / cSpeed;
      const dirY = cvy / cSpeed;

      // 吹动天空飘落中的雪花 / 樱瓣 / 秋叶（叠加平滑衰减的 gustVx / gustVy）
      for (let i = 0; i < this.flakes.length; i++) {
        const f = this.flakes[i];
        const rx = f.x - c.x;
        const ry = f.y - c.y;
        const distSq = rx * rx + ry * ry;
        if (distSq >= windRadius * windRadius) continue;
        const dist = Math.sqrt(distSq) || 1;
        const falloff = Math.pow(1 - dist / windRadius, 1.45);
        // 流体尾流涡旋分量：路径左右两侧自然产生相反方向的柔和卷吸旋涡（卡门涡街感）
        const cross = rx * dirY - ry * dirX;
        const curlSign = cross >= 0 ? 1 : -1;
        const swirlStrength = speedNorm * falloff * (isLightAir ? 155 : 95) * curlSign;
        const pushStrength = (45 + speedNorm * 320) * falloff * airResponse;

        f.gustVx = clamp(
          (f.gustVx || 0) + (dirX * pushStrength - dirY * swirlStrength) * (0.28 + speedNorm * 0.35),
          -420,
          420
        );
        f.gustVy = clamp(
          (f.gustVy || 0) + (dirY * pushStrength + dirX * swirlStrength - speedNorm * (isLightAir ? 85 : 35) * falloff) * (0.28 + speedNorm * 0.35),
          -280,
          240
        );
        f.flutterPhase += speedNorm * falloff * 1.4;
      }

      // 吹动已经飞在空中的雪团 / 花瓣 / 落叶（允许在空中反复二次吹起、改道、旋舞！）
      for (let i = 0; i < this.snowDrops.length; i++) {
        const d = this.snowDrops[i];
        const rx = d.x - c.x;
        const ry = d.y - c.y;
        const distSq = rx * rx + ry * ry;
        if (distSq >= windRadius * windRadius) continue;
        const dist = Math.sqrt(distSq) || 1;
        const falloff = Math.pow(1 - dist / windRadius, 1.35);
        const cross = rx * dirY - ry * dirX;
        const curlSign = cross >= 0 ? 1 : -1;
        const leafMul = d.isLightLeaf ? 1.45 : d.isHeavy ? 0.52 : 0.95;
        const push = (55 + speedNorm * 340) * falloff * leafMul;
        const swirl = speedNorm * falloff * (d.isLightLeaf ? 165 : 80) * curlSign;

        d.vx = clamp(d.vx + (dirX * push - dirY * swirl) * 0.32, -460, 460);
        d.vy = clamp(d.vy + (dirY * push + dirX * swirl - speedNorm * (d.isLightLeaf ? 92 : 42) * falloff) * 0.32, -310, 320);
        if (d.rotSpeed !== undefined) {
          d.rotSpeed = clamp(d.rotSpeed + curlSign * speedNorm * falloff * 6.5, -12, 12);
        }
        d.isInteractive = true;
      }
    }

    // 夏夜萤火专属交互：提灯聚萤（慢移/停驻时鼠标化作暖灯吸引萤火环绕）+ 疾挥星散（快划炸开暖金萤火星爆！）
    // 注意：不再提前 return，确保夏日窗台上的小绿蛙 / 玻璃风铃 / 萤火玻璃罐 / 香炉同样享有完整物理推碰与驱赶交互！
    if (this.season === 'summer' && cSpeed >= 260) {
      this.summerLanternPower = 0;
      let startled = 0;
      for (let i = 0; i < this.flakes.length; i++) {
        const f = this.flakes[i];
        const ddx = f.x - c.x;
        const ddy = f.y - c.y;
        const dist = Math.hypot(ddx, ddy);
        if (dist < 185) {
          f.restWinId = 0;
          f.restTimer = 0;
          const nx = dist > 1 ? ddx / dist : Math.cos(i);
          const ny = dist > 1 ? ddy / dist : Math.sin(i);
          const kick = clamp((1 - dist / 185) * (190 + cSpeed * 0.22), 75, 340);
          f.vx = nx * kick + cvx * 0.16;
          f.vy = ny * kick + cvy * 0.16 - 42;
          f.wanderAng = Math.atan2(f.vy, f.vx);
          startled++;
        }
      }
      if (startled > 0) {
        for (let g = 0; g < Math.min(4, startled); g++) {
          const ang = (g / 4) * Math.PI * 2 + Math.random();
          this._spawnPuff(c.x, c.y, Math.cos(ang) * 52 + cvx * 0.12, Math.sin(ang) * 52 + cvy * 0.12, 7.5, 0.55);
        }
      }
    }

    // 春樱专属特色交互：快速划动随时在空中或窗顶卷起一团「樱花旋风」漩涡！
    if (this.season === 'spring' && cSpeed > 340 && this.time - this.lastVortexAt > 0.85 && this.sakuraVortices.length < 2) {
      this.lastVortexAt = this.time;
      this.sakuraVortices.push({
        x: c.x,
        y: c.y,
        vx: clamp(cvx * 0.18, -110, 110),
        vy: clamp(cvy * 0.12 - 22, -75, 25),
        age: 0,
        maxLife: 3.4,
        radius: 78,
        spinDir: plowDir,
      });
    }

    // 秋叶专属特色交互：快速挥手呼出一道可见的「金秋疾风流带」，裹挟沿途落叶横扫屏幕！
    if (this.season === 'autumn' && cSpeed > 380 && this.time - this.lastGustAt > 0.45 && this.autumnGusts.length < 3) {
      this.lastGustAt = this.time;
      const gvx = clamp(cvx * 0.45, -420, 420);
      const gvy = clamp(cvy * 0.25 - 24, -140, 80);
      this.autumnGusts.push({
        x: c.x,
        y: c.y,
        vx: Math.abs(gvx) < 120 ? plowDir * 220 : gvx,
        vy: gvy,
        age: 0,
        maxLife: 1.35,
        curve: (Math.random() - 0.5) * 90,
        trail: [{ x: c.x, y: c.y }],
      });
    }

    const steps = clamp(Math.ceil(segLen / 3.5), 1, 46);
    const subDt = safeDt / steps;
    const isMostlyVertical = Math.abs(dy) > Math.abs(dx) * 1.4 && Math.abs(dx) < 3.2;
    const BRUSH_RADIUS_BINS = 4;

    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const sx = prev.x + dx * t;
      const sy = prev.y + dy * t;

      // 1. 纯柔性弹簧阻尼推雪球（绝不在鼠标回调里直接硬改 sb.x / sb.rot！完全依靠弹簧力、重量惯性与 Q 弹受压驱动滚动！）
      let pushingSnowballOnWin = -1;
      for (let si = this.snowballs.length - 1; si >= 0; si--) {
        const sb = this.snowballs[si];
        const ledge = this.ledges.get(sb.winId);
        if (!ledge) continue;
        const b = clamp(Math.round((sb.x - ledge.x) / BIN_PX), 0, ledge.bins - 1);
        if (!ledge.vis[b]) continue;

        const shoulderY = ledge.y + ledge.archDrop[b];
        const groundY = shoulderY - ledge.renderH[b] * 0.42;
        const ballCenterY = groundY - sb.radius + 2;

        // 将 sy 投影到球心至窗沿高度段，使贴着窗顶扫雪也能顺滑接触雪球底部
        const effSy = clamp(sy, ballCenterY - sb.radius * 0.9, shoulderY + 4);
        const distX = sb.x - sx;
        const distY = (ballCenterY - effSy) * 0.75;
        const dist = Math.hypot(distX, distY);
        const touchRadius = sb.radius + 20;

        if (dist < touchRadius && sy >= ballCenterY - sb.radius - 10 && sy <= shoulderY + 14) {
          pushingSnowballOnWin = sb.winId;
          // 推向与雪堆一致（横推顺着鼠标运动方向 plowDir，竖碰向两侧排开），即使鼠标快划掠过球心也不反向乱弹！
          const pushDir = isMostlyVertical ? (sx <= sb.x ? 1 : -1) : plowDir;
          const isOvertaking = !isMostlyVertical && pushDir * distX < 0;
          const penetration = isOvertaking
            ? clamp(1 - Math.abs(distX) / touchRadius, 0.35, 0.95)
            : clamp((touchRadius - dist) / touchRadius, 0, 1);

          // 雪球越大越沉甸甸，具备真实物理质量感
          const invWeight = 1 / (1 + sb.radius * 0.055);
          const towardSpeed = isMostlyVertical
            ? Math.max(35, Math.abs(cvy) * 0.35)
            : Math.max(0, cvx * pushDir);

          // 柔性速度传递 + 弹性推力（全程零位置瞬移！）
          if (towardSpeed > 4) {
            const desiredVx = pushDir * towardSpeed * (0.76 + 0.22 * invWeight);
            if (pushDir * (desiredVx - sb.vx) > 0) {
              const followRate = clamp((0.14 + penetration * 0.86) * 19 * invWeight * subDt, 0, 0.36);
              sb.vx += (desiredVx - sb.vx) * followRate;
            }
          }

          const springAccel = Math.pow(penetration, 1.28) * 960 * invWeight;
          sb.vx += pushDir * springAccel * subDt;
          sb.vx = clamp(sb.vx, -460, 460);

          // 手掌推雪球时接触面扬起细碎雪沫（纯紧实雪团，无橡胶果冻回弹！）
          const pushIntensity = towardSpeed + penetration * 120;
          if (pushIntensity > 75 && s === steps && Math.random() < 0.32) {
            this._spawnPuff(
              sb.x - pushDir * sb.radius * 0.65,
              groundY - sb.radius * 0.35,
              pushDir * 32,
              -22,
              2.4
            );
          }
        }
      }

      // 2. 真实物理推碰窗台来客（零位置瞬移！动物受惊起跳奔逃、摆件带重量阻尼滑行倾倒回正、风铃灯笼摆动）
      for (let pi = this.perchedProps.length - 1; pi >= 0; pi--) {
        const p = this.perchedProps[pi];
        const ledge = this.ledges.get(p.winId);
        if (!ledge) continue;
        const b = clamp(p.bin, 0, ledge.bins - 1);
        if (!ledge.vis[b]) continue;

        const meta = this.bank.props[p.kind];
        const hitHalfH = meta ? meta.h * 0.56 : 18;
        const posBin = typeof p.posBin === 'number' ? p.posBin : b;
        const px = ledge.x + posBin * BIN_PX;
        const groundY = ledge.y + ledge.archDrop[b] - ledge.renderH[b];
        const py = groundY - hitHalfH * 0.72 - (p.hopY || 0);

        const distX = px - sx;
        const distY =
          p.kind === 'frog'
            ? Math.min(Math.abs(py - sy), Math.abs(groundY - 12 - sy)) * 0.8
            : (py - sy) * 0.85;
        const dist = Math.hypot(distX, distY);
        const touchR = p.kind === 'frog' ? 34 : 24;

        if (dist < touchR) {
          const propDir = Math.abs(dx) >= 0.45 ? plowDir : distX >= 0 ? 1 : -1;
          const penetration = clamp((touchR - dist) / touchR, 0.12, 1);
          const isAnimal =
            p.kind === 'squirrel' ||
            p.kind === 'robin' ||
            p.kind === 'swallow' ||
            p.kind === 'frog' ||
            p.kind === 'cat';
          const isHanging = p.kind === 'windchime' || p.kind === 'lantern';

          if (typeof p.vx !== 'number') p.vx = 0;
          if (typeof p.tiltVel !== 'number') p.tiltVel = 0;

          // 挥手驱赶小鸟：每只小鸟随机 2~4 次被赶才会彻底飞离屏幕，前几次会机灵地换到其他窗口继续躲着停驻！
          if ((p.kind === 'robin' || p.kind === 'swallow') && cSpeed >= 420) {
            if (typeof p.shooLimit !== 'number') p.shooLimit = 2 + Math.floor(Math.random() * 3);
            p.startleCount = (p.startleCount || 0) + 1;
            const flyAway = p.startleCount >= p.shooLimit;
            this._launchBirdFlight(p, ledge, px, groundY, flyAway, propDir);
            this.perchedProps.splice(pi, 1);
            continue;
          }

          // 挥手驱赶小绿蛙：连续轻挥 2~3 次或高速扫过即可把它惊跳赶离窗口/屏幕，不再无限卡在窗沿回弹
          if (p.kind === 'frog') {
            p.chasedUntil = this.time + 1.6;
            if (typeof p.shooLimit !== 'number') p.shooLimit = 2 + Math.floor(Math.random() * 2);
            if (this.time - (p.lastStartleAt || -10) >= 0.36 && (cSpeed >= 240 || penetration > 0.38)) {
              p.lastStartleAt = this.time;
              p.startleCount = (p.startleCount || 0) + 1;
            }
            if ((p.startleCount || 0) >= p.shooLimit || cSpeed >= 520) {
              this._detachPropAt(pi, propDir * Math.max(230, Math.abs(cvx) * 0.45), -250, propDir, true);
              continue;
            }
          }

          // 极高速猛挑（向上甩飞）：把摆件/小动物顺着划动方向抛向空中翻滚
          if (cvy < -480 && cSpeed > 820 && s === steps) {
            this._detachPropAt(pi, cvx * 0.45 + propDir * 60, clamp(cvy * 0.42, -260, -110), 0);
            continue;
          }

          // 柔性弹簧推力 + 速度传递（按角色重量区分手感）
          const invWeight = isAnimal ? 1.15 : isHanging ? 1.05 : 0.78;
          const towardSpeed = Math.max(0, cvx * propDir);
          if (towardSpeed > 6) {
            const desiredVx = propDir * clamp(towardSpeed * (0.68 * invWeight), 35, 360);
            if (propDir * (desiredVx - p.vx) > 0) {
              const follow = clamp((0.18 + penetration * 0.82) * 22 * invWeight * subDt, 0, 0.42);
              p.vx += (desiredVx - p.vx) * follow;
            }
          }
          p.vx += propDir * Math.pow(penetration, 1.2) * 860 * invWeight * subDt;
          p.vx = clamp(p.vx, -380, 380);

          // 真实力矩倾倒回摆（推底部向反方向仰、推上部向推力方向倾倒）
          const torqueSign = sy < py ? 1 : -0.65;
          p.tiltVel += propDir * torqueSign * (isHanging ? 11.5 : 6.8) * penetration * subDt * 18;
          p.tiltVel = clamp(p.tiltVel, -7.5, 7.5);

          if (isAnimal) {
            p.facing = propDir;
            p.state = 'move';
            p.stateTimer = Math.max(p.stateTimer || 0, 0.75);
            if ((p.hopY || 0) <= 0.5 && (cSpeed > 140 || penetration > 0.45)) {
              p.hopVy = p.kind === 'frog' ? 148 : p.kind === 'cat' ? 78 : 108;
              p.scaleX = 0.88;
              p.scaleY = 1.14;
            }
          } else if (penetration > 0.45 && s === steps) {
            // 摆件受挤压轻微形变反馈
            p.scaleX = 0.93;
            p.scaleY = 1.06;
          }

          if (s === steps && (Math.abs(p.vx) > 65 || cSpeed > 220) && Math.random() < 0.55) {
            this._spawnPuff(px - propDir * 7, groundY - 2, -propDir * 24, -14, 4.2, 0.34);
          }
        }
      }

      // 2.5 真实推碰 Dock 栏底部音效访客（壁炉柴火 / 炭火盆 / 接雨钵 / 香炉均可沿 Dock 自由左右推着走！）
      if (this.dockHearth && this.dockHearth.appear > 0.2) {
        this._pushDockHearthAt(sx, sy, cvx, dx, subDt);
      }

      // 3. 窗顶积雪守恒推雪与上下拨雪（夏夜无积层则跳过）
      if (this.season === 'summer') continue;
      for (let k = 0; k < this.orderedWindows.length; k++) {
        const win = this.orderedWindows[k];
        const ledge = this.ledges.get(win.id);
        if (!ledge) continue;

        const baseY = ledge.y;
        if (sx < ledge.x - 8 || sx > ledge.x + ledge.w + 8) continue;
        if (sy < baseY - MAX_SNOW_HEIGHT - 12 || sy > baseY + ledge.cornerRadius + 12) continue;

        const centerBin = clamp(Math.round((sx - ledge.x) / BIN_PX), 0, ledge.bins - 1);
        if (!ledge.vis[centerBin]) continue;

        const fastBlend = clamp((cSpeed - 420) / 980, 0, 1);
        const isUpwardFlick = (isMostlyVertical && dy < -0.6) || (cvy < -260 && Math.abs(cvy) > Math.abs(cvx) * 0.85);
        let cutMassTotal = 0;
        let topSurfaceHere = baseY;
        let skimCount = 0;
        let touchedCount = 0;
        let touchedDepthSum = 0;

        const isLeafAir = this.season === 'spring' || this.season === 'autumn';
        for (let b = centerBin - BRUSH_RADIUS_BINS; b <= centerBin + BRUSH_RADIUS_BINS; b++) {
          if (b < 0 || b >= ledge.bins || !ledge.vis[b]) continue;
          const h = ledge.heights[b];
          if (h < (isLeafAir ? 0.05 : 0.2)) continue;

          const shoulderY = baseY + ledge.archDrop[b];
          const snowTopY = shoulderY - h;
          const radial = 1 - Math.abs(b - centerBin) / (BRUSH_RADIUS_BINS + 1.35);

          let maxCut = 0;
          if (isMostlyVertical) {
            // 纵向按压或向上挑雪：按手指圆盘 [sy - 10 .. sy + 10] 与真实雪层重叠段受力形变
            const overlapTop = Math.max(snowTopY, sy - 10);
            const overlapBot = Math.min(shoulderY, sy + 10);
            const overlapH = Math.max(0, overlapBot - overlapTop);
            if (overlapH <= 0.15) continue;
            maxCut = Math.min(h, overlapH * (0.58 + 0.42 * radial));
          } else {
            // 按鼠标真实高度与风场感应交互：
            // - 春樱/秋叶：鼠标哪怕从窗顶上方 14~44px 掠过，气流也会直接把花瓣/干叶吹拂卷起！
            // - 冬雪：掠过表层轻拂扬雪，贴近窗沿深铲塑形与滚雪球。
            const windReachAbove = isLeafAir ? 14 + fastBlend * 34 : 7;
            if (sy < snowTopY - windReachAbove || sy > shoulderY + 10) continue;
            const depthFromTop = sy - snowTopY;
            const isSkimHere = !isLeafAir && h > 9 && depthFromTop < h * 0.48;
            if (isLeafAir) {
              // 风速越快、离落叶/花瓣越近，被气流卷起越多；单层散落轻叶一拂即整片扬起，不留零碎残渣
              const prox = clamp(1 - Math.max(0, snowTopY - sy) / Math.max(1, windReachAbove), 0.25, 1);
              const thinBoost = h < 5.2 ? 1.0 - (h / 5.2) * 0.35 : 0;
              const windCutRatio = clamp((0.36 + fastBlend * 0.56 + thinBoost * 0.45) * prox, 0.28, 1.0);
              maxCut = Math.min(h, h * windCutRatio * (0.62 + 0.38 * radial));
              if (h - maxCut < 0.3) maxCut = h;
            } else if (isSkimHere) {
              skimCount++;
              const targetRemain = clamp(shoulderY - (sy + 8.5), 0, h);
              const shave = Math.max(0, h - targetRemain);
              maxCut = Math.min(h, shave * (0.55 + 0.45 * radial));
            } else {
              // 深层推雪/快扫：快扫时底部自然留一层薄薄的不规则余雪，绝不变成僵硬的激光平底切口
              const leaveDust = fastBlend * Math.min(2.4, h * (0.1 + 0.08 * hash01(b * 3.1)));
              const targetRemain = clamp(Math.max(leaveDust, shoulderY - (sy + 11)), 0, h);
              const bladeCut = Math.max(h - targetRemain, (h - leaveDust) * (0.72 - fastBlend * 0.16));
              maxCut = Math.min(h, bladeCut * (0.52 + 0.48 * radial));
            }
          }

          if (maxCut <= 0.04) continue;
          touchedCount++;
          touchedDepthSum += h;

          ledge.heights[b] -= maxCut;
          ledge.fresh[b] = Math.min(ledge.fresh[b], ledge.heights[b]);
          ledge.urgentDirty = true;
          cutMassTotal += maxCut;
          if (b === centerBin) {
            topSurfaceHere = snowTopY;
          }
        }

        if (cutMassTotal > 0.03) {
          const avgDepth = touchedCount > 0 ? touchedDepthSum / touchedCount : 0;
          const depthFactor = clamp(avgDepth / 24, 0.15, 1.85);
          const isSurfaceSkim = !isMostlyVertical && touchedCount > 0 && skimCount / touchedCount >= 0.55;
          const isLeafSeason = this.season === 'spring' || this.season === 'autumn';

          if (isLeafSeason) {
            // 春樱 / 秋叶真实 1:1 守恒飘飞：落 1 片积 1 份，拂起同样严格按单瓣/单叶标准质量 1:1 扬起，薄层 1 片就只吹起 1 片！
            const isSpring = this.season === 'spring';
            const leafUnit = isSpring ? LEAF_UNIT_MASS.spring : LEAF_UNIT_MASS.autumn;
            const isThinScatter = avgDepth < 5.5;
            const liftRatio = isThinScatter
              ? 1.0
              : isSpring
                ? clamp(0.88 + fastBlend * 0.1, 0.88, 0.98)
                : clamp(0.8 + fastBlend * 0.16, 0.8, 0.96);
            const sprayMass = cutMassTotal * liftRatio;
            const groundMass = cutMassTotal - sprayMass;

            if (groundMass > 0.04) {
              const frontStart = centerBin + plowDir * (BRUSH_RADIUS_BINS + 1);
              this._pushLateralSnowWave(ledge, frontStart, plowDir, groundMass, cvx * 0.4, cvy, k, false);
            }

            this.pendingSprayMass = Math.min(120, this.pendingSprayMass + sprayMass);
            const unitMass = leafUnit * (1 + Math.min(avgDepth, 32) * 0.02);
            let emitCount = Math.min(8, Math.floor(this.pendingSprayMass / unitMass));
            let singleRemainder = false;
            if (emitCount === 0 && s === steps && this.pendingSprayMass >= leafUnit * 0.62) {
              emitCount = 1;
              singleRemainder = true;
            }
            if (emitCount > 0) {
              const perMass = singleRemainder ? this.pendingSprayMass : unitMass;
              this.pendingSprayMass = singleRemainder ? 0 : this.pendingSprayMass - emitCount * unitMass;
              for (let p = 0; p < emitCount; p++) {
                const swirlX = (Math.random() - 0.5) * (isSpring ? 120 : 85);
                const launchVx = clamp(cvx * (isSpring ? 0.24 : 0.36) + swirlX, -280, 280);
                const launchVy = clamp(
                  -(isSpring ? 70 + fastBlend * 95 : 85 + fastBlend * 120) - Math.random() * 68 + cvy * 0.18,
                  -240,
                  -52
                );
                this._emitSnowParcel(
                  sx + (Math.random() - 0.5) * 14,
                  Math.min(sy, topSurfaceHere) - 2 - Math.random() * 5,
                  singleRemainder ? perMass : perMass * (0.88 + Math.random() * 0.24),
                  launchVx,
                  Math.max(launchVy, -(baseY * 2.4 + 55)),
                  0,
                  isSpring ? 0.45 : 0.3,
                  true
                );
              }
            }
            if (avgDepth > 4.5 && (s === steps || s % Math.max(4, Math.round(steps / 6)) === 0) && Math.random() < clamp(depthFactor * 0.85, 0.12, 0.95)) {
              this._spawnPuff(
                sx + plowDir * 4,
                Math.min(sy, topSurfaceHere) - 4,
                clamp(cvx * 0.14, -100, 100),
                -(16 + fastBlend * 28),
                clamp(2.8 + depthFactor * 4.2 + fastBlend * 3.0, 2.8, 11.5),
                0.45
              );
            }
            break;
          }

          if (isUpwardFlick) {
            // 1. 向上挑雪 / 抛雪：按真实挑起雪量跨帧守恒量化发射
            const tossRatio = clamp(0.48 + fastBlend * 0.24, 0.48, 0.72);
            const tossMass = cutMassTotal * tossRatio;
            const sideMass = (cutMassTotal - tossMass) * 0.5;
            this._pushLateralSnowWave(ledge, centerBin - BRUSH_RADIUS_BINS, -1, sideMass, -48, cvy, k, false);
            this._pushLateralSnowWave(ledge, centerBin + BRUSH_RADIUS_BINS, 1, sideMass, 48, cvy, k, false);

            this.pendingSprayMass = Math.min(48, this.pendingSprayMass + tossMass);
            const unitMass = clamp(0.65 + avgDepth * 0.08, 0.65, 4.4);
            const emitCount = Math.min(11, Math.floor(this.pendingSprayMass / unitMass));
            if (emitCount > 0) {
              this.pendingSprayMass -= emitCount * unitMass;
              for (let p = 0; p < emitCount; p++) {
                const spread = (Math.random() - 0.5) * 90;
                this._emitSnowParcel(
                  sx + (Math.random() - 0.5) * 14,
                  Math.min(sy, topSurfaceHere) - 2,
                  unitMass * (0.78 + Math.random() * 0.44),
                  clamp(cvx * 0.28 + spread, -240, 240),
                  Math.max(clamp(cvy * 0.34 - (85 + Math.random() * 80), -310, -82), -(baseY * 2.4 + 55)),
                  0,
                  0.03,
                  true
                );
              }
            }
            if (avgDepth > 3.5 && (s === steps || s % 4 === 0) && Math.random() < clamp(depthFactor, 0.15, 1)) {
              this._spawnPuff(
                sx + (Math.random() - 0.5) * 10,
                Math.min(sy, topSurfaceHere) - 4,
                clamp(cvx * 0.2, -90, 90) + (Math.random() - 0.5) * 35,
                clamp(cvy * 0.22 - 42, -140, -35),
                clamp(2.8 + depthFactor * 4.2 + fastBlend * 3.5, 2.8, 12.5),
                0.48
              );
            }
          } else if (isMostlyVertical) {
            // 2. 向下按压：在雪堆上压出柔软凹坑，积雪向左右挤压鼓起双雪枕 + 侧逸轻粉雾（微量侧逸同样守恒进粒子）
            const sideMass = cutMassTotal * 0.44;
            const squeezeSpray = cutMassTotal * 0.12;
            this._pushLateralSnowWave(ledge, centerBin - BRUSH_RADIUS_BINS, -1, sideMass, -52, cvy, k, false);
            this._pushLateralSnowWave(ledge, centerBin + BRUSH_RADIUS_BINS, 1, sideMass, 52, cvy, k, false);
            this.pendingSprayMass = Math.min(48, this.pendingSprayMass + squeezeSpray);
            const squeezeUnit = clamp(0.65 + avgDepth * 0.06, 0.65, 2.8);
            const sqCount = Math.min(4, Math.floor(this.pendingSprayMass / squeezeUnit));
            if (sqCount > 0) {
              this.pendingSprayMass -= sqCount * squeezeUnit;
              for (let p = 0; p < sqCount; p++) {
                const side = Math.random() < 0.5 ? -1 : 1;
                this._emitSnowParcel(
                  sx + side * 8,
                  topSurfaceHere - 1,
                  squeezeUnit * (0.8 + Math.random() * 0.4),
                  side * (48 + Math.random() * 55),
                  -(36 + Math.random() * 44),
                  0,
                  0.02,
                  true
                );
              }
              if (avgDepth > 3) {
                const side = Math.random() < 0.5 ? -1 : 1;
                this._spawnPuff(sx + side * 6, topSurfaceHere - 1, side * 42, -16, clamp(2.8 + depthFactor * 3.2, 2.8, 7.5), 0.36);
              }
            }
          } else if (fastBlend > 0.08 || isSurfaceSkim) {
            // 3. 冬雪快滑扬雪尾浪 / 轻拂表层：按实际铲起雪量跨帧严格守恒排放（薄雪细碎扬尘，厚雪成簇雪浪）
            const sprayRatio = isSurfaceSkim
              ? clamp(0.46 + fastBlend * 0.28, 0.46, 0.74)
              : clamp(0.24 + fastBlend * 0.46, 0.24, 0.7);
            const sprayMass = cutMassTotal * sprayRatio;
            const groundMass = cutMassTotal - sprayMass;

            const frontStart = centerBin + plowDir * (BRUSH_RADIUS_BINS + 1);
            const wakeStart = centerBin - plowDir * (BRUSH_RADIUS_BINS + 1);
            this._pushLateralSnowWave(ledge, frontStart, plowDir, groundMass * 0.84, cvx, cvy, k, false);
            if (groundMass * 0.16 > 0.04) {
              this._pushLateralSnowWave(ledge, wakeStart, -plowDir, groundMass * 0.16, -cvx * 0.25, cvy, k, false);
            }

            this.pendingSprayMass = Math.min(64, this.pendingSprayMass + sprayMass);
            const unitMass = isSurfaceSkim
              ? clamp(1.05 + avgDepth * 0.14, 1.05, 6.8)
              : clamp(1.25 + avgDepth * 0.175, 1.25, 11.5);
            const emitCount = Math.min(9, Math.floor(this.pendingSprayMass / unitMass));
            if (emitCount > 0) {
              this.pendingSprayMass -= emitCount * unitMass;
              for (let p = 0; p < emitCount; p++) {
                const isFineDust = p === emitCount - 1 && emitCount > 1;
                const speedScale = isFineDust ? 0.32 + Math.random() * 0.2 : 0.18 + Math.random() * 0.2;
                const launchVx = clamp(cvx * speedScale + plowDir * (20 + Math.random() * 42), -360, 360);
                const launchVy = clamp(
                  -(68 + fastBlend * 145) - Math.random() * 72 + cvy * 0.18,
                  -305,
                  -55
                );
                const parcelMass = unitMass * (isFineDust ? 0.65 + Math.random() * 0.3 : 0.85 + Math.random() * 0.38);
                this._emitSnowParcel(
                  sx + plowDir * (Math.random() * 8) + (Math.random() - 0.5) * 6,
                  Math.min(sy, topSurfaceHere) - 1.5 - Math.random() * 3,
                  parcelMass,
                  launchVx,
                  Math.max(launchVy, -(baseY * 2.4 + 55)),
                  0,
                  0.03,
                  true
                );
              }
            }

            // 雪粉气雾尺寸与密度同样严格随积雪厚度正比变化（薄雪不冒浓雾，厚雪翻腾立体雪雾）
            if (avgDepth > 3.5 && (s === steps || s % Math.max(3, Math.round(steps / 9)) === 0) && Math.random() < clamp(depthFactor * 0.9, 0.1, 1)) {
              this._spawnPuff(
                sx + plowDir * 4,
                Math.min(sy, topSurfaceHere) - 3,
                clamp(cvx * 0.16, -125, 125) + plowDir * 16,
                -(20 + fastBlend * 42 + Math.random() * 18),
                clamp(2.8 + depthFactor * 5.2 + fastBlend * 4.2, 2.8, 14.5),
                0.34 + fastBlend * 0.24
              );
            }
          } else {
            // 4. 慢速深推 / 塑形堆雪：93% 推成圆润饱满的前倾雪脊 + 7% 守恒进入滚落细碎雪粒！
            const frontStart = centerBin + plowDir * (BRUSH_RADIUS_BINS + 1);
            const crumbMass = cutMassTotal * 0.07;
            this._pushLateralSnowWave(ledge, frontStart, plowDir, cutMassTotal - crumbMass, cvx, cvy, k, true);

            this.pendingSprayMass = Math.min(48, this.pendingSprayMass + crumbMass);
            const crumbUnit = clamp(0.45 + avgDepth * 0.055, 0.45, 2.2);
            const crumbCount = Math.min(4, Math.floor(this.pendingSprayMass / crumbUnit));
            if (crumbCount > 0) {
              this.pendingSprayMass -= crumbCount * crumbUnit;
              const crestBin = clamp(frontStart + plowDir * 3, 2, ledge.bins - 3);
              const crestX = ledge.x + crestBin * BIN_PX;
              const crestY = baseY + ledge.archDrop[crestBin] - ledge.heights[crestBin] - 1;
              for (let p = 0; p < crumbCount; p++) {
                this._emitSnowParcel(
                  crestX + (Math.random() - 0.5) * 6,
                  crestY,
                  crumbUnit * (0.8 + Math.random() * 0.4),
                  plowDir * (28 + Math.random() * 44),
                  -(32 + Math.random() * 36),
                  0,
                  0.02,
                  true
                );
              }
              if (avgDepth > 4 && Math.random() < 0.55) {
                this._spawnPuff(crestX, crestY, plowDir * 24, -18, clamp(2.6 + depthFactor * 3.0, 2.6, 6.2), 0.34);
              }
            }
          }

          // 冬雪专属特色交互：同方向持续推动积雪（中慢速至常规推雪速度 <1100px/s 均累计，不再因正常推雪稍快而失效！）
          if (this.season === 'winter' && !isMostlyVertical && !isSurfaceSkim && cSpeed < 1100) {
            const frontStart = centerBin + plowDir * (BRUSH_RADIUS_BINS + 1);
            if (this.time - ledge.lastPlowAt > 0.45 || ledge.plowRunDir !== plowDir) {
              ledge.plowRunDist = 0;
              ledge.plowRunDir = plowDir;
            }
            ledge.lastPlowAt = this.time;
            ledge.plowRunDist += Math.abs(dx) / steps;

            if (
              pushingSnowballOnWin !== win.id &&
              this._ledgeHeadroom(ledge) > 22 &&
              ledge.w >= 260 &&
              ledge.plowRunDist >= 150
            ) {
              let frontZoneMass = 0;
              let frontPeak = 0;
              for (let m = 0; m < 12; m++) {
                const fb = frontStart + plowDir * m;
                if (fb <= 3 || fb >= ledge.bins - 4 || !ledge.vis[fb]) break;
                frontZoneMass += ledge.heights[fb];
                if (ledge.heights[fb] > frontPeak) frontPeak = ledge.heights[fb];
              }
              if (frontZoneMass >= 140 && frontPeak >= 22.0) {
                const ballX = ledge.x + clamp(frontStart + plowDir * 4, 6, ledge.bins - 7) * BIN_PX;
                const canSpawn =
                  this.time >= (ledge.nextBallAllowedAt || 0) &&
                  this.snowballs.length + this.fallingSnowballs.length < 2 &&
                  !this.snowballs.some((sb) => sb.winId === ledge.id);
                if (canSpawn) {
                  let rolledMass = 0;
                  for (let m = 0; m < 12; m++) {
                    const fb = frontStart + plowDir * m;
                    if (fb <= 3 || fb >= ledge.bins - 4 || !ledge.vis[fb]) break;
                    const take = ledge.heights[fb] * 0.52;
                    ledge.heights[fb] -= take;
                    rolledMass += take;
                  }
                  ledge.urgentDirty = true;
                  this._addOrGrowSnowball(ledge, ballX, plowDir, rolledMass, cvx, true);
                }
              }
            }
          }
          break;
        }
      }
    }
  }

  /** 计算某窗口顶沿在不遮挡 Menu Bar 文字前提下的最大峰值净空（受四季真实堆积厚度上限约束） */
  _ledgeHeadroom(ledge) {
    const theme = SEASON_THEMES[this.season] || SEASON_THEMES.winter;
    const seasonMax = theme.accumulates ? theme.maxDepth : 0;
    if (seasonMax <= 0) return 0;
    if (ledge.isDock) return seasonMax;
    const menuTextBottom = this.menuBarBottom > 4 ? Math.max(4, this.menuBarBottom - 9.5) : 4;
    return clamp(ledge.y - menuTextBottom, 0, seasonMax);
  }

  _relaxLedge(ledge, emitSpill, orderIdx, dt) {
    const { heights, fresh, packed, renderH, archDrop, capProfile, duneFactor, capTaper, vis, bins } = ledge;
    // 无积雪（夏萤或刚创建的空窗沿）直接快返，省去数千次格点遍历
    let anySnow = ledge.leftCornice > 0.01 || ledge.rightCornice > 0.01;
    if (!anySnow) {
      for (let i = 0; i < bins; i++) {
        if (heights[i] > 0.01 || renderH[i] > 0.01) {
          anySnow = true;
          break;
        }
      }
      if (!anySnow) return;
    }
    const baseY = ledge.y;
    const ceilingCap = this._ledgeHeadroom(ledge);

    if (dt > 0) {
      const settleRate = Math.min(1, dt * 0.55);
      const packDecay = dt * 0.035;
      for (let i = 0; i < bins; i++) {
        if (fresh[i] > 0.02) {
          const compact = fresh[i] * settleRate;
          fresh[i] -= compact;
          heights[i] = Math.max(0, heights[i] - compact * 0.12);
        }
        if (packed[i] > 0) {
          packed[i] = Math.max(0, packed[i] - packDecay);
        }
      }
    }

    const theme = SEASON_THEMES[this.season] || SEASON_THEMES.winter;
    const slopeMul = theme.slopeMul || 1.0;
    // 1. 沿真实窗面曲率执行安息角重力坍滑（冬雪粘聚陡坡 > 秋叶松散 > 春樱轻柔铺展）
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < bins - 1; i++) {
        const localCrit = (CRITICAL_SLOPE + Math.max(packed[i], packed[i + 1]) * 1.85) * slopeMul;
        const surfA = heights[i] - archDrop[i] * 0.52;
        const surfB = heights[i + 1] - archDrop[i + 1] * 0.52;
        const diff = surfA - surfB;
        if (diff > localCrit) {
          const av = Math.min(heights[i], (diff - localCrit) * 0.42);
          heights[i] -= av;
          heights[i + 1] += av;
          ledge.dirtyDelta += av * 0.35;
        } else if (diff < -localCrit) {
          const av = Math.min(heights[i + 1], (-diff - localCrit) * 0.42);
          heights[i + 1] -= av;
          heights[i] += av;
          ledge.dirtyDelta += av * 0.35;
        }
      }
    }

    // 2. 平坦中段可堆至 92px 高峰，而两端陡峭圆角肩部多余积雪汇入左右悬挑雪檐（leftCornice / rightCornice）蓄力！
    const shoulderBins = Math.min(Math.floor(bins * 0.35), Math.ceil((ledge.cornerRadius + 10) / BIN_PX));
    const driftWave = this.time * 0.08;
    const isMenuConstrained = ceilingCap <= 16;

    for (let i = 0; i < bins; i++) {
      const liveDune = clamp(
        duneFactor[i] + 0.08 * Math.sin(i * 0.07 - driftWave + ledge.seed),
        0.26,
        1.0
      );
      const packFactor = packed[i];
      const passiveMenuCeiling = ceilingCap * liveDune;
      const pushedMenuCeiling = Math.min(23, Math.max(ceilingCap + 12.5, ledge.y - 3));
      const shapedCeiling = isMenuConstrained
        ? passiveMenuCeiling * (1 - packFactor) + pushedMenuCeiling * packFactor
        : ceilingCap;
      const shoulderCap = (14.5 + capTaper[i] * 9.5 + packFactor * 4.0) * (isMenuConstrained && packFactor < 0.1 ? liveDune : 1.0);
      const localMaxBase =
        capTaper[i] < 0.999
          ? Math.min(shoulderCap, capProfile[i])
          : Math.max(capProfile[i], packFactor * MAX_SNOW_HEIGHT * 0.96);
      const maxHere = Math.min(localMaxBase, shapedCeiling) * capTaper[i];
      if (heights[i] <= maxHere) continue;

      const excess = heights[i] - maxHere;
      heights[i] = maxHere;

      if (i <= shoulderBins) {
        ledge.leftCornice += excess * 0.9;
      } else if (i >= bins - 1 - shoulderBins) {
        ledge.rightCornice += excess * 0.9;
      } else if (!isMenuConstrained) {
        if (i + 1 < bins - 1) {
          heights[i + 1] += excess * 0.92;
        } else {
          ledge.rightCornice += excess * 0.9;
        }
      } else {
        if (i + 1 < bins - 1 && heights[i + 1] < shapedCeiling * 0.9) {
          heights[i + 1] += excess * 0.55;
        } else {
          ledge.rightCornice += excess * 0.65;
        }
      }
    }

    // 3. 窗角悬挑蓄满断裂：冬雪成簇小雪崩滑落；春樱/秋叶攒够 1 片真实叶片质量后顺着窗角轻柔滑落 1 片！
    const isLeafCornice = this.season === 'spring' || this.season === 'autumn';
    const leafCorniceUnit = this.season === 'spring' ? LEAF_UNIT_MASS.spring : LEAF_UNIT_MASS.autumn;
    const leftThresh = isLeafCornice ? leafCorniceUnit * 0.9 : ledge.leftSnapAt;
    const rightThresh = isLeafCornice ? leafCorniceUnit * 0.9 : ledge.rightSnapAt;
    if (emitSpill && ledge.leftCornice >= leftThresh) {
      let releaseMass = ledge.leftCornice;
      ledge.leftCornice = 0;
      ledge.leftSnapAt = 2.6 + Math.random() * 3.2;

      if (!isLeafCornice) {
        const calveEnd = Math.min(bins - 1, shoulderBins + 2);
        for (let b = 1; b <= calveEnd; b++) {
          const pull = heights[b] * (0.36 * (1 - b / (calveEnd + 2)));
          heights[b] -= pull;
          releaseMass += pull * 0.65;
        }
      }

      const spillX = ledge.x + 1;
      if (vis[Math.min(3, bins - 1)] && !this._isOccludedByFront(spillX - 3, baseY + 6, orderIdx)) {
        this._triggerCornerAvalanche(spillX, baseY + ledge.cornerRadius * 0.45, releaseMass, -1);
      }
      ledge.urgentDirty = true;
    }

    if (emitSpill && ledge.rightCornice >= rightThresh) {
      let releaseMass = ledge.rightCornice;
      ledge.rightCornice = 0;
      ledge.rightSnapAt = 2.6 + Math.random() * 3.2;

      if (!isLeafCornice) {
        const calveStart = Math.max(0, bins - 1 - shoulderBins - 2);
        for (let b = calveStart; b < bins - 1; b++) {
          const t = (b - calveStart + 1) / (bins - calveStart + 1);
          const pull = heights[b] * (0.36 * t);
          heights[b] -= pull;
          releaseMass += pull * 0.65;
        }
      }

      const spillX = ledge.x + ledge.w - 1;
      if (vis[Math.max(0, bins - 4)] && !this._isOccludedByFront(spillX + 3, baseY + 6, orderIdx)) {
        this._triggerCornerAvalanche(spillX, baseY + ledge.cornerRadius * 0.45, releaseMass, 1);
      }
      ledge.urgentDirty = true;
    }

    // 4. 叠加悬挑微鼓包并做 5 点圆润抗锯齿（让推雪脊、压雪窝与划痕呈现蓬松柔软的真实积雪曲面）
    const leftBulge = clamp(ledge.leftCornice * 0.42, 0, 2.6);
    const rightBulge = clamp(ledge.rightCornice * 0.42, 0, 2.6);
    for (let i = 0; i < bins; i++) {
      const hL2 = heights[Math.max(0, i - 2)];
      const hL1 = heights[Math.max(0, i - 1)];
      const hC = heights[i];
      const hR1 = heights[Math.min(bins - 1, i + 1)];
      const hR2 = heights[Math.min(bins - 1, i + 2)];
      let bulge = 0;
      if (i > 1 && i <= shoulderBins) {
        bulge = leftBulge * Math.sin(((i - 1) / shoulderBins) * Math.PI) * capTaper[i];
      } else if (i >= bins - 1 - shoulderBins && i < bins - 1) {
        bulge = rightBulge * Math.sin(((bins - 1 - i) / shoulderBins) * Math.PI) * capTaper[i];
      }
      renderH[i] =
        (hL2 * 0.07 + hL1 * 0.21 + hC * 0.44 + hR1 * 0.21 + hR2 * 0.07 + bulge) *
        (capTaper[i] > 0 ? 1 : 0);
    }
  }

  /** 窗角积厚自动崩落成簇：冬雪滑落成簇雪块；春樱/秋叶按真实单片质量 1:1 飘落 */
  _triggerCornerAvalanche(edgeX, startY, totalMass, dir) {
    const isLeafSeason = this.season === 'spring' || this.season === 'autumn';
    if (isLeafSeason) {
      const leafUnit = this.season === 'spring' ? LEAF_UNIT_MASS.spring : LEAF_UNIT_MASS.autumn;
      const pieces = clamp(Math.round(totalMass / leafUnit), 1, 5);
      const perPiece = totalMass / pieces;
      for (let k = 0; k < pieces; k++) {
        const ox = edgeX + dir * (1 + Math.random() * 7);
        const oy = startY + (Math.random() - 0.3) * 8;
        const vx = dir * (16 + Math.random() * 44);
        const vy = 8 + k * 10 + Math.random() * 20;
        this._emitSnowParcel(ox, oy, perPiece, vx, vy);
      }
      if (pieces >= 2) {
        this._spawnPuff(edgeX + dir * 4, startY - 2, dir * 22, -8, 3.0);
      }
      return;
    }

    const clampedMass = clamp(totalMass, 1.5, 16);
    const pieces = clamp(Math.round(2 + clampedMass * 0.35), 3, 6);
    const perPiece = clampedMass / pieces;

    for (let k = 0; k < pieces; k++) {
      const ox = edgeX + dir * (1 + Math.random() * 7);
      const oy = startY + (Math.random() - 0.3) * 8;
      const vx = dir * (16 + Math.random() * 48);
      const vy = 8 + k * 14 + Math.random() * 26;
      this._emitSnowParcel(ox, oy, perPiece * (0.7 + Math.random() * 0.6), vx, vy);
    }
    this._spawnPuff(edgeX + dir * 4, startY - 2, dir * 26, -8, 3.4);
  }

  _depositSnow(ledge, worldX, totalVolume, isHeavyChunk = false) {
    const theme = SEASON_THEMES[this.season] || SEASON_THEMES.winter;
    if (!theme.accumulates) return false;
    const cBin = Math.round((worldX - ledge.x) / BIN_PX);
    if (cBin < 1 || cBin >= ledge.bins - 1) return false;
    if (ledge.capTaper[cBin] <= 0.02) return false;

    const kernel = isHeavyChunk
      ? [0.06, 0.12, 0.2, 0.24, 0.2, 0.12, 0.06]
      : [0.1, 0.24, 0.32, 0.24, 0.1];
    const half = (kernel.length - 1) >> 1;
    const headroom = this._ledgeHeadroom(ledge);

    for (let k = -half; k <= half; k++) {
      const idx = clamp(cBin + k, 0, ledge.bins - 1);
      const curH = ledge.heights[idx];
      // 按该格自身的雪丘目标高度做渐近压实减速（放宽自然雪峰高度，不显生硬限高）
      const targetScale = Math.max(4.0, Math.min(34.0, headroom * ledge.duneFactor[idx] * 0.65));
      const asymptoticSlowdown = 1 / (1 + Math.pow(curH / targetScale, 1.65));
      const dh = totalVolume * asymptoticSlowdown * kernel[k + half] * Math.min(1, ledge.capTaper[idx] * 1.25);
      ledge.heights[idx] += dh;
      ledge.fresh[idx] += dh * 0.85;
      ledge.dirtyDelta += dh;
    }
    if (isHeavyChunk) {
      ledge.urgentDirty = true;
    }
    return true;
  }

  step(rawDt) {
    if (this.isEffectivelyPaused) return;
    const frameMs = clamp(rawDt * 1000, 4, 80);
    this._avgFrameMs = this._avgFrameMs * 0.9 + frameMs * 0.1;
    const dt = clamp(rawDt, 0.001, 0.05);
    this.time += dt;
    if (this.welcomeBoost > 0) {
      this.welcomeBoost = Math.max(0, this.welcomeBoost - dt);
    }
    if (this.typingQuiver > 0) {
      this.typingQuiver = Math.max(0, this.typingQuiver - dt * 6.5);
    }
    if (this.typingRimPulse > 0) {
      this.typingRimPulse = Math.max(0, this.typingRimPulse - dt * 4.2);
    }
    if (this.typingCombo > 0 && this.time - this.lastTypingAt > 1.25) {
      this.typingCombo = Math.max(0, this.typingCombo - dt * 8);
    }

    this._syncAllWindows(dt);
    this._rebuildVisibilityMasks();
    this._applyCursorSnowplow(dt);

    const preset = INTENSITY_PRESETS[this.intensity];
    const boostMul = 1 + (this.welcomeBoost / 3.5) * 0.8;

    // 1. 四季差异化粒子运动与碰撞：
    //    - 夏萤：360° 自主漫游飞行（上浮/盘旋/微光呼吸），靠近慢速鼠标时好奇轻绕，偶而轻落窗沿小憩，绝不往下掉也不堆积！
    //    - 春樱：轻盈慢速钟摆飘飞，落地积成薄薄樱瓣层；
    //    - 秋叶：强阵风斜滑摇曳飘落；
    //    - 冬雪：真实冰晶飘雪积厚。
    const isSummer = this.season === 'summer';
    const isSpring = this.season === 'spring';
    const isAutumn = this.season === 'autumn';

    for (let i = 0; i < this.flakes.length; i++) {
      const f = this.flakes[i];
      const prevY = f.y;

      f.swingPhase += f.swingFreq * dt;
      f.flutterPhase = (f.flutterPhase + f.flutterSpeed * dt) % 6;

      if (isSummer) {
        // 夏夜萤火虫：自主 360° 柔和漫游 + 窗沿短暂停驻 + 慢速鼠标暖光轻吸引
        if (f.restWinId) {
          const rLedge = this.ledges.get(f.restWinId);
          f.restTimer -= dt;
          if (!rLedge || f.restTimer <= 0 || Math.hypot(rLedge.vx, rLedge.vy) > 35) {
            f.restWinId = 0;
            f.vx = (Math.random() - 0.5) * 34;
            f.vy = -(22 + Math.random() * 28);
            f.wanderAng = Math.atan2(f.vy, f.vx);
          } else {
            f.x = rLedge.x + f.restOffX;
            f.y = rLedge.y - 2.5 - Math.abs(Math.sin(this.time * 2.5 + f.swingPhase)) * 2;
            continue;
          }
        }

        if (typeof f.wanderAng !== 'number') {
          f.wanderAng = Math.random() * Math.PI * 2;
        }
        // 有机弧线转向 + 微微向上轻浮
        f.wanderAng += (Math.sin(f.swingPhase * 0.75 + i) * 1.5 + (Math.random() - 0.5) * 0.9) * dt;
        const cruiseSpeed = (16 + f.depth * 26) * preset.speedScale;
        const targetVx = Math.cos(f.wanderAng) * cruiseSpeed + Math.sin(this.time * 0.35 + i) * 8;
        const targetVy = Math.sin(f.wanderAng) * cruiseSpeed - 4.5;

        f.vx += (targetVx - f.vx) * Math.min(1, dt * 2.4);
        f.vy += (targetVy - f.vy) * Math.min(1, dt * 2.4);

        // 温柔靠近静止/慢移鼠标，像萤火虫围着小暖灯盘旋
        if (this.cursor) {
          const cdx = this.cursor.x - f.x;
          const cdy = this.cursor.y - f.y;
          const cDist = Math.hypot(cdx, cdy);
          if (cDist > 42 && cDist < 210) {
            const pull = (1 - cDist / 210) * 34 * dt;
            // 略带切向盘旋力，不会直愣愣撞成一团
            f.vx += (cdx / cDist) * pull - (cdy / cDist) * pull * 0.45;
            f.vy += (cdy / cDist) * pull + (cdx / cDist) * pull * 0.45;
          }
        }

        // 夏夜微生态：路过窗台「萤火玻璃罐」的萤火虫会被罐中同伴吸引，温柔绕着罐子打转打招呼！
        for (let pi = 0; pi < this.perchedProps.length; pi++) {
          const p = this.perchedProps[pi];
          if (p.kind !== 'fireflyJar') continue;
          const jLedge = this.ledges.get(p.winId);
          if (!jLedge) continue;
          const jx = jLedge.x + (typeof p.posBin === 'number' ? p.posBin : p.bin) * BIN_PX;
          const jy = jLedge.y - 14;
          const jdx = jx - f.x;
          const jdy = jy - f.y;
          const jDist = Math.hypot(jdx, jdy);
          if (jDist > 22 && jDist < 125) {
            const pull = (1 - jDist / 125) * 42 * dt;
            f.vx += (jdx / jDist) * pull - (jdy / jDist) * pull * 0.65;
            f.vy += (jdy / jDist) * pull + (jdx / jDist) * pull * 0.65;
          }
        }

        f.x += f.vx * dt;
        f.y += f.vy * dt;

        // 柔和边界回旋，让萤火虫留在夜色屏幕内自由游弋
        if (f.x < 16) f.vx += 45 * dt;
        if (f.x > this.width - 16) f.vx -= 45 * dt;
        if (f.y < this.menuBarBottom + 14) f.vy += 45 * dt;
        if (f.y > this.height - 24) f.vy -= 52 * dt;

        // 极低概率在掠过可见窗口顶沿时短暂停下来发光小憩 3~6 秒
        if (f.depth >= 0.42 && Math.random() < 0.0025) {
          for (let k = 0; k < this.orderedWindows.length; k++) {
            const ledge = this.ledges.get(this.orderedWindows[k].id);
            if (!ledge) continue;
            if (f.x > ledge.x + 24 && f.x < ledge.x + ledge.w - 24 && Math.abs(f.y - ledge.y) < 10) {
              const bin = clamp(Math.round((f.x - ledge.x) / BIN_PX), 2, ledge.bins - 3);
              if (ledge.vis[bin]) {
                f.restWinId = ledge.id;
                f.restOffX = f.x - ledge.x;
                f.restTimer = 2.8 + Math.random() * 3.8;
                break;
              }
            }
          }
        }
        continue;
      }

      const swingSin = Math.sin(f.swingPhase);
      const liftSlowdown = isSpring
        ? 1 - 0.44 * Math.abs(swingSin)
        : isAutumn
          ? 1 - 0.32 * Math.abs(swingSin)
          : f.kind === 0
            ? 1
            : 1 - 0.24 * Math.abs(swingSin);
      const glideMul = isSpring ? 1.85 : isAutumn ? 1.55 : 1.0;
      const glideVx = f.kind === 0 ? swingSin * 6 * glideMul : swingSin * f.glideAmp * glideMul;

      const windMul = isAutumn ? 1.48 : isSpring ? 1.18 : 1.0;
      const wind = this._windAt(f.x, f.y, preset.windAmp * windMul);
      const fallMul = isSpring ? 0.54 : isAutumn ? 0.82 : 1.0;

      // 叠加鼠标隐形风场留下的顺滑衰减余风（让空中的雪花/樱瓣/落叶被吹散旋舞后自然回归飘落）
      if (f.gustVx || f.gustVy) {
        const gustDecay = Math.pow(isSpring ? 0.28 : isAutumn ? 0.24 : 0.16, dt);
        f.gustVx *= gustDecay;
        f.gustVy *= gustDecay;
        if (Math.abs(f.gustVx) < 0.8) f.gustVx = 0;
        if (Math.abs(f.gustVy) < 0.8) f.gustVy = 0;
      }

      f.vx = wind * (0.4 + f.depth * 0.65) + glideVx + (f.gustVx || 0);
      f.vy = f.baseVy * preset.speedScale * liftSlowdown * fallMul + (f.gustVy || 0);

      f.x += f.vx * dt;
      f.y += f.vy * dt;

      if (f.depth >= 0.3) {
        let landed = false;
        for (let k = 0; k < this.orderedWindows.length; k++) {
          const win = this.orderedWindows[k];
          const ledge = this.ledges.get(win.id);
          if (!ledge) continue;
          if (f.x < ledge.x + ledge.outerCut || f.x > ledge.x + ledge.w - ledge.outerCut) continue;

          const bin = clamp(Math.round((f.x - ledge.x) / BIN_PX), 0, ledge.bins - 1);
          if (!ledge.vis[bin]) continue;

          const surfaceY = ledge.y + ledge.archDrop[bin] - ledge.heights[bin];
          if (prevY <= surfaceY + 4 && f.y >= surfaceY - 1.5) {
            // 春樱/秋叶：1 片落瓣/落叶严格只沉积 1 片真实质量（小/中/大档位本身已通过空中飘落数量拉开积累速度，不再把单片放大 5~13 倍）
            const volume =
              isSpring || isAutumn
                ? (isSpring ? LEAF_UNIT_MASS.spring : LEAF_UNIT_MASS.autumn) *
                  (0.88 + Math.min(0.26, (f.radius / 4.6) * 0.24))
                : (0.34 + Math.pow(f.radius / 4.6, 1.45) * 0.88) * preset.deposit * boostMul;
            if (this._depositSnow(ledge, f.x, volume, false)) {
              this._resetFlake(f, false);
              landed = true;
              break;
            }
          }
        }
        if (landed) continue;
      }

      if (f.y > this.height + 20 || f.x < -90 || f.x > this.width + 90) {
        this._resetFlake(f, false);
      }
    }

    // 2. 扫落/晃落立体雪块与跨窗口 + Dock 接雪
    const macroWind = Math.sin(this.time * 0.34) * preset.windAmp * this.radioWindBoost;
    for (let i = this.snowDrops.length - 1; i >= 0; i--) {
      const d = this.snowDrops[i];
      if (d.fadeRate > 0) {
        d.fadeOut = (d.fadeOut || 0) + d.fadeRate * dt;
        if (d.fadeOut >= 1) {
          this.snowDrops.splice(i, 1);
          continue;
        }
      }
      const prevX = d.x;
      const prevY = d.y;

      d.age += dt;
      d.flutterPhase += (d.isLightLeaf ? 4.8 : 4.0) * dt;
      if (d.rotSpeed) {
        d.rot = (d.rot || 0) + d.rotSpeed * dt;
      }

      const dragMul = Math.pow(d.drag, dt);
      const flutterSin = Math.sin(d.flutterPhase);
      const flutterVx = flutterSin * (d.flutterAmp || 0);
      d.vx = d.vx * dragMul + (macroWind * d.windFactor + flutterVx) * dt;

      // 春樱/秋叶具备真实空气浮力与摆动滞空感：下落时被空气阻力拖住缓缓飘荡，绝不砸石子般直坠！
      if (d.isLightLeaf) {
        const airLift = d.vy > 0 ? Math.abs(flutterSin) * d.gravity * 0.48 : 0;
        d.vy = d.vy * Math.pow(0.45, dt) + (d.gravity - airLift) * dt;
      } else {
        d.vy += d.gravity * dt;
      }
      const maxVy = d.maxVy || (d.isHeavy ? 740 : 340);
      if (d.vy > maxVy) d.vy = maxVy;

      d.x += d.vx * dt;
      d.y += d.vy * dt;

      if (d.vy > 0) {
        let caught = false;
        for (let k = 0; k < this.orderedWindows.length; k++) {
          const win = this.orderedWindows[k];
          if (d.ignoreWinId && win.id === d.ignoreWinId) continue;
          const ledge = this.ledges.get(win.id);
          if (!ledge) continue;
          if (d.x < ledge.x + ledge.outerCut || d.x > ledge.x + ledge.w - ledge.outerCut) continue;

          const baseY = ledge.y;
          if (d.age < (d.minCatchAge || 0.09) && Math.abs(baseY - d.sourceY) < 22) continue;

          const bin = clamp(Math.round((d.x - ledge.x) / BIN_PX), 0, ledge.bins - 1);
          if (!ledge.vis[bin]) continue;

          const shoulderY = baseY + ledge.archDrop[bin];
          const surfaceY = shoulderY - ledge.heights[bin];
          if (prevY <= shoulderY + 6 && d.y >= surfaceY - 1.5) {
            const hitX = prevX + (d.x - prevX) * clamp((surfaceY - prevY) / Math.max(0.5, d.y - prevY), 0, 1);

            const effMass = d.fadeOut > 0 ? d.mass * Math.max(0.15, 1 - d.fadeOut) : d.mass;
            if (d.isHeavy && d.vy > 200 && effMass > 1.8) {
              this._depositSnow(ledge, hitX, effMass * 0.88, true);
              this._emitSnowParcel(
                hitX + (Math.random() - 0.5) * 6,
                surfaceY - 2.5,
                effMass * 0.12,
                d.vx * 0.22 + (Math.random() - 0.5) * 55,
                -46 - Math.random() * 40,
                0,
                0.03
              );
              this._spawnPuff(hitX, surfaceY - 1, d.vx * 0.22, -20, 2.8);
            } else {
              this._depositSnow(ledge, hitX, effMass, d.isHeavy);
            }

            this.snowDrops.splice(i, 1);
            caught = true;
            break;
          }
        }
        if (caught) continue;

        // 实体窗框侧壁阻挡：从窗顶左右边缘落下的雪块即使遇到侧风，也只会贴着窗口外边框顺势滑落，绝不吹进窗口内部！
        for (let k = 0; k < this.orderedWindows.length; k++) {
          const win = this.orderedWindows[k];
          if (d.y <= win.y + win.cornerRadius + 2 || d.y >= win.y + win.h) continue;
          if (prevX <= win.x && d.x > win.x - 1.5) {
            d.x = win.x - 2;
            if (d.vx > 0) d.vx = -6;
          } else if (prevX >= win.x + win.w && d.x < win.x + win.w + 1.5) {
            d.x = win.x + win.w + 2;
            if (d.vx < 0) d.vx = 6;
          }
        }
      }

      if (d.y > this.height + 30 || d.x < -120 || d.x > this.width + 120) {
        this.snowDrops.splice(i, 1);
      }
    }

    // 3. 松弛所有积雪高度场
    for (let k = 0; k < this.orderedWindows.length; k++) {
      const ledge = this.ledges.get(this.orderedWindows[k].id);
      if (ledge) {
        this._relaxLedge(ledge, true, k, dt);
      }
    }

    // 4. 更新雪堆上的彩蛋与手搓大雪人（手搓 bigSnowman 自带底座，即使周围积雪被滚光也稳稳矗立！）
    if (this.easterEggsEnabled && this.time >= this.nextPropCheckAt) {
      this.nextPropCheckAt = this.time + 55 + Math.random() * 45;
      this._trySpawnEasterEgg(false);
    }

    for (let pi = this.perchedProps.length - 1; pi >= 0; pi--) {
      const p = this.perchedProps[pi];
      const ledge = this.ledges.get(p.winId);
      if (!ledge || p.bin < 0 || p.bin >= ledge.bins) {
        this.perchedProps.splice(pi, 1);
        continue;
      }
      if (p.bin <= 4 || p.bin >= ledge.bins - 5) {
        const edgeDir = p.bin <= 4 ? -1 : 1;
        this._detachPropAt(pi, (p.vx || 0) * 0.7 + edgeDir * 55, -(p.hopVy || 18), edgeDir);
        continue;
      }
      // 真实物理逻辑：来客脚下是实体窗口顶沿本身，即使积雪完全融化或被扫净（renderH === 0），也稳稳站在窗框上，绝不凭空弹飞或反复坠落！
      p.grow = Math.min(1, p.grow + dt * 2.4);
      // 鸟类来客停驻片刻后自主展翅飞向其他窗口/Dock 不同位置停驻！
      if (p.kind === 'robin' || p.kind === 'swallow') {
        if (typeof p.flyTimer !== 'number') p.flyTimer = 5.5 + Math.random() * 6.5;
        p.flyTimer -= dt;
        const posBin = typeof p.posBin === 'number' ? p.posBin : p.bin;
        const bWx = ledge.x + posBin * BIN_PX;
        const bWy = ledge.y + ledge.archDrop[p.bin] - ledge.renderH[p.bin];
        const startledByCursor =
          this.cursor && Math.hypot(this.cursor.x - bWx, this.cursor.y - (bWy - 14)) < 46 && p.grow > 0.7;
        if (p.flyTimer <= 0 || startledByCursor) {
          if (typeof p.shooLimit !== 'number') p.shooLimit = 2 + Math.floor(Math.random() * 3);
          if (startledByCursor) p.startleCount = (p.startleCount || 0) + 1;
          const flyAway = startledByCursor && (p.startleCount || 0) >= p.shooLimit;
          const awayDir = this.cursor && this.cursor.x <= bWx ? 1 : -1;
          if (this._launchBirdFlight(p, ledge, bWx, bWy, flyAway, awayDir)) {
            this.perchedProps.splice(pi, 1);
            continue;
          }
          p.flyTimer = 4.0 + Math.random() * 4.0;
        }
      }
      const action = this._stepPerchedVisitor(p, ledge, dt);
      if (action && action.detachDir) {
        this._detachPropAt(pi, action.detachDir * 235, -245, action.detachDir, Boolean(action.fleeing));
      }
    }

    // 4.2 窗台来客微生态小互动（猫逗鸟起飞、松鼠嗅蘑菇、青蛙追萤火/碰风铃、肥啾绕雪人、同窗防重叠礼貌错身）
    this._stepVisitorEcosystem(dt);

    // 4.3 电台三轨声景联动实体元素（壁炉火星融雪 / 春日屋檐细雨 / 强风掀雪 / 八音盒音符与来客律动）
    this._stepRadioElements(dt);

    // 4.4 四季丝滑物理过渡（换季清风吹散旧季 + 扫净旧积层 + 来客优雅告别 + 新季随风飘入）
    this._stepSeasonTransition(dt);

    // 4.5 更新空中展翅跨窗飞行的鸟类来客（柔和抛物弧线振翅飞行 + 轻盈收翅降落 / 被赶走则飞出屏幕！）
    for (let bi = this.flyingBirds.length - 1; bi >= 0; bi--) {
      const fb = this.flyingBirds[bi];
      fb.t += dt / fb.duration;
      fb.phase += dt * 9.5;
      const targetLedge = fb.flyAway ? null : this.ledges.get(fb.targetWinId);
      if (targetLedge) {
        const tb = clamp(fb.targetBin, 5, targetLedge.bins - 6);
        fb.targetX = targetLedge.x + tb * BIN_PX;
        fb.targetY = targetLedge.y + targetLedge.archDrop[tb] - targetLedge.renderH[tb];
      }

      if (fb.t >= 1) {
        if (!fb.flyAway && targetLedge) {
          const tb = clamp(fb.targetBin, 5, targetLedge.bins - 6);
          this.perchedProps.push({
            kind: fb.kind,
            winId: targetLedge.id,
            bin: tb,
            posBin: tb,
            facing: fb.facing,
            state: 'idle',
            stateTimer: 1.5 + Math.random() * 2.0,
            flyTimer: 6.0 + Math.random() * 7.5,
            startleCount: fb.startleCount || 0,
            shooLimit: fb.shooLimit || 2 + Math.floor(Math.random() * 3),
            animPhase: fb.phase,
            hopY: 0,
            hopVy: 0,
            vx: 0,
            tiltVel: 0,
            scaleX: 1.1,
            scaleY: 0.9,
            grow: 1,
            tilt: 0,
          });
          this._spawnPuff(fb.targetX, fb.targetY - 2, fb.facing * 18, -12, 3.8, 0.3);
        }
        this.flyingBirds.splice(bi, 1);
        continue;
      }

      const u = fb.t;
      const easeU = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      const prevX = fb.x;
      const prevY = fb.y;
      fb.x = fb.startX + (fb.targetX - fb.startX) * easeU;
      fb.y = fb.startY + (fb.targetY - fb.startY) * easeU - Math.sin(u * Math.PI) * fb.arcHeight;
      const ddx = fb.x - prevX;
      const ddy = fb.y - prevY;
      fb.facing = fb.targetX >= fb.startX ? 1 : -1;
      fb.tilt = clamp((ddy / Math.max(0.5, Math.abs(ddx))) * 0.25 * fb.facing, -0.35, 0.35);
    }

    for (let fi = this.fallingProps.length - 1; fi >= 0; fi--) {
      const fp = this.fallingProps[fi];
      const prevX = fp.x;
      const prevY = fp.y;
      fp.age += dt;

      // 按物种区分真实空气动力学与空中姿态：
      // - 松鼠：大尾巴展开形成“绒尾降落伞”，下落更轻盈缓慢并自动回正；
      // - 三花猫：真实“空中翻正反射”，失衡 0.16s 后在半空灵巧翻正准备四脚缓冲着地；
      // - 小绿蛙：舒展抛物线跃落；摆件类：真实质心翻滚带空气阻尼。
      const isSquirrel = fp.kind === 'squirrel';
      const isCat = fp.kind === 'cat';
      const isFrog = fp.kind === 'frog';
      const isAnimal = isSquirrel || isCat || isFrog;

      const grav = isSquirrel ? 350 : isCat ? 560 : isFrog ? 590 : 650;
      const airDrag = isSquirrel ? 0.42 : 0.64;
      fp.vx *= Math.pow(airDrag, dt);
      fp.vy = Math.min(isSquirrel ? 225 : 740, fp.vy + grav * dt);
      fp.x += fp.vx * dt;
      fp.y += fp.vy * dt;

      if (isSquirrel) {
        const targetRot = clamp(fp.vx * 0.0022 + Math.sin(fp.age * 9) * 0.08, -0.32, 0.32);
        fp.rot += (targetRot - fp.rot) * Math.min(1, dt * 8.5);
        fp.rotSpeed *= Math.pow(0.15, dt);
      } else if (isCat) {
        if (fp.age < 0.16) {
          fp.rot += fp.rotSpeed * dt;
        } else {
          // 空中翻正反射：平滑把倾角拧回水平朝下着陆姿态
          const targetRot = clamp(fp.vx * 0.0014, -0.22, 0.22);
          fp.rot += (targetRot - fp.rot) * Math.min(1, dt * 11);
          fp.rotSpeed *= Math.pow(0.08, dt);
        }
      } else if (isFrog) {
        const targetRot = clamp((fp.vy * 0.0009) * (fp.facing || 1), -0.38, 0.38);
        fp.rot += (targetRot - fp.rot) * Math.min(1, dt * 7);
      } else {
        fp.rot += fp.rotSpeed * dt;
        fp.rotSpeed *= Math.pow(0.86, dt);
        if ((fp.kind === 'teacup' || fp.kind === 'lantern') && Math.random() < 4.5 * dt) {
          this._spawnPuff(fp.x, fp.y - 10, -fp.vx * 0.15, -18, 2.6, 0.35);
        }
      }

      // 速度驱动的自然拉伸/回弹形变（克制自然，告别僵硬贴图感）
      const stretchT = clamp(Math.max(0, fp.vy - 90) / 520, 0, 0.18);
      const targetSy = 1 + stretchT;
      const targetSx = 1 / Math.sqrt(targetSy);
      fp.scaleX = (fp.scaleX || 1) + (targetSx - (fp.scaleX || 1)) * Math.min(1, dt * 10);
      fp.scaleY = (fp.scaleY || 1) + (targetSy - (fp.scaleY || 1)) * Math.min(1, dt * 10);

      // 实体窗口竖直侧壁碰撞反弹（绝不穿模进窗口内部！主动逃离屏幕的小动物直接跃出画外不回头）
      if (!fp.fleeing) {
        for (let k = 0; k < this.orderedWindows.length; k++) {
          const win = this.orderedWindows[k];
          if (fp.y <= win.y + win.cornerRadius + 4 || fp.y >= win.y + win.h) continue;
          if (prevX <= win.x && fp.x + 8 > win.x) {
            fp.x = win.x - 8;
            fp.vx = -Math.max(24, Math.abs(fp.vx) * 0.48);
            fp.rotSpeed = -fp.rotSpeed * 0.6;
            this._spawnPuff(win.x, fp.y - 8, -22, -10, 2.8, 0.28);
          } else if (prevX >= win.x + win.w && fp.x - 8 < win.x + win.w) {
            fp.x = win.x + win.w + 8;
            fp.vx = Math.max(24, Math.abs(fp.vx) * 0.48);
            fp.rotSpeed = -fp.rotSpeed * 0.6;
            this._spawnPuff(win.x + win.w, fp.y - 8, 22, -10, 2.8, 0.28);
          }
        }
      }

      if (!fp.fleeing && fp.vy > 0 && fp.age > 0.09) {
        let landed = false;
        for (let k = 0; k < this.orderedWindows.length; k++) {
          const win = this.orderedWindows[k];
          const ledge = this.ledges.get(win.id);
          if (!ledge) continue;
          if (!ledge.isDock && ledge.y < this.menuBarBottom + 36) continue;
          if (fp.sourceWinId === ledge.id && fp.age < 0.34) continue;
          if (fp.x < ledge.x + 14 || fp.x > ledge.x + ledge.w - 14) continue;

          const bin = clamp(Math.round((fp.x - ledge.x) / BIN_PX), 3, ledge.bins - 4);
          if (!ledge.vis[bin]) continue;

          const surfaceY = ledge.y + ledge.archDrop[bin] - ledge.renderH[bin];
          if (prevY <= surfaceY + 10 && fp.y >= surfaceY - 3) {
            const impactV = clamp(fp.vy, 110, 680);
            const impactT = clamp((impactV - 110) / 440, 0, 1);
            const inSnow = ledge.heights[bin] >= 4.0;
            const moveDir = fp.vx >= 0 ? 1 : -1;

            // 1. 硬质摆件落到裸窗沿/Dock 上且冲击较大：先来一次真实清脆的「微弹跳 + 翻滚缓冲」，第二次落地才稳住！
            if (!inSnow && !isAnimal && fp.kind !== 'snowman' && (fp.bounces || 0) === 0 && impactV > 185) {
              fp.y = surfaceY - 2;
              fp.vy = -impactV * 0.29;
              fp.vx *= 0.66;
              fp.rotSpeed = moveDir * (2.6 + impactT * 3.8);
              fp.bounces = 1;
              fp.scaleX = 1.26;
              fp.scaleY = 0.74;
              this._spawnPuff(fp.x - 6, surfaceY - 1, -42 - impactT * 30, -18, 3.2, 0.34);
              this._spawnPuff(fp.x + 6, surfaceY - 1, 42 + impactT * 30, -18, 3.2, 0.34);
              landed = true;
              break;
            }

            // 2. 砸进厚积雪/花瓣/落叶：真实压出凹坑 + 两侧挤起雪唇 + 双向飞溅碎雪块与软雾！
            if (inSnow) {
              const craterDepth = Math.min(ledge.heights[bin] * 0.52, 2.5 + impactT * 5.2);
              for (let off = -3; off <= 3; off++) {
                const nb = clamp(bin + off, 2, ledge.bins - 3);
                if (!ledge.vis[nb]) continue;
                const falloff = Math.cos((off / 3.6) * Math.PI * 0.5);
                ledge.heights[nb] = Math.max(0, ledge.heights[nb] - craterDepth * falloff * 0.65);
              }
              // 两侧挤起微雪唇
              const lipL = clamp(bin - 4, 2, ledge.bins - 3);
              const lipR = clamp(bin + 4, 2, ledge.bins - 3);
              if (ledge.vis[lipL]) ledge.heights[lipL] += craterDepth * 0.42;
              if (ledge.vis[lipR]) ledge.heights[lipR] += craterDepth * 0.42;
              ledge.urgentDirty = true;

              const sprayN = Math.round(3 + impactT * 4);
              for (let s = 0; s < sprayN; s++) {
                const side = s % 2 === 0 ? -1 : 1;
                this._emitSnowParcel(
                  fp.x + side * (4 + Math.random() * 6),
                  surfaceY - 2,
                  0.65 + impactT * 0.85,
                  side * (38 + Math.random() * 68 * (0.6 + impactT)) + fp.vx * 0.25,
                  -(52 + Math.random() * 75 * (0.5 + impactT)),
                  0,
                  0.04
                );
              }
              for (let pIdx = 0; pIdx < 4; pIdx++) {
                const side = pIdx % 2 === 0 ? -1 : 1;
                this._spawnPuff(
                  fp.x + side * (5 + pIdx * 2),
                  surfaceY - 2,
                  side * (35 + impactT * 45),
                  -22 - impactT * 24,
                  3.8 + impactT * 1.6,
                  0.45
                );
              }
            } else {
              // 裸窗沿/Dock 落地微尘冲击波
              this._spawnPuff(fp.x - 5, surfaceY - 1, -38 - impactT * 32, -14, 3.0 + impactT, 0.34);
              this._spawnPuff(fp.x + 5, surfaceY - 1, 38 + impactT * 32, -14, 3.0 + impactT, 0.34);
            }

            // 3. 落地回弹与惯性收尾（雪人高空摔扁重聚 / 松鼠落地弹跳 / 猫蛙四脚屈膝缓冲 / 摆件不倒翁摇摆）
            let landGrow = 1;
            let landHopVy = 0;
            let landVx = fp.vx * (inSnow ? 0.32 : 0.62);
            let landTiltVel = moveDir * (3.8 + impactT * 5.2);
            let landSx = 1.22 + impactT * 0.16;
            let landSy = 0.78 - impactT * 0.14;

            if (fp.kind === 'snowman' && !inSnow && impactV > 250) {
              // 小雪人硬着陆：溅出一圈雪团后从矮胖雪团重新“嘭”地弹立起来！
              landGrow = 0.46;
              landTiltVel = moveDir * 7.2;
              for (let s = 0; s < 5; s++) {
                const side = s % 2 === 0 ? -1 : 1;
                this._emitSnowParcel(fp.x, surfaceY - 3, 0.9, side * (45 + Math.random() * 55), -65 - Math.random() * 55, 0, 0.04);
              }
            } else if (isSquirrel) {
              landHopVy = inSnow ? 42 : 76;
              landVx = fp.vx * 0.72 + moveDir * 24;
              landTiltVel = moveDir * 2.2;
            } else if (isCat || isFrog) {
              landSx = 1.28 + impactT * 0.12;
              landSy = 0.72 - impactT * 0.1;
              landTiltVel = moveDir * 1.8;
            }

            this.perchedProps.push({
              kind: fp.kind,
              winId: ledge.id,
              bin,
              posBin: bin,
              facing: fp.facing || moveDir,
              state: isSquirrel ? 'move' : 'idle',
              stateTimer: isSquirrel ? 0.65 : 1.4 + Math.random() * 1.8,
              animPhase: Math.random() * Math.PI * 2,
              hopY: landHopVy > 0 ? 1 : 0,
              hopVy: landHopVy,
              vx: landVx,
              tiltVel: landTiltVel,
              scaleX: landSx,
              scaleY: landSy,
              grow: landGrow,
              tilt: clamp(fp.rot * 0.25 + moveDir * 0.12, -0.32, 0.32),
            });
            this.fallingProps.splice(fi, 1);
            landed = true;
            break;
          }
        }
        if (landed) continue;
      }

      if (fp.y > this.height + 50) {
        this.fallingProps.splice(fi, 1);
      }
    }

    // 5. 更新窗顶 3D 滚动大雪球（滚雪吸雪变大 + 双球碰撞/大球停驻堆成礼帽真雪人 + 仅从窗口左右边缘滚落！）
    this._stepSnowballs(dt);

    // 6. 四季专属交互场步进（夏夜提灯暖晕 / 春樱旋风卷瓣 / 秋日疾风流带）
    if (this.season === 'summer' && this.cursor) {
      this.summerLanternPower = Math.min(1, this.summerLanternPower + dt * 1.15);
    } else {
      this.summerLanternPower = Math.max(0, this.summerLanternPower - dt * 2.5);
    }

    for (let vi = this.sakuraVortices.length - 1; vi >= 0; vi--) {
      const v = this.sakuraVortices[vi];
      v.age += dt;
      v.vx *= Math.pow(0.45, dt);
      v.x += (v.vx + Math.sin(this.time * 1.8 + vi) * 18) * dt;
      v.y += v.vy * dt;
      if (v.age >= v.maxLife) {
        this.sakuraVortices.splice(vi, 1);
        continue;
      }
      const strength = Math.sin((v.age / v.maxLife) * Math.PI);
      const affectR = v.radius * 1.55;
      // 吸卷附近空中的樱花瓣进入螺旋上升漩涡
      for (let i = 0; i < this.snowDrops.length; i++) {
        const d = this.snowDrops[i];
        const ddx = v.x - d.x;
        const ddy = v.y - d.y;
        const dist = Math.hypot(ddx, ddy);
        if (dist > 4 && dist < affectR) {
          const f = (1 - dist / affectR) * strength * 420 * dt;
          const nx = ddx / dist;
          const ny = ddy / dist;
          d.vx += (nx * 0.55 - ny * v.spinDir * 1.15) * f;
          d.vy += (ny * 0.55 + nx * v.spinDir * 0.85) * f - 48 * strength * dt;
        }
      }
      for (let i = 0; i < this.flakes.length; i++) {
        const fl = this.flakes[i];
        const ddx = v.x - fl.x;
        const ddy = v.y - fl.y;
        const dist = Math.hypot(ddx, ddy);
        if (dist > 6 && dist < affectR) {
          const f = (1 - dist / affectR) * strength * 140 * dt;
          fl.x += (-ddy / dist) * v.spinDir * f * 0.04;
          fl.y -= 28 * strength * dt;
        }
      }
    }

    for (let gi = this.autumnGusts.length - 1; gi >= 0; gi--) {
      const g = this.autumnGusts[gi];
      g.age += dt;
      g.vy += g.curve * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.trail.push({ x: g.x, y: g.y });
      if (g.trail.length > 18) g.trail.shift();
      if (g.age >= g.maxLife) {
        this.autumnGusts.splice(gi, 1);
        continue;
      }
      const strength = Math.sin((g.age / g.maxLife) * Math.PI);
      for (let i = 0; i < this.snowDrops.length; i++) {
        const d = this.snowDrops[i];
        const dist = Math.hypot(d.x - g.x, d.y - g.y);
        if (dist < 110) {
          const f = (1 - dist / 110) * strength * 3.2 * dt;
          d.vx += (g.vx * 0.72 - d.vx) * f;
          d.vy += (g.vy * 0.65 - 24 - d.vy) * f;
          d.rotSpeed += Math.sign(g.vx) * 2.5 * dt;
        }
      }
    }

    // 7. 轻雪粉尾迹雾 & 沉浸式「窗边小憩」20秒慢雪幕步进
    if (this.breakBanner) {
      this.breakBanner.age += dt;
      const ef = this.breakBanner.extraFlakes || [];
      const summerCue = this.season === 'summer';
      for (let i = 0; i < ef.length; i++) {
        const f = ef[i];
        f.phase += f.freq * dt;
        if (summerCue) {
          // 夏夜小憩：72 只萤火虫轻柔向上和四面漂浮盘旋，绝不往下掉
          f.x += (f.vx + Math.sin(f.phase) * f.sway * 1.2) * dt;
          f.y += (-f.vy * 0.42 + Math.cos(f.phase * 0.8) * 20) * dt;
          if (f.y < -20) {
            f.y = this.height + 16;
            f.x = Math.random() * this.width;
          }
        } else {
          f.x += (f.vx + Math.sin(f.phase) * f.sway) * dt;
          f.y += f.vy * dt;
          if (f.y > this.height + 24) {
            f.y = -18 - Math.random() * 40;
            f.x = Math.random() * this.width;
          }
        }
        if (f.x < -30) f.x = this.width + 20;
        if (f.x > this.width + 30) f.x = -20;
      }
      if (this.breakBanner.age >= this.breakBanner.duration) {
        this.breakBanner = null;
      }
    }
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.life += dt;
      p.vx *= Math.pow(0.14, dt);
      p.vy += 90 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life >= p.maxLife) {
        this.puffs.splice(i, 1);
      }
    }
  }

  /**
   * 坠落雪球砸中下层窗口或底部 Dock：真实非弹性「啪嚓」摔碎成一座饱满凹凸的厚雪堆 + 四散碎雪块与贴地雪雾（0 弹性回弹！）
   */
  _shatterSnowballIntoLedge(ledge, hitX, surfaceY, fb, orderIdx = 0) {
    const { heights, fresh, packed, capProfile, capTaper, vis, bins } = ledge;
    const ceilingCap = this._ledgeHeadroom(ledge);
    const isMenuConstrained = ceilingCap <= 16;

    const hitBin = clamp(Math.round((hitX - ledge.x) / BIN_PX), 2, bins - 3);
    const spanBins = clamp(Math.round((fb.radius * 1.65) / BIN_PX), 5, 22);

    const pileMass = fb.mass * 0.86;
    const scatterMass = clamp(fb.mass * 0.14, 1.8, 72);

    // 1. 计算凹凸错落的真实碎雪堆分布权重，将球体雪量堆成厚实雪包
    const indices = [];
    const weights = [];
    let weightSum = 0;
    for (let off = -spanBins; off <= spanBins; off++) {
      const idx = hitBin + off;
      if (idx <= 1 || idx >= bins - 2 || !vis[idx] || capTaper[idx] <= 0.08) continue;
      const u = off / (spanBins + 0.8);
      const dome = Math.pow(Math.max(0, Math.cos(u * Math.PI * 0.5)), 1.35);
      const lump = 0.86 + 0.22 * Math.cos(off * 0.85 + fb.rot) + 0.12 * Math.sin(off * 1.7);
      const w = dome * lump;
      if (w > 0.01) {
        indices.push(idx);
        weights.push(w);
        weightSum += w;
      }
    }

    let leftoverMass = pileMass;
    if (weightSum > 0.001) {
      for (let m = 0; m < indices.length; m++) {
        const idx = indices[m];
        const taper = capTaper[idx];
        const allowedTop = isMenuConstrained
          ? Math.min(23, Math.max(ceilingCap + 12.5, ledge.y - 3))
          : Math.min(MAX_SNOW_HEIGHT, Math.max(capProfile[idx], ceilingCap * 0.96));
        const localMax =
          taper < 0.999 ? Math.min(18.5 + taper * 12.0, allowedTop) * taper : allowedTop;

        const want = pileMass * (weights[m] / weightSum);
        const add = Math.min(Math.max(0, localMax - heights[idx]), want);
        if (add > 0.001) {
          heights[idx] += add;
          fresh[idx] = 0;
          packed[idx] = Math.max(packed[idx], 0.88);
          leftoverMass -= add;
        }
      }
      ledge.urgentDirty = true;
    }

    // 若砸在窗角边缘附近导致局部堆满，多余碎雪顺势向两侧摊开或从窗角滑落
    if (leftoverMass > 0.35) {
      this._pushLateralSnowWave(ledge, Math.max(2, hitBin - spanBins), -1, leftoverMass * 0.5, -65, 18, orderIdx, false);
      this._pushLateralSnowWave(ledge, Math.min(bins - 3, hitBin + spanBins), 1, leftoverMass * 0.5, 65, 18, orderIdx, false);
    }

    // 2. 飞溅四散的碎雪团块（数量与散落体积严格随雪球大小递增：小球 4 粒微溅，巨球 16~18 簇雪块崩散）
    const chunkCount = clamp(Math.round(3 + Math.sqrt(scatterMass) * 1.3), 4, 18);
    const perChunk = scatterMass / chunkCount;
    for (let c = 0; c < chunkCount; c++) {
      const side = c % 2 === 0 ? -1 : 1;
      const spread = 0.35 + (c / chunkCount) * 0.85;
      const ox = hitX + side * (Math.random() * fb.radius * 0.7);
      const oy = surfaceY - 2.5 - Math.random() * 4;
      const cvx = fb.vx * 0.3 + side * (32 + Math.random() * 96) * spread;
      const cvy = -(22 + Math.random() * 58);
      this._emitSnowParcel(ox, oy, perChunk * (0.75 + Math.random() * 0.5), cvx, cvy, 0, 0.02);
    }

    // 3. 贴着窗沿向两侧扑开的沉闷雪粉雾
    for (let p = -2; p <= 2; p++) {
      if (p === 0) continue;
      this._spawnPuff(
        hitX + p * fb.radius * 0.35,
        surfaceY - 2,
        p * (26 + Math.random() * 20) + fb.vx * 0.18,
        -10 - Math.random() * 14,
        clamp(2.6 + fb.radius * 0.08, 2.8, 5.2)
      );
    }
  }

  _stepSnowballs(dt) {
    const preset = INTENSITY_PRESETS[this.intensity];
    for (let i = this.snowballs.length - 1; i >= 0; i--) {
      const sb = this.snowballs[i];
      const ledge = this.ledges.get(sb.winId);
      if (!ledge) {
        this.snowballs.splice(i, 1);
        continue;
      }

      // 天空持续飘雪落在雪球顶上让它缓慢长胖
      sb.mass = Math.min(4800, sb.mass + preset.deposit * 0.35 * dt);
      const targetR = this._snowballRadiusForMass(sb.mass);
      sb.radius += (targetR - sb.radius) * Math.min(1, dt * 11);

      const prevSbX = sb.x;
      const cBin = clamp(Math.round((sb.x - ledge.x) / BIN_PX), 1, ledge.bins - 2);
      const slope =
        (ledge.archDrop[Math.min(ledge.bins - 1, cBin + 2)] - ledge.archDrop[Math.max(0, cBin - 2)]) /
        (4 * BIN_PX);
      sb.vx += slope * 620 * dt;

      sb.vx *= Math.pow(0.32, dt);
      sb.x += sb.vx * dt;
      sb.rot += (sb.vx * dt) / Math.max(6.5, sb.radius);

      // L 型前窗侧壁阻挡：真实雪团撞上竖直窗框直接闷停（0 弹性反弹！）
      const nextBin = clamp(Math.round((sb.x - ledge.x) / BIN_PX), 0, ledge.bins - 1);
      if (nextBin > 3 && nextBin < ledge.bins - 4 && !ledge.vis[nextBin]) {
        sb.x = prevSbX;
        sb.vx = 0;
      }

      // 滚动途中用圆弧底面自然卷起沿途积雪：78% 粘上球身越滚越大，22% 在球前拱起生动卷雪浪，同时扬起细碎冰晶！
      const speedAbs = Math.abs(sb.vx);
      if (speedAbs > 3.5) {
        const rollDir = sb.vx >= 0 ? 1 : -1;
        const footBins = clamp(Math.round((sb.radius * 0.64) / BIN_PX), 2, 14);
        const speedFactor = clamp(speedAbs / 95, 0.14, 1.45);
        let eaten = 0;

        for (let off = -footBins; off <= footBins; off++) {
          const idx = clamp(cBin + off, 1, ledge.bins - 2);
          if (!ledge.vis[idx] || ledge.heights[idx] < 0.35) continue;
          const bell = Math.cos((off / (footBins + 1)) * Math.PI * 0.5);
          const take = Math.min(
            ledge.heights[idx],
            (ledge.heights[idx] * 0.28 + 7.5) * bell * speedFactor * dt * 3.6
          );
          ledge.heights[idx] -= take;
          ledge.fresh[idx] = Math.min(ledge.fresh[idx], ledge.heights[idx]);
          eaten += take;
        }

        if (eaten > 0.015) {
          const bowWave = eaten * 0.22;
          const absorb = eaten - bowWave;
          const bowBin = clamp(cBin + rollDir * (footBins + 1), 2, ledge.bins - 3);
          if (ledge.vis[bowBin]) {
            this._pushLateralSnowWave(ledge, bowBin, rollDir, bowWave, sb.vx, 0, 0, false);
          }

          sb.mass = Math.min(4800, sb.mass + absorb * 1.28);
          const invWeight = 1 / (1 + sb.radius * 0.06);
          // 滚进厚雪堆时带来真实的绵软吃雪减速阻尼
          sb.vx /= 1 + eaten * 0.018 * invWeight;
          ledge.urgentDirty = true;

          const gy = ledge.y + ledge.archDrop[cBin] - ledge.heights[cBin] * 0.3;
          if (speedAbs > 45 && eaten > 0.22 && Math.random() < 0.5) {
            this._spawnPuff(sb.x + rollDir * sb.radius * 0.72, gy - 2, rollDir * 34, -20, 2.7);
          }
          if (speedAbs > 95 && eaten > 0.45 && cBin > 6 && cBin < ledge.bins - 7 && Math.random() < 0.42) {
            this._emitSnowParcel(
              sb.x - rollDir * sb.radius * 0.55,
              gy - sb.radius * 0.85,
              Math.min(0.85, eaten * 0.2),
              -rollDir * (18 + Math.random() * 35),
              -(58 + Math.random() * 52),
              0,
              0.02
            );
          }
        }
      }

      // 只要雪球滚到窗口/Dock 顶部的左边缘或右边缘，顺着圆角弧线自然翻滚坠落！
      if (sb.x <= ledge.x + 2 || sb.x >= ledge.x + ledge.w - 2) {
        const edgeDir = sb.x <= ledge.x + 2 ? -1 : 1;
        const edgeBin = edgeDir < 0 ? 0 : ledge.bins - 1;
        const groundY = ledge.y + ledge.archDrop[edgeBin];
        const startX = edgeDir > 0 ? ledge.x + ledge.w + 2 : ledge.x - 2;
        const startY = groundY + 2.2 - sb.radius;

        this.snowballs.splice(i, 1);
        this.fallingSnowballs.push({
          x: startX,
          y: startY,
          vx: edgeDir * Math.max(26, Math.abs(sb.vx) * 0.85),
          vy: Math.max(16, Math.abs(sb.vx) * 0.16),
          radius: sb.radius,
          mass: sb.mass,
          rot: sb.rot,
          rotSpeed: edgeDir * clamp(Math.abs(sb.vx) / Math.max(8, sb.radius), 1.8, 7.5),
          age: 0,
          ignoreWinId: ledge.id,
          sourceY: ledge.y,
        });
        this._spawnPuff(startX, groundY, edgeDir * 28, -10, 3.0);
        continue;
      }

      // 滚动中的雪球撞到同窗来客：动物受惊让开小跳，摆件被顺势推滑摇晃（绝不穿模！）
      if (speedAbs > 18) {
        for (let pi = 0; pi < this.perchedProps.length; pi++) {
          const p = this.perchedProps[pi];
          if (p.winId !== sb.winId) continue;
          const px = ledge.x + (typeof p.posBin === 'number' ? p.posBin : p.bin) * BIN_PX;
          if (Math.abs(px - sb.x) < sb.radius + 13) {
            const pushDir = sb.vx >= 0 ? 1 : -1;
            p.vx = (p.vx || 0) + pushDir * clamp(speedAbs * 0.72, 45, 220);
            p.tiltVel = (p.tiltVel || 0) + pushDir * 3.8;
            if ((p.hopY || 0) <= 0.5 && (p.kind === 'squirrel' || p.kind === 'robin' || p.kind === 'swallow' || p.kind === 'frog' || p.kind === 'cat')) {
              p.facing = pushDir;
              p.state = 'move';
              p.hopVy = 110;
            }
          }
        }
      }

      // 同一窗口上两颗雪球相撞 -> 非弹性闷声揉合成一颗更大的雪球
      for (let j = i - 1; j >= 0; j--) {
        const other = this.snowballs[j];
        if (other.winId !== sb.winId) continue;
        if (Math.abs(other.x - sb.x) <= (other.radius + sb.radius) * 0.86) {
          const totalM = Math.min(4800, other.mass + sb.mass);
          other.vx = ((other.mass * other.vx + sb.mass * sb.vx) / Math.max(1, other.mass + sb.mass)) * 0.75;
          other.x = (other.x * other.mass + sb.x * sb.mass) / Math.max(1, other.mass + sb.mass);
          other.mass = totalM;
          this._spawnPuff(other.x, ledge.y - other.radius, 0, -20, 3.2);
          this.snowballs.splice(i, 1);
          break;
        }
      }
    }

    // 更新从窗口边缘坠落的雪球：砸中下层窗口或底部 Dock 时立即「啪嚓」摔碎成厚实雪堆与飞散雪屑！
    for (let i = this.fallingSnowballs.length - 1; i >= 0; i--) {
      const fb = this.fallingSnowballs[i];
      const prevX = fb.x;
      const prevY = fb.y;
      fb.age += dt;
      fb.vx *= Math.pow(0.68, dt);
      fb.vy += 680 * dt;
      fb.x += fb.vx * dt;
      fb.y += fb.vy * dt;
      fb.rot += fb.rotSpeed * dt;

      if (fb.vy > 0) {
        let hit = false;
        for (let k = 0; k < this.orderedWindows.length; k++) {
          const win = this.orderedWindows[k];
          if (fb.ignoreWinId && win.id === fb.ignoreWinId) continue;
          const ledge = this.ledges.get(win.id);
          if (!ledge) continue;
          if (fb.x < ledge.x + ledge.outerCut || fb.x > ledge.x + ledge.w - ledge.outerCut) continue;

          const bin = clamp(Math.round((fb.x - ledge.x) / BIN_PX), 1, ledge.bins - 2);
          if (!ledge.vis[bin]) continue;

          const shoulderY = ledge.y + ledge.archDrop[bin];
          const surfaceY = shoulderY - ledge.renderH[bin];
          if (prevY - fb.radius * 0.3 <= shoulderY + 6 && fb.y + fb.radius * 0.72 >= surfaceY - 2) {
            const hitX = clamp(fb.x, ledge.x + 6, ledge.x + ledge.w - 6);
            this._shatterSnowballIntoLedge(ledge, hitX, surfaceY, fb, k);
            this.fallingSnowballs.splice(i, 1);
            hit = true;
            break;
          }
        }
        if (hit) continue;

        // 实体窗框侧壁擦碰（无弹性滑落，不穿进窗口内部）
        for (let k = 0; k < this.orderedWindows.length; k++) {
          const win = this.orderedWindows[k];
          if (fb.y <= win.y + win.cornerRadius + 2 || fb.y >= win.y + win.h) continue;
          if (prevX <= win.x && fb.x + fb.radius * 0.4 > win.x) {
            fb.x = win.x - fb.radius * 0.4;
            if (fb.vx > 0) fb.vx = -4;
          } else if (prevX >= win.x + win.w && fb.x - fb.radius * 0.4 < win.x + win.w) {
            fb.x = win.x + win.w + fb.radius * 0.4;
            if (fb.vx < 0) fb.vx = 4;
          }
        }
      }

      if (fb.y - fb.radius > this.height + 40 || fb.x < -160 || fb.x > this.width + 160) {
        this.fallingSnowballs.splice(i, 1);
      }
    }
  }

  render() {
    if (this.isEffectivelyPaused) return;
    this._rebakeBudgetUsed = false;
    this._urgentBakesThisFrame = 0;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    const wins = this.orderedWindows;
    const activeAppWin = this._getActiveAppWindow();
    let dockWin = null;
    for (let i = 0; i < wins.length; i++) {
      if (wins[i].isDock) {
        dockWin = wins[i];
        break;
      }
    }
    this._frameDockWin = dockWin;
    this._frameBreakCue = this._getBreakCueStrength();
    // 录屏/高负载自适应：当帧耗时持续偏高（>22ms）时对远景微尘抽帧步进，优先保住前景与拖窗 60fps 丝滑
    const farStep = this._avgFrameMs > 23 ? 2 : 1;
    const { diamondSpeck, dendriteFrames, plateFrames, flocFrames, chunkFrames } = this.bank;

    // 1. 远景微粒（最大化窗口时同样在左右极窄边缘柔和飘入）
    const { sakuraFrames, fireflyFrames, autumnFrames } = this.bank;
    const farSprite =
      this.season === 'spring'
        ? sakuraFrames[0]
        : this.season === 'summer'
          ? fireflyFrames[0]
          : this.season === 'autumn'
            ? autumnFrames[0]
            : diamondSpeck;
    for (let i = 0; i < this.flakes.length; i += farStep) {
      const f = this.flakes[i];
      if (f.depth >= 0.42) continue;
      let visAlpha = 1;
      for (let wIdx = 0; wIdx < wins.length; wIdx++) {
        const w = wins[wIdx];
        if (f.x < w.x || f.x > w.x + w.w || f.y < w.y || f.y > w.y + w.h) continue;
        if (pointInRoundedRect(f.x, f.y, w.x, w.y, w.w, w.h, w.cornerRadius)) {
          visAlpha = w === activeAppWin ? this._activeShieldVisibility(f.x, f.y, activeAppWin) * 0.75 : 0;
          break;
        }
      }
      if (visAlpha <= 0.015) continue;
      const r = f.radius * (this.season === 'winter' ? 1.7 : 1.9);
      ctx.globalAlpha = f.alpha * visAlpha;
      ctx.drawImage(farSprite, f.x - r, f.y - r, r * 2, r * 2);
    }

    // 2. 非活动背景窗口顶沿立体真雪层 + 背景窗彩蛋与滚动雪球
    const qWaveX = this.typingQuiver > 0 ? Math.sin(this.time * 60) * this.typingQuiver : 0;
    const qWaveY = this.typingQuiver > 0 ? -Math.abs(Math.sin(this.time * 46)) * this.typingQuiver : 0;

    ctx.globalAlpha = 1;
    for (let k = wins.length - 1; k >= 0; k--) {
      const w = wins[k];
      if (w === activeAppWin || w.isDock) continue;
      const ledge = this.ledges.get(w.id);
      if (ledge) {
        this._drawTexturedLedgeSnow(ctx, ledge, qWaveX * 0.8, qWaveY * 1.2, false);
        this._drawWindowPerchedProps(ctx, ledge);
        this._drawWindowSnowballs(ctx, ledge);
      }
    }

    // 3. 中近景多形态四季飘落物（冬雪冰晶 / 春樱花瓣 / 夏夜萤火 / 秋日金红落叶）
    const isSummer = this.season === 'summer';
    const isLeafSeason = this.season === 'spring' || this.season === 'autumn';
    const dpr = this.dpr;
    for (let i = 0; i < this.flakes.length; i++) {
      const f = this.flakes[i];
      if (f.depth < 0.42) continue;

      const visAlpha = this._activeShieldVisibility(f.x, f.y, activeAppWin);
      if (visAlpha <= 0.015) continue;

      const frame = Math.abs(f.flutterPhase | 0);
      let img;
      let r = f.radius * 1.68;
      let alpha = f.alpha * visAlpha;

      if (isLeafSeason) {
        img = this.season === 'spring' ? sakuraFrames[frame % 3] : autumnFrames[frame % 3];
        r = f.radius * (this.season === 'spring' ? 2.1 : 2.3);
        const flipY = 0.54 + 0.46 * Math.abs(Math.cos(f.swingPhase * 1.25));
        const tiltRot = Math.sin(f.swingPhase * 0.85) * 0.95 + (f.gustVx || 0) * 0.004;
        const c = Math.cos(tiltRot) * dpr;
        const s = Math.sin(tiltRot) * dpr;
        ctx.globalAlpha = alpha;
        ctx.setTransform(c, s, -s * flipY, c * flipY, f.x * dpr, f.y * dpr);
        ctx.drawImage(img, -r, -r, r * 2, r * 2);
        continue;
      } else if (isSummer) {
        img = fireflyFrames[frame % 3];
        r = f.radius * 2.25;
        alpha *= 0.45 + 0.55 * Math.abs(Math.sin(this.time * 2.4 + f.swingPhase * 2));
      } else {
        if (f.kind === 1) {
          img = flocFrames[frame % 3];
        } else if (f.kind === 2) {
          img = dendriteFrames[frame % 3];
        } else if (f.kind === 3) {
          img = plateFrames[frame & 1];
        } else {
          img = diamondSpeck;
        }
      }

      ctx.globalAlpha = alpha;
      ctx.drawImage(img, f.x - r, f.y - r, r * 2, r * 2);
    }
    if (isLeafSeason) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // 4. 活动窗口顶沿积雪 + 底部 Dock 玻璃托盘积雪 + 各自的雪球与雪人
    ctx.globalAlpha = 1;
    if (activeAppWin) {
      const activeLedge = this.ledges.get(activeAppWin.id);
      if (activeLedge) {
        this._drawTexturedLedgeSnow(ctx, activeLedge, qWaveX * 1.45, qWaveY * 2.1, true);
        // 活动窗口打字微光呼吸脉动：仅沿顶沿 1.5px 掠过一缕极克制的季节光泽，绝不遮挡正文！
        if (this.typingRimPulse > 0.015) {
          const rimX = activeLedge.x + activeLedge.cornerRadius;
          const rimW = Math.max(20, activeLedge.w - activeLedge.cornerRadius * 2);
          const rimGrad = ctx.createLinearGradient(rimX, 0, rimX + rimW, 0);
          const rimRgb =
            this.season === 'spring'
              ? '255, 206, 224'
              : this.season === 'summer'
                ? '216, 255, 164'
                : this.season === 'autumn'
                  ? '255, 206, 138'
                  : '220, 238, 255';
          const rimA = this.typingRimPulse * 0.42;
          rimGrad.addColorStop(0, `rgba(${rimRgb}, 0)`);
          rimGrad.addColorStop(0.5, `rgba(${rimRgb}, ${rimA.toFixed(3)})`);
          rimGrad.addColorStop(1, `rgba(${rimRgb}, 0)`);
          ctx.fillStyle = rimGrad;
          ctx.fillRect(rimX, activeLedge.y - 0.5, rimW, 1.6);
        }
        this._drawWindowPerchedProps(ctx, activeLedge);
        this._drawWindowSnowballs(ctx, activeLedge);
      }
    }
    for (let k = 0; k < wins.length; k++) {
      if (wins[k].isDock) {
        const dockLedge = this.ledges.get(wins[k].id);
        if (dockLedge) {
          this._drawTexturedLedgeSnow(ctx, dockLedge, qWaveX * 1.15, qWaveY * 1.8);
          this._drawDockRadioElement(ctx, dockLedge);
          this._drawWindowPerchedProps(ctx, dockLedge);
          this._drawWindowSnowballs(ctx, dockLedge);
        }
      }
    }

    // 5. 空中翻滚的彩蛋、展翅跨窗飞翔的小鸟、滚落大雪球、立体碎雪块与尾迹微晶雾
    this._drawFallingProps(ctx);
    this._drawFlyingBirds(ctx);
    this._drawFallingSnowballs(ctx);

    for (let i = 0; i < this.snowDrops.length; i++) {
      const d = this.snowDrops[i];
      const fadeMul = d.fadeOut > 0 ? Math.max(0, 1 - d.fadeOut) : 1;
      if (fadeMul <= 0.015) continue;
      if (
        !d.isInteractive &&
        activeAppWin &&
        d.y > activeAppWin.y + activeAppWin.cornerRadius + 4 &&
        this._activeShieldVisibility(d.x, d.y, activeAppWin) <= 0.01
      ) {
        continue;
      }
      if (isLeafSeason) {
        const frames = this.season === 'spring' ? sakuraFrames : autumnFrames;
        const r = d.radius * (this.season === 'spring' ? 2.25 : 2.45);
        const flipY = 0.52 + 0.48 * Math.abs(Math.cos(d.flutterPhase * 1.15));
        const rot = d.rot || 0;
        const c = Math.cos(rot) * dpr;
        const s = Math.sin(rot) * dpr;
        ctx.globalAlpha = 0.94 * fadeMul;
        ctx.setTransform(c, s, -s * flipY, c * flipY, d.x * dpr, d.y * dpr);
        ctx.drawImage(frames[d.variant % 3], -r, -r, r * 2, r * 2);
      } else if (isSummer) {
        const r = d.radius * 2.1;
        ctx.globalAlpha = 0.88 * fadeMul;
        ctx.drawImage(fireflyFrames[d.variant % 3], d.x - r, d.y - r, r * 2, r * 2);
      } else if (d.isHeavy) {
        const r = d.radius * 1.72;
        ctx.globalAlpha = 0.94 * fadeMul;
        ctx.drawImage(chunkFrames[d.variant % chunkFrames.length], d.x - r, d.y - r, r * 2, r * 2);
      } else {
        const r = d.radius * 1.65;
        ctx.globalAlpha = 0.86 * fadeMul;
        ctx.drawImage(diamondSpeck, d.x - r, d.y - r, r * 2, r * 2);
      }
    }
    if (isLeafSeason && this.snowDrops.length > 0) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    const mistSprite =
      this.season === 'spring'
        ? this.bank.springMist
        : this.season === 'summer'
          ? this.bank.summerMist
          : this.season === 'autumn'
            ? this.bank.autumnMist
            : this.bank.powderMist;
    for (let i = 0; i < this.puffs.length; i++) {
      const p = this.puffs[i];
      const t = p.life / p.maxLife;
      const r = p.size * (1 + t * 1.85);
      ctx.globalAlpha = Math.pow(1 - t, 1.55) * 0.58;
      ctx.drawImage(mistSprite, p.x - r, p.y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    this._drawSeasonTransition(ctx);

    // 5.5 夏夜提灯微光晕 & 电台声景实体元素（壁炉上升暖火星 / 春日斜雨丝 / 八音盒飘浮微光音符）
    this._drawRadioElements(ctx);

    if (this.season === 'summer' && this.cursor && this.summerLanternPower > 0.04) {
      const lp = this.summerLanternPower;
      const pulse = 0.92 + 0.08 * Math.sin(this.time * 3.2);
      const r = 42 * lp * pulse;
      const grad = ctx.createRadialGradient(this.cursor.x, this.cursor.y, 2, this.cursor.x, this.cursor.y, r);
      grad.addColorStop(0, `rgba(255, 248, 178, ${0.24 * lp})`);
      grad.addColorStop(0.55, `rgba(190, 250, 158, ${0.1 * lp})`);
      grad.addColorStop(1, 'rgba(160, 235, 140, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(this.cursor.x, this.cursor.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. 窗边小憩 · 诗意无打扰提醒浮条（点击穿透、不抢焦点）
    if (this.breakBanner) {
      this._drawBreakBanner(ctx, activeAppWin);
    }
  }

  _drawBreakBanner(ctx) {
    const b = this.breakBanner;
    if (!b) return;
    const strength = this._getBreakCueStrength();
    if (strength <= 0.01) return;

    const theme = SEASON_THEMES[this.season] || SEASON_THEMES.winter;
    const { dendriteFrames, flocFrames, sakuraFrames, fireflyFrames, autumnFrames } = this.bank;

    ctx.save();

    // 1. 屏幕四周极柔和的沉浸式氛围柔光幕（无弹窗边框，像冬窗起雾或暖光漫入）
    const vig = ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.5,
      Math.min(this.width, this.height) * 0.28,
      this.width * 0.5,
      this.height * 0.5,
      Math.hypot(this.width, this.height) * 0.55
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, theme.breakGlow || 'rgba(210, 234, 255, 0.11)');
    ctx.globalAlpha = strength;
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.width, this.height);

    // 2. 72 朵慢速大雪花 / 樱花瓣 / 萤火 / 金叶缓缓飘过全屏，沉浸式提醒休息 20 秒
    const ef = b.extraFlakes || [];
    for (let i = 0; i < ef.length; i++) {
      const f = ef[i];
      if (f.y < -20) continue;
      let img;
      let r = f.radius * 2.05;
      let a = f.alpha * strength;
      if (this.season === 'spring') {
        img = sakuraFrames[i % 3];
        r = f.radius * 2.35;
      } else if (this.season === 'summer') {
        img = fireflyFrames[i % 3];
        r = f.radius * 2.6;
        a *= 0.5 + 0.5 * Math.sin(this.time * 2.6 + f.phase);
      } else if (this.season === 'autumn') {
        img = autumnFrames[i % 3];
        r = f.radius * 2.55;
      } else {
        img = i % 2 === 0 ? dendriteFrames[i % 3] : flocFrames[i % 3];
      }
      ctx.globalAlpha = a;
      ctx.drawImage(img, f.x - r, f.y - r, r * 2, r * 2);
    }

    // 3. 融在雪幕里的极简光字印记（零弹窗、零边框，柔和呼吸 + 20 秒纤细光轨进度）
    const remainSec = Math.max(0, Math.ceil(b.duration - b.age));
    const cx = this.width * 0.5;
    const cy = Math.max(this.menuBarBottom + 64, this.height * 0.16);
    const breath = 0.86 + 0.14 * Math.sin(b.age * 1.8);

    // 仅在文字后方铺一层极淡的漫射雾晕保证浅色/深色壁纸都清晰可读，完全无框无卡片感
    const halo = ctx.createRadialGradient(cx, cy, 8, cx, cy, 210);
    halo.addColorStop(0, 'rgba(12, 18, 30, 0.42)');
    halo.addColorStop(0.65, 'rgba(12, 18, 30, 0.14)');
    halo.addColorStop(1, 'rgba(12, 18, 30, 0)');
    ctx.globalAlpha = strength;
    ctx.fillStyle = halo;
    ctx.fillRect(cx - 220, cy - 42, 440, 84);

    ctx.globalAlpha = strength * breath;
    ctx.font = '500 15px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillStyle = '#fff9ee';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.text, cx, cy - 6);

    // 20 秒极细流光退去线 + 剩余秒数
    const barW = 140;
    const progress = clamp(1 - b.age / b.duration, 0, 1);
    ctx.globalAlpha = strength * 0.35;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(cx - barW * 0.5, cy + 12, barW, 2, 1);
    ctx.fill();

    ctx.globalAlpha = strength * 0.85;
    ctx.fillStyle = '#ffe5b4';
    ctx.beginPath();
    ctx.roundRect(cx - barW * 0.5, cy + 12, barW * progress, 2, 1);
    ctx.fill();

    ctx.globalAlpha = strength * 0.72;
    ctx.font = '400 11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillStyle = '#eef5ff';
    const curtainLabel =
      this.season === 'spring'
        ? '樱雨'
        : this.season === 'summer'
          ? '萤幕'
          : this.season === 'autumn'
            ? '叶幕'
            : '雪幕';
    ctx.fillText(`${remainSec}s 后${curtainLabel}收拢`, cx, cy + 26);

    ctx.restore();
  }

  _drawWindowSnowballs(ctx, ledge) {
    if (this.snowballs.length === 0) return;
    const { snowballBody, snowballShade } = this.bank;
    for (let i = 0; i < this.snowballs.length; i++) {
      const sb = this.snowballs[i];
      if (sb.winId !== ledge.id) continue;
      const b = clamp(Math.round((sb.x - ledge.x) / BIN_PX), 0, ledge.bins - 1);

      const r = sb.radius;
      const groundY = ledge.y + ledge.archDrop[b] - ledge.renderH[b] * 0.42;

      // 接触压雪阴影
      ctx.fillStyle = 'rgba(26, 54, 90, 0.26)';
      ctx.beginPath();
      ctx.ellipse(sb.x, groundY + 1.2, r * 0.84, Math.max(2.4, r * 0.22), 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(sb.x, groundY + 2.2 - r);
      ctx.save();
      ctx.rotate(sb.rot);
      ctx.drawImage(snowballBody, -r * 1.12, -r * 1.12, r * 2.24, r * 2.24);
      ctx.restore();
      ctx.drawImage(snowballShade, -r * 1.08, -r * 1.08, r * 2.16, r * 2.16);
      ctx.restore();
    }
  }

  _drawFallingSnowballs(ctx) {
    if (this.fallingSnowballs.length === 0) return;
    const { snowballBody, snowballShade } = this.bank;
    for (let i = 0; i < this.fallingSnowballs.length; i++) {
      const fb = this.fallingSnowballs[i];
      const r = fb.radius;

      // 投影逼近落点阴影：越靠近下方窗口或 Dock 表面，投影越清晰收紧
      const shadowY = this._findLandingSurfaceBelow(fb.x, fb.y + r * 0.5, 190);
      if (shadowY !== null) {
        const dist = Math.max(0, shadowY - (fb.y + r * 0.5));
        const t = clamp(1 - dist / 190, 0, 1);
        ctx.fillStyle = `rgba(22, 34, 52, ${(0.28 * t * t).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(fb.x, shadowY - 0.5, r * (0.55 + t * 0.55), r * 0.2 * (0.5 + t * 0.5), 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // 高速下坠时极克制的竖向速度拉伸，增强分量感
      const stretch = 1 + clamp(Math.max(0, fb.vy - 120) / 850, 0, 0.14);
      const squash = 1 / Math.sqrt(stretch);

      ctx.save();
      ctx.translate(fb.x, fb.y);
      ctx.scale(squash, stretch);
      ctx.save();
      ctx.rotate(fb.rot);
      ctx.drawImage(snowballBody, -r * 1.12, -r * 1.12, r * 2.24, r * 2.24);
      ctx.restore();
      ctx.drawImage(snowballShade, -r * 1.08, -r * 1.08, r * 2.16, r * 2.16);
      ctx.restore();
    }
  }

  /**
   * 窗台来客独立生命力行为与微动画：
   * - 松鼠：沿窗沿快速蹦跳奔跑 + 停下啃松果微抖 + 靠近鼠标机警小跳跑开
   * - 肥啾/春燕：连跳 2~3 步 + 歪头啄雪/啄樱瓣
   * - 小绿蛙：呼吸鼓腮 + 蓄力抛物线蛙跳 + 落地软弹
   * - 三花猫：惬意呼吸打盹 + 偶尔伸懒腰踱步
   * - 风铃/灯笼/小松树：随桌面真实风场摇曳摆动
   * - 樱花暖茶：缓缓飘出袅袅白气
   */
  _stepPerchedVisitor(p, ledge, dt) {
    if (typeof p.posBin !== 'number') p.posBin = p.bin;
    if (typeof p.facing !== 'number') p.facing = 1;
    if (typeof p.animPhase !== 'number') p.animPhase = 0;
    if (typeof p.hopY !== 'number') p.hopY = 0;
    if (typeof p.hopVy !== 'number') p.hopVy = 0;
    if (typeof p.vx !== 'number') p.vx = 0;
    if (typeof p.tiltVel !== 'number') p.tiltVel = 0;
    if (typeof p.scaleX !== 'number') p.scaleX = 1;
    if (typeof p.scaleY !== 'number') p.scaleY = 1;
    if (typeof p.stateTimer !== 'number') p.stateTimer = 1.5;

    // 同步外部推挤或窗口缩放导致的 bin 变化
    if (Math.abs(p.bin - Math.round(p.posBin)) > 1) {
      p.posBin = p.bin;
    }

    p.animPhase += dt * 4.2;
    p.stateTimer -= dt;

    // 弹性形变平滑回归 (1, 1)
    p.scaleX += (1 - p.scaleX) * Math.min(1, dt * 8);
    p.scaleY += (1 - p.scaleY) * Math.min(1, dt * 8);

    // 真实惯性滑行 + 雪地摩擦减速 + 阻尼摇摆倾角回正
    if (Math.abs(p.vx) > 0.6) {
      const nextPosBin = p.posBin + (p.vx * dt) / BIN_PX;
      const nextBin = clamp(Math.round(nextPosBin), 0, ledge.bins - 1);
      if (nextBin > 4 && nextBin < ledge.bins - 5 && !ledge.vis[nextBin]) {
        // 撞上前窗竖直侧壁：闷停微回摆，绝不穿模
        p.tiltVel -= Math.sign(p.vx) * 2.4;
        p.vx = -p.vx * 0.14;
      } else {
        p.posBin = nextPosBin;
        p.bin = clamp(Math.round(p.posBin), 0, ledge.bins - 1);
      }
      const frictionPow = p.hopY > 1 ? 0.24 : 0.045;
      p.vx *= Math.pow(frictionPow, dt);
      if (Math.abs(p.vx) < 2.2) p.vx = 0;

      // 滑行时若脚下有积层，才带起细碎雪沫/花瓣尾迹
      if (p.hopY <= 1 && Math.abs(p.vx) > 55 && ledge.renderH[p.bin] > 1.5 && Math.random() < 0.35) {
        const sWx = ledge.x + p.posBin * BIN_PX;
        const sWy = ledge.y + ledge.archDrop[p.bin] - ledge.renderH[p.bin];
        this._spawnPuff(sWx - Math.sign(p.vx) * 6, sWy - 1, -Math.sign(p.vx) * 18, -10, 3.6, 0.28);
      }
    }

    // 弹簧阻尼倾角物理（推斜后会像真实不倒翁/摆件一样自然回摆稳住）
    if (Math.abs(p.tiltVel) > 0.01 || Math.abs(p.tilt) > 0.01) {
      const springK = p.kind === 'windchime' || p.kind === 'lantern' ? 28 : 42;
      const dampC = p.kind === 'windchime' || p.kind === 'lantern' ? 3.2 : 6.2;
      p.tiltVel += (-springK * p.tilt - dampC * p.tiltVel) * dt;
      p.tilt = clamp(p.tilt + p.tiltVel * dt, -0.52, 0.52);
    }

    // 跳跃重力积分
    if (p.hopY > 0 || p.hopVy > 0) {
      p.hopY += p.hopVy * dt;
      p.hopVy -= 420 * dt;
      if (p.hopY <= 0) {
        p.hopY = 0;
        p.hopVy = 0;
        // 轻柔落地微压（极克制，非橡胶弹跳）
        p.scaleX = 1.12;
        p.scaleY = 0.88;
      }
    }

    const minBin = Math.max(7, Math.ceil((ledge.cornerRadius + 18) / BIN_PX));
    const maxBin = Math.max(minBin + 2, ledge.bins - 1 - minBin);
    const curTheme = SEASON_THEMES[this.season] || SEASON_THEMES.winter;
    const wx = ledge.x + p.posBin * BIN_PX;
    const wy = ledge.y + ledge.archDrop[clamp(p.bin, 0, ledge.bins - 1)] - ledge.renderH[clamp(p.bin, 0, ledge.bins - 1)];

    // 鼠标靠近互动反应（动物类机警小跳/跑开，摆件类轻晃）
    if (this.cursor && p.hopY === 0) {
      const dist = Math.hypot(this.cursor.x - wx, this.cursor.y - (wy - 14));
      if (dist < 68 && p.state !== 'react') {
        const awayDir = this.cursor.x <= wx ? 1 : -1;
        if (p.kind === 'frog') {
          p.chasedUntil = this.time + 1.6;
          if (typeof p.shooLimit !== 'number') p.shooLimit = 2 + Math.floor(Math.random() * 2);
          if (dist < 56 && this.time - (p.lastStartleAt || -10) >= 0.46) {
            p.lastStartleAt = this.time;
            p.startleCount = (p.startleCount || 0) + 1;
          }
          if ((p.startleCount || 0) >= p.shooLimit) {
            return { detachDir: awayDir, fleeing: true };
          }
          p.facing = awayDir;
          p.state = 'move';
          p.stateTimer = 0.6;
          p.hopVy = 148;
          p.moveSpeed = 32;
          p.scaleX = 0.88;
          p.scaleY = 1.15;
          this._spawnPuff(wx, wy - 2, -awayDir * 22, -16, 4.0, 0.32);
        } else if (p.kind === 'squirrel' || p.kind === 'robin' || p.kind === 'swallow') {
          p.facing = awayDir;
          p.state = 'move';
          p.stateTimer = 0.9 + Math.random() * 0.6;
          p.hopVy = 105;
          p.moveSpeed = p.kind === 'squirrel' ? 28 : 18;
          p.scaleX = 0.88;
          p.scaleY = 1.15;
          this._spawnPuff(wx, wy - 2, -awayDir * 22, -16, 4.0, 0.32);
        } else if (p.kind === 'cat' && dist < 44) {
          p.scaleX = 1.08;
          p.scaleY = 0.92;
          p.stateTimer = Math.min(p.stateTimer, 0.4);
        } else if (p.kind === 'windchime' || p.kind === 'lantern' || p.kind === 'pine') {
          p.tilt = clamp(p.tilt + awayDir * 0.14, -0.32, 0.32);
        }
      }
    }

    const canStepTo = (nextPosBin) => {
      const nb = Math.round(nextPosBin);
      if (nb < minBin || nb > maxBin) return false;
      if (!ledge.vis[nb]) return false;
      return true;
    };

    // 按不同物种驱动专属自主移动与动画状态机
    if (p.kind === 'squirrel') {
      if (p.state === 'move') {
        const nextPos = p.posBin + p.facing * (p.moveSpeed || 22) * dt;
        if (canStepTo(nextPos)) {
          p.posBin = nextPos;
          p.bin = Math.round(p.posBin);
          if (p.hopY === 0) {
            p.hopVy = 78 + Math.random() * 24;
            if (Math.random() < 0.45) {
              this._spawnPuff(wx - p.facing * 6, wy - 1, -p.facing * 18, -10, 3.6, 0.28);
            }
          }
        } else {
          p.facing *= -1;
          p.state = 'idle';
          p.stateTimer = 1.4 + Math.random() * 1.8;
        }
        p.tilt = p.facing * 0.08 * Math.sin(p.animPhase * 2.5);
        if (p.stateTimer <= 0) {
          p.state = 'idle';
          p.stateTimer = 1.8 + Math.random() * 2.6;
        }
      } else {
        // 停下抱松果啃啃啃：轻微高频点头微动
        const nibble = Math.sin(p.animPhase * 3.2);
        p.tilt = nibble * 0.045;
        p.scaleY = 1 + nibble * 0.03;
        if (p.stateTimer <= 0) {
          if (Math.random() < 0.72) {
            p.state = 'move';
            p.facing = Math.random() < 0.5 ? 1 : -1;
            p.moveSpeed = 19 + Math.random() * 11;
            p.stateTimer = 0.8 + Math.random() * 1.3;
          } else {
            p.facing *= -1;
            p.stateTimer = 1.2 + Math.random() * 1.8;
          }
        }
      }
    } else if (p.kind === 'robin' || p.kind === 'swallow') {
      if (p.state === 'move') {
        const nextPos = p.posBin + p.facing * (p.moveSpeed || 14) * dt;
        if (canStepTo(nextPos)) {
          p.posBin = nextPos;
          p.bin = Math.round(p.posBin);
          if (p.hopY === 0) {
            p.hopVy = 92;
            p.scaleX = 0.9;
            p.scaleY = 1.12;
          }
        } else {
          p.facing *= -1;
          p.state = 'idle';
          p.stateTimer = 1.5 + Math.random() * 2.0;
        }
        p.tilt = p.facing * 0.06;
        if (p.stateTimer <= 0) {
          p.state = 'idle';
          p.stateTimer = 1.6 + Math.random() * 2.4;
        }
      } else {
        // 停下歪头啄雪/啄花瓣
        const peck = Math.max(0, Math.sin(p.animPhase * 1.6) - 0.65) * 2.8;
        p.tilt = p.facing * peck * 0.24;
        if (p.stateTimer <= 0) {
          if (Math.random() < 0.65) {
            p.state = 'move';
            p.facing = Math.random() < 0.5 ? 1 : -1;
            p.moveSpeed = 13 + Math.random() * 7;
            p.stateTimer = 0.7 + Math.random() * 0.9;
          } else {
            p.facing *= -1;
            p.stateTimer = 1.4 + Math.random() * 1.8;
          }
        }
      }
    } else if (p.kind === 'frog') {
      if (p.state === 'move') {
        if (p.hopY > 0 || p.hopVy > 0) {
          const nextPos = p.posBin + p.facing * (p.moveSpeed || 24) * dt;
          if (canStepTo(nextPos)) {
            p.posBin = nextPos;
            p.bin = Math.round(p.posBin);
          } else if (this.time < (p.chasedUntil || 0)) {
            // 被鼠标追到窗角/Dock 边缘时顺势纵身跃出离开，不再原路折返卡在窗沿上！
            return { detachDir: p.facing, fleeing: (p.startleCount || 0) >= 2 || ledge.isDock };
          } else {
            p.facing *= -1;
          }
          p.tilt = p.facing * clamp(-p.hopVy * 0.0014, -0.22, 0.22);
        } else {
          p.state = 'idle';
          p.stateTimer = 2.4 + Math.random() * 3.0;
          p.tilt = 0;
        }
      } else {
        // 乘凉呼吸鼓腮
        const breathe = Math.sin(p.animPhase * 0.9);
        p.scaleX = 1 + breathe * 0.05;
        p.scaleY = 1 - breathe * 0.04;
        p.tilt *= Math.pow(0.08, dt);
        if (p.stateTimer <= 0) {
          p.facing = Math.random() < 0.5 ? 1 : -1;
          if (!canStepTo(p.posBin + p.facing * 12)) p.facing *= -1;
          p.state = 'move';
          p.hopVy = 152;
          p.moveSpeed = 23 + Math.random() * 8;
          p.scaleX = 0.85;
          p.scaleY = 1.18;
        }
      }
    } else if (p.kind === 'cat') {
      if (p.state === 'move') {
        const nextPos = p.posBin + p.facing * 7.5 * dt;
        if (canStepTo(nextPos)) {
          p.posBin = nextPos;
          p.bin = Math.round(p.posBin);
          p.tilt = Math.sin(p.animPhase * 1.8) * 0.05;
        } else {
          p.facing *= -1;
          p.state = 'idle';
          p.stateTimer = 4.0 + Math.random() * 4.0;
        }
        if (p.stateTimer <= 0) {
          p.state = 'idle';
          p.stateTimer = 4.5 + Math.random() * 5.0;
        }
      } else {
        // 慢节奏惬意呼吸打盹
        const purr = Math.sin(p.animPhase * 0.55);
        p.scaleY = 1 + purr * 0.045;
        p.scaleX = 1 - purr * 0.025;
        p.tilt *= Math.pow(0.15, dt);
        if (p.stateTimer <= 0) {
          if (Math.random() < 0.45) {
            p.state = 'move';
            p.facing = Math.random() < 0.5 ? 1 : -1;
            p.stateTimer = 1.6 + Math.random() * 1.8;
          } else {
            // 伸个小懒腰
            p.scaleX = 1.16;
            p.scaleY = 0.88;
            p.stateTimer = 3.5 + Math.random() * 4.0;
          }
        }
      }
    } else if (p.kind === 'windchime' || p.kind === 'lantern' || p.kind === 'pine') {
      const wind = this._windAt(wx, wy, INTENSITY_PRESETS[this.intensity].windAmp);
      const targetTilt = clamp(wind * 0.0042 + Math.sin(p.animPhase * 0.65) * 0.06, -0.26, 0.26);
      p.tilt += (targetTilt - p.tilt) * Math.min(1, dt * 3.5);
    } else if (p.kind === 'teacup') {
      p.tilt *= Math.pow(0.1, dt);
      p.steamTimer = (p.steamTimer || 0) - dt;
      if (p.steamTimer <= 0) {
        p.steamTimer = 1.1 + Math.random() * 0.7;
        this._spawnPuff(wx + (Math.random() - 0.5) * 6, wy - 22, (Math.random() - 0.5) * 10, -24, 4.5, 0.95);
      }
    } else if (p.kind === 'snowman') {
      // 小雪人微晃卖萌
      p.tilt = Math.sin(p.animPhase * 0.5) * 0.055;
    } else {
      p.tilt *= Math.pow(0.15, dt);
    }
  }

  /**
   * 窗台来客微生态小互动：
   * - 三花猫 × 小鸟：小猫压低身子悄悄潜行靠近，凑近时轻扑一下，小鸟警觉展翅飞去另一窗口！
   * - 小松鼠 × 红蘑菇/小灯笼：奔跑路过时刹停凑近好奇嗅一嗅，把蘑菇盖/灯笼碰得轻轻晃动再蹦跳离开！
   * - 小绿蛙 × 萤火虫/玻璃风铃：看到低飞萤火虫会兴奋起跳扑腾；路过风铃会把它撞得轻轻摇摆！
   * - 雪团肥啾 × 小雪人/小松树：跳到旁边开心打招呼，雪人跟着轻晃卖萌！
   * - 同窗活物礼貌错身：避免两个小动物重叠穿模，偶遇时对视轻弹一下再各自走开。
   */
  _stepVisitorEcosystem(dt) {
    const n = this.perchedProps.length;
    if (n === 0) return;

    // 1. 夏夜小绿蛙看到低飞经过的萤火虫，会兴奋地转身朝它小跳一下！
    if (this.season === 'summer') {
      for (let i = 0; i < n; i++) {
        const p = this.perchedProps[i];
        if (p.kind !== 'frog' || (p.hopY || 0) > 1 || (p.ecoCooldown || 0) > 0) continue;
        const ledge = this.ledges.get(p.winId);
        if (!ledge) continue;
        const fx = ledge.x + (typeof p.posBin === 'number' ? p.posBin : p.bin) * BIN_PX;
        const fy = ledge.y - 12;
        for (let fi = 0; fi < this.flakes.length; fi += 3) {
          const fl = this.flakes[fi];
          if (Math.abs(fl.x - fx) < 75 && fl.y < fy && fl.y > fy - 62) {
            p.facing = fl.x >= fx ? 1 : -1;
            p.state = 'move';
            p.hopVy = 148;
            p.moveSpeed = 20;
            p.scaleX = 0.86;
            p.scaleY = 1.18;
            p.ecoCooldown = 3.2;
            break;
          }
        }
      }
    }

    for (let i = 0; i < n; i++) {
      const p = this.perchedProps[i];
      if (p.ecoCooldown > 0) p.ecoCooldown = Math.max(0, p.ecoCooldown - dt);
    }

    // 2. 同窗口成对来客互动检测
    for (let i = this.perchedProps.length - 1; i >= 0; i--) {
      const a = this.perchedProps[i];
      if (!a) continue;
      const ledge = this.ledges.get(a.winId);
      if (!ledge) continue;
      const ax = ledge.x + (typeof a.posBin === 'number' ? a.posBin : a.bin) * BIN_PX;

      for (let j = i - 1; j >= 0; j--) {
        const b = this.perchedProps[j];
        if (!b || b.winId !== a.winId) continue;
        const bx = ledge.x + (typeof b.posBin === 'number' ? b.posBin : b.bin) * BIN_PX;
        const dx = bx - ax;
        const dist = Math.abs(dx);
        const dirAtoB = dx >= 0 ? 1 : -1;

        // A. 三花猫 × 小鸟（春燕 / 肥啾）
        const aIsCat = a.kind === 'cat';
        const bIsCat = b.kind === 'cat';
        const aIsBird = a.kind === 'swallow' || a.kind === 'robin';
        const bIsBird = b.kind === 'swallow' || b.kind === 'robin';

        if ((aIsCat && bIsBird) || (bIsCat && aIsBird)) {
          const cat = aIsCat ? a : b;
          const bird = aIsBird ? a : b;
          const birdIdx = aIsBird ? i : j;
          const catToBird = aIsCat ? dirAtoB : -dirAtoB;

          if (dist < 145 && dist >= 44 && (cat.ecoCooldown || 0) <= 0) {
            // 小猫压低身子悄悄潜行靠近小鸟！
            cat.facing = catToBird;
            cat.state = 'move';
            cat.stateTimer = Math.max(cat.stateTimer || 0, 0.8);
            cat.scaleY = 0.88;
            cat.scaleX = 1.1;
          } else if (dist < 44) {
            // 凑近轻扑！小鸟立刻警觉振翅飞去另一处窗口！
            cat.facing = catToBird;
            cat.hopVy = 76;
            cat.state = 'idle';
            cat.stateTimer = 2.4;
            cat.ecoCooldown = 4.5;
            const birdX = aIsBird ? ax : bx;
            const birdBin = clamp(bird.bin, 0, ledge.bins - 1);
            const birdY = ledge.y + ledge.archDrop[birdBin] - ledge.renderH[birdBin];
            if (this._launchBirdFlight(bird, ledge, birdX, birdY, false, catToBird)) {
              this.perchedProps.splice(birdIdx, 1);
              if (birdIdx === i) break;
            }
          }
          continue;
        }

        // B. 小松鼠 × 蘑菇 / 灯笼（好奇刹停嗅探并碰晃对方）
        const aIsSq = a.kind === 'squirrel';
        const bIsSq = b.kind === 'squirrel';
        const aIsProp = a.kind === 'mushroom' || a.kind === 'lantern';
        const bIsProp = b.kind === 'mushroom' || b.kind === 'lantern';
        if ((aIsSq && bIsProp) || (bIsSq && aIsProp)) {
          const sq = aIsSq ? a : b;
          const prop = aIsProp ? a : b;
          const sqToProp = aIsSq ? dirAtoB : -dirAtoB;
          if (dist < 38 && (sq.ecoCooldown || 0) <= 0) {
            sq.facing = sqToProp;
            sq.state = 'idle';
            sq.stateTimer = 1.5;
            sq.vx *= 0.2;
            sq.hopVy = 55;
            sq.ecoCooldown = 4.2;
            prop.tiltVel = (prop.tiltVel || 0) + sqToProp * 3.4;
            prop.scaleY = 0.92;
            prop.scaleX = 1.08;
          }
          continue;
        }

        // C. 活物路过碰晃风铃 / 小雪人 / 小松树
        const swayTargets = ['windchime', 'snowman', 'pine', 'lantern'];
        if (dist < 34) {
          if (swayTargets.includes(b.kind) && (a.ecoCooldown || 0) <= 0) {
            b.tiltVel = (b.tiltVel || 0) + dirAtoB * 3.2;
            a.ecoCooldown = 2.5;
          } else if (swayTargets.includes(a.kind) && (b.ecoCooldown || 0) <= 0) {
            a.tiltVel = (a.tiltVel || 0) - dirAtoB * 3.2;
            b.ecoCooldown = 2.5;
          }
        }

        // D. 两个活物彼此靠太近（< 26px）：礼貌轻弹错身，避免重叠穿模
        const movers = ['squirrel', 'cat', 'frog', 'robin', 'swallow'];
        if (dist < 26 && movers.includes(a.kind) && movers.includes(b.kind)) {
          a.vx = (a.vx || 0) - dirAtoB * 32;
          b.vx = (b.vx || 0) + dirAtoB * 32;
          if (a.state === 'move') a.facing = -dirAtoB;
          if (b.state === 'move') b.facing = dirAtoB;
        }
      }
    }
  }

  _getDockLedge() {
    for (let k = 0; k < this.orderedWindows.length; k++) {
      if (this.orderedWindows[k].isDock) {
        return this.ledges.get(this.orderedWindows[k].id) || null;
      }
    }
    return null;
  }

  /**
   * 鼠标水平推碰 Dock 底部音效摆件（冬柴火 / 秋炭盆 / 春水钵 / 夏香炉），
   * 接触底座/器身即可沿 Dock 自由平滑推动位置；从火焰上方高处掠过则保持扇风助燃而不误撞。
   */
  _pushDockHearthAt(sx, sy, cvx, dx, dt) {
    const h = this.dockHearth;
    const dockLedge = this._getDockLedge();
    if (!h || !dockLedge || h.appear <= 0.2) return;
    const minOff = Math.min(44, dockLedge.w * 0.25);
    const minRel = minOff / Math.max(1, dockLedge.w);
    const maxRel = Math.max(minRel, 1 - minRel);
    const hx = clamp(dockLedge.x + dockLedge.w * h.relX, dockLedge.x + minOff, dockLedge.x + dockLedge.w - minOff);
    const hy = dockLedge.y + 1;

    if (Math.abs(sx - hx) < 30 && sy >= hy - 22 && sy <= hy + 18) {
      const pushDir = Math.abs(dx) >= 0.35 ? (dx >= 0 ? 1 : -1) : sx <= hx ? 1 : -1;
      const penetration = clamp((30 - Math.abs(sx - hx)) / 30, 0.15, 1);
      const towardSpeed = Math.max(0, cvx * pushDir);
      if (towardSpeed > 6) {
        const desiredVx = pushDir * clamp(towardSpeed * 0.92, 42, 420);
        if (pushDir * (desiredVx - h.vx) > 0) {
          h.vx += (desiredVx - h.vx) * clamp((0.28 + penetration * 0.68) * 24 * dt, 0, 0.68);
        }
      }
      h.vx = clamp(h.vx + pushDir * penetration * 880 * dt, -420, 420);
      // 同步让底座紧跟推力微移，防止单帧高速跨步时光标直接穿模越过底座
      const stepX = clamp(hx + h.vx * dt, dockLedge.x + minOff, dockLedge.x + dockLedge.w - minOff);
      h.relX = clamp((stepX - dockLedge.x) / Math.max(1, dockLedge.w), minRel, maxRel);
      h.x = stepX;
      h.tiltVel = clamp(h.tiltVel + pushDir * 3.8 * penetration * dt * 16, -4.5, 4.5);
    }
  }

  /**
   * 电台三轨声景物理联动（第一轨专属 Dock 栏实体元素 + 全链路真实物理互动）：
   * - 第一轨（仅出现在 Dock 栏顶沿的可移动实体交互摆件）：
   *   * 冬雪「壁炉柴火」：Dock 上燃起交叉原木柴火堆，局部热辐射真实融化周边 Dock 积雪（形成融雪圈与蒸汽）、空中雪花靠近火柱蒸发、雪球滚进火堆滋滋融化压火、鼠标快扫可扇风助燃溅起火星、推送柴火可一路融化沿途积雪、Dock 上的小动物会凑近取暖、小雪人太近会发抖融化！
   *   * 秋叶「暖炉炭火」：Dock 上摆出日式炭火盆与烤红薯，火星与上升热气流托举空中落叶打旋、鼠标扇风让炭火更旺、松鼠/小猫会凑近烤火；
   *   * 春樱「屋檐细雨」：天空飘落斜细雨丝，Dock 上出现青石接雨小水钵，雨滴落入泛起同心水纹，推动时水波晃荡；
   *   * 夏萤「夏夜虫鸣」：Dock 上点起青瓷小香炉，袅袅轻烟随光标微风摆动，青蛙欢快鼓腮、萤火虫绕光飞舞。
   * - 第二轨（窗外风声）：阵风吹歪 Dock 火苗与烟雾，并把窗沿浮雪/花瓣/干叶吹飞滑翔。
   * - 第三轨（八音盒）：窗沿缓缓飘起微光音符 ♪ ♫，全屏来客随 74 BPM 节拍柔和微晃律动！
   */
  _stepRadioElements(dt) {
    const { fireplace, wind, musicBox } = this.radioLevels;
    const h = this.dockHearth;

    // 定位当前 Dock 栏（壁炉柴火 / 暖炉炭火 / 水钵 / 香炉 仅停驻在 Dock 栏上！）
    const dockLedge = this._getDockLedge();

    const wantActive = Boolean(dockLedge && fireplace > 0.04);
    h.active = wantActive;
    h.appear += ((wantActive ? 1 : 0) - h.appear) * Math.min(1, dt * 4.2);
    if (h.appear < 0.005) h.appear = 0;
    h.stokeBoost = Math.max(0, h.stokeBoost - dt * 1.15);
    h.steamDamp = Math.max(0, h.steamDamp - dt * 1.05);

    const windLeanTarget = (Math.sin(this.time * 1.7) * 0.14 + wind * 0.55) * (Math.sin(this.time * 0.34) >= 0 ? 1 : -1);
    let cursorLean = 0;

    if (dockLedge && h.appear > 0.02) {
      const margin = Math.min(44, dockLedge.w * 0.25);
      const minRel = margin / Math.max(1, dockLedge.w);
      const maxRel = Math.max(minRel, 1 - minRel);

      // 物理滑动积分与 Dock 摩擦阻尼 + 弹簧回摆倾角
      if (Math.abs(h.vx) > 0.5) {
        const nextX = dockLedge.x + h.relX * dockLedge.w + h.vx * dt;
        const clampedX = clamp(nextX, dockLedge.x + margin, dockLedge.x + dockLedge.w - margin);
        if (Math.abs(clampedX - nextX) > 0.1) {
          h.vx = -h.vx * 0.12;
          h.tiltVel -= Math.sign(nextX - clampedX) * 2.2;
        }
        h.relX = clamp((clampedX - dockLedge.x) / Math.max(1, dockLedge.w), minRel, maxRel);
        h.vx *= Math.pow(0.14, dt);
        if (Math.abs(h.vx) < 1.5) h.vx = 0;

        // 滑动途中产生的实时物理反馈（柴火进雪冒蒸汽、水钵荡涟漪、香炉拉烟尾）
        const curBin = clamp(Math.round((clampedX - dockLedge.x) / BIN_PX), 1, dockLedge.bins - 2);
        if (Math.abs(h.vx) > 36) {
          if (this.season === 'spring' && h.ripples.length < 7 && Math.random() < 7 * dt) {
            h.ripples.push({ ox: (Math.random() - 0.5) * 14, r: 1.5, maxR: 11.5, alpha: 0.85 });
          } else if (this.season === 'summer' && Math.random() < 8 * dt) {
            this._spawnPuff(clampedX, dockLedge.y - 12, -h.vx * 0.2, -20, 3.0, 0.85);
          } else if (this.season === 'winter' && dockLedge.heights[curBin] > 1.5 && Math.random() < 9 * dt) {
            h.steamDamp = Math.min(0.45, h.steamDamp + dt * 1.4);
            this._spawnPuff(clampedX + Math.sign(h.vx) * 14, dockLedge.y - dockLedge.heights[curBin] * 0.5 - 2, -h.vx * 0.15, -28, 4.6, 0.68);
          }
        }
      }
      if (Math.abs(h.tiltVel) > 0.01 || Math.abs(h.tilt) > 0.01) {
        h.tiltVel += (-48 * h.tilt - 7.5 * h.tiltVel) * dt;
        h.tilt = clamp(h.tilt + h.tiltVel * dt, -0.26, 0.26);
      }

      const fireX = clamp(dockLedge.x + dockLedge.w * h.relX, dockLedge.x + margin, dockLedge.x + dockLedge.w - margin);
      const fireY = dockLedge.y + 1;
      h.x = fireX;
      h.y = fireY;

      // 鼠标交互：从火焰上方拂过可轻摇火苗并「扇风助燃」溅起火星；移动速度矢量也牵引火舌偏移
      if (this.cursor && this.prevCursor) {
        const dx = this.cursor.x - fireX;
        const dy = this.cursor.y - (fireY - 18);
        const dist = Math.hypot(dx, dy);
        const cvx = (this.cursor.x - this.prevCursor.x) / Math.max(0.008, dt);
        const speed = Math.abs(cvx);
        if (dist < 78) {
          const proximity = 1 - dist / 78;
          cursorLean = clamp(cvx * 0.0018 - h.vx * 0.0032, -0.82, 0.82) * proximity;
          if (speed > 115 && (this.season === 'winter' || this.season === 'autumn')) {
            h.stokeBoost = Math.min(1.5, h.stokeBoost + dt * 5.2 * proximity);
            if (Math.random() < 0.65 && this.hearthEmbers.length < 56) {
              this.hearthEmbers.push({
                x: fireX + (Math.random() - 0.5) * 18,
                y: fireY - 10 - Math.random() * 10,
                vx: clamp(cvx * 0.22, -95, 95) + (Math.random() - 0.5) * 32,
                vy: -(72 + Math.random() * 78),
                size: 1.4 + Math.random() * 1.9,
                life: 0,
                maxLife: 1.1 + Math.random() * 0.9,
                phase: Math.random() * Math.PI * 2,
              });
            }
          } else if (speed > 120 && this.season === 'spring' && Math.random() < 0.35) {
            this._spawnPuff(fireX + (Math.random() - 0.5) * 18, fireY - 5, cvx * 0.12, -26, 2.8, 0.35);
          }
        }
      }
      const moveLean = clamp(-h.vx * 0.0028, -0.55, 0.55);
      h.flameLean += (windLeanTarget + cursorLean + moveLean - h.flameLean) * Math.min(1, dt * 8.5);

      const power = clamp((0.45 + fireplace * 0.75 + h.stokeBoost * 0.55) * (1 - h.steamDamp * 0.55), 0.15, 1.9);

      if (this.season === 'winter' || this.season === 'autumn') {
        // 1A. 火星精准从 Dock 柴火/炭火中心升起，受风向与光标气流牵引
        const spawnProb = (6 + fireplace * 14 + h.stokeBoost * 18) * h.appear * dt;
        if (Math.random() < spawnProb && this.hearthEmbers.length < 56) {
          this.hearthEmbers.push({
            x: fireX + (Math.random() - 0.5) * (this.season === 'winter' ? 20 : 16),
            y: fireY - 9 - Math.random() * 8,
            vx: h.flameLean * 42 + (Math.random() - 0.5) * 24,
            vy: -(48 + Math.random() * 58) * (0.75 + power * 0.35),
            size: 1.3 + Math.random() * 2.0,
            life: 0,
            maxLife: 1.2 + Math.random() * 1.2,
            phase: Math.random() * Math.PI * 2,
          });
        }

        // 1B. 冬雪「壁炉柴火」专属物理互动：局部融雪圈 + 空中雪花蒸发 + 雪球入火滋滋融化
        if (this.season === 'winter') {
          const meltRadius = (96 + fireplace * 64 + h.stokeBoost * 28) * h.appear;
          const baseMelt = (12.5 * power) * dt;
          let meltedNear = false;
          for (let i = 1; i < dockLedge.bins - 1; i++) {
            const bx = dockLedge.x + i * BIN_PX;
            const d = Math.abs(bx - fireX);
            if (d > meltRadius || dockLedge.heights[i] <= 0.08) continue;
            // 柴火正下方(<30px)迅速融空留出干净火塘，外围按高斯热辐射平滑衰减形成自然融雪凹弧
            const radialFactor = d < 30 ? 1.45 : Math.exp(-Math.pow((d - 22) / (meltRadius * 0.48), 2));
            const dm = Math.min(dockLedge.heights[i], baseMelt * radialFactor * (0.82 + 0.36 * hash01(i)));
            if (dm > 0.001) {
              dockLedge.heights[i] -= dm;
              dockLedge.fresh[i] = Math.min(dockLedge.fresh[i], dockLedge.heights[i]);
              dockLedge.dirtyDelta += dm * 0.85;
              if (d < 42) dockLedge.urgentDirty = true;
              meltedNear = true;
            }
          }
          // 融雪边缘袅袅冒起白色水汽
          if (meltedNear && Math.random() < (2.4 + fireplace * 3.0) * dt) {
            const side = Math.random() < 0.5 ? -1 : 1;
            const sx = fireX + side * (22 + Math.random() * Math.min(72, meltRadius * 0.55));
            const sb = clamp(Math.round((sx - dockLedge.x) / BIN_PX), 1, dockLedge.bins - 2);
            this._spawnPuff(sx, dockLedge.y - dockLedge.renderH[sb] - 2, h.flameLean * 16, -24 - Math.random() * 14, 4.2, 0.72);
          }

          // 空中雪花飘进火堆上方热柱时直接蒸发化作轻雾！
          const plumeW = 44 + power * 18;
          const plumeTop = fireY - (78 + power * 36);
          for (let fi = 0; fi < this.flakes.length; fi++) {
            const fl = this.flakes[fi];
            if (fl.y > plumeTop && fl.y < fireY + 4 && Math.abs(fl.x - fireX) < plumeW) {
              if (Math.random() < 0.28) {
                this._spawnPuff(fl.x, fl.y, h.flameLean * 18, -28, 3.2, 0.42);
              }
              fl.y = -12 - Math.random() * 40;
              fl.x = Math.random() * this.width;
            }
          }

          // 滚进火堆的 Dock 大雪球：瞬间滋滋融化、喷出大片蒸汽、并暂时把火苗压矮一点！
          for (let si = this.snowballs.length - 1; si >= 0; si--) {
            const sb = this.snowballs[si];
            if (sb.winId !== dockLedge.id) continue;
            const sDist = Math.abs(sb.x - fireX);
            if (sDist < sb.radius + 32) {
              sb.mass = Math.max(0, sb.mass - (195 + power * 90) * dt);
              h.steamDamp = Math.min(0.62, h.steamDamp + dt * 2.4);
              if (Math.random() < 0.65) {
                this._spawnPuff(
                  sb.x + (Math.random() - 0.5) * sb.radius,
                  fireY - sb.radius * 0.8,
                  (Math.random() - 0.5) * 32,
                  -38 - Math.random() * 24,
                  5.2,
                  0.65
                );
              }
              if (sb.mass < 14) {
                this.snowballs.splice(si, 1);
              }
            } else if (sDist < meltRadius) {
              sb.mass = Math.max(0, sb.mass - 22 * power * dt);
              if (sb.mass < 12) this.snowballs.splice(si, 1);
            }
          }
        } else if (this.season === 'autumn') {
          // 1C. 秋叶「暖炉炭火」：炭火正下方清空干叶，热气流托举空中飘落的红叶/银杏叶盘旋上升！
          for (let i = 1; i < dockLedge.bins - 1; i++) {
            const d = Math.abs(dockLedge.x + i * BIN_PX - fireX);
            if (d < 30 && dockLedge.heights[i] > 0.1) {
              dockLedge.heights[i] = Math.max(0, dockLedge.heights[i] - 10 * dt);
              dockLedge.urgentDirty = true;
            }
          }
          const plumeW = 68 + power * 24;
          const plumeTop = fireY - (115 + power * 45);
          for (let fi = 0; fi < this.flakes.length; fi++) {
            const fl = this.flakes[fi];
            if (fl.y > plumeTop && fl.y < fireY + 4 && Math.abs(fl.x - fireX) < plumeW) {
              fl.gustVy = Math.max(-135, (fl.gustVy || 0) - (165 + power * 75) * dt);
              fl.gustVx = clamp((fl.gustVx || 0) + (h.flameLean * 65 + Math.sin(this.time * 4 + fi) * 38) * dt, -140, 140);
            }
          }
        }

        // 1D. Dock 来客与音效摆件安全错身 + 围炉互动：绝不与底座重叠，动物凑近取暖，冬日小雪人靠太近会发抖融化！
        for (let pi = 0; pi < this.perchedProps.length; pi++) {
          const p = this.perchedProps[pi];
          if (p.winId !== dockLedge.id) continue;
          const px = dockLedge.x + (typeof p.posBin === 'number' ? p.posBin : p.bin) * BIN_PX;
          const diff = fireX - px;
          const dist = Math.abs(diff);
          const dirToFire = diff >= 0 ? 1 : -1;

          if (p.kind === 'snowman' && this.season === 'winter') {
            if (dist < 92) {
              // 小雪人靠火太近：轻微发抖冒水汽，缓慢融化变小！
              p.tilt = Math.sin(this.time * 22 + pi) * 0.075;
              p.grow = Math.max(0.28, p.grow - 0.045 * power * dt);
              if (Math.random() < 1.8 * dt) {
                this._spawnPuff(px, fireY - 14 * p.grow, -dirToFire * 12, -22, 3.6, 0.55);
              }
            }
          } else if (p.kind === 'cat' || p.kind === 'squirrel' || p.kind === 'robin' || p.kind === 'swallow') {
            if (dist < 32) {
              // 离火苗太近会被烫到或被推开的炉火挤到，立刻机灵跳开让出位置！
              p.facing = -dirToFire;
              p.vx = -dirToFire * (75 + Math.abs(h.vx || 0) * 0.5);
              if ((p.hopY || 0) === 0) p.hopVy = 95;
            } else if (dist >= 44 && dist < 195 && p.state === 'idle') {
              // 惬意面向火堆烤火；若稍远偶尔踱步靠近到舒适距离（48~68px）
              p.facing = dirToFire;
              if (dist > 78 && Math.random() < 0.25 * dt) {
                p.state = 'move';
                p.stateTimer = Math.min(1.1, (dist - 58) / 48);
                p.moveSpeed = p.kind === 'cat' ? 10 : 16;
              }
            }
          } else if (dist < 28) {
            // 若把火炉直接推向 Dock 上的摆件（松树/雪人等），温柔将摆件轻轻挤开避免穿模
            p.vx = (p.vx || 0) - dirToFire * 65;
          }
        }
      } else if (this.season === 'spring') {
        // 春日屋檐细雨丝 + Dock 青石水钵泛起同心水纹
        const wantRain = Math.round(14 + fireplace * 46);
        while (this.springRain.length < wantRain) {
          this.springRain.push({
            x: Math.random() * (this.width + 120) - 60,
            y: -Math.random() * this.height * 0.4,
            len: 10 + Math.random() * 12,
            vy: 380 + Math.random() * 180,
            vx: -45 - wind * 110,
            alpha: 0.16 + Math.random() * 0.22,
          });
        }
        h.rippleTimer -= dt;
        if (h.rippleTimer <= 0 && h.ripples.length < 5) {
          h.rippleTimer = 0.28 + Math.random() * (0.55 - fireplace * 0.28);
          h.ripples.push({
            ox: (Math.random() - 0.5) * 18,
            r: 1.2,
            maxR: 9 + Math.random() * 6,
            alpha: 0.72,
          });
        }
      } else if (this.season === 'summer') {
        // 夏夜青瓷香炉：袅袅轻烟与青蛙欢快鼓腮、萤火虫绕香飞舞
        if (Math.random() < (2.2 + fireplace * 3.0) * dt) {
          this._spawnPuff(fireX + 2, fireY - 12, h.flameLean * 18, -18 - Math.random() * 10, 3.0, 0.95);
        }
        for (let i = 0; i < this.perchedProps.length; i++) {
          const p = this.perchedProps[i];
          if (p.kind === 'frog' && p.state === 'idle') {
            p.stateTimer -= fireplace * 0.45 * dt;
          }
        }
      }
    }

    // 步进春日水钵同心涟漪
    for (let ri = h.ripples.length - 1; ri >= 0; ri--) {
      const rp = h.ripples[ri];
      rp.r += 16 * dt;
      rp.alpha = Math.max(0, 1 - rp.r / rp.maxR) * 0.72;
      if (rp.r >= rp.maxR) h.ripples.splice(ri, 1);
    }

    // 步进火星粒子
    for (let i = this.hearthEmbers.length - 1; i >= 0; i--) {
      const e = this.hearthEmbers[i];
      e.life += dt;
      e.phase += dt * 5.2;
      e.x += (e.vx + Math.sin(e.phase) * 20) * dt;
      e.y += e.vy * dt;
      if (e.life >= e.maxLife || e.y < -20) {
        this.hearthEmbers.splice(i, 1);
      }
    }

    // 步进春日斜雨丝
    for (let i = this.springRain.length - 1; i >= 0; i--) {
      const r = this.springRain[i];
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      if (r.y > this.height + 20 || this.season !== 'spring' || fireplace <= 0.04) {
        if (this.season === 'spring' && fireplace > 0.04) {
          r.x = Math.random() * (this.width + 160) - 40;
          r.y = -18 - Math.random() * 60;
          r.vx = -45 - wind * 110;
        } else {
          this.springRain.splice(i, 1);
        }
      }
    }

    // 2. 第二轨强风联动：高风速时周期性阵风吹起窗沿浮雪/花瓣/干叶（吹起量与颗粒数随局部积厚递增）
    if (wind > 0.45 && this.season !== 'summer' && this.time >= this.nextWindSweepAt) {
      this.nextWindSweepAt = this.time + (1.4 - wind * 0.75);
      const gustSign = Math.sin(this.time * 0.34) >= 0 ? 1 : -1;
      for (const ledge of this.ledges.values()) {
        if (!ledge.isDock && ledge.y < this.menuBarBottom + 10) continue;
        const b = clamp(Math.floor(Math.random() * (ledge.bins - 8)) + 4, 4, ledge.bins - 5);
        if (ledge.vis[b] && ledge.heights[b] > 1.2) {
          const take = clamp(ledge.heights[b] * (0.14 + wind * 0.14), 0.4, 7.5);
          ledge.heights[b] -= take;
          ledge.urgentDirty = true;
          const emitN = clamp(Math.round(take / 1.45), 1, 4);
          const eachMass = take / emitN;
          for (let ei = 0; ei < emitN; ei++) {
            this._emitSnowParcel(
              ledge.x + b * BIN_PX + (Math.random() - 0.5) * 6,
              ledge.y - ledge.heights[b] - 2,
              eachMass,
              gustSign * (85 + wind * 165) + (Math.random() - 0.5) * 35,
              -(35 + wind * 65 + Math.random() * 22),
              0,
              0.25,
              true
            );
          }
        }
      }
    }

    // 3. 第三轨八音盒联动：飘浮微光音符 + 全屏来客随 74 BPM 轻快律动！
    if (musicBox > 0.04) {
      const beatWave = Math.sin(this.time * 4.05);
      for (let i = 0; i < this.perchedProps.length; i++) {
        const p = this.perchedProps[i];
        if (p.state === 'idle' && (p.hopY || 0) === 0) {
          p.tilt = clamp((p.tilt || 0) * 0.85 + beatWave * 0.075 * musicBox, -0.24, 0.24);
          p.scaleY = 1 + Math.abs(beatWave) * 0.045 * musicBox;
        }
      }

      if (this.time >= this.nextMusicNoteAt && this.musicNotes.length < 10) {
        this.nextMusicNoteAt = this.time + (1.9 - musicBox * 0.95);
        let nx = this.width * (0.25 + Math.random() * 0.5);
        let ny = this.height - 65;
        if (this.perchedProps.length > 0) {
          const host = this.perchedProps[Math.floor(Math.random() * this.perchedProps.length)];
          const hLedge = this.ledges.get(host.winId);
          if (hLedge) {
            nx = hLedge.x + (host.posBin ?? host.bin) * BIN_PX;
            ny = hLedge.y - hLedge.renderH[clamp(host.bin, 0, hLedge.bins - 1)] - 26;
          }
        }
        this.musicNotes.push({
          x: nx,
          y: ny,
          vx: (Math.random() - 0.5) * 18,
          vy: -(24 + Math.random() * 18),
          glyph: Math.random() < 0.5 ? '♪' : '♫',
          life: 0,
          maxLife: 2.6 + Math.random() * 1.0,
          phase: Math.random() * Math.PI * 2,
        });
      }
    }

    for (let i = this.musicNotes.length - 1; i >= 0; i--) {
      const m = this.musicNotes[i];
      m.life += dt;
      m.phase += dt * 3.2;
      m.x += (m.vx + Math.sin(m.phase) * 14) * dt;
      m.y += m.vy * dt;
      if (m.life >= m.maxLife) {
        this.musicNotes.splice(i, 1);
      }
    }
  }

  /**
   * 仅绘制在 Dock 栏顶沿的电台实体交互元素（冬：壁炉柴火 / 秋：暖炉炭火盆 / 春：青石接雨钵 / 夏：青瓷小香炉）
   */
  _drawDockRadioElement(ctx, dockLedge) {
    const h = this.dockHearth;
    if (!h || h.appear <= 0.02) return;
    const margin = Math.min(44, dockLedge.w * 0.25);
    const x = clamp(dockLedge.x + dockLedge.w * h.relX, dockLedge.x + margin, dockLedge.x + dockLedge.w - margin);
    const y = dockLedge.y + 1;
    const s = h.appear;
    const lvl = this.radioLevels.fireplace;
    const power = clamp((0.55 + lvl * 0.65 + h.stokeBoost * 0.45) * (1 - h.steamDamp * 0.5), 0.25, 1.75);
    const lean = h.flameLean || 0;
    const t = this.time;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(h.tilt || 0);
    ctx.scale(s, s);

    if (this.season === 'winter') {
      // 1. 温暖壁炉光晕（无 shadowBlur，纯径向渐变，照亮 Dock 表面与周围雪缘）
      const flicker = 0.9 + 0.1 * Math.sin(t * 14.5) + 0.06 * Math.cos(t * 23.1);
      const glowR = Math.max(12, (46 + power * 24) * flicker);
      const glow = ctx.createRadialGradient(lean * 4, -12, 2, lean * 4, -12, glowR);
      glow.addColorStop(0, `rgba(255, 198, 92, ${(0.36 * Math.min(1.2, power)).toFixed(3)})`);
      glow.addColorStop(0.45, `rgba(255, 122, 36, ${(0.18 * Math.min(1.2, power)).toFixed(3)})`);
      glow.addColorStop(1, 'rgba(255, 100, 24, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(lean * 4, -12, glowR, 0, Math.PI * 2);
      ctx.fill();

      // 2. 贴地炭灰暗影底座
      ctx.fillStyle = 'rgba(28, 18, 14, 0.38)';
      ctx.beginPath();
      ctx.ellipse(0, -0.5, 22, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // 3. 三层随风与光标摇曳的立体火舌
      const fh = (19 + power * 12) * flicker;
      const drawFlame = (ox, fw, height, color, phaseOff) => {
        const sway = lean * height * 0.55 + Math.sin(t * 11 + phaseOff) * 2.4;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(ox - fw, -5);
        ctx.bezierCurveTo(ox - fw * 1.15, -5 - height * 0.45, ox + sway * 0.4 - fw * 0.4, -5 - height * 0.8, ox + sway, -5 - height);
        ctx.bezierCurveTo(ox + sway * 0.5 + fw * 0.4, -5 - height * 0.78, ox + fw * 1.15, -5 - height * 0.42, ox + fw, -5);
        ctx.closePath();
        ctx.fill();
      };
      drawFlame(-5, 8.5, fh * 0.82, 'rgba(255, 98, 22, 0.88)', 0.4);
      drawFlame(5, 8.0, fh * 0.76, 'rgba(255, 114, 28, 0.85)', 2.1);
      drawFlame(0, 10.5, fh, 'rgba(255, 142, 34, 0.94)', 0);
      drawFlame(0, 6.8, fh * 0.7, 'rgba(255, 206, 78, 0.96)', 1.2);
      drawFlame(0, 3.6, fh * 0.42, 'rgba(255, 248, 212, 0.98)', 2.6);

      // 4. 交叉叠放的温暖原木柴火（带暗红烧灼炭纹）
      const drawLog = (lx, ly, rot, len) => {
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(rot);
        ctx.fillStyle = '#5c3620';
        ctx.beginPath();
        ctx.roundRect(-len * 0.5, -3.4, len, 6.8, 3);
        ctx.fill();
        ctx.fillStyle = '#7a4a2e';
        ctx.fillRect(-len * 0.42, -2.2, len * 0.84, 1.8);
        // 靠火心一侧泛暖橙炭红
        ctx.fillStyle = `rgba(255, 118, 34, ${(0.55 + 0.2 * Math.sin(t * 9)).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, -1.8, len * 0.22, 1.4, 0, 0, Math.PI * 2);
        ctx.fill();
        // 原木切面年轮
        ctx.fillStyle = '#c89b6e';
        ctx.beginPath();
        ctx.ellipse(len * 0.46, 0, 2.2, 3.1, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      drawLog(-4, -3.8, -0.22, 27);
      drawLog(4, -3.6, 0.24, 26);
      drawLog(0, -2.4, 0.02, 24);
    } else if (this.season === 'autumn') {
      // 秋季 Dock「暖炉炭火盆（日式火钵 + 红亮备长炭 + 烤红薯）」
      const pulse = 0.88 + 0.12 * Math.sin(t * 7.2);
      const glowR = Math.max(12, (38 + power * 18) * pulse);
      const glow = ctx.createRadialGradient(0, -14, 2, 0, -14, glowR);
      glow.addColorStop(0, `rgba(255, 146, 56, ${(0.34 * Math.min(1.2, power)).toFixed(3)})`);
      glow.addColorStop(0.55, `rgba(235, 86, 28, ${(0.14 * Math.min(1.2, power)).toFixed(3)})`);
      glow.addColorStop(1, 'rgba(235, 86, 28, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, -14, glowR, 0, Math.PI * 2);
      ctx.fill();

      // 接触阴影
      ctx.fillStyle = 'rgba(24, 18, 16, 0.34)';
      ctx.beginPath();
      ctx.ellipse(0, -0.5, 18, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // 炭盆陶釉钵体
      ctx.fillStyle = '#3b3536';
      ctx.beginPath();
      ctx.moveTo(-15, -13);
      ctx.quadraticCurveTo(-18, -3, -11, -1);
      ctx.lineTo(11, -1);
      ctx.quadraticCurveTo(18, -3, 15, -13);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#52494a';
      ctx.beginPath();
      ctx.ellipse(0, -13, 15, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();

      // 红亮烧透的炭块
      const coals = [
        [-6, -13.5, 5.2, 2.8],
        [4, -13.8, 5.8, 3.0],
        [-1, -14.8, 5.0, 2.6],
      ];
      for (const [cx, cy, rx, ry] of coals) {
        ctx.fillStyle = '#2d1c19';
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(255, ${Math.round(92 + 52 * pulse)}, 28, ${(0.72 + 0.22 * pulse).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(cx, cy - 0.3, rx * 0.72, ry * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // 炭盆上烤着的迷你红薯
      ctx.save();
      ctx.translate(1, -17.2);
      ctx.rotate(-0.12);
      ctx.fillStyle = '#9c4138';
      ctx.beginPath();
      ctx.ellipse(0, 0, 7.2, 3.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f5c65b';
      ctx.beginPath();
      ctx.ellipse(1, -0.4, 2.2, 1.3, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (this.season === 'spring') {
      // 春季 Dock「青石接雨小水钵」+ 动态雨滴同心水纹
      ctx.fillStyle = 'rgba(24, 34, 46, 0.26)';
      ctx.beginPath();
      ctx.ellipse(0, -0.5, 20, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#73828c';
      ctx.beginPath();
      ctx.moveTo(-18, -8);
      ctx.quadraticCurveTo(-19, -1, -12, -1);
      ctx.lineTo(12, -1);
      ctx.quadraticCurveTo(19, -1, 18, -8);
      ctx.closePath();
      ctx.fill();

      // 水面
      ctx.fillStyle = 'rgba(182, 224, 246, 0.78)';
      ctx.beginPath();
      ctx.ellipse(0, -8, 15.5, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();

      // 动态同心涟漪
      for (let ri = 0; ri < h.ripples.length; ri++) {
        const rp = h.ripples[ri];
        ctx.strokeStyle = `rgba(255, 255, 255, ${rp.alpha.toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(rp.ox, -8, Math.min(14, rp.r), Math.min(3.0, rp.r * 0.24), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      // 飘浮在水面的一小片樱花瓣
      ctx.fillStyle = '#ffb8d0';
      ctx.beginPath();
      ctx.ellipse(5 + Math.sin(t * 1.4) * 1.6, -7.8, 2.8, 1.3, 0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.season === 'summer') {
      // 夏季 Dock「青瓷小香炉」+ 暗红微光火星点
      ctx.fillStyle = 'rgba(16, 28, 26, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, -0.5, 14, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#7ca89b';
      ctx.beginPath();
      ctx.moveTo(-11, -9);
      ctx.quadraticCurveTo(-13, -2, -7, -1);
      ctx.lineTo(7, -1);
      ctx.quadraticCurveTo(13, -2, 11, -9);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#9ac4b6';
      ctx.beginPath();
      ctx.ellipse(0, -9, 10.5, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();

      // 微红香头呼吸点
      const emberAlpha = 0.65 + 0.35 * Math.sin(t * 5.2);
      ctx.fillStyle = `rgba(255, 112, 54, ${emberAlpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(2, -10.2, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawRadioElements(ctx) {
    // 1. 壁炉 / 暖炉上升暖橙火星
    if (this.hearthEmbers.length > 0) {
      ctx.save();
      for (let i = 0; i < this.hearthEmbers.length; i++) {
        const e = this.hearthEmbers[i];
        const t = e.life / e.maxLife;
        const alpha = Math.sin(t * Math.PI) * 0.85;
        const r = e.size * (1 - t * 0.45);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = t < 0.4 ? '#fff1b8' : '#ff9238';
        ctx.beginPath();
        ctx.arc(e.x, e.y, Math.max(0.8, r), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. 春日斜细雨丝
    if (this.springRain.length > 0 && this.season === 'spring') {
      ctx.save();
      ctx.strokeStyle = 'rgba(232, 244, 255, 0.55)';
      ctx.lineWidth = 1.1;
      ctx.lineCap = 'round';
      for (let i = 0; i < this.springRain.length; i++) {
        const r = this.springRain[i];
        ctx.globalAlpha = r.alpha;
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x + r.vx * 0.025, r.y + r.len);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. 八音盒飘浮微光音符
    if (this.musicNotes.length > 0) {
      ctx.save();
      ctx.font = '500 13px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < this.musicNotes.length; i++) {
        const m = this.musicNotes[i];
        const t = m.life / m.maxLife;
        ctx.globalAlpha = Math.sin(t * Math.PI) * 0.72;
        ctx.fillStyle = this.season === 'spring' ? '#ffd2e4' : this.season === 'summer' ? '#e4ffb8' : '#ffe8b8';
        ctx.fillText(m.glyph, m.x, m.y);
      }
      ctx.restore();
    }
  }

  _drawWindowPerchedProps(ctx, ledge) {
    if (!this.easterEggsEnabled || this.perchedProps.length === 0) return;
    if (!ledge.isDock && ledge.y < this.menuBarBottom + 34) return;
    for (let i = 0; i < this.perchedProps.length; i++) {
      const p = this.perchedProps[i];
      if (p.winId !== ledge.id) continue;
      const b = clamp(p.bin, 0, ledge.bins - 1);
      const curTheme = SEASON_THEMES[this.season] || SEASON_THEMES.winter;
      if (!ledge.vis[b]) continue;

      const meta = this.bank.props[p.kind];
      if (!meta) continue;

      const hL = ledge.renderH[Math.max(0, b - 2)];
      const hR = ledge.renderH[Math.min(ledge.bins - 1, b + 2)];
      const slopeAngle = clamp((hL - hR) * 0.04 + (p.tilt || 0), -0.32, 0.32);

      const s = p.grow < 1 ? 1 - Math.pow(1 - p.grow, 3) : 1;
      const w = meta.w * s;
      const h = meta.h * s;
      const posBin = typeof p.posBin === 'number' ? p.posBin : b;
      const wx = ledge.x + posBin * BIN_PX;
      const localSnowH = ledge.renderH[b];
      const snowSink =
        curTheme.accumulates && localSnowH > 0.5 ? Math.min(localSnowH * 0.45, meta.sink) * s : 1;
      const baseGroundY = ledge.y + ledge.archDrop[b] - localSnowH + snowSink;
      const hopOffset = p.hopY || 0;
      const wy = baseGroundY - hopOffset;

      // 真实贴地接触投影（随跳跃高度自然缩小淡化，让所有 Q 版小动物与摆件稳稳“落”在雪面/窗沿上，毫无浮空贴纸感！）
      if (s > 0.15) {
        const shadowScale = clamp(1 - hopOffset / 44, 0.35, 1) * s;
        ctx.fillStyle = `rgba(22, 34, 52, ${(0.24 * shadowScale).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(wx, baseGroundY - 0.5, 10.5 * shadowScale, 2.6 * shadowScale, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // 萤火玻璃罐 / 暖光灯笼自带柔和呼吸暖晕
      if (p.kind === 'fireflyJar' || p.kind === 'lantern') {
        const pulse = 0.65 + 0.35 * Math.sin(this.time * 2.6 + (p.animPhase || 0));
        const glowR = Math.max(4, 24 * s * (0.92 + pulse * 0.14));
        const innerR = Math.min(2, glowR * 0.25);
        const grad = ctx.createRadialGradient(wx, wy - h * 0.5, innerR, wx, wy - h * 0.5, glowR);
        grad.addColorStop(0, p.kind === 'lantern' ? 'rgba(255, 210, 118, 0.42)' : 'rgba(224, 255, 148, 0.44)');
        grad.addColorStop(1, 'rgba(255, 210, 118, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(wx, wy - h * 0.5, glowR, 0, Math.PI * 2);
        ctx.fill();
      }

      if (s > 0.02) {
        ctx.save();
        ctx.translate(wx, wy);
        ctx.rotate(slopeAngle);
        ctx.scale((p.facing || 1) * (p.scaleX || 1) * s, (p.scaleY || 1) * s);
        const localWind = this._windAt(wx, wy, INTENSITY_PRESETS[this.intensity].windAmp);
        try {
          drawChibiVisitor(ctx, p.kind, {
            time: this.time,
            phase: p.animPhase || 0,
            moving: p.state === 'move',
            hopY: p.hopY || 0,
            wind: localWind,
            seed: (p.bin || 0) * 0.37,
          });
        } catch (err) {
          console.error('[窗边雪] 来客绘制异常:', p.kind, err);
        }
        ctx.restore();
      }
    }
  }

  /**
   * 查找坐标 (x, y) 正下方 maxDist 像素内最近的可见窗沿/Dock 表面 Y（用于绘制逼近落点投影）
   */
  _findLandingSurfaceBelow(x, y, maxDist = 170) {
    let bestY = null;
    for (let k = 0; k < this.orderedWindows.length; k++) {
      const win = this.orderedWindows[k];
      const ledge = this.ledges.get(win.id);
      if (!ledge) continue;
      if (!ledge.isDock && ledge.y < this.menuBarBottom + 36) continue;
      if (x < ledge.x + 10 || x > ledge.x + ledge.w - 10) continue;
      const bin = clamp(Math.round((x - ledge.x) / BIN_PX), 2, ledge.bins - 3);
      if (!ledge.vis[bin]) continue;
      const sy = ledge.y + ledge.archDrop[bin] - ledge.renderH[bin];
      if (sy >= y - 4 && sy - y <= maxDist) {
        if (bestY === null || sy < bestY) bestY = sy;
      }
    }
    return bestY;
  }

  _drawFallingProps(ctx) {
    if (this.fallingProps.length === 0) return;
    for (let i = 0; i < this.fallingProps.length; i++) {
      const fp = this.fallingProps[i];

      // 1. 逼近落点投影：随下坠高度逼近下层窗沿/Dock 自然收紧变深，落点空间感极强！
      const shadowY = this._findLandingSurfaceBelow(fp.x, fp.y, 175);
      if (shadowY !== null) {
        const dist = Math.max(0, shadowY - fp.y);
        const t = clamp(1 - dist / 175, 0, 1);
        ctx.fillStyle = `rgba(22, 34, 52, ${(0.26 * t * t).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(fp.x, shadowY - 0.5, 5 + 7 * t, 1.3 + 1.6 * t, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. 围绕真实质心（脚底上方 12px）自然翻滚/翻正 + 朝向保留 + 速度拉伸形变
      ctx.save();
      ctx.translate(fp.x, fp.y - 12);
      ctx.rotate(fp.rot);
      ctx.scale((fp.facing || 1) * (fp.scaleX || 1), fp.scaleY || 1);
      ctx.translate(0, 12);
      drawChibiVisitor(ctx, fp.kind, {
        time: this.time,
        phase: this.time * (fp.kind === 'squirrel' ? 11 : 8.5),
        moving: true,
        hopY: 16,
      });
      ctx.restore();
    }
  }

  _drawFlyingBirds(ctx) {
    if (this.flyingBirds.length === 0) return;
    for (let i = 0; i < this.flyingBirds.length; i++) {
      const fb = this.flyingBirds[i];
      ctx.save();
      ctx.translate(fb.x, fb.y);
      ctx.rotate(fb.tilt || 0);
      ctx.scale(fb.facing || 1, 1);
      drawChibiVisitor(ctx, fb.kind, {
        time: this.time,
        phase: fb.phase,
        moving: true,
        hopY: 18,
      });
      ctx.restore();
    }
  }

  /**
   * 离屏缓存五层立体真雪渲染器：
   * - 仅在扫雪/刮雪（urgentDirty）或积雪明显增长（且每帧最多错峰重烘 1 个窗口！）时才更新该窗口的窄条离屏画布；
   * - 其余 95% 的帧直接用 1 次 GPU 纹理贴图（drawImage）完成整条雪堆绘制，帧耗时从十余毫秒直降至 < 0.3ms！
   */
  _rebakeBudgetUsed = false;
  _urgentBakesThisFrame = 0;

  _drawTexturedLedgeSnow(ctx, ledge, xJitter = 0, yJitter = 0, isPriority = true) {
    const { renderH, archDrop, vis, bins, x: wx, w: ww, cornerRadius, seed } = ledge;
    const baseY = ledge.y + yJitter;

    let peak = 0;
    for (let i = 0; i < bins; i++) {
      if (vis[i] && renderH[i] > peak) peak = renderH[i];
    }
    ledge.cachePeak = peak;
    if (peak < 0.22) return;

    const PAD_X = 4;
    const TOP_PAD = MAX_SNOW_HEIGHT + 4;
    const BOT_PAD = Math.ceil(cornerRadius + 8);
    const logicW = Math.max(16, Math.ceil(ww + PAD_X * 2));
    const logicH = TOP_PAD + BOT_PAD;

    const needResize = !ledge.cacheCanvas || ledge.cacheW !== logicW || ledge.cacheH !== logicH;
    const staggerInterval = 0.085 + (ledge.id % 5) * 0.014;
    const minUrgentInterval = isPriority ? 0.022 : 0.048;
    const canUrgentBake = isPriority || this._urgentBakesThisFrame < 2;
    const wantUrgentBake = canUrgentBake && ledge.urgentDirty && this.time - ledge.lastBakeAt >= minUrgentInterval;
    const wantSoftBake =
      !this._rebakeBudgetUsed &&
      ledge.dirtyDelta >= 0.35 &&
      this.time - ledge.lastBakeAt >= staggerInterval;

    if (needResize || wantUrgentBake || wantSoftBake) {
      if (wantUrgentBake) {
        this._urgentBakesThisFrame += 1;
      }
      if (!wantUrgentBake && !needResize) {
        this._rebakeBudgetUsed = true;
      }
      this._bakeLedgeToCache(ledge, logicW, logicH, PAD_X, TOP_PAD, peak);
      ledge.urgentDirty = false;
      ledge.dirtyDelta = 0;
      ledge.lastBakeAt = this.time;
    }

    if (ledge.cacheCanvas) {
      const srcW = Math.min(ledge.cacheCanvas.width, Math.round(ledge.cacheW * this.dpr));
      const srcH = Math.min(ledge.cacheCanvas.height, Math.round(ledge.cacheH * this.dpr));
      ctx.drawImage(
        ledge.cacheCanvas,
        0,
        0,
        srcW,
        srcH,
        wx - PAD_X + xJitter,
        baseY - TOP_PAD,
        ledge.cacheW,
        ledge.cacheH
      );
    }

    // 实时动态冰晶星芒微闪（仅冬雪专属！樱花瓣和干落叶绝不冒白色冰晶闪光）
    if (this.season === 'winter' && peak > 5.5) {
      const star = this.bank.glintStar;
      for (let idx = 8; idx < bins - 8; idx += 15) {
        if (!vis[idx]) continue;
        const h = renderH[idx];
        if (h < 5.5) continue;
        const phase = Math.sin(this.time * 2.2 + idx * 1.73 + seed * 5.0);
        if (phase < 0.84) continue;
        const gx = wx + idx * BIN_PX + xJitter;
        const gy = baseY + archDrop[idx] - h * (0.68 + 0.24 * hash01(idx));
        const r = 3.0 + (phase - 0.84) * 11;
        ctx.globalAlpha = clamp((phase - 0.84) * 5.2, 0, 0.9);
        ctx.drawImage(star, gx - r, gy - r, r * 2, r * 2);
      }
      ctx.globalAlpha = 1;
    }
  }

  _bakeLedgeToCache(ledge, logicW, logicH, padX, topPad, peak) {
    const { renderH, vis, bins, w: ww, cornerRadius } = ledge;
    const scale = this.dpr;
    const pw = Math.round(logicW * scale);
    const ph = Math.round(logicH * scale);

    if (!ledge.cacheCanvas) {
      ledge.cacheCanvas = document.createElement('canvas');
      ledge.cacheCtx = ledge.cacheCanvas.getContext('2d', { alpha: true });
    }
    // 按 64px 步进分配离屏画布宽度，避免 Dock 放大或窗口微抖时每帧销毁重建 GPU 纹理导致卡顿闪动！
    const allocW = Math.ceil(pw / 64) * 64;
    const allocH = Math.ceil(ph / 32) * 32;
    if (
      ledge.cacheCanvas.width < pw ||
      ledge.cacheCanvas.width > allocW + 192 ||
      ledge.cacheCanvas.height < ph ||
      ledge.cacheCanvas.height > allocH + 64
    ) {
      ledge.cacheCanvas.width = allocW;
      ledge.cacheCanvas.height = allocH;
    }
    ledge.cacheW = logicW;
    ledge.cacheH = logicH;

    const g = ledge.cacheCtx;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, logicW + 4, logicH + 4);

    const cornerBins = Math.ceil((cornerRadius + 10) / BIN_PX);
    let i = 0;
    while (i < bins) {
      while (i < bins && (!vis[i] || renderH[i] < 0.12)) i++;
      if (i >= bins) break;
      const s = Math.max(0, i - 1);
      while (i < bins && vis[i] && renderH[i] >= 0.12) i++;
      const e = Math.min(bins - 1, i);
      if (e - s >= 1) {
        this._fillRichSnowSpan(g, ledge, topPad, peak, s, e, padX, ww, cornerBins);
      }
    }
  }

  _fillRichSnowSpan(ctx, ledge, baseY, peak, s, e, wx, ww, cornerBins) {
    const { renderH, archDrop, capTaper, bins, seed } = ledge;

    const traceSnowBody = (yOffset, lipScale = 1.0) => {
      ctx.beginPath();
      const xStart = wx + Math.min(ww, s * BIN_PX);
      ctx.moveTo(xStart, baseY + archDrop[s] + 1.0 + yOffset);

      let prevX = xStart;
      let prevY = baseY + archDrop[s] - renderH[s] + yOffset;

      for (let idx = s; idx <= e; idx++) {
        const nearEdge = idx - s <= 2 || e - idx <= 2 || idx < cornerBins || idx > bins - 1 - cornerBins;
        if (!nearEdge && (idx - s) % 2 === 1) continue;

        const px = wx + Math.min(ww, idx * BIN_PX);
        const py = baseY + archDrop[idx] - renderH[idx] + yOffset;
        if (idx === s) {
          ctx.lineTo(px, py);
        } else {
          ctx.quadraticCurveTo(prevX, prevY, (prevX + px) * 0.5, (prevY + py) * 0.5);
        }
        prevX = px;
        prevY = py;
      }
      ctx.lineTo(prevX, prevY);

      for (let idx = e; idx >= s; idx--) {
        const nearEdge = idx - s <= 2 || e - idx <= 2 || idx < cornerBins || idx > bins - 1 - cornerBins;
        if (!nearEdge && (e - idx) % 3 !== 0) continue;

        const px = wx + Math.min(ww, idx * BIN_PX);
        const lip = clamp(renderH[idx] * 0.13, 0.6, 2.8) * capTaper[idx] * lipScale;
        ctx.lineTo(px, baseY + archDrop[idx] + lip + yOffset);
      }
      ctx.closePath();
    };

    const theme = SEASON_THEMES[this.season] || SEASON_THEMES.winter;

    // 第 1 层：贴窗接触冷暗缝 + 半透明釉边（随四季自动切换材质氛围）
    traceSnowBody(1.7, 1.15);
    ctx.fillStyle = theme.rimShadow;
    ctx.fill();

    // 第 2 层：次表面散射体积层（冬雪冷蓝 / 春樱柔粉 / 夏萤微露 / 秋叶暖金）
    traceSnowBody(0, 1.0);
    const bodyGrad = ctx.createLinearGradient(0, baseY - Math.max(9, peak), 0, baseY + ledge.cornerRadius * 0.45 + 3.5);
    bodyGrad.addColorStop(0, theme.bodyStops[0]);
    bodyGrad.addColorStop(0.38, theme.bodyStops[1]);
    bodyGrad.addColorStop(0.74, theme.bodyStops[2]);
    bodyGrad.addColorStop(1, theme.bodyStops[3]);
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    // 第 3 层：无缝微粒纹理贴图叠加
    if (this.grainPattern) {
      ctx.fillStyle = this.grainPattern;
      ctx.fill();
    }

    // 第 4 层：三维水平法线斜率明暗塑造
    if (peak > 2.2) {
      ctx.fillStyle = theme.shadeColor;
      ctx.beginPath();
      for (let idx = s + 2; idx <= e - 2; idx += 2) {
        const hPrev = renderH[idx - 2];
        const hCurr = renderH[idx];
        const drop = hPrev - hCurr;
        if (drop <= 0.55 || hCurr < 1.2) continue;

        const x0 = wx + (idx - 2) * BIN_PX;
        const x1 = wx + idx * BIN_PX;
        const y0 = baseY + archDrop[idx - 2] - hPrev;
        const y1 = baseY + archDrop[idx] - hCurr;
        const depthH = clamp(drop * 2.1, 1.8, Math.min(hCurr, 9.5));

        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x1, y1 + depthH);
        ctx.lineTo(x0, y0 + depthH * 0.55);
        ctx.closePath();
      }
      ctx.fill();

      ctx.strokeStyle = theme.litColor;
      ctx.lineWidth = 1.45;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      let drawingLit = false;
      for (let idx = s; idx <= e; idx++) {
        const h = renderH[idx];
        const hNext = renderH[Math.min(e, idx + 1)];
        // 迎光上坡或雪峰顶冠受光更亮
        const isLit = h >= 0.6 && hNext - h >= -0.85;
        const px = wx + Math.min(ww, idx * BIN_PX);
        const py = baseY + archDrop[idx] - h + 0.45;
        if (isLit) {
          if (!drawingLit) {
            ctx.moveTo(px, py);
            drawingLit = true;
          } else {
            ctx.lineTo(px, py);
          }
        } else {
          drawingLit = false;
        }
      }
      ctx.stroke();
    }

    // 第 5 层：春樱/秋叶专属层叠真实花瓣与落叶轮廓贴饰（只在离屏烘焙时绘制，0 运行时帧耗时，单瓣落地即可真实可见！）
    if ((this.season === 'spring' || this.season === 'autumn') && peak > 0.45) {
      const leafFrames = this.season === 'spring' ? this.bank.sakuraFrames : this.bank.autumnFrames;
      const stepBins = this.season === 'spring' ? 3 : 4;
      for (let idx = s + 1; idx < e; idx += stepBins) {
        const h = renderH[idx];
        if (h < 0.45) continue;
        const px = wx + Math.min(ww, idx * BIN_PX);
        const topY = baseY + archDrop[idx] - h;
        const n = hash01(idx * 13.7 + seed * 9.1);
        const thinScale = h < 1.6 ? 0.78 + (h / 1.6) * 0.22 : 1;
        const r = (this.season === 'spring' ? 5.2 + n * 2.6 : 6.6 + n * 3.4) * thinScale;
        ctx.save();
        ctx.translate(px, topY + Math.min(h * 0.4, 3.5));
        ctx.rotate((n - 0.5) * 2.6);
        ctx.globalAlpha = h < 1.6 ? 0.65 + (h / 1.6) * 0.23 : 0.88;
        ctx.drawImage(leafFrames[idx % 3], -r, -r, r * 2, r * 2);
        ctx.restore();
      }
    }
  }
}
