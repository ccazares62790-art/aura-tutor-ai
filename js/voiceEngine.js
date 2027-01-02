/**
 * Motor de Voz Prosódica Humana Gen 2 ($0 — Web Speech API Evolucionado)
 *
 * Mejoras Senior:
 * - Fraseo prosódico por cláusulas: divide la respuesta en frases naturales con
 *   variación sutil de entonación (?, !, ...) y pausas respiratorias reales (180–280 ms).
 * - Emite `onClausePause(paused)` entre oraciones para que el avatar cierre la boca
 *   al respirar entre frases (sincronía orgánica mucho más creíble).
 * - Interrupción instantánea (barge-in) limpia sin frases huérfanas.
 * - Ranking inteligente de voces neuronales femeninas en español (Edge Natural / iOS / Chrome).
 */

import { normalizeMexicanSpeechText } from './mexicanProsody.js?v=43';

export class VoiceEngine {
  constructor({
    onTranscript,
    onInterim,
    onListeningChange,
    onSpeakStart,
    onSpeakEnd,
    onWordBoundary,
    onClausePause,
    onVoicesLoaded,
  }) {
    this.onTranscript = onTranscript || (() => {});
    this.onInterim = onInterim || (() => {});
    this.onListeningChange = onListeningChange || (() => {});
    this.onSpeakStart = onSpeakStart || (() => {});
    this.onSpeakEnd = onSpeakEnd || (() => {});
    this.onWordBoundary = onWordBoundary || (() => {});
    this.onClausePause = onClausePause || (() => {});
    this.onVoicesLoaded = onVoicesLoaded || (() => {});

    this.locale = 'es-MX';
    this.rate = 0.99;
    this.pitch = 1.02;
    this.preferredVoiceName = '';
    this.recognition = null;
    this.isListening = false;
    this.isSpeaking = false;
    this.availableVoices = [];
    this._speechAbortToken = 0;

    this._initVoices();
  }

  _initVoices() {
    if (!('speechSynthesis' in window)) return;
    const refresh = () => {
      this.availableVoices = window.speechSynthesis.getVoices() || [];
      this.onVoicesLoaded(this.getRankedSpanishVoices());
    };
    refresh();
    window.speechSynthesis.onvoiceschanged = refresh;
  }

  setConfig({ locale, rate, pitch, preferredVoiceName }) {
    if (locale) this.locale = locale;
    if (typeof rate === 'number') this.rate = rate;
    if (typeof pitch === 'number') this.pitch = pitch;
    if (typeof preferredVoiceName === 'string') this.preferredVoiceName = preferredVoiceName;
  }

  getRankedSpanishVoices() {
    const voices = this.availableVoices.length
      ? this.availableVoices
      : window.speechSynthesis?.getVoices?.() || [];

    const spanishVoices = voices.filter((v) => v.lang?.toLowerCase().startsWith('es'));
    if (!spanishVoices.length) return [];

    const preferredMxHints = [
      'dalia', 'paulina', 'angelica', 'sabina', 'larissa', 'renata', 'nur',
      'paloma', 'monica', 'mónica', 'marisol', 'salome', 'elena', 'sofia', 'siri',
    ];
    const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);

    const scoreVoice = (v) => {
      let score = 0;
      const name = (v.name || '').toLowerCase();
      const lang = (v.lang || '').toLowerCase();
      if (lang === this.locale.toLowerCase()) score += 65;
      else if (lang === 'es-mx') score += 55;
      else if (lang === 'es-419' || lang === 'es-us') score += 35;
      else if (lang.startsWith('es-')) score += 15;

      // Dalia Online Natural de Microsoft Edge es la voz mexicana gratuita más natural
      if (name.includes('dalia') && (name.includes('natural') || name.includes('online'))) score += 110;
      if (isIOS && v.localService) score += 55;
      if (!isIOS && (name.includes('natural') || name.includes('online'))) score += 65;
      if (name.includes('enhanced') || name.includes('premium') || name.includes('mejorada') || name.includes('siri')) score += 50;
      if (name.includes('google')) score += 30;
      if (preferredMxHints.some((h) => name.includes(h))) score += 28;
      if (/(jorge|diego|pablo|raul|carlos|juan|alvaro|tomas|eddy|reed|rocko|sandy|shelley|compact)/i.test(name)) score -= 55;
      return score;
    };

    return [...spanishVoices].sort((a, b) => scoreVoice(b) - scoreVoice(a));
  }

  isRecognitionSupported() {
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  startListening(continuous = false) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      throw new Error('Tu navegador no soporta micrófono directo. Usa Chrome, Safari o Edge.');
    }

    if (this.isSpeaking) {
      this.stopSpeaking();
    }

    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch (_) {}
    }

    const rec = new SR();
    rec.lang = this.locale;
    rec.interimResults = true;
    rec.continuous = continuous;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      this.isListening = true;
      this.onListeningChange(true);
    };

    rec.onresult = (event) => {
      let interim = '';
      let finalText = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalText += transcript;
        } else {
          interim += transcript;
        }
      }
      if (interim) this.onInterim(interim.trim());
      if (finalText.trim()) {
        this.onInterim('');
        this.onTranscript(finalText.trim());
      }
    };

    rec.onerror = (event) => {
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        console.warn('[VoiceEngine] Error STT:', event.error);
      }
    };

    rec.onend = () => {
      this.isListening = false;
      this.onListeningChange(false);
    };

    this.recognition = rec;
    rec.start();
  }

  stopListening() {
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch (_) {}
    }
    this.isListening = false;
    this.onListeningChange(false);
  }

  _pickBestSpanishVoice() {
    const ranked = this.getRankedSpanishVoices();
    if (!ranked.length) return (this.availableVoices[0] || null);

    if (this.preferredVoiceName) {
      const exact = ranked.find((v) => v.name === this.preferredVoiceName);
      if (exact) return exact;
    }
    return ranked[0];
  }

  /**
   * Divide la respuesta en cláusulas naturales con parámetros prosódicos propios
   */
  _splitIntoProsodicClauses(cleanText) {
    const rawParts = cleanText
      .split(/(?<=[.!?…;])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (!rawParts.length) return [{ text: cleanText, rateDelta: 0, pitchDelta: 0, pauseMs: 0 }];

    return rawParts.map((clause, idx) => {
      let rateDelta = 0;
      let pitchDelta = 0;
      let pauseMs = idx < rawParts.length - 1 ? 210 : 0;

      if (clause.endsWith('?')) {
        pitchDelta = 0.05;
        rateDelta = 0.01;
        pauseMs = 260;
      } else if (clause.endsWith('!')) {
        pitchDelta = 0.04;
        rateDelta = 0.04;
        pauseMs = 220;
      } else if (clause.includes('…') || clause.includes('...')) {
        pitchDelta = -0.02;
        rateDelta = -0.06;
        pauseMs = 300;
      }

      return { text: clause, rateDelta, pitchDelta, pauseMs };
    });
  }

  /**
   * Desbloquea el motor de voz de iOS/Safari síncronamente dentro del primer toque del usuario
   */
  unlockAudio() {
    if (!('speechSynthesis' in window)) return;
    try {
      this.availableVoices = window.speechSynthesis.getVoices() || [];
      window.speechSynthesis.resume();
      const ping = new SpeechSynthesisUtterance('.');
      ping.volume = 0.01;
      ping.rate = 2.0;
      ping.lang = this.locale;
      window.speechSynthesis.speak(ping);
    } catch (_) {}
  }

  async speak(text) {
    if (!('speechSynthesis' in window) || !text?.trim()) {
      return;
    }

    const wasSpeaking = window.speechSynthesis.speaking || this.isSpeaking;
    this.stopSpeaking();
    const myToken = ++this._speechAbortToken;

    // Bug conocido de iOS WebKit: tras cancel(), esperar 70ms evita que el siguiente speak() quede mudo
    if (wasSpeaking) {
      await new Promise((r) => setTimeout(r, 70));
      if (myToken !== this._speechAbortToken) return;
    }

    const cleanText = normalizeMexicanSpeechText(text);
    if (!cleanText) return;

    const clauses = this._splitIntoProsodicClauses(cleanText);
    const voice = this._pickBestSpanishVoice();

    try {
      window.speechSynthesis.resume();
    } catch (_) {}

    this.isSpeaking = true;
    this.onSpeakStart(voice?.name || 'Voz del sistema', cleanText);

    let charOffset = 0;
    try {
      for (let i = 0; i < clauses.length; i++) {
        if (myToken !== this._speechAbortToken) break;
        const c = clauses[i];
        this.onClausePause(false);

        await this._speakSingleClause(c, voice, charOffset, cleanText.length, myToken);
        charOffset += c.text.length + 1;

        if (myToken !== this._speechAbortToken) break;
        if (c.pauseMs > 0) {
          // Pausa respiratoria real entre frases: el avatar relaja la boca brevemente
          this.onClausePause(true);
          await new Promise((r) => setTimeout(r, c.pauseMs));
        }
      }
    } finally {
      if (myToken === this._speechAbortToken) {
        this.onClausePause(false);
        this.isSpeaking = false;
        this.onSpeakEnd();
      }
    }
  }

  _speakSingleClause(clause, voice, charOffset, totalChars, token) {
    return new Promise((resolve) => {
      const utter = new SpeechSynthesisUtterance(clause.text);
      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang;
      } else {
        utter.lang = this.locale;
      }
      utter.rate = Math.max(0.75, Math.min(1.3, this.rate + clause.rateDelta));
      utter.pitch = Math.max(0.85, Math.min(1.25, this.pitch + clause.pitchDelta));

      utter.onboundary = (ev) => {
        if (token !== this._speechAbortToken) return;
        this.onWordBoundary({
          charIndex: charOffset + (ev.charIndex || 0),
          totalChars,
          energy: 0.78 + Math.random() * 0.22,
        });
      };

      let settled = false;
      let safetyTimer = null;
      const done = () => {
        if (settled) return;
        settled = true;
        if (safetyTimer) clearTimeout(safetyTimer);
        resolve();
      };

      utter.onend = done;
      utter.onerror = done;

      // Seguridad anti-bloqueo en iOS Safari con margen amplio para no cortar ni encimar frases
      const maxWaitMs = Math.max(6500, clause.text.length * 165 + 4000);
      safetyTimer = setTimeout(done, maxWaitMs);

      window.speechSynthesis.speak(utter);
    });
  }

  stopSpeaking() {
    this._speechAbortToken++;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.onClausePause(false);
    if (this.isSpeaking) {
      this.isSpeaking = false;
      this.onSpeakEnd();
    }
  }
}
