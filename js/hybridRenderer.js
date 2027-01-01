/**
 * Motor Visual Híbrido Premium v5.0 ($0 — Living Studio GPU + Motion Graph + LAM 3DGS)
 *
 * Salto Premium (60 FPS en iPhone, iPad y Windows PC):
 * 1. Modo por defecto `living-studio` (Presencia Viva Premium):
 *    - Usa SOLO 6 unidades de textura WebGL (compatible con 100% de GPUs móviles y PC)
 *      vinculando dinámicamente hasta 10 placas fotográficas pixel-locked de Nano Banana:
 *      master, listening, empathy, curious, celebrate, think, blink, speaking, look_left, look_right.
 *    - Mirada fotográfica real: cambia iris/párpados reales entre look_left / centro / look_right / think
 *      sin estirar píxeles ni generar ojos artificiales.
 *    - Deformación anatómica jerárquica 2.5D con fondo de estudio 100% CONGELADO:
 *      • Torso/clavícula: respiración biológica variable (3.8–4.7 s) + balanceo postural suave.
 *      • Cabeza/cuello: paralaje 2.5D de giro (yaw) + asentimiento (pitch) + inclinación empática (roll)
 *        montado jerárquicamente sobre el torso (coordinación "Ojos lideran a la Cabeza").
 *      • Manos asimétricas: micro-gestos suaves al explicar, reposo sereno al escuchar.
 * 2. Modo `neural-video` (Grafo de Clips LivePortrait):
 *    - Pool persistente de 2 capas `<video>` sin parpadeo negro en iOS Safari con auto-descubrimiento
 *      de los 10 micro-clips en `assets/tutor/`.
 * 3. Modo `lam-3dgs`: Avatar 3D Gaussian Splatting opcional (.zip).
 */

import { AVATAR_ASSETS } from './config.js?v=50';
import { MotionGraphController } from './motionGraph.js?v=50';

const LAM_CDN_URL = 'https://esm.sh/gaussian-splat-renderer-for-lam@latest';

const VERTEX_SHADER_SRC = `
  attribute vec2 aPos;
  varying vec2 vUv;
  void main() {
    vUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }
`;

// Fragment Shader Anatómico Jerárquico v5.0:
// Fondo 100% bloqueado + 6 samplers dinámicos para 10 placas fotográficas reales + mirada fotográfica
const FRAGMENT_SHADER_SRC = `
  precision highp float;

  varying vec2 vUv;

  uniform sampler2D uMaster;    // TEXTURE0: tutor_master.jpg
  uniform sampler2D uExprA;     // TEXTURE1: expresión primaria activa (listening/empathy/curious/celebrate/think)
  uniform sampler2D uExprB;     // TEXTURE2: expresión secundaria en transición
  uniform sampler2D uGazeTex;   // TEXTURE3: mirada fotográfica real (look_left / look_right / think)
  uniform sampler2D uBlinkTex;  // TEXTURE4: tutor_blink.jpg
  uniform sampler2D uSpeakTex;  // TEXTURE5: tutor_speaking.jpg

  uniform vec2 uCanvasSize;
  uniform vec2 uImageSize;

  // Parámetros biomecánicos de KinesicsEngine (Regla del 30%: sutil y elegante)
  uniform vec3 uHeadPose;      // x=yaw, y=pitch, z=roll
  uniform vec2 uEyeGaze;       // x, y en [-1, 1]
  uniform float uGazeBlend;    // 0..1 peso fotográfico de uGazeTex dentro de los ojos
  uniform float uBlink;        // 0..1
  uniform float uJawOpen;      // 0..1
  uniform float uMouthFunnel;  // 0..1
  uniform float uMouthSmile;   // 0..1
  uniform float uBrowLift;     // 0..1
  uniform vec3 uTorsoMotion;   // x=breath(0..1), y=swayX, z=lean
  uniform vec2 uHands;         // x=leftHand, y=rightHand
  uniform vec3 uExprWeights;   // x=weightExprA, y=weightExprB, z=speakAlpha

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
    // 1. Encuadre cinematográfico adaptativo:
    //    - En iPhone/iPad vertical (viewAspect <= 1.05): pantalla completa 100% cover centrada en Sofía.
    //    - En PC Windows / iPad horizontal (viewAspect > 1.05): plano medio elegante (contain) mostrando rostro, hombros y manos con viñeta suave.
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

    // 2. JERARQUÍA ANATÓMICA (Pared, ventana izquierda, estante y plantas = peso 0.0 => 100% INMÓVILES)

    // A) Torso superior, clavícula y hombros: respiración biológica + balanceo postural suave
    float torsoCore = ellipseMask(baseUv, vec2(0.505, 0.59), vec2(0.265, 0.23), 0.56);
    float shoulderL = ellipseMask(baseUv, vec2(0.31, 0.52), vec2(0.11, 0.13), 0.62);
    float shoulderR = ellipseMask(baseUv, vec2(0.71, 0.52), vec2(0.11, 0.13), 0.62);
    float bodyUpperMask = clamp(torsoCore + (shoulderL + shoulderR) * 0.55, 0.0, 1.0);

    float breathDelta = uTorsoMotion.x - 0.5;
    float swayX = uTorsoMotion.y;
    float lean = uTorsoMotion.z;

    sampleUv.y += breathDelta * 0.0072 * bodyUpperMask;
    sampleUv.x -= (baseUv.x - 0.505) * (breathDelta * 0.011 + lean * 0.08) * bodyUpperMask;
    sampleUv.x -= swayX * 0.55 * bodyUpperMask;

    // B) Manos y antebrazos asimétricos (micro-gestos suaves al hablar, calma en reposo)
    float leftHandMask  = ellipseMask(baseUv, vec2(0.365, 0.768), vec2(0.125, 0.085), 0.58);
    float rightHandMask = ellipseMask(baseUv, vec2(0.625, 0.772), vec2(0.132, 0.085), 0.58);
    sampleUv.y += uHands.x * 0.0125 * leftHandMask;
    sampleUv.x -= uHands.x * 0.0065 * leftHandMask;
    sampleUv.y += uHands.y * 0.0120 * rightHandMask;
    sampleUv.x += uHands.y * 0.0070 * rightHandMask;

    // C) Cabeza y cuello (jerárquico: hereda respiración/balanceo del torso + paralaje 2.5D de giro)
    // Calibrado para morir suavemente antes de la viga de madera (x=0.27) => fondo 100% estable
    vec2 neckPivot = vec2(0.490, 0.402);
    float headOuter = ellipseMask(baseUv, vec2(0.502, 0.222), vec2(0.195, 0.175), 0.52);
    float neckMask  = ellipseMask(baseUv, vec2(0.492, 0.365), vec2(0.095, 0.075), 0.68);
    float headTotal = clamp(headOuter + neckMask * 0.48, 0.0, 1.0);

    // Núcleo facial interno para ilusión de volumen 2.5D al girar ligeramente la cabeza (yaw)
    float faceCore  = ellipseMask(baseUv, vec2(0.480, 0.258), vec2(0.128, 0.118), 0.58);

    // Heredar micro-vaivén del torso + rotación de cabeza sobre pivote del cuello
    sampleUv.x -= swayX * 0.75 * headTotal;
    sampleUv.y += breathDelta * 0.0038 * headTotal;

    float headRoll = -uHeadPose.z * 0.72 * headTotal;
    sampleUv = rotateAround(sampleUv, neckPivot, headRoll);

    // Paralaje 2.5D: nariz/ojos/boca se desplazan ligeramente más que el contorno craneal
    float yawShift = uHeadPose.x * (0.022 * headTotal + 0.016 * faceCore);
    sampleUv.x -= yawShift;
    sampleUv.x += (baseUv.x - 0.480) * uHeadPose.x * 0.035 * faceCore;
    sampleUv.y -= uHeadPose.y * (0.032 * headTotal + 0.014 * faceCore);

    // Espacio facial unificado para micro-facciones internas
    vec2 faceUv = sampleUv;

    // D) Cejas: elevación sutil en énfasis vocal, empatía y curiosidad
    float browMask = ellipseMask(faceUv, vec2(0.478, 0.200), vec2(0.120, 0.030), 0.66);
    sampleUv.y += uBrowLift * 0.0068 * browMask;

    // E) Micro-desplazamiento sutil de iris (complementa a uGazeTex fotográfico sin estirar)
    float leftIris  = ellipseMask(faceUv, vec2(0.422, 0.236), vec2(0.026, 0.016), 0.64);
    float rightIris = ellipseMask(faceUv, vec2(0.526, 0.230), vec2(0.026, 0.016), 0.64);
    float irisMask = clamp(leftIris + rightIris, 0.0, 1.0) * (1.0 - uBlink);
    sampleUv.x -= uEyeGaze.x * 0.0032 * irisMask;
    sampleUv.y -= uEyeGaze.y * 0.0026 * irisMask;

    // F) Mandíbula y comisuras labiales (apertura fonética + redondeo O/U + sonrisa suave)
    float lowerJawMask  = ellipseMask(faceUv, vec2(0.482, 0.326), vec2(0.074, 0.050), 0.64);
    float lipCornerMask = ellipseMask(faceUv, vec2(0.482, 0.311), vec2(0.078, 0.032), 0.64);
    sampleUv.y -= uJawOpen * 0.0155 * lowerJawMask * smoothstep(0.292, 0.335, faceUv.y);
    float lipWidthDelta = (uMouthFunnel * 0.078) - (uMouthSmile * 0.032);
    sampleUv.x += (faceUv.x - 0.482) * lipWidthDelta * lipCornerMask;

    vec2 finalUv = clamp(sampleUv, 0.001, 0.999);

    // 3. COMPOSICIÓN FOTOGRÁFICA MULTI-PLACA (SOLO EN ZONA FACIAL => CERO PARPADEO EN FONDO)
    vec3 colBase  = texture2D(uMaster, finalUv).rgb;
    vec3 colExprA = texture2D(uExprA, finalUv).rgb;
    vec3 colExprB = texture2D(uExprB, finalUv).rgb;
    vec3 colGaze  = texture2D(uGazeTex, finalUv).rgb;
    vec3 colBlink = texture2D(uBlinkTex, finalUv).rgb;
    vec3 colSpeak = texture2D(uSpeakTex, finalUv).rgb;

    float faceRegion = ellipseMask(faceUv, vec2(0.482, 0.266), vec2(0.168, 0.136), 0.56);

    vec3 col = colBase;
    col = mix(col, colExprA, clamp(uExprWeights.x * faceRegion, 0.0, 0.95));
    col = mix(col, colExprB, clamp(uExprWeights.y * faceRegion, 0.0, 0.95));

    // Mirada fotográfica real (look_left / look_right / think) strictly dentro de la banda ocular
    float eyeBox = ellipseMask(faceUv, vec2(0.474, 0.233), vec2(0.114, 0.034), 0.58);
    float gazeAlpha = clamp(uGazeBlend * eyeBox * (1.0 - uBlink), 0.0, 0.92);
    col = mix(col, colGaze, gazeAlpha);

    // Sincronía labial fotográfica (mezcla limpia solo sobre labios/boca)
    float mouthRegion = ellipseMask(faceUv, vec2(0.482, 0.311), vec2(0.088, 0.052), 0.58);
    col = mix(col, colSpeak, clamp(uExprWeights.z * mouthRegion, 0.0, 0.92));

    // Parpadeo fotográfico real
    float eyeBlinkStrip = ellipseMask(faceUv, vec2(0.474, 0.233), vec2(0.122, 0.038), 0.62);
    col = mix(col, colBlink, clamp(uBlink * eyeBlinkStrip, 0.0, 0.98));

    // 4. Micro-brillo corneal dinámico sutil acompañando la mirada viva
    float catchL = 1.0 - smoothstep(0.0, 0.0038, length(faceUv - (vec2(0.425, 0.234) + uEyeGaze * vec2(0.0042, 0.0022))));
    float catchR = 1.0 - smoothstep(0.0, 0.0038, length(faceUv - (vec2(0.529, 0.228) + uEyeGaze * vec2(0.0042, 0.0022))));
    col += vec3(0.18) * (catchL + catchR) * (1.0 - uBlink);

    // 5. Degradado inferior sutil solo para subtítulos + viñeta lateral elegante en pantallas panorámicas PC
    float lowerGrad = (1.0 - smoothstep(0.0, 0.22, vUv.y)) * 0.30;
    col *= (1.0 - lowerGrad);
    vec3 studioBg = mix(vec3(0.055, 0.06, 0.09), vec3(0.14, 0.12, 0.16), 1.0 - smoothstep(0.2, 0.9, length(vUv - vec2(0.5, 0.62))));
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
    this.imgSize = { w: 768, h: 1024 };
    this.loaded = false;
    this.lamRenderer = null;

    // Pesos suavizados para las 5 placas emocionales (listening, empathy, curious, celebrate, think)
    this.exprWeights = {
      listening: 0,
      empathy: 0,
      curious: 0,
      celebrate: 0,
      think: 0,
    };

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

    // Descubrir clips reales en segundo plano para el Grafo de Movimiento (sin bloquear arranque)
    this.motionGraph.discoverClips().catch(() => {});

    if (preferredMode === 'lam-3dgs') {
      const ok = await this.enableLam3DGS('./assets/tutor/tutor_3dgs.zip');
      if (!ok) this.setMode('living-studio');
    } else if (preferredMode === 'neural-video') {
      await this.motionGraph.discoverClips();
      this.setMode(this.motionGraph.ready ? 'neural-video' : 'living-studio');
    } else {
      // Por defecto: Presencia Viva Premium (60 FPS WebGL con seguimiento ocular + 10 placas + kinesia)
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
      'uMaster', 'uExprA', 'uExprB', 'uGazeTex', 'uBlinkTex', 'uSpeakTex',
      'uCanvasSize', 'uImageSize', 'uHeadPose', 'uEyeGaze', 'uGazeBlend',
      'uBlink', 'uJawOpen', 'uMouthFunnel', 'uMouthSmile', 'uBrowLift',
      'uTorsoMotion', 'uHands', 'uExprWeights',
    ];
    for (const name of uNames) {
      this.uniforms[name] = gl.getUniformLocation(prog, name);
    }

    // Asignar unidades fijas 0..5 (solo 6 samplers => 100% compatible con cualquier GPU móvil)
    gl.uniform1i(this.uniforms.uMaster, 0);
    gl.uniform1i(this.uniforms.uExprA, 1);
    gl.uniform1i(this.uniforms.uExprB, 2);
    gl.uniform1i(this.uniforms.uGazeTex, 3);
    gl.uniform1i(this.uniforms.uBlinkTex, 4);
    gl.uniform1i(this.uniforms.uSpeakTex, 5);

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
    // Compatibilidad con ajustes guardados anteriores ('living-25d', 'video-lipsync', 'auto')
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

    // 1. Actualizar suavemente pesos de las 5 placas de micro-expresión (base + overlay social recíproco)
    const baseEmo = frame.emotion === 'speaking' ? 'warm' : frame.emotion;
    const social = frame.socialOverlay || { expression: null, strength: 0 };

    for (const key of Object.keys(this.exprWeights)) {
      let target = baseEmo === key ? 0.85 : 0;
      if (social.expression === key && social.strength > 0.01) {
        target = Math.max(target, social.strength);
      }
      this.exprWeights[key] += (target - this.exprWeights[key]) * 0.085;
    }

    // Elegir las 2 expresiones activas con mayor peso para enlazar a TEXTURE1 y TEXTURE2
    const rankedExpr = Object.entries(this.exprWeights).sort((a, b) => b[1] - a[1]);
    const [exprAKey, exprAWeight] = rankedExpr[0];
    const [exprBKey, exprBWeight] = rankedExpr[1];

    // 2. Elegir placa de mirada fotográfica real (lookLeft / lookRight / think) según dirección ocular
    const ex = frame.eyeGaze.x || 0;
    const ey = frame.eyeGaze.y || 0;
    let gazeKey = 'master';
    let gazeBlend = 0;

    if ((frame.gazeAversionActive || ey < -0.22) && this.textures.think) {
      gazeKey = 'think';
      gazeBlend = Math.min(0.92, Math.max(Math.abs(ey) * 1.8, frame.gazeAversionActive ? 0.85 : 0));
    } else if (ex < -0.06 && this.textures.lookLeft) {
      gazeKey = 'lookLeft';
      gazeBlend = Math.min(0.92, Math.abs(ex) * 1.15);
    } else if (ex > 0.06 && this.textures.lookRight) {
      gazeKey = 'lookRight';
      gazeBlend = Math.min(0.92, Math.abs(ex) * 1.15);
    }

    // 3. Calcular visema labial y micro-expresiones de cejas/parpadeo
    const jaw = this.isClausePaused ? 0 : (frame.blendshapes.jawOpen || 0);
    const funnel = this.isClausePaused ? 0 : (frame.blendshapes.mouthFunnel || 0);
    const smile = ((frame.blendshapes.mouthSmileLeft || 0) + (frame.blendshapes.mouthSmileRight || 0)) * 0.5;
    const blink = ((frame.blendshapes.eyeBlinkLeft || 0) + (frame.blendshapes.eyeBlinkRight || 0)) * 0.5;
    const brow = Math.max(frame.blendshapes.browInnerUp || 0, frame.blendshapes.browOuterUpLeft || 0);
    const speakAlpha = this.isClausePaused
      ? 0
      : Math.max(0, Math.min(0.92, jaw * 1.15 + funnel * 0.35 - (frame.blendshapes.mouthClose || 0) * 0.6));

    // 4. Enlazar las 6 texturas activas
    gl.useProgram(this.program);

    const bindTex = (unit, key) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, this.textures[key] || this.textures.master);
    };
    bindTex(0, 'master');
    bindTex(1, exprAKey);
    bindTex(2, exprBKey);
    bindTex(3, gazeKey);
    bindTex(4, 'blink');
    bindTex(5, 'speaking');

    // 5. Subir uniforms biomecánicos
    gl.uniform2f(u.uCanvasSize, this.viewW || this.canvas.width, this.viewH || this.canvas.height);
    gl.uniform2f(u.uImageSize, this.imgSize.w, this.imgSize.h);
    gl.uniform3f(u.uHeadPose, frame.headPose.yaw, frame.headPose.pitch, frame.headPose.roll);
    gl.uniform2f(u.uEyeGaze, ex, ey);
    gl.uniform1f(u.uGazeBlend, gazeBlend);
    gl.uniform1f(u.uBlink, blink);
    gl.uniform1f(u.uJawOpen, jaw);
    gl.uniform1f(u.uMouthFunnel, funnel);
    gl.uniform1f(u.uMouthSmile, smile);
    gl.uniform1f(u.uBrowLift, brow);
    gl.uniform3f(u.uTorsoMotion, frame.bodyMotion.breath, frame.bodyMotion.swayX || 0, frame.bodyMotion.lean || 0);
    gl.uniform2f(u.uHands, frame.hands?.left || 0, frame.hands?.right || 0);
    gl.uniform3f(u.uExprWeights, exprAWeight, exprBWeight, speakAlpha);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  _renderFallback2D() {
    const img = this.images.master;
    if (!img || !this.ctx2d) return;
    this.ctx2d.drawImage(img, 0, 0, this.canvas.width, this.canvas.height);
  }
}
