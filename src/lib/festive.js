/**
 * 墨韵字帖 · 轻量节日主题（圣诞）
 *
 * 设计约定：
 * - 开关位于全局层 .topbar-actions，所有 tab 恒定可见，不改变任何全局控件显隐。
 * - 元素只落在顶栏与全屏轻雪花层，不覆盖 A4 纸面、按钮与悬浮工具组。
 * - 打印（@media print）与导出（body.exporting）时完全隐藏并暂停动画。
 * - 素材来自 OpenMoji（CC BY-SA 4.0），已重映射为墨韵字帖配色，见 public/xmas/。
 */
const KEY = 'moyun_festive_v1';
const BASE = `${import.meta.env.BASE_URL}xmas/`;
const DECOR = [
  ['tree', '圣诞树'],
  ['gift', '礼物'],
  ['sock', '圣诞袜'],
  ['reindeer', '麋鹿'],
  ['sleigh', '雪橇'],
  ['santa', '圣诞老人'],
  ['snowman', '雪人'],
];

function readMode() {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'on' || v === 'off' || v === 'auto' ? v : 'auto';
  } catch (e) { return 'auto'; }
}

function writeMode(mode) {
  try { localStorage.setItem(KEY, mode); } catch (e) { /* 隐私模式静默降级 */ }
}

function inChristmasSeason() {
  const d = new Date();
  return d.getMonth() === 11 && d.getDate() >= 1 && d.getDate() <= 26;
}

function isActive(mode) {
  return mode === 'on' || (mode === 'auto' && inChristmasSeason());
}

function el(tag, cls, html) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
}

function buildHat() {
  const brand = document.querySelector('.brand-seal');
  if (!brand || document.querySelector('.xmas-hat')) return;
  const hat = el('img', 'xmas-hat');
  hat.src = `${BASE}hat.svg`;
  hat.alt = '';
  hat.setAttribute('aria-hidden', 'true');
  brand.appendChild(hat);
}

function buildDecorStrip(actions) {
  if (document.querySelector('.xmas-deco-strip')) return;
  const strip = el('div', 'xmas-deco-strip');
  strip.setAttribute('aria-hidden', 'true');
  for (const [name, label] of DECOR) {
    const img = el('img', `xmas-deco-item xmas-deco--${name}`);
    img.src = `${BASE}${name}.svg`;
    img.alt = label;
    img.title = label;
    strip.appendChild(img);
  }
  actions.parentElement.insertBefore(strip, actions);
}

function buildToggle(actions) {
  if (document.querySelector('#btn-festive')) return null;
  const btn = el('button', 'btn btn-ghost btn-festive');
  btn.id = 'btn-festive';
  btn.type = 'button';
  btn.setAttribute('aria-label', '节日主题设置');
  btn.setAttribute('aria-haspopup', 'menu');
  btn.setAttribute('aria-expanded', 'false');
  btn.innerHTML = `<img src="${BASE}tree.svg" alt="" class="xmas-btn-ico"><span class="btn-label"> 节日</span>`;

  const menu = el('div', 'xmas-menu');
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  menu.innerHTML = `
    <div class="xmas-menu-title">圣诞主题</div>
    <button type="button" role="menuitemradio" data-mode="auto">自动 <small>12/1 – 12/26</small></button>
    <button type="button" role="menuitemradio" data-mode="on">开启</button>
    <button type="button" role="menuitemradio" data-mode="off">关闭</button>
    <div class="xmas-menu-credit">节日插画：OpenMoji · CC BY-SA 4.0</div>
  `;
  btn.appendChild(menu);
  actions.insertBefore(btn, actions.firstChild);
  return btn;
}

/* ---------- 轻雪花 Canvas ---------- */
function makeSnow() {
  const canvas = el('canvas', 'xmas-snow');
  canvas.id = 'xmas-snow';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  let flakes = [];
  let raf = 0;
  let last = 0;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const density = () => (window.innerWidth < 768 ? 18 : window.innerWidth < 1200 ? 28 : 42);
  const TONES = ['150, 180, 198', '184, 162, 148', '198, 105, 92'];

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = density();
    flakes = Array.from({ length: n }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: 1.8 + Math.random() * 2.2,
      vy: 14 + Math.random() * 22,
      vx: -6 + Math.random() * 12,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.42 + Math.random() * 0.36,
      tone: TONES[Math.floor(Math.random() * TONES.length)],
    }));
  }

  function draw(ts) {
    raf = requestAnimationFrame(draw);
    if (document.body.classList.contains('exporting') || document.hidden) { last = ts; return; }
    const dt = Math.min((ts - last) / 1000 || 0, 0.05);
    last = ts;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (const f of flakes) {
      f.phase += dt * 1.1;
      f.y += f.vy * dt;
      f.x += (f.vx + Math.sin(f.phase) * 9) * dt;
      if (f.y > window.innerHeight + 8) { f.y = -8; f.x = Math.random() * window.innerWidth; }
      if (f.x < -8) f.x = window.innerWidth + 8;
      if (f.x > window.innerWidth + 8) f.x = -8;
      if (f.r > 2.8) {
        // 大雪花：细六角枝，旋转缓慢，形态更像雪
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.phase * 0.25);
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = k * Math.PI / 3;
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * f.r * 1.7, Math.sin(a) * f.r * 1.7);
        }
        ctx.strokeStyle = `rgba(${f.tone}, ${f.alpha})`;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${f.tone}, ${f.alpha})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(255, 255, 255, ${Math.min(1, f.alpha + 0.2)})`;
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
    }
  }

  function start() {
    if (reduced || canvas.dataset.running === '1') return;
    canvas.dataset.running = '1';
    resize();
    last = performance.now();
    raf = requestAnimationFrame(draw);
  }
  function stop() {
    if (canvas.dataset.running !== '1') return;
    delete canvas.dataset.running;
    cancelAnimationFrame(raf);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  window.addEventListener('resize', () => { if (canvas.dataset.running === '1') resize(); });
  return { start, stop };
}

export function initFestive() {
  const actions = document.querySelector('.topbar-actions');
  if (!actions) return;
  buildHat();
  buildDecorStrip(actions);
  const btn = buildToggle(actions);
  const snow = makeSnow();
  let mode = readMode();

  function sync() {
    const active = isActive(mode);
    document.body.classList.toggle('festive-on', active);
    if (btn) {
      btn.classList.toggle('is-on', active);
      btn.setAttribute('aria-label', active ? '关闭圣诞主题' : '开启圣诞主题');
      for (const item of btn.querySelectorAll('[data-mode]')) {
        const checked = item.dataset.mode === mode;
        item.setAttribute('aria-checked', String(checked));
        item.classList.toggle('is-selected', checked);
      }
    }
    active ? snow.start() : snow.stop();
  }

  if (btn) {
    const menu = btn.querySelector('.xmas-menu');
    btn.addEventListener('click', (e) => {
      const item = e.target.closest('[data-mode]');
      if (item) {
        mode = item.dataset.mode;
        writeMode(mode);
        sync();
        menu.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        return;
      }
      if (e.target.closest('.xmas-menu')) return;
      menu.hidden = !menu.hidden;
      btn.setAttribute('aria-expanded', String(!menu.hidden));
    });
    document.addEventListener('click', (e) => {
      if (!btn.contains(e.target) && !menu.hidden) {
        menu.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !menu.hidden) {
        menu.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
      }
    });
  }
  sync();
}
