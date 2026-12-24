import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

/** 把单个 DOM 节点渲染成 canvas */
async function nodeToCanvas(node, scale = 2) {
  // 显式指定导出区域尺寸：不要用 windowWidth/windowHeight，
  // 它们会把克隆文档视口压成节点大小，导致 html2canvas 产出 0×0 画布。
  const width = node.scrollWidth || Math.round(node.getBoundingClientRect().width);
  const height = node.scrollHeight || Math.round(node.getBoundingClientRect().height);
  const canvas = await html2canvas(node, {
    scale,
    width,
    height,
    backgroundColor: '#ffffff',
    useCORS: true,
    logging: false,
  });
  if (!canvas.width || !canvas.height) {
    throw new Error('页面渲染尺寸为 0，无法导出（请切换到预览后重试）');
  }
  return canvas;
}

/**
 * 逐页渲染时只保留当前页在布局中：html2canvas 每次都会克隆整篇文档并计算样式，
 * 页数多时（分级合集默认 20+ 页）会呈平方级变慢。隐藏其余页面可大幅提速且不影响本页内容。
 */
async function eachPageIsolated(pageNodes, perPage) {
  const fits = Array.from(document.querySelectorAll('.page-fit'));
  const saved = fits.map((f) => f.style.display);
  const ownFits = pageNodes.map((n) => fits.find((f) => f.contains(n)));
  try {
    for (let i = 0; i < pageNodes.length; i++) {
      fits.forEach((f) => { f.style.display = 'none'; });
      if (ownFits[i]) ownFits[i].style.display = '';
      await perPage(pageNodes[i]);
    }
  } finally {
    fits.forEach((f, i) => { f.style.display = saved[i]; });
  }
}

/** 导出所有 A4 页面为一张长图 PNG */
export async function exportPNG(pageNodes, filename = '字帖') {
  const canvases = [];
  await eachPageIsolated(pageNodes, async (node) => {
    canvases.push(await nodeToCanvas(node, 2));
  });
  const gap = 24;
  const width = Math.max(...canvases.map((c) => c.width));
  const height = canvases.reduce((sum, c) => sum + c.height, 0) + gap * (canvases.length - 1);
  const merged = document.createElement('canvas');
  merged.width = width;
  merged.height = height;
  const ctx = merged.getContext('2d');
  ctx.fillStyle = '#e9edf2';
  ctx.fillRect(0, 0, width, height);
  let y = 0;
  for (const c of canvases) {
    const x = Math.round((width - c.width) / 2);
    ctx.drawImage(c, x, y);
    y += c.height + gap;
  }
  const link = document.createElement('a');
  link.download = `${filename}.png`;
  link.href = merged.toDataURL('image/png');
  link.click();
}

/** 导出所有 A4 页面为 PDF（每页一张 A4） */
export async function exportPDF(pageNodes, filename = '字帖') {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  let i = 0;
  await eachPageIsolated(pageNodes, async (node) => {
    if (i > 0) pdf.addPage();
    const canvas = await nodeToCanvas(node, 2);
    const img = canvas.toDataURL('image/jpeg', 0.95);
    pdf.addImage(img, 'JPEG', 0, 0, 210, 297);
    i++;
  });
  pdf.save(`${filename}.pdf`);
}
