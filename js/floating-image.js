/**
 * Controlador de imagen flotante (estilo MS Paint):
 * Permite mover y redimensionar una imagen pegada o subida antes de fijarla en el lienzo.
 */
export class FloatingImageController {
  constructor(editor) {
    this.editor = editor;
    this.active = false;
    this.img = null;
    this.rect = { x: 0, y: 0, w: 100, h: 100 };
    this.dragMode = null;
    this.dragStart = { x: 0, y: 0 };
    this.startRect = null;
    this.handleRadius = 10;
  }

  enter(img) {
    this.active = true;
    this.img = img;
    const cw = this.editor.mainCanvas.width;
    const ch = this.editor.mainCanvas.height;
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;

    const scale = Math.min(cw / natW, ch / natH, 1);
    const w = Math.max(20, Math.round(natW * scale));
    const h = Math.max(20, Math.round(natH * scale));
    const x = Math.round((cw - w) / 2);
    const y = Math.round((ch - h) / 2);

    this.rect = { x, y, w, h };
    this.render();
  }

  exit() {
    this.active = false;
    this.img = null;
    this.dragMode = null;
    this.editor.clearOverlay();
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
    for (const [name, pt] of Object.entries(this.getHandles())) {
      if (Math.hypot(px - pt.x, py - pt.y) <= tol) return name;
    }
    const { x, y, w, h } = this.rect;
    if (px >= x && px <= x + w && py >= y && py <= y + h) return 'move';
    return null;
  }

  startPointer(x, y) {
    if (!this.active) return;
    this.dragMode = this.hitTest(x, y);
    this.dragStart = { x, y };
    this.startRect = { ...this.rect };
  }

  movePointer(x, y) {
    if (!this.active || !this.dragMode) return;
    const dx = x - this.dragStart.x;
    const dy = y - this.dragStart.y;
    const s = this.startRect;

    if (this.dragMode === 'move') {
      this.rect.x = s.x + dx;
      this.rect.y = s.y + dy;
    } else {
      let { x: rx, y: ry, w: rw, h: rh } = s;
      if (this.dragMode.includes('e')) rw = Math.max(16, s.w + dx);
      if (this.dragMode.includes('s')) rh = Math.max(16, s.h + dy);
      if (this.dragMode.includes('w')) {
        const newX = Math.min(s.x + s.w - 16, s.x + dx);
        rw = s.w + (s.x - newX);
        rx = newX;
      }
      if (this.dragMode.includes('n')) {
        const newY = Math.min(s.y + s.h - 16, s.y + dy);
        rh = s.h + (s.y - newY);
        ry = newY;
      }
      this.rect = { x: rx, y: ry, w: rw, h: rh };
    }
    this.render();
  }

  endPointer() {
    this.dragMode = null;
  }

  render() {
    if (!this.active || !this.img) return;
    const ctx = this.editor.overlayCtx;
    const cw = this.editor.overlayCanvas.width;
    const ch = this.editor.overlayCanvas.height;
    const { x, y, w, h } = this.rect;

    ctx.clearRect(0, 0, cw, ch);
    ctx.save();
    ctx.drawImage(this.img, x, y, w, h);

    // Marco estilo MS Paint
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, 3 / this.editor.zoom);
    ctx.strokeRect(x, y, w, h);

    ctx.setLineDash([6 / this.editor.zoom, 4 / this.editor.zoom]);
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = Math.max(1.5, 2 / this.editor.zoom);
    ctx.strokeRect(x, y, w, h);
    ctx.setLineDash([]);

    const size = Math.max(7, 9 / this.editor.zoom);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#1d4ed8';
    ctx.lineWidth = Math.max(1, 1.5 / this.editor.zoom);
    for (const pt of Object.values(this.getHandles())) {
      ctx.fillRect(pt.x - size / 2, pt.y - size / 2, size, size);
      ctx.strokeRect(pt.x - size / 2, pt.y - size / 2, size, size);
    }
    ctx.restore();
  }

  commit() {
    if (!this.active || !this.img) return false;
    const { x, y, w, h } = this.rect;
    this.editor.ctx.drawImage(this.img, x, y, w, h);
    this.editor.pushHistory();
    this.exit();
    return true;
  }

  fitCanvasAndCommit() {
    if (!this.active || !this.img) return false;
    const img = this.img;
    this.exit();
    this.editor.loadImage(img, 'replace');
    return true;
  }
}
