/**
 * Módulo de Estudio de IA Generativa:
 * - Creación de imágenes con Pollinations.ai (gratuito, sin API key)
 * - Edición por zona (Inpainting con máscara) usando Hugging Face Inference API
 */

const HF_KEY_STORAGE = 'paint_ia_hf_key';
const HF_MODEL_STORAGE = 'paint_ia_hf_model';
const DEFAULT_HF_MODEL = 'diffusers/stable-diffusion-xl-1.0-inpainting-0.1';

export function getHfSettings() {
  return {
    apiKey: localStorage.getItem(HF_KEY_STORAGE) || '',
    model: localStorage.getItem(HF_MODEL_STORAGE) || DEFAULT_HF_MODEL
  };
}

export function saveHfSettings(apiKey, model) {
  const cleanKey = (apiKey || '').trim();
  const cleanModel = (model || DEFAULT_HF_MODEL).trim();
  if (cleanKey) {
    localStorage.setItem(HF_KEY_STORAGE, cleanKey);
  } else {
    localStorage.removeItem(HF_KEY_STORAGE);
  }
  localStorage.setItem(HF_MODEL_STORAGE, cleanModel);
}

const RATIO_DIMS = {
  '1:1': { width: 1024, height: 1024 },
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 720, height: 1280 }
};

export async function generateWithPollinations(prompt, ratio = '1:1') {
  const cleanPrompt = (prompt || '').trim();
  if (!cleanPrompt) {
    throw new Error('Escribe una descripción (prompt) para generar la imagen.');
  }

  const dims = RATIO_DIMS[ratio] || RATIO_DIMS['1:1'];
  const seed = Math.floor(Math.random() * 1_000_000);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(cleanPrompt)}?width=${dims.width}&height=${dims.height}&nologo=true&seed=${seed}`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Error al generar imagen (HTTP ${response.status}).`);
  }
  return await response.blob();
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('No se pudo codificar la imagen.'));
    reader.readAsDataURL(blob);
  });
}

export async function inpaintWithHuggingFace({ imageBlob, maskBlob, prompt }) {
  const { apiKey, model } = getHfSettings();
  if (!apiKey) {
    throw new Error('Configura tu API Key gratuita de Hugging Face en Ajustes (⚙️).');
  }
  const cleanPrompt = (prompt || '').trim();
  if (!cleanPrompt) {
    throw new Error('Describe el cambio que deseas aplicar en la zona pintada.');
  }

  const [imageB64, maskB64] = await Promise.all([
    blobToBase64(imageBlob),
    blobToBase64(maskBlob)
  ]);

  const endpoint = `https://router.huggingface.co/hf-inference/models/${model}`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      inputs: cleanPrompt,
      parameters: {
        image: imageB64,
        mask_image: maskB64
      }
    })
  });

  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const errJson = await response.json();
      if (errJson.error) detail = errJson.error;
      if (errJson.estimated_time) {
        detail += ` (el modelo está cargando, intenta en ~${Math.ceil(errJson.estimated_time)} s)`;
      }
    } catch {
      // Ignorar si no es JSON
    }
    throw new Error(`Hugging Face: ${detail}`);
  }

  return await response.blob();
}
