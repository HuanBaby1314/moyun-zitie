import { pinyin, getInitialAndFinal, addDict, segment } from 'pinyin-pro';

/**
 * 拼音 / 注音数据服务
 * - pinyin-pro：整段文本注音，多音字按词组消歧；内置词库 + 可自定义词库
 * - 自实现「带调拼音 -> 注音符号(ㄅㄆㄇㄈ)」，覆盖隔音字母、整体认读、jqx+ü 等边界
 * - 自己处理声调符号，避免 pinyin-pro 对「数字调字符串」再转换的异常
 */

const HAN_RE = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;
export function isHan(ch) {
  return HAN_RE.test(ch);
}

// ---------- 声调符号 ----------
const TONE_SYMBOL = {
  a: ['a', 'ā', 'á', 'ǎ', 'à'],
  o: ['o', 'ō', 'ó', 'ǒ', 'ò'],
  e: ['e', 'ē', 'é', 'ě', 'è'],
  i: ['i', 'ī', 'í', 'ǐ', 'ì'],
  u: ['u', 'ū', 'ú', 'ǔ', 'ù'],
  v: ['ü', 'ǖ', 'ǘ', 'ǚ', 'ǜ'],
};

// 标调优先级：a > o > e > i/u(后者优先) > ü
function toneVowel(final) {
  if (final.includes('a')) return 'a';
  if (final.includes('o')) return 'o';
  if (final.includes('e')) return 'e';
  if (final.includes('iu')) return 'u';
  if (final.includes('ui')) return 'i';
  if (final.includes('i')) return 'i';
  if (final.includes('u')) return 'u';
  if (final.includes('v')) return 'v';
  return final[0] || '';
}

/** 数字调转符号调：'zhong1' -> 'zhōng'，'nv3' -> 'nǚ' */
export function numberToSymbol(py) {
  if (!py) return '';
  const m = py.match(/^(.*?)([0-5])$/);
  if (!m) return py;
  const [, body, toneStr] = m;
  const tone = Number(toneStr);
  if (tone === 0 || tone === 5) return body.replace(/v/g, 'ü');
  const { initial, final } = getInitialAndFinal(body, { type: 'array' });
  const normFinal = (final || '').replace(/ü/g, 'v');
  const vowel = toneVowel(normFinal);
  if (!vowel) return body;
  const marked = TONE_SYMBOL[vowel][tone];
  let result = (initial + normFinal).replace(vowel, marked);
  // jqx 后的 ü 标准写作 u（jū/qu/xù），去掉两点
  if (/^[jqx]$/.test(initial || '')) {
    result = result.replace(/ǖ/g, 'ū').replace(/ǘ/g, 'ú').replace(/ǚ/g, 'ǔ').replace(/ǜ/g, 'ù');
  }
  return result.replace(/v/g, 'ü');
}

// ---------- 注音符号 ----------
const INITIAL_MAP = {
  b: 'ㄅ', p: 'ㄆ', m: 'ㄇ', f: 'ㄈ',
  d: 'ㄉ', t: 'ㄊ', n: 'ㄋ', l: 'ㄌ',
  g: 'ㄍ', k: 'ㄎ', h: 'ㄏ',
  j: 'ㄐ', q: 'ㄑ', x: 'ㄒ',
  zh: 'ㄓ', ch: 'ㄔ', sh: 'ㄕ', r: 'ㄖ',
  z: 'ㄗ', c: 'ㄘ', s: 'ㄙ',
};
const FINAL_MAP = {
  i: 'ㄧ', u: 'ㄨ', v: 'ㄩ',
  a: 'ㄚ', o: 'ㄛ', e: 'ㄜ',
  ai: 'ㄞ', ei: 'ㄟ', ao: 'ㄠ', ou: 'ㄡ',
  an: 'ㄢ', en: 'ㄣ', ang: 'ㄤ', eng: 'ㄥ', ong: 'ㄨㄥ', er: 'ㄦ',
  ia: 'ㄧㄚ', ie: 'ㄧㄝ', iao: 'ㄧㄠ', iu: 'ㄧㄡ',
  ian: 'ㄧㄢ', in: 'ㄧㄣ', iang: 'ㄧㄤ', ing: 'ㄧㄥ', iong: 'ㄩㄥ',
  ua: 'ㄨㄚ', uo: 'ㄨㄛ', uai: 'ㄨㄞ', ui: 'ㄨㄟ',
  uan: 'ㄨㄢ', un: 'ㄨㄣ', uang: 'ㄨㄤ', ueng: 'ㄨㄥ',
  ve: 'ㄩㄝ', van: 'ㄩㄢ', vn: 'ㄩㄣ',
};
const TONE_MARK = { 0: '', 1: '', 2: 'ˊ', 3: 'ˇ', 4: 'ˋ', 5: '' };

/** 从任意形式的韵母里提取声调并去掉调号，返回 [纯韵母, 声调] */
function stripTone(final) {
  const num = final.match(/([0-5])$/);
  if (num) return [final.slice(0, -1), Number(num[1])];
  const table = [
    [/[āēīōūǖ]/g, 1], [/[áéíóúǘ]/g, 2],
    [/[ǎěǐǒǔǚ]/g, 3], [/[àèìòùǜ]/g, 4],
  ];
  for (const [re, t] of table) {
    if (re.test(final)) {
      const plain = final
        .replace(/[āáǎà]/g, 'a').replace(/[ēéěè]/g, 'e')
        .replace(/[īíǐì]/g, 'i').replace(/[ōóǒò]/g, 'o')
        .replace(/[ūúǔù]/g, 'u').replace(/[ǖǘǚǜ]/g, 'v');
      return [plain, t];
    }
  }
  return [final, 0];
}

/** 带调拼音 -> 注音符号。入参支持 'zhong1' / 'zhōng' / 'zhong' */
export function pinyinToZhuyin(py) {
  if (!py) return '';
  const { initial, final: rawFinal } = getInitialAndFinal(py, { type: 'array' });
  const [finalRaw, tone] = stripTone(rawFinal || '');
  const final = finalRaw.replace(/ü/g, 'v');

  // w 开头的零声母合口呼：pinyin-pro 把 uei/uen/ueng 简写成 ei/en/eng，需还原 u 介音
  const W_MAP = {
    u: 'ㄨ', ei: 'ㄨㄟ', en: 'ㄨㄣ', eng: 'ㄨㄥ',
  };

  let zhuyinFinal;
  if (initial === 'y') {
    if (final === 'i') zhuyinFinal = 'ㄧ';
    else if (final === 'u') zhuyinFinal = 'ㄩ';            // yu
    else if (final === 'ue') zhuyinFinal = 'ㄩㄝ';         // yue
    else if (final === 'uan') zhuyinFinal = 'ㄩㄢ';        // yuan
    else if (final === 'un') zhuyinFinal = 'ㄩㄣ';         // yun
    else if (final === 'ong') zhuyinFinal = 'ㄩㄥ';        // yong
    else if (/^(ia|ie|iao|iu|ian|in|iang|ing)$/.test(final)) zhuyinFinal = FINAL_MAP[final];
    else zhuyinFinal = FINAL_MAP['i' + final] || FINAL_MAP[final] || '';
  } else if (initial === 'w') {
    zhuyinFinal = W_MAP[final] || FINAL_MAP['u' + final] || FINAL_MAP[final] || '';
  } else if (/^[jqx]$/.test(initial)) {
    const umap = { u: 'ㄩ', ue: 'ㄩㄝ', uan: 'ㄩㄢ', un: 'ㄩㄣ' };
    zhuyinFinal = umap[final] || FINAL_MAP[final] || '';
  } else if (/^(zh|ch|sh|r|z|c|s)$/.test(initial) && final === 'i') {
    zhuyinFinal = ''; // 整体认读音节：空韵，声母已表音
  } else {
    zhuyinFinal = FINAL_MAP[final] || '';
  }
  const zhuyinInitial = INITIAL_MAP[initial] || '';
  return zhuyinInitial + zhuyinFinal + (TONE_MARK[tone] ?? '');
}

/**
 * 整段文本 -> token 数组。每个汉字带数字调拼音、符号调拼音、注音。
 * spaced 模式下 pinyin-pro 返回长度与字符数一一对应，保证对齐。
 */
export function annotateText(text) {
  const chars = Array.from(text);
  let pyNum, pySym;
  try {
    const opt = { type: 'array', nonZh: 'spaced' };
    pyNum = pinyin(text, { ...opt, toneType: 'num' });
    pySym = pinyin(text, { ...opt, toneType: 'symbol' }); // 让 pinyin-pro 直接产出符号调，最准确
  } catch {
    pyNum = chars.map((c) => (isHan(c) ? '' : c));
    pySym = pyNum.slice();
  }
  // 兜底：长度不一致时退化为逐字符
  if (pyNum.length !== chars.length || pySym.length !== chars.length) {
    pyNum = chars.map((c) => (isHan(c) ? pinyin(c, { type: 'array', toneType: 'num' })[0] || '' : c));
    pySym = chars.map((c) => (isHan(c) ? pinyin(c, { type: 'array', toneType: 'symbol' })[0] || '' : c));
  }
  return chars.map((ch, i) => {
    if (!isHan(ch)) return { char: ch, isHan: false, pinyin: '', pinyinDisplay: ch, zhuyin: '' };
    const py = pyNum[i] || '';
    return {
      char: ch,
      isHan: true,
      pinyin: py,
      pinyinDisplay: pySym[i] || numberToSymbol(py),
      zhuyin: pinyinToZhuyin(py),
    };
  });
}

/** 自定义词库：words = [{ word:'重庆', pinyin:'chong2 qing4' }] */
export function addUserDict(words) {
  const dict = {};
  for (const w of words || []) {
    if (w && w.word && w.pinyin) dict[w.word] = w.pinyin;
  }
  if (Object.keys(dict).length) addDict(dict);
}

export function segmentText(text) {
  return segment(text);
}
