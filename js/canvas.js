/**
 * Módulo de gestión del lienzo HTML5, historial y herramientas de dibujo.
 */
export class CanvasEditor {
  constructor({ mainCanvas, maskCanvas, overlayCanvas, container, viewport, onHistoryChange, onColorPicked, onStatusChange }) {
    this.mainCanvas = mainCanvas;
    this.maskCanvas = maskCanvas;
    this.overlayCanvas = overlayCanvas;
    this.container = container;
    this.viewport = viewport;

    this.ctx = mainCanvas.getContext('2d', { willReadFrequently: true });
    this.maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
    this.overlayCtx = overlayCanvas.getContext('2d');

    this.onHistoryChange = onHistoryChange || (() => {});
    this.onColorPicked = onColorPicked || (() => {});
    this.onStatusChange = onStatusChange || (() => {});

    this.tool = 'brush';
    this.color = '#3b82f6';
    this.secondaryColor = '#ffffff';
    this.strokeColor = this.color;
    this.brushSize = 8;
    this.stabilizer = 3; // Nivel de suavizado de trazo (0 = sin suavizado, 10 = máximo)
    this.usePressure = true; // Sensibilidad a la presión para lápiz/tablet
    this.fillShapes = false;
    this.zoom = 1;

    this.history = [];
    this.historyIndex = -1;
    this.maxHistory = 30;

    this.isDrawing = false;
    this.startX = 0;
    this.startY = 0;
    this.lastX = 0;
    this.lastY = 0;
    this.smoothX = 0;
    this.smoothY = 0;
    this.preStrokeSnapshot = null;
    this.hasMask = false;

    this.initCanvas(960, 600, '#ffffff');
  }

  initCanvas(width, height, bgColor = '#ffffff', saveHistory = true) {
    this.mainCanvas.width = width;
    this.mainCanvas.height = height;
    this.maskCanvas.width = width;
    this.maskCanvas.height = height;
    this.overlayCanvas.width = width;
    this.overlayCanvas.height = height;

    this.ctx.clearRect(0, 0, width, height);
    if (bgColor && bgColor !== 'transparent') {
      this.ctx.fillStyle = bgColor;
      this.ctx.fillRect(0, 0, width, height);
    }

    this.clearMask();
    this.updateContainerSize();
    this.onStatusChange({ width, height, zoom: this.zoom });

    if (saveHistory) {
      this.history = [];
      this.historyIndex = -1;
      this.pushHistory();
    }
  }

  resizeCanvas(newWidth, newHeight, scaleContent = false) {
    const temp = document.createElement('canvas');
    temp.width = this.mainCanvas.width;
    temp.height = this.mainCanvas.height;
    temp.getContext('2d').drawImage(this.mainCanvas, 0, 0);

    this.initCanvas(newWidth, newHeight, 'transparent', false);
    if (scaleContent) {
      this.ctx.drawImage(temp, 0, 0, newWidth, newHeight);
    } else {
      this.ctx.drawImage(temp, 0, 0);
    }
    this.pushHistory();
    this.fitToViewport();
  }

  updateContainerSize() {
    const w = Math.round(this.mainCanvas.width * this.zoom);
    const h = Math.round(this.mainCanvas.height * this.zoom);
    this.container.style.width = `${w}px`;
    this.container.style.height = `${h}px`;
  }

  setZoom(newZoom) {
    this.zoom = Math.max(0.1, Math.min(5, Number(newZoom.toFixed(2))));
    this.updateContainerSize();
    this.onStatusChange({
      width: this.mainCanvas.width,
      height: this.mainCanvas.height,
      zoom: this.zoom
    });
  }

  fitToViewport() {
    const pad = 48;
    const availW = Math.max(120, this.viewport.clientWidth - pad);
    const availH = Math.max(120, this.viewport.clientHeight - pad);
    const scale = Math.min(availW / this.mainCanvas.width, availH / this.mainCanvas.height, 1);
    this.setZoom(scale);
  }

  getCanvasCoords(clientX, clientY) {
    const rect = this.overlayCanvas.getBoundingClientRect();
    const x = Math.round(((clientX - rect.left) / rect.width) * this.mainCanvas.width);
    const y = Math.round(((clientY - rect.top) / rect.height) * this.mainCanvas.height);
    return {
      x: Math.max(0, Math.min(this.mainCanvas.width, x)),
      y: Math.max(0, Math.min(this.mainCanvas.height, y))
    };
  }

  pushHistory() {
    const snapshot = {
      width: this.mainCanvas.width,
      height: this.mainCanvas.height,
      imageData: this.ctx.getImageData(0, 0, this.mainCanvas.width, this.mainCanvas.height)
    };
    this.history = this.history.slice(0, this.historyIndex + 1);
    this.history.push(snapshot);
    if (this.history.length > this.maxHistory) {
      this.history.shift();
    }
    this.historyIndex = this.history.length - 1;
    this.notifyHistory();
  }

  restoreSnapshot(snapshot) {
    if (!snapshot) return;
    if (this.mainCanvas.width !== snapshot.width || this.mainCanvas.height !== snapshot.height) {
      this.mainCanvas.width = snapshot.width;
      this.mainCanvas.height = snapshot.height;
      this.maskCanvas.width = snapshot.width;
      this.maskCanvas.height = snapshot.height;
      this.overlayCanvas.width = snapshot.width;
      this.overlayCanvas.height = snapshot.height;
      this.updateContainerSize();
    }
    this.ctx.putImageData(snapshot.imageData, 0, 0);
    this.onStatusChange({
      width: this.mainCanvas.width,
      height: this.mainCanvas.height,
      zoom: this.zoom
    });
  }

  undo() {
    if (this.historyIndex <= 0) return false;
    this.historyIndex--;
    this.restoreSnapshot(this.history[this.historyIndex]);
    this.notifyHistory();
    return true;
  }

  redo() {
    if (this.historyIndex >= this.history.length - 1) return false;
    this.historyIndex++;
    this.restoreSnapshot(this.history[this.historyIndex]);
    this.notifyHistory();
    return true;
  }

  notifyHistory() {
    this.onHistoryChange({
      canUndo: this.historyIndex > 0,
      canRedo: this.historyIndex < this.history.length - 1
    });
  }

  clearOverlay() {
    this.overlayCtx.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
  }

  clearMask() {
    this.maskCtx.clearRect(0, 0, this.maskCanvas.width, this.maskCanvas.height);
    this.hasMask = false;
  }

  getEffectiveStrokeWidth() {
    if (this.tool === 'pencil') return Math.max(1, Math.min(4, Math.round(this.brushSize / 4)));
    if (this.tool === 'mask') return Math.max(10, this.brushSize * 1.8);
    return this.brushSize;
  }

  drawToolPreviewAt(x, y, { showLabel = false } = {}) {
    if (this.tool === 'crop' || this.tool === 'lasso') return;
    const ctx = this.overlayCtx;
    ctx.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);

    const previewTools = ['brush', 'pencil', 'eraser', 'spray', 'fill', 'mask', 'line', 'rect', 'circle', 'arrow'];
    if (!previewTools.includes(this.tool)) return;

    if (this.tool === 'fill') {
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2, 2.5 / this.zoom);
      ctx.beginPath();
      ctx.moveTo(x - 10 / this.zoom, y);
      ctx.lineTo(x + 10 / this.zoom, y);
      ctx.moveTo(x, y - 10 / this.zoom);
      ctx.lineTo(x, y + 10 / this.zoom);
      ctx.stroke();

      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = Math.max(1, 1.2 / this.zoom);
      ctx.stroke();

      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(3, 4 / this.zoom), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    const strokeW = this.getEffectiveStrokeWidth();
    const radius = Math.max(1.5, strokeW / 2);

    ctx.save();
    if (this.tool === 'eraser') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.9)';
    } else if (this.tool === 'mask') {
      ctx.fillStyle = 'rgba(168, 85, 247, 0.35)';
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.9)';
    } else {
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = '#ffffff';
    }

    if (this.tool === 'eraser' || this.tool === 'mask') {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
    }

    ctx.lineWidth = Math.max(1, 1.5 / this.zoom);
    ctx.stroke();

    // Punto central preciso para saber exactamente dónde apunta el centro del pincel
    ctx.fillStyle = this.tool === 'eraser' ? '#475569' : '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, 1.5 / this.zoom), 0, Math.PI * 2);
    ctx.fill();

    if (showLabel) {
      const label = `${Math.round(strokeW)} px`;
      ctx.globalAlpha = 0.9;
      ctx.font = `600 ${Math.max(12, Math.round(13 / this.zoom))}px system-ui, sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.lineWidth = Math.max(2, 3 / this.zoom);
      ctx.textAlign = 'center';
      ctx.strokeText(label, x, y + radius + Math.max(16, 18 / this.zoom));
      ctx.fillText(label, x, y + radius + Math.max(16, 18 / this.zoom));
    }
    ctx.restore();
  }

  showSizePreview() {
    if (this.tool === 'crop' || this.tool === 'lasso') return;
    const cx = Math.round(this.mainCanvas.width / 2);
    const cy = Math.round(this.mainCanvas.height / 2);
    this.drawToolPreviewAt(cx, cy, { showLabel: true });
    clearTimeout(this._sizePreviewTimer);
    this._sizePreviewTimer = setTimeout(() => {
      if (!this.isDrawing && this.tool !== 'crop' && this.tool !== 'lasso') {
        this.clearOverlay();
      }
    }, 1100);
  }

  /**
   * Calcula el grosor real aplicando presión del lápiz cuando está disponible.
   */
  getPressureWidth(baseWidth, pressure = 0.5, pointerType = 'mouse') {
    if (!this.usePressure || pointerType === 'mouse') return baseWidth;
    const clampedP = Math.max(0.05, Math.min(1, pressure || 0.5));
    return Math.max(1, baseWidth * (0.25 + clampedP * 1.15));
  }

  /**
   * Cancela un trazo en curso (útil si el usuario apoya un segundo dedo para hacer zoom).
   */
  cancelStroke() {
    if (!this.isDrawing) return;
    this.isDrawing = false;
    if (this.preStrokeSnapshot) {
      this.restoreSnapshot(this.preStrokeSnapshot);
      this.preStrokeSnapshot = null;
    }
    this.clearOverlay();
  }

  startPointer(x, y, button = 0, pressure = 0.5, pointerType = 'mouse') {
    const activeColor = button === 2 ? this.secondaryColor : this.color;
    this.strokeColor = activeColor;

    if (this.tool === 'eyedropper') {
      this.pickColor(x, y, button === 2);
      return;
    }
    if (this.tool === 'fill') {
      this.floodFill(x, y, activeColor);
      this.pushHistory();
      return;
    }

    // Guardamos una copia rápida por si entra un segundo dedo (gesto táctil)
    if (['brush', 'pencil', 'eraser', 'spray'].includes(this.tool)) {
      this.preStrokeSnapshot = {
        width: this.mainCanvas.width,
        height: this.mainCanvas.height,
        imageData: this.ctx.getImageData(0, 0, this.mainCanvas.width, this.mainCanvas.height)
      };
    }

    this.isDrawing = true;
    this.startX = x;
    this.startY = y;
    this.lastX = x;
    this.lastY = y;
    this.smoothX = x;
    this.smoothY = y;

    if (this.tool === 'brush' || this.tool === 'pencil' || this.tool === 'eraser') {
      this.drawFreehandSegment(x, y, x, y, pressure, pointerType);
    } else if (this.tool === 'spray') {
      this.drawSpray(x, y);
    } else if (this.tool === 'mask') {
      this.drawMaskSegment(x, y, x, y);
    }
  }

  movePointer(x, y, pressure = 0.5, pointerType = 'mouse') {
    if (!this.isDrawing) {
      this.drawToolPreviewAt(x, y);
      return;
    }

    // Estabilizador de trazo (filtro exponencial según el nivel 0-10)
    let targetX = x;
    let targetY = y;
    if (this.stabilizer > 0 && ['brush', 'pencil', 'eraser', 'mask'].includes(this.tool)) {
      const factor = Math.max(0.14, 1 - this.stabilizer * 0.085);
      this.smoothX += (x - this.smoothX) * factor;
      this.smoothY += (y - this.smoothY) * factor;
      targetX = this.smoothX;
      targetY = this.smoothY;
    }

    if (this.tool === 'brush' || this.tool === 'pencil' || this.tool === 'eraser') {
      this.drawFreehandSegment(this.lastX, this.lastY, targetX, targetY, pressure, pointerType);
      this.lastX = targetX;
      this.lastY = targetY;
      this.drawToolPreviewAt(targetX, targetY);
    } else if (this.tool === 'spray') {
      this.drawSpray(x, y);
      this.lastX = x;
      this.lastY = y;
      this.drawToolPreviewAt(x, y);
    } else if (this.tool === 'mask') {
      this.drawMaskSegment(this.lastX, this.lastY, targetX, targetY);
      this.lastX = targetX;
      this.lastY = targetY;
      this.drawToolPreviewAt(targetX, targetY);
    } else if (['line', 'rect', 'circle', 'arrow'].includes(this.tool)) {
      this.clearOverlay();
      this.drawShape(this.overlayCtx, this.tool, this.startX, this.startY, x, y);
    }
  }

  endPointer(x, y, pressure = 0.5, pointerType = 'mouse') {
    if (!this.isDrawing) return;
    this.isDrawing = false;
    this.preStrokeSnapshot = null;

    if (['line', 'rect', 'circle', 'arrow'].includes(this.tool)) {
      this.clearOverlay();
      this.drawShape(this.ctx, this.tool, this.startX, this.startY, x, y);
      this.pushHistory();
    } else if (['brush', 'pencil', 'eraser', 'spray'].includes(this.tool)) {
      // Completar el tramo final suavizado hasta el punto exacto donde se soltó
      if (this.stabilizer > 0 && this.tool !== 'spray') {
        this.drawFreehandSegment(this.lastX, this.lastY, x, y, pressure, pointerType);
      }
      this.pushHistory();
    }
    this.drawToolPreviewAt(x, y);
  }

  drawSpray(x, y) {
    const radius = Math.max(4, this.brushSize / 2);
    const density = Math.max(18, Math.round(this.brushSize * 1.6));
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = this.strokeColor;
    for (let i = 0; i < density; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.random() * radius;
      const px = x + Math.cos(angle) * dist;
      const py = y + Math.sin(angle) * dist;
      ctx.fillRect(px, py, 1.5, 1.5);
    }
    ctx.restore();
  }

  drawFreehandSegment(x1, y1, x2, y2, pressure = 0.5, pointerType = 'mouse') {
    const ctx = this.ctx;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (this.tool === 'eraser') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = this.getPressureWidth(this.brushSize, pressure, pointerType);
    } else if (this.tool === 'pencil') {
      ctx.strokeStyle = this.strokeColor;
      const basePencil = Math.max(1, Math.min(4, Math.round(this.brushSize / 4)));
      ctx.lineWidth = this.getPressureWidth(basePencil, pressure, pointerType);
    } else {
      ctx.strokeStyle = this.strokeColor;
      ctx.lineWidth = this.getPressureWidth(this.brushSize, pressure, pointerType);
    }

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  drawMaskSegment(x1, y1, x2, y2) {
    const ctx = this.maskCtx;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.72)';
    ctx.lineWidth = Math.max(10, this.brushSize * 1.8);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
    this.hasMask = true;
  }

  drawShape(ctx, shape, x1, y1, x2, y2) {
    ctx.save();
    ctx.strokeStyle = this.strokeColor;
    ctx.fillStyle = this.strokeColor;
    ctx.lineWidth = this.brushSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();

    if (shape === 'line') {
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    } else if (shape === 'rect') {
      const rx = Math.min(x1, x2);
      const ry = Math.min(y1, y2);
      const rw = Math.abs(x2 - x1);
      const rh = Math.abs(y2 - y1);
      if (this.fillShapes) {
        ctx.fillRect(rx, ry, rw, rh);
      } else {
        ctx.strokeRect(rx, ry, rw, rh);
      }
    } else if (shape === 'circle') {
      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2;
      const rx = Math.abs(x2 - x1) / 2;
      const ry = Math.abs(y2 - y1) / 2;
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      if (this.fillShapes) ctx.fill();
      else ctx.stroke();
    } else if (shape === 'arrow') {
      const headLen = Math.max(12, this.brushSize * 2.5);
      const angle = Math.atan2(y2 - y1, x2 - x1);
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  drawText(text, x, y, { fontFamily = 'system-ui, sans-serif', fontSize = null } = {}) {
    if (!text.trim()) return;
    const size = fontSize || Math.max(16, this.brushSize * 2.2);
    this.ctx.save();
    this.ctx.fillStyle = this.color;
    this.ctx.font = `600 ${size}px ${fontFamily}`;
    this.ctx.textBaseline = 'top';
    const lines = text.split('\n');
    lines.forEach((line, idx) => {
      this.ctx.fillText(line, x, y + idx * (size * 1.25));
    });
    this.ctx.restore();
    this.pushHistory();
  }

  pickColor(x, y, isSecondary = false) {
    const px = Math.min(this.mainCanvas.width - 1, Math.max(0, x));
    const py = Math.min(this.mainCanvas.height - 1, Math.max(0, y));
    const [r, g, b, a] = this.ctx.getImageData(px, py, 1, 1).data;
    if (a === 0) return;
    const hex = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
    if (isSecondary) {
      this.secondaryColor = hex;
    } else {
      this.color = hex;
    }
    this.onColorPicked(hex, isSecondary);
  }

  floodFill(startX, startY, fillHex) {
    const width = this.mainCanvas.width;
    const height = this.mainCanvas.height;
    if (startX < 0 || startX >= width || startY < 0 || startY >= height) return;

    const imgData = this.ctx.getImageData(0, 0, width, height);
    const data = imgData.data;

    const targetIdx = (startY * width + startX) * 4;
    const tr = data[targetIdx];
    const tg = data[targetIdx + 1];
    const tb = data[targetIdx + 2];
    const ta = data[targetIdx + 3];

    const fr = parseInt(fillHex.slice(1, 3), 16);
    const fg = parseInt(fillHex.slice(3, 5), 16);
    const fb = parseInt(fillHex.slice(5, 7), 16);
    const fa = 255;

    if (tr === fr && tg === fg && tb === fb && ta === fa) return;

    const tolerance = 32;
    const matchesTarget = (idx) =>
      Math.abs(data[idx] - tr) <= tolerance &&
      Math.abs(data[idx + 1] - tg) <= tolerance &&
      Math.abs(data[idx + 2] - tb) <= tolerance &&
      Math.abs(data[idx + 3] - ta) <= tolerance;

    const stack = [[startX, startY]];
    const visited = new Uint8Array(width * height);

    while (stack.length > 0) {
      const [cx, cy] = stack.pop();
      let x = cx;
      while (x >= 0 && !visited[cy * width + x] && matchesTarget((cy * width + x) * 4)) {
        x--;
      }
      x++;

      let spanAbove = false;
      let spanBelow = false;

      while (x < width && !visited[cy * width + x] && matchesTarget((cy * width + x) * 4)) {
        const pos = cy * width + x;
        visited[pos] = 1;
        const idx = pos * 4;
        data[idx] = fr;
        data[idx + 1] = fg;
        data[idx + 2] = fb;
        data[idx + 3] = fa;

        if (cy > 0) {
          const abovePos = (cy - 1) * width + x;
          const aboveMatch = !visited[abovePos] && matchesTarget(abovePos * 4);
          if (!spanAbove && aboveMatch) {
            stack.push([x, cy - 1]);
            spanAbove = true;
          } else if (spanAbove && !aboveMatch) {
            spanAbove = false;
          }
        }

        if (cy < height - 1) {
          const belowPos = (cy + 1) * width + x;
          const belowMatch = !visited[belowPos] && matchesTarget(belowPos * 4);
          if (!spanBelow && belowMatch) {
            stack.push([x, cy + 1]);
            spanBelow = true;
          } else if (spanBelow && !belowMatch) {
            spanBelow = false;
          }
        }
        x++;
      }
    }

    this.ctx.putImageData(imgData, 0, 0);
  }

  loadImage(img, mode = 'replace') {
    if (mode === 'replace') {
      const maxDim = 2048;
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;
      if (w > maxDim || h > maxDim) {
        const ratio = Math.min(maxDim / w, maxDim / h);
        w = Math.round(w * ratio);
        h = Math.round(h * ratio);
      }
      this.initCanvas(w, h, 'transparent', false);
      this.ctx.drawImage(img, 0, 0, w, h);
      this.pushHistory();
      this.fitToViewport();
    } else {
      const scale = Math.min(
        this.mainCanvas.width / (img.naturalWidth || img.width),
        this.mainCanvas.height / (img.naturalHeight || img.height),
        1
      );
      const dw = Math.round((img.naturalWidth || img.width) * scale);
      const dh = Math.round((img.naturalHeight || img.height) * scale);
      const dx = Math.round((this.mainCanvas.width - dw) / 2);
      const dy = Math.round((this.mainCanvas.height - dh) / 2);
      this.ctx.drawImage(img, dx, dy, dw, dh);
      this.pushHistory();
    }
  }

  async exportBlob(format = 'png') {
    const mime = format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
    if (format === 'jpeg') {
      const temp = document.createElement('canvas');
      temp.width = this.mainCanvas.width;
      temp.height = this.mainCanvas.height;
      const tctx = temp.getContext('2d');
      tctx.fillStyle = '#ffffff';
      tctx.fillRect(0, 0, temp.width, temp.height);
      tctx.drawImage(this.mainCanvas, 0, 0);
      return new Promise((resolve) => temp.toBlob(resolve, mime, 0.92));
    }
    return new Promise((resolve) => this.mainCanvas.toBlob(resolve, mime, 0.92));
  }

  /**
   * Genera un Blob PNG blanco/negro de la máscara para modelos de inpainting.
   * Blanco = zona a editar, Negro = zona conservada.
   */
  async exportBinaryMaskBlob() {
    const w = this.maskCanvas.width;
    const h = this.maskCanvas.height;
    const temp = document.createElement('canvas');
    temp.width = w;
    temp.height = h;
    const tctx = temp.getContext('2d');
    tctx.fillStyle = '#000000';
    tctx.fillRect(0, 0, w, h);

    const srcData = this.maskCtx.getImageData(0, 0, w, h).data;
    const dstImg = tctx.getImageData(0, 0, w, h);
    const dstData = dstImg.data;

    for (let i = 0; i < srcData.length; i += 4) {
      if (srcData[i + 3] > 20) {
        dstData[i] = 255;
        dstData[i + 1] = 255;
        dstData[i + 2] = 255;
        dstData[i + 3] = 255;
      }
    }
    tctx.putImageData(dstImg, 0, 0);
    return new Promise((resolve) => temp.toBlob(resolve, 'image/png'));
  }
}
