import HanziWriter from 'hanzi-writer';

/**
 * 笔顺 / 笔画数据服务
 * 数据源：hanzi-writer-data（本地 public/hanzi-data，避免 CDN 依赖）
 * 坐标系：1024 x 1024，y 轴向上（原点左下）；strokes 为填充路径，medians 为书写轨迹
 */

const cache = new Map();
const BASE = `${import.meta.env.BASE_URL}hanzi-data/`;

/** 加载单字数据，带缓存。返回 { strokes, medians, strokeCount } 或 null */
export async function fetchCharData(char) {
  if (cache.has(char)) return cache.get(char);
  try {
    const url = `${BASE}${encodeURIComponent(char)}.json`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const result = {
      strokes: data.strokes || [],
      medians: data.medians || [],
      strokeCount: (data.strokes || []).length,
    };
    cache.set(char, result);
    return result;
  } catch {
    cache.set(char, null);
    return null;
  }
}

/** 批量加载，返回 Map<char, data> */
export async function fetchCharsData(chars) {
  const unique = Array.from(new Set(chars));
  const entries = await Promise.all(unique.map(async (c) => [c, await fetchCharData(c)]));
  return new Map(entries);
}

/** 由笔画路径生成描红字的 SVG 内部路径（供字帖格子使用） */
export function buildStrokePaths(data) {
  if (!data || !data.strokes) return '';
  return data.strokes.map((d) => `<path d="${d}"/>`).join('');
}

/**
 * 计算把 1024 坐标映射到画布的 transform。
 * 必须与 hanzi-writer 内部 Positioner 完全一致，否则箭头与笔画错位。
 * hanzi-writer 使用固定字符边界 CHARACTER_BOUNDS = [{x:0,y:-124},{x:1024,y:900}]。
 */
export function computeTransform(width, height, padding) {
  const from = { x: 0, y: -124 };
  const to = { x: 1024, y: 900 };
  const preW = to.x - from.x;  // 1024
  const preH = to.y - from.y;  // 1024
  const effectiveWidth = width - 2 * padding;
  const effectiveHeight = height - 2 * padding;
  const scale = Math.min(effectiveWidth / preW, effectiveHeight / preH);
  const xCenteringBuffer = padding + (effectiveWidth - scale * preW) / 2;
  const yCenteringBuffer = padding + (effectiveHeight - scale * preH) / 2;
  const xOffset = -1 * from.x * scale + xCenteringBuffer;
  const yOffset = -1 * from.y * scale + yCenteringBuffer;
  return `translate(${xOffset}, ${height - yOffset}) scale(${scale}, ${-scale})`;
}

/**
 * 生成方向箭头覆盖层（1024 坐标系，套用与笔画相同的 transform）。
 * 每一笔：沿 medians 画虚线 + 末端箭头 + 起点圆点。
 * activeIndex: 正在书写的笔索引；-1 表示常规显示（无高亮）。
 */
function buildArrowOverlay(data, width, height, padding, activeIndex, color, showDashed, showNumbers) {
  const transform = computeTransform(width, height, padding);
  const parts = [];
  data.medians.forEach((pts, i) => {
    if (!pts || pts.length < 2) return;
    const active = i === activeIndex;
    const done = activeIndex >= 0 && i < activeIndex;
    const opacity = activeIndex < 0 ? 0.92 : (active ? 1 : done ? 0.42 : 0.2);
    const c = active ? '#e03424' : color;
    const segs = [];

    // 方向虚线：虚线轨迹 + 末端箭头 + 起点圆点
    if (showDashed) {
      const sw = active ? 16 : 11;
      const dash = pts.map((p) => `${p[0]},${p[1]}`).join(' ');
      const n = pts.length;
      const end = pts[n - 1];
      let prev = pts[n - 2];
      for (let k = n - 2; k >= 0; k--) {
        const dx = end[0] - pts[k][0], dy = end[1] - pts[k][1];
        if (Math.hypot(dx, dy) > 30) { prev = pts[k]; break; }
      }
      let dx = end[0] - prev[0], dy = end[1] - prev[1];
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
      const headLen = 48;
      const wing = 0.52;
      const bx = end[0] - dx * headLen, by = end[1] - dy * headLen;
      const px = -dy, py = dx;
      const p1 = [bx + px * headLen * wing, by + py * headLen * wing];
      const p2 = [bx - px * headLen * wing, by - py * headLen * wing];

      segs.push(`<polyline points="${dash}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="34 26"/>
        <polygon points="${end[0]},${end[1]} ${p1[0]},${p1[1]} ${p2[0]},${p2[1]}" fill="${c}"/>
        <circle cx="${pts[0][0]}" cy="${pts[0][1]}" r="${active ? 15 : 10}" fill="${c}" opacity="0.85"/>`);
    }

    // 笔顺序号：无圆圈，小号数字直接放在该笔轨迹中点（笔画内部）；白色描边保证在深色笔画上清晰
    // 内部再翻转一次抵消外层 Y 翻转，保证数字正立
    if (showNumbers) {
      const mid = pts[Math.floor((pts.length - 1) / 2)];
      const fs = 38;
      segs.push(`<g transform="translate(${mid[0]},${mid[1]}) scale(1,-1)">
        <text x="0" y="${(fs * 0.35).toFixed(1)}" font-size="${fs}" text-anchor="middle" fill="${c}" stroke="#fffdf9" stroke-width="7" paint-order="stroke" stroke-linejoin="round" font-weight="700" font-family="Arial, Helvetica, sans-serif">${i + 1}</text>
      </g>`);
    }

    if (segs.length) parts.push(`<g opacity="${opacity}">${segs.join('')}</g>`);
  });
  return `<svg class="hanzi-arrows" width="${width}" height="${height}" style="position:absolute;inset:0;pointer-events:none;overflow:visible">
    <g transform="${transform}">${parts.join('')}</g>
  </svg>`;
}

/**
 * 笔顺播放器：hanzi-writer + 方向箭头，逐笔同步播放。
 *   const player = new StrokePlayer(container, char, { width, height, autoAnimate, showArrows });
 *   await player.ready;
 *   player.play(); player.quiz(); player.setArrows(bool); player.destroy();
 */
export class StrokePlayer {
  constructor(container, char, options = {}) {
    this.container = container;
    this.char = char;
    this.width = options.width || 260;
    this.height = options.height || 260;
    this.padding = options.padding ?? 8;
    this.showDashed = options.showDashed !== false && options.showArrows !== false;
    this.showNumbers = options.showNumbers !== false;
    this.arrowColor = options.arrowColor || '#b23a2e';
    this.speed = options.speed || 1;
    this.cancelled = false;
    this.data = null;
    this.writer = null;
    this.activeIndex = -1;

    if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
    container.innerHTML = '<div class="hanzi-writer-host"></div>';
    this.host = container.querySelector('.hanzi-writer-host');
    Object.assign(this.host.style, {
      position: 'relative',
      width: `${this.width}px`,
      height: `${this.height}px`,
      margin: '0 auto',
    });

    this.ready = this._init(options);
  }

  async _init(options) {
    const data = await fetchCharData(this.char);
    if (!data) {
      this.host.innerHTML = '<div style="color:#b23a2e;font-size:13px;padding:100px 8px;text-align:center;line-height:1.6">该字暂无笔顺数据<br><span style="color:#999;font-size:11px">可能是生僻字或加载失败，请检查网络后重试</span></div>';
      if (options.onError) options.onError();
      return;
    }
    this.data = data;
    this.writer = HanziWriter.create(this.host, this.char, {
      width: this.width,
      height: this.height,
      padding: this.padding,
      showOutline: true,
      showCharacter: false,
      strokeColor: '#2b2b2b',
      outlineColor: '#d8d8d8',
      drawingColor: '#2b2b2b',
      strokeAnimationSpeed: this.speed,
      delayBetweenStrokes: 120,
      charDataLoader: (ch, onComplete, onError) => {
        fetchCharData(ch).then((d) => {
          if (d) onComplete({ strokes: d.strokes, medians: d.medians });
          else if (onError) onError(new Error('no data'));
        }).catch(onError);
      },
    });
    this._renderArrows(-1);
    if (options.onReady) options.onReady(data);
    if (options.autoAnimate) this.play();
  }

  _renderArrows(activeIndex) {
    if (!this.data) return;
    const old = this.host.querySelector('.hanzi-arrows');
    if (old) old.remove();
    if (this.showDashed || this.showNumbers) {
      this.host.insertAdjacentHTML('beforeend', buildArrowOverlay(this.data, this.width, this.height, this.padding, activeIndex, this.arrowColor, this.showDashed, this.showNumbers));
    }
    this.activeIndex = activeIndex;
  }

  setArrows(on) {
    this.showDashed = !!on;
    this.showNumbers = !!on;
    this._renderArrows(this.activeIndex);
  }

  setDashed(on) {
    this.showDashed = !!on;
    this._renderArrows(this.activeIndex);
  }

  setNumbers(on) {
    this.showNumbers = !!on;
    this._renderArrows(this.activeIndex);
  }

  async play() {
    if (!this.writer || !this.data) return;
    this.cancelled = false;
    try { this.writer.hideCharacter(); } catch {}
    const total = this.data.strokeCount;
    for (let i = 0; i < total; i++) {
      if (this.cancelled) return;
      this._renderArrows(i);
      try { await this.writer.animateStroke(i); } catch {}
      if (this.cancelled) return;
      await new Promise((r) => setTimeout(r, 90));
    }
    if (!this.cancelled) this._renderArrows(-1);
  }

  async quiz() {
    if (!this.writer) return;
    this.cancelled = true;
    this._renderArrows(-1);
    try { this.writer.quiz({ showHintAfterMisses: 2 }); } catch {}
  }

  cancel() {
    this.cancelled = true;
    if (this.writer) { try { this.writer.cancelQuiz(); } catch {} }
  }

  destroy() {
    this.cancel();
    this.container.innerHTML = '';
  }
}

/** 兼容旧调用：返回 StrokePlayer 实例 */
export function createWriter(element, char, options = {}) {
  return new StrokePlayer(element, char, options);
}
