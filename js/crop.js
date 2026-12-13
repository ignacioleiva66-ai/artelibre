/**
 * Controlador interactivo de recorte (Crop):
 * - Modo Rectángulo/Cuadrado con guías de tercios, manijas y proporciones (Libre, 1:1, 16:9, 4:3)
 * - Modo Lazo libre (Contorno) para trazar el contorno de una persona u objeto y recortarlo con transparencia
 */
export class CropController {
  constructor(editor) {
    this.editor = editor;
    this.active = false;
    this.mode = 'rect'; // 'rect' | 'lasso'
    this.ratio = 'free';
    this.rect = { x: 0, y: 0, w: 0, h: 0 };
    this.lassoPoints = [];
    this.isDrawingLasso = false;
    this.dragMode = null; // 'move' | 'new' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
    this.dragStart = { x: 0, y: 0 };
    this.startRect = null;
    this.handleRadius = 10;
  }

  enter(mode = 'rect') {
    this.active = true;
    this.mode = mode;
    this.lassoPoints = [];
    this.isDrawingLasso = false;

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
    this.isDrawingLasso = false;
    this.lassoPoints = [];
    this.editor.clearOverlay();
  }

  setMode(mode) {
    this.mode = mode;
    this.dragMode = null;
    this.isDrawingLasso = false;
    if (mode === 'lasso') {
      this.lassoPoints = [];
    } else {
      this.enforceRatio();
    }
    this.render();
  }

  setRatio(ratio) {
    this.ratio = ratio;
    if (this.active && this.mode === 'rect') {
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

    if (this.mode === 'lasso') {
      this.isDrawingLasso = true;
      this.lassoPoints = [{ x, y }];
      this.render();
      return;
    }

    this.dragMode = this.hitTest(x, y);
    this.dragStart = { x, y };
    this.startRect = { ...this.rect };
    if (this.dragMode === 'new') {
      this.rect = { x, y, w: 1, h: 1 };
    }
  }

  movePointer(x, y) {
    if (!this.active) return;

    if (this.mode === 'lasso') {
      if (!this.isDrawingLasso) return;
      const last = this.lassoPoints[this.lassoPoints.length - 1];
      if (!last || Math.hypot(x - last.x, y - last.y) >= 3) {
        this.lassoPoints.push({ x, y });
        this.render();
      }
      return;
    }

    if (!this.dragMode) return;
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
    if (this.mode === 'lasso') {
      this.isDrawingLasso = false;
      this.render();
      return;
    }
    this.dragMode = null;
  }

  render() {
    const ctx = this.editor.overlayCtx;
    const cw = this.editor.overlayCanvas.width;
    const ch = this.editor.overlayCanvas.height;
    ctx.clearRect(0, 0, cw, ch);

    if (this.mode === 'lasso') {
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fillRect(0, 0, cw, ch);

      if (this.lassoPoints.length > 1) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(this.lassoPoints[0].x, this.lassoPoints[0].y);
        for (let i = 1; i < this.lassoPoints.length; i++) {
          ctx.lineTo(this.lassoPoints[i].x, this.lassoPoints[i].y);
        }
        if (!this.isDrawingLasso) ctx.closePath();

        // Mostrar área seleccionada sin sombra
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = '#000000';
        ctx.fill();
        ctx.restore();

        // Contorno visible blanco + azul discontinuo
        ctx.beginPath();
        ctx.moveTo(this.lassoPoints[0].x, this.lassoPoints[0].y);
        for (let i = 1; i < this.lassoPoints.length; i++) {
          ctx.lineTo(this.lassoPoints[i].x, this.lassoPoints[i].y);
        }
        if (!this.isDrawingLasso) ctx.closePath();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(2, 3 / this.editor.zoom);
        ctx.stroke();

        ctx.setLineDash([6 / this.editor.zoom, 5 / this.editor.zoom]);
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = Math.max(1.5, 2 / this.editor.zoom);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    const { x, y, w, h } = this.rect;

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    ctx.fillRect(0, 0, cw, ch);
    ctx.clearRect(x, y, w, h);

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

  extractCroppedCanvas() {
    if (this.mode === 'lasso') {
      if (this.lassoPoints.length < 3) return null;

      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of this.lassoPoints) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }

      const sx = Math.max(0, Math.floor(minX));
      const sy = Math.max(0, Math.floor(minY));
      const sw = Math.max(4, Math.min(this.editor.mainCanvas.width - sx, Math.ceil(maxX - sx)));
      const sh = Math.max(4, Math.min(this.editor.mainCanvas.height - sy, Math.ceil(maxY - sy)));

      const temp = document.createElement('canvas');
      temp.width = sw;
      temp.height = sh;
      const tctx = temp.getContext('2d');
      tctx.beginPath();
      tctx.moveTo(this.lassoPoints[0].x - sx, this.lassoPoints[0].y - sy);
      for (let i = 1; i < this.lassoPoints.length; i++) {
        tctx.lineTo(this.lassoPoints[i].x - sx, this.lassoPoints[i].y - sy);
      }
      tctx.closePath();
      tctx.clip();
      tctx.drawImage(this.editor.mainCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
      return temp;
    }

    const { x, y, w, h } = this.rect;
    if (w < 4 || h < 4) return null;

    const sx = Math.round(x);
    const sy = Math.round(y);
    const sw = Math.round(w);
    const sh = Math.round(h);

    const temp = document.createElement('canvas');
    temp.width = sw;
    temp.height = sh;
    temp.getContext('2d').drawImage(this.editor.mainCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
    return temp;
  }

  apply() {
    const cropped = this.extractCroppedCanvas();
    if (!cropped) return false;
    this.editor.initCanvas(cropped.width, cropped.height, 'transparent', false);
    this.editor.ctx.drawImage(cropped, 0, 0);
    this.editor.pushHistory();
    this.exit();
    return true;
  }

  getCropRegion() {
    if (!this.active) return null;
    if (this.mode === 'lasso' && this.lassoPoints.length >= 3) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of this.lassoPoints) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      return {
        x: Math.max(0, Math.floor(minX)),
        y: Math.max(0, Math.floor(minY)),
        w: Math.max(4, Math.ceil(maxX - minX)),
        h: Math.max(4, Math.ceil(maxY - minY))
      };
    }
    return { ...this.rect };
  }
}
