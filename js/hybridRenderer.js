/**
 * Motor Visual Híbrido Premium v5.1 ($0 — Living Studio GPU Cero-Deformación + Motion Graph + LAM 3DGS)
 *
 * Corrección VFX Senior (v5.1):
 * - CERO deformación UV sobre labios, dientes, mandíbula, ojos o cejas (elimina por completo
 *   cualquier efecto de boca estirada, dientes deformados o doble labio).
 * - Sincronía labial 100% FOTOGRÁFICA con escalera progresiva de 4 placas pixel-locked (864x1152):
 *     closed (tutor_listening) <-> mid E/I (tutor_mouth_mid) <-> open A (tutor_speaking) / O-U (tutor_mouth_o)
 *   sobre una máscara de boca+mentón calibrada al píxel exacto (`y=0.274..0.406`, cero cortes en mentón).
 * - Mirada fotográfica real (`lookLeft`, `lookRight`, `think`, `blink`) calibrada al píxel exacto (`y=0.222..0.253`).
 * - Movimiento corporal rígido/orgánico sutil en torso (respiración 3.8–4.7 s), cabeza (seguimiento
 *   suave + asentimientos + inclinación empática) y manos asimétricas, con el fondo 100% congelado.
 */

import { AVATAR_ASSETS } from './config.js?v=60';
import { MotionGraphController } from './motionGraph.js?v=60';

const LAM_CDN_URL = 'https://esm.sh/gaussian-splat-renderer-for-lam@latest';

const VERTEX_SHADER_SRC = `
  attribute vec2 aPos;
  varying vec2 vUv;
  void main() {
    vUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }
`;

// Fragment Shader Fotográfico v5.1 — 6 samplers GPU, CERO warping en labios/dientes/ojos
const FRAGMENT_SHADER_SRC = `
  precision highp float;

  varying vec2 vUv;

  uniform sampler2D uMaster;     // TEXTURE0: tutor_master.jpg
  uniform sampler2D uExprTex;    // TEXTURE1: expresión coherente activa (listening/empathy/curious/celebrate/think)
  uniform sampler2D uGazeTex;    // TEXTURE2: mirada fotográfica real (lookLeft / lookRight / think)
  uniform sampler2D uBlinkTex;   // TEXTURE3: tutor_blink.jpg
  uniform sampler2D uMouthFrom;  // TEXTURE4: placa labial fotográfica A (closed o mid)
  uniform sampler2D uMouthTo;    // TEXTURE5: placa labial fotográfica B (mid, open A u O/U)

  uniform vec2 uCanvasSize;
  uniform vec2 uImageSize;

  uniform vec3 uHeadPose;        // x=yaw, y=pitch, z=roll (rígido, sutil)
  uniform vec2 uEyeGaze;         // x, y en [-1, 1]
  uniform float uExprWeight;     // 0..1 peso de expresión facial activa
  uniform float uGazeBlend;      // 0..1 peso fotográfico de uGazeTex dentro de ojos
  uniform float uBlink;          // 0..1
  uniform float uMouthActive;    // 0..1 control exclusivo de escalera labial al hablar
  uniform float uMouthMix;       // 0..1 transición limpia entre uMouthFrom y uMouthTo
  uniform vec3 uTorsoMotion;     // x=breath(0..1), y=swayX, z=lean
  uniform vec2 uHands;           // x=leftHand, y=rightHand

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
    // 1. Encuadre adaptativo: pantalla completa en iPhone/iPad vertical, plano medio con viñeta en PC
    float viewAspect = uCanvasSize.x / max(1.0, uCanvasSize.y);
    float imgAspect = uImageSize.x / max(1.0, uImageSize.y);

    vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
    float outOfFrame = 0.0;
    if (viewAspect > 1.05) {
      float scaleX = viewAspect / imgAspect;
      uv.x = (uv.x - 0.5) * scaleX + 0.5;
      float edgeX = smoothstep(0.0, 0.035, uv.x) * (1.0 - smoothstep(0.965, 1.0, uv.x));
      outOfFrame = 1.0 - edgeX;
    } else if (viewAspect > imgAspect) {
      float scaleY = imgAspect / viewAspect;
      uv.y = uv.y * scaleY + (1.0 - scaleY) * 0.14;
    } else {
      float scaleX = viewAspect / imgAspect;
      uv.x = uv.x * scaleX + (1.0 - scaleX) * 0.49;
    }

    vec2 baseUv = clamp(uv, 0.001, 0.999);
    vec2 sampleUv = baseUv;

    // 2. MOVIMIENTO CORPORAL ORGÁNICO SUTIL (FONDO 100% CONGELADO, CERO DEFORMACIÓN INTERNA EN ROSTRO)

    // A) Respiración biológica en pecho/hombros + balanceo postural suave
    float torsoCore = ellipseMask(baseUv, vec2(0.505, 0.59), vec2(0.260, 0.225), 0.56);
    float shoulderL = ellipseMask(baseUv, vec2(0.315, 0.52), vec2(0.105, 0.125), 0.62);
    float shoulderR = ellipseMask(baseUv, vec2(0.705, 0.52), vec2(0.105, 0.125), 0.62);
    float bodyUpperMask = clamp(torsoCore + (shoulderL + shoulderR) * 0.50, 0.0, 1.0);

    float breathDelta = uTorsoMotion.x - 0.5;
    float swayX = uTorsoMotion.y;
    float lean = uTorsoMotion.z;

    sampleUv.y += breathDelta * 0.0062 * bodyUpperMask;
    sampleUv.x -= (baseUv.x - 0.505) * (breathDelta * 0.009 + lean * 0.06) * bodyUpperMask;
    sampleUv.x -= swayX * 0.45 * bodyUpperMask;

    // B) Manos asimétricas (micro-gesto conversacional elegante al hablar)
    float leftHandMask  = ellipseMask(baseUv, vec2(0.365, 0.768), vec2(0.122, 0.082), 0.58);
    float rightHandMask = ellipseMask(baseUv, vec2(0.625, 0.772), vec2(0.128, 0.082), 0.58);
    sampleUv.y += uHands.x * 0.0100 * leftHandMask;
    sampleUv.x -= uHands.x * 0.0050 * leftHandMask;
    sampleUv.y += uHands.y * 0.0095 * rightHandMask;
    sampleUv.x += uHands.y * 0.0055 * rightHandMask;

    // C) Cabeza rígida uniforme (hereda respiración del torso + giro/inclinación/asentimiento sutil)
    //    Usar peso uniforme 1.0 dentro de todo el rostro preserva 100% la geometría exacta de ojos/labios/dientes.
    vec2 neckPivot = vec2(0.490, 0.404);
    float headOuter = ellipseMask(baseUv, vec2(0.498, 0.228), vec2(0.190, 0.174), 0.44);
    float neckMask  = ellipseMask(baseUv, vec2(0.492, 0.368), vec2(0.095, 0.072), 0.64);
    float headRigid = clamp(headOuter + neckMask * 0.45, 0.0, 1.0);

    sampleUv.x -= swayX * 0.55 * headRigid;
    sampleUv.y += breathDelta * 0.0032 * headRigid;

    float headRoll = -uHeadPose.z * 0.65 * headRigid;
    sampleUv = rotateAround(sampleUv, neckPivot, headRoll);
    sampleUv.x -= uHeadPose.x * 0.020 * headRigid;
    sampleUv.y -= uHeadPose.y * 0.028 * headRigid;

    // NOTA VFX: CERO deformación UV en boca, dientes, mandíbula, ojos o cejas.
    vec2 faceUv = clamp(sampleUv, 0.001, 0.999);

    // 3. COMPOSICIÓN FOTOGRÁFICA MULTI-PLACA CALIBRADA AL PÍXEL EXACTO (864x1152)
    vec3 colBase  = texture2D(uMaster, faceUv).rgb;
    vec3 colExpr  = texture2D(uExprTex, faceUv).rgb;
    vec3 colGaze  = texture2D(uGazeTex, faceUv).rgb;
    vec3 colBlink = texture2D(uBlinkTex, faceUv).rgb;

    // Máscara de rostro completo (cubre cejas, ojos, mejillas, labios y mentón completo y=0.18..0.39)
    float faceRegion = ellipseMask(faceUv, vec2(0.480, 0.286), vec2(0.155, 0.132), 0.45);
    vec3 col = mix(colBase, colExpr, clamp(uExprWeight * faceRegion, 0.0, 1.0));

    // Mirada fotográfica real (calibrada al diffBox real x=[0.417..0.542], y=[0.229..0.243])
    float eyeBox = ellipseMask(faceUv, vec2(0.479, 0.236), vec2(0.092, 0.025), 0.52);
    float gazeAlpha = clamp(uGazeBlend * eyeBox * (1.0 - uBlink), 0.0, 0.95);
    col = mix(col, colGaze, gazeAlpha);

    // Parpadeo fotográfico real (calibrado al diffBox real x=[0.398..0.565], y=[0.222..0.253])
    float eyeBlinkStrip = ellipseMask(faceUv, vec2(0.481, 0.237), vec2(0.105, 0.030), 0.50);
    col = mix(col, colBlink, clamp(uBlink * eyeBlinkStrip, 0.0, 0.98));

    // Escalera labial 100% fotográfica al hablar (cubre labios + mentón completo y=0.276..0.404, debajo de la nariz)
    if (uMouthActive > 0.005) {
      vec3 colMouthA = texture2D(uMouthFrom, faceUv).rgb;
      vec3 colMouthB = texture2D(uMouthTo, faceUv).rgb;
      float crispMix = smoothstep(0.12, 0.88, clamp(uMouthMix, 0.0, 1.0));
      vec3 colMouth = mix(colMouthA, colMouthB, crispMix);

      float mouthEllipse = ellipseMask(faceUv, vec2(0.480, 0.334), vec2(0.112, 0.074), 0.44);
      float belowNose = smoothstep(0.274, 0.292, faceUv.y);
      float mouthChinMask = mouthEllipse * belowNose;
      col = mix(col, colMouth, clamp(uMouthActive * mouthChinMask, 0.0, 1.0));
    }

    // 4. Micro-brillo corneal muy sutil siguiendo la mirada
    float catchL = 1.0 - smoothstep(0.0, 0.0034, length(faceUv - (vec2(0.425, 0.235) + uEyeGaze * vec2(0.0035, 0.0018))));
    float catchR = 1.0 - smoothstep(0.0, 0.0034, length(faceUv - (vec2(0.529, 0.229) + uEyeGaze * vec2(0.0035, 0.0018))));
    col += vec3(0.14) * (catchL + catchR) * (1.0 - uBlink);

    // 5. Degradado inferior sutil para subtítulos + viñeta lateral elegante en PC panorámico
    float lowerGrad = (1.0 - smoothstep(0.0, 0.22, vUv.y)) * 0.30;
    col *= (1.0 - lowerGrad);
    vec3 studioBg = mix(
      vec3(0.055, 0.06, 0.09),
      vec3(0.14, 0.12, 0.16),
      1.0 - smoothstep(0.2, 0.9, length(vUv - vec2(0.5, 0.62)))
    );
    col = mix(col, studioBg, clamp(outOfFrame, 0.0, 1.0));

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
    this.isClausePaused = false;

    this.motionGraph = new MotionGraphController(this.neuralVideoEl, this.speakVideoEl);

    this.gl = null;
    this.ctx2d = null;
    this.program = null;
    this.uniforms = {};
    this.textures = {};

    this.activeMode = 'living-studio'; // 'living-studio' | 'neural-video' | 'lam-3dgs'
    this.images = {};
    this.imgSize = { w: 864, h: 1152 };
    this.loaded = false;
    this.lamRenderer = null;

    // Estado suave de expresión coherente (evita mezclar dos bocas opuestas a la vez)
    this.currentExprKey = 'listening';
    this.exprBlend = 0.7;
    this.mouthActiveBlend = 0;
    this.smoothJaw = 0;
    this.smoothFunnel = 0;

    this.running = false;
    this.rafId = null;
    this.lastFrame = null;

    this._handleResize = this._handleResize.bind(this);
    this._loop = this._loop.bind(this);
  }

  async init(preferredMode = 'living-studio') {
    await this._preloadNanoBananaFrames();
    this._initWebGL();
    this._handleResize();
    window.addEventListener('resize', this._handleResize);

    this.motionGraph.discoverClips().catch(() => {});

    if (preferredMode === 'lam-3dgs') {
      const ok = await this.enableLam3DGS('./assets/tutor/tutor_3dgs.zip');
      if (!ok) this.setMode('living-studio');
    } else if (preferredMode === 'neural-video') {
      await this.motionGraph.discoverClips();
      this.setMode(this.motionGraph.ready ? 'neural-video' : 'living-studio');
    } else {
      this.setMode(this.gl && this.program ? 'living-studio' : 'neural-video');
    }

    this.running = true;
    this.rafId = requestAnimationFrame(this._loop);
  }

  destroy() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._handleResize);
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
      this.imgSize = { w: fallback.naturalWidth || 864, h: fallback.naturalHeight || 1152 };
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
      console.warn('[HybridRenderer] WebGL no disponible, usando fallback Canvas 2D.');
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

    const uNames = [
      'uMaster', 'uExprTex', 'uGazeTex', 'uBlinkTex', 'uMouthFrom', 'uMouthTo',
      'uCanvasSize', 'uImageSize', 'uHeadPose', 'uEyeGaze',
      'uExprWeight', 'uGazeBlend', 'uBlink', 'uMouthActive', 'uMouthMix',
      'uTorsoMotion', 'uHands',
    ];
    for (const name of uNames) {
      this.uniforms[name] = gl.getUniformLocation(prog, name);
    }

    gl.uniform1i(this.uniforms.uMaster, 0);
    gl.uniform1i(this.uniforms.uExprTex, 1);
    gl.uniform1i(this.uniforms.uGazeTex, 2);
    gl.uniform1i(this.uniforms.uBlinkTex, 3);
    gl.uniform1i(this.uniforms.uMouthFrom, 4);
    gl.uniform1i(this.uniforms.uMouthTo, 5);

    this._uploadAllTextures();
  }

  _uploadAllTextures() {
    if (!this.gl || !this.loaded) return;
    const gl = this.gl;

    for (const [key, img] of Object.entries(this.images)) {
      if (!img) continue;
      const tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      this.textures[key] = tex;
    }
  }

  setMode(mode, labelNote = '') {
    const normalized = (mode === 'living-25d' || mode === 'video-lipsync' || mode === 'auto')
      ? 'living-studio'
      : mode;

    this.activeMode = normalized;
    const isCanvasMode = normalized === 'living-studio';

    this.canvas.classList.toggle('hidden', !isCanvasMode);
    this.lamContainer.classList.toggle('hidden', normalized !== 'lam-3dgs');
    this.motionGraph.setVisible(normalized === 'neural-video');

    if (normalized === 'neural-video') {
      this.motionGraph.ensurePlayback();
    }

    const labels = {
      'living-studio': 'Presencia Viva Premium (60 FPS)',
      'neural-video': 'Video Real (Grafo LivePortrait)',
      'lam-3dgs': '3D Gaussian (LAM)',
    };
    this.onModeChange(normalized, labelNote || labels[normalized] || normalized);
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
      console.warn('[HybridRenderer] Fallback a Presencia Viva Premium:', err);
      this.setMode('living-studio', 'Presencia Viva Premium');
      return false;
    }
  }

  ensureVideoPlayback() {
    this.motionGraph.ensurePlayback();
  }

  registerTrainedClip(slot, blob) {
    this.motionGraph.registerTrainedClip(slot, blob, this.activeMode === 'neural-video');
  }

  unregisterTrainedClip(slot) {
    this.motionGraph.unregisterTrainedClip(slot);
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
    this.behavior.setClausePaused(this.isClausePaused);
  }

  _loop(now) {
    if (!this.running) return;
    const frame = this.behavior.step(now);
    this.lastFrame = frame;

    if (this.activeMode === 'living-studio') {
      if (this.gl && this.program && this.loaded) {
        this._renderWebGL(frame);
      } else if (this.ctx2d) {
        this._renderFallback2D();
      }
    } else if (this.activeMode === 'lam-3dgs' && this.lamRenderer?.updateBlendshapes) {
      try {
        this.lamRenderer.updateBlendshapes(frame.blendshapes, frame.headPose);
      } catch (_) {}
    } else if (this.activeMode === 'neural-video') {
      this.motionGraph.update(frame, this.isClausePaused);
    }

    this.rafId = requestAnimationFrame(this._loop);
  }

  _renderWebGL(frame) {
    const gl = this.gl;
    const u = this.uniforms;

    // 1. Elegir UNA sola expresión coherente (evita mezclar dos bocas distintas a la vez)
    const social = frame.socialOverlay || { expression: null, strength: 0 };
    let desiredExpr = frame.emotion === 'speaking' ? 'warm' : frame.emotion;
    if (social.expression && social.strength > 0.35) {
      desiredExpr = social.expression;
    }

    // Cuando deseamos 'warm', mostramos master (sonrisa cálida); para las demás, su placa dedicada
    const targetTexKey = desiredExpr === 'warm' ? 'master' : desiredExpr;
    if (targetTexKey === 'master') {
      this.exprBlend += (0 - this.exprBlend) * 0.16;
    } else if (targetTexKey === this.currentExprKey) {
      this.exprBlend += (1 - this.exprBlend) * 0.16;
    } else {
      // Transición limpia pasando por master rápido en ~140 ms (nunca superpone dos emociones opuestas)
      this.exprBlend += (0 - this.exprBlend) * 0.24;
      if (this.exprBlend < 0.08) {
        this.currentExprKey = targetTexKey;
      }
    }

    // 2. Placa de mirada fotográfica real (lookLeft / lookRight / think)
    const ex = frame.eyeGaze.x || 0;
    const ey = frame.eyeGaze.y || 0;
    let gazeKey = 'master';
    let gazeBlend = 0;

    if ((frame.gazeAversionActive || ey < -0.22) && this.textures.think) {
      gazeKey = 'think';
      gazeBlend = Math.min(0.95, Math.max(Math.abs(ey) * 1.8, frame.gazeAversionActive ? 0.88 : 0));
    } else if (ex < -0.07 && this.textures.lookLeft) {
      gazeKey = 'lookLeft';
      gazeBlend = Math.min(0.95, Math.abs(ex) * 1.15);
    } else if (ex > 0.07 && this.textures.lookRight) {
      gazeKey = 'lookRight';
      gazeBlend = Math.min(0.95, Math.abs(ex) * 1.15);
    }

    // 3. Escalera Labial 100% Fotográfica de 4 estados (closed <-> mid <-> open A / rounded O-U)
    const isActivelySpeaking = frame.state === 'SPEAKING' && !this.isClausePaused;
    this.mouthActiveBlend += ((isActivelySpeaking ? 1 : 0) - this.mouthActiveBlend) * (isActivelySpeaking ? 0.35 : 0.22);

    const rawJaw = isActivelySpeaking ? (frame.blendshapes.jawOpen || 0) : 0;
    const rawFunnel = isActivelySpeaking ? Math.max(frame.blendshapes.mouthFunnel || 0, frame.blendshapes.mouthPucker || 0) : 0;
    this.smoothJaw += (rawJaw - this.smoothJaw) * 0.36;
    this.smoothFunnel += (rawFunnel - this.smoothFunnel) * 0.32;

    // Mapear apertura acústica/fonética a 2 placas ADYACENTES para CERO doble labio
    let mouthFromKey = 'listening';
    let mouthToKey = 'mouthMid';
    let mouthMix = 0;

    const openness = Math.max(0, Math.min(1, this.smoothJaw * 1.15 + this.smoothFunnel * 0.35));
    if (openness < 0.34) {
      // Cerrada (M/B/P/reposo) <-> Ligeramente abierta (E/I/S)
      mouthFromKey = 'listening';
      mouthToKey = 'mouthMid';
      mouthMix = openness / 0.34;
    } else if (this.smoothFunnel > 0.30) {
      // Ligeramente abierta <-> Vocal redondeada O/U
      mouthFromKey = 'mouthMid';
      mouthToKey = 'mouthO';
      mouthMix = Math.min(1, (openness - 0.34) / 0.50);
    } else {
      // Ligeramente abierta <-> Vocal abierta A
      mouthFromKey = 'mouthMid';
      mouthToKey = 'speaking';
      mouthMix = Math.min(1, (openness - 0.34) / 0.55);
    }

    const blink = ((frame.blendshapes.eyeBlinkLeft || 0) + (frame.blendshapes.eyeBlinkRight || 0)) * 0.5;

    // 4. Enlazar las 6 texturas GPU
    gl.useProgram(this.program);

    const bindTex = (unit, key) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, this.textures[key] || this.textures.master);
    };
    bindTex(0, 'master');
    bindTex(1, this.currentExprKey);
    bindTex(2, gazeKey);
    bindTex(3, 'blink');
    bindTex(4, mouthFromKey);
    bindTex(5, mouthToKey);

    // 5. Subir uniforms
    gl.uniform2f(u.uCanvasSize, this.viewW || this.canvas.width, this.viewH || this.canvas.height);
    gl.uniform2f(u.uImageSize, this.imgSize.w, this.imgSize.h);
    gl.uniform3f(u.uHeadPose, frame.headPose.yaw, frame.headPose.pitch, frame.headPose.roll);
    gl.uniform2f(u.uEyeGaze, ex, ey);
    gl.uniform1f(u.uExprWeight, this.exprBlend);
    gl.uniform1f(u.uGazeBlend, gazeBlend);
    gl.uniform1f(u.uBlink, blink);
    gl.uniform1f(u.uMouthActive, this.mouthActiveBlend);
    gl.uniform1f(u.uMouthMix, mouthMix);
    gl.uniform3f(u.uTorsoMotion, frame.bodyMotion.breath, frame.bodyMotion.swayX || 0, frame.bodyMotion.lean || 0);
    gl.uniform2f(u.uHands, frame.hands?.left || 0, frame.hands?.right || 0);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  _renderFallback2D() {
    const img = this.images.master;
    if (!img || !this.ctx2d) return;
    this.ctx2d.drawImage(img, 0, 0, this.canvas.width, this.canvas.height);
  }
}
