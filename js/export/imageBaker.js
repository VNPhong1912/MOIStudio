/**
 * imageBaker.js
 * Renders a Step's composite media block (single photo or multi-photo P.X.1 + P.X.2...)
 * together with all %UV annotations (Region Boxes, Sequence Pins ①→②→③, Loupe Zoom insets,
 * OK/NG stamps, and P.X.Y top-left badges) onto a crisp offscreen HTMLCanvasElement -> PNG bytes.
 */

import { chooseSubMediaArrangement } from '../core/layoutSolver.js';

function loadImageElement(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Draw a single SubMedia photo + its %UV annotations + top-left P.X.Y / Step badge inside rect (rx, ry, rw, rh).
 */
export function renderSubMediaIntoRect(ctx, img, sub, rect, showBadge = true) {
  const { x: rx, y: ry, w: rw, h: rh } = rect;

  // Frame background
  ctx.save();
  drawRoundedRect(ctx, rx, ry, rw, rh, 6);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.clip();

  // Letterbox contain fit so %UV coordinates on image remain 100% accurate
  let drawX = rx;
  let drawY = ry;
  let drawW = rw;
  let drawH = rh;

  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const imgAspect = img.naturalWidth / img.naturalHeight;
    const boxAspect = rw / rh;
    if (imgAspect > boxAspect) {
      drawW = rw;
      drawH = rw / imgAspect;
      drawY = ry + (rh - drawH) / 2;
    } else {
      drawH = rh;
      drawW = rh * imgAspect;
      drawX = rx + (rw - drawW) / 2;
    }
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
  } else {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Chưa có ảnh', rx + rw / 2, ry + rh / 2);
  }

  const anns = sub.annotations || [];

  // 1. Loupe Zoom Insets (native high-res crop)
  for (const ann of anns.filter((a) => a.type === 'LOUPE')) {
    if (!img) continue;
    const cx = drawX + (ann.xPct ?? 0.5) * drawW;
    const cy = drawY + (ann.yPct ?? 0.5) * drawH;
    const rSrcPct = ann.rPct ?? 0.08;
    const loupeSize = Math.min(drawW, drawH) * 0.34;
    const lx = (ann.xPct ?? 0.5) > 0.5 ? rx + 10 : rx + rw - loupeSize - 10;
    const ly = ry + rh - loupeSize - 10;

    // Source circle
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, rSrcPct * Math.min(drawW, drawH), 0, Math.PI * 2);
    ctx.stroke();

    // Leader line
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(lx + loupeSize / 2, ly + loupeSize / 2);
    ctx.stroke();

    // Magnified inset square
    ctx.save();
    drawRoundedRect(ctx, lx, ly, loupeSize, loupeSize, 8);
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.clip();
    const sx = Math.max(0, ((ann.xPct ?? 0.5) - rSrcPct) * img.naturalWidth);
    const sy = Math.max(0, ((ann.yPct ?? 0.5) - rSrcPct) * img.naturalHeight);
    const sw = Math.min(img.naturalWidth - sx, rSrcPct * 2 * img.naturalWidth);
    const sh = Math.min(img.naturalHeight - sy, rSrcPct * 2 * img.naturalHeight);
    if (sw > 2 && sh > 2) {
      ctx.drawImage(img, sx, sy, sw, sh, lx, ly, loupeSize, loupeSize);
    }
    ctx.restore();
    drawRoundedRect(ctx, lx, ly, loupeSize, loupeSize, 8);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // 2. Region Boxes (Location callouts: CN1, EC1...)
  for (const ann of anns.filter((a) => a.type === 'REGION_BOX')) {
    const bx = drawX + (ann.xPct ?? 0.2) * drawW;
    const by = drawY + (ann.yPct ?? 0.2) * drawH;
    const bw = Math.max(14, (ann.wPct ?? 0.15) * drawW);
    const bh = Math.max(14, (ann.hPct ?? 0.15) * drawH);

    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 3;
    ctx.strokeRect(bx, by, bw, bh);

    if (ann.label) {
      ctx.font = 'bold 13px sans-serif';
      const tw = ctx.measureText(ann.label).width + 12;
      const th = 20;
      const tagX = Math.min(rx + rw - tw - 2, Math.max(rx + 2, bx));
      const tagY = by - th - 2 >= ry + 2 ? by - th - 2 : by + bh + 2;

      ctx.fillStyle = '#dc2626';
      drawRoundedRect(ctx, tagX, tagY, tw, th, 4);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(ann.label, tagX + 6, tagY + th / 2);
    }
  }

  // 3. Sequence Pins ① -> ② -> ③
  const seqPins = anns
    .filter((a) => a.type === 'SEQ_PIN')
    .sort((a, b) => (a.num || 0) - (b.num || 0));

  if (seqPins.length > 1) {
    ctx.save();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    seqPins.forEach((p, idx) => {
      const px = drawX + p.xPct * drawW;
      const py = drawY + p.yPct * drawH;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  }

  for (const p of seqPins) {
    const px = drawX + p.xPct * drawW;
    const py = drawY + p.yPct * drawH;
    ctx.beginPath();
    ctx.arc(px, py, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#ef4444';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.num || 1), px, py + 0.5);
  }

  // 4. OK / NG Stamps
  for (const stmp of anns.filter((a) => a.type === 'OK_NG')) {
    const isOk = stmp.status !== 'NG';
    const sx = drawX + (stmp.xPct ?? 0.85) * drawW;
    const sy = drawY + (stmp.yPct ?? 0.14) * drawH;
    const w = 44;
    const h = 24;
    drawRoundedRect(ctx, sx - w / 2, sy - h / 2, w, h, 5);
    ctx.fillStyle = isOk ? '#16a34a' : '#dc2626';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isOk ? 'OK' : 'NG', sx, sy + 0.5);
  }

  // 5. Top-left P.X.Y / Step Badge
  if (showBadge && sub.badge) {
    ctx.font = 'bold 13px sans-serif';
    const bText = sub.badge;
    const bw = ctx.measureText(bText).width + 16;
    const bh = 23;
    drawRoundedRect(ctx, rx + 7, ry + 7, bw, bh, 5);
    ctx.fillStyle = bText.startsWith('P.') ? '#1d4ed8' : '#0f172a';
    ctx.fill();
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(bText, rx + 15, ry + 7 + bh / 2);
  }

  ctx.restore();

  // Crisp outer border
  drawRoundedRect(ctx, rx, ry, rw, rh, 6);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/**
 * Bake an entire Step's media zone (including P.X.1 + P.X.2 multi-photo grid) into a PNG Uint8Array.
 */
export async function bakeStepCompositePngBytes(step, widthPx = 760, heightPx = 460) {
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, widthPx, heightPx);

  const subs = step.subItems || [];
  const imgs = await Promise.all(subs.map((s) => loadImageElement(s.imageDataUrl)));
  const arr = chooseSubMediaArrangement(subs);
  const gap = 8;
  const pad = 4;
  const innerW = widthPx - pad * 2;
  const innerH = heightPx - pad * 2;

  if (subs.length === 1) {
    renderSubMediaIntoRect(ctx, imgs[0], subs[0], { x: pad, y: pad, w: innerW, h: innerH }, true);
  } else if (subs.length === 2 && arr.mode === 'PAIR_H') {
    const wHalf = (innerW - gap) / 2;
    renderSubMediaIntoRect(ctx, imgs[0], subs[0], { x: pad, y: pad, w: wHalf, h: innerH }, true);
    renderSubMediaIntoRect(ctx, imgs[1], subs[1], { x: pad + wHalf + gap, y: pad, w: wHalf, h: innerH }, true);
  } else if (subs.length === 2 && arr.mode === 'PAIR_V') {
    const hHalf = (innerH - gap) / 2;
    renderSubMediaIntoRect(ctx, imgs[0], subs[0], { x: pad, y: pad, w: innerW, h: hHalf }, true);
    renderSubMediaIntoRect(ctx, imgs[1], subs[1], { x: pad, y: pad + hHalf + gap, w: innerW, h: hHalf }, true);
  } else if (subs.length === 3) {
    const wLeft = innerW * 0.54 - gap / 2;
    const wRight = innerW - wLeft - gap;
    const hHalf = (innerH - gap) / 2;
    renderSubMediaIntoRect(ctx, imgs[0], subs[0], { x: pad, y: pad, w: wLeft, h: innerH }, true);
    renderSubMediaIntoRect(ctx, imgs[1], subs[1], { x: pad + wLeft + gap, y: pad, w: wRight, h: hHalf }, true);
    renderSubMediaIntoRect(
      ctx,
      imgs[2],
      subs[2],
      { x: pad + wLeft + gap, y: pad + hHalf + gap, w: wRight, h: hHalf },
      true
    );
  } else {
    const cols = 2;
    const rows = Math.max(1, Math.ceil(subs.length / cols));
    const cw = (innerW - gap * (cols - 1)) / cols;
    const ch = (innerH - gap * (rows - 1)) / rows;
    subs.forEach((sub, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      renderSubMediaIntoRect(
        ctx,
        imgs[idx],
        sub,
        { x: pad + c * (cw + gap), y: pad + r * (ch + gap), w: cw, h: ch },
        true
      );
    });
  }

  const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  const ab = await blob.arrayBuffer();
  return new Uint8Array(ab);
}
