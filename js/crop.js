/**
 * Controlador interactivo de recorte (Crop) con guías de tercios,
 * manijas redimensionables y proporciones fijas/libres.
 */
export class CropController {
  constructor(editor) {
    this.editor = editor;
    this.active = false;
    this.ratio = 'free';
    this.rect = { x: 0, y: 0, w: 0, h: 0 };
    this.dragMode = null; // 'move' | 'new' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
    this.dragStart = { x: 0, y: 0 };
    this.startRect = null;
    this.handleRadius = 10;
  }

  enter() {
    this.active = true;
    const cw = this.editor.mainCanvas.width;
    const ch = this.editor.mainCanvas.height;
    const marginX = Math.round(cw * 0.12);
    const marginY = Math.round(ch * 0.12);
    this.rect = {
      x: marginX,
      y: marginY,
      w: Math.max(40, cw - marginX * 2),
      h: Math.max(40, ch - marginY * 2)
    };
    this.enforceRatio();
    this.render();
  }

  exit() {
    this.active = false;
    this.dragMode = null;
    this.editor.clearOverlay();
  }

  setRatio(ratio) {
    this.ratio = ratio;
    if (this.active) {
      this.enforceRatio();
      this.render();
    }
  }

  getNumericRatio() {
    if (this.ratio === '1:1') return 1;
    if (this.ratio === '16:9') return 16 / 9;
    if (this.ratio === '4:3') return 4 / 3;
    return null;
  }

  enforceRatio() {
    const r = this.getNumericRatio();
    if (!r) return;
    const cw = this.editor.mainCanvas.width;
    const ch = this.editor.mainCanvas.height;
    let w = this.rect.w;
    let h = Math.round(w / r);
    if (this.rect.y + h > ch) {
      h = ch - this.rect.y;
      w = Math.round(h * r);
    }
    if (this.rect.x + w > cw) {
      w = cw - this.rect.x;
      h = Math.round(w / r);
    }
    this.rect.w = Math.max(20, w);
    this.rect.h = Math.max(20, h);
  }

  getHandles() {
    const { x, y, w, h } = this.rect;
    return {
      nw: { x, y },
      n: { x: x + w / 2, y },
      ne: { x: x + w, y },
      e: { x: x + w, y: y + h / 2 },
      se: { x: x + w, y: y + h },
      s: { x: x + w / 2, y: y + h },
      sw: { x, y: y + h },
      w: { x, y: y + h / 2 }
    };
  }

  hitTest(px, py) {
    const tol = Math.max(12, this.handleRadius / this.editor.zoom);
    const handles = this.getHandles();
    for (const [name, pt] of Object.entries(handles)) {
      if (Math.hypot(px - pt.x, py - pt.y) <= tol) return name;
    }
    const { x, y, w, h } = this.rect;
    if (px >= x && px <= x + w && py >= y && py <= y + h) return 'move';
    return 'new';
  }

  startPointer(x, y) {
    if (!this.active) return;
    this.dragMode = this.hitTest(x, y);
    this.dragStart = { x, y };
    this.startRect = { ...this.rect };
    if (this.dragMode === 'new') {
      this.rect = { x, y, w: 1, h: 1 };
    }
  }

  movePointer(x, y) {
    if (!this.active || !this.dragMode) return;
    const cw = this.editor.mainCanvas.width;
    const ch = this.editor.mainCanvas.height;
    const dx = x - this.dragStart.x;
    const dy = y - this.dragStart.y;
    const s = this.startRect;
    const ratio = this.getNumericRatio();

    if (this.dragMode === 'move') {
      this.rect.x = Math.max(0, Math.min(cw - s.w, s.x + dx));
      this.rect.y = Math.max(0, Math.min(ch - s.h, s.y + dy));
    } else if (this.dragMode === 'new') {
      let nw = Math.abs(x - this.dragStart.x);
      let nh = ratio ? Math.round(nw / ratio) : Math.abs(y - this.dragStart.y);
      const nx = x < this.dragStart.x ? Math.max(0, this.dragStart.x - nw) : this.dragStart.x;
      const ny = y < this.dragStart.y ? Math.max(0, this.dragStart.y - nh) : this.dragStart.y;
      this.rect = {
        x: nx,
        y: ny,
        w: Math.min(cw - nx, Math.max(10, nw)),
        h: Math.min(ch - ny, Math.max(10, nh))
      };
    } else {
      let { x: rx, y: ry, w: rw, h: rh } = s;
      if (this.dragMode.includes('e')) rw = Math.max(20, Math.min(cw - rx, s.w + dx));
      if (this.dragMode.includes('s')) rh = Math.max(20, Math.min(ch - ry, s.h + dy));
      if (this.dragMode.includes('w')) {
        const newX = Math.max(0, Math.min(s.x + s.w - 20, s.x + dx));
        rw = s.w + (s.x - newX);
        rx = newX;
      }
      if (this.dragMode.includes('n')) {
        const newY = Math.max(0, Math.min(s.y + s.h - 20, s.y + dy));
        rh = s.h + (s.y - newY);
        ry = newY;
      }
      if (ratio) {
        rh = Math.round(rw / ratio);
        if (ry + rh > ch) {
          rh = ch - ry;
          rw = Math.round(rh * ratio);
        }
      }
      this.rect = { x: rx, y: ry, w: rw, h: rh };
    }
    this.render();
  }

  endPointer() {
    this.dragMode = null;
  }

  render() {
    const ctx = this.editor.overlayCtx;
    const cw = this.editor.overlayCanvas.width;
    const ch = this.editor.overlayCanvas.height;
    const { x, y, w, h } = this.rect;

    ctx.clearRect(0, 0, cw, ch);

    // Sombra exterior
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    ctx.fillRect(0, 0, cw, ch);
    ctx.clearRect(x, y, w, h);

    // Borde principal
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = Math.max(1.5, 2 / this.editor.zoom);
    ctx.strokeRect(x, y, w, h);

    // Guías de tercios
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = Math.max(1, 1 / this.editor.zoom);
    ctx.beginPath();
    ctx.moveTo(x + w / 3, y);
    ctx.lineTo(x + w / 3, y + h);
    ctx.moveTo(x + (2 * w) / 3, y);
    ctx.lineTo(x + (2 * w) / 3, y + h);
    ctx.moveTo(x, y + h / 3);
    ctx.lineTo(x + w, y + h / 3);
    ctx.moveTo(x, y + (2 * h) / 3);
    ctx.lineTo(x + w, y + (2 * h) / 3);
    ctx.stroke();

    // Manijas
    const size = Math.max(6, 8 / this.editor.zoom);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#1d4ed8';
    for (const pt of Object.values(this.getHandles())) {
      ctx.fillRect(pt.x - size / 2, pt.y - size / 2, size, size);
      ctx.strokeRect(pt.x - size / 2, pt.y - size / 2, size, size);
    }
    ctx.restore();
  }

  apply() {
    const { x, y, w, h } = this.rect;
    if (w < 4 || h < 4) return false;

    const sx = Math.round(x);
    const sy = Math.round(y);
    const sw = Math.round(w);
    const sh = Math.round(h);

    const cropped = this.editor.ctx.getImageData(sx, sy, sw, sh);
    this.editor.initCanvas(sw, sh, 'transparent', false);
    this.editor.ctx.putImageData(cropped, 0, 0);
    this.editor.pushHistory();
    this.exit();
    return true;
  }

  getCropRegion() {
    return this.active ? { ...this.rect } : null;
  }
}
