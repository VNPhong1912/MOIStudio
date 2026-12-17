/**
 * annotatorCanvas.js
 * Interactive Canvas controller for marking component locations (REGION_BOX),
 * sequence pins (①→②→③), native Loupe zoom insets, and OK/NG badges in %UV coordinates.
 */

import { renderSubMediaIntoRect } from '../export/imageBaker.js';

export class AnnotatorCanvas {
  constructor(canvasEl, promptOverlayEl, onAnnotationChange) {
    this.canvas = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.promptOverlay = promptOverlayEl;
    this.onChange = onAnnotationChange;

    this.sub = null;
    this.img = null;
    this.tool = 'REGION_BOX'; // 'REGION_BOX' | 'SEQ_PIN' | 'LOUPE' | 'OK_TAG' | 'NG_TAG'
    this.isDragging = false;
    this.dragStart = null;
    this.dragCurrent = null;

    this._bindEvents();
  }

  setTool(toolName) {
    this.tool = toolName;
  }

  setSubMedia(sub) {
    this.sub = sub;
    this._hideInlinePrompt();
    if (!sub || !sub.imageDataUrl) {
      this.img = null;
      this.render();
      return;
    }
    const image = new Image();
    image.onload = () => {
      this.img = image;
      this.render();
    };
    image.onerror = () => {
      this.img = null;
      this.render();
    };
    image.src = sub.imageDataUrl;
  }

  _getContainRect() {
    const rw = this.canvas.width;
    const rh = this.canvas.height;
    if (!this.img || !this.img.naturalWidth || !this.img.naturalHeight) {
      return { drawX: 0, drawY: 0, drawW: rw, drawH: rh };
    }
    const imgAspect = this.img.naturalWidth / this.img.naturalHeight;
    const boxAspect = rw / rh;
    let drawW = rw;
    let drawH = rh;
    let drawX = 0;
    let drawY = 0;
    if (imgAspect > boxAspect) {
      drawW = rw;
      drawH = rw / imgAspect;
      drawY = (rh - drawH) / 2;
    } else {
      drawH = rh;
      drawW = rh * imgAspect;
      drawX = (rw - drawW) / 2;
    }
    return { drawX, drawY, drawW, drawH };
  }

  _eventToUv(ev) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;
    const px = (ev.clientX - rect.left) * scaleX;
    const py = (ev.clientY - rect.top) * scaleY;
    const { drawX, drawY, drawW, drawH } = this._getContainRect();
    const u = Math.min(1, Math.max(0, (px - drawX) / drawW));
    const v = Math.min(1, Math.max(0, (py - drawY) / drawH));
    return { u, v, clientX: ev.clientX - rect.left, clientY: ev.clientY - rect.top };
  }

  _bindEvents() {
    this.canvas.addEventListener('pointerdown', (ev) => {
      if (!this.sub) return;
      const pt = this._eventToUv(ev);

      if (this.tool === 'REGION_BOX') {
        this.isDragging = true;
        this.dragStart = pt;
        this.dragCurrent = pt;
        this.canvas.setPointerCapture(ev.pointerId);
        return;
      }

      this.sub.annotations = this.sub.annotations || [];

      if (this.tool === 'SEQ_PIN') {
        const existingSeq = this.sub.annotations.filter((a) => a.type === 'SEQ_PIN');
        const nextNum = existingSeq.length + 1;
        this.sub.annotations.push({
          type: 'SEQ_PIN',
          num: nextNum,
          xPct: Number(pt.u.toFixed(4)),
          yPct: Number(pt.v.toFixed(4))
        });
        // Auto-sync qty when sequence pins exceed current qty
        const totalPins = existingSeq.length + 1;
        if (totalPins > (Number(this.sub.params.qty) || 1)) {
          this.sub.params.qty = totalPins;
        }
        this.render();
        this.onChange?.();
        return;
      }

      if (this.tool === 'LOUPE') {
        this.sub.annotations.push({
          type: 'LOUPE',
          xPct: Number(pt.u.toFixed(4)),
          yPct: Number(pt.v.toFixed(4)),
          rPct: 0.085
        });
        this.render();
        this.onChange?.();
        return;
      }

      if (this.tool === 'OK_TAG' || this.tool === 'NG_TAG') {
        this.sub.annotations.push({
          type: 'OK_NG',
          status: this.tool === 'OK_TAG' ? 'OK' : 'NG',
          xPct: Number(pt.u.toFixed(4)),
          yPct: Number(pt.v.toFixed(4))
        });
        this.render();
        this.onChange?.();
      }
    });

    this.canvas.addEventListener('pointermove', (ev) => {
      if (!this.isDragging || !this.sub) return;
      this.dragCurrent = this._eventToUv(ev);
      this.render();
    });

    this.canvas.addEventListener('pointerup', (ev) => {
      if (!this.isDragging || !this.sub) return;
      this.isDragging = false;
      const endPt = this._eventToUv(ev);
      const x1 = Math.min(this.dragStart.u, endPt.u);
      const y1 = Math.min(this.dragStart.v, endPt.v);
      let w = Math.abs(endPt.u - this.dragStart.u);
      let h = Math.abs(endPt.v - this.dragStart.v);

      // Single quick click creates a neat default component box centered on click
      if (w < 0.025 && h < 0.025) {
        w = 0.14;
        h = 0.16;
      }

      const boxAnn = {
        type: 'REGION_BOX',
        xPct: Number(Math.max(0, Math.min(1 - w, x1)).toFixed(4)),
        yPct: Number(Math.max(0, Math.min(1 - h, y1)).toFixed(4)),
        wPct: Number(w.toFixed(4)),
        hPct: Number(h.toFixed(4)),
        label: ''
      };

      this.sub.annotations = this.sub.annotations || [];
      this.sub.annotations.push(boxAnn);
      this.dragStart = null;
      this.dragCurrent = null;
      this.render();

      // Open instant inline Location prompt right over the canvas
      this._promptLocationForBox(boxAnn, endPt.clientX, endPt.clientY);
    });
  }

  _promptLocationForBox(boxAnn, clientX, clientY) {
    if (!this.promptOverlay) {
      this.onChange?.();
      return;
    }
    this.promptOverlay.hidden = false;
    this.promptOverlay.style.left = `${Math.max(8, Math.min(220, clientX - 40))}px`;
    this.promptOverlay.style.top = `${Math.max(8, Math.min(210, clientY + 8))}px`;

    const input = this.promptOverlay.querySelector('input');
    const btnOk = this.promptOverlay.querySelector('[data-act="apply-loc"]');
    const btnSkip = this.promptOverlay.querySelector('[data-act="skip-loc"]');
    input.value = '';
    setTimeout(() => input.focus(), 10);

    const commit = (val) => {
      const clean = String(val || '').trim();
      if (clean) {
        boxAnn.label = clean;
        const curLocs = Array.isArray(this.sub.params.locations)
          ? [...this.sub.params.locations]
          : String(this.sub.params.locations || '')
              .split(/[,;]+/)
              .map((s) => s.trim())
              .filter(Boolean);
        if (!curLocs.includes(clean)) {
          curLocs.push(clean);
        }
        this.sub.params.locations = curLocs;
        if (curLocs.length > (Number(this.sub.params.qty) || 1)) {
          this.sub.params.qty = curLocs.length;
        }
      }
      this._hideInlinePrompt();
      this.render();
      this.onChange?.();
    };

    input.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commit(input.value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        commit('');
      }
    };
    btnOk.onclick = () => commit(input.value);
    btnSkip.onclick = () => commit('');
  }

  _hideInlinePrompt() {
    if (this.promptOverlay) {
      this.promptOverlay.hidden = true;
    }
  }

  undoLast() {
    if (!this.sub || !Array.isArray(this.sub.annotations) || this.sub.annotations.length === 0) return;
    const removed = this.sub.annotations.pop();
    if (removed?.type === 'REGION_BOX' && removed.label && Array.isArray(this.sub.params.locations)) {
      this.sub.params.locations = this.sub.params.locations.filter((l) => l !== removed.label);
      this.sub.params.qty = Math.max(1, this.sub.params.locations.length);
    }
    if (removed?.type === 'SEQ_PIN') {
      const remPins = this.sub.annotations.filter((a) => a.type === 'SEQ_PIN').length;
      if (remPins > 0) this.sub.params.qty = remPins;
    }
    this.render();
    this.onChange?.();
  }

  clearAll() {
    if (!this.sub) return;
    this.sub.annotations = [];
    this.render();
    this.onChange?.();
  }

  render() {
    const w = this.canvas.width;
    const h = this.canvas.height;
    this.ctx.clearRect(0, 0, w, h);

    if (!this.sub) {
      this.ctx.fillStyle = '#1e293b';
      this.ctx.fillRect(0, 0, w, h);
      return;
    }

    renderSubMediaIntoRect(this.ctx, this.img, this.sub, { x: 0, y: 0, w, h }, true);

    // Live rubber-band box while dragging
    if (this.isDragging && this.dragStart && this.dragCurrent) {
      const { drawX, drawY, drawW, drawH } = this._getContainRect();
      const x1 = drawX + Math.min(this.dragStart.u, this.dragCurrent.u) * drawW;
      const y1 = drawY + Math.min(this.dragStart.v, this.dragCurrent.v) * drawH;
      const bw = Math.abs(this.dragCurrent.u - this.dragStart.u) * drawW;
      const bh = Math.abs(this.dragCurrent.v - this.dragStart.v) * drawH;
      this.ctx.save();
      this.ctx.strokeStyle = '#facc15';
      this.ctx.lineWidth = 2.5;
      this.ctx.setLineDash([5, 4]);
      this.ctx.strokeRect(x1, y1, bw, bh);
      this.ctx.restore();
    }
  }
}
