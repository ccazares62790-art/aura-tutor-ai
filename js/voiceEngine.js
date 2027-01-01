/**
 * Motor de Voz Humana Bidireccional ($0 — Web Speech API)
 *
 * - Escucha continua en español con soporte de acentos regionales (es-MX, es-CO, es-AR, es-ES)
 * - Interrupción natural (barge-in): si el usuario habla o levanta la mano, la Tutora se detiene
 * - Selección inteligente de la mejor voz femenina neuronal gratuita disponible en el navegador
 * - Eventos de cadencia y sílabas para alimentar el Lip-Sync del rostro vivo
 */

export class VoiceEngine {
  constructor({ onTranscript, onInterim, onListeningChange, onSpeakStart, onSpeakEnd, onWordBoundary }) {
    this.onTranscript = onTranscript || (() => {});
    this.onInterim = onInterim || (() => {});
    this.onListeningChange = onListeningChange || (() => {});
    this.onSpeakStart = onSpeakStart || (() => {});
    this.onSpeakEnd = onSpeakEnd || (() => {});
    this.onWordBoundary = onWordBoundary || (() => {});

    this.locale = 'es-MX';
    this.rate = 1.02;
    this.pitch = 1.05;
    this.recognition = null;
    this.isListening = false;
    this.isSpeaking = false;
    this.continuousMode = false;
    this.availableVoices = [];

    this._initVoices();
  }

  _initVoices() {
    if (!('speechSynthesis' in window)) return;
    const refresh = () => {
      this.availableVoices = window.speechSynthesis.getVoices() || [];
    };
    refresh();
    window.speechSynthesis.onvoiceschanged = refresh;
  }

  setConfig({ locale, rate, pitch }) {
    if (locale) this.locale = locale;
    if (typeof rate === 'number') this.rate = rate;
    if (typeof pitch === 'number') this.pitch = pitch;
  }

  isRecognitionSupported() {
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  startListening(continuous = false) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      throw new Error('Tu navegador no soporta reconocimiento de voz. Usa Chrome o Edge.');
    }

    // Interrupción natural (barge-in): si la Tutora hablaba, calla para escucharte
    if (this.isSpeaking) {
      this.stopSpeaking();
    }

    this.continuousMode = continuous;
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
    this.continuousMode = false;
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch (_) {}
    }
    this.isListening = false;
    this.onListeningChange(false);
  }

  _pickBestSpanishVoice() {
    const voices = this.availableVoices.length
      ? this.availableVoices
      : window.speechSynthesis?.getVoices?.() || [];

    const spanishVoices = voices.filter((v) => v.lang?.toLowerCase().startsWith('es'));
    if (!spanishVoices.length) return voices[0] || null;

    // Puntuar voces priorizando: (1) voces neuronales Natural/Online gratuitas de Edge/Chrome,
    // (2) coincidencia exacta de región (es-MX, es-CO, es-AR, es-ES), (3) voz femenina cálida
    const preferredFemaleHints = [
      'dalia', 'paloma', 'salome', 'elena', 'elvira', 'sofia', 'sabina', 'paulina',
      'monica', 'laura', 'helena', 'lucia', 'maria', 'carmen', 'google español', 'natural',
    ];

    const scoreVoice = (v) => {
      let score = 0;
      const name = v.name.toLowerCase();
      const lang = v.lang.toLowerCase();
      if (lang === this.locale.toLowerCase()) score += 40;
      if (name.includes('natural') || name.includes('online')) score += 45;
      if (name.includes('google')) score += 25;
      if (preferredFemaleHints.some((h) => name.includes(h))) score += 30;
      if (name.includes('jorge') || name.includes('diego') || name.includes('pablo') || name.includes('raul')) {
        score -= 35;
      }
      return score;
    };

    spanishVoices.sort((a, b) => scoreVoice(b) - scoreVoice(a));
    return spanishVoices[0];
  }

  speak(text) {
    if (!('speechSynthesis' in window) || !text?.trim()) {
      return Promise.resolve();
    }

    this.stopSpeaking();

    // Limpiar formato markdown básico para que suene 100% natural al hablar
    const cleanText = text
      .replace(/\[[^\]]+\]/g, '')
      .replace(/[*_`#]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    return new Promise((resolve) => {
      const utter = new SpeechSynthesisUtterance(cleanText);
      const voice = this._pickBestSpanishVoice();
      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang;
      } else {
        utter.lang = this.locale;
      }
      utter.rate = this.rate;
      utter.pitch = this.pitch;

      utter.onstart = () => {
        this.isSpeaking = true;
        this.onSpeakStart(voice?.name || 'Voz del sistema', cleanText);
      };

      utter.onboundary = (ev) => {
        this.onWordBoundary({
          charIndex: ev.charIndex || 0,
          totalChars: cleanText.length,
          energy: 0.75 + Math.random() * 0.25,
        });
      };

      const finish = () => {
        this.isSpeaking = false;
        this.onSpeakEnd();
        resolve();
      };

      utter.onend = finish;
      utter.onerror = finish;

      window.speechSynthesis.speak(utter);
    });
  }

  stopSpeaking() {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (this.isSpeaking) {
      this.isSpeaking = false;
      this.onSpeakEnd();
    }
  }
}
