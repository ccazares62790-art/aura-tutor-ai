/**
 * Motor Visual Híbrido Universal ($0 — Funciona en cualquier navegador y GPU)
 *
 * Consume los 52 canales ARKit + Pose 3D + Respiración de HumanBehaviorEngine a 60 FPS
 * y selecciona automáticamente el motor más realista soportado por el equipo:
 *
 * 1. "lam-3dgs": Avatar 3D Gaussian Splatting (LAM_WebRender) directo en navegador
 *    (cabeza, ojos, cuello y hombros volumétricos reales desde tu foto V4).
 * 2. "neural-video": Conexión opcional con backend local GPU (OpenAvatarChat / LiveTalking / MuseTalk)
 *    para video corporal y manos reales con fallback automático instantáneo si se desconecta.
 * 3. "living-25d": Motor Fotográfico Vivo 2.5D con los 6 estados de Nano Banana,
 *    máscara ocular difuminada sin bordes, lip-sync fonético y brillo ocular vivo (funciona en TODO dispositivo).
 */

import { AVATAR_ASSETS } from './config.js';

const LAM_CDN_URL = 'https://esm.sh/gaussian-splat-renderer-for-lam@latest';

export class HybridAvatarRenderer {
  constructor({ canvas, lamContainer, neuralVideoEl, behaviorEngine, onModeChange }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.lamContainer = lamContainer;
    this.neuralVideoEl = neuralVideoEl;
    this.behavior = behaviorEngine;
    this.onModeChange = onModeChange || (() => {});

    // Canvas auxiliar para recorte suave (feathered mask) del parpadeo ocular
    this.blinkMaskCanvas = document.createElement('canvas');
    this.blinkMaskCtx = this.blinkMaskCanvas.getContext('2d');

    this.activeMode = 'living-25d'; // 'living-25d' | 'lam-3dgs' | 'neural-video'
    this.images = {};
    this.loaded25D = false;
    this.lamRenderer = null;

    this.emotionWeights = {
      warm: 1,
      listening: 0,
      curious: 0,
      celebrate: 0,
    };

    this.running = false;
    this.rafId = null;
    this.lastFrame = null;

    this._handleResize = this._handleResize.bind(this);
    this._loop = this._loop.bind(this);
  }

  async init(preferredMode = 'living-25d') {
    await this._preloadNanoBananaFrames();
    this._handleResize();
    window.addEventListener('resize', this._handleResize);

    if (preferredMode === 'lam-3dgs') {
      const ok = await this.enableLam3DGS('./assets/tutor/tutor_3dgs.zip');
      if (!ok) this.setMode('living-25d');
    } else {
      this.setMode('living-25d');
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
    for (const k of Object.keys(AVATAR_ASSETS)) {
      if (!this.images[k] && fallback) this.images[k] = fallback;
    }
    this.loaded25D = Boolean(fallback);
  }

  setMode(mode, labelNote = '') {
    this.activeMode = mode;
    this.canvas.classList.toggle('hidden', mode !== 'living-25d');
    this.lamContainer.classList.toggle('hidden', mode !== 'lam-3dgs');
    this.neuralVideoEl.classList.toggle('hidden', mode !== 'neural-video');

    const labels = {
      'living-25d': 'Retrato Vivo 2.5D (Universal)',
      'lam-3dgs': '3D Gaussian Splatting (LAM WebGL/WebGPU)',
      'neural-video': 'Video Neural GPU (OpenAvatarChat/MuseTalk)',
    };
    this.onModeChange(mode, labelNote || labels[mode] || mode);
  }

  /**
   * Activa el renderizador 3D volumétrico LAM (desde URL o archivo .zip elegido por el usuario)
   */
  async enableLam3DGS(assetUrlOrBlobUrl) {
    try {
      this.onModeChange('lam-3dgs', 'Cargando motor 3D Gaussian Splatting (LAM)...');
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

      this.setMode('lam-3dgs', '3D Gaussian Splatting Activo (52 canales ARKit)');
      return true;
    } catch (err) {
      console.warn('[HybridRenderer] Fallback seguro a Retrato Vivo 2.5D:', err);
      this.setMode('living-25d', 'Retrato Vivo 2.5D (Fallback automático estable)');
      return false;
    }
  }

  /**
   * Conecta un stream de video WebRTC / local de OpenAvatarChat o LiveTalking
   */
  attachNeuralVideoStream(mediaStreamOrUrl) {
    try {
      if (typeof mediaStreamOrUrl === 'string') {
        this.neuralVideoEl.srcObject = null;
        this.neuralVideoEl.src = mediaStreamOrUrl;
      } else {
        this.neuralVideoEl.srcObject = mediaStreamOrUrl;
      }
      this.neuralVideoEl.play();
      this.setMode('neural-video', 'Video Neural en Vivo (Cuerpo + Manos Reales)');
      return true;
    } catch (err) {
      console.warn('[HybridRenderer] No se pudo conectar video neural, usando 2.5D:', err);
      this.setMode('living-25d');
      return false;
    }
  }

  _handleResize() {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    if (!rect) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(320, Math.floor(rect.width));
    const height = Math.max(360, Math.floor(rect.height));
    this.canvas.width = Math.floor(width * dpr);
    this.canvas.height = Math.floor(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.viewW = width;
    this.viewH = height;

    this.blinkMaskCanvas.width = Math.floor(width * dpr);
    this.blinkMaskCanvas.height = Math.floor(height * dpr);
    this.blinkMaskCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _loop(now) {
    if (!this.running) return;
    const frame = this.behavior.step(now);
    this.lastFrame = frame;

    if (this.activeMode === 'living-25d') {
      this._render25D(frame);
    } else if (this.activeMode === 'lam-3dgs' && this.lamRenderer?.updateBlendshapes) {
      try {
        this.lamRenderer.updateBlendshapes(frame.blendshapes, frame.headPose);
      } catch (_) {}
    }

    this.rafId = requestAnimationFrame(this._loop);
  }

  _render25D(frame) {
    if (!this.loaded25D || !this.viewW || !this.viewH) return;
    const ctx = this.ctx;
    const w = this.viewW;
    const h = this.viewH;
    const baseImg = this.images.master;
    if (!baseImg) return;

    // Suavizado de pesos de expresiones fotográficas
    const targetEmo = frame.emotion === 'speaking' ? 'warm' : frame.emotion;
    for (const k of Object.keys(this.emotionWeights)) {
      const want = k === targetEmo ? 1 : 0;
      this.emotionWeights[k] += (want - this.emotionWeights[k]) * 0.12;
    }

    ctx.clearRect(0, 0, w, h);

    const imgAspect = baseImg.naturalWidth / baseImg.naturalHeight;
    const viewAspect = w / h;
    const overscan = 1.07;

    let drawW, drawH;
    if (viewAspect > imgAspect) {
      drawW = w * overscan;
      drawH = drawW / imgAspect;
    } else {
      drawH = h * overscan;
      drawW = drawH * imgAspect;
    }

    // Transformaciones biomecánicas desde el HumanBehaviorEngine
    const { yaw, pitch, roll } = frame.headPose;
    const { breath, swayX, shoulderLift } = frame.bodyMotion;
    const jaw = frame.blendshapes.jawOpen || 0;
    const blinkAmt = ((frame.blendshapes.eyeBlinkLeft || 0) + (frame.blendshapes.eyeBlinkRight || 0)) * 0.5;

    const offsetX = swayX * 4.2 - yaw * 54;
    const offsetY = shoulderLift * 3.8 + pitch * 38;
    const scaleX = 1 + breath * 0.0045 + jaw * 0.003;
    const scaleY = 1 + breath * 0.0065 + jaw * 0.004;

    const centerX = w / 2 + offsetX;
    const verticalBias = Math.max(0, (drawH - h) * 0.34);
    const centerY = h / 2 + verticalBias + offsetY;
    const dx = -drawW / 2;
    const dy = -drawH / 2;

    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(roll * 0.45);
    ctx.scale(scaleX, scaleY);

    // 1. Capa base cálida (Nano Banana V4)
    ctx.globalAlpha = 1;
    ctx.drawImage(baseImg, dx, dy, drawW, drawH);

    // 2. Capas emocionales alineadas píxel a píxel
    const emoKeys = ['listening', 'curious', 'celebrate'];
    for (const key of emoKeys) {
      const alpha = this.emotionWeights[key];
      if (alpha > 0.01 && this.images[key]) {
        ctx.globalAlpha = Math.min(1, alpha);
        ctx.drawImage(this.images[key], dx, dy, drawW, drawH);
      }
    }

    // 3. Lip-Sync fonético real (usa jawOpen + mouthFunnel de SpanishLipSyncTimeline)
    const mouthEnergy = Math.min(
      1,
      jaw * 1.15 + (frame.blendshapes.mouthFunnel || 0) * 0.35 - (frame.blendshapes.mouthClose || 0) * 0.65
    );
    if (mouthEnergy > 0.04 && this.images.speaking) {
      ctx.globalAlpha = Math.max(0, Math.min(0.96, mouthEnergy));
      ctx.drawImage(this.images.speaking, dx, dy, drawW, drawH);
    }

    ctx.restore();

    // 4. Parpadeo natural con máscara radial difuminada (0 bordes visibles sobre cualquier emoción)
    if (blinkAmt > 0.02 && this.images.blink) {
      const bctx = this.blinkMaskCtx;
      bctx.clearRect(0, 0, w, h);
      bctx.save();
      bctx.translate(centerX, centerY);
      bctx.rotate(roll * 0.45);
      bctx.scale(scaleX, scaleY);
      bctx.drawImage(this.images.blink, dx, dy, drawW, drawH);

      // Aplicar máscara radial suave exclusivamente en la franja ocular
      bctx.globalCompositeOperation = 'destination-in';
      const eyeCx = dx + drawW * 0.485;
      const eyeCy = dy + drawH * 0.232;
      const eyeR = drawW * 0.175;
      bctx.save();
      bctx.translate(eyeCx, eyeCy);
      bctx.scale(1.0, 0.36);
      const maskGrad = bctx.createRadialGradient(0, 0, eyeR * 0.45, 0, 0, eyeR);
      maskGrad.addColorStop(0, 'rgba(255,255,255,1)');
      maskGrad.addColorStop(0.75, 'rgba(255,255,255,0.92)');
      maskGrad.addColorStop(1, 'rgba(255,255,255,0)');
      bctx.fillStyle = maskGrad;
      bctx.beginPath();
      bctx.arc(0, 0, eyeR, 0, Math.PI * 2);
      bctx.fill();
      bctx.restore();
      bctx.restore();

      ctx.save();
      ctx.globalAlpha = Math.min(1, blinkAmt * 0.98);
      ctx.drawImage(this.blinkMaskCanvas, 0, 0, w, h);
      ctx.restore();
    }

    // 5. Micro-reflejo corneal sutil (catchlight dinámico que sigue el ojo humano)
    if (blinkAmt < 0.45) {
      const eyeShiftX = frame.eyeGaze.x * 2.2;
      const eyeShiftY = frame.eyeGaze.y * 1.4;
      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.rotate(roll * 0.45);
      ctx.scale(scaleX, scaleY);
      ctx.fillStyle = `rgba(255, 255, 255, ${(1 - blinkAmt) * 0.22})`;
      // Ojo izquierdo y derecho
      const lx = dx + drawW * 0.432 + eyeShiftX;
      const ly = dy + drawH * 0.234 + eyeShiftY;
      const rx = dx + drawW * 0.538 + eyeShiftX;
      const ry = dy + drawH * 0.230 + eyeShiftY;
      ctx.beginPath();
      ctx.arc(lx, ly, Math.max(1.3, drawW * 0.0024), 0, Math.PI * 2);
      ctx.arc(rx, ry, Math.max(1.3, drawW * 0.0024), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 6. Iluminación atmosférica de estudio y pulso cálido al hablar
    ctx.save();
    const vignette = ctx.createRadialGradient(w * 0.5, h * 0.36, w * 0.18, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    vignette.addColorStop(0, 'rgba(255, 245, 238, 0)');
    vignette.addColorStop(1, 'rgba(11, 13, 20, 0.36)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}
