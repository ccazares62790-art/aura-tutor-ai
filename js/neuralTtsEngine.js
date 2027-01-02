/**
 * Motor de Voces Neuronales Naturales ($0 — Español de México)
 *
 * Soporta 3 motores de voz 100% humana y gratuita (conectados a FFT para lip-sync):
 * 1. "gemini-tts": Voz Humana Nativa de Google Gemini (Aoede / Leda / Zephyr / Kore)
 *    usando tu misma clave gratuita de Google AI Studio. Habla con acento mexicano
 *    cálido, respiración natural y ortografía impecable en iPhone, iPad y PC sin descargas.
 * 2. "kokoro-web": Kokoro-82M v1.0 ONNX corriendo local en navegador (`ef_dora`).
 * 3. "local-tts": Servidor TTS local (/v1/audio/speech) en PC.
 */

import { normalizeMexicanSpeechText, pcm16Base64ToWavBlob } from './mexicanProsody.js?v=43';

const KOKORO_CDN = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.min.js';
const KOKORO_MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';

export class NeuralTtsEngine {
  constructor({ audio2Ark, onStatus } = {}) {
    this.audio2Ark = audio2Ark;
    this.onStatus = onStatus || (() => {});

    this.kokoro = null;
    this.kokoroLoading = false;
    this._resolvedTtsModel = null;
    this._resolvedTtsKey = null;

    this.audioEl = document.createElement('audio');
    this.audioEl.crossOrigin = 'anonymous';
    this.audioEl.playsInline = true;
    this.audioEl.preload = 'auto';

    this.currentUrl = null;
    this.isPlaying = false;
    this._abortToken = 0;
  }

  /**
   * Desbloquea el elemento <audio> en iOS Safari dentro del primer toque del usuario
   */
  unlockAudio() {
    try {
      // Silencio WAV mínimo de 44+4 bytes para desbloquear <audio> en iPhone/iPad
      const silent = pcm16Base64ToWavBlob('AAAAAA==', 24000, 1);
      const u = URL.createObjectURL(silent);
      this.audioEl.src = u;
      this.audioEl.volume = 0.01;
      this.audioEl.play().then(() => {
        this.audioEl.pause();
        this.audioEl.volume = 1.0;
        URL.revokeObjectURL(u);
      }).catch(() => {
        this.audioEl.volume = 1.0;
        URL.revokeObjectURL(u);
      });
    } catch (_) {}
  }

  async _resolveGeminiTtsModel(apiKey) {
    if (this._resolvedTtsModel && this._resolvedTtsKey === apiKey) {
      return this._resolvedTtsModel;
    }

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
      );
      if (res.ok) {
        const data = await res.json();
        const ttsModels = (data.models || [])
          .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
          .map((m) => (m.name || '').replace(/^models\//, ''))
          .filter((name) => /tts/i.test(name) && /gemini/i.test(name));

        // Priorizar el modelo flash-tts más reciente disponible en la cuenta gratuita
        ttsModels.sort((a, b) => {
          const score = (n) => (n.includes('flash') ? 40 : 0) + (n.includes('3') ? 30 : 0) + (n.includes('2.5') ? 20 : 0);
          return score(b) - score(a);
        });

        if (ttsModels.length > 0) {
          this._resolvedTtsModel = ttsModels[0];
          this._resolvedTtsKey = apiKey;
          return ttsModels[0];
        }
      }
    } catch (_) {}

    return 'gemini-2.5-flash-preview-tts';
  }

  async _synthesizeGeminiMexican(cleanText, { apiKey, voiceName = 'Aoede', region = 'mexico' }) {
    if (!apiKey) return null;
    const model = await this._resolveGeminiTtsModel(apiKey);

    const accentGuide =
      region === 'mexico'
        ? 'Habla en español de México natural, cálido, relajado y cómodo (como una amiga tutora mexicana platicando en confianza, respetando perfectamente cada tilde, signo de interrogación, exclamación y pausa humana, sin sonar robótica ni locutora).'
        : 'Habla en español natural, cálido, cercano y completamente humano, respetando tildes y pausas orgánicas sin sonar robótica.';

    const body = {
      contents: [
        {
          role: 'user',
          parts: [{ text: `${accentGuide}\n\nDi exactamente lo siguiente en voz alta:\n${cleanText}` }],
        },
      ],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: voiceName || 'Aoede',
            },
          },
        },
      },
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 14000);
    let res;
    try {
      res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal,
        }
      );
    } finally {
      clearTimeout(timeoutId);
    }

    if (!res.ok) {
      if (res.status === 404) this._resolvedTtsModel = null;
      throw new Error(`Gemini TTS (${res.status})`);
    }

    const data = await res.json();
    const parts = data.candidates?.[0]?.content?.parts || [];
    const audioPart = parts.find((p) => p.inlineData?.data || p.inline_data?.data);
    const inline = audioPart?.inlineData || audioPart?.inline_data;
    if (!inline?.data) throw new Error('Gemini TTS no devolvió audio');

    const mime = (inline.mimeType || inline.mime_type || '').toLowerCase();
    if (mime.includes('wav') || mime.includes('mpeg') || mime.includes('mp3') || mime.includes('ogg')) {
      const bin = atob(inline.data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type: mime });
    }

    // Extraer sample rate del mimeType (ej. audio/L16;codec=pcm;rate=24000) y envolver en WAV
    const rateMatch = mime.match(/rate=(\d+)/);
    const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
    return pcm16Base64ToWavBlob(inline.data, sampleRate, 1);
  }

  async initKokoro() {
    if (this.kokoro) return true;
    if (this.kokoroLoading) return false;
    this.kokoroLoading = true;

    try {
      const device = navigator.gpu ? 'webgpu' : 'wasm';
      const dtype = device === 'webgpu' ? 'fp32' : 'q8';
      this.onStatus(`Cargando Voz Neuronal Kokoro-82M (${device.toUpperCase()})...`);

      const mod = await import(KOKORO_CDN);
      const KokoroTTS = mod.KokoroTTS;
      if (!KokoroTTS) throw new Error('No se encontró KokoroTTS.');

      this.kokoro = await KokoroTTS.from_pretrained(KOKORO_MODEL_ID, {
        dtype,
        device,
        progress_callback: (p) => {
          if (p && typeof p.progress === 'number') {
            this.onStatus(`Descargando Voz Neuronal Kokoro... ${Math.round(p.progress)}%`);
          }
        },
      });

      this.onStatus('Voz Neuronal Kokoro-82M lista ($0)');
      return true;
    } catch (err) {
      console.warn('[NeuralTtsEngine] Error inicializando Kokoro:', err);
      this.onStatus(`Kokoro no disponible (${err.message}).`);
      return false;
    } finally {
      this.kokoroLoading = false;
    }
  }

  async speak(
    text,
    {
      mode = 'gemini-tts',
      geminiApiKey = '',
      geminiVoice = 'Aoede',
      region = 'mexico',
      voiceId = 'ef_dora',
      localUrl = 'http://localhost:8880/v1/audio/speech',
      onStart,
      onEnd,
    }
  ) {
    const cleanText = normalizeMexicanSpeechText(text);
    if (!cleanText) return false;

    this.stop();
    const token = ++this._abortToken;

    let blob = null;
    if (mode === 'gemini-tts') {
      if (!geminiApiKey) return false;
      blob = await this._synthesizeGeminiMexican(cleanText, {
        apiKey: geminiApiKey,
        voiceName: geminiVoice,
        region,
      });
    } else if (mode === 'kokoro-web') {
      if (!this.kokoro) {
        const ok = await this.initKokoro();
        if (!ok || token !== this._abortToken) return false;
      }
      const audioOut = await this.kokoro.generate(cleanText, { voice: voiceId || 'ef_dora' });
      if (token !== this._abortToken) return false;
      blob = typeof audioOut.toBlob === 'function'
        ? audioOut.toBlob()
        : new Blob([audioOut.audio || audioOut.buffer], { type: 'audio/wav' });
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
      if (!res.ok) throw new Error(`TTS local (${res.status})`);
      blob = await res.blob();
    } else {
      return false;
    }

    if (!blob || token !== this._abortToken) return false;

    return new Promise((resolve) => {
      if (this.currentUrl) URL.revokeObjectURL(this.currentUrl);
      this.currentUrl = URL.createObjectURL(blob);
      this.audioEl.volume = 1.0;
      this.audioEl.src = this.currentUrl;

      // En iOS WebKit, createMediaElementSource dentro de un callback async puede dejar mudo el <audio>
      // si AudioContext sigue suspendido; reproducir directo al altavoz en iPhone/iPad garantiza voz clara.
      const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
      if (this.audio2Ark && !isIOS) {
        this.audio2Ark.attachMediaElement(this.audioEl);
        if (this.audio2Ark.audioCtx?.state === 'suspended') {
          this.audio2Ark.audioCtx.resume().catch(() => {});
        }
      }

      let didStart = false;
      let settled = false;
      const cleanup = (ok) => {
        if (settled) return;
        settled = true;
        this.isPlaying = false;
        this.audioEl.onplay = null;
        this.audioEl.onended = null;
        this.audioEl.onerror = null;
        // Solo disparar onEnd si realmente llegó a reproducirse (evita re-armar micrófono antes del fallback!)
        if (didStart && onEnd) onEnd();
        resolve(ok);
      };

      this.audioEl.onplay = () => {
        if (token !== this._abortToken) {
          this.stop();
          cleanup(false);
          return;
        }
        didStart = true;
        this.isPlaying = true;
        if (onStart) onStart(mode === 'gemini-tts' ? `Gemini ${geminiVoice} (MX)` : 'Voz Neuronal', cleanText);
      };
      this.audioEl.onended = () => cleanup(true);
      this.audioEl.onerror = () => cleanup(false);

      this.audioEl.play().catch((err) => {
        console.warn('[NeuralTtsEngine] No se pudo reproducir audio neuronal:', err);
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
