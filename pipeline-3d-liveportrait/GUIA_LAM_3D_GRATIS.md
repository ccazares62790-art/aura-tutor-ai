# Guía Paso a Paso ($0): Convertir tu Foto Maestra en un Avatar 3D Real con LAM

Con **LAM (Large Avatar Model — `aigc3d/LAM`)** puedes convertir nuestra foto hiperrealista `assets/tutor/tutor_master.jpg` en un **avatar 3D Gaussian Splatting real (`tutor_3dgs.zip`)** con cabeza, cuello, hombros y **52 músculos faciales ARKit**, completamente **GRATIS ($0)** y sin necesidad de tener GPU en tu laptop.

---

## Opción 1 — La Más Rápida (Hugging Face Space Gratis, 1 minuto)
1. Busca el espacio oficial gratuito en Hugging Face: **`aigc3d/LAM`** (Large Avatar Model).
2. Sube el archivo `assets/tutor/tutor_master.jpg` de este repositorio.
3. Genera y descarga el paquete exportado del avatar (`.zip` compatible con `LAM_WebRender`).
4. Renómbralo a **`tutor_3dgs.zip`** y colócalo dentro de `assets/tutor/` (o cárgalo al instante desde **⚙️ Ajustes → Cargar Avatar 3D LAM (.zip)** en la app web).

## Opción 2 — Google Colab Gratis (GPU T4 Gratuita)
Incluimos el notebook listo **`generar_avatar_lam_gratis.ipynb`** en esta misma carpeta:
1. Abre [colab.research.google.com](https://colab.research.google.com) y sube `generar_avatar_lam_gratis.ipynb`.
2. Ve a **Entorno de ejecución → Cambiar tipo de entorno de ejecución → GPU T4** (gratuito).
3. Ejecuta las celdas en orden, sube `assets/tutor/tutor_master.jpg` cuando te lo pida y descarga `tutor_3dgs.zip`.
4. Guárdalo en `assets/tutor/tutor_3dgs.zip` en tu repositorio de GitHub.

### ¿Qué Pasa Automáticamente Cuando `tutor_3dgs.zip` Está en el Repo?
- Nuestra app híbrida (`js/hardwareDetector.js` + `js/hybridRenderer.js`) lo detecta sola al abrir la página.
- Si el dispositivo tiene WebGL2/WebGPU, activa automáticamente **3D Gaussian Splatting en 3D real** manejado por los **52 canales ARKit** de nuestro `HumanBehaviorEngine` (giro de cabeza 3D, microsacadas oculares, parpadeo natural, sonrisa Duchenne y lip-sync).
- Si alguien abre la web desde un teléfono antiguo sin potencia 3D, el sistema baja suavemente al **Retrato Vivo 2.5D** sin cerrarse ni fallar nunca.

---

## Opcional: Activar Inferencia Neural `wav2arkit_cpu.onnx` en el Navegador ($0)
Si deseas usar el modelo neural open-source `wav2arkit_cpu.onnx` (Apache 2.0) directo en el navegador vía `onnxruntime-web`:
1. Descarga el archivo `.onnx` del repositorio open-source `gsplat-talkinghead` / `wav2arkit`.
2. En la app, abre **⚙️ Ajustes → Cargar Modelo Neural Audio→ARKit (.onnx)** y selecciónalo.
3. `js/audio2ArkEngine.js` usará automáticamente **WebGPU** (o **WASM** como respaldo) directo en tu navegador sin pagar servidores.
