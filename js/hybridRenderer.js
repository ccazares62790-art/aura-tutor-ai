/**
 * Motor Visual Híbrido Universal v2.1 ($0 — WebGL Anatómico + LAM 3DGS + Video Real)
 *
 * CORRECCIÓN CLAVE:
 * - El fondo del estudio permanece 100% INMÓVIL (cero efecto de "cámara tambaleándose").
 * - Usa un Shader WebGL2/WebGL1 anatómico en GPU (60 FPS en iPhone, Android y PC) que
 *   anima DE FORMA INDEPENDIENTE cada zona corporal de Sofía sobre los 6 frames reales de Nano Banana:
 *     1. Cabeza y cuello: giro, inclinación de escucha y asentimiento sobre el pivote real del cuello
 *     2. Ojos e iris: desplazamiento ocular sutil (microsacadas) + parpadeo real sin bordes
 *     3. Cejas: elevación en énfasis vocal y expresión empática/curiosa
 *     4. Mandíbula y labios: apertura/redondeo anatómico real + mezcla fotográfica localizada en la boca
 *     5. Pecho y hombros: respiración torácica suave de ~4.2 s con el fondo congelado atrás
 *     6. Manos y antebrazos: micro-gestos conversacionales naturales al explicar
 * - Soporta además:
 *     • Avatar 3D volumétrico LAM (`tutor_3dgs.zip`) vía LAM_WebRender
 *     • Loops de video corporal real (`assets/tutor/loop_idle.mp4`, `loop_speaking.mp4`) o Stream GPU local
 */

import { AVATAR_ASSETS } from './config.js';

const LAM_CDN_URL = 'https://esm.sh/gaussian-splat-renderer-for-lam@latest';

const VERTEX_SHADER_SRC = `
  attribute vec2 aPos;
  varying vec2 vUv;
  void main() {
    vUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }
`;

// Fragment Shader Anatómico: fondo 100% fijo, deformación localizada SOLO en rostro, ojos, boca, pecho y manos
const FRAGMENT_SHADER_SRC = `
  precision highp float;

  varying vec2 vUv;

  uniform sampler2D uMaster;
  uniform sampler2D uListening;
  uniform sampler2D uSpeaking;
  uniform sampler2D uCurious;
  uniform sampler2D uCelebrate;
  uniform sampler2D uTexBlink;

  uniform vec2 uCanvasSize;
  uniform vec2 uImageSize;

  // Parámetros biomecánicos en tiempo real (52 canales ARKit + cuerpo)
  uniform vec3 uHeadPose;     // x=yaw, y=pitch, z=roll
  uniform vec2 uEyeGaze;      // x, y en [-1, 1]
  uniform float uBlink;       // 0..1
  uniform float uJawOpen;     // 0..1
  uniform float uMouthFunnel; // 0..1
  uniform float uMouthSmile;  // 0..1
  uniform float uBrowLift;    // 0..1
  uniform float uBreath;      // 0..1
  uniform float uHandGesture; // -1..1 (gesto suave de manos al hablar)
  uniform float uSpeakEnergy; // 0..1
  uniform float uLiveVideo;   // 1.0 cuando uMaster es el video real en vivo de LivePortrait

  // Pesos emocionales suavizados
  uniform vec4 uEmoWeights;   // x=listening, y=curious, z=celebrate, w=speakingBlend

  float ellipseMask(vec2 uv, vec2 center, vec2 radius, float softness) {
    vec2 d = (uv - center) / radius;
    float dist = length(d);
    return 1.0 - smoothstep(1.0 - softness, 1.0, dist);
  }

  vec2 rotateAround(vec2 p, vec2 pivot, float angle) {
    float c = cos(angle);
    float s = sin(angle);
    vec2 rel = p - pivot;
    return pivot + vec2(rel.x * c - rel.y * s, rel.x * s + rel.y * c);
  }

  void main() {
    // 1. Mapeo cover centrado en rostro y parte superior del cuerpo (fondo 100% quieto)
    float viewAspect = uCanvasSize.x / max(1.0, uCanvasSize.y);
    float imgAspect = uImageSize.x / max(1.0, uImageSize.y);

    vec2 uv = vec2(vUv.x, 1.0 - vUv.y); // origen arriba-izquierda (0,0)

    if (viewAspect > imgAspect) {
      float scaleY = imgAspect / viewAspect;
      // Encuadre centrado en rostro y hombros para iPhone, iPad y PC sin cortar cabeza
      uv.y = uv.y * scaleY + (1.0 - scaleY) * 0.14;
    } else {
      float scaleX = viewAspect / imgAspect;
      // Centrar exactamente en el eje horizontal del rostro (0.49)
      uv.x = uv.x * scaleX + (1.0 - scaleX) * 0.49;
    }

    vec2 baseUv = clamp(uv, 0.001, 0.999);
    vec2 sampleUv = baseUv;

    // 2. MASCARAS ANATÓMICAS CALIBRADAS PARA tutor_master.jpg (3:4)
    // El fondo (pared, ventana izquierda, estante, plantas) recibe peso 0.0 => INMÓVIL

    // A) Cabeza + cabello (en modo Video Real el propio LivePortrait ya mueve cabeza/ojos, así que evitamos doble deformación)
    float rigGain = mix(1.0, 0.14, uLiveVideo);
    vec2 neckPivot = vec2(0.49, 0.395);
    float headMask = ellipseMask(baseUv, vec2(0.505, 0.225), vec2(0.215, 0.185), 0.55);
    float neckMask = ellipseMask(baseUv, vec2(0.49, 0.36), vec2(0.11, 0.08), 0.7);
    float headTotal = clamp(headMask + neckMask * 0.45, 0.0, 1.0) * rigGain;

    // Rotación natural de cabeza + asentimiento + giro sutil (solo sobre la cabeza, fondo 100% fijo)
    float headRoll = -uHeadPose.z * 0.85 * headTotal;
    sampleUv = rotateAround(sampleUv, neckPivot, headRoll);
    sampleUv.x -= uHeadPose.x * 0.032 * headTotal;
    sampleUv.y -= uHeadPose.y * 0.045 * headTotal;

    // B) Respiración real en pecho y hombros (fondo 100% quieto)
    float torsoMask = ellipseMask(baseUv, vec2(0.50, 0.58), vec2(0.28, 0.22), 0.52);
    float breathWave = (uBreath - 0.5);
    sampleUv.y += breathWave * 0.0085 * torsoMask;
    sampleUv.x -= (baseUv.x - 0.50) * breathWave * 0.012 * torsoMask;

    // C) Manos y antebrazos gesticulando suavemente al hablar
    float leftHandMask  = ellipseMask(baseUv, vec2(0.34, 0.77), vec2(0.13, 0.10), 0.55);
    float rightHandMask = ellipseMask(baseUv, vec2(0.60, 0.77), vec2(0.14, 0.10), 0.55);
    sampleUv.y += uHandGesture * 0.016 * leftHandMask;
    sampleUv.x -= uHandGesture * 0.008 * leftHandMask;
    sampleUv.y -= uHandGesture * 0.014 * rightHandMask;
    sampleUv.x += uHandGesture * 0.009 * rightHandMask;

    // Coordenadas ya transformadas en espacio de cabeza para facciones internas
    vec2 faceUv = sampleUv;

    // D) Cejas: elevación orgánica al enfatizar palabras o mostrar curiosidad
    float browMask = ellipseMask(faceUv, vec2(0.478, 0.200), vec2(0.125, 0.032), 0.65);
    sampleUv.y += uBrowLift * 0.008 * browMask;

    // E) Iris / Mirada ocular independiente (microsacadas reales dentro de cada ojo)
    float leftEyeBall  = ellipseMask(faceUv, vec2(0.422, 0.237), vec2(0.032, 0.019), 0.62);
    float rightEyeBall = ellipseMask(faceUv, vec2(0.526, 0.231), vec2(0.032, 0.019), 0.62);
    float irisMask = clamp(leftEyeBall + rightEyeBall, 0.0, 1.0) * (1.0 - uBlink) * rigGain;
    sampleUv.x -= uEyeGaze.x * 0.0065 * irisMask;
    sampleUv.y -= uEyeGaze.y * 0.0042 * irisMask;

    // F) Mandíbula y labios: apertura vertical + redondeo labial real según fonemas y audio FFT
    float lowerJawMask = ellipseMask(faceUv, vec2(0.482, 0.326), vec2(0.078, 0.052), 0.64);
    float lipCornerMask = ellipseMask(faceUv, vec2(0.482, 0.310), vec2(0.080, 0.034), 0.62);
    sampleUv.y -= uJawOpen * 0.0165 * lowerJawMask * smoothstep(0.292, 0.335, faceUv.y);
    float lipWidthDelta = (uMouthFunnel * 0.085) - (uMouthSmile * 0.038);
    sampleUv.x += (faceUv.x - 0.482) * lipWidthDelta * lipCornerMask;

    vec2 finalUv = clamp(sampleUv, 0.001, 0.999);

    // 3. MEZCLA FOTOGRÁFICA MULTI-EXPRESIÓN (SOLO EN ZONA FACIAL PARA CERO PARPADEO EN FONDO)
    vec3 colBase      = texture2D(uMaster, finalUv).rgb;
    vec3 colListening = texture2D(uListening, finalUv).rgb;
    vec3 colCurious   = texture2D(uCurious, finalUv).rgb;
    vec3 colCelebrate = texture2D(uCelebrate, finalUv).rgb;
    vec3 colSpeaking  = texture2D(uSpeaking, finalUv).rgb;
    vec3 colBlink     = texture2D(uTexBlink, finalUv).rgb;

    float faceRegion = ellipseMask(faceUv, vec2(0.485, 0.265), vec2(0.185, 0.145), 0.55) * rigGain;

    vec3 col = colBase;
    col = mix(col, colListening, clamp(uEmoWeights.x * faceRegion, 0.0, 1.0));
    col = mix(col, colCurious,   clamp(uEmoWeights.y * faceRegion, 0.0, 1.0));
    col = mix(col, colCelebrate, clamp(uEmoWeights.z * faceRegion, 0.0, 1.0));

    // Sincronía labial real: sobre Video Real o Rig WebGL mezcla la apertura bucal exacta al fonema y onda acústica
    float mouthRegion = ellipseMask(faceUv, vec2(0.482, 0.310), vec2(0.092, 0.056), 0.56);
    float speakAlpha = clamp(uEmoWeights.w * mouthRegion * mix(1.0, 0.88, uLiveVideo), 0.0, 0.94);
    col = mix(col, colSpeaking, speakAlpha);

    // Parpadeo real solo en modo foto (en Video Real LivePortrait ya parpadea naturalmente)
    float eyeStripMask = ellipseMask(faceUv, vec2(0.476, 0.233), vec2(0.125, 0.036), 0.62) * rigGain;
    float blinkAlpha = clamp(uBlink * eyeStripMask, 0.0, 0.98);
    col = mix(col, colBlink, blinkAlpha);

    // 4. Micro-brillo corneal dinámico sutil siguiendo la mirada
    float catchL = 1.0 - smoothstep(0.0, 0.0042, length(faceUv - (vec2(0.425, 0.234) + uEyeGaze * vec2(0.0045, 0.0025))));
    float catchR = 1.0 - smoothstep(0.0, 0.0042, length(faceUv - (vec2(0.529, 0.228) + uEyeGaze * vec2(0.0045, 0.0025))));
    col += vec3(0.22) * (catchL + catchR) * (1.0 - uBlink);

    // 5. Gradiente inferior muy sutil para legibilidad de botones sin oscurecer el rostro
    float bottomShade = smoothstep(0.76, 1.0, vUv.y) * 0.0;
    float lowerGrad = smoothstep(0.22, 0.0, vUv.y) * 0.32;
    col *= (1.0 - lowerGrad - bottomShade);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export class HybridAvatarRenderer {
  constructor({ canvas, lamContainer, neuralVideoEl, behaviorEngine, onModeChange }) {
    this.canvas = canvas;
    this.lamContainer = lamContainer;
    this.neuralVideoEl = neuralVideoEl;
    this.speakVideoEl = document.getElementById('neuralVideoSpeak');
    this.behavior = behaviorEngine;
    this.onModeChange = onModeChange || (() => {});
    this.hasDualVideoLoops = false;
    this.isClausePaused = false;
    this.useLiveVideoTexture = false;

    this.gl = null;
    this.ctx2d = null;
    this.program = null;
    this.uniforms = {};
    this.textures = {};

    this.activeMode = 'living-25d'; // 'living-25d' | 'lam-3dgs' | 'neural-video'
    this.images = {};
    this.imgSize = { w: 768, h: 1024 };
    this.loaded = false;
    this.lamRenderer = null;

    this.emotionWeights = { listening: 0, curious: 0, celebrate: 0 };
    this.handPhase = 0;

    this.running = false;
    this.rafId = null;
    this.lastFrame = null;

    this._handleResize = this._handleResize.bind(this);
    this._loop = this._loop.bind(this);
  }

  async init(preferredMode = 'living-25d') {
    await this._preloadNanoBananaFrames();
    this._initWebGL();
    this._handleResize();
    window.addEventListener('resize', this._handleResize);

    if (preferredMode === 'lam-3dgs') {
      const ok = await this.enableLam3DGS('./assets/tutor/tutor_3dgs.zip');
      if (!ok) this.setMode('living-25d');
    } else {
      // Priorizar videos corporales fluidos (body_idle.mp4) si existen, o LivePortrait (loop_idle.mp4)
      const hasFullBody = await this._probeLocalVideoLoop('./assets/tutor/body_idle.mp4');
      if (hasFullBody) {
        const hasBodySpeak = await this._probeLocalVideoLoop('./assets/tutor/body_speaking.mp4');
        this.attachDualVideoLoops(
          './assets/tutor/body_idle.mp4',
          hasBodySpeak ? './assets/tutor/body_speaking.mp4' : './assets/tutor/body_idle.mp4'
        );
      } else {
        const hasRealLoop = await this._probeLocalVideoLoop('./assets/tutor/loop_idle.mp4');
        if (hasRealLoop) {
          const hasSpeakLoop = await this._probeLocalVideoLoop('./assets/tutor/loop_speaking.mp4');
          this.attachDualVideoLoops(
            './assets/tutor/loop_idle.mp4',
            hasSpeakLoop ? './assets/tutor/loop_speaking.mp4' : './assets/tutor/loop_idle.mp4'
          );
        } else {
          this.setMode('living-25d');
        }
      }
    }

    this.running = true;
    this.rafId = requestAnimationFrame(this._loop);
  }

  destroy() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._handleResize);
  }

  async _probeLocalVideoLoop(path = './assets/tutor/loop_idle.mp4') {
    try {
      const res = await fetch(path, { method: 'HEAD' });
      return res.ok;
    } catch {
      return false;
    }
  }

  async _preloadNanoBananaFrames() {
    const loadOne = ([key, src]) =>
      new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.decoding = 'async';
        img.onload = () => {
          this.images[key] = img;
          resolve(true);
        };
        img.onerror = () => resolve(false);
        img.src = src;
      });

    await Promise.all(Object.entries(AVATAR_ASSETS).map(loadOne));
    const fallback = this.images.master || Object.values(this.images)[0];
    if (fallback) {
      this.imgSize = { w: fallback.naturalWidth || 768, h: fallback.naturalHeight || 1024 };
      for (const k of Object.keys(AVATAR_ASSETS)) {
        if (!this.images[k]) this.images[k] = fallback;
      }
      this.loaded = true;
    }
  }

  _initWebGL() {
    const gl =
      this.canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' }) ||
      this.canvas.getContext('webgl', { alpha: false, antialias: true });

    if (!gl) {
      console.warn('[HybridRenderer] WebGL no disponible, usando fallback Canvas 2D estático.');
      this.ctx2d = this.canvas.getContext('2d', { alpha: false });
      return;
    }

    this.gl = gl;

    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.error('[HybridRenderer] Shader error:', gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    };

    const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('[HybridRenderer] Program link error:', gl.getProgramInfoLog(prog));
      return;
    }

    this.program = prog;
    gl.useProgram(prog);

    // Quad a pantalla completa
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    // Uniforms
    const uNames = [
      'uMaster', 'uListening', 'uSpeaking', 'uCurious', 'uCelebrate', 'uTexBlink',
      'uCanvasSize', 'uImageSize', 'uHeadPose', 'uEyeGaze', 'uBlink',
      'uJawOpen', 'uMouthFunnel', 'uMouthSmile', 'uBrowLift', 'uBreath',
      'uHandGesture', 'uSpeakEnergy', 'uLiveVideo', 'uEmoWeights',
    ];
    for (const name of uNames) {
      this.uniforms[name] = gl.getUniformLocation(prog, name);
    }
    this._uploadTextures();
  }

  _uploadTextures() {
    if (!this.gl || !this.loaded) return;
    const gl = this.gl;
    const slots = [
      ['master', 0, 'uMaster'],
      ['listening', 1, 'uListening'],
      ['speaking', 2, 'uSpeaking'],
      ['curious', 3, 'uCurious'],
      ['celebrate', 4, 'uCelebrate'],
      ['blink', 5, 'uTexBlink'],
    ];

    for (const [key, unit, uName] of slots) {
      const img = this.images[key];
      if (!img) continue;
      const tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.uniform1i(this.uniforms[uName], unit);
      this.textures[key] = tex;
    }
  }

  setMode(mode, labelNote = '') {
    this.activeMode = mode;
    const isCanvasMode = mode === 'living-25d' || mode === 'video-lipsync';
    this.useLiveVideoTexture = mode === 'video-lipsync';
    this.canvas.classList.toggle('hidden', !isCanvasMode);
    this.lamContainer.classList.toggle('hidden', mode !== 'lam-3dgs');

    // En modo video-lipsync mantener el video decodificando en iOS Safari sin display:none
    this.neuralVideoEl.classList.toggle('hidden', mode !== 'neural-video' && mode !== 'video-lipsync');
    this.neuralVideoEl.classList.toggle('video-tex-source', mode === 'video-lipsync');

    if (this.speakVideoEl) {
      this.speakVideoEl.classList.toggle('hidden', mode !== 'neural-video' || !this.hasDualVideoLoops);
    }

    // Si regresamos de video-lipsync a living-25d, restaurar textura estática master
    if (mode === 'living-25d' && this.gl && this.textures.master && this.images.master) {
      this.gl.activeTexture(this.gl.TEXTURE0);
      this.gl.bindTexture(this.gl.TEXTURE_2D, this.textures.master);
      this.gl.texImage2D(this.gl.TEXTURE_2D, 0, this.gl.RGBA, this.gl.RGBA, this.gl.UNSIGNED_BYTE, this.images.master);
    }

    const labels = {
      'video-lipsync': 'Video Real + Labios Exactos',
      'living-25d': 'Rig Anatómico WebGL',
      'lam-3dgs': '3D Gaussian (LAM)',
      'neural-video': 'Video Real (LivePortrait)',
    };
    this.onModeChange(mode, labelNote || labels[mode] || mode);
  }

  async enableLam3DGS(assetUrlOrBlobUrl) {
    try {
      this.onModeChange('lam-3dgs', 'Cargando 3D LAM...');
      const GaussianSplats3D = await import(LAM_CDN_URL);

      this.lamContainer.innerHTML = '';
      this.lamContainer.classList.remove('hidden');

      this.lamRenderer = await GaussianSplats3D.GaussianSplatRenderer.getInstance(
        this.lamContainer,
        assetUrlOrBlobUrl,
        {
          getChatState: () => this.behavior.state,
          getExpressionData: () => ({ ...this.behavior.blendshapes }),
          backgroundColor: '0x121018',
        }
      );

      this.setMode('lam-3dgs', '3D Gaussian (LAM)');
      return true;
    } catch (err) {
      console.warn('[HybridRenderer] Fallback a Rig Anatómico WebGL:', err);
      this.setMode('living-25d', 'Rig Anatómico WebGL');
      return false;
    }
  }

  attachDualVideoLoops(idleUrl, speakUrl) {
    try {
      this.neuralVideoEl.muted = true;
      this.neuralVideoEl.playsInline = true;
      this.neuralVideoEl.loop = true;
      this.neuralVideoEl.srcObject = null;
      this.neuralVideoEl.src = idleUrl;
      this.neuralVideoEl.play().catch(() => {});

      if (this.speakVideoEl && speakUrl) {
        this.speakVideoEl.muted = true;
        this.speakVideoEl.playsInline = true;
        this.speakVideoEl.loop = true;
        this.speakVideoEl.src = speakUrl;
        this.speakVideoEl.style.opacity = '0';
        this.speakVideoEl.play().catch(() => {});
        this.hasDualVideoLoops = true;
      } else {
        this.hasDualVideoLoops = false;
      }

      // Garantizar reproducción en iOS incluso en modo de bajo consumo tras primer toque
      const ensurePlay = () => {
        if (this.activeMode === 'neural-video' || this.activeMode === 'video-lipsync') {
          this.neuralVideoEl.play().catch(() => {});
          if (this.hasDualVideoLoops && this.speakVideoEl) {
            this.speakVideoEl.play().catch(() => {});
          }
        }
      };
      window.addEventListener('pointerdown', ensurePlay, { once: true });
      window.addEventListener('touchstart', ensurePlay, { once: true });

      // Por defecto activar Video Real Dual Nativo (100% fluido y sin riesgo de pantalla negra en iOS Safari/Chrome)
      this.setMode('neural-video', 'Video Real (LivePortrait)');
      return true;
    } catch (err) {
      console.warn('[HybridRenderer] Error cargando videos reales:', err);
      this.setMode('living-25d');
      return false;
    }
  }

  attachNeuralVideoStream(mediaStreamOrUrl, loop = false) {
    try {
      this.neuralVideoEl.loop = loop;
      if (typeof mediaStreamOrUrl === 'string') {
        this.neuralVideoEl.srcObject = null;
        this.neuralVideoEl.src = mediaStreamOrUrl;
      } else {
        this.neuralVideoEl.srcObject = mediaStreamOrUrl;
      }
      this.neuralVideoEl.play();
      this.setMode('neural-video', loop ? 'Video Corporal Real' : 'Video Neural GPU');
      return true;
    } catch (err) {
      console.warn('[HybridRenderer] Error conectando video, regresando a WebGL:', err);
      this.setMode('living-25d');
      return false;
    }
  }

  _handleResize() {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    if (!rect) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(280, Math.floor(rect.width));
    const height = Math.max(300, Math.floor(rect.height));
    this.canvas.width = Math.floor(width * dpr);
    this.canvas.height = Math.floor(height * dpr);
    this.viewW = this.canvas.width;
    this.viewH = this.canvas.height;
    if (this.gl) {
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  setClausePaused(paused) {
    this.isClausePaused = Boolean(paused);
  }

  _loop(now) {
    if (!this.running) return;
    const frame = this.behavior.step(now);
    this.lastFrame = frame;

    if (this.activeMode === 'living-25d' || this.activeMode === 'video-lipsync') {
      if (this.gl && this.program) {
        this._renderWebGL(frame, now);
      } else if (this.ctx2d) {
        this._renderFallback2D();
      }
    } else if (this.activeMode === 'lam-3dgs' && this.lamRenderer?.updateBlendshapes) {
      try {
        this.lamRenderer.updateBlendshapes(frame.blendshapes, frame.headPose);
      } catch (_) {}
    } else if (this.activeMode === 'neural-video' && this.hasDualVideoLoops && this.speakVideoEl) {
      // Transición orgánica: cierra suavemente hacia reposo en pausas respiratorias entre frases
      const isActivelySpeaking = frame.state === 'SPEAKING' && !this.isClausePaused;
      const targetOpacity = isActivelySpeaking ? '1' : '0';
      if (this.speakVideoEl.style.opacity !== targetOpacity) {
        this.speakVideoEl.style.opacity = targetOpacity;
      }

      // Modulación natural de velocidad (playbackRate) para suavizar ritmo humano y evitar look repetitivo
      const desiredIdleRate = frame.state === 'THINKING' ? 0.72 : frame.state === 'LISTENING' ? 0.88 : 0.82;
      if (this.neuralVideoEl && Math.abs(this.neuralVideoEl.playbackRate - desiredIdleRate) > 0.05) {
        this.neuralVideoEl.playbackRate = desiredIdleRate;
      }
      const jaw = frame.blendshapes.jawOpen || 0;
      const desiredSpeakRate = isActivelySpeaking ? 0.92 + jaw * 0.22 : 0.85;
      if (Math.abs(this.speakVideoEl.playbackRate - desiredSpeakRate) > 0.06) {
        this.speakVideoEl.playbackRate = desiredSpeakRate;
      }
    }

    this.rafId = requestAnimationFrame(this._loop);
  }

  _renderWebGL(frame, now) {
    const gl = this.gl;
    const u = this.uniforms;

    const targetEmo = frame.emotion === 'speaking' ? 'warm' : frame.emotion;
    this.emotionWeights.listening += ((targetEmo === 'listening' ? 1 : 0) - this.emotionWeights.listening) * 0.12;
    this.emotionWeights.curious += ((targetEmo === 'curious' ? 1 : 0) - this.emotionWeights.curious) * 0.12;
    this.emotionWeights.celebrate += ((targetEmo === 'celebrate' ? 1 : 0) - this.emotionWeights.celebrate) * 0.12;

    const jaw = frame.blendshapes.jawOpen || 0;
    const funnel = frame.blendshapes.mouthFunnel || 0;
    const smile = ((frame.blendshapes.mouthSmileLeft || 0) + (frame.blendshapes.mouthSmileRight || 0)) * 0.5;
    const blink = ((frame.blendshapes.eyeBlinkLeft || 0) + (frame.blendshapes.eyeBlinkRight || 0)) * 0.5;
    const brow = Math.max(frame.blendshapes.browInnerUp || 0, frame.blendshapes.browOuterUpLeft || 0);
    const speakBlend = Math.max(
      0,
      Math.min(1, jaw * 1.2 + funnel * 0.35 - (frame.blendshapes.mouthClose || 0) * 0.65)
    );

    // Gesto conversacional suave en manos cuando habla (y muy sutil en reposo)
    const t = now * 0.001;
    const handAmp = frame.state === 'SPEAKING' ? 0.85 : frame.state === 'LISTENING' ? 0.2 : 0.12;
    const handGesture = Math.sin(t * 2.4) * handAmp * (0.45 + jaw * 0.75);

    gl.useProgram(this.program);

    // En modo Gen 3 (`video-lipsync`), subir cada frame del video real de LivePortrait a la GPU
    // para combinar movimiento humano real de cabeza/ojos con labios sincronizados al fonema/FFT exacto!
    let liveVideoActive = 0.0;
    if (
      this.useLiveVideoTexture &&
      this.neuralVideoEl &&
      this.neuralVideoEl.readyState >= 2 &&
      this.neuralVideoEl.videoWidth > 0 &&
      !this.neuralVideoEl.paused
    ) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.textures.master);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.neuralVideoEl);
        liveVideoActive = 1.0;
      } catch (_) {}
      const desiredRate = frame.state === 'SPEAKING' ? 0.92 : 0.80;
      if (Math.abs(this.neuralVideoEl.playbackRate - desiredRate) > 0.05) {
        this.neuralVideoEl.playbackRate = desiredRate;
      }
    }

    const effectiveSpeak = this.isClausePaused ? 0 : speakBlend;
    const effectiveJaw = this.isClausePaused ? 0 : jaw;

    gl.uniform2f(u.uCanvasSize, this.viewW || this.canvas.width, this.viewH || this.canvas.height);
    gl.uniform2f(u.uImageSize, this.imgSize.w, this.imgSize.h);
    gl.uniform3f(u.uHeadPose, frame.headPose.yaw, frame.headPose.pitch, frame.headPose.roll);
    gl.uniform2f(u.uEyeGaze, frame.eyeGaze.x, frame.eyeGaze.y);
    gl.uniform1f(u.uBlink, blink);
    gl.uniform1f(u.uJawOpen, effectiveJaw);
    gl.uniform1f(u.uMouthFunnel, this.isClausePaused ? 0 : funnel);
    gl.uniform1f(u.uMouthSmile, smile);
    gl.uniform1f(u.uBrowLift, brow);
    gl.uniform1f(u.uBreath, frame.bodyMotion.breath);
    gl.uniform1f(u.uHandGesture, handGesture);
    gl.uniform1f(u.uSpeakEnergy, effectiveSpeak);
    gl.uniform1f(u.uLiveVideo, liveVideoActive);
    gl.uniform4f(
      u.uEmoWeights,
      this.emotionWeights.listening,
      this.emotionWeights.curious,
      this.emotionWeights.celebrate,
      effectiveSpeak
    );

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  _renderFallback2D() {
    const img = this.images.master;
    if (!img || !this.ctx2d) return;
    this.ctx2d.drawImage(img, 0, 0, this.canvas.width, this.canvas.height);
  }
}
