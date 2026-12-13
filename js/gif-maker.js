/**
 * Módulo Creador de GIF animado en el navegador usando gifenc (carga diferida).
 * Permite animar una imagen según instrucciones en lenguaje natural
 * o combinar fotogramas capturados del lienzo.
 */

let gifencPromise = null;

async function loadGifenc() {
  if (!gifencPromise) {
    gifencPromise = import('https://cdn.jsdelivr.net/npm/gifenc@1.0.3/dist/gifenc.esm.js')
      .catch(() => import('https://unpkg.com/gifenc@1.0.3/dist/gifenc.esm.js'))
      .catch(() => {
        gifencPromise = null;
        throw new Error('No se pudo cargar el codificador de GIF.');
      });
  }
  return gifencPromise;
}

export function parseGifPrompt(prompt = '', speed = 'normal') {
  const text = prompt.toLowerCase();
  const effects = [];

  if (/zoom|latido|pulso|agrand|crec/.test(text)) effects.push('pulse');
  if (/gir|rot|vuelta|360/.test(text)) effects.push('rotate');
  if (/rebot|salt|flot|arriba|abajo/.test(text)) effects.push('bounce');
  if (/tembl|vibr|glitch|sacud/.test(text)) effects.push('shake');
  if (/ne[oó]n|brill|color|arco[ií]ris|luz|flas/.test(text)) effects.push('neon');
  if (/desliz|paneo|lado|lateral|correr/.test(text)) effects.push('slide');

  if (effects.length === 0) {
    effects.push('pulse');
  }

  const delay = speed === 'fast' ? 40 : speed === 'slow' ? 110 : 70;
  const frameCount = effects.includes('rotate') ? 20 : 16;

  return { effects, delay, frameCount };
}

function getScaledSize(srcW, srcH, maxDim = 480) {
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  return {
    width: Math.max(32, Math.round(srcW * scale)),
    height: Math.max(32, Math.round(srcH * scale))
  };
}

function encodeFramesToGif(gifenc, framesImageData, width, height, delay) {
  const GIFEncoder =
    typeof gifenc.GIFEncoder === 'function'
      ? gifenc.GIFEncoder
      : typeof gifenc.default === 'function'
        ? gifenc.default
        : gifenc.default?.GIFEncoder;
  const quantize = gifenc.quantize || gifenc.default?.quantize;
  const applyPalette = gifenc.applyPalette || gifenc.default?.applyPalette;
  if (typeof GIFEncoder !== 'function' || typeof quantize !== 'function' || typeof applyPalette !== 'function') {
    throw new Error('El módulo gifenc no expuso GIFEncoder/quantize/applyPalette.');
  }
  const gif = GIFEncoder();

  for (const data of framesImageData) {
    const palette = quantize(data, 256, { format: 'rgba4444' });
    const index = applyPalette(data, palette, 'rgba4444');
    gif.writeFrame(index, width, height, {
      palette,
      delay,
      transparent: true,
      dispose: 2
    });
  }

  gif.finish();
  return new Blob([gif.bytes()], { type: 'image/gif' });
}

export async function createAnimatedGifFromCanvas(sourceCanvas, prompt, speed = 'normal') {
  const gifenc = await loadGifenc();
  const { effects, delay, frameCount } = parseGifPrompt(prompt, speed);
  const { width, height } = getScaledSize(sourceCanvas.width, sourceCanvas.height, 480);

  const frameCanvas = document.createElement('canvas');
  frameCanvas.width = width;
  frameCanvas.height = height;
  const ctx = frameCanvas.getContext('2d', { willReadFrequently: true });

  const frames = [];
  for (let i = 0; i < frameCount; i++) {
    const t = i / frameCount;
    const angle = t * Math.PI * 2;

    ctx.save();
    ctx.clearRect(0, 0, width, height);

    let scale = 1;
    let rot = 0;
    let tx = 0;
    let ty = 0;
    const filters = [];

    if (effects.includes('pulse')) {
      scale *= 1 + 0.08 * (0.5 - 0.5 * Math.cos(angle));
    }
    if (effects.includes('rotate')) {
      rot += angle;
    }
    if (effects.includes('bounce')) {
      ty += -Math.abs(Math.sin(angle)) * (height * 0.08);
    }
    if (effects.includes('shake')) {
      tx += Math.sin(angle * 4) * (width * 0.025);
      ty += Math.cos(angle * 5) * (height * 0.02);
    }
    if (effects.includes('slide')) {
      tx += Math.sin(angle) * (width * 0.1);
    }
    if (effects.includes('neon')) {
      const hue = Math.round(t * 360);
      const bright = 1 + 0.18 * Math.sin(angle * 2);
      filters.push(`hue-rotate(${hue}deg) brightness(${bright.toFixed(2)})`);
    }

    if (filters.length > 0) {
      ctx.filter = filters.join(' ');
    }

    ctx.translate(width / 2 + tx, height / 2 + ty);
    ctx.rotate(rot);
    ctx.scale(scale, scale);
    ctx.drawImage(sourceCanvas, -width / 2, -height / 2, width, height);
    ctx.restore();

    frames.push(ctx.getImageData(0, 0, width, height).data);
  }

  const blob = encodeFramesToGif(gifenc, frames, width, height, delay);
  const effectNames = {
    pulse: 'latido/zoom',
    rotate: 'rotación',
    bounce: 'rebote',
    shake: 'temblor',
    neon: 'brillo neón',
    slide: 'deslizamiento'
  };
  const summary = `GIF creado (${frameCount} cuadros, ${width}×${height} px) con: ${effects.map((e) => effectNames[e]).join(' + ')}.`;
  return { blob, summary };
}

export function captureCanvasFrame(sourceCanvas, targetSize = null, maxDim = 480) {
  const w = targetSize ? targetSize.width : getScaledSize(sourceCanvas.width, sourceCanvas.height, maxDim).width;
  const h = targetSize ? targetSize.height : getScaledSize(sourceCanvas.width, sourceCanvas.height, maxDim).height;
  const temp = document.createElement('canvas');
  temp.width = w;
  temp.height = h;
  const ctx = temp.getContext('2d', { willReadFrequently: true });
  const scale = Math.min(w / sourceCanvas.width, h / sourceCanvas.height);
  const dw = Math.round(sourceCanvas.width * scale);
  const dh = Math.round(sourceCanvas.height * scale);
  ctx.drawImage(sourceCanvas, Math.round((w - dw) / 2), Math.round((h - dh) / 2), dw, dh);
  return {
    width: w,
    height: h,
    previewUrl: temp.toDataURL('image/png'),
    data: ctx.getImageData(0, 0, w, h).data
  };
}

export function imageToGifFrame(img, targetSize = null, maxDim = 480) {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const size = targetSize || getScaledSize(srcW, srcH, maxDim);
  const temp = document.createElement('canvas');
  temp.width = size.width;
  temp.height = size.height;
  const ctx = temp.getContext('2d', { willReadFrequently: true });
  const scale = Math.min(size.width / srcW, size.height / srcH);
  const dw = Math.round(srcW * scale);
  const dh = Math.round(srcH * scale);
  ctx.drawImage(img, Math.round((size.width - dw) / 2), Math.round((size.height - dh) / 2), dw, dh);
  return {
    width: size.width,
    height: size.height,
    previewUrl: temp.toDataURL('image/png'),
    data: ctx.getImageData(0, 0, size.width, size.height).data
  };
}

export async function createGifFromCapturedFrames(capturedFrames, speed = 'normal') {
  if (!capturedFrames || capturedFrames.length < 2) {
    throw new Error('Captura al menos 2 fotogramas del lienzo para crear el GIF.');
  }
  const gifenc = await loadGifenc();
  const delay = speed === 'fast' ? 120 : speed === 'slow' ? 400 : 220;
  const { width, height } = capturedFrames[0];
  const framesData = capturedFrames.map((f) => f.data);
  const blob = encodeFramesToGif(gifenc, framesData, width, height, delay);
  return {
    blob,
    summary: `GIF creado con ${capturedFrames.length} fotogramas (${width}×${height} px).`
  };
}
