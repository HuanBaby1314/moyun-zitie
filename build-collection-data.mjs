/**
 * 生成「分级合集」静态数据 public/collection/data.json
 * 数据来源（均为开源 / 公有领域）：
 *  - dhjz/hanzi-study (MIT)  poem/data.js       小学 12 册古诗词（含逐句拼音）
 *  - dhjz/hanzi-study (MIT)  js/lib/dataList.js 1303 个常用汉字（含拼音、组词、例句）
 *  - pwxcoo/chinese-xinhua (MIT) data/word.json 汉字部首与例字
 *  - 文章/故事：古籍与蒙学经典（公有领域）节选与白话改写
 */
import fs from 'node:fs';

const R = 'research/';
const items = [];
const push = (o) => items.push({ id: `c${items.length + 1}`, ...o });
const gradeName = (g) => ['一', '二', '三', '四', '五', '六'][g - 1] + '年级';
const volName = (g, up) => `${gradeName(g)}${up ? '上册' : '下册'}`;

// ---------- 1. 古诗：12 册 → 6 个年级 ----------
let poemSrc = fs.readFileSync(R + 'poem-data.js', 'utf8')
  .replace(/^window\.poemData\s*=\s*/, '').trim().replace(/;\s*$/, '');
const poemGroups = JSON.parse(poemSrc);
poemGroups.forEach((group, gi) => {
  const grade = Math.floor(gi / 2) + 1;
  const volume = volName(grade, gi % 2 === 0);
  group.forEach((p) => {
    push({
      grade, volume, category: 'poem',
      title: p.title, subtitle: `${p.dynasty} · ${p.author}`,
      lines: p.lines, pinyins: p.pinyins || [],
      count: p.lines.length,
    });
  });
});

// ---------- 2. 常用汉字：按年级分段、每组 30 字 ----------
const dlSrc = fs.readFileSync(R + 'dataList.js', 'utf8');
const win = {};
new Function('window', dlSrc)(win);
const seen = new Set();
const chars = win.dataList.filter((x) => {
  if (!x.w || seen.has(x.w)) return false;
  seen.add(x.w); return true;
});
const perGradeChars = Math.ceil(chars.length / 6);
for (let g = 1; g <= 6; g++) {
  const seg = chars.slice((g - 1) * perGradeChars, g * perGradeChars);
  const groupSize = 60;   // 8 列 × 8 行 = 64 格/页，一页写满更省纸
  const groups = Math.ceil(seg.length / groupSize);
  for (let k = 0; k < groups; k++) {
    const part = seg.slice(k * groupSize, (k + 1) * groupSize);
    push({
      grade: g, category: 'hanzi',
      title: `生字描红 · 第 ${k + 1} 组`,
      subtitle: `${part.length} 字 · 含拼音与组词`,
      chars: part.map((x) => ({ c: x.w, py: x.y, word: x.p })),
      count: part.length,
    });
  }
}

// ---------- 3. 部首：取常见部首，每年级 20 个，附例字 ----------
const wordData = JSON.parse(fs.readFileSync(R + 'word.json', 'utf8'));
const commonChars = new Set(chars.map((x) => x.w));
const radicalMap = new Map();
wordData.forEach((x) => {
  const r = x.radicals;
  if (!r || !x.word) return;
  if (!radicalMap.has(r)) radicalMap.set(r, []);
  const arr = radicalMap.get(r);
  if (arr.length < 40 && /^[\u4e00-\u9fa5]$/.test(x.word) && Number(x.strokes) <= 12 && x.pinyin) {
    arr.push({ c: x.word, py: x.pinyin, common: commonChars.has(x.word) ? 1 : 0 });
  }
});
const RADICAL_NAMES = {
  '氵': '三点水', '艹': '草字头', '口': '口字旁', '木': '木字旁', '扌': '提手旁', '亻': '单人旁',
  '钅': '金字旁', '月': '月字旁', '虫': '虫字旁', '讠': '言字旁', '土': '提土旁', '阝': '耳刀旁',
  '忄': '竖心旁', '纟': '绞丝旁', '女': '女字旁', '竹': '竹字头', '王': '王字旁', '辶': '走之底',
  '石': '石字旁', '疒': '病字旁', '火': '火字旁', '足': '足字旁', '日': '日字旁', '山': '山字旁',
  '目': '目字旁', '鱼': '鱼字旁', '心': '心字底', '犭': '反犬旁', '贝': '贝字旁', '鸟': '鸟字旁',
  '宀': '宝盖头', '酉': '酉字旁', '衤': '衣字旁', '禾': '禾木旁', '刂': '立刀旁', '马': '马字旁',
  '车': '车字旁', '门': '门字框', '页': '页字旁', '米': '米字旁', '巾': '巾字旁', '广': '广字旁',
  '饣': '食字旁', '大': '大字头', '礻': '示字旁', '彳': '双人旁', '舟': '舟字旁', '田': '田字旁',
  '穴': '穴宝盖', '雨': '雨字头', '力': '力字旁', '攵': '反文旁', '尸': '尸字头', '囗': '围字框',
  '子': '子字旁', '衣': '衣字底', '一': '横部', '戈': '戈字旁', '羽': '羽字旁', '冫': '两点水',
  '灬': '四点底', '厂': '偏厂儿', '冖': '秃宝盖', '八': '八字头', '人': '人字头', '儿': '儿字底',
  '又': '又字旁', '卩': '单耳刀', '刀': '刀字旁', '匕': '匕字旁', '匚': '三框儿', '十': '十字头',
  '卜': '卜字旁', '厶': '私字儿', '廴': '建之旁', '兀': '兀字旁', '尢': '尤字旁', '弋': '弋字旁',
  '彐': '雪字底', '巛': '三拐儿', '幺': '幺字旁', '廾': '弄字底', '弓': '弓字旁', '彡': '三撇儿',
  '虍': '虎字头', '糸': '紧字底', '罒': '四字头', '皿': '皿字底', '殳': '殳字旁', '爫': '爪字头',
};
const RADICAL_PY = {
  '氵': 'shuǐ', '艹': 'cǎo', '口': 'kǒu', '木': 'mù', '扌': 'shǒu', '亻': 'rén', '钅': 'jīn',
  '月': 'yuè', '虫': 'chóng', '讠': 'yán', '土': 'tǔ', '阝': 'yì', '忄': 'xīn', '纟': 'sī',
  '女': 'nǚ', '竹': 'zhú', '王': 'wáng', '辶': 'chuò', '火': 'huǒ', '日': 'rì', '山': 'shān',
  '目': 'mù', '心': 'xīn', '犭': 'quǎn', '宀': 'mián', '禾': 'hé', '刂': 'dāo', '门': 'mén',
  '雨': 'yǔ', '冫': 'bīng', '灬': 'huǒ', '人': 'rén',
};
const radicalList = [...radicalMap.entries()]
  .filter(([, arr]) => arr.length >= 3)
  .sort((a, b) => b[1].length - a[1].length)
  .slice(0, 120)
  .map(([r, arr]) => ({
    r, name: RADICAL_NAMES[r] || `${r}部`, py: RADICAL_PY[r] || '',
    examples: arr.sort((a, b) => b.common - a.common).slice(0, 3).map(({ c, py }) => ({ c, py })),
  }));
for (let g = 1; g <= 6; g++) {
  const part = radicalList.slice((g - 1) * 20, g * 20);
  if (!part.length) continue;
  push({
    grade: g, category: 'radical',
    title: `常用部首 · 第 ${g} 组`,
    subtitle: `${part.length} 个部首 · 含名称与例字`,
    radicals: part, count: part.length,
  });
}

// ---------- 4. 拼音：按年级的拼音要点 ----------
const PINYIN_GROUPS = [
  { grade: 1, title: '声母与单韵母', subtitle: '23 个声母 + 6 个单韵母', list: 'b p m f d t n l g k h j q x zh ch sh r z c s y w a o e i u ü'.split(' ') },
  { grade: 2, title: '复韵母与整体认读', subtitle: '复韵母、鼻韵母与整体认读音节', list: 'ai ei ui ao ou iu ie üe er an en in un ün ang eng ing ong zhi chi shi ri zi ci si yi wu yu ye yue yuan yin yun ying'.split(' ') },
  { grade: 3, title: '多音字拼读', subtitle: '常见多音字，两种读音对照', list: ['长 cháng/zhǎng', '乐 lè/yuè', '行 xíng/háng', '重 chóng/zhòng', '朝 zhāo/cháo', '还 hái/huán', '都 dōu/dū', '为 wéi/wèi', '得 dé/děi', '地 dì/de', '着 zhe/zháo', '只 zhī/zhǐ', '数 shǔ/shù', '好 hǎo/hào', '空 kōng/kòng', '种 zhǒng/zhòng', '觉 jué/jiào', '发 fā/fà', '背 bèi/bēi', '转 zhuǎn/zhuàn', '相 xiāng/xiàng', '假 jiǎ/jià', '应 yīng/yìng', '卷 juǎn/juàn'] },
  { grade: 4, title: '易错读音', subtitle: '容易读错的字音，逐字练习', list: ['氛 fēn', '恪 kè', '糙 cāo', '庇 bì', '嫉 jí', '诲 huì', '膝 xī', '剖 pōu', '暂 zàn', '塑 sù', '脊 jǐ', '瞥 piē', '械 xiè', '劣 liè', '谊 yì', '召 zhào', '惩 chéng', '符 fú', '即 jí', '仍 réng', '框 kuàng', '谊 yì', '憎 zēng', '缚 fù'] },
  { grade: 5, title: '轻声儿化与隔音', subtitle: '轻声、儿化与隔音符号音节', list: ['妈妈 mā ma', '桌子 zhuō zi', '我们 wǒ men', '石头 shí tou', '花儿 huā r', '鸟儿 niǎo r', '小孩儿 xiǎo hái r', '一会儿 yí huì r', '皮袄 pí ǎo', '西安 xī ān', '方案 fāng àn', '海鸥 hǎi ōu', '饥饿 jī è', '酷爱 kù ài', '堤岸 dī àn', '余额 yú é', '女儿 nǚ ér', '木耳 mù ěr'] },
  { grade: 6, title: '拼音综合复习', subtitle: '小学阶段重点音节汇总', list: 'bà mā shū xué xiě zì dú shū péng yǒu lǎo shī tóng xué chūn tiān qiū fēng xuě huā yuè liàng tài yáng xīng xing zhōng guó jiā xiāng měi lì nǔ lì chéng gōng'.split(' ') },
];
PINYIN_GROUPS.forEach((g) => push({
  grade: g.grade, category: 'pinyin', title: `拼音书写 · ${g.title}`, subtitle: g.subtitle,
  syllables: g.list, count: g.list.length,
}));

// ---------- 5. 文章（小古文 / 蒙学，公有领域） ----------
const ARTICLES = [
  { grade: 1, title: '三字经（节选）', author: '宋 · 王应麟', lines: ['人之初，性本善。', '性相近，习相远。', '苟不教，性乃迁。', '教之道，贵以专。', '昔孟母，择邻处。', '子不学，断机杼。'] },
  { grade: 1, title: '弟子规（节选）', author: '清 · 李毓秀', lines: ['弟子规，圣人训。', '首孝悌，次谨信。', '泛爱众，而亲仁。', '有余力，则学文。', '父母呼，应勿缓。', '父母命，行勿懒。'] },
  { grade: 2, title: '千字文（节选）', author: '南朝 · 周兴嗣', lines: ['天地玄黄，宇宙洪荒。', '日月盈昃，辰宿列张。', '寒来暑往，秋收冬藏。', '闰余成岁，律吕调阳。', '云腾致雨，露结为霜。'] },
  { grade: 2, title: '论语·学而（节选）', author: '春秋 · 孔子及弟子', lines: ['子曰：学而时习之，不亦说乎？', '有朋自远方来，不亦乐乎？', '人不知而不愠，不亦君子乎？', '吾日三省吾身。', '温故而知新，可以为师矣。'] },
  { grade: 3, title: '司马光', author: '《宋史》', lines: ['群儿戏于庭，一儿登瓮，足跌没水中。', '众皆弃去，光持石击瓮破之，', '水迸，儿得活。'] },
  { grade: 3, title: '守株待兔', author: '《韩非子》', lines: ['宋人有耕者。田中有株，', '兔走触株，折颈而死。', '因释其耒而守株，冀复得兔。', '兔不可复得，而身为宋国笑。'] },
  { grade: 4, title: '精卫填海', author: '《山海经》', lines: ['炎帝之少女，名曰女娃。', '女娃游于东海，溺而不返，', '故为精卫，常衔西山之木石，', '以堙于东海。'] },
  { grade: 4, title: '王戎不取道旁李', author: '《世说新语》', lines: ['王戎七岁，尝与诸小儿游。', '看道边李树多子折枝，诸儿竞走取之，唯戎不动。', '人问之，答曰：树在道边而多子，此必苦李。', '取之，信然。'] },
  { grade: 5, title: '古人谈读书（一）', author: '《论语》', lines: ['知之为知之，不知为不知，是知也。', '敏而好学，不耻下问。', '默而识之，学而不厌，诲人不倦。', '我非生而知之者，好古，敏以求之者也。'] },
  { grade: 5, title: '自相矛盾', author: '《韩非子》', lines: ['楚人有鬻盾与矛者，誉之曰：', '吾盾之坚，物莫能陷也。', '又誉其矛曰：吾矛之利，于物无不陷也。', '或曰：以子之矛陷子之盾，何如？', '其人弗能应也。'] },
  { grade: 6, title: '学弈', author: '《孟子》', lines: ['弈秋，通国之善弈者也。', '使弈秋诲二人弈，其一人专心致志，惟弈秋之为听；', '一人虽听之，一心以为有鸿鹄将至，思援弓缴而射之。', '虽与之俱学，弗若之矣。'] },
  { grade: 6, title: '两小儿辩日', author: '《列子》', lines: ['孔子东游，见两小儿辩斗，问其故。', '一儿曰：我以日始出时去人近，而日中时远也。', '一儿以日初出远，而日中时近也。', '孔子不能决也。两小儿笑曰：孰为汝多知乎？'] },
  { grade: 6, title: '伯牙鼓琴', author: '《吕氏春秋》', lines: ['伯牙鼓琴，锺子期听之。', '方鼓琴而志在太山，锺子期曰：善哉乎鼓琴，巍巍乎若太山。', '少选之间而志在流水，锺子期又曰：善哉乎鼓琴，汤汤乎若流水。', '锺子期死，伯牙破琴绝弦，终身不复鼓琴。'] },
];
ARTICLES.forEach((a) => push({
  grade: a.grade, category: 'article', title: a.title, subtitle: a.author,
  lines: a.lines, count: a.lines.length,
}));

// ---------- 6. 故事（成语 / 寓言 / 历史故事，公有领域题材白话改写） ----------
const STORIES = [
  { grade: 1, title: '孔融让梨', lines: ['东汉时，有个孩子叫孔融，家里有七个兄弟。', '有一天，父亲端来一盘梨，让孩子们自己挑。', '孔融挑了最小的一个。父亲问他为什么。', '他说：我年纪小，应该吃小的，大的留给哥哥们。', '大家都夸他懂礼貌、懂得谦让。'] },
  { grade: 1, title: '乌鸦喝水', lines: ['一只乌鸦口渴了，到处找水喝。', '它看见一个瓶子，瓶子里有水，可是瓶口小、水又浅。', '乌鸦想了想，把旁边的石子一颗一颗放进瓶子里。', '瓶子里的水渐渐升高，乌鸦终于喝到了水。', '遇到困难多动脑筋，总能想出办法。'] },
  { grade: 2, title: '亡羊补牢', lines: ['从前有个牧羊人，早上发现少了一只羊。', '原来羊圈破了个窟窿，夜里狼把羊叼走了。', '邻居劝他修羊圈，他不听。', '第二天又少了一只羊，他才赶快堵上窟窿。', '从此狼再也进不来了。出了问题及时补救，还不算晚。'] },
  { grade: 2, title: '揠苗助长', lines: ['宋国有个人，嫌自家禾苗长得太慢。', '他把禾苗一棵一棵往上拔高，忙了一整天。', '回家说：今天我帮禾苗长高了！', '儿子跑到田里一看，禾苗全都枯死了。', '违背规律急于求成，反而会把事情弄糟。'] },
  { grade: 3, title: '狐假虎威', lines: ['老虎捉到一只狐狸，狐狸说：我是天帝派来的百兽之长。', '你若不信，跟在我后面走一趟，看谁不怕我。', '老虎答应了。狐狸大摇大摆走在前面，野兽们纷纷逃开。', '老虎以为大家真的怕狐狸，却不知道它们怕的是自己。', '借别人的威势吓唬人，终究不是真本事。'] },
  { grade: 3, title: '画蛇添足', lines: ['楚国有人祭祀后，赏给门客一壶酒。', '大家约定：谁先画好蛇，谁就喝酒。', '一人先画完，见别人还没画好，便给蛇添上脚。', '另一人画完夺过酒壶说：蛇本来没有脚，你怎么能添脚呢？', '多此一举，反而失去了本该得到的东西。'] },
  { grade: 4, title: '愚公移山', lines: ['古时有位愚公，家门前挡着太行、王屋两座大山。', '他带领子孙挖山开路，把土石运到渤海边上。', '有人笑他太傻，他说：我死了有儿子，儿子还有孙子，', '子子孙孙没有穷尽，山却不会再长高，怎么会挖不平？', '坚持不懈，再大的困难也能一点点克服。'] },
  { grade: 4, title: '铁杵成针', lines: ['李白小时候读书不用功，常常跑到外面玩。', '一天他看见一位老妇人在磨一根铁棒。', '老妇人说：我要把它磨成一根绣花针。', '李白很受触动，从此发奋读书。', '只要功夫深，铁杵磨成针。'] },
  { grade: 5, title: '完璧归赵', lines: ['赵国得到和氏璧，秦王说愿意用十五座城来换。', '蔺相如带着玉璧出使秦国，见秦王并无诚意。', '他机智地取回玉璧，派人连夜送回赵国。', '面对强秦，他据理力争，最终完好归赵。', '有勇有谋，才能守住该守的东西。'] },
  { grade: 5, title: '草船借箭', lines: ['周瑜请诸葛亮十天内造出十万支箭，诸葛亮却说只要三天。', '他借来二十条扎满草把子的船，趁大雾逼近曹军水寨。', '曹操不敢出兵，只命弓弩手远远放箭。', '船两面受箭，草把上插满了箭，天亮时满载而归。', '善用天时与人心，胜过一味蛮干。'] },
  { grade: 6, title: '负荆请罪', lines: ['蔺相如立功后位在廉颇之上，廉颇很不服气。', '蔺相如处处避让，说：秦国不敢攻赵，是因为有我们两人在。', '廉颇听说后十分惭愧，背着荆条上门请罪。', '两人从此同心协力，共同保卫赵国。', '知错能改、以大局为重，最是难得。'] },
  { grade: 6, title: '田忌赛马', lines: ['田忌常与齐威王赛马，马匹相差不多，却总是输。', '孙膑看了说：我有办法让你赢。', '他让田忌用下等马对齐王上等马，用上等马对中等马，用中等马对下等马。', '结果一负两胜，田忌赢了整场比赛。', '同样的条件，换个顺序与策略，结果大不相同。'] },
];
STORIES.forEach((s) => push({
  grade: s.grade, category: 'story', title: s.title, subtitle: '经典故事 · 阅读与抄写',
  lines: s.lines, count: s.lines.length,
}));

// ---------- 输出 ----------
const out = {
  meta: {
    grades: [1, 2, 3, 4, 5, 6].map((g) => ({ id: g, name: gradeName(g) })),
    categories: [
      { id: 'pinyin', name: '拼音' }, { id: 'radical', name: '部首' }, { id: 'hanzi', name: '汉字' },
      { id: 'poem', name: '古诗' }, { id: 'article', name: '文章' }, { id: 'story', name: '故事' },
    ],
    sources: [
      'dhjz/hanzi-study (MIT)：小学 12 册古诗词、1303 常用汉字',
      'pwxcoo/chinese-xinhua (MIT)：汉字部首与例字',
      '古籍与蒙学经典（公有领域）：小古文、成语寓言故事',
    ],
  },
  items,
};
fs.mkdirSync('public/collection', { recursive: true });
fs.writeFileSync('public/collection/data.json', JSON.stringify(out));
const byGrade = {}, byCat = {};
items.forEach((x) => { byGrade[x.grade] = (byGrade[x.grade] || 0) + 1; byCat[x.category] = (byCat[x.category] || 0) + 1; });
console.log('items', items.length, 'bytes', fs.statSync('public/collection/data.json').size);
console.log('byGrade', byGrade, 'byCat', byCat);
