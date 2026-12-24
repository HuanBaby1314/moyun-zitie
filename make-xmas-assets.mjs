/**
 * 从 OpenMoji (CC BY-SA 4.0) 取圣诞元素 SVG，重映射到墨韵字帖配色。
 * 源项目：https://github.com/hfg-gmuend/openmoji
 */
import fs from 'node:fs';
import path from 'node:path';

const OUT = 'public/xmas';
const CACHE = 'research/xmas-raw';
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(CACHE, { recursive: true });

const MAP = {
  '#000000': '#3B3A36', '#000': '#3B3A36', '#3f3f3f': '#3B3A36',
  '#ffffff': '#FBF6EC', '#fff': '#FBF6EC',
  '#d22f27': '#C64B3F', '#ea5a47': '#D96A58',
  '#e27022': '#D9944A', '#f4aa41': '#E0B266',
  '#f1b31c': '#D9A44B', '#fcea2b': '#E6C77B',
  '#a57939': '#8C6446', '#6a462f': '#6E4E38',
  '#d0cfce': '#D8D1C5', '#9b9b9a': '#A8A095',
  '#b1cc33': '#4B8B64', '#5c9e31': '#3E7B59',
  '#61b2e4': '#8AB0BC',
};

const ITEMS = [
  ['1F384', 'tree'],       // 圣诞树
  ['1F385', 'santa'],      // 圣诞老人
  ['1F98C', 'reindeer'],   // 麋鹿
  ['1F381', 'gift'],       // 礼物
  ['1F9E6', 'sock'],       // 圣诞袜
  ['26C4', 'snowman'],     // 雪人
  ['2744', 'snowflake'],   // 雪花
  ['1F6D7', 'sleigh'],     // 雪橇
];

for (const [code, name] of ITEMS) {
  const src = path.join(CACHE, `${code}.svg`);
  if (!fs.existsSync(src)) {
    const url = `https://raw.githubusercontent.com/hfg-gmuend/openmoji/master/color/svg/${code}.svg`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`download failed ${code}: ${res.status}`);
    fs.writeFileSync(src, await res.text());
  }
  let svg = fs.readFileSync(src, 'utf8');
  svg = svg.replace(/#[0-9a-fA-F]{3,6}\b/g, (m) => MAP[m.toLowerCase()] || m);
  svg = svg.replace(/<svg\b/, '<svg role="img" aria-hidden="true"');
  fs.writeFileSync(path.join(OUT, name + '.svg'), svg.trim() + '\n');
  console.log(name + '.svg', svg.length);
}

// 圣诞帽（自绘，戴在品牌印章上）
const HAT = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 56" role="img" aria-hidden="true">
  <path d="M12 34 C16 14 34 5 51 9 C58 11 61 16 59 22 C57 29 48 32 38 32 L12 34 Z" fill="#C64B3F" stroke="#3B3A36" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="M52 9 C61 10 66 18 63 28 C61 34 56 36 51 33 C56 27 58 19 52 9 Z" fill="#D96A58" stroke="#3B3A36" stroke-width="2.2" stroke-linejoin="round"/>
  <circle cx="64" cy="31" r="5.5" fill="#FBF6EC" stroke="#3B3A36" stroke-width="2.2"/>
  <path d="M9 33 Q34 39 57 32 Q59 41 50 43 Q29 47 10 41 Z" fill="#FBF6EC" stroke="#3B3A36" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="M21 36 L20 44 M34 38 L34 46 M47 36 L48 43" stroke="#D8D1C5" stroke-width="1.4"/>
</svg>
`;
fs.writeFileSync(path.join(OUT, 'hat.svg'), HAT);
console.log('hat.svg', HAT.length);
