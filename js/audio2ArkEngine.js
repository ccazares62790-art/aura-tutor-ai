/**
 * Motor Audio-a-Facciones ARKit 52 Canales ($0 — Corre 100% en el Navegador)
 *
 * Integra las herramientas clave de la Opción A en una sola capa estable:
 * 1. ONNX Runtime Web (`onnxruntime-web`) para correr modelos neurales tipo `wav2arkit_cpu.onnx`
 *    directamente en WebAssembly/WebGPU del navegador sin servidor.
 * 2. Analizador espectral Web Audio API (FFT de formantes vocales en tiempo real) cuando
 *    se reproduce audio real (TTS neural local, WebRTC o archivo de audio).
 * 3. Sincronización fonética de respaldo (`SpanishLipSyncTimeline`) cuando se usa SpeechSynthesis nativo.
 */

const ORT_WEB_CDN = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort.min.mjs';

export class Audio2ArkEngine {
  constructor({ onStatus } = {}) {
    this.onStatus = onStatus || (() => {});
    this.ort = null;
    this.onnxSession = null;
    this.onnxReady = false;
    this.onnxModelName = '';

    // Analizador Web Audio FFT (para cualquier audio PCM/stream)
    this.audioCtx = null;
    this.analyser = null;
    this.freqBins = null;
    this.connectedElements = new WeakSet();
  }

  /**
   * Carga un modelo neural ONNX (ej. wav2arkit_cpu.onnx) directo en el navegador ($0)
   */
  async loadOnnxModel(modelUrlOrBuffer, label = 'wav2arkit_cpu.onnx') {
    try {
      this.onStatus(`Cargando ONNX Runtime Web (${label})...`);
      if (!this.ort) {
        this.ort = await import(ORT_WEB_CDN);
        if (this.ort.env?.wasm) {
          this.ort.env.wasm.numThreads = Math.min(4, navigator.hardwareConcurrency || 2);
        }
      }

      const executionProviders = navigator.gpu ? ['webgpu', 'wasm'] : ['wasm'];
      this.onnxSession = await this.ort.InferenceSession.create(modelUrlOrBuffer, {
        executionProviders,
      });

      this.onnxReady = true;
      this.onnxModelName = label;
      this.onStatus(`ONNX Neural activo: ${label} (${executionProviders[0].toUpperCase()})`);
      return true;
    } catch (err) {
      console.warn('[Audio2ArkEngine] Error cargando ONNX, manteniendo modo fonético/FFT:', err);
      this.onnxReady = false;
      this.onStatus(`No se pudo cargar ONNX (${err.message}). Usando motor fonético estable.`);
      return false;
    }
  }

  /**
   * Conecta cualquier <audio> o <video> (ej. Kokoro/Piper TTS o stream WebRTC) para
   * extraer energía y formantes vocales en tiempo real hacia los 52 canales ARKit.
   */
  attachMediaElement(mediaEl) {
    if (!mediaEl || this.connectedElements.has(mediaEl)) return;
    try {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return;
      if (!this.audioCtx) {
        this.audioCtx = new AudioContextCtor();
        this.analyser = this.audioCtx.createAnalyser();
        this.analyser.fftSize = 256;
        this.analyser.smoothingTimeConstant = 0.55;
        this.freqBins = new Uint8Array(this.analyser.frequencyBinCount);
      }

      const source = this.audioCtx.createMediaElementSource(mediaEl);
      source.connect(this.analyser);
      this.analyser.connect(this.audioCtx.destination);
      this.connectedElements.add(mediaEl);
    } catch (err) {
      console.warn('[Audio2ArkEngine] No se pudo enlazar analizador WebAudio:', err);
    }
  }

  /**
   * Devuelve pesos ARKit en tiempo real desde FFT de formantes si hay audio activo
   */
  sampleAudioFormants() {
    if (!this.analyser || !this.freqBins) return null;
    this.analyser.getByteFrequencyData(this.freqBins);

    let low = 0; // 100 - 600 Hz (apertura mandibular / A, O)
    let mid = 0; // 600 - 2000 Hz (redondeo labial / O, U, E)
    let high = 0; // 2000 - 5000 Hz (sibilantes y sonrisa / I, S, F)

    for (let i = 1; i < 8; i++) low += this.freqBins[i];
    for (let i = 8; i < 24; i++) mid += this.freqBins[i];
    for (let i = 24; i < 56; i++) high += this.freqBins[i];

    low = Math.min(1, low / (7 * 175));
    mid = Math.min(1, mid / (16 * 155));
    high = Math.min(1, high / (32 * 130));

    const total = low + mid + high;
    if (total < 0.06) return null;

    return {
      jawOpen: Math.min(0.95, low * 0.95 + mid * 0.25),
      mouthFunnel: Math.min(0.85, mid * 0.78),
      mouthPucker: Math.min(0.7, mid * 0.52),
      mouthSmile: Math.min(0.65, high * 0.7),
      mouthUpperUp: Math.min(0.6, high * 0.65),
      mouthClose: low < 0.08 && mid < 0.08 ? 0.5 : 0,
      stress: Math.min(1, (low + mid) * 0.6),
    };
  }

  /**
   * Inferencia directa de bloque PCM 16kHz cuando wav2arkit_cpu.onnx está cargado
   */
  async inferPcmChunk(float32Audio16k) {
    if (!this.onnxReady || !this.onnxSession || !this.ort) return null;
    try {
      const inputName = this.onnxSession.inputNames[0];
      const tensor = new this.ort.Tensor('float32', float32Audio16k, [1, float32Audio16k.length]);
      const outputs = await this.onnxSession.run({ [inputName]: tensor });
      const outName = this.onnxSession.outputNames[0];
      return outputs[outName]?.data || null;
    } catch (err) {
      console.warn('[Audio2ArkEngine] Error en inferencia ONNX:', err);
      return null;
    }
  }
}
