import { annotateText, addUserDict } from './lib/pinyin.js';
import { fetchCharsData, buildStrokePaths, createWriter, computeTransform } from './lib/hanzi.js';
import { exportPNG, exportPDF } from './lib/export.js';
import { initCollection, collectionTitle } from './lib/collection.js';
import { initFestive } from './lib/festive.js';
import { COLORING_THEMES, renderColoringPages, extractColoringTargets } from './lib/coloring.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const POEMS = [
  '床前明月光，疑是地上霜。\n举头望明月，低头思故乡。',
  '春眠不觉晓，处处闻啼鸟。\n夜来风雨声，花落知多少。',
  '白日依山尽，黄河入海流。\n欲穷千里目，更上一层楼。',
  '锄禾日当午，汗滴禾下土。\n谁知盘中餐，粒粒皆辛苦。',
  '红豆生南国，春来发几枝。\n愿君多采撷，此物最相思。',
];

// 全局状态
const state = {
  text: '',
  tokens: [],
  gridStyle: 'tian',
  traceMode: 'gray',
  inkColor: '#b9b9b9',
  cellSize: 22,
  cols: 8,
  showPinyin: true,
  showZhuyin: false,
  showPinyinLine: true,
  showStrokes: false,
  coloringStyle: 'auto',
  showIndex: true,
  showDashed: true,
  showNumbers: true,
  punctCell: true,   // 标点是否占用独立临摹格
  dailyRows: 6,      // 每栏行数（范字数）
  dailyPractice: 5,  // 每行描红+空格数
  dailyVersion: 'normal', // 每日一练版本：normal 普通版 / strokes 笔顺逐笔累加版
  strokeCols: 10,     // 笔顺版每行格数（行字数限制）：10 格→格子约18.6mm，接近标准字帖格且省纸
  title: '汉字描红练习',
  mode: 'live',
  collectionZoom: null, // null = 适应宽度；0.75 / 1 = 手动放大（横向滚动看清字）
  charData: new Map(),
};

let renderTimer = null;
let modalWriter = null;
let viewWriters = [];   // 笔顺学习页：每个字一个 StrokePlayer
let playToken = 0;      // 用于取消"依次播放全部"的异步链

// ---------- 工具 ----------
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2200);
}

/** 按当前模式刷新预览 */
function refresh() {
  if (state.mode === 'daily') renderDaily();
  else if (state.mode === 'live') render();
}

function scheduleRender() {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(refresh, 180);
}

// ---------- A4 预览自适应缩放 ----------
const PAGE_W_MM = 210;
/** 把页面容器里的 .a4-page 包一层 .page-fit（用于缩放占位），幂等 */
function wrapPages() {
  [$('#pages'), $('#daily-pages'), $('#coloring-pages'), $('#collection-pages')].forEach((container) => {
    if (!container) return;
    Array.from(container.children).forEach((child) => {
      if (!child.classList || !child.classList.contains('a4-page')) return;
      if (child.parentElement.classList.contains('page-fit')) return;
      const fit = document.createElement('div');
      fit.className = 'page-fit';
      container.insertBefore(fit, child);
      fit.appendChild(child);
    });
  });
}

/** 根据当前可见预览容器宽度计算缩放系数，并写入 --fit-scale / 每页原始像素尺寸 */
function updateFitScale() {
  wrapPages();
  const scales = [];
  // 承载 .pages 的滚动容器（--fit-scale 设在这里，供 .page-fit 继承）
  [$('#sheet-view'), $('#daily-view'), $('#coloring-view'), $('.collection-preview')].forEach((view) => {
    if (!view || view.hidden || !view.offsetParent) return;
    const cs = getComputedStyle(view);
    const avail = view.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (avail <= 0) return;
    // 210mm 在 96dpi 下约 793.7px，留一点左右呼吸空间
    const pageNaturalPx = (PAGE_W_MM / 25.4) * 96;
    // 合集预览支持手动缩放（窄屏「适应」只有 ~46%，字太小，可切 75%/100% 横向滚动看）
    const isCollection = view.classList.contains('collection-preview');
    const s = isCollection && state.collectionZoom != null
      ? state.collectionZoom
      : Math.min(1, (avail - 4) / pageNaturalPx);
    scales.push(s);
    view.style.setProperty('--fit-scale', s.toFixed(4));
  });
  // 让每页记录自身原始像素高度，供 .page-fit 占位
  $$('.page-fit').forEach((fit) => {
    const page = fit.querySelector('.a4-page');
    if (!page) return;
    fit.style.setProperty('--nat-w', page.offsetWidth + 'px');
    fit.style.setProperty('--nat-h', page.offsetHeight + 'px');
  });
  return scales;
}

/** 标点字符（中英文常见标点），用于让标点也占据一个临摹格 */
const PUNCT_RE = /[，。！？、；：""''（）《》〈〉【】「」『』…—·～￥％,.!?;:'"()\[\]{}\-—…〈〉•]/;

function isPunctChar(ch) {
  return Boolean(ch) && !/\s/.test(ch) && PUNCT_RE.test(ch);
}

/** 生成字帖的单元：汉字（+ 可选标点）；空白/换行跳过 */
function meaningfulChars(tokens) {
  return tokens.filter((t) => t.isHan || (state.punctCell && isPunctChar(t.char)));
}
function isPunctToken(t) {
  return !t.isHan && isPunctChar(t.char);
}

// ---------- 渲染字帖 ----------
async function render() {
  if (state.mode !== 'live') return;
  state.text = $('#text-input').value;
  $('#char-count').textContent = `${Array.from(state.text.replace(/\s/g, '')).length} 字`;

  state.tokens = annotateText(state.text);
  const sheetTokens = meaningfulChars(state.tokens);
  if (sheetTokens.length === 0) {
    $('#pages').innerHTML = '<div style="padding:60px;color:#9aa;font-size:14px">请输入汉字后即可生成字帖</div>';
    $('#page-info').textContent = '共 0 页';
    return;
  }

  // 只对汉字取笔顺数据，标点无需请求
  state.charData = await fetchCharsData(sheetTokens.filter((t) => t.isHan).map((t) => t.char));

  const container = $('#pages');
  container.innerHTML = '';

  // 计算版面：A4 内容宽度约 188mm，每格边长 state.cellSize mm
  const size = state.cellSize;
  const cols = Math.max(1, Math.min(state.cols, Math.floor(188 / size)));
  // A4 内容高度：压缩页边距与页眉页脚后，网格可用高度约 241mm
  const usableHeight = 241;
  const annoHeight = calcAnnoHeight(); // 注音行 + 拼音四线格/普通拼音（已与田字格紧贴合并）
  const cellTotalHeight = size + annoHeight;
  const rowsPerPage = Math.max(1, Math.floor(usableHeight / cellTotalHeight));
  const perPage = cols * rowsPerPage;

  const totalPages = Math.ceil(sheetTokens.length / perPage);
  const gridColsPx = cols * size; // 用于 mms 布局

  for (let p = 0; p < totalPages; p++) {
    const slice = sheetTokens.slice(p * perPage, (p + 1) * perPage);
    const page = buildPage(slice, size, cols, p + 1, totalPages, gridColsPx);
    container.appendChild(page);
  }
  $('#page-info').textContent = `共 ${totalPages} 页 · 每页 ${perPage} 格`;
}

// ---------- 每日一练 ----------
/**
 * 按 A4 可用高度计算每日一练每栏行数，使表格尽量占满整页、减少纸张浪费。
 * 与 .daily-page / .daily-grid 的 CSS 尺寸保持一致。
 */
function calcDailyRows(cols = 2 + state.dailyPractice) {
  const pageH = 297;                       // A4 高度 mm
  const padY = 12 * 2;                     // .a4-page.daily-page 上下内边距
  const overhead = 30;                     // 标题 + 姓名行 + 评分行 + 间距
  const contentH = pageH - padY - overhead;
  const blockW = (210 - 12 * 2) / 2 - 5;   // 每栏内容宽：页面内容宽一半减去栏内边距
  const cellSize = blockW / cols;          // 格子为正方形，行高 = 列宽
  return Math.max(1, Math.floor(contentH / cellSize));
}

async function renderDaily() {
  state.text = $('#text-input').value;
  const toks = annotateText(state.text);
  state.tokens = toks;   // 供点击范字时 openStrokeModal 查询拼音
  const hanChars = meaningfulChars(toks).filter((t) => t.isHan).map((t) => t.char);
  const container = $('#daily-pages');
  if (!hanChars.length) {
    container.innerHTML = '<div style="padding:60px;color:#9aa;font-size:14px">请输入汉字后即可生成每日一练</div>';
    $('#page-info').textContent = '共 0 页';
    return;
  }
  state.charData = await fetchCharsData(hanChars);

  if (state.dailyVersion === 'strokes') return renderStrokeDaily(container, hanChars);

  state.dailyRows = calcDailyRows();
  const perBlock = state.dailyRows;          // 每栏范字数（按页面高度自适应）
  const perPage = perBlock * 2;              // 每页两栏
  const totalPages = Math.ceil(hanChars.length / perPage);
  container.innerHTML = '';
  for (let p = 0; p < totalPages; p++) {
    const slice = hanChars.slice(p * perPage, (p + 1) * perPage);
    // 左右两栏尽量均分，避免全部字堆在左栏
    const mid = Math.ceil(slice.length / 2);
    const left = slice.slice(0, mid);
    const right = slice.slice(mid);
    container.appendChild(buildDailyPage(left, right, p + 1, totalPages));
  }
  $('#page-info').textContent = `共 ${totalPages} 页 · 每页 ${perPage} 字`;
}

// ---------- 每日一练：笔顺逐笔累加版 ----------
/**
 * 把每个汉字展开成「第1笔 → 第k笔」的连续格子，按行字数限制自动换行，
 * 末尾一行不足的格子全部留空，形成可直接打印、看懂笔顺的字帖。
 */
/** 笔顺版：整页单栏、横向铺满；格子边长由整页内容宽确定，行数按 A4 可用高度反推，保证不溢出纸张 */
const STROKE_BLOCK_W = 186;            // 整页表格内容宽 mm = 210 - 左右内边距 12*2
function calcStrokeDailyRows(cols) {
  const overheadTop = 45;              // 实测表格起点：上边距 + 标题/姓名/说明行/间距
  const overheadBottom = 21.5;         // 实测表格之后：评分行 + 间距 + 下边距
  const avail = 297 - overheadTop - overheadBottom;
  return Math.max(1, Math.floor(avail / (STROKE_BLOCK_W / cols)));
}

function renderStrokeDaily(container, hanChars) {
  const cols = state.strokeCols;
  const rows = calcStrokeDailyRows(cols);
  const perPage = rows * cols;               // 整页单栏的格子容量

  // 每个字一组：首格为完整范字（字头），后跟 step=1..N 的逐笔累加格。
  // 规则：每行只写一个字，字从行首开始；写完该行剩余格留空，下一个字另起一行。
  const groups = [];
  hanChars.forEach((ch) => {
    const data = state.charData.get(ch);
    if (!data || !data.strokeCount) return;
    const group = [{ char: ch, kind: 'model', data }];
    for (let k = 1; k <= data.strokeCount; k++) {
      group.push({ char: ch, kind: 'step', step: k, total: data.strokeCount, data });
    }
    groups.push(group);
  });

  // 把每个字排成若干整行（末行不足补空格），再按"行"装页，保证字不被拆到两页
  const charRowGroups = groups.map((g) => {
    const grid = [];
    for (let i = 0; i < g.length; i += cols) {
      const row = [];
      for (let j = 0; j < cols; j++) row.push(g[i + j] || null);
      grid.push(row);
    }
    return grid;
  });

  const pageRowGroups = [];
  let curRows = [];
  charRowGroups.forEach((rowsForChar) => {
    // 单字行数超过整页时硬切到多页（极端长字），否则整字装页
    if (rowsForChar.length > rows) {
      if (curRows.length) { pageRowGroups.push(curRows); curRows = []; }
      for (let i = 0; i < rowsForChar.length; i += rows) pageRowGroups.push(rowsForChar.slice(i, i + rows));
      return;
    }
    if (curRows.length && curRows.length + rowsForChar.length > rows) {
      pageRowGroups.push(curRows); curRows = [];
    }
    curRows.push(...rowsForChar);
  });
  if (curRows.length) pageRowGroups.push(curRows);

  const totalPages = Math.max(1, pageRowGroups.length);
  container.innerHTML = '';
  pageRowGroups.forEach((pageRows, i) => {
    const cells = [];
    pageRows.forEach((r) => cells.push(...r));
    while (cells.length < perPage) cells.push(null);
    container.appendChild(buildStrokeDailyPage(cells, cols, rows, i + 1, totalPages));
  });
  $('#page-info').textContent = `共 ${totalPages} 页 · 每页 ${perPage} 格 · 每行 ${cols} 格`;
}

function buildStrokeDailyPage(cells, cols, rows, pageNo, totalPages) {
  const page = document.createElement('div');
  page.className = 'a4-page daily-page stroke-daily-page stroke-single-col';
  page.appendChild(buildStrokeDailyBlock(cells, cols, rows));
  const pn = document.createElement('div');
  pn.className = 'daily-page-no';
  pn.textContent = String(pageNo);
  page.appendChild(pn);
  return page;
}

function buildStrokeDailyBlock(cells, cols, rows) {
  const block = document.createElement('div');
  block.className = 'daily-block';

  const title = document.createElement('div');
  title.className = 'daily-title';
  title.textContent = '笔顺练习 · 逐笔累加';
  block.appendChild(title);

  const nameRow = document.createElement('div');
  nameRow.className = 'daily-name';
  nameRow.innerHTML = '<span>姓名</span><i></i>';
  block.appendChild(nameRow);

  // 图例：让打印出来的纸面自解释，不必看电脑也知道怎么看笔顺
  const legend = document.createElement('div');
  legend.className = 'daily-legend';
  legend.textContent = '每字首格为完整范字 · 红色为新增笔画 · 数字为第几笔';
  block.appendChild(legend);

  const grid = document.createElement('div');
  grid.className = 'daily-grid stroke-grid';
  // 列宽、行高都显式固定为 mm，格子严格正方形且表格高度可预测，恰好贴合 A4
  const step = STROKE_BLOCK_W / cols;
  grid.style.gridTemplateColumns = `repeat(${cols}, ${step.toFixed(3)}mm)`;
  grid.style.gridAutoRows = `${step.toFixed(3)}mm`;
  grid.style.height = `${(rows * step).toFixed(2)}mm`;  // 固定表格高度，防止被 flex 父级拉伸溢出 A4
  const cap = cols * rows;
  for (let i = 0; i < cap; i++) {
    const c = cells[i];
    const cell = document.createElement('div');
    cell.className = 'daily-cell step-cell' + (c ? ' step-filled' : ' step-blank');
    if ((i % cols) === cols - 1) cell.classList.add('col-end');
    if (i >= cap - cols) cell.classList.add('row-end');
    if (c) {
      cell.dataset.char = c.char;
      if (c.kind === 'model') {
        // 字头：完整深色范字，带「范」角标
        cell.classList.add('step-model');
        cell.title = `「${c.char}」完整范字（点击查看笔顺分解）`;
        cell.innerHTML = strokeModelSVG(c.data) + '<span class="step-no model-no">范</span>';
      } else {
        cell.title = `「${c.char}」第 ${c.step} 笔 / 共 ${c.total} 笔（点击查看笔顺分解）`;
        if (c.step === 1) cell.classList.add('step-start');
        cell.innerHTML = strokeStepSVG(c.data, c.step) + `<span class="step-no">${c.step}</span>`;
      }
    }
    grid.appendChild(cell);
  }
  block.appendChild(grid);

  const score = document.createElement('div');
  score.className = 'daily-score';
  score.innerHTML = '<span>评分：</span><span class="stars">☆☆☆☆☆</span>';
  block.appendChild(score);
  return block;
}

/** 生成完整范字（字头格）：所有笔画深色实心 */
function strokeModelSVG(data) {
  return `<svg class="daily-glyph step-glyph model-glyph" viewBox="0 0 1024 1024" preserveAspectRatio="xMidYMid meet">
    <g transform="${STROKE_TRANSFORM}">${buildStrokePaths(data)}</g>
  </svg>`;
}

/** 生成第 k 步的范字：已有笔画浅灰，本次新增笔画红色；最后一笔为完整深色范字 */
function strokeStepSVG(data, k) {
  const prev = data.strokes.slice(0, k - 1).map((d) => `<path d="${d}"/>`).join('');
  const cur = data.strokes[k - 1] || '';
  return `<svg class="daily-glyph step-glyph" viewBox="0 0 1024 1024" preserveAspectRatio="xMidYMid meet">
    <g transform="${STROKE_TRANSFORM}">
      <g class="prev-strokes">${prev}</g>
      <g class="new-stroke"><path d="${cur}"/></g>
    </g>
  </svg>`;
}

function buildDailyPage(leftChars, rightChars, pageNo, totalPages) {
  const page = document.createElement('div');
  page.className = 'a4-page daily-page';
  // 中间虚线分隔左右两栏
  const cols = document.createElement('div');
  cols.className = 'daily-cols';
  cols.appendChild(buildDailyBlock(leftChars));
  cols.appendChild(buildDailyBlock(rightChars));
  page.appendChild(cols);
  // 页码放右下角
  const pn = document.createElement('div');
  pn.className = 'daily-page-no';
  pn.textContent = String(pageNo);
  page.appendChild(pn);
  return page;
}

function buildDailyBlock(chars) {
  const block = document.createElement('div');
  block.className = 'daily-block';

  const title = document.createElement('div');
  title.className = 'daily-title';
  title.textContent = '每日一练';
  block.appendChild(title);

  const nameRow = document.createElement('div');
  nameRow.className = 'daily-name';
  nameRow.innerHTML = '<span>姓名</span><i></i>';
  block.appendChild(nameRow);

  const grid = document.createElement('div');
  grid.className = 'daily-grid';
  const totalCols = 2 + state.dailyPractice; // 范字 + 描红 + 练习空格
  grid.style.gridTemplateColumns = `repeat(${totalCols}, 1fr)`;
  grid.style.borderTopWidth = '1px';
  grid.style.borderLeftWidth = '1px';

  // 行：不足 dailyRows 时用空格补齐，保持表格连续
  for (let r = 0; r < state.dailyRows; r++) {
    const ch = chars[r] || '';
    // 范字格（深色实心）
    grid.appendChild(dailyCell(ch, 'model'));
    // 描红格（淡色）
    grid.appendChild(dailyCell(ch, 'trace'));
    // 练习空格
    for (let k = 0; k < state.dailyPractice; k++) grid.appendChild(dailyCell('', 'blank'));
  }
  block.appendChild(grid);

  const score = document.createElement('div');
  score.className = 'daily-score';
  score.innerHTML = '<span>评分：</span><span class="stars">☆☆☆☆☆</span>';
  block.appendChild(score);
  return block;
}

function dailyCell(char, kind) {
  const cell = document.createElement('div');
  cell.className = `daily-cell ${kind}`;
  const data = char ? state.charData.get(char) : null;
  if (char && data) {
    // 范字/描红格可点击查看笔顺分解（空格不可点）
    cell.dataset.char = char;
    cell.title = `点击查看「${char}」笔顺分解`;
    const glyphClass = kind === 'model' ? 'model' : 'trace';
    cell.innerHTML = `<svg class="daily-glyph ${glyphClass}" viewBox="0 0 1024 1024" preserveAspectRatio="xMidYMid meet">
      <g transform="${STROKE_TRANSFORM}">${buildStrokePaths(data)}</g>
    </svg>`;
  }
  return cell;
}

function buildPage(tokens, size, cols, pageNo, totalPages, gridWidthMm) {
  const page = document.createElement('div');
  page.className = 'a4-page';

  const header = document.createElement('div');
  header.className = 'sheet-header';
  header.innerHTML = `<h2>${escapeHtml(state.title)}</h2><div class="sub">PINYIN · ZHUYIN · STROKE ORDER PRACTICE</div>`;
  page.appendChild(header);

  const nameRow = document.createElement('div');
  nameRow.className = 'sheet-name-row';
  nameRow.innerHTML = `<span>姓名：________________</span><span>日期：______年____月____日</span><span>第 ${pageNo} / ${totalPages} 页</span>`;
  page.appendChild(nameRow);

  const grid = document.createElement('div');
  grid.className = 'grid-wrap';
  grid.style.gridTemplateColumns = `repeat(${cols}, ${size}mm)`;
  grid.style.width = `${gridWidthMm}mm`;

  tokens.forEach((t, i) => {
    grid.appendChild(buildCell(t, i, size));
  });
  // 补足空格，保持版面整齐
  const remain = cols - (tokens.length % cols);
  if (remain < cols) {
    for (let k = 0; k < remain; k++) {
      const blank = document.createElement('div');
      blank.className = 'cell';
      const blankFourLine = state.showPinyin && state.showPinyinLine;
      const blankAnno = `<div class="cell-anno${blankFourLine ? ' tall' : ''}${state.showPinyin || state.showZhuyin ? '' : ' cell-empty'}" style="width:${size}mm">${buildAnnoInner(null, true)}</div>`;
      blank.innerHTML = `${blankAnno}
        <div class="grid-box ${state.gridStyle}" style="width:${size}mm;height:${size}mm"></div>`;
      grid.appendChild(blank);
    }
  }
  page.appendChild(grid);

  const footer = document.createElement('div');
  footer.className = 'sheet-footer';
  footer.textContent = '墨韵字帖 · 坚持练习，字必精进';
  page.appendChild(footer);

  return page;
}

function buildCell(token, index, size) {
  const cell = document.createElement('div');
  const punct = isPunctToken(token);
  cell.className = punct ? 'cell punct' : 'cell';
  // 标点格子不设 data-char，点击时不会弹出笔顺窗
  if (!punct) cell.dataset.char = token.char;

  // 标注行：所有格子（含标点）渲染相同结构占位，保证整行连贯；仅汉字写入拼音/注音
  const anno = document.createElement('div');
  const fourLine = state.showPinyin && state.showPinyinLine;
  anno.className = fourLine ? 'cell-anno tall' : 'cell-anno';
  if (!state.showPinyin && !state.showZhuyin) anno.classList.add('cell-empty');
  // 显式指定宽度，避免 flex 容器下四线格/注音塌陷为 0
  anno.style.width = `${size}mm`;
  anno.innerHTML = buildAnnoInner(token, punct);
  cell.appendChild(anno);

  // 格子
  const box = document.createElement('div');
  box.className = `grid-box ${state.gridStyle}`;
  box.style.width = `${size}mm`;
  box.style.height = `${size}mm`;

  const data = state.charData.get(token.char);
  if (punct) {
    // 标点：淡色字符居中供临摹
    box.classList.add('punct-box');
    box.innerHTML = `<span class="punct-glyph">${escapeHtml(token.char)}</span>`;
  } else if (state.traceMode !== 'none' && data) {
    const outline = state.traceMode === 'outline' ? ' outline' : '';
    box.innerHTML = `<svg class="trace-svg${outline}" viewBox="0 0 1024 1024" preserveAspectRatio="xMidYMid meet">
      <g transform="${STROKE_TRANSFORM}">${buildStrokePaths(data)}</g>
    </svg>`;
    box.style.setProperty('--ink-color', state.inkColor);
  }

  if (state.showIndex) {
    const idx = document.createElement('span');
    idx.className = 'cell-index' + (punct ? ' idx-punct' : '');
    idx.textContent = String(index + 1);
    box.appendChild(idx);
  }
  if (state.showStrokes && !punct && data) {
    const sc = document.createElement('span');
    sc.className = 'cell-strokes';
    sc.textContent = `${data.strokeCount}画`;
    box.appendChild(sc);
  }
  cell.appendChild(box);
  return cell;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// 字帖/每日一练的描红 SVG 用 1024×1024 viewBox、无 padding；
// 必须与 hanzi-writer 的 Positioner 用同一变换，否则字形偏下、底部被裁。
const STROKE_TRANSFORM = computeTransform(1024, 1024, 0);

// 标注行高度（mm）：注音行 + 拼音行。注音可与拼音四线格共存。
function calcAnnoHeight() {
  const zh = state.showZhuyin ? 5 : 0;
  const py = state.showPinyin ? (state.showPinyinLine ? 8 : 6) : 0;
  return zh + py || 6;
}

/** 构建标注行内容：注音符号在上，拼音（四线格/普通）在下贴近田字格。标点/空格留白占位。 */
function buildAnnoInner(token, punct) {
  let html = '';
  if (state.showZhuyin) {
    const z = (!punct && token && token.zhuyin) ? escapeHtml(token.zhuyin) : '';
    html += `<div class="cell-zhuyin${punct ? ' zhuyin-empty' : ''}">${z}</div>`;
  }
  if (state.showPinyin) {
    if (state.showPinyinLine) {
      const pyText = punct ? '' : escapeHtml(token.pinyinDisplay);
      html += `<div class="pinyin-staff${punct ? ' staff-empty' : ''}">
        <i class="ln l1"></i><i class="ln l2"></i><i class="ln l3"></i><i class="ln l4"></i>
        <span class="py-text">${pyText}</span>
      </div>`;
    } else if (!punct) {
      html += `<div class="cell-pinyin">${escapeHtml(token.pinyinDisplay)}</div>`;
    }
  }
  return html;
}

// ---------- 笔顺弹窗 ----------
function openStrokeModal(char) {
  const token = state.tokens.find((t) => t.char === char && t.isHan);
  $('#modal-char').textContent = char;
  $('#modal-pinyin').textContent = token ? token.pinyinDisplay : '';
  $('#stroke-modal').hidden = false;

  const data = state.charData.get(char);
  $('#modal-count').textContent = data ? data.strokeCount : '-';

  if (modalWriter) modalWriter.destroy();
  const el = $('#modal-writer');
  modalWriter = createWriter(el, char, {
    width: 260, height: 260, autoAnimate: true,
    showDashed: state.showDashed,
    showNumbers: state.showNumbers,
    onReady: (d) => { $('#modal-count').textContent = d.strokeCount; },
  });
}
function closeStrokeModal() {
  $('#stroke-modal').hidden = true;
  if (modalWriter) { modalWriter.destroy(); modalWriter = null; }
}

// ---------- 笔顺学习视图（多字） ----------
/** 从任意文本中抽取汉字序列，保留输入顺序与重复字（最多 60 个，避免一次性渲染过多播放器） */
function extractChars(text, limit = 60) {
  const out = [];
  for (const ch of Array.from(text || '')) {
    if (/[\u4e00-\u9fff]/.test(ch)) {
      out.push(ch);
      if (out.length >= limit) break;
    }
  }
  return out;
}

/** 卸载所有已创建的笔顺播放器 */
function clearViewWriters() {
  playToken++;                       // 使正在进行的"依次播放"链失效
  viewWriters.forEach((w) => w && w.destroy());
  viewWriters = [];
}

/** 加载多字笔顺演示：为每个汉字生成一张卡片，含独立的笔顺播放器 */
async function loadViewWriters(text) {
  clearViewWriters();
  const grid = $('#stroke-grid');
  grid.innerHTML = '';

  const chars = extractChars(text);
  if (!chars.length) {
    grid.innerHTML = '<div class="stroke-empty">请输入汉字后即可演示笔顺</div>';
    return;
  }

  await fetchCharsData(chars);
  const annoMap = new Map(annotateText(chars.join('')).filter((t) => t.isHan).map((t) => [t.char, t]));

  chars.forEach((char, idx) => {
    const card = document.createElement('div');
    card.className = 'stroke-card';
    const token = annoMap.get(char);
    card.innerHTML = `
      <div class="sc-head">
        <span class="sc-no">${idx + 1}</span>
        <span class="sc-char">${escapeHtml(char)}</span>
        <span class="sc-pinyin">${escapeHtml(token ? token.pinyinDisplay : '')}</span>
      </div>
      <div class="sc-stage"></div>
      <div class="sc-foot">
        <span class="sc-count">-</span>
        <span class="sc-btns">
          <button class="btn btn-primary btn-xs sc-animate" title="播放笔顺">▶</button>
          <button class="btn btn-ghost btn-xs sc-quiz" title="描红练习">✎</button>
        </span>
      </div>`;
    grid.appendChild(card);

    const stage = card.querySelector('.sc-stage');
    const countEl = card.querySelector('.sc-count');
    const player = createWriter(stage, char, {
      width: 200, height: 200, autoAnimate: false,
      showDashed: state.showDashed,
      showNumbers: state.showNumbers,
      onReady: (d) => { countEl.textContent = `${d.strokeCount} 画`; },
      onError: () => { countEl.textContent = '无数据'; },
    });
    viewWriters.push(player);

    card.querySelector('.sc-animate').addEventListener('click', () => {
      playToken++;                   // 打断"依次播放"
      player.play();
    });
    card.querySelector('.sc-quiz').addEventListener('click', () => {
      playToken++;
      player.quiz();
    });
  });

  // 加载完成后自动依次播放一轮
  playAllViewWriters();
}

/** 依次播放所有笔顺播放器（可被打断） */
async function playAllViewWriters() {
  const token = ++playToken;
  for (const w of viewWriters) {
    if (token !== playToken || !w || !w.data) continue;
    await w.play();
    if (token !== playToken) break;
  }
}

// ---------- 模块路由（hash）：切换逻辑单一出口，tab 点击 / 前进后退 / 分享链接共用 ----------
const VALID_MODES = ['live', 'daily', 'stroke', 'coloring', 'collection'];

function modeFromHash() {
  const m = decodeURIComponent(location.hash.replace(/^#\/?/, '')).trim();
  return VALID_MODES.includes(m) ? m : null;
}

// live 模式保持主站干净 URL（无 hash）；其余写 #/<mode>
function syncModeHash(mode, push) {
  if (mode === 'live') {
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    return;
  }
  const want = '#/' + mode;
  if (location.hash === want) return;
  if (push) history.pushState(null, '', want);
  else history.replaceState(null, '', want);
}

function setMode(mode, { push = false } = {}) {
  mode = VALID_MODES.includes(mode) ? mode : 'live';
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.mode === mode));
  state.mode = mode;
  const isLive = mode === 'live';
  const isDaily = mode === 'daily';
  const isStroke = mode === 'stroke';
  const isColoring = mode === 'coloring';
  const isCollection = mode === 'collection';
  document.body.classList.toggle('mode-collection', isCollection);
  syncRewardResponsive();
  $('#sheet-view').hidden = !isLive;
  $('#daily-view').hidden = !isDaily;
  $('#stroke-view').hidden = !isStroke;
  $('#coloring-view').hidden = !isColoring;
  $('#collection-view').hidden = !isCollection;
  if (isLive) render();
  else if (isDaily) renderDaily();
  else if (isColoring) renderColoring();
  else if (isCollection) {
    initCollection().catch((e) => { console.error(e); toast('合集数据加载失败，请刷新重试'); });
  }
  syncModeHash(mode, push);
  requestAnimationFrame(updateFitScale);
  if (isStroke) {
    // 首次进入（输入框仍是初始的"永"）时，自动取左侧文字的前 8 个字演示多字
    const cur = $('#stroke-char-input').value.trim();
    let initChars;
    if (!cur || cur === '永') {
      const fromText = extractChars($('#text-input').value);
      initChars = fromText.length ? fromText.slice(0, 8).join('') : '永';
    } else {
      initChars = cur;
    }
    $('#stroke-char-input').value = initChars;
    loadViewWriters(initChars);
  }
}

// 前进 / 后退 / 修改 hash（含分享链接进站后的再次切换）
window.addEventListener('hashchange', () => {
  const next = modeFromHash() || 'live';
  if (next !== state.mode) setMode(next);
});

// ---------- 事件绑定 ----------
function bindEvents() {
  $('#text-input').addEventListener('input', scheduleRender);

  $('#btn-clear').addEventListener('click', () => { $('#text-input').value = ''; refresh(); });
  $('#btn-sample').addEventListener('click', () => {
    const next = POEMS[Math.floor(Math.random() * POEMS.length)];
    $('#text-input').value = next; refresh(); toast('已载入古诗');
  });
  $('#file-input').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const text = await file.text();
    $('#text-input').value = text.slice(0, 4000);
    refresh(); toast(`已导入 ${file.name}`);
  });

  const toggles = [
    ['#opt-pinyin', 'showPinyin'], ['#opt-zhuyin', 'showZhuyin'],
    ['#opt-pinyin-line', 'showPinyinLine'],
    ['#opt-punct-cell', 'punctCell'],
    ['#opt-strokes', 'showStrokes'], ['#opt-index', 'showIndex'],
  ];
  toggles.forEach(([sel, key]) => {
    $(sel).addEventListener('change', (e) => { state[key] = e.target.checked; refresh(); });
  });

  bindSeg('#grid-style', 'gridStyle');
  bindSeg('#trace-mode', 'traceMode');

  // 每日一练版本切换：普通版 / 笔顺逐笔累加版
  $$('#daily-version button').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('#daily-version button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.dailyVersion = btn.dataset.value;
      $('#dv-cols-field').hidden = state.dailyVersion !== 'strokes';
      refresh();
    });
  });
  $('#daily-stroke-cols').addEventListener('input', (e) => {
    state.strokeCols = Math.max(3, Math.min(16, Number(e.target.value) || 10));
    e.target.value = state.strokeCols;
    refresh();
  });

  $$('.color-dot').forEach((dot) => {
    dot.addEventListener('click', () => {
      $$('.color-dot').forEach((d) => d.classList.remove('active'));
      dot.classList.add('active');
      state.inkColor = dot.dataset.color;
      $('#ink-custom').value = dot.dataset.color;
      refresh();
    });
  });
  $('#ink-custom').addEventListener('input', (e) => {
    state.inkColor = e.target.value;
    $$('.color-dot').forEach((d) => d.classList.remove('active'));
    refresh();
  });

  $('#cell-size').addEventListener('input', (e) => {
    state.cellSize = Number(e.target.value);
    $('#cell-size-val').textContent = e.target.value;
    refresh();
  });
  $('#cols').addEventListener('input', (e) => {
    state.cols = Number(e.target.value);
    $('#cols-val').textContent = e.target.value;
    refresh();
  });
  $('#sheet-title').addEventListener('input', (e) => { state.title = e.target.value; refresh(); });

  // 自定义词库：失焦或输入后应用
  let dictTimer = null;
  $('#dict-input').addEventListener('input', () => {
    clearTimeout(dictTimer);
    dictTimer = setTimeout(applyDict, 500);
  });

  // 点击格子打开笔顺弹窗（实时预览 + 每日一练范字格）
  $('#pages').addEventListener('click', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell || !cell.dataset.char) return;
    openStrokeModal(cell.dataset.char);
  });
  $('#daily-pages').addEventListener('click', (e) => {
    const cell = e.target.closest('.daily-cell[data-char]');
    if (!cell) return;
    openStrokeModal(cell.dataset.char);
  });
  $$('[data-close]').forEach((el) => el.addEventListener('click', closeStrokeModal));

  $('#btn-modal-animate').addEventListener('click', () => {
    if (modalWriter) modalWriter.play();
  });
  $('#btn-modal-quiz').addEventListener('click', () => {
    if (modalWriter) modalWriter.quiz();
  });
  $('#btn-stroke-playall').addEventListener('click', () => playAllViewWriters());
  // 笔顺演示：虚线 / 序号 两个独立开关（弹窗与学习页所有卡片同步）
  const syncDash = (on) => {
    state.showDashed = on;
    $$('.dash-toggle').forEach((c) => { c.checked = on; });
    if (modalWriter) modalWriter.setDashed(on);
    viewWriters.forEach((w) => w && w.setDashed(on));
  };
  const syncNumber = (on) => {
    state.showNumbers = on;
    $$('.number-toggle').forEach((c) => { c.checked = on; });
    if (modalWriter) modalWriter.setNumbers(on);
    viewWriters.forEach((w) => w && w.setNumbers(on));
  };
  $$('.dash-toggle').forEach((chk) => chk.addEventListener('change', (e) => syncDash(e.target.checked)));
  $$('.number-toggle').forEach((chk) => chk.addEventListener('change', (e) => syncNumber(e.target.checked)));
  $('#btn-stroke-query').addEventListener('click', () => {
    loadViewWriters($('#stroke-char-input').value);
  });
  $('#stroke-char-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('#btn-stroke-query').click();
  });

  // 视图切换（hash 路由：/#/daily /#/stroke /#/coloring /#/collection，主站无 hash）
  $$('.tab').forEach((tab) => {
    tab.addEventListener('click', () => setMode(tab.dataset.mode, { push: true }));
  });

  // 移动端：编辑 / 预览 视图切换
  $$('.mv-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('.mv-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const edit = btn.dataset.view === 'edit';
      document.body.classList.toggle('mv-edit', edit);
      document.body.classList.toggle('mv-preview', !edit);
      if (!edit) requestAnimationFrame(updateFitScale);
    });
  });
  // 初始进入编辑视图
  document.body.classList.add('mv-edit');

  // 手机顶部：汉堡按钮展开/收起操作菜单
  const navToggle = $('#btn-nav-toggle');
  const actions = $('.topbar-actions');
  navToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = actions.classList.toggle('open');
    navToggle.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', (e) => {
    if (actions.classList.contains('open') && !actions.contains(e.target) && e.target !== navToggle) {
      actions.classList.remove('open');
      navToggle.setAttribute('aria-expanded', 'false');
    }
  });

  // 只导出当前可见视图里的 A4 页面（隐藏视图里的页面 html2canvas 会渲染成 0×0）
  const activePages = () => {
    const sel = state.mode === 'collection' ? '#collection-view'
      : state.mode === 'coloring' ? '#coloring-view'
      : state.mode === 'daily' ? '#daily-view' : '#sheet-view';
    return $$(`${sel} .a4-page`);
  };
  const exportName = () => {
    if (state.mode === 'collection') return collectionTitle();
    if (state.mode === 'coloring') return '识字涂色字帖';
    return state.title;
  };

  // 导出（导出期间移除预览缩放，保证原尺寸与清晰度）
  const withOriginalSize = async (fn) => {
    document.body.classList.add('exporting');
    // 笔顺学习页没有 A4 页面，导出时临时显示实时预览容器，结束后还原
    const wasStroke = state.mode === 'stroke';
    if (wasStroke) {
      $('#sheet-view').hidden = false;
      $('#stroke-view').hidden = true;
    }
    // 手机编辑视图下预览区被 CSS 隐藏，html2canvas 会得到 0×0 画布，
    // 因此导出期间临时切到预览视图，结束后还原。
    const wasEdit = document.body.classList.contains('mv-edit');
    if (wasEdit) {
      document.body.classList.remove('mv-edit');
      document.body.classList.add('mv-preview');
      $$('.mv-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === 'preview'));
    }
    // --fit-scale 是设在 view 上的 inline 变量，CSS 继承覆盖不到，需用 JS 临时归 1
    const views = [$('#sheet-view'), $('#daily-view'), $('#coloring-view'), $('.collection-preview')].filter(Boolean);
    const saved = views.map((v) => v.style.getPropertyValue('--fit-scale'));
    views.forEach((v) => v.style.setProperty('--fit-scale', '1'));
    try { await fn(); }
    finally {
      document.body.classList.remove('exporting');
      views.forEach((v, i) => saved[i] ? v.style.setProperty('--fit-scale', saved[i]) : v.style.removeProperty('--fit-scale'));
      if (wasStroke) {
        $('#sheet-view').hidden = true;
        $('#stroke-view').hidden = false;
      }
      if (wasEdit) {
        document.body.classList.remove('mv-preview');
        document.body.classList.add('mv-edit');
        $$('.mv-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === 'edit'));
      }
    }
  };
  $('#btn-png').addEventListener('click', () => withOriginalSize(async () => {
    const nodes = activePages();
    if (!nodes.length) return toast('请先生成字帖');
    toast('正在生成图片…');
    try { await exportPNG(nodes, exportName()); toast('图片已导出'); }
    catch (e) { console.error(e); toast(e.message || '导出失败，请重试'); }
  }));
  $('#btn-pdf').addEventListener('click', () => withOriginalSize(async () => {
    const nodes = activePages();
    if (!nodes.length) return toast('请先勾选合集内容');
    toast('正在生成 PDF…');
    try { await exportPDF(nodes, exportName()); toast('PDF 已导出'); }
    catch (e) { console.error(e); toast(e.message || '导出失败，请重试'); }
  }));
  $('#btn-print').addEventListener('click', () => window.print());

  // 右下角悬浮赞赏
  bindReward();
  // 打印服务广告：左栏卡片 / 右下角入口 → 打开海报大图
  bindPrintAd();
}

/** 打印服务广告：仅做展示，不干预打印与导出流程 */
function bindPrintAd() {
  const modal = $('#print-ad-modal');
  if (!modal) return;
  const open = () => { modal.hidden = false; };
  const close = () => { modal.hidden = true; };

  [$('#print-ad'), $('#print-ad-fab')].forEach((el) => {
    if (!el) return;
    el.addEventListener('click', open);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
    });
  });
  $$('[data-ad-close]').forEach((el) => el.addEventListener('click', close));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) close();
  });
}

const REWARD_PAY_CFG = {
  alipay: { src: '/reward/alipay-card.png', tip: '打开支付宝扫一扫' },
  wechat: { src: '/reward/wechat-card.png', tip: '打开微信扫一扫 · 请作者喝杯咖啡' },
  redpacket: { src: '/reward/redpacket.jpg', tip: '打开支付宝扫一扫 · 天天有优惠' },
};
/** 打开赞赏码放大层（右下角打赏面板与反馈弹窗打赏条共用） */
function openRewardLightbox(pay) {
  const cfg = REWARD_PAY_CFG[pay];
  if (!cfg) return;
  const box = $('#reward-lightbox');
  if (!box) return;
  $('#reward-lightbox-img').src = cfg.src;
  $('#reward-lightbox-tip').textContent = cfg.tip;
  box.hidden = false;
}

/** 右下角悬浮工具组：反馈（建议/许愿）+ 赞赏，默认收起为小钮 */
function bindReward() {
  const dock = $('#float-dock');
  const toggle = $('#fd-toggle');
  const menu = $('#fd-menu');
  const pop = $('#reward-pop');
  const box = $('#reward-lightbox');

  // 浮钮菜单默认收起；点小钮展开，点外部/再次点击收起
  const closeMenu = () => {
    menu.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
  };
  const toggleMenu = (e) => {
    if (e) e.stopPropagation();
    const open = menu.hidden;
    menu.hidden = !open;
    pop.hidden = true; // 展开菜单时收起赞赏面板
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.addEventListener('click', toggleMenu);
  toggle.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleMenu(); }
  });
  document.addEventListener('click', (e) => {
    if (!dock.contains(e.target) && !pop.contains(e.target)) closeMenu();
  });

  // 菜单项：建议 / 许愿走反馈弹窗；咖啡走赞赏面板（默认不展开）
  $$('.fd-item').forEach((item) => {
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      const act = item.dataset.act;
      closeMenu();
      if (act === 'redpacket') {
        openRewardLightbox('redpacket');
      } else if (act === 'coffee') {
        pop.hidden = false;
      } else {
        openFeedback(act === 'wish' ? 'wish' : 'suggestion');
      }
    });
  });

  // 赞赏面板：点击放大 / 收起
  const closePop = () => { pop.hidden = true; };
  $('#reward-close').addEventListener('click', closePop);
  $$('.reward-item').forEach((item) => {
    item.addEventListener('click', () => openRewardLightbox(item.dataset.pay));
  });

  const closeBox = () => { box.hidden = true; };
  $$('[data-reward-close]').forEach((el) => el.addEventListener('click', closeBox));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !box.hidden) { e.stopImmediatePropagation(); closeBox(); }
  });
}

/** 用户建议 / 功能许愿：弹窗表单 + 提交到后端 */
let feedbackType = 'suggestion';
function openFeedback(type) {
  const modal = $('#feedback-modal');
  if (!modal) return;
  feedbackType = type || 'suggestion';
  $$('.fb-tab').forEach((t) => t.classList.toggle('active', t.dataset.ftype === feedbackType));
  $('#fb-title').textContent = feedbackType === 'wish' ? '许愿一个新功能' : '写下你的建议';
  $('#fb-subtitle').textContent = feedbackType === 'wish'
    ? '告诉我你希望字帖生成器增加什么能力'
    : '你的每一条建议都会被认真阅读';
  $('#fb-submit').textContent = feedbackType === 'wish' ? '提交许愿' : '提交建议';
  $('#fb-error').textContent = '';
  modal.hidden = false;
  setTimeout(() => $('#fb-content')?.focus(), 60);
}
function closeFeedback() {
  const m = $('#feedback-modal');
  if (m) m.hidden = true;
}
function bindFeedback() {
  const modal = $('#feedback-modal');
  if (!modal) return;
  $$('.fb-tab').forEach((tab) => tab.addEventListener('click', () => {
    feedbackType = tab.dataset.ftype;
    $$('.fb-tab').forEach((t) => t.classList.toggle('active', t === tab));
    $('#fb-title').textContent = feedbackType === 'wish' ? '许愿一个新功能' : '写下你的建议';
    $('#fb-submit').textContent = feedbackType === 'wish' ? '提交许愿' : '提交建议';
    $('#fb-error').textContent = '';
  }));
  $$('[data-fb-close]').forEach((el) => el.addEventListener('click', closeFeedback));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) closeFeedback();
  });

  // 弹窗内打赏（默认展开）：点击放大，复用放大层
  $$('.fb-reward-item').forEach((item) => {
    item.addEventListener('click', () => openRewardLightbox(item.dataset.pay));
  });

  const content = $('#fb-content');
  content.addEventListener('input', () => {
    $('#fb-count').textContent = `${content.value.length} / 2000`;
  });
  $('#fb-submit').addEventListener('click', async () => {
    const text = content.value.trim();
    const err = $('#fb-error');
    if (text.length < 2) { err.textContent = '请至少写 2 个字'; return; }
    const btn = $('#fb-submit');
    btn.disabled = true;
    btn.textContent = '提交中…';
    try {
      const res = await fetch('/api/feedback/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: feedbackType, content: text, contact: $('#fb-contact').value.trim() }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || '提交失败');
      content.value = '';
      $('#fb-contact').value = '';
      $('#fb-count').textContent = '0 / 2000';
      err.textContent = '';
      closeFeedback();
      toast(feedbackType === 'wish' ? '许愿已收到，感谢你！' : '建议已收到，感谢你！');
    } catch (e) {
      err.textContent = '提交失败，请稍后重试';
    } finally {
      btn.disabled = false;
      btn.textContent = feedbackType === 'wish' ? '提交许愿' : '提交建议';
    }
  });
}

/** 合集预览缩放控件：适应 / 75% / 100% */
function setCollectionZoom(v) {
  state.collectionZoom = v;
  $('.collection-preview')?.classList.toggle('zoomed', v != null);
  $$('#cp-zoom button').forEach((b) => {
    const val = b.dataset.zoom === 'fit' ? null : Number(b.dataset.zoom);
    b.classList.toggle('active', val === v);
  });
  requestAnimationFrame(updateFitScale);
}

function bindCollectionZoom() {
  $$('#cp-zoom button').forEach((b) => b.addEventListener('click', () => {
    setCollectionZoom(b.dataset.zoom === 'fit' ? null : Number(b.dataset.zoom));
  }));
  $('#cb-toggle').addEventListener('click', () => {
    const on = document.body.classList.toggle('cb-expanded');
    $('#cb-toggle').setAttribute('aria-expanded', String(on));
    $('#cb-toggle').textContent = on ? '收起 ⌃' : '筛选 ⌄';
    requestAnimationFrame(updateFitScale);
  });
}

/** 小屏 + 合集模式时，右下角浮钮进一步缩小、赞赏面板保持收起，避免遮挡 A4 页 */
let rewardCompactState = null;
function syncRewardResponsive(force = false) {
  const dock = $('#float-dock');
  const pop = $('#reward-pop');
  if (!dock || !pop) return;
  const compact = document.body.classList.contains('mode-collection') && window.innerWidth <= 1024;
  if (!force && compact === rewardCompactState) return;
  rewardCompactState = compact;
  document.body.classList.toggle('dock-compact', compact);
  if (compact) pop.hidden = true;
}

function bindSeg(selector, key) {
  $$(`${selector} button`).forEach((btn) => {
    btn.addEventListener('click', () => {
      $$(`${selector} button`).forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state[key] = btn.dataset.value;
      refresh();
    });
  });
}

function applyDict() {
  const lines = $('#dict-input').value.split('\n').map((l) => l.trim()).filter(Boolean);
  const words = lines.map((line) => {
    const parts = line.split(/\s+/);
    if (parts.length < 2) return null;
    return { word: parts[0], pinyin: parts.slice(1).join(' ') };
  }).filter(Boolean);
  try {
    addUserDict(words);
    refresh();
    toast(`已应用 ${words.length} 条词条`);
  } catch (e) {
    toast('词库格式有误');
  }
}

// ---------- 输入历史记录（localStorage 本机缓存） ----------
const HISTORY_KEY = 'moyun_input_history_v1';
const HISTORY_MAX = 12;

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return { text: [], stroke: [] };
    const data = JSON.parse(raw);
    return {
      text: Array.isArray(data.text) ? data.text : [],
      stroke: Array.isArray(data.stroke) ? data.stroke : [],
    };
  } catch (e) {
    return { text: [], stroke: [] };
  }
}

function saveHistory(history) {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history)); } catch (e) { /* 隐私模式/容量满时静默降级 */ }
}

/** 记一条输入历史：去空白、去空值、相同内容提到最前、最多 HISTORY_MAX 条 */
function pushHistory(kind, value) {
  const v = String(value || '').trim();
  if (!v) return;
  const history = loadHistory();
  const list = history[kind] || (history[kind] = []);
  const existing = list.findIndex((it) => it.value === v);
  if (existing >= 0) list.splice(existing, 1);
  list.unshift({ value: v, time: Date.now() });
  history[kind] = list.slice(0, HISTORY_MAX);
  saveHistory(history);
}

function formatHistTime(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function renderHistory(kind) {
  const listEl = $(`[data-hist-list="${kind}"]`);
  if (!listEl) return;
  const items = loadHistory()[kind] || [];
  if (!items.length) {
    listEl.innerHTML = '<div class="hist-empty">暂无记录，输入内容后会自动保存到这里</div>';
    return;
  }
  listEl.innerHTML = items.map((it, i) => `
    <button type="button" class="hist-item" data-hist-kind="${kind}" data-hist-index="${i}" title="${escapeHtml(it.value)}">
      <span class="hist-item-text">${escapeHtml(it.value.replace(/\s+/g, ' ').slice(0, 60))}</span>
      <span class="hist-item-time">${formatHistTime(it.time)}</span>
    </button>`).join('');
}

function setHistPanelOpen(kind, open) {
  const panel = $(kind === 'text' ? '#text-history-panel' : '#stroke-history-panel');
  const btn = $(kind === 'text' ? '#btn-text-history' : '#btn-stroke-history');
  if (!panel || !btn) return;
  panel.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
  if (open) renderHistory(kind);
}

function bindHistory() {
  // 主输入框：输入停止 1.2s 后自动保存
  let textTimer = null;
  $('#text-input').addEventListener('input', () => {
    clearTimeout(textTimer);
    textTimer = setTimeout(() => pushHistory('text', $('#text-input').value), 1200);
  });
  $('#text-input').addEventListener('blur', () => { clearTimeout(textTimer); pushHistory('text', $('#text-input').value); });
  // 笔顺输入框：同样自动保存；点「演示笔顺」时立即保存
  let strokeTimer = null;
  $('#stroke-char-input').addEventListener('input', () => {
    clearTimeout(strokeTimer);
    strokeTimer = setTimeout(() => pushHistory('stroke', $('#stroke-char-input').value), 1200);
  });
  $('#stroke-char-input').addEventListener('blur', () => { clearTimeout(strokeTimer); pushHistory('stroke', $('#stroke-char-input').value); });
  $('#btn-stroke-query').addEventListener('click', () => { clearTimeout(strokeTimer); pushHistory('stroke', $('#stroke-char-input').value); });

  // 展开/收起
  $('#btn-text-history').addEventListener('click', () => {
    setHistPanelOpen('text', $('#text-history-panel').hidden);
  });
  $('#btn-stroke-history').addEventListener('click', () => {
    setHistPanelOpen('stroke', $('#stroke-history-panel').hidden);
  });

  // 点击历史项 → 回填并触发对应渲染
  document.addEventListener('click', (e) => {
    const item = e.target.closest('.hist-item');
    if (item) {
      const kind = item.dataset.histKind;
      const idx = Number(item.dataset.histIndex);
      const entry = (loadHistory()[kind] || [])[idx];
      if (!entry) return;
      if (kind === 'text') {
        $('#text-input').value = entry.value;
        refresh();
        toast('已填入历史输入');
      } else {
        $('#stroke-char-input').value = entry.value;
        pushHistory('stroke', entry.value);  // 提到最前
        loadViewWriters(entry.value);
        toast('已填入历史演示');
      }
      setHistPanelOpen(kind, false);
      return;
    }
    const clearBtn = e.target.closest('[data-hist-clear]');
    if (clearBtn) {
      const kind = clearBtn.dataset.histClear;
      const history = loadHistory();
      history[kind] = [];
      saveHistory(history);
      renderHistory(kind);
      toast('历史记录已清空');
      return;
    }
    // 点空白处关闭面板
    if (!e.target.closest('.hist-panel') && !e.target.closest('.hist-toggle')) {
      setHistPanelOpen('text', false);
      setHistPanelOpen('stroke', false);
    }
  });

  // 初始化列表内容（面板默认隐藏）
  renderHistory('text');
  renderHistory('stroke');
}

// ---------- 识字涂色 ----------
/** 生成/刷新识字涂色页（每字一页；干扰字优先取用户主输入里的其余字） */
async function renderColoring() {
  const container = $('#coloring-pages');
  const targets = extractColoringTargets($('#coloring-char-input').value);
  if (!targets.length) {
    container.innerHTML = '<div style="padding:60px;color:#9aa;font-size:14px">请输入要练习的汉字，或点击上方预设主题</div>';
    $('#page-info').textContent = '共 0 页';
    return;
  }
  const charData = await fetchCharsData(targets);
  const extraChars = extractColoringTargets($('#text-input').value, 40);
  await renderColoringPages(targets, {
    container,
    centerStyle: state.coloringStyle || 'auto',
    extraChars,
    charData,
  });
  $('#page-info').textContent = `共 ${targets.length} 页 · 每字一页`;
  requestAnimationFrame(updateFitScale);
}

/** 绑定识字涂色控件（预设主题 / 生成 / 打乱 / 中心字样式） */
function bindColoring() {
  const presetBox = $('#coloring-presets');
  COLORING_THEMES.forEach((t) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cp-chip';
    b.textContent = t.name;
    b.title = t.chars;
    b.addEventListener('click', () => {
      $('#coloring-char-input').value = t.chars;
      renderColoring();
    });
    presetBox.appendChild(b);
  });
  $('#btn-coloring-query').addEventListener('click', renderColoring);
  $('#btn-coloring-shuffle').addEventListener('click', renderColoring);
  $('#coloring-char-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); renderColoring(); }
  });
  $('#coloring-center-style').addEventListener('click', (e) => {
    const b = e.target.closest('[data-value]');
    if (!b) return;
    $$('#coloring-center-style button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    state.coloringStyle = b.dataset.value;
    renderColoring();
  });
}

// ---------- 启动 ----------
bindEvents();
bindHistory();
bindColoring();
bindCollectionZoom();
bindFeedback();
syncRewardResponsive(true);
initFestive();

// 渲染完成后自动包裹页面并计算缩放（覆盖普通/每日/笔顺/涂色所有路径）
['#pages', '#daily-pages', '#coloring-pages', '#collection-pages'].forEach((sel) => {
  const el = $(sel);
  if (!el) return;
  const mo = new MutationObserver(() => {
    if (document.body.classList.contains('exporting')) return;
    requestAnimationFrame(updateFitScale);
  });
  mo.observe(el, { childList: true });
});
// 窗口尺寸变化时重算（桌面/移动切换、旋转屏幕）
let fitResizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(fitResizeTimer);
  fitResizeTimer = setTimeout(() => { updateFitScale(); syncRewardResponsive(); }, 120);
});

render();

// 分享链接 / 刷新恢复：按 hash 直达对应模块（replaceState，不产生多余历史记录）
const initialMode = modeFromHash();
if (initialMode && initialMode !== state.mode) setMode(initialMode);
