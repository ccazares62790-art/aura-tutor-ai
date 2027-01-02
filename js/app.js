/**
 * Sofía v4.0 — Presencia Humana Digital Autónoma (Zero-Button UX)
 *
 * Tras un único toque de entrada ("Entrar con Sofía"):
 * - Cero botones en pantalla: Sofía ocupa el 100% del espacio vivo.
 * - Enciende sola su visión (MediaPipe 52 puntos faciales + gestos) y su oído neural (Silero VAD + STT).
 * - Te saluda espontáneamente al verte, te escucha continuamente, se detiene al instante si la interrumpes,
 *   nota tus expresiones de duda/sonrisa/ausencia y mantiene una conversación natural por iniciativa propia.
 */

import { DEFAULT_TUTOR_SETTINGS, REGIONAL_MODISMOS, SUBJECT_PRESETS } from './config.js?v=70';
import { GEMINI_MEXICAN_VOICES } from './mexicanProsody.js?v=43';
import { detectHardwareProfile } from './hardwareDetector.js';
import { HumanBehaviorEngine } from './behaviorEngine.js?v=70';
import { HybridAvatarRenderer } from './hybridRenderer.js?v=71';
import { Audio2ArkEngine } from './audio2ArkEngine.js';
import { NeuralTtsEngine } from './neuralTtsEngine.js?v=61';
import { WhiteboardEngine } from './whiteboardEngine.js';
import { CognitiveAnalyticsEngine } from './cognitiveAnalytics.js';
import { AutonomousVadEngine } from './vadEngine.js';
import { AutonomousLifeDirector } from './autonomousDirector.js?v=60';
import { VisionEngine } from './visionEngine.js?v=50';
import { VoiceEngine } from './voiceEngine.js?v=61';
import { TutorBrain } from './tutorBrain.js?v=60';
import { BIOMECHANICS_PRESETS, MOTION_TRAINING_SLOTS } from './biomechanicsChoreographer.js?v=60';
import {
  VideoStudioEngine,
  saveTrainedMotionClip,
  loadAllTrainedMotionClips,
  deleteTrainedMotionClip,
} from './videoStudioEngine.js?v=60';

const SETTINGS_KEY = 'aura_tutor_settings_v5';

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    const merged = { ...DEFAULT_TUTOR_SETTINGS, showMirror: true, ...saved };
    if (!saved.voiceUpgradedV43) {
      const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
      if (!saved.ttsEngine || saved.ttsEngine === 'browser-prosodic' || (isMobile && saved.ttsEngine === 'local-tts')) {
        merged.ttsEngine = 'auto-natural';
      }
      merged.voiceUpgradedV43 = true;
      saveSettings(merged);
    }
    if (!saved.motionUpgradedV50) {
      if (!saved.visualMode || saved.visualMode === 'living-25d' || saved.visualMode === 'video-lipsync') {
        merged.visualMode = 'auto';
      }
      merged.motionUpgradedV50 = true;
      saveSettings(merged);
    }
    if (!saved.subtitlesOffV61) {
      merged.showSubtitles = false;
      merged.subtitlesOffV61 = true;
      saveSettings(merged);
    }
    if (!saved.cleanMotionV71) {
      merged.visualMode = 'auto';
      merged.cleanMotionV71 = true;
      saveSettings(merged);
    }
    return merged;
  } catch {
    return {
      ...DEFAULT_TUTOR_SETTINGS,
      showMirror: true,
      showSubtitles: false,
      voiceUpgradedV43: true,
      motionUpgradedV50: true,
      subtitlesOffV61: true,
      cleanMotionV71: true,
    };
  }
}

function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {}
}

class AutonomousSofiaApp {
  constructor() {
    this.settings = loadSettings();
    this.hardware = null;
    this.entered = false;
    this.isBusy = false;
    this.isPreparingSpeech = false;
    this._speechSessionId = 0;
    this._lastSpeechEndedAt = 0;
    this._lastSpokenNorm = '';
    this.lastTelemetry = null;
    this._subtitleTimer = null;
    this._rearmTimer = null;

    this.$ = {
      canvas: document.getElementById('avatarCanvas'),
      lamContainer: document.getElementById('lamContainer'),
      neuralVideo: document.getElementById('neuralVideo'),
      entryVeil: document.getElementById('entryVeil'),
      entryTitle: document.getElementById('entryTitle'),
      btnEnterPresence: document.getElementById('btnEnterPresence'),

      presencePulse: document.getElementById('presencePulse'),
      tutorNameDisplay: document.getElementById('tutorNameDisplay'),
      presenceHint: document.getElementById('presenceHint'),
      cinemaSubtitle: document.getElementById('cinemaSubtitle'),
      pipContainer: document.getElementById('pipContainer'),
      studentVideo: document.getElementById('studentVideo'),

      // Cajón discreto (•••)
      btnDrawer: document.getElementById('btnDrawer'),
      boardBadge: document.getElementById('boardBadge'),
      drawerBackdrop: document.getElementById('drawerBackdrop'),
      btnCloseDrawer: document.getElementById('btnCloseDrawer'),
      tabChat: document.getElementById('tabChat'),
      tabBoard: document.getElementById('tabBoard'),
      tabStudio: document.getElementById('tabStudio'),
      tabConfig: document.getElementById('tabConfig'),
      viewChat: document.getElementById('viewChat'),
      viewBoard: document.getElementById('viewBoard'),
      viewStudio: document.getElementById('viewStudio'),
      viewConfig: document.getElementById('viewConfig'),
      engineProgress: document.getElementById('engineProgress'),

      // Estudio Directo Texto → Video Real (1 Clic) + Coreógrafo Biomecánico
      studioPresets: document.getElementById('studioPresets'),
      studioPromptEs: document.getElementById('studioPromptEs'),
      studioDuration: document.getElementById('studioDuration'),
      studioBackend: document.getElementById('studioBackend'),
      studioHfFields: document.getElementById('studioHfFields'),
      inputHfToken: document.getElementById('inputHfToken'),
      studioLocalFields: document.getElementById('studioLocalFields'),
      inputLocalVideoUrl: document.getElementById('inputLocalVideoUrl'),
      studioIncludeAudio: document.getElementById('studioIncludeAudio'),
      btnStudioGenerate: document.getElementById('btnStudioGenerate'),
      btnStudioPreviewPlan: document.getElementById('btnStudioPreviewPlan'),
      btnStudioCopyPrompts: document.getElementById('btnStudioCopyPrompts'),
      btnStudioDownloadColab: document.getElementById('btnStudioDownloadColab'),
      studioStatus: document.getElementById('studioStatus'),
      studioPreviewWrap: document.getElementById('studioPreviewWrap'),
      studioPreviewVideo: document.getElementById('studioPreviewVideo'),
      studioSegmentPills: document.getElementById('studioSegmentPills'),
      studioChoreoBox: document.getElementById('studioChoreoBox'),
      studioTrainSlot: document.getElementById('studioTrainSlot'),
      btnStudioTrain: document.getElementById('btnStudioTrain'),
      btnStudioDownloadClip: document.getElementById('btnStudioDownloadClip'),
      btnStudioImportVideo: document.getElementById('btnStudioImportVideo'),
      inputStudioVideoFile: document.getElementById('inputStudioVideoFile'),
      studioTrainedList: document.getElementById('studioTrainedList'),

      // Analítica silenciosa dentro del cajón
      metricAttention: document.getElementById('metricAttention'),
      metricComprehension: document.getElementById('metricComprehension'),
      metricStrategy: document.getElementById('metricStrategy'),

      // Chat silencioso y foto
      chatMessages: document.getElementById('chatMessages'),
      textForm: document.getElementById('textForm'),
      textInput: document.getElementById('textInput'),
      btnScanPhoto: document.getElementById('btnScanPhoto'),
      inputExercisePhoto: document.getElementById('inputExercisePhoto'),

      // Pizarra
      whiteboardCanvas: document.getElementById('whiteboardCanvas'),
      wbCards: document.getElementById('wbCards'),
      btnWbClear: document.getElementById('btnWbClear'),
      btnWbEraser: document.getElementById('btnWbEraser'),
      btnWbSend: document.getElementById('btnWbSend'),
      wbColorButtons: document.querySelectorAll('[data-wb-color]'),

      // Config
      hwReportBox: document.getElementById('hwReportBox'),
      selectEngine: document.getElementById('selectEngine'),
      geminiFields: document.getElementById('geminiFields'),
      inputGeminiKey: document.getElementById('inputGeminiKey'),
      groqFields: document.getElementById('groqFields'),
      inputGroqKey: document.getElementById('inputGroqKey'),
      webllmFields: document.getElementById('webllmFields'),
      btnLoadWebLLM: document.getElementById('btnLoadWebLLM'),
      ollamaFields: document.getElementById('ollamaFields'),
      inputOllamaUrl: document.getElementById('inputOllamaUrl'),
      inputOllamaModel: document.getElementById('inputOllamaModel'),
      selectTtsEngine: document.getElementById('selectTtsEngine'),
      geminiVoiceFields: document.getElementById('geminiVoiceFields'),
      selectGeminiVoice: document.getElementById('selectGeminiVoice'),
      browserVoiceFields: document.getElementById('browserVoiceFields'),
      selectBrowserVoice: document.getElementById('selectBrowserVoice'),
      btnTestVoice: document.getElementById('btnTestVoice'),
      kokoroFields: document.getElementById('kokoroFields'),
      btnLoadKokoro: document.getElementById('btnLoadKokoro'),
      localTtsFields: document.getElementById('localTtsFields'),
      inputLocalTtsUrl: document.getElementById('inputLocalTtsUrl'),
      selectVisualMode: document.getElementById('selectVisualMode'),
      lamFields: document.getElementById('lamFields'),
      inputLamZip: document.getElementById('inputLamZip'),
      inputOnnxFile: document.getElementById('inputOnnxFile'),
      inputTutorName: document.getElementById('inputTutorName'),
      inputStudentName: document.getElementById('inputStudentName'),
      selectSubject: document.getElementById('selectSubject'),
      selectRegion: document.getElementById('selectRegion'),
      checkAutoSpeak: document.getElementById('checkAutoSpeak'),
      checkShowSubtitles: document.getElementById('checkShowSubtitles'),
      checkShowMirror: document.getElementById('checkShowMirror'),
      btnClearChat: document.getElementById('btnClearChat'),
    };
  }

  async init() {
    this._populateSelects();
    this._syncSettingsUI();

    this.hardware = await detectHardwareProfile();
    this._renderHardwareReport();

    this.behavior = new HumanBehaviorEngine();
    this.analytics = new CognitiveAnalyticsEngine();
    this.audio2Ark = new Audio2ArkEngine({ onStatus: (m) => this._showEngineStatus(m) });
    this.behavior.attachAudioAnalyzer(this.audio2Ark);

    this.neuralTts = new NeuralTtsEngine({
      audio2Ark: this.audio2Ark,
      onStatus: (m) => this._showEngineStatus(m),
    });

    this.whiteboard = new WhiteboardEngine({
      canvasEl: this.$.whiteboardCanvas,
      cardsContainerEl: this.$.wbCards,
      onCardAdded: () => this.$.boardBadge?.classList.remove('hidden'),
    });

    this._studioPlayIdx = 0;
    this.studio = new VideoStudioEngine({
      onProgress: (msg) => this._setStudioStatus(msg),
      onSegmentReady: (_item, allSegments) => this._renderStudioSegments(allSegments),
      onError: (errMsg) => this._setStudioStatus(`⚠️ ${errMsg}`),
    });

    this.renderer = new HybridAvatarRenderer({
      canvas: this.$.canvas,
      lamContainer: this.$.lamContainer,
      neuralVideoEl: this.$.neuralVideo,
      behaviorEngine: this.behavior,
      onModeChange: () => {},
    });

    const initialVisualMode =
      this.settings.visualMode === 'auto'
        ? 'neural-video'
        : this.settings.visualMode;
    await this.renderer.init(initialVisualMode);

    this.brain = new TutorBrain(this.settings, (m) => this._showEngineStatus(m));

    const regionCfg = REGIONAL_MODISMOS[this.settings.region] || REGIONAL_MODISMOS.mexico;
    this.voice = new VoiceEngine({
      onTranscript: (text) => {
        if (!text?.trim()) return;
        // Candado anti-eco: ignorar cualquier captura si Sofía está hablando o recién soltó el altavoz
        if (this.isSpeakingAny() || this.isBusy) return;
        if (this._isAcousticEcho(text)) return;
        this.director.markHumanActivity();
        this.handleUserMessage(text);
      },
      onInterim: (partial) => {
        if (partial && !this.isSpeakingAny()) {
          this._setPresenceState('listening', 'te escucha');
          // Backchanneling humano: micro-asentimiento discreto mientras hablas
          this.behavior.notifyUserSpeakingPulse();
        }
      },
      onListeningChange: (active) => {
        if (active) {
          this._setPresenceState('listening', 'te escucha');
          this.behavior.setState('LISTENING');
        } else if (this.entered && !this.isSpeakingAny() && !this.isBusy) {
          // Mantener oído autónomo continuo tras pausa limpia anti-eco
          this._scheduleAutoListenRearm(850);
        }
      },
      onSpeakStart: (_v, clean) => {
        if (!this.isPreparingSpeech) this._onAnySpeechStart(clean);
      },
      onWordBoundary: (info) => {
        if (info && typeof info === 'object') {
          this.behavior.syncSpeechWord(info.charIndex, info.totalChars);
        }
      },
      onClausePause: (paused) => this.renderer.setClausePaused(paused),
      onSpeakEnd: () => {
        if (!this.isPreparingSpeech) this._onAnySpeechEnd();
      },
      onVoicesLoaded: (voices) => this._populateBrowserVoices(voices),
    });
    this.voice.setConfig({
      locale: regionCfg.locale,
      rate: this.settings.voiceRate,
      pitch: this.settings.voicePitch,
      preferredVoiceName: this.settings.preferredBrowserVoice || '',
    });
    this._populateBrowserVoices(this.voice.getRankedSpanishVoices());

    // Oído neural autónomo Silero VAD para interrupción natural instantánea (barge-in)
    this.vad = new AutonomousVadEngine({
      onSpeechStart: () => {
        if (!this.entered) return;
        this.director.markHumanActivity();
        this.behavior.notifyUserSpeakingPulse();
        if (this.isSpeakingAny()) {
          // Interrupción humana natural: calla al instante cuando empiezas a hablar
          this.stopAllSpeech();
          this.behavior.setState('LISTENING');
          this._setPresenceState('listening', 'te escucha');
        }
        if (!this.voice.isListening && !this.isBusy) {
          this._tryStartListening();
        }
      },
      onSpeechEnd: () => {},
      onStatus: (m) => this._showEngineStatus(m),
    });

    // Visión MediaPipe autónoma
    this.vision = new VisionEngine({
      videoEl: this.$.studentVideo,
      onTelemetry: (t) => this._handleVisionTelemetry(t),
      onGestureEvent: (ev) => this._handleStudentGesture(ev),
      onStatus: () => {},
    });

    // Director Autónomo de Vida Social (cero botones!)
    this.director = new AutonomousLifeDirector({
      getContext: () => ({
        isBusy: this.isBusy,
        isSpeaking: this.isSpeakingAny(),
        userSpeaking: this.vad.userSpeaking,
        region: this.settings.region,
        studentName: this.settings.studentName,
      }),
      onAutonomousState: (st) => {
        if (st === 'WAITING_ALONE') {
          this.behavior.setState('IDLE');
          this._setPresenceState('idle', 'esperándote');
        }
      },
      onProactiveSpeak: async (text, emotion, { interrupt } = {}) => {
        if (!interrupt && (this.isSpeakingAny() || this.isBusy)) return;
        if (interrupt) this.stopAllSpeech();
        await this._speakTutorLine(text, emotion);
      },
    });

    this._bindEvents();
    this._renderHistory();
    this._renderTrainedClipsList();
  }

  /**
   * Único umbral de entrada: desbloquea audio/voz síncronamente (clave en iPhone/iOS),
   * cámara, oído autónomo y saludo vivo sin botones
   */
  async enterLivingPresence() {
    if (this.entered) return;
    this.entered = true;

    const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);

    // 1. DESBLOQUEO SÍNCRONO DE AUDIO Y VOZ DENTRO DEL TOQUE DEL USUARIO (crítico en iOS Safari/Chrome!)
    this.voice.unlockAudio();
    this.neuralTts.unlockAudio();
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        const ctx = new AC();
        ctx.resume().catch(() => {});
      }
    } catch (_) {}

    // Desvanecer velo de entrada inmediatamente
    this.$.entryVeil?.classList.add('fade-out');
    setTimeout(() => this.$.entryVeil?.classList.add('hidden'), 550);

    // Garantizar reproducción de video real en iOS/Android (si el usuario activa modo Video Real)
    this.renderer.ensureVideoPlayback();

    this._setPresenceState('listening', 'presente');

    // 2. Activar visión autónoma (MediaPipe) sin ningún botón
    if (this.settings.showMirror) {
      this.$.pipContainer?.classList.remove('hidden');
    }
    this.vision.start().catch(() => {
      this.$.pipContainer?.classList.add('hidden');
    });

    // 3. En PC/Android activar Silero VAD (barge-in neural); en iOS evitar conflicto de doble micrófono
    //    que enmudece el altavoz de speechSynthesis y bloquea SpeechRecognition!
    if (!isIOS) {
      this.vad.start().catch(() => {});
    }

    // 4. Arrancar Director Autónomo, saludar con la mano (poseWelcomeWave) y hablar EN VOZ ALTA
    this.director.start();
    this.director.hasGreetedInitial = true;
    this.director.lastProactiveAt = Date.now();
    this.isPreparingSpeech = true;
    this.renderer.triggerWelcomeWave();
    const region = REGIONAL_MODISMOS[this.settings.region] || REGIONAL_MODISMOS.mexico;
    const hello = this.settings.studentName
      ? `¡Hola, ${this.settings.studentName}! Qué gusto verte por acá. ¿De qué te gustaría que platiquemos hoy?`
      : region.greeting;

    setTimeout(() => {
      this._speakTutorLine(hello, 'warm');
    }, 320);
  }

  _tryStartListening() {
    if (!this.entered || this.isSpeakingAny() || this.isBusy || this.voice.isListening) return;
    if (!this.voice.isRecognitionSupported()) return;
    try {
      this.voice.startListening(false);
    } catch (_) {}
  }

  _scheduleAutoListenRearm(delayMs = 550) {
    clearTimeout(this._rearmTimer);
    this._rearmTimer = setTimeout(() => {
      if (this.entered && !this.isSpeakingAny() && !this.isBusy && !this.voice.isListening) {
        this._tryStartListening();
      }
    }, delayMs);
  }

  isSpeakingAny() {
    return Boolean(this.isPreparingSpeech || this.voice.isSpeaking || this.neuralTts.isPlaying);
  }

  stopAllSpeech() {
    this._speechSessionId++;
    this.isPreparingSpeech = false;
    clearTimeout(this._rearmTimer);
    this.neuralTts.stop();
    this.voice.stopSpeaking();
  }

  _isAcousticEcho(transcript) {
    const sinceEnd = performance.now() - this._lastSpeechEndedAt;
    if (sinceEnd < 1100) return true;
    if (sinceEnd < 3200 && this._lastSpokenNorm) {
      const norm = transcript.toLowerCase().replace(/[^a-záéíóúñü0-9\s]/gi, ' ').replace(/\s+/g, ' ').trim();
      if (norm.length >= 4 && this._lastSpokenNorm.includes(norm)) return true;
      const words = norm.split(' ').filter((w) => w.length > 3);
      if (words.length >= 2) {
        const hits = words.filter((w) => this._lastSpokenNorm.includes(w)).length;
        if (hits / words.length >= 0.65) return true;
      }
    }
    return false;
  }

  _onAnySpeechStart(spokenText) {
    clearTimeout(this._rearmTimer);
    this.voice.stopListening();
    this.behavior.prepareSpeech(spokenText, this.settings.voiceRate);
    this.behavior.startSpeech();
    this._setPresenceState('speaking', '');
  }

  _onAnySpeechEnd() {
    this._lastSpeechEndedAt = performance.now();
    this.renderer.setClausePaused(false);
    this.behavior.stopSpeech();
    this._setPresenceState('listening', 'te escucha');
    this.director.markHumanActivity();
    if (!this.isPreparingSpeech && !this.isBusy) {
      this._scheduleAutoListenRearm(950);
    }
  }

  async speakUnified(text) {
    if (!this.settings.autoSpeak || !text?.trim()) {
      this._scheduleAutoListenRearm(700);
      return;
    }

    // CANDADO ÚNICO EXCLUSIVO DE VOZ: impide terminantemente que se crucen dos voces
    const mySession = ++this._speechSessionId;
    this.isPreparingSpeech = true;
    clearTimeout(this._rearmTimer);
    this.voice.stopListening();
    this.neuralTts.stop();
    this.voice.stopSpeaking();
    this._lastSpokenNorm = text
      .toLowerCase()
      .replace(/[^a-záéíóúñü0-9\s]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    try {
      const ttsMode = this.settings.ttsEngine || 'auto-natural';
      const hasGeminiKey = Boolean((this.settings.geminiApiKey || '').trim());

      // 1. Voz Humana Nativa Gemini México (si está en auto-natural con clave o seleccionada explícitamente)
      const shouldTryGemini = (ttsMode === 'auto-natural' && hasGeminiKey) || ttsMode === 'gemini-tts';
      if (shouldTryGemini && hasGeminiKey) {
        try {
          const ok = await this.neuralTts.speak(text, {
            mode: 'gemini-tts',
            geminiApiKey: this.settings.geminiApiKey.trim(),
            geminiVoice: this.settings.geminiVoice || 'Aoede',
            region: this.settings.region || 'mexico',
            onStart: (_n, clean) => {
              if (mySession !== this._speechSessionId) {
                this.neuralTts.stop();
                return;
              }
              this.isPreparingSpeech = false;
              this._onAnySpeechStart(clean);
            },
            onEnd: () => {
              if (mySession === this._speechSessionId) this._onAnySpeechEnd();
            },
          });
          if (mySession !== this._speechSessionId) return;
          if (ok) return;
        } catch (err) {
          console.warn('[App] Fallback suave desde Gemini TTS a voz del dispositivo:', err);
        }
      }

      if (mySession !== this._speechSessionId) return;

      // 2. Kokoro-82M o TTS Local
      if (ttsMode === 'kokoro-web' || ttsMode === 'local-tts') {
        try {
          const ok = await this.neuralTts.speak(text, {
            mode: ttsMode,
            voiceId: this.settings.kokoroVoice || 'ef_dora',
            localUrl: this.settings.localTtsUrl,
            onStart: (_n, clean) => {
              if (mySession !== this._speechSessionId) {
                this.neuralTts.stop();
                return;
              }
              this.isPreparingSpeech = false;
              this._onAnySpeechStart(clean);
            },
            onEnd: () => {
              if (mySession === this._speechSessionId) this._onAnySpeechEnd();
            },
          });
          if (mySession !== this._speechSessionId) return;
          if (ok) return;
        } catch (_) {}
      }

      if (mySession !== this._speechSessionId) return;

      // 3. Voz Natural del dispositivo (garantizando silencio total previo de audio neuronal)
      this.neuralTts.stop();
      this.isPreparingSpeech = false;
      await this.voice.speak(text);
    } finally {
      if (mySession === this._speechSessionId) {
        this.isPreparingSpeech = false;
      }
    }
  }

  _handleVisionTelemetry(t) {
    this.lastTelemetry = t;
    this.analytics.ingestVision(t);
    this.director.ingestPresence(t);
    this._renderAnalyticsMini();

    // Alimentar al Motor de Kinesia Social Recíproca (seguimiento ocular, zona muerta, espejo sutil)
    this.behavior.ingestVision(t);

    if (t.faceDetected && !this.isSpeakingAny() && !this.isBusy) {
      if (t.emotion === 'happy') this.behavior.setEmotion('warm');
      else if (t.emotion === 'confused') this.behavior.setEmotion('empathy');
      else this.behavior.setEmotion(this.voice.isListening ? 'listening' : 'warm');
    }
  }

  _handleStudentGesture(ev) {
    this.analytics.ingestGesture(ev.type);
    this._renderAnalyticsMini();
    // Reacción no verbal orgánica con latencia humana (380–650 ms)
    this.behavior.ingestUserGesture(ev.type);
    this.director.ingestGesture(ev);
  }

  async _speakTutorLine(text, emotion = 'warm') {
    this._appendMessage('assistant', text);
    this.behavior.setEmotion(emotion);
    this._showCinemaSubtitle(text, Math.max(4500, text.length * 70));
    await this.speakUnified(text);
  }

  async handleUserMessage(text, imageAttachment = null) {
    if (this.isBusy || (!text?.trim() && !imageAttachment)) return;
    this.isBusy = true;
    this.stopAllSpeech();
    this.voice.stopListening();
    this.director.markHumanActivity();

    this._appendMessage('user', text, imageAttachment?.dataUrl || null);
    this.analytics.ingestUserText(text);
    this._renderAnalyticsMini();

    this.behavior.setState('THINKING');
    this.behavior.setEmotion('curious');
    this.behavior.triggerNod(0.45);
    this._setPresenceState('thinking', 'pensando...');

    const nonVerbal = this.lastTelemetry?.summaryForAI || '';
    const analyticsCtx = this.analytics.buildAnalyticsContextForAI();

    try {
      const [reply] = await Promise.all([
        this.brain.ask(text, nonVerbal, analyticsCtx, imageAttachment),
        new Promise((r) => setTimeout(r, 340)),
      ]);

      if (this.brain.settings.studentName && this.brain.settings.studentName !== this.settings.studentName) {
        this.settings.studentName = this.brain.settings.studentName;
        saveSettings(this.settings);
        this._syncSettingsUI();
      }

      const { cleanText } = this.whiteboard.extractAndRenderCards(reply.text);
      this._appendMessage('assistant', cleanText);
      this.behavior.setEmotion(reply.emotion);
      this._showCinemaSubtitle(cleanText, Math.max(5000, cleanText.length * 72));

      await this.speakUnified(cleanText);
    } finally {
      this.isBusy = false;
    }
  }

  _setPresenceState(mode, hintText) {
    const dot = this.$.presencePulse;
    if (dot) {
      dot.className = `presence-dot ${mode}`;
    }
    if (this.$.presenceHint) {
      this.$.presenceHint.textContent = hintText || '';
    }
  }

  _showCinemaSubtitle(text, holdMs = 4500) {
    const el = this.$.cinemaSubtitle;
    if (!el) return;
    if (!this.settings.showSubtitles) {
      el.textContent = '';
      el.classList.remove('visible');
      return;
    }
    el.textContent = text;
    el.classList.add('visible');
    clearTimeout(this._subtitleTimer);
    this._subtitleTimer = setTimeout(() => {
      if (!this.isSpeakingAny()) {
        el.classList.remove('visible');
      }
    }, holdMs);
  }

  _renderAnalyticsMini() {
    const s = this.analytics.getSnapshot();
    if (this.$.metricAttention) this.$.metricAttention.textContent = `${s.attention}%`;
    if (this.$.metricComprehension) this.$.metricComprehension.textContent = `${s.comprehension}%`;
    if (this.$.metricStrategy) this.$.metricStrategy.textContent = s.strategy.label;
  }

  _renderHardwareReport() {
    if (!this.hardware || !this.$.hwReportBox) return;
    const hw = this.hardware;
    this.$.hwReportBox.innerHTML = `
      <strong>Hardware:</strong> <code>${hw.gpuName}</code><br/>
      WebGL2 ${hw.hasWebGL2 ? '✅' : '❌'} · WebGPU ${hw.hasWebGPU ? '✅' : '⚠️'} · CPU ${hw.cores} hilos
    `;
  }

  _populateSelects() {
    if (this.$.selectSubject) {
      this.$.selectSubject.innerHTML = Object.values(SUBJECT_PRESETS)
        .map((s) => `<option value="${s.id}">${s.label}</option>`)
        .join('');
    }
    if (this.$.selectRegion) {
      this.$.selectRegion.innerHTML = Object.values(REGIONAL_MODISMOS)
        .map((r) => `<option value="${r.id}">${r.label}</option>`)
        .join('');
    }
    if (this.$.selectGeminiVoice) {
      this.$.selectGeminiVoice.innerHTML = GEMINI_MEXICAN_VOICES
        .map((v) => `<option value="${v.id}">${v.label}</option>`)
        .join('');
    }
    if (this.$.studioTrainSlot) {
      this.$.studioTrainSlot.innerHTML = MOTION_TRAINING_SLOTS
        .map((s) => `<option value="${s.id}">${s.label}</option>`)
        .join('');
    }
    if (this.$.studioPresets) {
      this.$.studioPresets.innerHTML = BIOMECHANICS_PRESETS
        .map((p) => `<button type="button" class="studio-preset-pill" data-preset-id="${p.id}">${p.label}</button>`)
        .join('');
      if (this.$.studioPromptEs && !this.$.studioPromptEs.value.trim()) {
        this.$.studioPromptEs.value = BIOMECHANICS_PRESETS[0].promptEs;
      }
    }
  }

  _populateBrowserVoices(voices) {
    const sel = this.$.selectBrowserVoice;
    if (!sel) return;
    const current = this.settings.preferredBrowserVoice || '';
    const opts = ['<option value="">Automática (Mejor voz mexicana disponible)</option>'];
    for (const v of voices || []) {
      const star = /dalia|paulina|natural|enhanced|premium|siri/i.test(v.name) ? '⭐ ' : '';
      opts.push(`<option value="${v.name.replace(/"/g, '&quot;')}">${star}${v.name} (${v.lang})</option>`);
    }
    sel.innerHTML = opts.join('');
    sel.value = current;
  }

  _syncSettingsUI() {
    const setVal = (el, val) => { if (el) el.value = val; };
    const setChk = (el, val) => { if (el) el.checked = Boolean(val); };
    const toggle = (el, hidden) => { if (el) el.classList.toggle('hidden', Boolean(hidden)); };

    if (this.$.tutorNameDisplay) this.$.tutorNameDisplay.textContent = this.settings.tutorName;
    if (this.$.entryTitle) this.$.entryTitle.textContent = this.settings.tutorName;
    setVal(this.$.inputTutorName, this.settings.tutorName);
    setVal(this.$.inputStudentName, this.settings.studentName || '');
    setVal(this.$.selectSubject, this.settings.subject);
    setVal(this.$.selectRegion, this.settings.region);
    setVal(this.$.selectVisualMode, this.settings.visualMode);
    setVal(this.$.selectTtsEngine, this.settings.ttsEngine || 'auto-natural');
    setVal(this.$.selectGeminiVoice, this.settings.geminiVoice || 'Aoede');
    setVal(this.$.selectBrowserVoice, this.settings.preferredBrowserVoice || '');
    setVal(this.$.inputLocalTtsUrl, this.settings.localTtsUrl || 'http://localhost:8880/v1/audio/speech');
    setVal(this.$.selectEngine, this.settings.aiEngine);
    setVal(this.$.inputGeminiKey, this.settings.geminiApiKey || '');
    setVal(this.$.inputGroqKey, this.settings.groqApiKey || '');
    setVal(this.$.inputOllamaUrl, this.settings.ollamaUrl);
    setVal(this.$.inputOllamaModel, this.settings.ollamaModel);
    setVal(this.$.inputHfToken, this.settings.hfToken || '');
    setVal(this.$.inputLocalVideoUrl, this.settings.localVideoUrl || 'http://localhost:8188/sofia/generate');
    setChk(this.$.checkAutoSpeak, this.settings.autoSpeak);
    setChk(this.$.checkShowSubtitles, Boolean(this.settings.showSubtitles));
    setChk(this.$.checkShowMirror, this.settings.showMirror !== false);

    if (!this.settings.showSubtitles && this.$.cinemaSubtitle) {
      this.$.cinemaSubtitle.textContent = '';
      this.$.cinemaSubtitle.classList.remove('visible');
    }

    if (this.$.pipContainer && this.entered) {
      this.$.pipContainer.classList.toggle('collapsed', this.settings.showMirror === false);
    }

    const tts = this.settings.ttsEngine || 'auto-natural';
    toggle(this.$.geminiVoiceFields, tts !== 'auto-natural' && tts !== 'gemini-tts');
    toggle(this.$.browserVoiceFields, tts !== 'auto-natural' && tts !== 'browser-prosodic');
    toggle(this.$.kokoroFields, tts !== 'kokoro-web');
    toggle(this.$.localTtsFields, tts !== 'local-tts');
    toggle(this.$.geminiFields, this.settings.aiEngine !== 'gemini-free');
    toggle(this.$.groqFields, this.settings.aiEngine !== 'groq-free');
    toggle(this.$.ollamaFields, this.settings.aiEngine !== 'ollama');
    toggle(this.$.webllmFields, this.settings.aiEngine !== 'webllm');
    toggle(this.$.lamFields, this.settings.visualMode !== 'lam-3dgs');
  }

  _switchDrawerTab(tab) {
    const map = {
      chat: this.$.viewChat,
      board: this.$.viewBoard,
      studio: this.$.viewStudio,
      config: this.$.viewConfig,
    };
    const btns = {
      chat: this.$.tabChat,
      board: this.$.tabBoard,
      studio: this.$.tabStudio,
      config: this.$.tabConfig,
    };
    for (const k of Object.keys(map)) {
      map[k]?.classList.toggle('hidden', k !== tab);
      btns[k]?.classList.toggle('active', k === tab);
    }
    if (tab === 'board') {
      this.$.boardBadge?.classList.add('hidden');
      setTimeout(() => this.whiteboard.resize(), 40);
    } else if (tab === 'studio') {
      this._renderTrainedClipsList();
    }
  }

  _bindEvents() {
    const on = (el, ev, fn) => { if (el) el.addEventListener(ev, fn); };

    // Único botón de entrada natural
    on(this.$.btnEnterPresence, 'click', () => this.enterLivingPresence());

    // Tocar suavemente en cualquier parte del escenario reactiva el oído si iOS lo pausó por silencio,
    // o interrumpe a Sofía con naturalidad (cero botones en pantalla)
    on(document.querySelector('.presence-viewport'), 'click', (e) => {
      if (!this.entered) return;
      if (e.target.closest('button, .mini-mirror, .entry-veil')) return;
      this.director.markHumanActivity();
      if (this.isSpeakingAny()) {
        this.stopAllSpeech();
        this.behavior.setState('LISTENING');
        this._setPresenceState('listening', 'te escucha');
        this._tryStartListening();
      } else if (!this.voice.isListening && !this.isBusy) {
        this._tryStartListening();
      }
    });

    // Tocar el diminuto reflejo de cámara lo oculta suavemente sin apagar la visión
    on(this.$.pipContainer, 'click', () => {
      this.settings.showMirror = !this.settings.showMirror;
      saveSettings(this.settings);
      this._syncSettingsUI();
    });

    // Cajón oculto (•••)
    on(this.$.btnDrawer, 'click', () => {
      this.$.drawerBackdrop?.classList.remove('hidden');
      this.$.boardBadge?.classList.add('hidden');
    });
    on(this.$.btnCloseDrawer, 'click', () => this.$.drawerBackdrop?.classList.add('hidden'));
    on(this.$.drawerBackdrop, 'click', (e) => {
      if (e.target === this.$.drawerBackdrop) this.$.drawerBackdrop.classList.add('hidden');
    });

    on(this.$.tabChat, 'click', () => this._switchDrawerTab('chat'));
    on(this.$.tabBoard, 'click', () => this._switchDrawerTab('board'));
    on(this.$.tabStudio, 'click', () => this._switchDrawerTab('studio'));
    on(this.$.tabConfig, 'click', () => this._switchDrawerTab('config'));

    // Pizarra táctil
    this.$.wbColorButtons?.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.$.wbColorButtons.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.$.btnWbEraser?.classList.remove('active');
        this.whiteboard.setColor(btn.dataset.wbColor);
      });
    });
    on(this.$.btnWbEraser, 'click', () => {
      const next = !this.$.btnWbEraser.classList.contains('active');
      this.$.btnWbEraser.classList.toggle('active', next);
      this.whiteboard.setEraser(next);
    });
    on(this.$.btnWbClear, 'click', () => this.whiteboard.clearCanvas());
    on(this.$.btnWbSend, 'click', async () => {
      const img = this.whiteboard.exportCanvasBase64();
      if (!img) return;
      this.$.drawerBackdrop?.classList.add('hidden');
      await this.handleUserMessage('Revisa lo que acabo de dibujar en la pizarra y explícame.', img);
    });

    // Foto de cuaderno y escritura silenciosa
    on(this.$.btnScanPhoto, 'click', () => this.$.inputExercisePhoto?.click());
    on(this.$.inputExercisePhoto, 'change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = '';
      const img = await this._readImageFileCompressed(file);
      if (img) {
        this.$.drawerBackdrop?.classList.add('hidden');
        await this.handleUserMessage('Analiza esta foto de mi ejercicio o cuaderno y ayúdame paso a paso.', img);
      }
    });

    on(this.$.textForm, 'submit', (e) => {
      e.preventDefault();
      const val = this.$.textInput?.value.trim();
      if (!val) return;
      this.$.textInput.value = '';
      this.$.drawerBackdrop?.classList.add('hidden');
      this.handleUserMessage(val);
    });

    const applySettings = async () => {
      const prevVisual = this.settings.visualMode;
      this.settings.tutorName = this.$.inputTutorName?.value.trim() || 'Sofía';
      this.settings.studentName = this.$.inputStudentName?.value.trim() || '';
      this.settings.subject = this.$.selectSubject?.value || 'general';
      this.settings.region = this.$.selectRegion?.value || 'mexico';
      this.settings.visualMode = this.$.selectVisualMode?.value || 'auto';
      this.settings.ttsEngine = this.$.selectTtsEngine?.value || 'auto-natural';
      this.settings.geminiVoice = this.$.selectGeminiVoice?.value || 'Aoede';
      this.settings.preferredBrowserVoice = this.$.selectBrowserVoice?.value || '';
      this.settings.localTtsUrl = this.$.inputLocalTtsUrl?.value.trim() || 'http://localhost:8880/v1/audio/speech';
      this.settings.aiEngine = this.$.selectEngine?.value || 'smart-offline';
      this.settings.geminiApiKey = this.$.inputGeminiKey?.value.trim() || '';
      this.settings.groqApiKey = this.$.inputGroqKey?.value.trim() || '';
      this.settings.ollamaUrl = this.$.inputOllamaUrl?.value.trim() || 'http://localhost:11434';
      this.settings.ollamaModel = this.$.inputOllamaModel?.value.trim() || 'qwen2.5:3b';
      this.settings.autoSpeak = this.$.checkAutoSpeak?.checked !== false;
      this.settings.showSubtitles = Boolean(this.$.checkShowSubtitles?.checked);
      this.settings.showMirror = this.$.checkShowMirror?.checked !== false;

      saveSettings(this.settings);
      this.brain.updateSettings(this.settings);
      const regionCfg = REGIONAL_MODISMOS[this.settings.region] || REGIONAL_MODISMOS.mexico;
      this.voice.setConfig({
        locale: regionCfg.locale,
        preferredVoiceName: this.settings.preferredBrowserVoice || '',
      });
      this._syncSettingsUI();

      if (prevVisual !== this.settings.visualMode) {
        if (this.settings.visualMode === 'lam-3dgs') {
          await this.renderer.enableLam3DGS('./assets/tutor/tutor_3dgs.zip');
        } else if (this.settings.visualMode === 'living-studio') {
          this.renderer.setMode('living-studio');
        } else {
          this.renderer.setMode('neural-video');
        }
      }
    };

    [
      this.$.inputTutorName, this.$.inputStudentName, this.$.selectSubject, this.$.selectRegion,
      this.$.selectVisualMode, this.$.selectTtsEngine, this.$.selectGeminiVoice, this.$.selectBrowserVoice,
      this.$.inputLocalTtsUrl, this.$.selectEngine,
      this.$.inputGeminiKey, this.$.inputGroqKey, this.$.inputOllamaUrl, this.$.inputOllamaModel,
      this.$.checkAutoSpeak, this.$.checkShowSubtitles, this.$.checkShowMirror,
    ].forEach((el) => on(el, 'change', applySettings));

    on(this.$.btnTestVoice, 'click', async () => {
      await applySettings();
      this.voice.unlockAudio();
      this.neuralTts.unlockAudio();
      this._showEngineStatus('Probando voz en español de México...');
      try {
        await this.speakUnified(
          '¡Hola! Qué gusto platicar contigo. Así suena mi voz en español de México, natural y sin prisas. ¿Te sientes cómodo con este tono?'
        );
      } finally {
        setTimeout(() => this._showEngineStatus(''), 2200);
      }
    });

    on(this.$.btnLoadKokoro, 'click', async () => {
      this.$.btnLoadKokoro.disabled = true;
      await this.neuralTts.initKokoro();
      this.$.btnLoadKokoro.disabled = false;
    });

    on(this.$.btnLoadWebLLM, 'click', async () => {
      this.$.btnLoadWebLLM.disabled = true;
      try { await this.brain.initWebLLM(); } finally { this.$.btnLoadWebLLM.disabled = false; }
    });

    on(this.$.inputLamZip, 'change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const ok = await this.renderer.enableLam3DGS(URL.createObjectURL(file));
      if (ok) this.$.drawerBackdrop?.classList.add('hidden');
    });

    on(this.$.inputOnnxFile, 'change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const buf = await file.arrayBuffer();
      await this.audio2Ark.loadOnnxModel(new Uint8Array(buf), file.name);
    });

    on(this.$.btnClearChat, 'click', () => {
      this.brain.clearHistory();
      this.analytics.resetSession();
      this.whiteboard.clearCards();
      if (this.$.chatMessages) this.$.chatMessages.innerHTML = '';
    });

    // === Estudio Directo "Texto → Video Real (1 Clic)" + Coreógrafo Biomecánico ===
    on(this.$.studioPresets, 'click', (e) => {
      const btn = e.target.closest('[data-preset-id]');
      if (!btn) return;
      const preset = BIOMECHANICS_PRESETS.find((p) => p.id === btn.dataset.presetId);
      if (!preset) return;
      this.$.studioPresets.querySelectorAll('.studio-preset-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      if (this.$.studioPromptEs) this.$.studioPromptEs.value = preset.promptEs;
      if (this.$.studioDuration) this.$.studioDuration.value = String(preset.duration);
      if (this.$.studioTrainSlot) this.$.studioTrainSlot.value = preset.slot;
    });

    const syncStudioBackendFields = () => {
      const b = this.$.studioBackend?.value || 'hf-ltx';
      this.$.studioHfFields?.classList.toggle('hidden', b !== 'hf-ltx');
      this.$.studioLocalFields?.classList.toggle('hidden', b !== 'local-bridge');
    };
    on(this.$.studioBackend, 'change', syncStudioBackendFields);
    syncStudioBackendFields();

    const saveStudioTokens = () => {
      this.settings.hfToken = this.$.inputHfToken?.value.trim() || '';
      this.settings.localVideoUrl = this.$.inputLocalVideoUrl?.value.trim() || 'http://localhost:8188/sofia/generate';
      saveSettings(this.settings);
    };
    on(this.$.inputHfToken, 'change', saveStudioTokens);
    on(this.$.inputLocalVideoUrl, 'change', saveStudioTokens);

    on(this.$.btnStudioPreviewPlan, 'click', async () => {
      const textEs = this.$.studioPromptEs?.value.trim();
      if (!textEs) {
        this._setStudioStatus('Escribe primero en español el movimiento que deseas coreografiar.');
        return;
      }
      saveStudioTokens();
      const plan = await this.studio.previewChoreography(textEs, {
        duration: Number(this.$.studioDuration?.value || 5),
        backend: this.$.studioBackend?.value || 'hf-ltx',
        includeAudio: this.$.studioIncludeAudio?.checked !== false,
        settings: this.settings,
      });
      this._renderStudioChoreography(plan);
    });

    on(this.$.btnStudioGenerate, 'click', async () => {
      const textEs = this.$.studioPromptEs?.value.trim();
      if (!textEs) {
        this._setStudioStatus('Escribe primero en español el movimiento o escena.');
        return;
      }
      saveStudioTokens();
      if (this.studio.isGenerating) {
        this.studio.cancel();
        return;
      }
      const btn = this.$.btnStudioGenerate;
      if (btn) btn.textContent = '⏹️ Detener generación';
      try {
        const res = await this.studio.generateOneClick(textEs, {
          duration: Number(this.$.studioDuration?.value || 5),
          backend: this.$.studioBackend?.value || 'hf-ltx',
          includeAudio: this.$.studioIncludeAudio?.checked !== false,
          hfToken: this.settings.hfToken,
          localBridgeUrl: this.settings.localVideoUrl,
          settings: this.settings,
        });
        if (res?.plan) this._renderStudioChoreography(res.plan);
      } catch (err) {
        if (this.studio.lastChoreography) {
          this._renderStudioChoreography(this.studio.lastChoreography);
        }
      } finally {
        if (btn) btn.textContent = '🎬 Generar Video Real (1 Clic)';
      }
    });

    on(this.$.btnStudioCopyPrompts, 'click', async () => {
      const textEs = this.$.studioPromptEs?.value.trim();
      if (!textEs) return;
      const plan = this.studio.lastChoreography?.sourceEs === textEs
        ? this.studio.lastChoreography
        : await this.studio.previewChoreography(textEs, {
            duration: Number(this.$.studioDuration?.value || 5),
            backend: this.$.studioBackend?.value || 'hf-ltx',
            includeAudio: this.$.studioIncludeAudio?.checked !== false,
            settings: this.settings,
          });
      this._renderStudioChoreography(plan);
      const bundle = plan.segments
        .map((s) => `=== TOMA ${s.index}/${s.total} (${s.durationSec}s) ===\n${s.promptEn}\n\nNEGATIVE: ${s.negativePrompt}\nAUDIO: ${s.audioDesign}`)
        .join('\n\n');
      try {
        await navigator.clipboard.writeText(bundle);
        this._setStudioStatus('✅ Dirección biomecánica copiada al portapapeles.');
      } catch {
        this._setStudioStatus('Coreografía desplegada abajo lista para copiar.');
      }
    });

    on(this.$.btnStudioDownloadColab, 'click', async () => {
      const textEs = this.$.studioPromptEs?.value.trim();
      if (!textEs) {
        this._setStudioStatus('Escribe tu descripción en español antes de exportar el script Colab T4.');
        return;
      }
      const plan = await this.studio.previewChoreography(textEs, {
        duration: Number(this.$.studioDuration?.value || 5),
        backend: 'hf-ltx',
        includeAudio: this.$.studioIncludeAudio?.checked !== false,
        settings: this.settings,
      });
      this._renderStudioChoreography(plan);
      const pyCode = this.studio.buildColabChainedScript(plan);
      const blob = new Blob([pyCode], { type: 'text/x-python;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `sofia_estudio_biomecanica_${plan.totalDuration}s.py`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
      this._setStudioStatus(`✅ Descargado script Colab T4 ($0) para ${plan.totalDuration}s encadenados fotograma-a-fotograma.`);
    });

    // Reproducción continua automática entre segmentos encadenados (30s / 45s / 60s sin cortes)
    on(this.$.studioPreviewVideo, 'ended', () => {
      const segs = this.studio.lastSegments;
      if (!segs || segs.length <= 1) return;
      this._studioPlayIdx = (this._studioPlayIdx + 1) % segs.length;
      this._playStudioSegmentAt(this._studioPlayIdx);
    });

    on(this.$.btnStudioTrain, 'click', async () => {
      const seg = this.studio.lastSegments[this._studioPlayIdx] || this.studio.lastSegments[0];
      if (!seg?.blob) {
        this._setStudioStatus('Genera un video primero o usa "📥 Importar Video" para entrenar a Sofía.');
        return;
      }
      const slot = this.$.studioTrainSlot?.value || 'idle_calm';
      await saveTrainedMotionClip(slot, seg.blob, {
        label: MOTION_TRAINING_SLOTS.find((s) => s.id === slot)?.label || slot,
        promptEs: this.$.studioPromptEs?.value.trim() || '',
      });
      this.renderer.registerTrainedClip(slot, seg.blob);
      this.settings.visualMode = 'neural-video';
      saveSettings(this.settings);
      this.renderer.setMode('neural-video');
      this._syncSettingsUI();
      await this._renderTrainedClipsList();
      this._setStudioStatus(`✨ ¡Sofía aprendió este movimiento en "${slot}"! Activado en su Grafo Vivo.`);
    });

    on(this.$.btnStudioDownloadClip, 'click', () => {
      const seg = this.studio.lastSegments[this._studioPlayIdx] || this.studio.lastSegments[0];
      if (!seg?.blob) {
        this._setStudioStatus('Aún no hay un video generado para descargar.');
        return;
      }
      const slot = this.$.studioTrainSlot?.value || 'sofia_clip';
      const a = document.createElement('a');
      a.href = seg.url;
      a.download = `${slot}.mp4`;
      a.click();
    });

    on(this.$.btnStudioImportVideo, 'click', () => this.$.inputStudioVideoFile?.click());
    on(this.$.inputStudioVideoFile, 'change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = '';
      const slot = this.$.studioTrainSlot?.value || 'idle_calm';
      await saveTrainedMotionClip(slot, file, {
        label: MOTION_TRAINING_SLOTS.find((s) => s.id === slot)?.label || slot,
        promptEs: file.name,
      });
      this.renderer.registerTrainedClip(slot, file);
      this.settings.visualMode = 'neural-video';
      saveSettings(this.settings);
      this.renderer.setMode('neural-video');
      this._syncSettingsUI();
      await this._renderTrainedClipsList();
      this._setStudioStatus(`✅ Video "${file.name}" entrenado en "${slot}" y activado en Sofía.`);
    });
  }

  _setStudioStatus(msg) {
    if (!this.$.studioStatus) return;
    this.$.studioStatus.textContent = msg;
    this.$.studioStatus.classList.toggle('hidden', !msg);
  }

  _renderStudioChoreography(plan) {
    const box = this.$.studioChoreoBox;
    if (!box || !plan) return;
    box.classList.remove('hidden');
    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const header = `<div style="color:#6be6c1;font-weight:600;">${
      plan.segmentCount === 1
        ? `🎯 Toma única (${plan.totalDuration}s) · Realidad Biomecánica Estricta`
        : `🔗 Secuencia Encadenada (${plan.totalDuration}s = ${plan.segmentCount} tomas fotograma-a-fotograma sin cortes)`
    }</div>`;
    const cards = plan.segments
      .map(
        (s) => `
      <div class="studio-seg-card">
        <h5>Toma ${s.index}/${s.total} (${s.durationSec}s) — ${esc(s.physicsChecklist.continuity)}</h5>
        <p><strong>Física:</strong> ${esc(s.physicsChecklist.weightTransfer)} · ${esc(s.physicsChecklist.handsAndGrip)}</p>
        <p><strong>Audio real:</strong> ${esc(s.audioDesign)}</p>
        <code>${esc(s.promptEn)}</code>
      </div>`
      )
      .join('');
    box.innerHTML = header + cards;
  }

  _renderStudioSegments(segments) {
    if (!segments?.length) return;
    this.$.studioPreviewWrap?.classList.remove('hidden');
    if (this.$.studioSegmentPills) {
      this.$.studioSegmentPills.innerHTML = segments
        .map(
          (s, idx) =>
            `<button type="button" class="mini-btn${idx === this._studioPlayIdx ? ' active' : ''}" data-seg-idx="${idx}">Toma ${s.index} (${s.durationSec}s)</button>`
        )
        .join('');
      this.$.studioSegmentPills.querySelectorAll('[data-seg-idx]').forEach((b) => {
        b.addEventListener('click', () => this._playStudioSegmentAt(Number(b.dataset.segIdx)));
      });
    }
    if (segments.length === 1) {
      this._playStudioSegmentAt(0);
    }
  }

  _playStudioSegmentAt(idx) {
    const seg = this.studio.lastSegments[idx];
    if (!seg || !this.$.studioPreviewVideo) return;
    this._studioPlayIdx = idx;
    this.$.studioPreviewVideo.src = seg.url;
    this.$.studioPreviewVideo.play().catch(() => {});
    this.$.studioSegmentPills?.querySelectorAll('[data-seg-idx]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.segIdx) === idx);
    });
  }

  async _renderTrainedClipsList() {
    const listEl = this.$.studioTrainedList;
    if (!listEl) return;
    const clips = await loadAllTrainedMotionClips();
    if (!clips.length) {
      listEl.innerHTML = '<div class="wb-empty">Aún no has entrenado clips propios. Genera uno arriba o importa un MP4 para asignarlo al cuerpo vivo de Sofía.</div>';
      return;
    }
    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    listEl.innerHTML = clips
      .map(
        (c) => `
      <div class="studio-trained-item">
        <span>✅ <strong>${esc(c.label || c.slot)}</strong></span>
        <button type="button" class="mini-btn" data-del-slot="${esc(c.slot)}">Quitar</button>
      </div>`
      )
      .join('');
    listEl.querySelectorAll('[data-del-slot]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const slot = btn.dataset.delSlot;
        await deleteTrainedMotionClip(slot);
        this.renderer.unregisterTrainedClip(slot);
        await this._renderTrainedClipsList();
      });
    });
  }

  _readImageFileCompressed(file) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 1024;
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            const scale = maxDim / Math.max(w, h);
            w = Math.round(w * scale);
            h = Math.round(h * scale);
          }
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          const dataUrl = c.toDataURL('image/jpeg', 0.84);
          resolve({ dataUrl, mimeType: 'image/jpeg', base64: dataUrl.split(',')[1] });
        };
        img.onerror = () => resolve(null);
        img.src = reader.result;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  }

  _renderHistory() {
    const history = this.brain.getHistory();
    history.forEach((m) => this._appendMessage(m.role, m.content));
  }

  _appendMessage(role, content, imgDataUrl = null) {
    if (!this.$.chatMessages) return;
    const bubble = document.createElement('div');
    bubble.className = `msg msg-${role}`;
    if (imgDataUrl) {
      const img = document.createElement('img');
      img.src = imgDataUrl;
      img.className = 'msg-thumb';
      bubble.appendChild(img);
    }
    if (content) {
      const p = document.createElement('div');
      p.textContent = content;
      bubble.appendChild(p);
    }
    this.$.chatMessages.appendChild(bubble);
    this.$.chatMessages.scrollTop = this.$.chatMessages.scrollHeight;
  }

  _showEngineStatus(msg) {
    if (!this.$.engineProgress) return;
    this.$.engineProgress.textContent = msg;
    this.$.engineProgress.classList.toggle('hidden', !msg);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new AutonomousSofiaApp();
  app.init();
});
