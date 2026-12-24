/*
 * 墨韵字帖 · 第三方统计与广告加载脚本
 * 依赖 site-config.js 里的 window.ZT_SITE_CONFIG。
 * 没有配置时不做任何事，对页面零影响。
 */
(function () {
  'use strict';

  var cfg = window.ZT_SITE_CONFIG || {};

  /* 百度统计代码已直接内联在各页面 <head> 中，不在此处动态加载 */

  /* ---------------- 百度自动推送（可选） ---------------- */
  if (cfg.baiduAutoPush === true) {
    var bp = document.createElement('script');
    bp.async = true;
    bp.src = 'https://zz.bdstatic.com/linksubmit/push.js';
    (document.head || document.documentElement).appendChild(bp);
  }

  /* ---------------- Google Analytics 4（可选） ---------------- */
  var gaCfg = cfg.googleAnalytics || {};
  var gaId = String(gaCfg.measurementId || '').trim();
  if (gaCfg.enabled === true && /^G-[A-Z0-9]+$/i.test(gaId)) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', gaId);
    var gaScript = document.createElement('script');
    gaScript.async = true;
    gaScript.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(gaId);
    (document.head || document.documentElement).appendChild(gaScript);
  }

  /* ---------------- 百度联盟广告位 ---------------- */
  var unionCfg = cfg.baiduUnion || {};
  var slotMap = unionCfg.slots || {};
  var hasId = Object.keys(slotMap).some(function (k) {
    return String(slotMap[k] || '').trim() !== '';
  });
  if (!unionCfg.enabled || !hasId) return;

  var scriptLoaded = false;
  var seq = 0;

  function loadUnionScript() {
    if (scriptLoaded) return;
    scriptLoaded = true;
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://cpro.baidustatic.com/cpro/ui/c.js';
    (document.body || document.documentElement).appendChild(s);
  }

  function mountSlot(el) {
    var key = el.getAttribute('data-ad-slot') || '';
    var cproId = String(slotMap[key] || '').trim();
    if (!cproId) return;

    var holder = el.querySelector('[data-ad-holder]') || el;
    var containerId = 'zt_ad_' + (++seq);
    var box = document.createElement('div');
    box.id = containerId;
    holder.appendChild(box);

    // 先显示容器再注册，保证广告脚本能取到正确的宽度
    el.hidden = false;

    var opt = { id: cproId, container: containerId, display: 'inlay-fix' };
    var size = el.getAttribute('data-ad-size');
    if (size) opt.size = size;

    (window.slotbydup = window.slotbydup || []).push(opt);
    loadUnionScript();
  }

  function initSlots() {
    var slots = document.querySelectorAll('[data-ad-slot]');
    for (var i = 0; i < slots.length; i++) mountSlot(slots[i]);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSlots);
  } else {
    initSlots();
  }
})();
