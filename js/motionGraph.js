/**
 * Grafo de Movimiento Multi-Clip con Pool de Video GPU + Entrenamiento Vivo (v6.0)
 *
 * Administra un pool persistente de 2 capas `<video>` (`layerA` y `layerB`) para que
 * cambiar entre micro-clips reales haga un cruce suave de 360 ms sin pantallazo negro en iOS.
 *
 * Soporta dos fuentes automáticas:
 * 1. Clips entrenados por el usuario en el Estudio Directo (guardados en IndexedDB local).
 * 2. Clips `.mp4` publicados en `assets/tutor/` (con respaldo a `loop_idle.mp4` / `loop_speaking.mp4`).
 */

import { loadAllTrainedMotionClips } from './videoStudioEngine.js?v=60';

const NODE_CLIP_CANDIDATES = {
  idle_calm: ['./assets/tutor/body_idle.mp4', './assets/tutor/idle_calm.mp4', './assets/tutor/loop_idle.mp4'],
  idle_calm_b: ['./assets/tutor/idle_calm_b.mp4', './assets/tutor/body_idle.mp4', './assets/tutor/loop_idle.mp4'],
  idle_warm: ['./assets/tutor/idle_warm.mp4', './assets/tutor/loop_idle.mp4'],
  listen_attentive: ['./assets/tutor/listen_attentive.mp4', './assets/tutor/idle_calm.mp4', './assets/tutor/loop_idle.mp4'],
  listen_nod: ['./assets/tutor/listen_nod.mp4', './assets/tutor/listen_attentive.mp4', './assets/tutor/loop_idle.mp4'],
  listen_empathy: ['./assets/tutor/listen_empathy.mp4', './assets/tutor/listen_attentive.mp4', './assets/tutor/loop_idle.mp4'],
  think_glance: ['./assets/tutor/think_glance.mp4', './assets/tutor/idle_calm_b.mp4', './assets/tutor/loop_idle.mp4'],
  react_smile: ['./assets/tutor/react_smile.mp4', './assets/tutor/idle_warm.mp4', './assets/tutor/loop_idle.mp4'],
  speak_warm: ['./assets/tutor/body_speaking.mp4', './assets/tutor/speak_warm.mp4', './assets/tutor/loop_speaking.mp4'],
  speak_explain: ['./assets/tutor/speak_explain.mp4', './assets/tutor/body_speaking.mp4', './assets/tutor/loop_speaking.mp4'],
};

export class MotionGraphController {
  constructor(layerA, layerB) {
    this.layers = [layerA, layerB].filter(Boolean);
    this.activeIdx = 0;
    this.currentUrl = '';
    this.currentNode = 'idle_calm';
    this.resolvedClips = {};
    this.trainedBlobUrls = {};
    this.ready = false;
    this._switching = false;
    this._lastSwitchAt = 0;
  }

  async discoverClips() {
    const probed = new Map();
    const probe = async (url) => {
      if (probed.has(url)) return probed.get(url);
      try {
        const res = await fetch(url, { method: 'HEAD' });
        probed.set(url, res.ok);
        return res.ok;
      } catch {
        probed.set(url, false);
        return false;
      }
    };

    for (const [node, candidates] of Object.entries(NODE_CLIP_CANDIDATES)) {
      for (const url of candidates) {
        if (await probe(url)) {
          this.resolvedClips[node] = url;
          break;
        }
      }
    }

    // Hidratar clips entrenados localmente en el Estudio Directo (IndexedDB)
    try {
      const trained = await loadAllTrainedMotionClips();
      for (const rec of trained) {
        if (rec?.slot && rec?.blob) {
          this.registerTrainedClip(rec.slot, rec.blob, false);
        }
      }
    } catch (_) {}

    const baseIdle = this.resolvedClips.idle_calm;
    const baseSpeak = this.resolvedClips.speak_warm || baseIdle;
    this.ready = Boolean(baseIdle);

    if (this.ready && this.layers.length >= 1) {
      this._prepareVideoEl(this.layers[0], baseIdle, 1);
      this.currentUrl = baseIdle;
      if (this.layers[1] && baseSpeak) {
        this._prepareVideoEl(this.layers[1], baseSpeak, 0);
      }
    }
    return this.ready;
  }

  /**
   * Registra en vivo un movimiento recién generado o importado en el Estudio para Sofía
   */
  registerTrainedClip(slot, blobOrUrl, switchNow = true) {
    if (!slot || !blobOrUrl) return;
    if (this.trainedBlobUrls[slot] && this.trainedBlobUrls[slot].startsWith('blob:')) {
      URL.revokeObjectURL(this.trainedBlobUrls[slot]);
    }
    const url = typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
    this.trainedBlobUrls[slot] = url;
    this.resolvedClips[slot] = url;
    this.ready = true;

    if (switchNow && this.layers.length >= 1) {
      this._crossfadeTo(url, slot);
    }
  }

  unregisterTrainedClip(slot) {
    if (this.trainedBlobUrls[slot]) {
      if (this.trainedBlobUrls[slot].startsWith('blob:')) {
        URL.revokeObjectURL(this.trainedBlobUrls[slot]);
      }
      delete this.trainedBlobUrls[slot];
    }
    this.discoverClips().catch(() => {});
  }

  getTrainedSlotCount() {
    return Object.keys(this.trainedBlobUrls).length;
  }

  _prepareVideoEl(el, url, opacity) {
    el.muted = true;
    el.playsInline = true;
    el.loop = true;
    el.srcObject = null;
    if (el.src !== url && !el.src.endsWith(url.replace(/^\.\//, ''))) {
      el.src = url;
    }
    el.style.opacity = String(opacity);
    el.play().catch(() => {});
  }

  ensurePlayback() {
    for (const el of this.layers) {
      if (el.src) el.play().catch(() => {});
    }
  }

  setVisible(visible) {
    for (const el of this.layers) {
      el.classList.toggle('hidden', !visible);
    }
  }

  update(frame, isClausePaused = false) {
    if (!this.ready || !this.layers.length) return;

    const desiredNode = isClausePaused && frame.state === 'SPEAKING'
      ? 'idle_calm'
      : (frame.motionNode || 'idle_calm');
    const desiredUrl = this.resolvedClips[desiredNode] || this.resolvedClips.idle_calm;
    const now = performance.now();

    if (desiredUrl && desiredUrl !== this.currentUrl && !this._switching && now - this._lastSwitchAt > 420) {
      this._crossfadeTo(desiredUrl, desiredNode);
    }

    const activeEl = this.layers[this.activeIdx];
    if (activeEl) {
      const jaw = frame.blendshapes?.jawOpen || 0;
      const isSpeaking = frame.state === 'SPEAKING' && !isClausePaused;
      const targetRate = isSpeaking
        ? 0.90 + jaw * 0.22
        : frame.state === 'THINKING'
          ? 0.74
          : frame.state === 'LISTENING'
            ? 0.86
            : 0.82;
      if (Math.abs(activeEl.playbackRate - targetRate) > 0.05) {
        activeEl.playbackRate = targetRate;
      }
    }
  }

  _crossfadeTo(url, nodeName) {
    if (this.layers.length < 2) {
      this.currentUrl = url;
      this.currentNode = nodeName;
      this._prepareVideoEl(this.layers[0], url, 1);
      return;
    }

    this._switching = true;
    this._lastSwitchAt = performance.now();
    const prevIdx = this.activeIdx;
    const nextIdx = prevIdx === 0 ? 1 : 0;
    const prevEl = this.layers[prevIdx];
    const nextEl = this.layers[nextIdx];

    const finishSwap = () => {
      nextEl.play().catch(() => {});
      nextEl.style.opacity = '1';
      prevEl.style.opacity = '0';
      this.activeIdx = nextIdx;
      this.currentUrl = url;
      this.currentNode = nodeName;
      this._switching = false;
    };

    const alreadyLoaded =
      nextEl.src &&
      (nextEl.src === url || nextEl.src.endsWith(url.replace(/^\.\//, ''))) &&
      nextEl.readyState >= 2;
    if (alreadyLoaded) {
      finishSwap();
      return;
    }

    let settled = false;
    const onReady = () => {
      if (settled) return;
      settled = true;
      nextEl.removeEventListener('canplay', onReady);
      finishSwap();
    };
    nextEl.addEventListener('canplay', onReady, { once: true });
    nextEl.muted = true;
    nextEl.playsInline = true;
    nextEl.loop = true;
    nextEl.src = url;
    nextEl.load();
    nextEl.play().catch(() => {});
    setTimeout(onReady, 900);
  }
}
