# 🎨 ArteLibre — Estudio de Dibujo, Recorte, GIF e IA (PWA)

**ArteLibre** es una aplicación web progresiva (PWA) gratuita, inspirada en MS Paint pero modernizada con hojas múltiples, vista previa en vivo, creador de GIFs animados, inteligencia artificial local en el navegador e IA generativa.

🌐 **Pruébala en vivo aquí:** [https://ignacioleiva66-ai.github.io/artelibre/](https://ignacioleiva66-ai.github.io/artelibre/)

---

## ✨ Guía completa de funcionalidades

### 1. Hojas múltiples y manejo de archivos
- **Hojas como pestañas de navegador:** En la parte superior del lienzo puedes trabajar con varias hojas a la vez (`Hoja 1`, `Recorte 1`, etc.), crear hojas nuevas con **`+`** y cerrar cualquiera con la **`×`** (con diálogo de confirmación para evitar pérdidas accidentales).
- **Barra superior:**
  - **📄 Nuevo:** Crea un lienzo con ancho, alto y fondo inicial (blanco, transparente u oscuro).
  - **📐 Tamaño:** Cambia el ancho y alto del lienzo actual en píxeles (con opción de escalar el dibujo existente).
  - **📁 Subir / 📋 Pegar (`Ctrl+V`):** Al subir o pegar una imagen, aparece como **imagen flotante** con manijas para moverla y estirarla libremente antes de pulsar **✓ Fijar** (o **📐 Ajustar lienzo** para adaptar la hoja a la imagen).
  - **↩️ Deshacer (`Ctrl+Z`) / ↪️ Rehacer (`Ctrl+Y`):** Historial independiente por cada hoja (hasta 30 pasos).
  - **💾 Descargar:** Exporta tu trabajo en **PNG** (conservando transparencia), **JPG** (fondo blanco) o **WebP**.
  - **❓ Ayuda interactiva:** Actívala para que al tocar o pasar el cursor sobre cualquier botón o herramienta te explique cómo se usa, sin ejecutar acciones por accidente hasta que la desactives.
  - **☀️/🌙 Tema Claro y Oscuro** e **📲 Instalar App** en PC o celular.

---

### 2. Herramientas de dibujo y vista previa en vivo
- **Vista previa transparente antes de pintar:** Al mover el cursor sobre el lienzo con el pincel, lápiz, spray, borrador o máscara, verás un círculo semitransparente con el tamaño exacto del trazo. Al mover el deslizador o escribir en **Trazo (px)** (`1` a `200 px`), aparece una vista previa centrada en el lienzo.
- **Colores 1 y 2 (clic izquierdo y derecho):**
  - **Color 1 (clic izquierdo):** Color principal para pintar, rellenar o escribir.
  - **Color 2 (clic derecho):** Color secundario; puedes elegirlo con clic derecho sobre cualquier cuadro de la paleta rápida o en el selector `2`, y aplicarlo dibujando o rellenando con el botón derecho del mouse.
- **Herramientas disponibles:**
  - **🖌️ Pincel** y **✏️ Lápiz** para trazos suaves o finos.
  - **🌫️ Spray (Aerógrafo)** para rociar puntos dispersos.
  - **🧽 Borrador** que deja la hoja en **blanco sólido** (para borrar sin volver transparente el fondo).
  - **🪣 Relleno (Bote de pintura)** con **punto de mira** que muestra el píxel exacto donde se aplicará el relleno.
  - **📏 Línea**, **⬜ Rectángulo**, **⭕ Círculo** y **➡️ Flecha** con vista previa en tiempo real y casilla **Rellenar formas**.
  - **🔤 Texto:** Cuadro translúcido para ver el fondo detrás, barra **✥ Mover texto** para arrastrarlo libremente por la hoja, **5 tipos de letra** (*Moderna, Clásica Serif, Máquina Mono, Manuscrita, Impacto*) y tamaño configurable (`10–140 px`) antes de pulsar **✓ Fijar**.
  - **💧 Gotero (Cuentagotas):** Copia el color de cualquier píxel (clic izquierdo para Color 1, clic derecho para Color 2).

---

### 3. Recorte y Selección libre de Contorno
- **✂️ Recortar:** Abre la barra contextual con dos modos:
  - **⬜ Cuadro:** Marco redimensionable con guías de tercios y proporciones **Libre**, **Cuadrado 1:1**, **16:9** y **4:3**.
  - **🪢 Lazo libre (Contorno):** Dibuja a mano alzada alrededor de una persona u objeto para recortar solo su silueta y dejar el resto transparente.
- **Recorte en hoja nueva:** Cada vez que pulsas **✓ Aplicar**, tu hoja original permanece intacta y el recorte se abre automáticamente en una nueva pestaña al lado (`Recorte 1`, `Recorte 2`, ...).

---

### 4. 🎞️ Creador de GIF animado
- **Por descripción:** Escribe qué efecto deseas (*"latido suave"*, *"girar 360"*, *"rebotar"*, *"temblor rápido"*, *"brillo neón"*, *"deslizar"*) o usa los botones rápidos y elige la velocidad (**Lenta**, **Normal**, **Rápida**).
- **Desde archivos o zona del lienzo:**
  - Sube una imagen con **📁 Subir imagen** o selecciona una parte del lienzo con **✂️ Elegir zona** para animar solo ese sector.
  - Cambia **Origen** a **Archivos** para subir varias imágenes a la vez (**📁 Subir archivos**), pegar capturas (**📋 Pegar**) o capturar dibujos del lienzo (**➕ Lienzo**) y unirlos en un GIF cuadro por cuadro.
- **Exportar y compartir:** Previsualiza el GIF al instante, descárgalo con **💾 Descargar .GIF** o usa **📲 WhatsApp** (en celular abre el menú nativo para enviarlo directo al chat; en PC descarga el `.gif` y abre WhatsApp Web para arrastrarlo).

---

### 5. 🧠 IA Local en el navegador (Privado, sin servidores)
Carga los modelos bajo demanda con barra de progreso:
- **🔍 Extraer texto (OCR):** Usa `Tesseract.js` (español e inglés). Puedes leer toda la imagen o usar **✂️ Seleccionar zona de texto** para marcar solo el recuadro con el texto y copiarlo con un clic.
- **🪄 Quitar fondo:** Usa `@imgly/background-removal` para aislar al sujeto principal y dejar el fondo transparente.

---

### 6. ✨ Estudio de IA Generativa
- **Crear imagen:** Conectado a **Pollinations.ai** (gratuito, sin API key) con proporciones `1:1`, `16:9` y `9:16`, permitiendo reemplazar el lienzo o insertarla como imagen flotante.
- **Editar zona (Máscara IA):** Usa el **🎭 Pincel de Máscara** para pintar la zona a transformar, describe el cambio y configura tu API Key gratuita de [Hugging Face](https://huggingface.co/settings/tokens) en **⚙️ Ajustes** (se guarda únicamente en el `localStorage` de tu navegador).

---

## 🚀 Cómo desplegar tu propia copia en GitHub Pages

1. **Clona o sube este repositorio a tu cuenta de GitHub:**
   ```bash
   git clone https://github.com/ignacioleiva66-ai/artelibre.git
   cd artelibre
   ```
   Si creaste un repositorio nuevo en tu cuenta:
   ```bash
   git init
   git add .
   git commit -m "Versión inicial de ArteLibre PWA"
   git branch -M main
   git remote add origin https://github.com/TU_USUARIO/artelibre.git
   git push -u origin main
   ```

2. **Activa GitHub Pages:**
   - Entra a tu repositorio en GitHub → **Settings** → **Pages**.
   - En **Build and deployment → Source**, elige **Deploy from a branch**.
   - Selecciona la rama **`main`** y la carpeta **`/ (root)`**, luego haz clic en **Save**.

3. **Listo para usar e instalar:**
   - En 1–2 minutos quedará publicado en `https://TU_USUARIO.github.io/artelibre/`.
   - Al usar rutas relativas (`./`), el `manifest.json` y el Service Worker (`sw.js`) funcionan automáticamente para instalar **ArteLibre** como PWA en Windows, macOS, Android e iOS.
