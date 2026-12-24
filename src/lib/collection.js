/**
 * 分级合集：一到六年级 × 拼音/部首/汉字/古诗/文章/故事
 * 数据来自 public/collection/data.json（开源数据整理，见 build-collection-data.mjs）
 * 生成统一 A4 页面，交给主程序的导出 / 打印流程。
 */
import { annotateText } from './pinyin.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CAT_COLOR = {
  pinyin: '#1a73e8', radical: '#7b5bd6', hanzi: '#b23a2e',
  poem: '#2e8b73', article: '#c07a20', story: '#c2557a',
};

const st = {
  data: null,
  grade: 1,
  cats: new Set(['pinyin', 'radical', 'hanzi', 'poem', 'article', 'story']),
  selected: new Set(),
  timer: null,
};

function catName(id) {
  const c = st.data?.meta.categories.find((x) => x.id === id);
  return c ? c.name : id;
}
function gradeName(g) {
  const x = st.data?.meta.grades.find((v) => v.id === g);
  return x ? x.name : `${g}年级`;
}
function gradeItems() { return st.data.items.filter((x) => x.grade === st.grade); }
function visibleItems() { return gradeItems().filter((x) => st.cats.has(x.category)); }

/** 首次进入合集视图时加载数据并绑定 UI */
export async function initCollection() {
  if (!st.data) {
    const res = await fetch('/collection/data.json');
    if (!res.ok) throw new Error('合集数据加载失败');
    st.data = await res.json();
    st.selected = new Set(gradeItems().map((x) => x.id)); // 默认全选当前年级
    buildUI();
    bindUI();
    renderList();
    renderPages();
  }
}

function buildUI() {
  $('#collection-grades').innerHTML = st.data.meta.grades
    .map((g) => `<button class="cg-btn${g.id === st.grade ? ' active' : ''}" data-grade="${g.id}">${g.name}</button>`).join('');
  $('#collection-cats').innerHTML = st.data.meta.categories
    .map((c) => `<label class="cc-chip${st.cats.has(c.id) ? ' on' : ''}" data-cat="${c.id}" style="--cc:${CAT_COLOR[c.id]}">
        <input type="checkbox" ${st.cats.has(c.id) ? 'checked' : ''}><span>${c.name}</span></label>`).join('');
  $('#collection-source').textContent = st.data.meta.sources.join('　·　');
}

function bindUI() {
  $('#collection-grades').addEventListener('click', (e) => {
    const b = e.target.closest('.cg-btn');
    if (!b) return;
    st.grade = Number(b.dataset.grade);
    $$('.cg-btn').forEach((x) => x.classList.toggle('active', x === b));
    st.selected = new Set(visibleItems().map((x) => x.id)); // 切年级默认全选
    renderList();
    renderPages();
  });
  $('#collection-cats').addEventListener('change', (e) => {
    const lab = e.target.closest('.cc-chip');
    if (!lab) return;
    const id = lab.dataset.cat;
    if (e.target.checked) st.cats.add(id); else st.cats.delete(id);
    lab.classList.toggle('on', e.target.checked);
    // 类别开关同步该类别条目的勾选状态
    gradeItems().filter((x) => x.category === id).forEach((x) => {
      if (e.target.checked) st.selected.add(x.id); else st.selected.delete(x.id);
    });
    renderList();
    renderPages();
  });
  $('#collection-list').addEventListener('change', (e) => {
    const cb = e.target.closest('input[data-id]');
    if (!cb) return;
    if (cb.checked) st.selected.add(cb.dataset.id); else st.selected.delete(cb.dataset.id);
    cb.closest('.ci').classList.toggle('on', cb.checked);
    updateStat();
    schedulePages();
  });
  $('#collection-all').addEventListener('click', () => {
    visibleItems().forEach((x) => st.selected.add(x.id));
    renderList(); renderPages();
  });
  $('#collection-none').addEventListener('click', () => {
    visibleItems().forEach((x) => st.selected.delete(x.id));
    renderList(); renderPages();
  });
  // 打印 / 导出统一走全局顶栏入口（所有 tab 位置一致），合集内不再放重复按钮
}

function renderList() {
  const groups = st.data.meta.categories.filter((c) => st.cats.has(c.id));
  $('#collection-list').innerHTML = groups.map((c) => {
    const list = gradeItems().filter((x) => x.category === c.id);
    if (!list.length) return '';
    return `<div class="ci-group" style="--cc:${CAT_COLOR[c.id]}">
      <div class="ci-group-head"><span class="ci-dot"></span>${c.name}<span class="ci-group-num">${list.length} 项</span></div>
      ${list.map((x) => `<label class="ci${st.selected.has(x.id) ? ' on' : ''}">
        <input type="checkbox" data-id="${x.id}" ${st.selected.has(x.id) ? 'checked' : ''}>
        <span class="ci-box"></span>
        <span class="ci-main"><b>${esc(x.title)}</b><small>${esc(x.subtitle || x.volume || '')}</small></span>
        <span class="ci-count">${x.count || ''}</span>
      </label>`).join('')}
    </div>`;
  }).join('') || '<div class="ci-empty">请至少选择一个类别</div>';
  updateStat();
}

function updateStat() {
  const n = st.selected.size;
  $('#collection-stat').innerHTML = `已选 <b>${n}</b> 项 · 预计 <b>${n}</b> 页 A4　<span class="cs-hint">（默认全选，可取消勾选）</span>`;
}

function schedulePages() {
  clearTimeout(st.timer);
  st.timer = setTimeout(renderPages, 160);
}

/** 生成 A4 页：每个选中条目 1 页 */
export function renderPages() {
  if (!st.data) return;
  const container = $('#collection-pages');
  const chosen = st.data.items.filter((x) => st.selected.has(x.id));
  container.innerHTML = '';
  const total = chosen.length;
  chosen.forEach((item, i) => {
    container.appendChild(buildItemPage(item, i + 1, total));
  });
  if (!total) container.innerHTML = '<div class="cp-none">未选择任何内容，请勾选左侧条目</div>';
  const info = $('#page-info');
  if (info) info.textContent = `合集 · 共 ${total} 页`;
}

function pageShell(item, pageNo, total, bodyHtml) {
  const div = document.createElement('div');
  div.className = 'a4-page collection-page';
  div.innerHTML = `
    <div class="cp-head">
      <div class="cp-kicker" style="--cc:${CAT_COLOR[item.category]}">${gradeName(item.grade)} · ${catName(item.category)}</div>
      <h2>${esc(item.title)}</h2>
      <div class="cp-sub">${esc(item.subtitle || item.volume || '')}</div>
    </div>
    <div class="cp-name"><span>姓名：________________</span><span>日期：______年____月____日</span><span>第 ${pageNo} / ${total} 页</span></div>
    <div class="cp-body">${bodyHtml}</div>
    <div class="cp-foot">墨韵字帖 · 分级合集（${gradeName(item.grade)}） · 坚持练习，字必精进</div>`;
  return div;
}

/** 每字一格：拼音 + 田字格范字 + 组词 */
function hanziCell(x) {
  return `<div class="cp-hz-cell">
    <div class="cp-hz-py">${esc(x.py || '')}</div>
    <div class="grid-box tian cp-hz-box"><span class="cp-ghost">${esc(x.c)}</span></div>
    <div class="cp-hz-word">${esc(x.word || '')}</div>
  </div>`;
}

/** 四线格拼音卡：'b' 或 '妈妈 mā ma' 这类 "例字 拼音" 形式 */
function pinyinCell(s, height) {
  const str = String(s);
  const i = str.indexOf(' ');
  const py = i >= 0 ? str.slice(i + 1) : str;
  const ex = i >= 0 ? str.slice(0, i) : '';
  return `<div class="cp-py-cell" style="height:${height}mm">
    <div class="cp-staff"><i></i><i></i><i></i><i></i><span class="cp-py-text">${esc(py)}</span></div>
    <div class="cp-py-ex">${esc(ex)}</div>
  </div>`;
}

/** 部首行：部首 + 名称 + 例字 + 两个空格 */
function radicalRow(r) {
  return `<div class="cp-rad-row">
    <div class="grid-box tian cp-rad-box"><span class="cp-ghost">${esc(r.r)}</span></div>
    <div class="cp-rad-name"><b>${esc(r.name)}</b>${r.py ? `<small>${esc(r.py)}</small>` : ''}</div>
    <div class="cp-rad-ex">${r.examples.map((e) => `<span><i>${esc(e.py)}</i>${esc(e.c)}</span>`).join('')}</div>
    <div class="grid-box tian cp-rad-blank"></div><div class="grid-box tian cp-rad-blank"></div>
  </div>`;
}

/** 阅读抄写行：逐字对齐的拼音行 + 正文行（rows 为已折行后的字符段） */
function readingLine(cells) {
  const pyHtml = cells.map((t) => `<span>${esc(t.syl)}</span>`).join('');
  const txtHtml = cells.map((t) => `<span>${esc(t.char)}</span>`).join('');
  return `<div class="cp-line"><div class="cp-line-py">${pyHtml}</div><div class="cp-line-txt">${txtHtml}</div></div>`;
}

/** 版心 188mm，每字 10mm → 每行最多 18 字；尽量在标点后断句，避免句子被腰斩 */
const LINE_MAX = 18;
const BREAK_PUNCT = /[，。！？；：、,.;!?]/;
function splitReadingLine(line, pinyinLine) {
  const tokens = annotateText(line);
  const py = pinyinLine ? pinyinLine.split(/\s+/).filter(Boolean) : null;
  let k = 0;
  const cells = tokens.map((t) => {
    // 拼音串只对应汉字，标点不消耗音节
    const syl = t.isHan ? (py ? (py[k++] || '') : (t.pinyinDisplay || '')) : '';
    return { char: t.char, syl };
  });
  const n = cells.length;
  if (n <= LINE_MAX) return [cells];
  // 先确定最少段数并平均分配，再在目标位置附近找标点断点，避免尾部只剩 1~2 个孤字
  const segs = Math.ceil(n / LINE_MAX);
  const rows = [];
  let start = 0;
  while (start < n) {
    const left = n - start;
    const leftSegs = segs - rows.length;
    const want = leftSegs <= 1 ? left : Math.round(left / leftSegs);
    const ideal = start + want;
    let cut = Math.min(start + LINE_MAX, ideal);
    const lo = Math.max(start + 4, ideal - 3);
    const hi = Math.min(start + LINE_MAX, n - 1);
    let best = -1, bestDist = 99;
    for (let i = lo; i <= hi; i++) {
      if (!BREAK_PUNCT.test(cells[i].char)) continue;
      const d = Math.abs((i + 1) - ideal);
      if (d < bestDist) { bestDist = d; best = i + 1; }
    }
    if (best > start) cut = best;
    rows.push(cells.slice(start, cut));
    start = cut;
  }
  return rows;
}

/** 空田字格临摹行 */
function traceRow(cols = 14, size = 13) {
  let s = '<div class="cp-trace-row">';
  for (let i = 0; i < cols; i++) s += `<div class="grid-box tian" style="width:${size}mm;height:${size}mm"></div>`;
  return s + '</div>';
}

function buildItemPage(item, pageNo, total) {
  let body = '';
  switch (item.category) {
    case 'hanzi':
      body = `<div class="cp-hz-grid">${item.chars.map(hanziCell).join('')}</div>
        <div class="cp-note">看拼音、认汉字，先描红再临写；下方为组词参考。</div>`;
      break;
    case 'pinyin': {
      const rows = Math.ceil(item.syllables.length / 6);
      const h = Math.max(26, Math.min(40, Math.round(230 / rows)));
      body = `<div class="cp-py-grid">${item.syllables.map((s) => pinyinCell(s, h)).join('')}</div>
        <div class="cp-note">按四线三格规范书写，灰色字样供描红。</div>`;
      break;
    }
    case 'radical':
      body = `<div class="cp-rad-table">${item.radicals.map(radicalRow).join('')}</div>`;
      break;
    case 'poem':
    case 'article':
    case 'story': {
      // 课本原文句子可能长达 30+ 字，按版心宽度折行，防止正文/拼音横向溢出 A4
      const rows = item.lines.flatMap((l, i) => splitReadingLine(l, item.pinyins?.[i]));
      const lines = rows.map(readingLine).join('');
      // 阅读行较多时少给一行田字格，保证整页不超出 A4 版心
      const traces = rows.length > 8 ? 2 : 3;
      body = `<div class="cp-reading">${lines}</div>
        <div class="cp-trace-title">✎ 抄写练习</div>
        ${Array.from({ length: traces }, () => traceRow()).join('')}
        <div class="cp-note">先读拼音，再照上面的字抄写在田字格中。</div>`;
      break;
    }
    default:
      body = '';
  }
  return pageShell(item, pageNo, total, body);
}

/** 供主程序导出时使用的文件名 */
export function collectionTitle() {
  return `墨韵字帖-${gradeName(st.grade)}分级合集`;
}
export function isCollectionReady() { return Boolean(st.data); }
