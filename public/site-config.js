/*
 * 墨韵字帖 · 第三方统计与广告配置
 * ------------------------------------------------------------
 * 这个文件放在站点根目录，改完保存即可在上线环境生效，不需要重新构建。
 *
 * 1) 百度统计
 *    已直接内联在 index / guide / privacy / about 的 <head> 中
 *    （ID: fde9951dd5b663bb6168c9d37cb43ffe），不需要在此重复配置。
 *
 * 2) 百度联盟
 *    在 https://union.baidu.com 注册并通过站点审核、创建“代码位”后，
 *    把每个广告位对应的 cpro_id（形如 u1234567）填进 slots。
 *    enabled 改成 true 后，页面里已预留的广告位会自动显示。
 *
 * 3) 百度自动推送（可选）
 *    在 https://ziyuan.baidu.com 完成站点验证后，把 baiduAutoPush 改为 true，
 *    每次访问会自动向百度提交当前页面 URL；未验证站点前请保持 false。
 *
 * 4) Google Analytics 4（可选）
 *    在 https://analytics.google.com 创建媒体资源 → 添加「网站」数据流，
 *    网址填 https://zt.tuzitv.asia/，复制衡量 ID（形如 G-XXXXXXXXXX）
 *    填入 measurementId，并把 enabled 改为 true。
 *    保存本文件即刻生效，无需重新构建；留空 / enabled 为 false 时
 *    完全不会加载任何 Google 脚本。与百度统计互不冲突。
 */
window.ZT_SITE_CONFIG = {
  baiduAutoPush: true,

  googleAnalytics: {
    enabled: true,
    measurementId: 'G-6722CHT02Y'
  },

  baiduUnion: {
    enabled: false,
    slots: {
      // 字帖工具左侧面板底部（300 x 250 矩形）
      panel: '',
      // 内容页（教程 / 隐私 / 关于）文章顶部横幅
      'guide-top': '',
      'guide-mid': '',
      'privacy-top': '',
      'about-top': ''
    }
  }
};
