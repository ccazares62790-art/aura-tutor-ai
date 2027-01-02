/**
 * Motor Visual Híbrido Limpio v7.1 ($0 — Video Real Continuo + Presencia Ocular Pixel-Locked + LAM 3DGS)
 *
 * Principio estricto de calidad visual (v7.1):
 * - CERO fundidos/crossfades entre fotos estáticas con brazos o cabezas en distintas posiciones
 *   (evita por completo brazos fantasma, doble cabeza o efecto diapositiva).
 * - Modo por defecto `neural-video` (Video Real Fluido LivePortrait / Grafo Multi-Clip):
 *   reproduce movimiento humano neuronal continuo real a 25–30 FPS (`loop_idle.mp4`,
 *   `loop_speaking.mp4` y cualquier clip real generado en Studio/Colab) con transición limpia
 *   entre reposo y habla en la misma postura base (cero fantasmas).
 * - Modo opcional `living-studio` (Seguimiento Ocular Pixel-Locked):
 *   mantiene UNA sola postura corporal estable (`tutor_master.jpg`, cero cambio de brazos)
 *   con mirada fotográfica real (`lookLeft`/`lookRight`/`think`), parpadeo real, escalera
 *   labial fotográfica de 4 visemas (0% deformación UV) y respiración mínima sin tocar el fondo.
 * - Modo opcional `lam-3dgs`: Avatar 3D volumétrico real (.zip).
 */

import { AVATAR_ASSETS } from './config.js?v=70';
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

// Fragment Shader Limpio v7.1 — UNA postura corporal coherente (cero fantasmas),
// 0% deformación UV en rostro/labios/ojos, mirada y 4 visemas 100% fotográficos
const FRAGMENT_SHADER_SRC = `
  precision highp float;

  varying vec2 vUv;

  uniform sampler2D uMaster;     // TEXTURE0: tutor_master.jpg
  uniform sampler2D uExprTex;    // TEXTURE1: expresión coherente pixel-locked
  uniform sampler2D uGazeTex;    // TEXTURE2: mirada fotográfica real (lookLeft / lookRight / think)
  uniform sampler2D uBlinkTex;   // TEXTURE3: tutor_blink.jpg
  uniform sampler2D uMouthFrom;  // TEXTURE4: placa labial fotográfica A
  uniform sampler2D uMouthTo;    // TEXTURE5: placa labial fotográfica B

  uniform vec2 uCanvasSize;
  uniform vec2 uImageSize;

  uniform vec3 uHeadPose;        // movimiento muy contenido y rígido
  uniform vec2 uEyeGaze;         // x, y en [-1, 1]
  uniform float uExprWeight;     // 0..1
  uniform float uGazeBlend;      // 0..1
  uniform float uBlink;          // 0..1
  uniform float uMouthActive;    // 0..1
  uniform float uMouthMix;       // 0..1
  uniform vec3 uTorsoMotion;     // respiración ultra sutil sin tocar bordes del estudio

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

    // Respiración ultra limpia dentro del centro del pecho (0% deformación de fondo o mangas)
    float chestMask = ellipseMask(baseUv, vec2(0.50, 0.57), vec2(0.20, 0.17), 0.65);
    float breathDelta = uTorsoMotion.x - 0.5;
    sampleUv.y += breathDelta * 0.0045 * chestMask;

    // Micro-inclinación rígida muy contenida sobre cuello (sin deformar cabello contra la pared)
    vec2 neckPivot = vec2(0.490, 0.404);
    float headRigid = ellipseMask(baseUv, vec2(0.492, 0.238), vec2(0.170, 0.158), 0.50);
    sampleUv = rotateAround(sampleUv, neckPivot, -uHeadPose.z * 0.35 * headRigid);
    sampleUv.y -= uHeadPose.y * 0.014 * headRigid;

    vec2 faceUv = clamp(sampleUv, 0.001, 0.999);

    vec3 colBase  = texture2D(uMaster, faceUv).rgb;
    vec3 colExpr  = texture2D(uExprTex, faceUv).rgb;
    vec3 colGaze  = texture2D(uGazeTex, faceUv).rgb;
    vec3 colBlink = texture2D(uBlinkTex, faceUv).rgb;

    float faceRegion = ellipseMask(faceUv, vec2(0.480, 0.286), vec2(0.152, 0.130), 0.45);
    vec3 col = mix(colBase, colExpr, clamp(uExprWeight * faceRegion, 0.0, 1.0));

    // Mirada fotográfica real
    float eyeBox = ellipseMask(faceUv, vec2(0.479, 0.236), vec2(0.092, 0.025), 0.52);
    col = mix(col, colGaze, clamp(uGazeBlend * eyeBox * (1.0 - uBlink), 0.0, 0.95));

    // Parpadeo fotográfico real
    float eyeBlinkStrip = ellipseMask(faceUv, vec2(0.481, 0.237), vec2(0.105, 0.030), 0.50);
    col = mix(col, colBlink, clamp(uBlink * eyeBlinkStrip, 0.0, 0.98));

    // Escalera labial 100% fotográfica de 4 estados (cero deformación UV, mentón completo)
    if (uMouthActive > 0.005) {
      vec3 colMouthA = texture2D(uMouthFrom, faceUv).rgb;
      vec3 colMouthB = texture2D(uMouthTo, faceUv).rgb;
      float crispMix = smoothstep(0.12, 0.88, clamp(uMouthMix, 0.0, 1.0));
      vec3 colMouth = mix(colMouthA, colMouthB, crispMix);

      float mouthEllipse = ellipseMask(faceUv, vec2(0.480, 0.334), vec2(0.112, 0.074), 0.44);
      float belowNose = smoothstep(0.274, 0.292, faceUv.y);
      col = mix(col, colMouth, clamp(uMouthActive * mouthEllipse * belowNose, 0.0, 1.0));
    }

    float lowerGrad = (1.0 - smoothstep(0.0, 0.18, vUv.y)) * 0.22;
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

    this.activeMode = 'neural-video'; // Por defecto: Video Real Continuo (cero fantasmas)
    this.images = {};
    this.imgSize = { w: 864, h: 1152 };
    this.loaded = false;
    this.lamRenderer = null;

    this.currentExprKey = 'listening';
    this.exprBlend = 0.0;
    this.mouthActiveBlend = 0;
    this.smoothJaw = 0;
    this.smoothFunnel = 0;

    this.running = false;
    this.rafId = null;
    this.lastFrame = null;

    this._handleResize = this._handleResize.bind(this);
    this._loop = this._loop.bind(this);
  }

  async init(preferredMode = 'neural-video') {
    const hasVideo = await this.motionGraph.discoverClips();
    await this._preloadFacePlates();
    this._initWebGL();
    this._handleResize();
    window.addEventListener('resize', this._handleResize);

    if (preferredMode === 'lam-3dgs') {
      const ok = await this.enableLam3DGS('./assets/tutor/tutor_3dgs.zip');
      if (!ok) this.setMode(hasVideo ? 'neural-video' : 'living-studio');
    } else if (preferredMode === 'living-studio') {
      this.setMode(this.gl && this.program ? 'living-studio' : 'neural-video');
    } else {
      // Por defecto: Video Real Continuo (movimiento humano real sin fundidos fantasma)
      this.setMode(hasVideo ? 'neural-video' : 'living-studio');
    }

    this.running = true;
    this.rafId = requestAnimationFrame(this._loop);
  }

  destroy() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._handleResize);
  }

  triggerWelcomeWave() {
    // Mantenido como no-op seguro (evita fundidos fantasma de brazos estáticos)
  }

  async _preloadFacePlates() {
    const faceKeys = [
      'master', 'listening', 'empathy', 'think', 'blink',
      'speaking', 'mouthMid', 'mouthO', 'curious', 'celebrate', 'lookLeft', 'lookRight',
    ];
    const loadOne = (key) =>
      new Promise((resolve) => {
        const src = AVATAR_ASSETS[key];
        if (!src) return resolve(false);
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

    await Promise.all(faceKeys.map(loadOne));
    const fallback = this.images.master || Object.values(this.images)[0];
    if (fallback) {
      this.imgSize = { w: fallback.naturalWidth || 864, h: fallback.naturalHeight || 1152 };
      for (const k of faceKeys) {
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
      'uExprWeight', 'uGazeBlend', 'uBlink', 'uMouthActive', 'uMouthMix', 'uTorsoMotion',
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
    const normalized = mode === 'auto' ? 'neural-video' : (mode === 'living-25d' || mode === 'video-lipsync' ? 'living-studio' : mode);
    this.activeMode = normalized;

    this.canvas.classList.toggle('hidden', normalized !== 'living-studio');
    this.lamContainer.classList.toggle('hidden', normalized !== 'lam-3dgs');
    this.motionGraph.setVisible(normalized === 'neural-video');

    if (normalized === 'neural-video') {
      this.motionGraph.ensurePlayback();
    }

    const labels = {
      'neural-video': 'Video Real Continuo (LivePortrait)',
      'living-studio': 'Seguimiento Ocular Limpio (60 FPS)',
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
      console.warn('[HybridRenderer] Fallback a Video Real:', err);
      this.setMode('neural-video');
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

    if (this.activeMode === 'neural-video') {
      this.motionGraph.update(frame, this.isClausePaused);
    } else if (this.activeMode === 'living-studio') {
      if (this.gl && this.program && this.loaded) {
        this._renderWebGL(frame);
      } else if (this.ctx2d) {
        this._renderFallback2D();
      }
    } else if (this.activeMode === 'lam-3dgs' && this.lamRenderer?.updateBlendshapes) {
      try {
        this.lamRenderer.updateBlendshapes(frame.blendshapes, frame.headPose);
      } catch (_) {}
    }

    this.rafId = requestAnimationFrame(this._loop);
  }

  _renderWebGL(frame) {
    const gl = this.gl;
    const u = this.uniforms;

    const social = frame.socialOverlay || { expression: null, strength: 0 };
    let desiredExpr = frame.emotion === 'speaking' ? 'warm' : frame.emotion;
    if (social.expression && social.strength > 0.35) {
      desiredExpr = social.expression;
    }

    const targetTexKey = desiredExpr === 'warm' ? 'master' : desiredExpr;
    if (targetTexKey === 'master') {
      this.exprBlend += (0 - this.exprBlend) * 0.16;
    } else if (targetTexKey === this.currentExprKey) {
      this.exprBlend += (1 - this.exprBlend) * 0.16;
    } else {
      this.exprBlend += (0 - this.exprBlend) * 0.24;
      if (this.exprBlend < 0.08) this.currentExprKey = targetTexKey;
    }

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

    const isActivelySpeaking = frame.state === 'SPEAKING' && !this.isClausePaused;
    this.mouthActiveBlend += ((isActivelySpeaking ? 1 : 0) - this.mouthActiveBlend) * (isActivelySpeaking ? 0.35 : 0.22);

    const rawJaw = isActivelySpeaking ? (frame.blendshapes.jawOpen || 0) : 0;
    const rawFunnel = isActivelySpeaking ? Math.max(frame.blendshapes.mouthFunnel || 0, frame.blendshapes.mouthPucker || 0) : 0;
    this.smoothJaw += (rawJaw - this.smoothJaw) * 0.36;
    this.smoothFunnel += (rawFunnel - this.smoothFunnel) * 0.32;

    let mouthFromKey = 'listening';
    let mouthToKey = 'mouthMid';
    let mouthMix = 0;

    const openness = Math.max(0, Math.min(1, this.smoothJaw * 1.15 + this.smoothFunnel * 0.35));
    if (openness < 0.34) {
      mouthFromKey = 'listening';
      mouthToKey = 'mouthMid';
      mouthMix = openness / 0.34;
    } else if (this.smoothFunnel > 0.30) {
      mouthFromKey = 'mouthMid';
      mouthToKey = 'mouthO';
      mouthMix = Math.min(1, (openness - 0.34) / 0.50);
    } else {
      mouthFromKey = 'mouthMid';
      mouthToKey = 'speaking';
      mouthMix = Math.min(1, (openness - 0.34) / 0.55);
    }

    const blink = ((frame.blendshapes.eyeBlinkLeft || 0) + (frame.blendshapes.eyeBlinkRight || 0)) * 0.5;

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

    gl.uniform2f(u.uCanvasSize, this.viewW || this.canvas.width, this.viewH || this.canvas.height);
    gl.uniform2f(u.uImageSize, this.imgSize.w, this.imgSize.h);
    gl.uniform3f(u.uHeadPose, frame.headPose.yaw, frame.headPose.pitch, frame.headPose.roll);
    gl.uniform2f(u.uEyeGaze, ex, ey);
    gl.uniform1f(u.uExprWeight, this.exprBlend);
    gl.uniform1f(u.uGazeBlend, gazeBlend);
    gl.uniform1f(u.uBlink, blink);
    gl.uniform1f(u.uMouthActive, this.mouthActiveBlend);
    gl.uniform1f(u.uMouthMix, mouthMix);
    gl.uniform3f(u.uTorsoMotion, frame.bodyMotion.breath, 0, 0);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  _renderFallback2D() {
    const img = this.images.master;
    if (!img || !this.ctx2d) return;
    this.ctx2d.drawImage(img, 0, 0, this.canvas.width, this.canvas.height);
  }
}
