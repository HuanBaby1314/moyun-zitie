/**
 * 识字涂色 · 找字涂色页生成器
 *
 * 版式（对齐公众号样张，黑白打印友好）：
 *   大标题「幼儿识字启蒙」+ 副标题「找出"X"字并涂色」
 *   + 页面中央目标大字（实心 / 空心涂色 / 圆底三种变体）
 *   + 四周散布 26~30 个小圆圈字，目标字混入其中，找到并涂色。
 *
 * 生成算法要点：
 *  1. 干扰字按「同主题优先」：目标字命中预设主题时，干扰字取该主题其余字；
 *     未命中时取用户输入的其余字 + 学前常见字兜底池 —— 同类字混排才能练"辨形辨义"。
 *  2. 圆圈布局用「抖动网格」：6 列 × 7 行的均匀网格加随机抖动，
 *     跳过与中央大字重叠的格子，再随机取样 —— 保证不重叠又像手散落的。
 *  3. 中央大字用 hanzi-writer 笔画路径渲染：空心 = 白底 + 粗黑描边（真涂色轮廓），
 *     比"字体描边"更贴近样张的圆润轮廓，且跨平台形状一致。
 */

const CHAR_FONT = '"Kaiti SC", "STKaiti", "KaiTi", "BiauKai", "DFKai-SB", serif';

/** 预设主题（网站内预设；目标字命中主题时干扰字取同主题） */
export const COLORING_THEMES = [
  { name: '颜色', chars: '红黄蓝绿白粉黑灰棕紫' },
  { name: '反义词', chars: '多少大小长短高低方圆好坏' },
  { name: '数字', chars: '一二三四五六七八九十' },
  { name: '方位', chars: '上下左右前后里外中间' },
  { name: '自然', chars: '山水火木土日月光云风雨雪电天地' },
  { name: '动物', chars: '马牛羊鱼鸟虫猫狗鸡鸭' },
  { name: '身体', chars: '人口手足耳目心头' },
];

/** 未命中主题时的常见字兜底池 */
const COMMON_POOL =
  '一二三四五六七八九十上下左右大小多少长短高低方圆好坏' +
  '山水火木土日月天云风雨雪电人口手足耳目心头' +
  '猫狗鸟鱼虫马牛羊鸡鸭男女王田力叶片花果';

/* ---------- 版式常量（mm） ---------- */
const PAGE_W = 210;
const PAGE_H = 297;
const CENTER_X = 105;
const CENTER_Y = 172;
const CENTER_HALF = { solid: 40, outline: 41, disc: 48 };   // 中央字半宽（含安全边）
const CIRCLE_R = 8.75;                                      // 小圆半径 Ø17.5mm
const CIRCLE_GAP = 2.2;                                     // 圆与圆最小间隙

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickThemePool(target, extraChars) {
  const theme = COLORING_THEMES.find((t) => t.chars.includes(target));
  if (theme) {
    return theme.chars.split('').filter((c) => c !== target);
  }
  const pool = Array.from(new Set((extraChars || []).filter((c) => c && c !== target)));
  pool.push(...COMMON_POOL.split('').filter((c) => c !== target && !pool.includes(c)));
  return pool;
}

/**
 * 抖动网格散布：
 * 候选格 → 剔除与中央字重叠 → 随机取 K 个 → 布置目标字与干扰字。
 * 返回 [{x, y, char, isTarget}]，x/y 为圆心坐标（mm）。
 */
function scatterCircles(target, pool, centerStyle, rand) {
  const half = CENTER_HALF[centerStyle] || 40;
  const cellW = 31.8, cellH = 33;
  const x0 = 9 + cellW / 2, y0 = 57 + cellH / 2;
  const candidates = [];
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 7; j++) {
      const jx = (rand() * 2 - 1) * 7.2;
      const jy = (rand() * 2 - 1) * 7.4;
      const x = Math.min(200, Math.max(10, x0 + i * cellW + jx));
      const y = Math.min(288, Math.max(58, y0 + j * cellH + jy));
      // 与中央大字的圆形安全区判断（圆心距 < 半宽 + 小圆半径 + 间隙则弃用）
      const d = Math.hypot(x - CENTER_X, y - CENTER_Y);
      if (d < half + CIRCLE_R + CIRCLE_GAP) continue;
      candidates.push({ x, y });
    }
  }
  // 随机取样 26~29 个：贪心接受，保证圆圈之间不重叠（含随机顺序的自然散布感）
  const want = 26 + Math.floor(rand() * 4);
  for (let i = candidates.length - 1; i > 0; i--) {
    const k = Math.floor(rand() * (i + 1));
    [candidates[i], candidates[k]] = [candidates[k], candidates[i]];
  }
  const minDist = CIRCLE_R * 2 + CIRCLE_GAP;
  const cells = [];
  for (const c of candidates) {
    if (cells.length >= want) break;
    if (cells.every((o) => Math.hypot(c.x - o.x, c.y - o.y) >= minDist)) cells.push(c);
  }

  // 目标字出现 6~8 个，随机分布
  const targetCount = Math.min(6 + Math.floor(rand() * 3), cells.length);
  const targetIdx = new Set();
  while (targetIdx.size < targetCount) targetIdx.add(Math.floor(rand() * cells.length));

  // 干扰字：洗牌袋 + 避免与上一个相同
  const bag = [];
  const nextDistractor = () => {
    if (!bag.length) {
      bag.push(...pool.slice());
      for (let i = bag.length - 1; i > 0; i--) {
        const k = Math.floor(rand() * (i + 1));
        [bag[i], bag[k]] = [bag[k], bag[i]];
      }
    }
    return bag.pop();
  };
  let last = '';
  return cells.map((c, i) => {
    const isTarget = targetIdx.has(i);
    let ch = target;
    if (!isTarget) {
      for (let tries = 0; tries < 3 && pool.length; tries++) {
        ch = nextDistractor();
        if (ch !== last) break;
      }
      last = ch;
    }
    return { x: c.x, y: c.y, char: ch, isTarget };
  });
}

/** 中央大字：hanzi-writer 路径优先，无数据时回退字体描边 */
function buildCenterChar(char, style, charData) {
  const data = charData && charData.get(char);
  const size = style === 'disc' ? 88 : 76;
  const el = document.createElement('div');
  el.className = `cl-center cl-center--${style}`;

  if (style === 'disc') {
    const disc = document.createElement('div');
    disc.className = 'cl-disc';
    disc.appendChild(buildCharGlyph(char, 'solid', data));
    el.appendChild(disc);
    return el;
  }
  el.appendChild(buildCharGlyph(char, style, data));
  return el;
}

function buildCharGlyph(char, style, data) {
  // 有笔画数据：真路径轮廓，跨平台一致
  if (data && data.strokes && data.strokes.length) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 -900 1024 1024');
    svg.classList.add('cl-glyph');
    const solid = style === 'solid';
    const paths = data.strokes.map((d) =>
      `<path d="${d}" fill="${solid ? '#1c1c1c' : '#ffffff'}" stroke="${solid ? 'none' : '#1c1c1c'}" stroke-width="${solid ? 0 : 17}" stroke-linejoin="round" stroke-linecap="round"/>`
    ).join('');
    svg.innerHTML = `<g transform="scale(1,-1)">${paths}</g>`;
    return svg;
  }
  // 无数据回退：字体字 + paint-order 粗描边
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 1024 1024');
  svg.classList.add('cl-glyph');
  const solid = style === 'solid';
  svg.innerHTML = `<text x="512" y="790" text-anchor="middle" font-size="900" font-family='${CHAR_FONT.replace(/"/g, '&quot;')}' fill="${solid ? '#1c1c1c' : '#ffffff'}" stroke="${solid ? 'none' : '#1c1c1c'}" stroke-width="${solid ? 0 : 20}" paint-order="stroke" stroke-linejoin="round">${char}</text>`;
  return svg;
}

/** 构建单页 A4 */
function buildPage(target, { centerStyle, pool, charData, pageNo, totalPages }) {
  const page = document.createElement('div');
  page.className = 'a4-page coloring-page';

  const title = document.createElement('div');
  title.className = 'cl-title';
  title.textContent = '幼儿识字启蒙';
  page.appendChild(title);

  const subtitle = document.createElement('div');
  subtitle.className = 'cl-subtitle';
  subtitle.textContent = `找出“${target}”字并涂色`;
  page.appendChild(subtitle);

  page.appendChild(buildCenterChar(target, centerStyle, charData));

  const rand = mulberry32(pageNo * 7919 + target.charCodeAt(0));
  scatterCircles(target, pool, centerStyle, rand).forEach((c) => {
    const circle = document.createElement('div');
    circle.className = 'cl-circle' + (c.isTarget ? ' cl-circle--target' : '');
    circle.style.left = `${c.x - CIRCLE_R}mm`;
    circle.style.top = `${c.y - CIRCLE_R}mm`;
    circle.textContent = c.char;
    page.appendChild(circle);
  });

  const pn = document.createElement('div');
  pn.className = 'cl-page-no';
  pn.textContent = `${pageNo} / ${totalPages}`;
  page.appendChild(pn);
  return page;
}

/**
 * 渲染识字涂色页。
 * @param {string[]} targets 目标字列表（每字一页）
 * @param {object} opts { container, centerStyle: 'auto'|'solid'|'outline'|'disc', extraChars }
 * @returns {Promise<number>} 页数
 */
export async function renderColoringPages(targets, { container, centerStyle = 'auto', extraChars = [], charData }) {
  container.innerHTML = '';
  if (!targets.length) {
    container.innerHTML = '<div style="padding:60px;color:#9aa;font-size:14px">请输入要练习的汉字，或点击上方预设主题</div>';
    return 0;
  }
  const AUTO_CYCLE = ['outline', 'solid', 'disc'];
  let pageNo = 0;
  for (const target of targets) {
    const style = centerStyle === 'auto' ? AUTO_CYCLE[pageNo % AUTO_CYCLE.length] : centerStyle;
    const pool = pickThemePool(target, extraChars);
    container.appendChild(buildPage(target, { centerStyle: style, pool, charData, pageNo: pageNo + 1, totalPages: targets.length }));
    pageNo++;
  }
  return targets.length;
}

/** 目标字抽取：保留输入顺序、去重、限制页数 */
export function extractColoringTargets(text, limit = 12) {
  const out = [];
  for (const ch of Array.from(text || '')) {
    if (/[\u4e00-\u9fff]/.test(ch) && !out.includes(ch)) {
      out.push(ch);
      if (out.length >= limit) break;
    }
  }
  return out;
}
