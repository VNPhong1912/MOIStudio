/**
 * imageBaker.js
 * Precision technical image renderer matching `Mẫu MOI mới` & VBA `LockAspectRatio`:
 * - Zero black letterbox bars: renders post-rotation / post-crop image edge-to-edge on aspect-locked frames
 * - Flush corner rectangular badges in Times New Roman Bold:
 *   * Top-Left: "STEP X" in warm orange-amber (#F4A261), black bold text
 *   * Top-Right: "P.X.Y" in bright cyan (#00B0F0), "OK" in green (#00B050), "NG" in red (#FF0000), black bold text
 * - Callout graphics matching factory reference + hit-testable geometry for pointer editing:
 *   * REGION_BOX: Bright cyan highlight frame (#00B0F0) + sleek orange leader arrow (#ED7D31) + optional location tag
 *   * SEQ_PIN: Golden-yellow oval (#FFC000) with black bold Times New Roman number (1, 2, 3...)
 *   * LOUPE: Optical zoom inset (1x..3x) with independently draggable target circle & inset box
 * - High-DPI Header Banner Bakers for Company Logo + ESD/RoHS (A1:D2) and PPE Safety Icons (O1:S2).
 */

import { ensureSubTransform, getEffectiveSubDimensions } from '../core/schema.js';

const _transformCache = new WeakMap();

export function loadImageElement(src) {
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

/**
 * Resolve cached offscreen canvas (or raw `img` when 0° & uncropped) applying `sub.transform`
 * (`rotateDeg` 0/90/180/270 CW followed by non-destructive `crop` {x, y, w, h}).
 */
export function resolveTransformedSource(img, sub, ignoreCrop = false) {
  if (!img) return null;
  const rawW = img.naturalWidth || img.width || 0;
  const rawH = img.naturalHeight || img.height || 0;
  if (rawW <= 0 || rawH <= 0) return img;

  const tf = ensureSubTransform(sub || { transform: { rotateDeg: 0, crop: null } });
  const rot = tf.rotateDeg;
  const crop = !ignoreCrop ? tf.crop : null;

  if (rot === 0 && !crop) return img;

  let perImgMap = _transformCache.get(img);
  if (!perImgMap) {
    perImgMap = new Map();
    _transformCache.set(img, perImgMap);
  }

  const cacheKey = `${rot}|${crop ? `${crop.x},${crop.y},${crop.w},${crop.h}` : 'full'}`;
  if (perImgMap.has(cacheKey)) {
    return perImgMap.get(cacheKey);
  }

  // 1. Build rotated frame if needed
  let rotSource = img;
  let rotW = rawW;
  let rotH = rawH;

  if (rot !== 0) {
    const rotKey = `${rot}|full`;
    if (perImgMap.has(rotKey)) {
      rotSource = perImgMap.get(rotKey);
      rotW = rotSource.width || rawW;
      rotH = rotSource.height || rawH;
    } else {
      rotW = rot === 90 || rot === 270 ? rawH : rawW;
      rotH = rot === 90 || rot === 270 ? rawW : rawH;
      const rCvs = document.createElement('canvas');
      rCvs.width = rotW;
      rCvs.height = rotH;
      const rCtx = rCvs.getContext('2d');
      rCtx.save();
      if (rot === 90) {
        rCtx.translate(rotW, 0);
        rCtx.rotate(Math.PI / 2);
      } else if (rot === 180) {
        rCtx.translate(rotW, rotH);
        rCtx.rotate(Math.PI);
      } else if (rot === 270) {
        rCtx.translate(0, rotH);
        rCtx.rotate(-Math.PI / 2);
      }
      rCtx.drawImage(img, 0, 0, rawW, rawH);
      rCtx.restore();
      perImgMap.set(rotKey, rCvs);
      rotSource = rCvs;
    }
  }

  if (!crop) {
    return rotSource;
  }

  // 2. Extract non-destructive crop region from rotated frame
  const sx = Math.max(0, Math.round(crop.x * rotW));
  const sy = Math.max(0, Math.round(crop.y * rotH));
  const sw = Math.max(16, Math.min(rotW - sx, Math.round(crop.w * rotW)));
  const sh = Math.max(16, Math.min(rotH - sy, Math.round(crop.h * rotH)));

  const cCvs = document.createElement('canvas');
  cCvs.width = sw;
  cCvs.height = sh;
  const cCtx = cCvs.getContext('2d');
  cCtx.drawImage(rotSource, sx, sy, sw, sh, 0, 0, sw, sh);

  if (perImgMap.size > 16) perImgMap.clear();
  perImgMap.set(cacheKey, cCvs);
  return cCvs;
}

/**
 * Compute exact draw rectangle inside `rect = { x, y, w, h }`.
 * When `rect` is aspect-locked to the image (within 4% rounding tolerance), draws 100% edge-to-edge!
 */
export function computeSubMediaDrawRect(rect, srcW, srcH, forceContain = false) {
  const { x: rx, y: ry, w: rw, h: rh } = rect;
  if (!srcW || !srcH || rw <= 0 || rh <= 0) {
    return { drawX: rx, drawY: ry, drawW: rw, drawH: rh };
  }
  const imgAspect = srcW / srcH;
  const boxAspect = rw / rh;
  if (!forceContain && Math.abs(imgAspect - boxAspect) / Math.max(0.01, boxAspect) <= 0.045) {
    return { drawX: rx, drawY: ry, drawW: rw, drawH: rh };
  }
  let drawW = rw;
  let drawH = rh;
  let drawX = rx;
  let drawY = ry;
  if (imgAspect > boxAspect) {
    drawW = rw;
    drawH = rw / imgAspect;
    drawY = ry + (rh - drawH) / 2;
  } else {
    drawH = rh;
    drawW = rh * imgAspect;
    drawX = rx + (rw - drawW) / 2;
  }
  return { drawX, drawY, drawW, drawH };
}

export function computeLoupeGeometry(ann, drawRect, outerRect) {
  const { drawX, drawY, drawW, drawH } = drawRect;
  const { x: rx, y: ry, w: rw, h: rh } = outerRect;
  const cx = drawX + (ann.xPct ?? 0.5) * drawW;
  const cy = drawY + (ann.yPct ?? 0.5) * drawH;
  const lvl = Math.max(1, Math.min(3, Number(ann.sizeLevel) || 1));
  const sizeScale = lvl === 3 ? 0.46 : lvl === 2 ? 0.36 : 0.28;
  const defaultRPct = lvl === 3 ? 0.054 : lvl === 2 ? 0.068 : 0.085;
  const rSrcPct = ann.rPct ?? defaultRPct;
  const rPx = Math.max(10, rSrcPct * Math.min(drawW, drawH));
  const loupeSize = Math.min(drawW, drawH) * sizeScale;

  let lx;
  let ly;
  if (ann.boxXPct != null && ann.boxYPct != null) {
    lx = drawX + ann.boxXPct * drawW - loupeSize / 2;
    ly = drawY + ann.boxYPct * drawH - loupeSize / 2;
  } else {
    lx = (ann.xPct ?? 0.5) > 0.5 ? rx + 8 : rx + rw - loupeSize - 8;
    ly = ry + rh - loupeSize - 8;
  }
  lx = Math.max(rx + 4, Math.min(rx + rw - loupeSize - 4, lx));
  ly = Math.max(ry + 4, Math.min(ry + rh - loupeSize - 4, ly));

  return { cx, cy, rSrcPct, rPx, loupeSize, lx, ly };
}

/**
 * Compute pixel-space hit-test descriptors for all annotations on `sub` inside `rect`
 * so `SELECT` pointer mode can click, drag, resize corners, or drag the Loupe inset box cleanly.
 */
export function getAnnotationHitRegions(sub, rect, rawImg = null) {
  const dim = getEffectiveSubDimensions(sub);
  const src = rawImg ? resolveTransformedSource(rawImg, sub, false) : null;
  const srcW = src ? src.naturalWidth || src.width || dim.effW : dim.effW;
  const srcH = src ? src.naturalHeight || src.height || dim.effH : dim.effH;
  const drawRect = computeSubMediaDrawRect(rect, srcW, srcH, false);
  const { drawX, drawY, drawW, drawH } = drawRect;

  const regions = [];
  const anns = sub?.annotations || [];

  anns.forEach((ann, idx) => {
    if (ann.type === 'REGION_BOX') {
      const bx = drawX + (ann.xPct ?? 0.2) * drawW;
      const by = drawY + (ann.yPct ?? 0.2) * drawH;
      const bw = Math.max(14, (ann.wPct ?? 0.15) * drawW);
      const bh = Math.max(14, (ann.hPct ?? 0.15) * drawH);
      regions.push({
        idx,
        type: 'REGION_BOX',
        ann,
        box: { x: bx, y: by, w: bw, h: bh },
        handles: {
          NW: { x: bx, y: by },
          NE: { x: bx + bw, y: by },
          SW: { x: bx, y: by + bh },
          SE: { x: bx + bw, y: by + bh }
        }
      });
    } else if (ann.type === 'SEQ_PIN') {
      const px = drawX + (ann.xPct ?? 0.5) * drawW;
      const py = drawY + (ann.yPct ?? 0.5) * drawH;
      regions.push({
        idx,
        type: 'SEQ_PIN',
        ann,
        center: { x: px, y: py, rx: 17, ry: 14.5 }
      });
    } else if (ann.type === 'LOUPE') {
      const lg = computeLoupeGeometry(ann, drawRect, rect);
      regions.push({
        idx,
        type: 'LOUPE',
        ann,
        targetCircle: { x: lg.cx, y: lg.cy, r: Math.max(14, lg.rPx + 4) },
        insetBox: { x: lg.lx, y: lg.ly, w: lg.loupeSize, h: lg.loupeSize }
      });
    }
  });

  return { drawRect, regions };
}

function drawArrowLine(ctx, fromX, fromY, toX, toY, color = '#ed7d31', lineWidth = 2.4) {
  const headLen = 9;
  const angle = Math.atan2(toY - fromY, toX - fromX);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(fromX, fromY);
  ctx.lineTo(toX, toY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(toX - headLen * Math.cos(angle - Math.PI / 6), toY - headLen * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(toX - headLen * Math.cos(angle + Math.PI / 6), toY - headLen * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawCornerTag(ctx, text, x, y, w, h, bgColor) {
  ctx.save();
  ctx.fillStyle = bgColor;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);

  ctx.fillStyle = '#000000';
  ctx.font = 'bold 13px "Times New Roman", Times, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
  ctx.restore();
}

function drawHandleSquare(ctx, cx, cy, size = 8) {
  const half = size / 2;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#f97316';
  ctx.lineWidth = 2;
  ctx.fillRect(cx - half, cy - half, size, size);
  ctx.strokeRect(cx - half, cy - half, size, size);
}

/**
 * Render a single SubMedia photo + its %UV annotations + flush Top-Left ("STEP X") and Top-Right ("P.X.Y" / "OK" / "NG") badges.
 * `editorOpts` is used ONLY by interactive live preview (`{ selectedAnnotIdx, ignoreCrop, hideAnnotations }`).
 */
export function renderSubMediaIntoRect(ctx, img, sub, rect, showBadges = true, editorOpts = null) {
  const { x: rx, y: ry, w: rw, h: rh } = rect;
  const ignoreCrop = Boolean(editorOpts?.ignoreCrop);
  const hideAnnotations = Boolean(editorOpts?.hideAnnotations);
  const selectedAnnotIdx = editorOpts?.selectedAnnotIdx ?? -1;

  ctx.save();
  ctx.beginPath();
  ctx.rect(rx, ry, rw, rh);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.clip();

  const src = resolveTransformedSource(img, sub, ignoreCrop);
  const srcW = src ? src.naturalWidth || src.width || 0 : 0;
  const srcH = src ? src.naturalHeight || src.height || 0 : 0;
  const drawRect = computeSubMediaDrawRect(rect, srcW, srcH, ignoreCrop);
  const { drawX, drawY, drawW, drawH } = drawRect;

  if (src && srcW > 0 && srcH > 0) {
    ctx.drawImage(src, drawX, drawY, drawW, drawH);
  } else {
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.fillStyle = '#475569';
    ctx.font = '13px "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.fillText('Chưa cấp ảnh', rx + rw / 2, ry + rh / 2);
  }

  const anns = hideAnnotations ? [] : sub.annotations || [];

  // 1. Loupe Zoom Insets (Supports 3 progressive size/magnification levels: 1, 2, 3 & draggable inset position)
  anns.forEach((ann, idx) => {
    if (ann.type !== 'LOUPE' || !src || srcW <= 0 || srcH <= 0) return;
    const lg = computeLoupeGeometry(ann, drawRect, rect);

    ctx.strokeStyle = '#00b0f0';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(lg.cx, lg.cy, lg.rPx, 0, Math.PI * 2);
    ctx.stroke();

    drawArrowLine(ctx, lg.lx + lg.loupeSize / 2, lg.ly + lg.loupeSize / 2, lg.cx, lg.cy, '#ed7d31', 2);

    ctx.save();
    ctx.beginPath();
    ctx.rect(lg.lx, lg.ly, lg.loupeSize, lg.loupeSize);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.clip();
    const sx = Math.max(0, ((ann.xPct ?? 0.5) - lg.rSrcPct) * srcW);
    const sy = Math.max(0, ((ann.yPct ?? 0.5) - lg.rSrcPct) * srcH);
    const sw = Math.min(srcW - sx, lg.rSrcPct * 2 * srcW);
    const sh = Math.min(srcH - sy, lg.rSrcPct * 2 * srcH);
    if (sw > 2 && sh > 2) {
      ctx.drawImage(src, sx, sy, sw, sh, lg.lx, lg.ly, lg.loupeSize, lg.loupeSize);
    }
    ctx.restore();
    ctx.strokeStyle = '#00b0f0';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(lg.lx, lg.ly, lg.loupeSize, lg.loupeSize);

    if (idx === selectedAnnotIdx) {
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(lg.cx, lg.cy, lg.rPx + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeRect(lg.lx - 2, lg.ly - 2, lg.loupeSize + 4, lg.loupeSize + 4);
      ctx.restore();
      drawHandleSquare(ctx, lg.lx, lg.ly);
      drawHandleSquare(ctx, lg.lx + lg.loupeSize, lg.ly);
      drawHandleSquare(ctx, lg.lx, lg.ly + lg.loupeSize);
      drawHandleSquare(ctx, lg.lx + lg.loupeSize, lg.ly + lg.loupeSize);
    }
  });

  // 2. Region Boxes (Cyan #00B0F0 solid or dashed frame + Orange #ED7D31 pointer arrow + optional Location tag)
  anns.forEach((ann, idx) => {
    if (ann.type !== 'REGION_BOX') return;
    const bx = drawX + (ann.xPct ?? 0.2) * drawW;
    const by = drawY + (ann.yPct ?? 0.2) * drawH;
    const bw = Math.max(14, (ann.wPct ?? 0.15) * drawW);
    const bh = Math.max(14, (ann.hPct ?? 0.15) * drawH);

    ctx.save();
    if (ann.lineStyle === 'DASHED' || ann.dashed) {
      ctx.setLineDash([8, 5]);
    }
    ctx.strokeStyle = '#00b0f0';
    ctx.lineWidth = 3.2;
    ctx.strokeRect(bx, by, bw, bh);
    ctx.restore();

    const arrowStartX = bx > rx + 48 ? bx - 36 : bx + bw + 36;
    const arrowStartY = Math.min(ry + rh - 8, by + bh + 26);
    const arrowEndX = bx > rx + 48 ? bx - 2 : bx + bw + 2;
    const arrowEndY = by + bh - 2;
    drawArrowLine(ctx, arrowStartX, arrowStartY, arrowEndX, arrowEndY, '#ed7d31', 2.2);

    if (ann.label) {
      ctx.font = 'bold 12.5px "Times New Roman", Times, serif';
      const tw = ctx.measureText(ann.label).width + 12;
      const th = 19;
      const tagX = Math.min(rx + rw - tw - 2, Math.max(rx + 2, bx));
      const tagY = by - th - 2 >= ry + 24 ? by - th - 2 : Math.min(ry + rh - th - 2, by + bh + 3);
      ctx.fillStyle = '#ffc000';
      ctx.fillRect(tagX, tagY, tw, th);
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      ctx.strokeRect(tagX, tagY, tw, th);
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ann.label, tagX + tw / 2, tagY + th / 2 + 0.5);
    }

    if (idx === selectedAnnotIdx) {
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(bx - 2, by - 2, bw + 4, bh + 4);
      ctx.restore();
      drawHandleSquare(ctx, bx, by);
      drawHandleSquare(ctx, bx + bw, by);
      drawHandleSquare(ctx, bx, by + bh);
      drawHandleSquare(ctx, bx + bw, by + bh);
    }
  });

  // 3. Sequence Pins (Golden-yellow ovals #FFC000 with Black Bold numerals 1, 2, 3...)
  const seqPinEntries = anns
    .map((a, idx) => ({ a, idx }))
    .filter((e) => e.a.type === 'SEQ_PIN')
    .sort((x, y) => (x.a.num || 0) - (y.a.num || 0));

  for (const { a: p, idx } of seqPinEntries) {
    const px = drawX + p.xPct * drawW;
    const py = drawY + p.yPct * drawH;
    ctx.beginPath();
    ctx.ellipse(px, py, 14, 11.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ffc000';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#78350f';
    ctx.stroke();

    ctx.fillStyle = '#000000';
    ctx.font = 'bold 13px "Times New Roman", Times, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.num || 1), px, py + 0.5);

    if (idx === selectedAnnotIdx) {
      ctx.save();
      ctx.setLineDash([3.5, 2.5]);
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(px, py, 18.5, 15.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 4. Extra inline OK/NG stamps if placed inside photo
  for (const stmp of anns.filter((a) => a.type === 'OK_NG')) {
    const isOk = stmp.status !== 'NG';
    const sx = drawX + (stmp.xPct ?? 0.85) * drawW;
    const sy = drawY + (stmp.yPct ?? 0.14) * drawH;
    drawCornerTag(ctx, isOk ? 'OK' : 'NG', sx - 21, sy - 11, 42, 22, isOk ? '#00b050' : '#ff0000');
  }

  // 5. Flush Corner Badges ("STEP 1" Top-Left in Orange, "P.1.1" / "OK" / "NG" Top-Right)
  if (showBadges) {
    const tagH = 23;
    if (sub.topLeftBadge) {
      ctx.font = 'bold 13px "Times New Roman", Times, serif';
      const wLeft = Math.max(58, ctx.measureText(sub.topLeftBadge).width + 16);
      drawCornerTag(ctx, sub.topLeftBadge, rx, ry, wLeft, tagH, '#f4a261');
    }
    if (sub.topRightBadge) {
      ctx.font = 'bold 13px "Times New Roman", Times, serif';
      const txtR = sub.topRightBadge;
      const wRight = Math.max(42, ctx.measureText(txtR).width + 16);
      const bgR =
        txtR === 'OK'
          ? '#00b050'
          : txtR === 'NG'
          ? '#ff0000'
          : '#00b0f0';
      drawCornerTag(ctx, txtR, rx + rw - wRight, ry, wRight, tagH, bgR);
    }
  }

  ctx.restore();

  // Sharp outer engineering border hugging the real image edges
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(rx, ry, rw, rh);
}

/**
 * Compute optimal high-DPI export pixel dimensions strictly matching `sub`'s post-crop/post-rotation aspect ratio.
 */
export function computeAspectMatchedBakeDimensions(sub, targetHeightPx = 440) {
  const dim = getEffectiveSubDimensions(sub);
  const asp = Math.max(0.45, Math.min(3.0, dim.aspect || 4 / 3));
  let h = targetHeightPx;
  let w = Math.round(h * asp);
  if (w > 920) {
    w = 920;
    h = Math.max(180, Math.round(w / asp));
  } else if (w < 240) {
    w = 240;
    h = Math.min(760, Math.round(w / asp));
  }
  return { widthPx: w, heightPx: h };
}

/**
 * Bake a single SubMedia image (with its corner STEP X / P.X.Y / OK / NG tags & callouts) into PNG bytes
 * strictly locked to the photo's real aspect ratio (zero black bars!).
 */
export async function bakeSingleSubMediaPngBytes(sub, widthPx = null, heightPx = null) {
  const autoDim = computeAspectMatchedBakeDimensions(sub, 440);
  const finalW = widthPx || autoDim.widthPx;
  const finalH = heightPx || autoDim.heightPx;

  const canvas = document.createElement('canvas');
  canvas.width = finalW;
  canvas.height = finalH;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, finalW, finalH);
  const img = await loadImageElement(sub.imageDataUrl);
  renderSubMediaIntoRect(ctx, img, sub, { x: 0, y: 0, w: finalW, h: finalH }, true, null);
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Draw Header Left Compliance Strip (Brand Logo/Text + ESD Triangle + RoHS Green Leaf) onto a canvas.
 */
export async function drawHeaderLeftBrandAndCompliance(canvas, meta = {}) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  let curX = 10;

  if (meta.brandLogoDataUrl) {
    const logoImg = await loadImageElement(meta.brandLogoDataUrl);
    if (logoImg && logoImg.naturalWidth > 0) {
      const maxH = h - 10;
      const maxW = w * 0.52;
      const ratio = Math.min(maxW / logoImg.naturalWidth, maxH / logoImg.naturalHeight);
      const lw = logoImg.naturalWidth * ratio;
      const lh = logoImg.naturalHeight * ratio;
      ctx.drawImage(logoImg, curX, (h - lh) / 2, lw, lh);
      curX += lw + 14;
    }
  } else if (meta.brandText) {
    ctx.fillStyle = '#0077b6';
    ctx.font = 'bold 26px "Arial Black", Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(meta.brandText, curX, h / 2 + 1);
    curX += ctx.measureText(meta.brandText).width + 16;
  }

  if (meta.complianceIcons?.esd !== false) {
    const triSize = 32;
    const cy = h / 2;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(curX + triSize / 2, cy - triSize / 2 + 1);
    ctx.lineTo(curX + triSize, cy + triSize / 2 - 1);
    ctx.lineTo(curX, cy + triSize / 2 - 1);
    ctx.closePath();
    ctx.fillStyle = '#facc15';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#111827';
    ctx.stroke();

    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(curX + 9, cy + 8);
    ctx.lineTo(curX + 23, cy - 3);
    ctx.stroke();
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 7.5px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ESD', curX + triSize / 2, cy + 11);
    ctx.restore();
    curX += triSize + 14;
  }

  if (meta.complianceIcons?.rohs !== false) {
    const cy = h / 2;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(curX + 22, cy, 22, 13, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#15803d';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10.5px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('RoHS', curX + 22, cy + 0.5);
    ctx.restore();
  }
}

/**
 * Draw Header Right PPE Safety Pictograms (Mask, ESD Wrist Strap, Gloves, Goggles) onto a canvas.
 */
export function drawHeaderRightPpeIcons(canvas, meta = {}) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const ppe = meta.ppeIcons || { mask: true, wristStrap: true, gloves: true, goggles: false };
  const active = [];
  if (ppe.mask) active.push('MASK');
  if (ppe.goggles) active.push('GOGGLES');
  if (ppe.wristStrap) active.push('WRIST');
  if (ppe.gloves) active.push('GLOVES');

  const spacing = 46;
  let curX = w - active.length * spacing - 6;
  const cy = h / 2;

  for (const kind of active) {
    const cx = curX + 20;
    ctx.save();
    ctx.strokeStyle = '#111827';
    ctx.fillStyle = '#111827';
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.arc(cx, cy, 17, 0, Math.PI * 2);
    ctx.stroke();

    if (kind === 'MASK') {
      ctx.beginPath();
      ctx.arc(cx, cy - 4, 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillRect(cx - 7, cy + 1, 14, 8);
      ctx.beginPath();
      ctx.moveTo(cx - 11, cy + 2);
      ctx.lineTo(cx + 11, cy + 2);
      ctx.stroke();
    } else if (kind === 'GOGGLES') {
      ctx.strokeRect(cx - 10, cy - 4, 8, 7);
      ctx.strokeRect(cx + 2, cy - 4, 8, 7);
      ctx.beginPath();
      ctx.moveTo(cx - 2, cy - 1);
      ctx.lineTo(cx + 2, cy - 1);
      ctx.stroke();
    } else if (kind === 'WRIST') {
      ctx.strokeRect(cx - 9, cy - 7, 13, 7);
      ctx.beginPath();
      ctx.moveTo(cx - 3, cy);
      ctx.lineTo(cx + 1, cy + 4);
      ctx.lineTo(cx - 4, cy + 7);
      ctx.lineTo(cx + 3, cy + 11);
      ctx.stroke();
    } else if (kind === 'GLOVES') {
      ctx.beginPath();
      ctx.roundRect(cx - 6, cy - 2, 12, 11, 3);
      ctx.stroke();
      for (let f = -4; f <= 4; f += 2.7) {
        ctx.beginPath();
        ctx.moveTo(cx + f, cy - 2);
        ctx.lineTo(cx + f, cy - 9);
        ctx.stroke();
      }
    }
    ctx.restore();
    curX += spacing;
  }
}

export async function bakeCanvasToPngBytes(canvas) {
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}
