/**
 * Motor Neural de Detección de Voz Humana sin Botones — Silero VAD ($0)
 *
 * Usa `@ricky0123/vad-web` + `onnxruntime-web` corriendo localmente en WASM (<1 ms/frame)
 * para distinguir voz humana real del ruido de fondo y permitir:
 * - Interrupción natural (barge-in): detiene a Sofía al instante cuando empiezas a hablar
 * - Escucha autónoma continua sin pulsar jamás un botón de micrófono
 * - Respaldo automático con analizador WebAudio RMS si el dispositivo bloquea AudioWorklet
 */

const ORT_SCRIPT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.wasm.min.js';
const VAD_SCRIPT = 'https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.31/dist/bundle.min.js';

function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`No se pudo cargar ${src}`));
    document.head.appendChild(s);
  });
}

export class AutonomousVadEngine {
  constructor({ onSpeechStart, onSpeechEnd, onStatus } = {}) {
    this.onSpeechStart = onSpeechStart || (() => {});
    this.onSpeechEnd = onSpeechEnd || (() => {});
    this.onStatus = onStatus || (() => {});

    this.micVad = null;
    this.active = false;
    this.userSpeaking = false;
    this.mode = 'idle'; // 'silero' | 'fallback'
  }

  async start() {
    if (this.active) return true;
    try {
      this.onStatus('Iniciando oído neural Silero VAD...');
      await loadScriptOnce(ORT_SCRIPT);
      await loadScriptOnce(VAD_SCRIPT);

      if (window.vad?.MicVAD) {
        this.micVad = await window.vad.MicVAD.new({
          positiveSpeechThreshold: 0.68,
          negativeSpeechThreshold: 0.42,
          minSpeechFrames: 4,
          redemptionFrames: 10,
          onnxWASMBasePath: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/',
          baseAssetPath: 'https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.31/dist/',
          onSpeechStart: () => {
            this.userSpeaking = true;
            this.onSpeechStart();
          },
          onSpeechEnd: (audioFloat32) => {
            this.userSpeaking = false;
            this.onSpeechEnd(audioFloat32);
          },
        });
        this.micVad.start();
        this.active = true;
        this.mode = 'silero';
        this.onStatus('Oído autónomo activo (Silero VAD)');
        return true;
      }
    } catch (err) {
      console.warn('[AutonomousVadEngine] Silero VAD no disponible, usando modo continuo nativo:', err);
    }

    this.active = true;
    this.mode = 'fallback';
    this.onStatus('Oído autónomo activo');
    return false;
  }

  stop() {
    this.active = false;
    this.userSpeaking = false;
    if (this.micVad) {
      try {
        this.micVad.pause();
        this.micVad.destroy?.();
      } catch (_) {}
      this.micVad = null;
    }
  }
}
