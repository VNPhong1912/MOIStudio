/**
 * imageBaker.js
 * Precision technical image renderer matching `Mẫu MOI mới`:
 * - Flush corner rectangular badges in Times New Roman Bold:
 *   * Top-Left: "STEP X" in warm orange-amber (#ED7D31), black bold text
 *   * Top-Right: "P.X.Y" in bright cyan (#00B0F0), "OK" in green (#00B050), "NG" in red (#FF0000), black bold text
 * - Callout graphics matching factory reference:
 *   * REGION_BOX: Bright cyan highlight frame (#00B0F0) + sleek orange leader arrow (#ED7D31) + optional location tag
 *   * SEQ_PIN: Golden-yellow circle/oval (#FFC000) with black bold Times New Roman number (1, 2, 3...)
 * - High-DPI Header Banner Bakers for Company Logo + ESD/RoHS (A1:D2) and PPE Safety Icons (O1:S2).
 */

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

/**
 * Render a single SubMedia photo + its %UV annotations + flush Top-Left ("STEP X") and Top-Right ("P.X.Y" / "OK" / "NG") badges.
 */
export function renderSubMediaIntoRect(ctx, img, sub, rect, showBadges = true) {
  const { x: rx, y: ry, w: rw, h: rh } = rect;

  ctx.save();
  ctx.beginPath();
  ctx.rect(rx, ry, rw, rh);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.clip();

  // Fill/cover or contain cleanly so %UV coordinates remain exact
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
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.fillStyle = '#475569';
    ctx.font = '13px "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.fillText('Chưa cấp ảnh', rx + rw / 2, ry + rh / 2);
  }

  const anns = sub.annotations || [];

  // 1. Loupe Zoom Insets (Supports 3 progressive size/magnification levels: 1, 2, 3)
  for (const ann of anns.filter((a) => a.type === 'LOUPE')) {
    if (!img) continue;
    const cx = drawX + (ann.xPct ?? 0.5) * drawW;
    const cy = drawY + (ann.yPct ?? 0.5) * drawH;
    const lvl = Math.max(1, Math.min(3, Number(ann.sizeLevel) || 1));
    const sizeScale = lvl === 3 ? 0.47 : lvl === 2 ? 0.37 : 0.28;
    const defaultRPct = lvl === 3 ? 0.054 : lvl === 2 ? 0.068 : 0.085;
    const rSrcPct = ann.rPct ?? defaultRPct;
    const loupeSize = Math.min(drawW, drawH) * sizeScale;
    const lx = (ann.xPct ?? 0.5) > 0.5 ? rx + 8 : rx + rw - loupeSize - 8;
    const ly = ry + rh - loupeSize - 8;

    ctx.strokeStyle = '#00b0f0';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, rSrcPct * Math.min(drawW, drawH), 0, Math.PI * 2);
    ctx.stroke();

    drawArrowLine(ctx, lx + loupeSize / 2, ly + loupeSize / 2, cx, cy, '#ed7d31', 2);

    ctx.save();
    ctx.beginPath();
    ctx.rect(lx, ly, loupeSize, loupeSize);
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
    ctx.strokeStyle = '#00b0f0';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(lx, ly, loupeSize, loupeSize);
  }

  // 2. Region Boxes (Cyan #00B0F0 solid or dashed frame + Orange #ED7D31 pointer arrow + optional Location tag)
  for (const ann of anns.filter((a) => a.type === 'REGION_BOX')) {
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

    // Sleek orange pointer arrow approaching from bottom-left (or bottom-right if near left edge)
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
  }

  // 3. Sequence Pins (Golden-yellow ovals #FFC000 with Black Bold numerals 1, 2, 3... matching P.1.2!)
  const seqPins = anns
    .filter((a) => a.type === 'SEQ_PIN')
    .sort((a, b) => (a.num || 0) - (b.num || 0));

  for (const p of seqPins) {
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

  // Sharp outer engineering border
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(rx, ry, rw, rh);
}

/**
 * Bake a single SubMedia image (with its corner STEP X / P.X.Y / OK / NG tags & callouts) into PNG bytes.
 */
export async function bakeSingleSubMediaPngBytes(sub, widthPx = 560, heightPx = 380) {
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, widthPx, heightPx);
  const img = await loadImageElement(sub.imageDataUrl);
  renderSubMediaIntoRect(ctx, img, sub, { x: 0, y: 0, w: widthPx, h: heightPx }, true);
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

  // 1. Custom uploaded logo OR crisp company wordmark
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

  // 2. ESD Reaching-Hand Yellow Warning Triangle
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

    // Slash + ESD symbol inside triangle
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

  // 3. RoHS Green Oval Leaf Emblem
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

    // Outer circular safety ring
    ctx.beginPath();
    ctx.arc(cx, cy, 17, 0, Math.PI * 2);
    ctx.stroke();

    if (kind === 'MASK') {
      // Face + respirator mask pictogram
      ctx.beginPath();
      ctx.arc(cx, cy - 4, 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillRect(cx - 7, cy + 1, 14, 8);
      ctx.beginPath();
      ctx.moveTo(cx - 11, cy + 2);
      ctx.lineTo(cx + 11, cy + 2);
      ctx.stroke();
    } else if (kind === 'GOGGLES') {
      // Safety glasses
      ctx.strokeRect(cx - 10, cy - 4, 8, 7);
      ctx.strokeRect(cx + 2, cy - 4, 8, 7);
      ctx.beginPath();
      ctx.moveTo(cx - 2, cy - 1);
      ctx.lineTo(cx + 2, cy - 1);
      ctx.stroke();
    } else if (kind === 'WRIST') {
      // ESD grounded wrist strap + coil cord
      ctx.strokeRect(cx - 9, cy - 7, 13, 7);
      ctx.beginPath();
      ctx.moveTo(cx - 3, cy);
      ctx.lineTo(cx + 1, cy + 4);
      ctx.lineTo(cx - 4, cy + 7);
      ctx.lineTo(cx + 3, cy + 11);
      ctx.stroke();
    } else if (kind === 'GLOVES') {
      // Protective work glove silhouette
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
