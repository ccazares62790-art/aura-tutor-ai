/**
 * Motor de Voz Neuronal Real ($0 — Opción A de Evolución Gen 3)
 *
 * Elimina la voz robótica del navegador soportando 2 fuentes neuronales 100% gratuitas
 * que emiten audio real en un <audio> conectado al analizador FFT (`Audio2ArkEngine`)
 * para sincronización labial acústica exacta:
 *
 * 1. "kokoro-web": Kokoro-82M v1.0 ONNX corriendo 100% en tu navegador (WebGPU/WASM)
 *    con la voz femenina natural en español `ef_dora`. Se descarga 1 sola vez en caché.
 * 2. "local-tts": Servidor TTS neuronal local gratuito compatible con OpenAI
 *    (`/v1/audio/speech`, ej. Kokoro-FastAPI o Piper/OpenedAI-Speech en PC).
 */

const KOKORO_CDN = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.min.js';
const KOKORO_MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';

export class NeuralTtsEngine {
  constructor({ audio2Ark, onStatus } = {}) {
    this.audio2Ark = audio2Ark;
    this.onStatus = onStatus || (() => {});

    this.kokoro = null;
    this.kokoroLoading = false;
    this.audioEl = document.createElement('audio');
    this.audioEl.crossOrigin = 'anonymous';
    this.audioEl.playsInline = true;
    this.audioEl.preload = 'auto';

    this.currentUrl = null;
    this.isPlaying = false;
    this._abortToken = 0;
  }

  isKokoroReady() {
    return Boolean(this.kokoro);
  }

  /**
   * Descarga/inicializa Kokoro-82M v1.0 ONNX en el navegador (voz `ef_dora` español)
   */
  async initKokoro() {
    if (this.kokoro) return true;
    if (this.kokoroLoading) return false;
    this.kokoroLoading = true;

    try {
      const device = navigator.gpu ? 'webgpu' : 'wasm';
      const dtype = device === 'webgpu' ? 'fp32' : 'q8';
      this.onStatus(`Cargando Voz Neuronal Kokoro-82M (${device.toUpperCase()})... Primera vez ~1 min en caché.`);

      const mod = await import(KOKORO_CDN);
      const KokoroTTS = mod.KokoroTTS;
      if (!KokoroTTS) throw new Error('No se encontró KokoroTTS en el módulo.');

      this.kokoro = await KokoroTTS.from_pretrained(KOKORO_MODEL_ID, {
        dtype,
        device,
        progress_callback: (p) => {
          if (p && typeof p.progress === 'number') {
            this.onStatus(`Descargando Voz Neuronal Kokoro (ef_dora)... ${Math.round(p.progress)}%`);
          }
        },
      });

      this.onStatus('Voz Neuronal Kokoro-82M (Español ef_dora) lista ($0)');
      return true;
    } catch (err) {
      console.warn('[NeuralTtsEngine] Error inicializando Kokoro-82M:', err);
      this.onStatus(`No se pudo cargar Kokoro en este dispositivo (${err.message}). Usando voz prosódica.`);
      return false;
    } finally {
      this.kokoroLoading = false;
    }
  }

  /**
   * Sintetiza y reproduce audio neuronal real (Kokoro Web o TTS Local) con salida directa a FFT
   */
  async speak(text, { mode = 'kokoro-web', voiceId = 'ef_dora', localUrl = 'http://localhost:8880/v1/audio/speech', onStart, onEnd }) {
    const cleanText = (text || '')
      .replace(/\[[^\]]+\]/g, '')
      .replace(/\[\[PIZARRA:[\s\S]*?\]\]/gi, '')
      .replace(/[*_`#]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleanText) return false;
    this.stop();
    const token = ++this._abortToken;

    let blob = null;
    if (mode === 'kokoro-web') {
      if (!this.kokoro) {
        const ok = await this.initKokoro();
        if (!ok || token !== this._abortToken) return false;
      }
      this.onStatus('Sintetizando voz neuronal...');
      const audioOut = await this.kokoro.generate(cleanText, { voice: voiceId || 'ef_dora' });
      if (token !== this._abortToken) return false;
      blob = typeof audioOut.toBlob === 'function'
        ? audioOut.toBlob()
        : new Blob([audioOut.audio || audioOut.buffer], { type: 'audio/wav' });
      this.onStatus('');
    } else if (mode === 'local-tts') {
      const res = await fetch(localUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'kokoro',
          input: cleanText,
          voice: voiceId || 'ef_dora',
          response_format: 'mp3',
        }),
      });
      if (!res.ok) throw new Error(`Servidor TTS local devolvió ${res.status}`);
      blob = await res.blob();
    } else {
      return false;
    }

    if (!blob || token !== this._abortToken) return false;

    return new Promise((resolve) => {
      if (this.currentUrl) URL.revokeObjectURL(this.currentUrl);
      this.currentUrl = URL.createObjectURL(blob);
      this.audioEl.src = this.currentUrl;

      // Conectar <audio> al analizador FFT de Audio2ArkEngine para lip-sync acústico real
      if (this.audio2Ark) {
        this.audio2Ark.attachMediaElement(this.audioEl);
        if (this.audio2Ark.audioCtx?.state === 'suspended') {
          this.audio2Ark.audioCtx.resume().catch(() => {});
        }
      }

      const cleanup = (ok) => {
        this.isPlaying = false;
        this.audioEl.onplay = null;
        this.audioEl.onended = null;
        this.audioEl.onerror = null;
        if (onEnd) onEnd();
        resolve(ok);
      };

      this.audioEl.onplay = () => {
        this.isPlaying = true;
        if (onStart) onStart('Kokoro-82M Neural (ef_dora)', cleanText);
      };
      this.audioEl.onended = () => cleanup(true);
      this.audioEl.onerror = () => cleanup(false);

      this.audioEl.play().catch((err) => {
        console.warn('[NeuralTtsEngine] Error reproduciendo audio neuronal:', err);
        cleanup(false);
      });
    });
  }

  stop() {
    this._abortToken++;
    try {
      this.audioEl.pause();
      this.audioEl.currentTime = 0;
    } catch (_) {}
    this.isPlaying = false;
  }
}
