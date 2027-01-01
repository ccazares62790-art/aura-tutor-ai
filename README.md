# Sofía — Tutora Humana Digital IA Gen 3 (100% Gratis / $0)

Aplicación web futurista de **Tutoría Humana Digital con IA** optimizada para **iPhone, iPad y PC Windows**, con **$0 de costo de uso**, arquitectura híbrida multimodal y edición directa en la web desde este repositorio compartido.

👉 **App en vivo:** https://ccazares62790-art.github.io/aura-tutor-ai/  
👉 **Editor web sin instalar nada:** https://github.dev/ccazares62790-art/aura-tutor-ai

---

## Capacidades Gen 3 Integradas ($0)

### A) Voz Neuronal Real ($0 — `js/neuralTtsEngine.js` + `js/voiceEngine.js`)
- **Kokoro-82M v1.0 ONNX en el Navegador (`ef_dora`):** Voz femenina neuronal real en español corriendo 100% en tu dispositivo (WebGPU/WASM) sin servidores pagos. Su onda acústica real alimenta directamente el *Lip-Sync* de Sofía.
- **Servidor TTS Local Opcional:** Compatible con APIs locales `/v1/audio/speech` (Kokoro-FastAPI / Piper).
- **Motor Prosódico por Cláusulas:** Fraseo natural con variación dinámica de entonación (`?`, `!`, `...`) y pausas respiratorias reales de 210–300 ms.

### B) Movimiento Real y Labios Sincronizados al Fonema/FFT (`js/hybridRenderer.js` + `js/behaviorEngine.js`)
- **Video Real LivePortrait + Lip-Sync WebGL en GPU:** Combina nuestros videos reales de movimiento humano (`assets/tutor/loop_idle.mp4` y `loop_speaking.mp4`, fondo 100% fijo) con deformación labial y mandibular en tiempo real sincronizada a los **52 canales ARKit**, formantes de audio FFT (`js/audio2ArkEngine.js`) y fonemas en español (`js/spanishLipSync.js`).
- **Comparador en Vivo en 1 Toque:** Alterna entre **👄 Video+Labios**, **🎬 Video Puro**, **✨ Rig Anatómico WebGL** y **3D Gaussian Splatting (`LAM` `.zip`) + `wav2arkit_cpu.onnx`**.

### C) Pizarra Visual Interactiva + Escáner Multimodal de Cuadernos (`js/whiteboardEngine.js`)
- **📋 Pizarra Touch / Apple Pencil / Mouse:** Dibuja ecuaciones, esquemas o notas y pulsa **✨ Revisar** para que Sofía analice tu dibujo y te explique hablando.
- **Tarjetas de Estudio Automáticas:** Cuando Sofía explica una fórmula, frase en inglés o código (`[[PIZARRA: ...]]`), la anota automáticamente como tarjeta limpia en la Pizarra.
- **📸 Escáner de Ejercicios y Cuadernos:** Toma foto directo con tu cámara o sube una imagen desde tu galería para revisión paso a paso.

### Inteligencia Cognitiva y Llamada Viva ($0)
- **📞 Llamada Viva Full-Duplex:** 1 toque para conversar continuamente manos libres (hablas → responde → vuelve a escucharte automáticamente, con interrupción instantánea si hablas o levantas la mano).
- **Analítica Cognitiva Multimodal (`js/cognitiveAnalytics.js`):** Fusiona tus 52 puntos faciales de **MediaPipe** (100% privado en tu dispositivo) + gestos + respuestas para medir **Atención (%)**, **Comprensión (%)** y adaptar la **Estrategia Pedagógica** en tiempo real.
- **5 Cerebros IA Gratuitos (`js/tutorBrain.js`):** **Gemini 2.5 Flash Gratis**, **Groq Llama 3.3 + Vision Gratis**, **WebLLM (WebGPU)**, **Ollama Local** y **Tutor Socrático Integrado**, con 5 paquetes de modismos regionales (México, Colombia, Argentina, España y Latino cercano).

---

## Notebooks Gratuitos Incluidos (GPU T4 en Google Colab — $0)
- **Videos reales con LivePortrait:** [`pipeline-3d-liveportrait/generar_videos_liveportrait_gratis.ipynb`](./pipeline-3d-liveportrait/generar_videos_liveportrait_gratis.ipynb)
- **Avatar 3D Volumétrico LAM (`.zip`):** [`pipeline-3d-liveportrait/generar_avatar_lam_gratis.ipynb`](./pipeline-3d-liveportrait/generar_avatar_lam_gratis.ipynb)
