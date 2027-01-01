/**
 * Generador de Visemas y Cadencia Fonética en Español para Lip-Sync Realista ($0)
 *
 * Traduce palabras reales en español a curvas suaves de canales ARKit:
 * - jawOpen (apertura mandibular para A, E, O)
 * - mouthFunnel / mouthPucker (redondeo de labios para O, U)
 * - mouthSmile (estiramiento sutil para E, I)
 * - mouthClose (cierre bilabial preciso para M, B, P)
 * - mouthUpperUp (contacto labiodental para F, V)
 * - browStress (micro-énfasis de cejas en palabras acentuadas)
 */

const VISEME_MAP = {
  a: { jawOpen: 0.78, mouthFunnel: 0.08, mouthPucker: 0.0, mouthSmile: 0.18, mouthClose: 0.0, mouthUpperUp: 0.15 },
  á: { jawOpen: 0.92, mouthFunnel: 0.1, mouthPucker: 0.0, mouthSmile: 0.22, mouthClose: 0.0, mouthUpperUp: 0.2, stress: 0.85 },
  e: { jawOpen: 0.44, mouthFunnel: 0.05, mouthPucker: 0.0, mouthSmile: 0.52, mouthClose: 0.0, mouthUpperUp: 0.12 },
  é: { jawOpen: 0.55, mouthFunnel: 0.05, mouthPucker: 0.0, mouthSmile: 0.62, mouthClose: 0.0, mouthUpperUp: 0.16, stress: 0.8 },
  i: { jawOpen: 0.22, mouthFunnel: 0.0, mouthPucker: 0.0, mouthSmile: 0.68, mouthClose: 0.0, mouthUpperUp: 0.1 },
  í: { jawOpen: 0.28, mouthFunnel: 0.0, mouthPucker: 0.0, mouthSmile: 0.75, mouthClose: 0.0, mouthUpperUp: 0.12, stress: 0.75 },
  o: { jawOpen: 0.56, mouthFunnel: 0.72, mouthPucker: 0.42, mouthSmile: 0.0, mouthClose: 0.0, mouthUpperUp: 0.08 },
  ó: { jawOpen: 0.68, mouthFunnel: 0.82, mouthPucker: 0.5, mouthSmile: 0.0, mouthClose: 0.0, mouthUpperUp: 0.1, stress: 0.85 },
  u: { jawOpen: 0.28, mouthFunnel: 0.65, mouthPucker: 0.85, mouthSmile: 0.0, mouthClose: 0.0, mouthUpperUp: 0.05 },
  ú: { jawOpen: 0.34, mouthFunnel: 0.74, mouthPucker: 0.92, mouthSmile: 0.0, mouthClose: 0.0, mouthUpperUp: 0.05, stress: 0.8 },
  bilabial: { jawOpen: 0.02, mouthFunnel: 0.0, mouthPucker: 0.18, mouthSmile: 0.05, mouthClose: 0.95, mouthUpperUp: 0.0 },
  labiodental: { jawOpen: 0.16, mouthFunnel: 0.1, mouthPucker: 0.05, mouthSmile: 0.1, mouthClose: 0.25, mouthUpperUp: 0.65 },
  dental: { jawOpen: 0.26, mouthFunnel: 0.12, mouthPucker: 0.05, mouthSmile: 0.22, mouthClose: 0.0, mouthUpperUp: 0.2 },
  rest: { jawOpen: 0.0, mouthFunnel: 0.0, mouthPucker: 0.0, mouthSmile: 0.14, mouthClose: 0.2, mouthUpperUp: 0.0 },
};

export class SpanishLipSyncTimeline {
  constructor() {
    this.frames = [];
    this.startTime = 0;
    this.totalDurationMs = 0;
    this.active = false;
  }

  prepare(text, speechRate = 1.0) {
    const clean = (text || '')
      .replace(/\[[^\]]+\]/g, '')
      .replace(/[*_`#]/g, '')
      .toLowerCase()
      .trim();

    this.frames = [];
    let cursorMs = 0;
    const baseCharMs = 58 / Math.max(0.65, Math.min(1.5, speechRate));

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      let viseme = null;
      let dur = baseCharMs;

      if (VISEME_MAP[ch]) {
        viseme = VISEME_MAP[ch];
        dur = baseCharMs * 1.38;
      } else if ('mbp'.includes(ch)) {
        viseme = VISEME_MAP.bilabial;
        dur = baseCharMs * 0.95;
      } else if ('fv'.includes(ch)) {
        viseme = VISEME_MAP.labiodental;
        dur = baseCharMs * 0.9;
      } else if ('szcdtlrnñjgkyqx'.includes(ch)) {
        viseme = VISEME_MAP.dental;
        dur = baseCharMs * 0.78;
      } else if ('.,;:!?¡¿'.includes(ch)) {
        viseme = VISEME_MAP.rest;
        dur = ch === ',' ? 190 : 280;
      } else if (ch === ' ') {
        viseme = VISEME_MAP.rest;
        dur = baseCharMs * 0.55;
      }

      if (viseme) {
        this.frames.push({
          tStart: cursorMs,
          tEnd: cursorMs + dur,
          viseme,
        });
        cursorMs += dur;
      }
    }

    this.totalDurationMs = cursorMs;
  }

  start() {
    this.startTime = performance.now();
    this.active = true;
  }

  syncToCharIndex(charIndex, totalChars) {
    if (!this.active || !totalChars || !this.totalDurationMs) return;
    const ratio = Math.max(0, Math.min(1, charIndex / totalChars));
    const expectedElapsed = ratio * this.totalDurationMs;
    this.startTime = performance.now() - expectedElapsed;
  }

  stop() {
    this.active = false;
  }

  sample(now = performance.now()) {
    if (!this.active || !this.frames.length) {
      return VISEME_MAP.rest;
    }
    const elapsed = now - this.startTime;
    if (elapsed >= this.totalDurationMs) {
      // Cadencia suave si la síntesis tarda ligeramente más que el estimado
      const pulse = 0.28 + 0.24 * Math.sin(elapsed * 0.018);
      return {
        jawOpen: Math.max(0.05, pulse),
        mouthFunnel: 0.12,
        mouthPucker: 0.06,
        mouthSmile: 0.18,
        mouthClose: 0.0,
        mouthUpperUp: 0.1,
        stress: 0,
      };
    }

    // Búsqueda binaria rápida O(log n)
    let lo = 0;
    let hi = this.frames.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const f = this.frames[mid];
      if (elapsed < f.tStart) {
        hi = mid - 1;
      } else if (elapsed > f.tEnd) {
        lo = mid + 1;
      } else {
        return f.viseme;
      }
    }
    return VISEME_MAP.rest;
  }
}
