/**
 * Módulo de IA Local en el navegador con carga diferida (lazy-loading):
 * - OCR con Tesseract.js (español + inglés)
 * - Eliminación de fondo con @imgly/background-removal
 */

let tesseractScriptPromise = null;
let bgRemovalModulePromise = null;

function loadScriptOnce(src) {
  if (tesseractScriptPromise) return tesseractScriptPromise;
  tesseractScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve(window.Tesseract);
    script.onerror = () => {
      tesseractScriptPromise = null;
      reject(new Error('No se pudo cargar Tesseract.js desde el CDN.'));
    };
    document.head.appendChild(script);
  });
  return tesseractScriptPromise;
}

async function loadBgRemovalModule() {
  if (!bgRemovalModulePromise) {
    bgRemovalModulePromise = import('https://esm.sh/@imgly/background-removal@1.5.5').catch((err) => {
      bgRemovalModulePromise = null;
      throw err;
    });
  }
  return bgRemovalModulePromise;
}

function extractRegionDataUrl(canvas, region) {
  if (!region) return canvas.toDataURL('image/png');
  const temp = document.createElement('canvas');
  temp.width = Math.max(1, Math.round(region.w));
  temp.height = Math.max(1, Math.round(region.h));
  const ctx = temp.getContext('2d');
  ctx.drawImage(
    canvas,
    Math.round(region.x),
    Math.round(region.y),
    temp.width,
    temp.height,
    0,
    0,
    temp.width,
    temp.height
  );
  return temp.toDataURL('image/png');
}

export async function runLocalOCR(canvas, cropRegion, onProgress) {
  onProgress('Cargando motor OCR (Tesseract.js)...', 5);
  const Tesseract = await loadScriptOnce(
    'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js'
  );

  const imageUrl = extractRegionDataUrl(canvas, cropRegion);
  const worker = await Tesseract.createWorker('spa+eng', 1, {
    logger: (m) => {
      const pct = typeof m.progress === 'number' ? Math.round(m.progress * 100) : 10;
      const statusMap = {
        'loading tesseract core': 'Cargando núcleo Tesseract...',
        'initializing tesseract': 'Inicializando Tesseract...',
        'loading language traineddata': 'Descargando idiomas (spa + eng)...',
        'initializing api': 'Preparando API OCR...',
        'recognizing text': 'Extrayendo texto de la imagen...'
      };
      onProgress(statusMap[m.status] || m.status || 'Procesando OCR...', pct);
    }
  });

  try {
    const { data } = await worker.recognize(imageUrl);
    onProgress('OCR completado', 100);
    return (data.text || '').trim();
  } finally {
    await worker.terminate();
  }
}

export async function runLocalBackgroundRemoval(canvas, onProgress) {
  onProgress('Cargando modelo de segmentación...', 5);
  const mod = await loadBgRemovalModule();
  const removeBackground = mod.removeBackground || mod.default;

  if (typeof removeBackground !== 'function') {
    throw new Error('No se pudo inicializar @imgly/background-removal.');
  }

  const inputBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));

  const resultBlob = await removeBackground(inputBlob, {
    progress: (key, current, total) => {
      const pct = total > 0 ? Math.min(99, Math.round((current / total) * 100)) : 25;
      const label = key.includes('fetch')
        ? 'Descargando modelo IA local...'
        : 'Eliminando fondo de la imagen...';
      onProgress(label, pct);
    }
  });

  onProgress('Fondo eliminado', 100);
  return resultBlob;
}
