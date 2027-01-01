/**
 * Grafo de Movimiento Multi-Clip con Pool de Video GPU (Cero Flash en iPhone/iPad/PC)
 *
 * Administra un pool persistente de 2 capas `<video>` (`layerA` y `layerB`) para que
 * cambiar entre micro-clips reales (idle_calm, listen_nod, listen_empathy, think_glance,
 * react_smile, speak_warm, speak_explain) haga un cruce suave de 360 ms sin jamás
 * mostrar un pantallazo negro en iOS Safari.
 *
 * Auto-descubre cualquier clip `.mp4` que exista en `assets/tutor/` y usa respaldos
 * limpios hacia `loop_idle.mp4` / `loop_speaking.mp4` si algún clip opcional aún no existe.
 */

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

  _prepareVideoEl(el, url, opacity) {
    el.muted = true;
    el.playsInline = true;
    el.loop = true;
    el.srcObject = null;
    if (!el.src.endsWith(url.replace(/^\.\//, ''))) {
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

  /**
   * Actualiza el nodo activo del grafo con enfriamiento suave y modulación de velocidad orgánica
   */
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
          ? 0.72
          : frame.state === 'LISTENING'
            ? 0.86
            : 0.80;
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

    const alreadyLoaded = nextEl.src && nextEl.src.endsWith(url.replace(/^\.\//, '')) && nextEl.readyState >= 2;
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
