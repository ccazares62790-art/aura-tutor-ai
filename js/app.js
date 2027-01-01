/**
 * Orquestador Principal Gen 3 — Tutora Digital Hiperrealista, Neuronal y Multimodal ($0)
 *
 * A) Voz Neuronal Real: Kokoro-82M ONNX (ef_dora español en navegador) + TTS Local + Prosodia
 * B) Labios Exactos al Fonema y Onda Acústica: Video Real LivePortrait en Shader WebGL + Audio FFT + LAM 3DGS
 * C) Pizarra Interactiva (Tarjetas Didácticas + Dibujo Touch/Apple Pencil) + Escáner de Ejercicios con Cámara/Foto
 */

import { DEFAULT_TUTOR_SETTINGS, REGIONAL_MODISMOS, SUBJECT_PRESETS } from './config.js';
import { detectHardwareProfile } from './hardwareDetector.js';
import { HumanBehaviorEngine } from './behaviorEngine.js';
import { HybridAvatarRenderer } from './hybridRenderer.js';
import { Audio2ArkEngine } from './audio2ArkEngine.js';
import { NeuralTtsEngine } from './neuralTtsEngine.js';
import { WhiteboardEngine } from './whiteboardEngine.js';
import { CognitiveAnalyticsEngine } from './cognitiveAnalytics.js';
import { VisionEngine } from './visionEngine.js';
import { VoiceEngine } from './voiceEngine.js';
import { TutorBrain } from './tutorBrain.js';

const SETTINGS_KEY = 'aura_tutor_settings_v4';

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    return { ...DEFAULT_TUTOR_SETTINGS, ...saved };
  } catch {
    return { ...DEFAULT_TUTOR_SETTINGS };
  }
}

function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {}
}

class AuraTutorApp {
  constructor() {
    this.settings = loadSettings();
    this.hardware = null;
    this.cameraActive = false;
    this.liveCallActive = false;
    this.lastTelemetry = null;
    this.isBusy = false;
    this.bioHudRaf = null;

    this.$ = {
      canvas: document.getElementById('avatarCanvas'),
      lamContainer: document.getElementById('lamContainer'),
      neuralVideo: document.getElementById('neuralVideo'),

      tutorNameDisplay: document.getElementById('tutorNameDisplay'),
      tutorStatusBadge: document.getElementById('tutorStatusBadge'),
      rendererBadge: document.getElementById('rendererBadge'),
      tutorEmotionPill: document.getElementById('tutorEmotionPill'),
      visionPill: document.getElementById('visionPill'),
      gestureToast: document.getElementById('gestureToast'),
      engineProgress: document.getElementById('engineProgress'),

      // Analítica cognitiva
      metricAttention: document.getElementById('metricAttention'),
      metricComprehension: document.getElementById('metricComprehension'),
      metricStrategy: document.getElementById('metricStrategy'),

      // Telemetría biomecánica
      bioHud: document.getElementById('bioHud'),
      bioStateLabel: document.getElementById('bioStateLabel'),
      barJaw: document.getElementById('barJaw'),
      barSmile: document.getElementById('barSmile'),
      barBlink: document.getElementById('barBlink'),
      barBreath: document.getElementById('barBreath'),

      // Cámara PiP
      studentVideo: document.getElementById('studentVideo'),
      pipContainer: document.getElementById('pipContainer'),
      pipBadge: document.getElementById('pipBadge'),

      // Pestañas Chat / Pizarra
      tabChat: document.getElementById('tabChat'),
      tabBoard: document.getElementById('tabBoard'),
      boardBadge: document.getElementById('boardBadge'),
      panelChatView: document.getElementById('panelChatView'),
      panelBoardView: document.getElementById('panelBoardView'),

      // Pizarra interactiva
      whiteboardCanvas: document.getElementById('whiteboardCanvas'),
      wbCards: document.getElementById('wbCards'),
      btnWbClear: document.getElementById('btnWbClear'),
      btnWbEraser: document.getElementById('btnWbEraser'),
      btnWbSend: document.getElementById('btnWbSend'),
      wbColorButtons: document.querySelectorAll('[data-wb-color]'),

      // Conversación y Escáner de Ejercicios
      chatMessages: document.getElementById('chatMessages'),
      interimSubtitle: document.getElementById('interimSubtitle'),
      textForm: document.getElementById('textForm'),
      textInput: document.getElementById('textInput'),
      btnScanPhoto: document.getElementById('btnScanPhoto'),
      inputExercisePhoto: document.getElementById('inputExercisePhoto'),

      // Botones principales
      btnCamera: document.getElementById('btnCamera'),
      btnCall: document.getElementById('btnCall'),
      btnMic: document.getElementById('btnMic'),
      btnSettings: document.getElementById('btnSettings'),
      btnCloseSettings: document.getElementById('btnCloseSettings'),
      btnClearChat: document.getElementById('btnClearChat'),
      btnLoadWebLLM: document.getElementById('btnLoadWebLLM'),
      btnLoadKokoro: document.getElementById('btnLoadKokoro'),

      // Modal ajustes
      settingsModal: document.getElementById('settingsModal'),
      hwReportBox: document.getElementById('hwReportBox'),
      inputTutorName: document.getElementById('inputTutorName'),
      inputStudentName: document.getElementById('inputStudentName'),
      selectSubject: document.getElementById('selectSubject'),
      selectRegion: document.getElementById('selectRegion'),
      selectVisualMode: document.getElementById('selectVisualMode'),
      selectTtsEngine: document.getElementById('selectTtsEngine'),
      kokoroFields: document.getElementById('kokoroFields'),
      localTtsFields: document.getElementById('localTtsFields'),
      inputLocalTtsUrl: document.getElementById('inputLocalTtsUrl'),
      inputLamZip: document.getElementById('inputLamZip'),
      inputOnnxFile: document.getElementById('inputOnnxFile'),
      inputVideoIdle: document.getElementById('inputVideoIdle'),
      inputVideoSpeak: document.getElementById('inputVideoSpeak'),
      inputNeuralUrl: document.getElementById('inputNeuralUrl'),
      btnConnectNeural: document.getElementById('btnConnectNeural'),
      lamFields: document.getElementById('lamFields'),
      neuralFields: document.getElementById('neuralFields'),
      selectEngine: document.getElementById('selectEngine'),
      geminiFields: document.getElementById('geminiFields'),
      inputGeminiKey: document.getElementById('inputGeminiKey'),
      groqFields: document.getElementById('groqFields'),
      inputGroqKey: document.getElementById('inputGroqKey'),
      inputOllamaUrl: document.getElementById('inputOllamaUrl'),
      inputOllamaModel: document.getElementById('inputOllamaModel'),
      checkProactiveVision: document.getElementById('checkProactiveVision'),
      checkShowBioHud: document.getElementById('checkShowBioHud'),
      checkAutoSpeak: document.getElementById('checkAutoSpeak'),
      ollamaFields: document.getElementById('ollamaFields'),
      webllmFields: document.getElementById('webllmFields'),

      exprButtons: document.querySelectorAll('[data-expr]'),
    };
  }

  async init() {
    this._populateSelects();
    this._syncSettingsUI();

    // 1. Hardware
    this.hardware = await detectHardwareProfile();
    this._renderHardwareReport();

    // 2. Sistema Nervioso Biomecánico + Analítica Cognitiva + Audio FFT
    this.behavior = new HumanBehaviorEngine();
    this.analytics = new CognitiveAnalyticsEngine();
    this.audio2Ark = new Audio2ArkEngine({
      onStatus: (msg) => this._showEngineStatus(msg),
    });
    this.behavior.attachAudioAnalyzer(this.audio2Ark);
    this._renderAnalyticsStrip();

    // 3. Voz Neuronal Kokoro-82M / Local TTS (Opción A)
    this.neuralTts = new NeuralTtsEngine({
      audio2Ark: this.audio2Ark,
      onStatus: (msg) => this._showEngineStatus(msg),
    });

    // 4. Pizarra Interactiva Touch (Opción C)
    this.whiteboard = new WhiteboardEngine({
      canvasEl: this.$.whiteboardCanvas,
      cardsContainerEl: this.$.wbCards,
      onCardAdded: () => {
        this.$.boardBadge.classList.remove('hidden');
      },
    });

    // 5. Renderizador Híbrido (Opción B: Video Real + Labios Sincronizados WebGL / LAM 3DGS)
    this.renderer = new HybridAvatarRenderer({
      canvas: this.$.canvas,
      lamContainer: this.$.lamContainer,
      neuralVideoEl: this.$.neuralVideo,
      behaviorEngine: this.behavior,
      onModeChange: (_mode, label) => {
        this.$.rendererBadge.textContent = label;
      },
    });

    const initialVisualMode =
      this.settings.visualMode === 'auto'
        ? this.hardware.recommendedRenderer
        : this.settings.visualMode;

    await this.renderer.init(initialVisualMode);

    // 6. Cerebro Multimodal ($0)
    this.brain = new TutorBrain(this.settings, (statusText) => {
      this._showEngineStatus(statusText);
    });

    // 7. Motor de Voz Prosódica (y STT)
    const regionCfg = REGIONAL_MODISMOS[this.settings.region] || REGIONAL_MODISMOS.mexico;
    this.voice = new VoiceEngine({
      onTranscript: (text) => this.handleUserMessage(text),
      onInterim: (partial) => this._updateSubtitle(partial ? `Tú: ${partial}` : ''),
      onListeningChange: (active) => {
        this.$.btnMic.classList.toggle('active', active);
        this.$.btnMic.setAttribute('aria-pressed', String(active));
        if (active) {
          this.neuralTts.stop();
          this.behavior.setState('LISTENING');
          this._setTutorStatus('Escuchándote...');
          this._setAvatarEmotionLabel('Escucha activa');
        } else if (!this.isSpeakingAny() && !this.isBusy) {
          this.behavior.setState('IDLE');
          this._setTutorStatus(this.liveCallActive ? 'En llamada' : 'En línea');
        }
      },
      onSpeakStart: (_voiceName, spokenText) => {
        this._onAnySpeechStart(spokenText);
      },
      onWordBoundary: (info) => {
        if (info && typeof info === 'object') {
          this.behavior.syncSpeechWord(info.charIndex, info.totalChars);
        }
      },
      onClausePause: (paused) => {
        this.renderer.setClausePaused(paused);
      },
      onSpeakEnd: () => {
        this._onAnySpeechEnd();
      },
    });
    this.voice.setConfig({
      locale: regionCfg.locale,
      rate: this.settings.voiceRate,
      pitch: this.settings.voicePitch,
    });

    // 8. Visión MediaPipe Local ($0)
    this.vision = new VisionEngine({
      videoEl: this.$.studentVideo,
      onTelemetry: (t) => this._handleVisionTelemetry(t),
      onGestureEvent: (ev) => this._handleStudentGesture(ev),
      onStatus: (msg) => {
        this.$.visionPill.textContent = msg;
      },
    });

    this._bindEvents();
    this._renderHistoryOrWelcome();
    this._startBioHudLoop();
  }

  isSpeakingAny() {
    return this.voice.isSpeaking || this.neuralTts.isPlaying;
  }

  stopAllSpeech() {
    this.neuralTts.stop();
    this.voice.stopSpeaking();
  }

  _onAnySpeechStart(spokenText) {
    this.behavior.prepareSpeech(spokenText, this.settings.voiceRate);
    this.behavior.startSpeech();
    this._setTutorStatus('Hablando...');
  }

  _onAnySpeechEnd() {
    this.renderer.setClausePaused(false);
    this.behavior.stopSpeech();
    this._setTutorStatus(this.liveCallActive ? 'En llamada' : 'En línea');

    setTimeout(() => {
      if (this.liveCallActive && !this.isSpeakingAny() && !this.isBusy && !this.voice.isListening) {
        try {
          this.voice.startListening(false);
        } catch (_) {}
      } else if (!this.isSpeakingAny() && !this.isBusy) {
        this.behavior.setState(this.voice.isListening ? 'LISTENING' : 'IDLE');
        this.behavior.setEmotion(this.voice.isListening ? 'listening' : 'warm');
      }
    }, 380);
  }

  async speakUnified(text) {
    if (!this.settings.autoSpeak || !text?.trim()) return;

    const ttsMode = this.settings.ttsEngine || 'browser-prosodic';
    if (ttsMode === 'kokoro-web' || ttsMode === 'local-tts') {
      try {
        const ok = await this.neuralTts.speak(text, {
          mode: ttsMode,
          voiceId: this.settings.kokoroVoice || 'ef_dora',
          localUrl: this.settings.localTtsUrl,
          onStart: (_name, clean) => this._onAnySpeechStart(clean),
          onEnd: () => this._onAnySpeechEnd(),
        });
        if (ok) return;
      } catch (err) {
        console.warn('[App] Fallback a voz prosódica:', err);
      }
    }

    await this.voice.speak(text);
  }

  _renderHardwareReport() {
    if (!this.hardware || !this.$.hwReportBox) return;
    const hw = this.hardware;
    const tierNames = {
      ultra: 'Alto (GPU dedicada + WebGPU)',
      balanced: 'Equilibrado (WebGL2 fluido)',
      light: 'Ligero (Optimizado móvil)',
    };
    this.$.hwReportBox.innerHTML = `
      <strong>Equipo detectado:</strong><br/>
      • GPU: <code>${hw.gpuName}</code><br/>
      • Gráficos: WebGL2 ${hw.hasWebGL2 ? '✅' : '❌'} · WebGPU ${hw.hasWebGPU ? '✅' : '⚠️'} · CPU: ${hw.cores} hilos<br/>
      • Perfil: <strong>${tierNames[hw.tier]}</strong>
    `;
  }

  _renderAnalyticsStrip() {
    if (!this.analytics) return;
    const snap = this.analytics.getSnapshot();
    if (this.$.metricAttention) this.$.metricAttention.textContent = `${snap.attention}%`;
    if (this.$.metricComprehension) this.$.metricComprehension.textContent = `${snap.comprehension}%`;
    if (this.$.metricStrategy) this.$.metricStrategy.textContent = snap.strategy.label;
  }

  _startBioHudLoop() {
    const updateHud = () => {
      if (this.renderer?.lastFrame && this.settings.showBioHud) {
        const f = this.renderer.lastFrame;
        const stateNames = {
          IDLE: 'REPOSO VIVO',
          LISTENING: 'ESCUCHA ACTIVA',
          THINKING: 'PENSANDO',
          SPEAKING: 'HABLANDO',
        };
        this.$.bioStateLabel.textContent = stateNames[f.state] || f.state;
        const jaw = Math.round((f.blendshapes.jawOpen || 0) * 100);
        const smile = Math.round(
          (((f.blendshapes.mouthSmileLeft || 0) + (f.blendshapes.mouthSmileRight || 0)) / 2) * 100
        );
        const blink = Math.round((f.blendshapes.eyeBlinkLeft || 0) * 100);
        const breath = Math.round((f.bodyMotion.breath || 0) * 100);

        this.$.barJaw.style.width = `${jaw}%`;
        this.$.barSmile.style.width = `${smile}%`;
        this.$.barBlink.style.width = `${blink}%`;
        this.$.barBreath.style.width = `${breath}%`;
      }
      this.bioHudRaf = requestAnimationFrame(updateHud);
    };
    this.bioHudRaf = requestAnimationFrame(updateHud);
  }

  _populateSelects() {
    this.$.selectSubject.innerHTML = Object.values(SUBJECT_PRESETS)
      .map((s) => `<option value="${s.id}">${s.label}</option>`)
      .join('');

    this.$.selectRegion.innerHTML = Object.values(REGIONAL_MODISMOS)
      .map((r) => `<option value="${r.id}">${r.label}</option>`)
      .join('');
  }

  _syncSettingsUI() {
    this.$.tutorNameDisplay.textContent = this.settings.tutorName;
    this.$.inputTutorName.value = this.settings.tutorName;
    this.$.inputStudentName.value = this.settings.studentName || '';
    this.$.selectSubject.value = this.settings.subject;
    this.$.selectRegion.value = this.settings.region;
    this.$.selectVisualMode.value = this.settings.visualMode;
    this.$.selectTtsEngine.value = this.settings.ttsEngine || 'browser-prosodic';
    this.$.inputLocalTtsUrl.value = this.settings.localTtsUrl || 'http://localhost:8880/v1/audio/speech';
    this.$.inputNeuralUrl.value = this.settings.neuralStreamUrl || '';
    this.$.selectEngine.value = this.settings.aiEngine;
    this.$.inputGeminiKey.value = this.settings.geminiApiKey || '';
    this.$.inputGroqKey.value = this.settings.groqApiKey || '';
    this.$.inputOllamaUrl.value = this.settings.ollamaUrl;
    this.$.inputOllamaModel.value = this.settings.ollamaModel;
    this.$.checkProactiveVision.checked = Boolean(this.settings.proactiveVision);
    this.$.checkShowBioHud.checked = Boolean(this.settings.showBioHud);
    this.$.checkAutoSpeak.checked = Boolean(this.settings.autoSpeak);
    this.$.bioHud.classList.toggle('hidden', !this.settings.showBioHud);

    this.$.kokoroFields.classList.toggle('hidden', this.settings.ttsEngine !== 'kokoro-web');
    this.$.localTtsFields.classList.toggle('hidden', this.settings.ttsEngine !== 'local-tts');
    this.$.geminiFields.classList.toggle('hidden', this.settings.aiEngine !== 'gemini-free');
    this.$.groqFields.classList.toggle('hidden', this.settings.aiEngine !== 'groq-free');
    this.$.ollamaFields.classList.toggle('hidden', this.settings.aiEngine !== 'ollama');
    this.$.webllmFields.classList.toggle('hidden', this.settings.aiEngine !== 'webllm');
    this.$.lamFields.classList.toggle(
      'hidden',
      this.settings.visualMode !== 'lam-3dgs' && this.settings.visualMode !== 'auto'
    );
    this.$.neuralFields.classList.toggle(
      'hidden',
      this.settings.visualMode !== 'neural-video' && this.settings.visualMode !== 'video-lipsync'
    );
  }

  _switchSideTab(tab) {
    const isBoard = tab === 'board';
    this.$.tabChat.classList.toggle('active', !isBoard);
    this.$.tabBoard.classList.toggle('active', isBoard);
    this.$.panelChatView.classList.toggle('hidden', isBoard);
    this.$.panelBoardView.classList.toggle('hidden', !isBoard);
    if (isBoard) {
      this.$.boardBadge.classList.add('hidden');
      setTimeout(() => this.whiteboard.resize(), 40);
    }
  }

  _bindEvents() {
    // Pestañas Chat / Pizarra
    this.$.tabChat.addEventListener('click', () => this._switchSideTab('chat'));
    this.$.tabBoard.addEventListener('click', () => this._switchSideTab('board'));

    // Herramientas de Pizarra
    this.$.wbColorButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.$.wbColorButtons.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.$.btnWbEraser.classList.remove('active');
        this.whiteboard.setColor(btn.dataset.wbColor);
      });
    });
    this.$.btnWbEraser.addEventListener('click', () => {
      const next = !this.$.btnWbEraser.classList.contains('active');
      this.$.btnWbEraser.classList.toggle('active', next);
      this.whiteboard.setEraser(next);
    });
    this.$.btnWbClear.addEventListener('click', () => {
      this.whiteboard.clearCanvas();
    });
    this.$.btnWbSend.addEventListener('click', async () => {
      const img = this.whiteboard.exportCanvasBase64();
      if (!img) return;
      this._switchSideTab('chat');
      await this.handleUserMessage('Por favor revisa lo que acabo de dibujar/escribir en la pizarra.', img);
    });

    // Escáner de Cuadernos / Ejercicios (cámara o galería)
    this.$.btnScanPhoto.addEventListener('click', () => {
      this.$.inputExercisePhoto.click();
    });
    this.$.inputExercisePhoto.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = '';
      const img = await this._readImageFileCompressed(file);
      if (img) {
        await this.handleUserMessage('Analiza esta foto de mi cuaderno o ejercicio y ayúdame paso a paso.', img);
      }
    });

    // Texto
    this.$.textForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const value = this.$.textInput.value.trim();
      if (!value) return;
      this.$.textInput.value = '';
      this.handleUserMessage(value);
    });

    this.$.btnCamera.addEventListener('click', () => this.toggleCamera());
    this.$.btnCall.addEventListener('click', () => this.toggleLiveCall());
    this.$.btnMic.addEventListener('click', () => this.toggleMic());

    this.$.btnSettings.addEventListener('click', () => {
      this.$.settingsModal.classList.remove('hidden');
    });
    this.$.btnCloseSettings.addEventListener('click', () => {
      this.$.settingsModal.classList.add('hidden');
    });
    this.$.settingsModal.addEventListener('click', (e) => {
      if (e.target === this.$.settingsModal) {
        this.$.settingsModal.classList.add('hidden');
      }
    });

    const applySettings = async () => {
      const prevVisual = this.settings.visualMode;
      this.settings.tutorName = this.$.inputTutorName.value.trim() || 'Sofía';
      this.settings.studentName = this.$.inputStudentName.value.trim();
      this.settings.subject = this.$.selectSubject.value;
      this.settings.region = this.$.selectRegion.value;
      this.settings.visualMode = this.$.selectVisualMode.value;
      this.settings.ttsEngine = this.$.selectTtsEngine.value;
      this.settings.localTtsUrl = this.$.inputLocalTtsUrl.value.trim() || 'http://localhost:8880/v1/audio/speech';
      this.settings.neuralStreamUrl = this.$.inputNeuralUrl.value.trim();
      this.settings.aiEngine = this.$.selectEngine.value;
      this.settings.geminiApiKey = this.$.inputGeminiKey.value.trim();
      this.settings.groqApiKey = this.$.inputGroqKey.value.trim();
      this.settings.ollamaUrl = this.$.inputOllamaUrl.value.trim() || 'http://localhost:11434';
      this.settings.ollamaModel = this.$.inputOllamaModel.value.trim() || 'qwen2.5:3b';
      this.settings.proactiveVision = this.$.checkProactiveVision.checked;
      this.settings.showBioHud = this.$.checkShowBioHud.checked;
      this.settings.autoSpeak = this.$.checkAutoSpeak.checked;

      if (!this.settings.autoSpeak) this.stopAllSpeech();

      saveSettings(this.settings);
      this.brain.updateSettings(this.settings);
      const regionCfg = REGIONAL_MODISMOS[this.settings.region] || REGIONAL_MODISMOS.mexico;
      this.voice.setConfig({ locale: regionCfg.locale });
      this._syncSettingsUI();

      if (prevVisual !== this.settings.visualMode) {
        if (this.settings.visualMode === 'living-25d') {
          this.renderer.setMode('living-25d');
        } else if (this.settings.visualMode === 'lam-3dgs') {
          const ok = await this.renderer.enableLam3DGS('./assets/tutor/tutor_3dgs.zip');
          if (!ok) this._showGestureToast('Carga primero tu archivo tutor_3dgs.zip en Ajustes.');
        } else if (this.settings.visualMode === 'neural-video') {
          this.renderer.attachDualVideoLoops('./assets/tutor/loop_idle.mp4', './assets/tutor/loop_speaking.mp4');
          this.renderer.setMode('neural-video', 'Video Real (LivePortrait)');
        } else {
          this.renderer.attachDualVideoLoops('./assets/tutor/loop_idle.mp4', './assets/tutor/loop_speaking.mp4');
        }
      }
    };

    [
      this.$.inputTutorName,
      this.$.inputStudentName,
      this.$.selectSubject,
      this.$.selectRegion,
      this.$.selectVisualMode,
      this.$.selectTtsEngine,
      this.$.inputLocalTtsUrl,
      this.$.inputNeuralUrl,
      this.$.selectEngine,
      this.$.inputGeminiKey,
      this.$.inputGroqKey,
      this.$.inputOllamaUrl,
      this.$.inputOllamaModel,
      this.$.checkProactiveVision,
      this.$.checkShowBioHud,
      this.$.checkAutoSpeak,
    ].forEach((el) => el.addEventListener('change', applySettings));

    this.$.btnLoadKokoro.addEventListener('click', async () => {
      this.$.btnLoadKokoro.disabled = true;
      const ok = await this.neuralTts.initKokoro();
      this.$.btnLoadKokoro.disabled = false;
      if (ok) {
        this._showGestureToast('¡Voz Neuronal Kokoro-82M (ef_dora) lista!');
      }
    });

    this.$.inputLamZip.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const blobUrl = URL.createObjectURL(file);
      const ok = await this.renderer.enableLam3DGS(blobUrl);
      if (ok) {
        this._showGestureToast(`Avatar 3D LAM cargado: ${file.name}`);
        this.$.settingsModal.classList.add('hidden');
      }
    });

    this.$.inputOnnxFile.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const buffer = await file.arrayBuffer();
      const ok = await this.audio2Ark.loadOnnxModel(new Uint8Array(buffer), file.name);
      if (ok) this._showGestureToast(`ONNX activo: ${file.name}`);
    });

    let localIdleUrl = null;
    let localSpeakUrl = null;
    this.$.inputVideoIdle.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      localIdleUrl = URL.createObjectURL(file);
      this.renderer.attachDualVideoLoops(localIdleUrl, localSpeakUrl || localIdleUrl);
      this._showGestureToast(`Video real cargado: ${file.name}`);
      this.$.settingsModal.classList.add('hidden');
    });
    this.$.inputVideoSpeak.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      localSpeakUrl = URL.createObjectURL(file);
      this.renderer.attachDualVideoLoops(localIdleUrl || localSpeakUrl, localSpeakUrl);
      this._showGestureToast(`Video hablando cargado: ${file.name}`);
      this.$.settingsModal.classList.add('hidden');
    });

    this.$.btnConnectNeural.addEventListener('click', () => {
      const url = this.$.inputNeuralUrl.value.trim();
      if (!url) {
        this._showGestureToast('Escribe la URL de tu stream local.');
        return;
      }
      this.renderer.attachNeuralVideoStream(url);
      this.audio2Ark.attachMediaElement(this.$.neuralVideo);
      this.$.settingsModal.classList.add('hidden');
    });

    this.$.btnLoadWebLLM.addEventListener('click', async () => {
      try {
        this.$.btnLoadWebLLM.disabled = true;
        await this.brain.initWebLLM();
      } catch (err) {
        this._showEngineStatus(err.message);
      } finally {
        this.$.btnLoadWebLLM.disabled = false;
      }
    });

    this.$.btnClearChat.addEventListener('click', () => {
      this.brain.clearHistory();
      this.analytics.resetSession();
      this.whiteboard.clearCards();
      this._renderAnalyticsStrip();
      this.$.chatMessages.innerHTML = '';
      this._renderHistoryOrWelcome();
    });

    // Comparador rápido en vivo
    document.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = btn.dataset.mode;
        if (m === 'video-lipsync') {
          this.renderer.attachDualVideoLoops('./assets/tutor/loop_idle.mp4', './assets/tutor/loop_speaking.mp4');
          this._showGestureToast('Modo: Video Real + Labios Sincronizados');
        } else if (m === 'neural-video') {
          this.renderer.attachDualVideoLoops('./assets/tutor/loop_idle.mp4', './assets/tutor/loop_speaking.mp4');
          this.renderer.setMode('neural-video', 'Video Real (LivePortrait)');
          this._showGestureToast('Modo: Video Real Puro');
        } else if (m === 'living-25d') {
          this.renderer.setMode('living-25d');
          this._showGestureToast('Modo: Rig Anatómico WebGL');
        }
      });
    });

    this.$.exprButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const expr = btn.dataset.expr;
        if (expr === 'blink') {
          this.behavior.triggerBlink();
        } else if (expr === 'nod') {
          this.behavior.triggerNod(1.0);
        } else if (expr === 'thinking') {
          this.behavior.setState('THINKING');
          this.behavior.setEmotion('curious');
          this._setAvatarEmotionLabel('Pensando...');
        } else {
          if (this.behavior.state === 'THINKING') this.behavior.setState('IDLE');
          this.behavior.setEmotion(expr);
          this._setAvatarEmotionLabel(btn.textContent.trim());
        }
      });
    });

    window.addEventListener('pointermove', (e) => {
      if (this.cameraActive) return;
      const nx = (e.clientX / window.innerWidth - 0.5) * 1.2;
      const ny = (e.clientY / window.innerHeight - 0.5) * 1.2;
      this.behavior.setStudentPosition(nx, ny);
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

  _renderHistoryOrWelcome() {
    const history = this.brain.getHistory();
    if (history.length > 0) {
      history.forEach((m) => this._appendMessage(m.role, m.content));
      return;
    }
    const region = REGIONAL_MODISMOS[this.settings.region] || REGIONAL_MODISMOS.mexico;
    this._appendMessage('assistant', region.greeting);
  }

  async toggleLiveCall() {
    if (this.liveCallActive) {
      this.liveCallActive = false;
      this.$.btnCall.classList.remove('active');
      this.$.btnCall.innerHTML = '📞 <span>Llamar</span>';
      this.voice.stopListening();
      this.stopAllSpeech();
      this._setTutorStatus('En línea');
      this._showGestureToast('Llamada viva finalizada');
      return;
    }

    if (!this.voice.isRecognitionSupported()) {
      this._showGestureToast('Tu navegador no soporta llamada por voz. Usa Chrome, Safari o Edge.');
      return;
    }

    this.liveCallActive = true;
    this.settings.autoSpeak = true;
    this.$.btnCall.classList.add('active');
    this.$.btnCall.innerHTML = '🔴 <span>Colgar</span>';
    this._showGestureToast('Llamada viva activa: habla natural');

    if (!this.cameraActive) {
      this.toggleCamera().catch(() => {});
    }

    try {
      this.voice.startListening(false);
    } catch (err) {
      this._showGestureToast(err.message);
    }
  }

  async toggleCamera() {
    if (this.cameraActive) {
      this.vision.stop();
      this.cameraActive = false;
      this.$.pipContainer.classList.add('hidden');
      this.$.btnCamera.classList.remove('active');
      this.$.visionPill.textContent = 'Cámara apagada';
      return;
    }

    try {
      this.$.pipContainer.classList.remove('hidden');
      this.$.btnCamera.classList.add('active');
      await this.vision.start();
      this.cameraActive = true;
    } catch {
      this.$.pipContainer.classList.add('hidden');
      this.$.btnCamera.classList.remove('active');
      this.$.visionPill.textContent = 'Sin acceso a cámara';
      this._showGestureToast('Activa el permiso de cámara para analizar tus gestos.');
    }
  }

  toggleMic() {
    if (!this.voice.isRecognitionSupported()) {
      this._showGestureToast('Tu navegador no soporta micrófono directo.');
      return;
    }

    if (this.voice.isListening) {
      this.voice.stopListening();
    } else {
      try {
        this.voice.startListening(false);
      } catch (err) {
        this._showGestureToast(err.message);
      }
    }
  }

  _handleVisionTelemetry(t) {
    this.lastTelemetry = t;
    this.analytics.ingestVision(t);
    this._renderAnalyticsStrip();

    if (t.faceDetected) {
      this.behavior.setStudentPosition(t.faceX, t.faceY);
      this.$.pipBadge.textContent = `${t.emotionLabel}${t.handGesture ? ' · ✋' : ''}`;

      if (!this.isSpeakingAny() && !this.isBusy) {
        if (t.emotion === 'happy') {
          this.behavior.setEmotion('celebrate');
          this._setAvatarEmotionLabel('Sonriendo');
        } else if (t.emotion === 'confused') {
          this.behavior.setEmotion('curious');
          this._setAvatarEmotionLabel('Atenta a tu duda');
        } else if (t.emotion === 'focused') {
          this.behavior.setEmotion(this.voice.isListening ? 'listening' : 'warm');
          this._setAvatarEmotionLabel(this.voice.isListening ? 'Escuchando' : 'Atenta');
        }
      }
    } else {
      this.$.pipBadge.textContent = 'Buscando rostro...';
    }
  }

  async _handleStudentGesture(ev) {
    this.analytics.ingestGesture(ev.type);
    this._renderAnalyticsStrip();
    this._showGestureToast(`Gesto: ${ev.label}`);
    if (!this.settings.proactiveVision || this.isBusy) return;

    const region = REGIONAL_MODISMOS[this.settings.region] || REGIONAL_MODISMOS.mexico;

    if (ev.type === 'hand_raised') {
      this.stopAllSpeech();
      this.behavior.setState('LISTENING');
      this.behavior.triggerNod(0.75);
      this._setAvatarEmotionLabel('Te escucha');
      await this._speakTutorLine(region.handRaisedReply, 'listening');
    } else if (ev.type === 'nod') {
      this.behavior.triggerNod(1.0);
      this.behavior.setEmotion('warm');
    } else if (ev.type === 'thumbs_up') {
      this.behavior.setEmotion('celebrate');
      this.behavior.triggerNod(0.85);
      if (!this.isSpeakingAny()) {
        await this._speakTutorLine(region.nodAck, 'celebrate');
      }
    } else if (ev.type === 'confused' && !this.isSpeakingAny()) {
      this.behavior.setEmotion('curious');
      await this._speakTutorLine(region.confusionPrompt, 'curious');
    } else if (ev.type === 'distracted' && !this.isSpeakingAny()) {
      this.behavior.setEmotion('curious');
      await this._speakTutorLine(region.distractedNudge, 'curious');
    }
  }

  async _speakTutorLine(text, emotion = 'warm') {
    this._appendMessage('assistant', text);
    this.behavior.setEmotion(emotion);
    this._updateSubtitle(`${this.settings.tutorName}: ${text}`);
    await this.speakUnified(text);
  }

  async handleUserMessage(text, imageAttachment = null) {
    if (this.isBusy || (!text?.trim() && !imageAttachment)) return;
    this.isBusy = true;

    this._appendMessage('user', text, imageAttachment?.dataUrl || null);
    this.analytics.ingestUserText(text);
    this._renderAnalyticsStrip();

    this.behavior.setState('THINKING');
    this.behavior.setEmotion('curious');
    this.behavior.triggerNod(0.45);
    this._setTutorStatus(imageAttachment ? 'Analizando imagen...' : 'Pensando...');
    this._setAvatarEmotionLabel(imageAttachment ? 'Leyendo ejercicio' : 'Analizando');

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

      // Extraer tarjetas didácticas hacia la Pizarra si Sofía incluyó [[PIZARRA: ...]]
      const { cleanText, cardsAdded } = this.whiteboard.extractAndRenderCards(reply.text);
      if (cardsAdded > 0) {
        this._showGestureToast('Sofía anotó una tarjeta nueva en 📋 Pizarra');
      }

      this._appendMessage('assistant', cleanText);
      this.behavior.setEmotion(reply.emotion);
      this._setAvatarEmotionLabel(this._emotionDisplayName(reply.emotion));
      this._updateSubtitle(`${this.settings.tutorName}: ${cleanText}`);

      if (this.settings.autoSpeak) {
        await this.speakUnified(cleanText);
      } else {
        this.behavior.setState('IDLE');
        this._setTutorStatus(this.liveCallActive ? 'En llamada' : 'En línea');
      }
    } finally {
      this.isBusy = false;
    }
  }

  _emotionDisplayName(code) {
    const labels = {
      master: 'Cálida',
      warm: 'Cálida',
      listening: 'Escuchando',
      speaking: 'Explicando',
      curious: 'Empática',
      celebrate: 'Entusiasmada',
    };
    return labels[code] || 'Expresiva';
  }

  _appendMessage(role, content, imgDataUrl = null) {
    const bubble = document.createElement('div');
    bubble.className = `msg msg-${role}`;
    if (imgDataUrl) {
      const img = document.createElement('img');
      img.src = imgDataUrl;
      img.alt = 'Ejercicio enviado';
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

  _setTutorStatus(text) {
    this.$.tutorStatusBadge.textContent = text;
  }

  _setAvatarEmotionLabel(text) {
    this.$.tutorEmotionPill.textContent = text;
  }

  _updateSubtitle(text) {
    this.$.interimSubtitle.textContent = text;
    this.$.interimSubtitle.classList.toggle('visible', Boolean(text));
  }

  _showEngineStatus(msg) {
    this.$.engineProgress.textContent = msg;
    this.$.engineProgress.classList.toggle('hidden', !msg);
  }

  _showGestureToast(msg) {
    this.$.gestureToast.textContent = msg;
    this.$.gestureToast.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.$.gestureToast.classList.remove('show');
    }, 3400);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new AuraTutorApp();
  app.init();
});
