# 🎨 ArteLibre (PWA)

Aplicación web progresiva (PWA) tipo MS Paint fácil de usar, con vista previa en vivo de pinceles y tamaños, herramientas de dibujo en HTML5 Canvas, recorte interactivo, creador de GIFs animados por instrucciones, inteligencia artificial local en el navegador e IA generativa. Lista para desplegar en **GitHub Pages** usando rutas relativas (`./`).

## ✨ Funcionalidades principales

- **Interfaz fácil y Ayuda interactiva (`❓`)**:
  - Tema oscuro y claro, interfaz en español.
  - Botón **❓ Ayuda**: al activarlo, puedes tocar o pasar el cursor sobre cualquier herramienta o botón para ver cómo se usa hasta que vuelvas a deseleccionarlo.
  - Barra superior: Nuevo lienzo, Subir imagen, Pegar (`Ctrl+V`), Deshacer (`Ctrl+Z`), Rehacer (`Ctrl+Y`) y Descargar en **PNG**, **JPG** o **WebP**.
  - **Vista previa transparente antes de aplicar**: al mover el cursor sobre el lienzo o al agrandar el deslizador de **Grosor**, verás un círculo transparente con el tamaño real del pincel/borrador/máscara antes de pintar.
- **Creador de GIF animado**:
  - Describe con tus palabras cómo quieres el GIF (*"latido suave"*, *"girar 360"*, *"rebotar"*, *"temblor rápido"*, *"brillo neón"*, *"deslizar"*) o captura varios fotogramas del lienzo y descarga tu `.gif`.
  - Herramientas de dibujo: Pincel, Lápiz, Borrador, Bote de pintura, Línea, Rectángulo, Círculo, Flecha, Texto, Cuentagotas, selector de color, grosor y zoom.
  - **Recorte (Crop)** interactivo con marco redimensionable, guías de tercios, proporciones (`Libre`, `1:1`, `16:9`, `4:3`) y botones **Aplicar / Cancelar**.
- **IA Local en el navegador (carga diferida con barra de progreso)**:
  - **Extraer texto (OCR)** con `Tesseract.js` (idiomas español e inglés) sobre toda la imagen o el área recortada, con botón **Copiar texto**.
  - **Quitar fondo** con `@imgly/background-removal` para dejar el sujeto principal con transparencia.
- **Estudio de IA Generativa**:
  - **Crear imagen**: genera imágenes desde texto usando **Pollinations.ai** (gratuito, sin API key) en proporciones `1:1`, `16:9` y `9:16`.
  - **Editar zona (Máscara IA)**: pinta con el **Pincel de máscara** sobre el lienzo y describe el cambio usando tu propia API Key gratuita de **Hugging Face** (guardada en `localStorage`).
- **PWA Instalable**: incluye `manifest.json`, íconos SVG/PNG y `sw.js` (Service Worker) para instalar en PC y móvil.

---

## 🚀 Cómo subir a GitHub y activar GitHub Pages

1. **Crea un repositorio en GitHub**
   - Entra a [github.com/new](https://github.com/new), elige un nombre (por ejemplo `paint-ia-pwa`) y créalo público (o privado si tu plan lo permite).

2. **Sube los archivos del proyecto**
   Abre una terminal en la carpeta del proyecto y ejecuta:
   ```bash
   git init
   git add .
   git commit -m "Versión inicial de Paint IA Studio PWA"
   git branch -M main
   git remote add origin https://github.com/TU_USUARIO/paint-ia-pwa.git
   git push -u origin main
   ```

3. **Activa GitHub Pages**
   - En tu repositorio de GitHub, ve a **Settings** → **Pages**.
   - En **Build and deployment** → **Source**, selecciona **Deploy from a branch**.
   - En **Branch**, elige `main` y la carpeta `/ (root)`, luego haz clic en **Save**.

4. **Accede a tu aplicación**
   - Tras 1 o 2 minutos, GitHub Pages publicará tu sitio en:
     `https://TU_USUARIO.github.io/paint-ia-pwa/`
   - Al usar rutas relativas (`./`), el `manifest.json`, el `sw.js` y todos los módulos funcionan sin configuración adicional.

---

## 🔑 Configurar API Key de Hugging Face (Opcional)

1. Crea una cuenta gratuita en [huggingface.co](https://huggingface.co/).
2. Ve a **Settings → Access Tokens** ([huggingface.co/settings/tokens](https://huggingface.co/settings/tokens)) y genera un token con permiso de lectura/inferencia (`hf_...`).
3. En **Paint IA Studio**, haz clic en el ícono de **Ajustes (⚙️)**, pega tu token y guarda. Se almacenará únicamente en el `localStorage` de tu navegador.
