# 墨韵字帖 · 汉字字帖生成器

在线地址：https://zt.tuzitv.asia/

面向 3–6 岁孩子与家长、小学低年级识字练习的汉字字帖工具。输入任意文本，即可生成贴合 A4 打印的拼音 / 注音 / 田字格 / 笔顺描红字帖，也支持「每日一练」和「一至六年级分级合集」。

## 主要功能

- **拼音 / 注音字帖**：拼音四线三格、注音符号、标点占格、田字格描红、姓名与日期栏，A4 自动分页。
- **笔顺分解**：逐笔演示、虚线箭头与序号、首格完整范字、末笔红色提示，支持多字与重复输入。
- **每日一练**：姓名 / 日期 / 生字 / 笔顺格，可直接打印或导出图片、PDF。
- **分级合集**：一至六年级古诗、生字、词语、部首等分类内容，默认全选、按需勾选，一键导出 PDF。
- **输入历史**：主输入与笔顺输入自动保存在浏览器本地，点击即可回填。
- **反馈与许愿**：可选服务端收集用户建议，并通过邮件定时汇总（见 `server/`）。
- **圣诞轻量主题**：顶栏圣诞帽、圣诞树/礼物/圣诞袜/麋鹿/雪橇/圣诞老人/雪人装饰与全屏轻雪花；顶栏常驻「节日」开关，支持自动（12/1–12/26）、开启、关闭；打印与导出时自动隔离。
- **响应式**：手机 / iPad / 桌面三端适配，全局导航与编辑/预览框架保持一致。

## 技术栈

Vite + 原生 JavaScript / CSS；核心依赖 `pinyin-pro`、`hanzi-writer`、`html2canvas`、`jspdf`。笔顺字形数据来自 `hanzi-writer-data`，已本地化到 `public/hanzi-data/`，不依赖外部 CDN。

## 本地运行

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # 构建到 dist/
npm run preview   # 预览构建结果
```

## 部署说明

将 `dist/` 内的文件整个上传到站点根目录即可（静态站点，无需后端即可使用全部字帖功能）。`public/` 下的静态页面、统计配置与字形数据会随构建一起输出。

如需启用反馈邮件汇总：

1. 复制 `server/config.example.json` 为 `server/config.json`，填写管理员密码、163 SMTP 授权码与收件邮箱；
2. 按需修改 `server/feedback_server.py` 的服务端口，使用 `server/moyun-feedback.service` 注册为 systemd 服务；
3. 开发时 Vite 已将 `/api/feedback` 代理到 `127.0.0.1:8899`。

## 需自行补充的资源

以下文件涉及收款码、红包码与商家小程序码，出于安全考虑未纳入公开仓库，部署时请从本地或线上站点单独放入：

- `public/reward/alipay-card.png`、`wechat-card.png`、`redpacket.jpg` 等赞赏与红包图片
- `public/ad/print-ad.jpg` 打印服务广告图

## 数据来源

- 节日插画：[OpenMoji](https://github.com/hfg-gmuend/openmoji)（CC BY-SA 4.0），`public/xmas/` 内为按本站配色重映射后的 SVG，可用 `node make-xmas-assets.mjs` 重新生成
- 笔顺字形：`hanzi-writer-data`（本地 `public/hanzi-data/`）
- 分级合集：`public/collection/data.json`，由 `build-collection-data.mjs` 从开源与公有领域资料整理生成（含 `dhjz/hanzi-study`、`pwxcoo/chinese-xinhua` 等 MIT 数据源及蒙学经典节选）
