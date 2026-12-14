import { CanvasEditor } from './canvas.js?v=15';
import { CropController } from './crop.js?v=12';
import { FloatingImageController } from './floating-image.js';
import { runLocalOCR, runLocalBackgroundRemoval } from './ai-local.js';
import {
  getHfSettings,
  saveHfSettings,
  generateWithPollinations,
  inpaintWithHuggingFace
} from './ai-generative.js';
import {
  createAnimatedGifFromCanvas,
  captureCanvasFrame,
  imageToGifFrame,
  createGifFromCapturedFrames
} from './gif-maker.js?v=11';

const SWATCH_COLORS = [
  '#000000', '#ffffff', '#64748b', '#ef4444', '#f97316', '#eab308',
  '#22c55e', '#14b8a6', '#3b82f6', '#6366f1', '#a855f7', '#ec4899'
];

const TOOL_LABELS = {
  brush: 'Pincel',
  pencil: 'Lápiz',
  spray: 'Spray / Aerógrafo',
  eraser: 'Borrador',
  fill: 'Bote de pintura',
  line: 'Línea',
  rect: 'Rectángulo',
  circle: 'Círculo',
  arrow: 'Flecha',
  text: 'Texto',
  eyedropper: 'Cuentagotas',
  crop: 'Recortar',
  lasso: 'Lazo libre / Contorno',
  mask: 'Pincel de Máscara IA'
};

// DOM refs
const mainCanvas = document.getElementById('mainCanvas');
const maskCanvas = document.getElementById('maskCanvas');
const overlayCanvas = document.getElementById('overlayCanvas');
const canvasContainer = document.getElementById('canvasContainer');
const canvasViewport = document.getElementById('canvasViewport');

const btnUndo = document.getElementById('btnUndo');
const btnRedo = document.getElementById('btnRedo');
const colorPicker = document.getElementById('colorPicker');
const secondaryColorPicker = document.getElementById('secondaryColorPicker');
const colorHex = document.getElementById('colorHex');
const brushSize = document.getElementById('brushSize');
const brushSizeInput = document.getElementById('brushSizeInput');
const stabilizerRange = document.getElementById('stabilizerRange');
const stabilizerValue = document.getElementById('stabilizerValue');
const pressureToggle = document.getElementById('pressureToggle');
const fillShapes = document.getElementById('fillShapes');
const canvasStageScroll = document.getElementById('canvasStageScroll');
const zoomLabel = document.getElementById('zoomLabel');

const statusTool = document.getElementById('statusTool');
const statusCoords = document.getElementById('statusCoords');
const statusDims = document.getElementById('statusDims');

const cropToolbar = document.getElementById('cropToolbar');
const textInputBox = document.getElementById('textInputBox');
const canvasTextInput = document.getElementById('canvasTextInput');

const localAiProgressWrap = document.getElementById('localAiProgressWrap');
const localAiStatus = document.getElementById('localAiStatus');
const localAiPercent = document.getElementById('localAiPercent');
const localAiBar = document.getElementById('localAiBar');

let pendingTextCoords = null;
let deferredInstallPrompt = null;

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 4200);
}

function updateLocalProgress(text, percent) {
  localAiProgressWrap.classList.remove('hidden');
  localAiStatus.textContent = text;
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  localAiPercent.textContent = `${clamped}%`;
  localAiBar.style.width = `${clamped}%`;
}

function hideLocalProgress() {
  setTimeout(() => localAiProgressWrap.classList.add('hidden'), 1200);
}

function blobToImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo decodificar la imagen.'));
    };
    img.src = url;
  });
}

// Inicializar editor y recorte
const editor = new CanvasEditor({
  mainCanvas,
  maskCanvas,
  overlayCanvas,
  container: canvasContainer,
  viewport: document.getElementById('canvasStageScroll'),
  onHistoryChange: ({ canUndo, canRedo }) => {
    btnUndo.disabled = !canUndo;
    btnRedo.disabled = !canRedo;
  },
  onColorPicked: (hex, isSecondary) => {
    if (isSecondary) {
      secondaryColorPicker.value = hex;
      showToast(`Color 2 (Der): ${hex.toUpperCase()}`);
    } else {
      colorPicker.value = hex;
      colorHex.textContent = hex.toUpperCase();
      showToast(`Color 1 (Izq): ${hex.toUpperCase()}`);
    }
  },
  onStatusChange: ({ width, height, zoom }) => {
    statusDims.textContent = `${width} × ${height} px`;
    zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
  }
});

const cropper = new CropController(editor);
const floatingImage = new FloatingImageController(editor);
const floatingToolbar = document.getElementById('floatingToolbar');
const cropRatiosGroup = document.getElementById('cropRatiosGroup');
const lassoHint = document.getElementById('lassoHint');

function setCropModeUI(mode) {
  document.querySelectorAll('.crop-modes button').forEach((b) => {
    b.classList.toggle('active', b.dataset.cropMode === mode);
  });
  cropRatiosGroup.classList.toggle('hidden', mode === 'lasso');
  lassoHint.classList.toggle('hidden', mode !== 'lasso');
  cropper.setMode(mode);
}

function isCropOrLasso(toolName) {
  return toolName === 'crop' || toolName === 'lasso';
}

function openFloatingImage(img) {
  if (isCropOrLasso(editor.tool)) {
    cropper.exit();
    cropToolbar.classList.add('hidden');
  }
  floatingToolbar.classList.remove('hidden');
  floatingImage.enter(img);
  showToast('Mueve o redimensiona la imagen y pulsa "✓ Fijar" cuando esté lista.');
}

function selectTool(toolName) {
  if (floatingImage.active) {
    floatingImage.commit();
    floatingToolbar.classList.add('hidden');
  }
  if (isCropOrLasso(editor.tool) && !isCropOrLasso(toolName)) {
    cropper.exit();
    cropToolbar.classList.add('hidden');
  }
  editor.tool = toolName;
  document.querySelectorAll('.tool-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tool === toolName);
  });
  overlayCanvas.classList.toggle(
    'cursor-hidden',
    ['brush', 'pencil', 'spray', 'eraser', 'mask'].includes(toolName)
  );
  statusTool.textContent = `Herramienta: ${TOOL_LABELS[toolName] || toolName}`;

  if (isCropOrLasso(toolName)) {
    const mode = toolName === 'lasso' ? 'lasso' : 'rect';
    cropToolbar.classList.remove('hidden');
    cropper.enter(mode);
    setCropModeUI(mode);
  }
}

// Paleta rápida
const swatchesEl = document.getElementById('colorSwatches');
SWATCH_COLORS.forEach((hex) => {
  const btn = document.createElement('button');
  btn.className = 'swatch';
  btn.style.background = hex;
  btn.title = hex;
  btn.addEventListener('click', () => {
    editor.color = hex;
    colorPicker.value = hex;
    colorHex.textContent = hex.toUpperCase();
    canvasTextInput.style.color = hex;
  });
  btn.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    editor.secondaryColor = hex;
    secondaryColorPicker.value = hex;
    showToast(`Color 2 (Der): ${hex.toUpperCase()}`);
  });
  swatchesEl.appendChild(btn);
});

// Eventos de herramientas
document.getElementById('toolGrid').addEventListener('click', (e) => {
  const btn = e.target.closest('.tool-btn');
  if (btn) selectTool(btn.dataset.tool);
});

colorPicker.addEventListener('input', (e) => {
  editor.color = e.target.value;
  colorHex.textContent = e.target.value.toUpperCase();
  canvasTextInput.style.color = e.target.value;
});

secondaryColorPicker.addEventListener('input', (e) => {
  editor.secondaryColor = e.target.value;
});

function updateBrushSize(val) {
  const clamped = Math.max(1, Math.min(200, Number(val) || 1));
  editor.brushSize = clamped;
  brushSize.value = String(Math.min(120, clamped));
  brushSizeInput.value = String(clamped);
  editor.showSizePreview();
}

brushSize.addEventListener('input', (e) => updateBrushSize(e.target.value));
brushSizeInput.addEventListener('input', (e) => updateBrushSize(e.target.value));

stabilizerRange.addEventListener('input', (e) => {
  editor.stabilizer = Number(e.target.value);
  stabilizerValue.textContent = String(editor.stabilizer);
});

pressureToggle.addEventListener('change', (e) => {
  editor.usePressure = e.target.checked;
});

fillShapes.addEventListener('change', (e) => {
  editor.fillShapes = e.target.checked;
});

// Zoom
document.getElementById('btnZoomIn').addEventListener('click', () => editor.setZoom(editor.zoom + 0.15));
document.getElementById('btnZoomOut').addEventListener('click', () => editor.setZoom(editor.zoom - 0.15));
document.getElementById('btnZoomFit').addEventListener('click', () => editor.fitToViewport());

// Puntero sobre el lienzo: soporta Color 1/2, presión lápiz, Espacio+arrastrar y gestos con 2 dedos
overlayCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

const activePointers = new Map();
let pinchState = null;
let isSpaceHeld = false;
let isPanningWithSpace = false;
let spacePanStart = { x: 0, y: 0, scrollLeft: 0, scrollTop: 0 };

function getPinchMetrics() {
  const pts = Array.from(activePointers.values());
  const dx = pts[1].clientX - pts[0].clientX;
  const dy = pts[1].clientY - pts[0].clientY;
  return {
    dist: Math.max(1, Math.hypot(dx, dy)),
    midX: (pts[0].clientX + pts[1].clientX) / 2,
    midY: (pts[0].clientY + pts[1].clientY) / 2
  };
}

overlayCanvas.addEventListener('pointerdown', (e) => {
  activePointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });

  // Dos dedos: cancelar trazo accidental y comenzar pellizco + desplazamiento
  if (activePointers.size === 2) {
    editor.cancelStroke();
    const m = getPinchMetrics();
    pinchState = {
      dist: m.dist,
      zoom: editor.zoom,
      midX: m.midX,
      midY: m.midY,
      scrollLeft: canvasStageScroll.scrollLeft,
      scrollTop: canvasStageScroll.scrollTop
    };
    return;
  }

  // Espacio + arrastrar para mover la vista con mouse
  if (isSpaceHeld && e.button === 0) {
    isPanningWithSpace = true;
    overlayCanvas.setPointerCapture(e.pointerId);
    overlayCanvas.classList.add('pan-active');
    spacePanStart = {
      x: e.clientX,
      y: e.clientY,
      scrollLeft: canvasStageScroll.scrollLeft,
      scrollTop: canvasStageScroll.scrollTop
    };
    return;
  }

  if (e.button !== 0 && e.button !== 2) return;
  overlayCanvas.setPointerCapture(e.pointerId);
  const { x, y } = editor.getCanvasCoords(e.clientX, e.clientY);

  if (editor.tool === 'text') {
    pendingTextCoords = { x, y };
    textInputBox.style.left = `${x * editor.zoom}px`;
    textInputBox.style.top = `${y * editor.zoom}px`;
    syncTextPreviewStyle();
    textInputBox.classList.remove('hidden');
    canvasTextInput.value = '';
    canvasTextInput.focus();
    return;
  }

  if (floatingImage.active) {
    floatingImage.startPointer(x, y);
  } else if (isCropOrLasso(editor.tool)) {
    cropper.startPointer(x, y);
  } else {
    editor.startPointer(x, y, e.button, e.pressure, e.pointerType);
  }
});

overlayCanvas.addEventListener('pointermove', (e) => {
  if (activePointers.has(e.pointerId)) {
    activePointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
  }

  // Pellizco para zoom y desplazamiento con 2 dedos
  if (activePointers.size >= 2 && pinchState) {
    const m = getPinchMetrics();
    const scale = m.dist / pinchState.dist;
    editor.setZoom(pinchState.zoom * scale);
    canvasStageScroll.scrollLeft = pinchState.scrollLeft - (m.midX - pinchState.midX);
    canvasStageScroll.scrollTop = pinchState.scrollTop - (m.midY - pinchState.midY);
    return;
  }

  if (isPanningWithSpace) {
    canvasStageScroll.scrollLeft = spacePanStart.scrollLeft - (e.clientX - spacePanStart.x);
    canvasStageScroll.scrollTop = spacePanStart.scrollTop - (e.clientY - spacePanStart.y);
    return;
  }

  const { x, y } = editor.getCanvasCoords(e.clientX, e.clientY);
  statusCoords.textContent = `X: ${x}, Y: ${y}`;
  if (floatingImage.active) {
    floatingImage.movePointer(x, y);
  } else if (isCropOrLasso(editor.tool)) {
    cropper.movePointer(x, y);
  } else {
    editor.movePointer(x, y, e.pressure, e.pointerType);
  }
});

function handlePointerFinish(e) {
  activePointers.delete(e.pointerId);
  if (activePointers.size < 2) {
    pinchState = null;
  }
  if (isPanningWithSpace) {
    isPanningWithSpace = false;
    overlayCanvas.classList.remove('pan-active');
    return;
  }
  const { x, y } = editor.getCanvasCoords(e.clientX, e.clientY);
  if (floatingImage.active) {
    floatingImage.endPointer();
  } else if (isCropOrLasso(editor.tool)) {
    cropper.endPointer();
  } else {
    editor.endPointer(x, y, e.pressure, e.pointerType);
  }
}

overlayCanvas.addEventListener('pointerup', handlePointerFinish);
overlayCanvas.addEventListener('pointercancel', handlePointerFinish);

overlayCanvas.addEventListener('pointerleave', () => {
  if (!editor.isDrawing && !floatingImage.active && !isCropOrLasso(editor.tool)) {
    editor.clearOverlay();
  }
});

// Imagen flotante: ajustar lienzo, fijar o cancelar
document.getElementById('btnFitCanvasToImg').addEventListener('click', () => {
  if (floatingImage.fitCanvasAndCommit()) {
    floatingToolbar.classList.add('hidden');
    showToast('Lienzo ajustado al tamaño de la imagen.', 'success');
  }
});

document.getElementById('btnCommitFloating').addEventListener('click', () => {
  if (floatingImage.commit()) {
    floatingToolbar.classList.add('hidden');
    showToast('Imagen fijada en el lienzo.', 'success');
  }
});

document.getElementById('btnCancelFloating').addEventListener('click', () => {
  floatingImage.exit();
  floatingToolbar.classList.add('hidden');
});

// Texto transparente y arrastrable en lienzo
const textFontSelect = document.getElementById('textFontSelect');
const textSizeInput = document.getElementById('textSizeInput');
const textDragBar = document.getElementById('textDragBar');

function syncTextPreviewStyle() {
  const fontSizePx = Math.max(10, Math.min(140, Number(textSizeInput.value) || 28));
  canvasTextInput.style.fontFamily = textFontSelect.value;
  canvasTextInput.style.fontSize = `${Math.max(12, Math.round(fontSizePx * editor.zoom))}px`;
  canvasTextInput.style.color = editor.color;
}

textFontSelect.addEventListener('change', syncTextPreviewStyle);
textSizeInput.addEventListener('input', syncTextPreviewStyle);

let draggingText = false;
let textDragOffset = { x: 0, y: 0 };

textDragBar.addEventListener('pointerdown', (e) => {
  if (['SELECT', 'INPUT'].includes(e.target.tagName)) return;
  draggingText = true;
  textDragBar.setPointerCapture(e.pointerId);
  textDragOffset = {
    x: e.clientX - textInputBox.offsetLeft,
    y: e.clientY - textInputBox.offsetTop
  };
});

textDragBar.addEventListener('pointermove', (e) => {
  if (!draggingText) return;
  const newLeft = Math.max(0, e.clientX - textDragOffset.x);
  const newTop = Math.max(0, e.clientY - textDragOffset.y);
  textInputBox.style.left = `${newLeft}px`;
  textInputBox.style.top = `${newTop}px`;
  pendingTextCoords = {
    x: Math.round(newLeft / editor.zoom),
    y: Math.round((newTop + textDragBar.offsetHeight + 6) / editor.zoom)
  };
});

textDragBar.addEventListener('pointerup', () => {
  draggingText = false;
});

document.getElementById('btnConfirmText').addEventListener('click', () => {
  if (pendingTextCoords) {
    const x = Math.round(textInputBox.offsetLeft / editor.zoom);
    const y = Math.round((textInputBox.offsetTop + textDragBar.offsetHeight + 6) / editor.zoom);
    editor.drawText(canvasTextInput.value, x, y, {
      fontFamily: textFontSelect.value,
      fontSize: Math.max(10, Math.min(140, Number(textSizeInput.value) || 28))
    });
  }
  textInputBox.classList.add('hidden');
  pendingTextCoords = null;
});

document.getElementById('btnCancelText').addEventListener('click', () => {
  textInputBox.classList.add('hidden');
  pendingTextCoords = null;
});

// Recorte: modo (cuadro / lazo), proporciones, aplicar y cancelar
document.querySelectorAll('.crop-modes button').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.cropMode;
    selectTool(mode === 'lasso' ? 'lasso' : 'crop');
  });
});

document.querySelectorAll('.crop-ratios button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.crop-ratios button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    cropper.setRatio(btn.dataset.ratio);
  });
});

const docTabsList = document.getElementById('docTabsList');
const modalCloseTab = document.getElementById('modalCloseTab');
const modalCloseTabText = document.getElementById('modalCloseTabText');

let docTabs = [];
let activeTabId = null;
let tabUid = 0;
let cropCounter = 0;
let pendingCloseTabId = null;

function saveCurrentTabState() {
  const tab = docTabs.find((t) => t.id === activeTabId);
  if (!tab) return;
  tab.width = mainCanvas.width;
  tab.height = mainCanvas.height;
  tab.imageData = editor.ctx.getImageData(0, 0, mainCanvas.width, mainCanvas.height);
  tab.history = [...editor.history];
  tab.historyIndex = editor.historyIndex;
  tab.zoom = editor.zoom;
}

function renderDocTabs() {
  docTabsList.innerHTML = '';
  for (const tab of docTabs) {
    const el = document.createElement('div');
    el.className = `doc-tab${tab.id === activeTabId ? ' active' : ''}`;
    el.setAttribute('role', 'tab');
    el.setAttribute('aria-selected', String(tab.id === activeTabId));

    const label = document.createElement('span');
    label.textContent = tab.title;
    el.addEventListener('click', () => {
      if (tab.id !== activeTabId) switchToTab(tab.id);
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'doc-tab-close';
    closeBtn.textContent = '×';
    closeBtn.title = `Cerrar ${tab.title}`;
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      pendingCloseTabId = tab.id;
      modalCloseTabText.textContent =
        docTabs.length === 1
          ? `¿Deseas limpiar y reiniciar "${tab.title}"?`
          : `¿Deseas eliminar la hoja "${tab.title}"?`;
      modalCloseTab.classList.remove('hidden');
    });

    el.append(label, closeBtn);
    docTabsList.appendChild(el);
  }
}

function switchToTab(tabId) {
  if (floatingImage.active) {
    floatingImage.commit();
    floatingToolbar.classList.add('hidden');
  }
  if (isCropOrLasso(editor.tool)) {
    cropper.exit();
    cropToolbar.classList.add('hidden');
    selectTool('brush');
  }

  saveCurrentTabState();
  const target = docTabs.find((t) => t.id === tabId);
  if (!target) return;

  activeTabId = target.id;
  editor.initCanvas(target.width, target.height, 'transparent', false);
  editor.ctx.putImageData(target.imageData, 0, 0);
  editor.history = [...target.history];
  editor.historyIndex = target.historyIndex;
  editor.notifyHistory();
  editor.setZoom(target.zoom || 1);
  renderDocTabs();
}

function openCroppedTab(croppedCanvas) {
  saveCurrentTabState();
  cropCounter++;
  const newTab = {
    id: `tab-${++tabUid}`,
    title: `Recorte ${cropCounter}`,
    width: croppedCanvas.width,
    height: croppedCanvas.height,
    imageData: null,
    history: [],
    historyIndex: -1,
    zoom: 1
  };
  const currentIdx = docTabs.findIndex((t) => t.id === activeTabId);
  docTabs.splice(currentIdx + 1, 0, newTab);
  activeTabId = newTab.id;

  editor.initCanvas(croppedCanvas.width, croppedCanvas.height, 'transparent', false);
  editor.ctx.drawImage(croppedCanvas, 0, 0);
  editor.pushHistory();
  editor.fitToViewport();
  saveCurrentTabState();
  renderDocTabs();
}

document.getElementById('btnAddBlankTab').addEventListener('click', () => {
  saveCurrentTabState();
  const newTab = {
    id: `tab-${++tabUid}`,
    title: `Hoja ${docTabs.length + 1}`,
    width: 960,
    height: 600,
    imageData: null,
    history: [],
    historyIndex: -1,
    zoom: 1
  };
  docTabs.push(newTab);
  activeTabId = newTab.id;
  editor.initCanvas(960, 600, '#ffffff', true);
  editor.fitToViewport();
  saveCurrentTabState();
  renderDocTabs();
});

document.getElementById('btnCancelCloseTab').addEventListener('click', () => {
  pendingCloseTabId = null;
  modalCloseTab.classList.add('hidden');
});

document.getElementById('btnConfirmCloseTab').addEventListener('click', () => {
  if (!pendingCloseTabId) return;
  const idx = docTabs.findIndex((t) => t.id === pendingCloseTabId);
  pendingCloseTabId = null;
  modalCloseTab.classList.add('hidden');
  if (idx === -1) return;

  if (docTabs.length === 1) {
    docTabs[0].title = 'Hoja 1';
    editor.initCanvas(960, 600, '#ffffff', true);
    editor.fitToViewport();
    saveCurrentTabState();
    renderDocTabs();
    return;
  }

  const wasActive = docTabs[idx].id === activeTabId;
  docTabs.splice(idx, 1);
  if (wasActive) {
    const nextTab = docTabs[Math.min(idx, docTabs.length - 1)];
    activeTabId = null;
    switchToTab(nextTab.id);
  } else {
    renderDocTabs();
  }
});

// Inicializar la primera hoja
docTabs.push({
  id: `tab-${++tabUid}`,
  title: 'Hoja 1',
  width: mainCanvas.width,
  height: mainCanvas.height,
  imageData: null,
  history: [],
  historyIndex: -1,
  zoom: editor.zoom
});
activeTabId = docTabs[0].id;
saveCurrentTabState();
renderDocTabs();

document.getElementById('btnApplyCrop').addEventListener('click', () => {
  const croppedCanvas = cropper.extractCroppedCanvas();
  if (croppedCanvas) {
    cropper.exit();
    cropToolbar.classList.add('hidden');
    selectTool('brush');
    openCroppedTab(croppedCanvas);
    showToast('Recorte abierto en una nueva hoja.', 'success');
  }
});

document.getElementById('btnCancelCrop').addEventListener('click', () => {
  cropper.exit();
  cropToolbar.classList.add('hidden');
  selectTool('brush');
});

// Barra superior: Nuevo, Subir, Pegar, Deshacer, Rehacer, Descargar
const modalNew = document.getElementById('modalNewCanvas');
document.getElementById('btnNew').addEventListener('click', () => modalNew.classList.remove('hidden'));
document.getElementById('btnCancelNew').addEventListener('click', () => modalNew.classList.add('hidden'));
document.getElementById('btnConfirmNew').addEventListener('click', () => {
  const w = Math.max(64, Math.min(4096, Number(document.getElementById('newWidth').value) || 960));
  const h = Math.max(64, Math.min(4096, Number(document.getElementById('newHeight').value) || 600));
  const bg = document.getElementById('newBg').value;
  editor.initCanvas(w, h, bg, true);
  editor.fitToViewport();
  modalNew.classList.add('hidden');
});

const modalResize = document.getElementById('modalResizeCanvas');
document.getElementById('btnResizeCanvas').addEventListener('click', () => {
  document.getElementById('resizeWidth').value = mainCanvas.width;
  document.getElementById('resizeHeight').value = mainCanvas.height;
  modalResize.classList.remove('hidden');
});
document.getElementById('btnCancelResize').addEventListener('click', () => modalResize.classList.add('hidden'));
document.getElementById('btnConfirmResize').addEventListener('click', () => {
  const w = Math.max(64, Math.min(4096, Number(document.getElementById('resizeWidth').value) || mainCanvas.width));
  const h = Math.max(64, Math.min(4096, Number(document.getElementById('resizeHeight').value) || mainCanvas.height));
  const scaleContent = document.getElementById('resizeScaleContent').checked;
  editor.resizeCanvas(w, h, scaleContent);
  modalResize.classList.add('hidden');
  showToast(`Lienzo redimensionado a ${w} × ${h} px.`, 'success');
});

document.getElementById('fileInput').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const img = await blobToImage(file);
    openFloatingImage(img);
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    e.target.value = '';
  }
});

async function pasteFromClipboard() {
  if (!navigator.clipboard?.read) {
    showToast('Usa Ctrl+V para pegar una imagen del portapapeles.', 'info');
    return;
  }
  try {
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const imageType = item.types.find((t) => t.startsWith('image/'));
      if (imageType) {
        const blob = await item.getType(imageType);
        const img = await blobToImage(blob);
        openFloatingImage(img);
        return;
      }
    }
    showToast('No hay ninguna imagen en el portapapeles.', 'error');
  } catch {
    showToast('Permiso de portapapeles denegado. Usa Ctrl+V directamente.', 'error');
  }
}

document.getElementById('btnPaste').addEventListener('click', pasteFromClipboard);

window.addEventListener('paste', async (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const blob = item.getAsFile();
      if (blob) {
        const img = await blobToImage(blob);
        openFloatingImage(img);
      }
      break;
    }
  }
});

btnUndo.addEventListener('click', () => editor.undo());
btnRedo.addEventListener('click', () => editor.redo());

// Descargar PNG/JPG/WebP
const downloadDropdown = document.getElementById('downloadDropdown');
document.getElementById('btnDownloadToggle').addEventListener('click', (e) => {
  e.stopPropagation();
  downloadDropdown.classList.toggle('open');
});
document.addEventListener('click', () => downloadDropdown.classList.remove('open'));

document.getElementById('downloadMenu').addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-format]');
  if (!btn) return;
  const format = btn.dataset.format;
  const ext = format === 'jpeg' ? 'jpg' : format;
  const blob = await editor.exportBlob(format);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `artelibre-${Date.now()}.${ext}`;
  a.click();
  URL.revokeObjectURL(url);
  downloadDropdown.classList.remove('open');
  showToast(`Imagen descargada como ${ext.toUpperCase()}.`, 'success');
});

// Tema oscuro/claro
const btnTheme = document.getElementById('btnTheme');
const themeIcon = document.getElementById('themeIcon');
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('paint_ia_theme', theme);
  themeIcon.textContent = theme === 'dark' ? '☀️' : '🌙';
}
applyTheme(localStorage.getItem('paint_ia_theme') || 'dark');
btnTheme.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  applyTheme(current === 'dark' ? 'light' : 'dark');
});

// Panel móvil
document.getElementById('btnToggleRightPanel').addEventListener('click', () => {
  document.getElementById('sidebarRight').classList.toggle('open');
});

// Pestañas principales del panel derecho (GIF / IA Local / IA Estudio)
document.querySelectorAll('.studio-tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.studio-tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.studio-pane').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    const map = { gif: 'studioGif', local: 'studioLocal', gen: 'studioGen' };
    document.getElementById(map[btn.dataset.studio]).classList.add('active');
  });
});

// Pestañas IA Generativa
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));
    btn.classList.add('active');
    const target = btn.dataset.tab === 'create' ? 'tabCreate' : 'tabEdit';
    document.getElementById(target).classList.add('active');
  });
});

// IA Local: OCR (con selector de zona igual al recorte)
const btnOcr = document.getElementById('btnOcr');
const ocrScopeSelect = document.getElementById('ocrScope');
const ocrResultBox = document.getElementById('ocrResultBox');
const ocrTextOutput = document.getElementById('ocrTextOutput');

document.getElementById('btnOcrSelectZone').addEventListener('click', () => {
  ocrScopeSelect.value = 'crop';
  selectTool('crop');
  showToast('Ajusta el recuadro sobre el texto y luego pulsa "🔍 Extraer texto (OCR)".');
});

btnOcr.addEventListener('click', async () => {
  const scope = ocrScopeSelect.value;
  let region = null;
  if (scope === 'crop') {
    region = cropper.getCropRegion();
    if (!region) {
      showToast('Primero pulsa "✂️ Seleccionar zona de texto" para marcar el área.', 'error');
      return;
    }
  }

  btnOcr.disabled = true;
  try {
    const text = await runLocalOCR(mainCanvas, region, updateLocalProgress);
    ocrResultBox.classList.remove('hidden');
    ocrTextOutput.value = text || '(No se detectó texto legible)';
    showToast('Texto extraído correctamente.', 'success');
  } catch (err) {
    showToast(err.message || 'Error al ejecutar OCR.', 'error');
  } finally {
    btnOcr.disabled = false;
    hideLocalProgress();
  }
});

document.getElementById('btnCopyOcr').addEventListener('click', async () => {
  if (!ocrTextOutput.value) return;
  await navigator.clipboard.writeText(ocrTextOutput.value);
  showToast('Texto copiado al portapapeles.', 'success');
});

// IA Local: Quitar fondo
const btnRemoveBg = document.getElementById('btnRemoveBg');
btnRemoveBg.addEventListener('click', async () => {
  btnRemoveBg.disabled = true;
  try {
    const resultBlob = await runLocalBackgroundRemoval(mainCanvas, updateLocalProgress);
    const img = await blobToImage(resultBlob);
    editor.loadImage(img, 'replace');
    showToast('Fondo eliminado con transparencia.', 'success');
  } catch (err) {
    showToast(err.message || 'Error al quitar el fondo.', 'error');
  } finally {
    btnRemoveBg.disabled = false;
    hideLocalProgress();
  }
});

// IA Generativa: Crear imagen (Pollinations.ai)
const btnGenerateImage = document.getElementById('btnGenerateImage');
btnGenerateImage.addEventListener('click', async () => {
  const prompt = document.getElementById('genPrompt').value;
  const ratio = document.getElementById('genRatio').value;
  const insertMode = document.getElementById('genInsertMode').value;

  btnGenerateImage.disabled = true;
  btnGenerateImage.textContent = '⏳ Generando imagen...';
  try {
    const blob = await generateWithPollinations(prompt, ratio);
    const img = await blobToImage(blob);
    if (insertMode === 'overlay') {
      openFloatingImage(img);
    } else {
      editor.loadImage(img, insertMode);
      showToast('Imagen generada e insertada en el lienzo.', 'success');
    }
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btnGenerateImage.disabled = false;
    btnGenerateImage.textContent = '🎨 Generar con Pollinations.ai';
  }
});

// IA Generativa: Editar zona (Máscara IA + Hugging Face)
document.getElementById('btnSelectMaskTool').addEventListener('click', () => {
  selectTool('mask');
  showToast('Pinta sobre el lienzo la zona que deseas modificar.');
});

document.getElementById('btnClearMask').addEventListener('click', () => {
  editor.clearMask();
  showToast('Máscara limpiada.');
});

const btnInpaint = document.getElementById('btnInpaint');
btnInpaint.addEventListener('click', async () => {
  if (!editor.hasMask) {
    showToast('Primero pinta una máscara sobre la zona a editar.', 'error');
    return;
  }
  const prompt = document.getElementById('inpaintPrompt').value;
  btnInpaint.disabled = true;
  btnInpaint.textContent = '⏳ Procesando edición IA...';
  try {
    const [imageBlob, maskBlob] = await Promise.all([
      editor.exportBlob('png'),
      editor.exportBinaryMaskBlob()
    ]);
    const resultBlob = await inpaintWithHuggingFace({ imageBlob, maskBlob, prompt });
    const img = await blobToImage(resultBlob);
    editor.loadImage(img, 'replace');
    editor.clearMask();
    showToast('Edición IA aplicada al lienzo.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btnInpaint.disabled = false;
    btnInpaint.textContent = '🪄 Aplicar edición IA (Hugging Face)';
  }
});

// Ajustes (Hugging Face API Key)
const modalSettings = document.getElementById('modalSettings');
const hfKeyStatus = document.getElementById('hfKeyStatus');

function refreshHfStatus() {
  const { apiKey } = getHfSettings();
  hfKeyStatus.textContent = apiKey ? 'API Key HF: Configurada ✓' : 'API Key HF: No configurada';
}

function openSettings() {
  const { apiKey, model } = getHfSettings();
  document.getElementById('hfApiKeyInput').value = apiKey;
  document.getElementById('hfModelInput').value = model;
  modalSettings.classList.remove('hidden');
}

document.getElementById('btnSettings').addEventListener('click', openSettings);
document.getElementById('btnOpenSettingsInline').addEventListener('click', openSettings);
document.getElementById('btnCloseSettings').addEventListener('click', () => modalSettings.classList.add('hidden'));
document.getElementById('btnSaveSettings').addEventListener('click', () => {
  saveHfSettings(
    document.getElementById('hfApiKeyInput').value,
    document.getElementById('hfModelInput').value
  );
  refreshHfStatus();
  modalSettings.classList.add('hidden');
  showToast('Ajustes guardados en localStorage.', 'success');
});
refreshHfStatus();

// Modal de Atajos de Teclado
const modalShortcuts = document.getElementById('modalShortcuts');
document.getElementById('btnShortcuts').addEventListener('click', () => {
  modalShortcuts.classList.remove('hidden');
});
document.getElementById('btnCloseShortcuts').addEventListener('click', () => {
  modalShortcuts.classList.add('hidden');
});

// Atajos de teclado
window.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

  if (e.code === 'Space') {
    e.preventDefault();
    if (!isSpaceHeld) {
      isSpaceHeld = true;
      overlayCanvas.classList.add('pan-ready');
    }
    return;
  }

  const key = e.key.toLowerCase();
  if (e.ctrlKey && key === 'z') {
    e.preventDefault();
    if (e.shiftKey) editor.redo();
    else editor.undo();
  } else if (e.ctrlKey && key === 'y') {
    e.preventDefault();
    editor.redo();
  } else if (!e.ctrlKey && !e.altKey) {
    if (key === 'b') selectTool('brush');
    else if (key === 'p') selectTool('pencil');
    else if (key === 'e') selectTool('eraser');
    else if (key === 'g') selectTool('fill');
    else if (e.key === '[') updateBrushSize(editor.brushSize - (editor.brushSize <= 6 ? 1 : 2));
    else if (e.key === ']') updateBrushSize(editor.brushSize + (editor.brushSize < 6 ? 1 : 2));
    else if (e.key === 'Escape' && isCropOrLasso(editor.tool)) {
      cropper.exit();
      cropToolbar.classList.add('hidden');
      selectTool('brush');
    }
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') {
    isSpaceHeld = false;
    isPanningWithSpace = false;
    overlayCanvas.classList.remove('pan-ready', 'pan-active');
  }
});

// Activar cursor real para el pincel inicial
overlayCanvas.classList.add('cursor-hidden');

// PWA: Service Worker e Instalación
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

const btnInstallPwa = document.getElementById('btnInstallPwa');
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  btnInstallPwa.classList.remove('hidden');
});

btnInstallPwa.addEventListener('click', async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  btnInstallPwa.classList.add('hidden');
});

// Ajuste inicial del lienzo al tamaño de la ventana
editor.fitToViewport();

// Modo Ayuda Interactiva (?)
let helpModeActive = false;
const btnHelpMode = document.getElementById('btnHelpMode');
const btnExitHelp = document.getElementById('btnExitHelp');
const helpBanner = document.getElementById('helpBanner');
const helpBannerText = document.getElementById('helpBannerText');

function setHelpMode(enabled) {
  helpModeActive = enabled;
  btnHelpMode.classList.toggle('active', enabled);
  helpBanner.classList.toggle('hidden', !enabled);
  document.body.classList.toggle('help-mode-active', enabled);
  if (enabled) {
    helpBannerText.innerHTML =
      'Toca o pasa el cursor sobre cualquier herramienta o botón para saber cómo se usa. Vuelve a pulsar <strong>❓ Ayuda</strong> para desactivarlo.';
  }
}

btnHelpMode.addEventListener('click', (e) => {
  e.stopPropagation();
  setHelpMode(!helpModeActive);
});

btnExitHelp.addEventListener('click', () => setHelpMode(false));

document.addEventListener('mouseover', (e) => {
  if (!helpModeActive) return;
  const target = e.target.closest('[data-help]');
  if (target) {
    helpBannerText.textContent = target.dataset.help;
  }
});

document.addEventListener(
  'click',
  (e) => {
    if (!helpModeActive) return;
    if (e.target.closest('#btnHelpMode') || e.target.closest('#btnExitHelp')) return;
    const target = e.target.closest('[data-help]');
    if (target) {
      e.preventDefault();
      e.stopPropagation();
      helpBannerText.textContent = target.dataset.help;
      showToast(target.dataset.help, 'info');
    }
  },
  true
);

// Creador de GIF animado
const gifPrompt = document.getElementById('gifPrompt');
const gifSpeed = document.getElementById('gifSpeed');
const gifMode = document.getElementById('gifMode');
const manualFramesBar = document.getElementById('manualFramesBar');
const gifFrameCount = document.getElementById('gifFrameCount');
const gifThumbs = document.getElementById('gifThumbs');
const gifFilesInput = document.getElementById('gifFilesInput');
const btnCreateGif = document.getElementById('btnCreateGif');
const gifPreviewBox = document.getElementById('gifPreviewBox');
const gifPreviewImg = document.getElementById('gifPreviewImg');
const gifSummaryText = document.getElementById('gifSummaryText');
const btnDownloadGif = document.getElementById('btnDownloadGif');

let capturedGifFrames = [];
let currentGifUrl = null;
let currentGifBlob = null;
let gifZoneRect = null;
const gifZoneBadge = document.getElementById('gifZoneBadge');

function extractGifSourceCanvas() {
  const region = cropper.active ? cropper.getCropRegion() : gifZoneRect;
  if (!region) return mainCanvas;
  const sw = Math.max(8, Math.round(region.w));
  const sh = Math.max(8, Math.round(region.h));
  const temp = document.createElement('canvas');
  temp.width = sw;
  temp.height = sh;
  temp.getContext('2d').drawImage(mainCanvas, Math.round(region.x), Math.round(region.y), sw, sh, 0, 0, sw, sh);
  return temp;
}

document.getElementById('gifSingleUpload').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const img = await blobToImage(file);
    editor.loadImage(img, 'replace');
    gifZoneRect = null;
    gifZoneBadge.classList.add('hidden');
    showToast('Imagen cargada. Ahora describe cómo quieres el GIF y pulsa "🎬 Crear GIF ahora".', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    e.target.value = '';
  }
});

document.getElementById('btnGifSelectZone').addEventListener('click', () => {
  selectTool('crop');
  showToast('Marca la parte de la imagen para el GIF y pulsa "🎬 Crear GIF ahora" (sin recortar el lienzo).');
});

function getTargetGifSize() {
  if (capturedGifFrames.length > 0) {
    return { width: capturedGifFrames[0].width, height: capturedGifFrames[0].height };
  }
  return null;
}

function renderGifThumbs() {
  gifFrameCount.textContent = String(capturedGifFrames.length);
  gifThumbs.innerHTML = '';
  capturedGifFrames.forEach((frame, idx) => {
    const item = document.createElement('div');
    item.className = 'gif-thumb-item';
    const img = document.createElement('img');
    img.src = frame.previewUrl;
    img.alt = `Cuadro ${idx + 1}`;
    const rm = document.createElement('button');
    rm.className = 'gif-thumb-remove';
    rm.type = 'button';
    rm.textContent = '×';
    rm.title = 'Quitar fotograma';
    rm.addEventListener('click', () => {
      capturedGifFrames.splice(idx, 1);
      renderGifThumbs();
    });
    item.append(img, rm);
    gifThumbs.appendChild(item);
  });
}

document.getElementById('gifPresets').addEventListener('click', (e) => {
  const chip = e.target.closest('.chip-btn');
  if (!chip) return;
  gifPrompt.value = chip.dataset.preset;
  gifMode.value = 'auto';
  manualFramesBar.classList.add('hidden');
});

gifMode.addEventListener('change', () => {
  manualFramesBar.classList.toggle('hidden', gifMode.value !== 'frames');
});

gifFilesInput.addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;
  let added = 0;
  for (const file of files) {
    try {
      const img = await blobToImage(file);
      capturedGifFrames.push(imageToGifFrame(img, getTargetGifSize()));
      added++;
    } catch {
      // Ignorar archivos inválidos
    }
  }
  gifFilesInput.value = '';
  renderGifThumbs();
  if (added > 0) {
    gifMode.value = 'frames';
    manualFramesBar.classList.remove('hidden');
    showToast(`${added} imagen(es) agregada(s) al GIF.`, 'success');
  }
});

document.getElementById('btnPasteGifFrame').addEventListener('click', async () => {
  if (!navigator.clipboard?.read) {
    showToast('Tu navegador no permite leer el portapapeles desde este botón.', 'info');
    return;
  }
  try {
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const imageType = item.types.find((t) => t.startsWith('image/'));
      if (imageType) {
        const blob = await item.getType(imageType);
        const img = await blobToImage(blob);
        capturedGifFrames.push(imageToGifFrame(img, getTargetGifSize()));
        renderGifThumbs();
        showToast('Imagen pegada como fotograma del GIF.', 'success');
        return;
      }
    }
    showToast('No hay ninguna imagen en el portapapeles.', 'error');
  } catch {
    showToast('Permiso de portapapeles denegado.', 'error');
  }
});

document.getElementById('btnAddGifFrame').addEventListener('click', () => {
  capturedGifFrames.push(captureCanvasFrame(mainCanvas, getTargetGifSize()));
  renderGifThumbs();
  showToast(`Fotograma ${capturedGifFrames.length} capturado.`, 'success');
});

document.getElementById('btnClearGifFrames').addEventListener('click', () => {
  capturedGifFrames = [];
  renderGifThumbs();
  showToast('Fotogramas capturados limpiados.');
});

btnCreateGif.addEventListener('click', async () => {
  btnCreateGif.disabled = true;
  btnCreateGif.textContent = '⏳ Creando GIF...';
  try {
    const sourceForGif = extractGifSourceCanvas();
    const result =
      gifMode.value === 'frames'
        ? await createGifFromCapturedFrames(capturedGifFrames, gifSpeed.value)
        : await createAnimatedGifFromCanvas(sourceForGif, gifPrompt.value, gifSpeed.value);

    if (currentGifUrl) URL.revokeObjectURL(currentGifUrl);
    currentGifBlob = result.blob;
    currentGifUrl = URL.createObjectURL(result.blob);
    gifPreviewImg.src = currentGifUrl;
    gifSummaryText.textContent = result.summary;
    gifPreviewBox.classList.remove('hidden');
    showToast('¡GIF generado! Ya puedes previsualizarlo y descargarlo.', 'success');
  } catch (err) {
    showToast(err.message || 'No se pudo generar el GIF.', 'error');
  } finally {
    btnCreateGif.disabled = false;
    btnCreateGif.textContent = '🎬 Crear GIF ahora';
  }
});

btnDownloadGif.addEventListener('click', () => {
  if (!currentGifUrl) return;
  const a = document.createElement('a');
  a.href = currentGifUrl;
  a.download = `artelibre-${Date.now()}.gif`;
  a.click();
  showToast('GIF descargado correctamente.', 'success');
});

document.getElementById('btnShareGifWhatsApp').addEventListener('click', async () => {
  if (!currentGifBlob || !currentGifUrl) return;
  const file = new File([currentGifBlob], `artelibre-${Date.now()}.gif`, { type: 'image/gif' });

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: 'GIF creado en ArteLibre',
        text: 'Mira este GIF que hice con ArteLibre'
      });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }

  // Respaldo para PC: descarga el GIF y abre WhatsApp Web para arrastrarlo al chat
  const a = document.createElement('a');
  a.href = currentGifUrl;
  a.download = file.name;
  a.click();
  window.open('https://web.whatsapp.com/', '_blank', 'noopener');
  showToast('GIF descargado. Arrástralo o adjúntalo en tu chat de WhatsApp Web.', 'info');
});
