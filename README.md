# Sofía — Tutora Humana Digital IA Híbrida (100% Gratis / $0)

Aplicación web futurista de **Tutoría Humana Digital con IA** con **arquitectura híbrida universal**: funciona en **cualquier navegador y GPU** con **$0 de costo de uso**, comportamientos biomecánicos reales de **52 canales ARKit** y edición directa en la web desde un repositorio compartido de GitHub.

## Arquitectura Híbrida Universal ($0)
La app detecta automáticamente la GPU y capacidades del navegador (`js/hardwareDetector.js`) y alimenta con un mismo **Sistema Nervioso Biomecánico de 52 canales ARKit** (`js/behaviorEngine.js`) a **3 motores visuales intercambiables** con *fallback* automático estable:

1. **Opción A — 3D Gaussian Splatting en Navegador (`LAM_WebRender` + `onnxruntime-web` / `wav2arkit_cpu`):**
   * Convierte una sola vez nuestra foto maestra `assets/tutor/tutor_master.jpg` en `assets/tutor/tutor_3dgs.zip` gratis usando el notebook incluido [`pipeline-3d-liveportrait/generar_avatar_lam_gratis.ipynb`](./pipeline-3d-liveportrait/generar_avatar_lam_gratis.ipynb) o Hugging Face (`aigc3d/LAM`).
   * Renderiza cabeza, ojos, cuello y hombros en **3D volumétrico fotorrealista** directo en el navegador (WebGL/WebGPU) y acepta modelos neurales `.onnx` (`wav2arkit_cpu.onnx`) en cliente.
2. **Opción B — Video Neural con Cuerpo y Manos Reales (`OpenAvatarChat` / `LiveTalking` / `MuseTalk 1.5`):**
   * Si cuentas con una PC con GPU NVIDIA (8GB+ VRAM), conecta tu stream local desde **⚙️ Ajustes** para cuerpo, brazos y manos en video real. Si se desconecta, regresa al modo web sin cortar la clase.
3. **Retrato Vivo 2.5D Avanzado (Universal — Funciona al instante en todo PC/móvil):**
   * Usa los **6 frames fotográficos alineados de Nano Banana** (`assets/tutor/`) con máscara ocular difuminada sin bordes para parpadeo sobre cualquier emoción, reflejos corneales dinámicos, respiración continua y **Lip-Sync fonético en español** (`js/spanishLipSync.js`).

## Comportamientos Humanos Reales Integrados
- **Máquina de Estados Estable (`IDLE / LISTENING / THINKING / SPEAKING`):** Incluye micro-pausa humana de pensamiento (desvío breve de mirada antes de responder), escucha activa con inclinación de cabeza y asentimientos, microsacadas oculares aleatorias cada 0.45–1.35 s, parpadeo asimétrico (con parpadeos dobles) y respiración continua de ~4.2 s.
- **Visión No Verbal Local ($0, Privada):** **MediaPipe** lee 52 puntos faciales (duda/ceño fruncido, sonrisa, sorpresa, distracción), asentir/negar y gestos de mano (mano levantada para interrumpir, pulgar arriba).
- **Cerebro IA $0 (3 modos):** Tutor Instantáneo Integrado (0 descargas), **WebLLM** open-source en navegador (WebGPU) y **Ollama** local.
- **Modismos Regionales:** México, Colombia, Argentina, España y Latino cercano configurables en vivo.

---

## Cómo Probarla Ahora Mismo en Windows (Sin instalar Node ni Python)
1. Haz clic derecho sobre `iniciar-local.ps1` → **Ejecutar con PowerShell**.
2. Se abrirá automáticamente `http://localhost:8080` en tu navegador.
3. Activa **📷 Verme**, **🎙️ Hablar** y abre **⚙️ Ajustes** para ver el diagnóstico real de tu GPU, cargar tu `.zip` de **LAM 3DGS** o `.onnx` de **wav2arkit**, o activar **WebLLM / Ollama**.

## Cómo Subirla a GitHub y Editarla en Equipo desde la Web ($0)
1. Crea un repositorio gratis en GitHub y sube toda esta carpeta (`aura-tutor-ai`).
2. Activa **Settings → Pages → Deploy from a branch (`main` / `root`)** para tener HTTPS gratis en ~1 minuto.
3. Abre el repositorio en GitHub y pulsa la tecla `.` para editar todo desde el navegador con **GitHub.dev**.
