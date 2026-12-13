import { CanvasEditor } from './canvas.js';
import { CropController } from './crop.js';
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
} from './gif-maker.js';

const SWATCH_COLORS = [
  '#000000', '#ffffff', '#64748b', '#ef4444', '#f97316', '#eab308',
  '#22c55e', '#14b8a6', '#3b82f6', '#6366f1', '#a855f7', '#ec4899'
];

const TOOL_LABELS = {
  brush: 'Pincel',
  pencil: 'Lápiz',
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
const colorHex = document.getElementById('colorHex');
const brushSize = document.getElementById('brushSize');
const brushSizeInput = document.getElementById('brushSizeInput');
const fillShapes = document.getElementById('fillShapes');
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
  onColorPicked: (hex) => {
    colorPicker.value = hex;
    colorHex.textContent = hex.toUpperCase();
    showToast(`Color seleccionado: ${hex.toUpperCase()}`);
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

fillShapes.addEventListener('change', (e) => {
  editor.fillShapes = e.target.checked;
});

// Zoom
document.getElementById('btnZoomIn').addEventListener('click', () => editor.setZoom(editor.zoom + 0.15));
document.getElementById('btnZoomOut').addEventListener('click', () => editor.setZoom(editor.zoom - 0.15));
document.getElementById('btnZoomFit').addEventListener('click', () => editor.fitToViewport());

// Puntero sobre el lienzo
overlayCanvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  overlayCanvas.setPointerCapture(e.pointerId);
  const { x, y } = editor.getCanvasCoords(e.clientX, e.clientY);

  if (editor.tool === 'text') {
    pendingTextCoords = { x, y };
    textInputBox.style.left = `${x * editor.zoom}px`;
    textInputBox.style.top = `${y * editor.zoom}px`;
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
    editor.startPointer(x, y);
  }
});

overlayCanvas.addEventListener('pointermove', (e) => {
  const { x, y } = editor.getCanvasCoords(e.clientX, e.clientY);
  statusCoords.textContent = `X: ${x}, Y: ${y}`;
  if (floatingImage.active) {
    floatingImage.movePointer(x, y);
  } else if (isCropOrLasso(editor.tool)) {
    cropper.movePointer(x, y);
  } else {
    editor.movePointer(x, y);
  }
});

overlayCanvas.addEventListener('pointerup', (e) => {
  const { x, y } = editor.getCanvasCoords(e.clientX, e.clientY);
  if (floatingImage.active) {
    floatingImage.endPointer();
  } else if (isCropOrLasso(editor.tool)) {
    cropper.endPointer();
  } else {
    editor.endPointer(x, y);
  }
});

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

// Texto en lienzo
document.getElementById('btnConfirmText').addEventListener('click', () => {
  if (pendingTextCoords) {
    editor.drawText(canvasTextInput.value, pendingTextCoords.x, pendingTextCoords.y);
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

document.getElementById('btnApplyCrop').addEventListener('click', () => {
  if (cropper.apply()) {
    cropToolbar.classList.add('hidden');
    selectTool('brush');
    showToast('Imagen recortada correctamente.', 'success');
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

// IA Local: OCR
const btnOcr = document.getElementById('btnOcr');
const ocrResultBox = document.getElementById('ocrResultBox');
const ocrTextOutput = document.getElementById('ocrTextOutput');

btnOcr.addEventListener('click', async () => {
  const scope = document.getElementById('ocrScope').value;
  let region = null;
  if (scope === 'crop') {
    region = cropper.getCropRegion();
    if (!region) {
      showToast('Activa la herramienta Recortar para delimitar el área primero.', 'error');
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

// Atajos de teclado
window.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;

  if (e.ctrlKey && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    editor.undo();
  } else if (e.ctrlKey && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    editor.redo();
  } else if (e.key === 'Escape' && editor.tool === 'crop') {
    cropper.exit();
    cropToolbar.classList.add('hidden');
    selectTool('brush');
  }
});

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
    const result =
      gifMode.value === 'frames'
        ? await createGifFromCapturedFrames(capturedGifFrames, gifSpeed.value)
        : await createAnimatedGifFromCanvas(mainCanvas, gifPrompt.value, gifSpeed.value);

    if (currentGifUrl) URL.revokeObjectURL(currentGifUrl);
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
