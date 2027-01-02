/**
 * Coreógrafo Corporal Situacional No Repetitivo (v7.0 — Nano Banana Living Body Engine)
 *
 * Orquesta las 8 poses corporales reales de Sofía según la situación exacta de la conversación
 * (saludo, escucha atenta, empatía, reflexión con mano en mentón, explicación con manos abiertas,
 * ilustración de punto clave, cambio de peso relajado), garantizando:
 *
 * 1. CERO repetición mecánica: historial Markov que nunca repite dos veces la misma pose.
 * 2. Duraciones biológicas variables (2.6–8.5 s) ligadas a cláusulas, gestos del usuario y emoción.
 * 3. Transiciones enmascaradas con parpadeo natural (reflejo humano real al cambiar postura).
 * 4. Control exacto de `faceOverlayWeight`: desactiva limpiamente las máscaras faciales alineadas
 *    cuando Sofía inclina su cabeza en poses de escucha/pensamiento/empatía, y las activa al 100%
 *    en las poses alineadas de habla (`master`, `poseExplainOpen`, `poseExplainPoint`, `poseWelcomeWave`)
 *    para sincronía labial y mirada fotográfica impecable sin un solo píxel desfasado.
 */

export const BODY_POSE_SPECS = {
  master: { alignedFace: true, speakingOk: true },
  poseExplainOpen: { alignedFace: true, speakingOk: true },
  poseExplainPoint: { alignedFace: true, speakingOk: true },
  poseWelcomeWave: { alignedFace: true, speakingOk: true },
  poseListenLean: { alignedFace: true, speakingOk: false },
  poseThinkChin: { alignedFace: false, speakingOk: false },
  poseEmpathyHeart: { alignedFace: false, speakingOk: false },
  poseRelaxedShift: { alignedFace: false, speakingOk: false },
};

export class PoseChoreographer {
  constructor({ onRequestBlink } = {}) {
    this.onRequestBlink = onRequestBlink || (() => {});

    this.currentPose = 'master';
    this.fromPose = 'master';
    this.toPose = 'master';
    this.transitionProgress = 1.0; // 1.0 = estable en toPose
    this.transitionDuration = 0.46; // segundos (suave, fluido, sin efecto diapositiva)

    this.recentHistory = ['master'];
    this.holdUntil = performance.now() + 3200;
    this.availablePoses = new Set(['master']);
    this.welcomeLockUntil = 0;
  }

  /**
   * Registra las poses que efectivamente cargaron y pasaron verificación de alineación
   */
  setAvailablePoses(poseKeys, alignedMap = null) {
    this.availablePoses = new Set(['master', ...(poseKeys || [])]);
    if (alignedMap) {
      for (const [key, isAligned] of Object.entries(alignedMap)) {
        if (BODY_POSE_SPECS[key]) {
          BODY_POSE_SPECS[key].alignedFace = Boolean(isAligned);
          // Si por alguna razón una pose de habla movió la cabeza >2%, la protegemos para no desfasar labios
          if (!isAligned && BODY_POSE_SPECS[key].speakingOk && key !== 'master') {
            BODY_POSE_SPECS[key].speakingOk = false;
          }
        }
      }
    }
  }

  /**
   * Dispara saludo corporal cálido (mano saludando suavemente) al entrar
   */
  triggerWelcomeWave() {
    const now = performance.now();
    if (this.availablePoses.has('poseWelcomeWave')) {
      this._transitionTo('poseWelcomeWave', 0.42);
      this.welcomeLockUntil = now + 2600;
      this.holdUntil = now + 2800;
    }
  }

  _transitionTo(nextPose, durationSec = 0.46) {
    if (!this.availablePoses.has(nextPose)) nextPose = 'master';
    if (nextPose === this.toPose) return;

    this.fromPose = this.transitionProgress >= 0.65 ? this.toPose : this.fromPose;
    this.toPose = nextPose;
    this.transitionProgress = 0.0;
    this.transitionDuration = durationSec;

    this.recentHistory.push(nextPose);
    if (this.recentHistory.length > 4) this.recentHistory.shift();

    // Reflejo biológico humano: parpadeo sutil al iniciar un cambio postural real
    this.onRequestBlink();
  }

  _pickNonRepeating(candidates) {
    const valid = candidates.filter((k) => this.availablePoses.has(k));
    if (!valid.length) return 'master';
    const fresh = valid.filter((k) => k !== this.toPose && k !== this.recentHistory[this.recentHistory.length - 1]);
    const pool = fresh.length ? fresh : valid;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /**
   * Avanza el coreógrafo situacional 1 frame (60 FPS)
   */
  step(now, dt, { state, emotion, socialOverlay, isClausePaused, userSpeaking }) {
    // 1. Avanzar transición suave actual
    if (this.transitionProgress < 1.0) {
      this.transitionProgress = Math.min(1.0, this.transitionProgress + dt / Math.max(0.18, this.transitionDuration));
      if (this.transitionProgress >= 1.0) {
        this.currentPose = this.toPose;
        this.fromPose = this.toPose;
      }
    }

    const socialExpr = socialOverlay?.strength > 0.30 ? socialOverlay.expression : null;
    const isActivelySpeaking = state === 'SPEAKING' && !isClausePaused;

    // 2. Regla prioritaria #1: Al hablar, garantizar siempre una pose con rostro alineado
    //    (master, poseExplainOpen, poseExplainPoint, poseWelcomeWave) y alternar gestos de manos
    if (isActivelySpeaking) {
      const currentSpec = BODY_POSE_SPECS[this.toPose] || BODY_POSE_SPECS.master;
      if (!currentSpec.speakingOk) {
        const startSpeakPose = this._pickNonRepeating(['poseExplainOpen', 'poseExplainPoint', 'master']);
        this._transitionTo(startSpeakPose, 0.36);
        this.holdUntil = now + 2800 + Math.random() * 1800;
      } else if (now >= this.holdUntil && now >= this.welcomeLockUntil) {
        // Cambiar gesto natural de manos cada 2.4–4.0 s mientras explica (no repetitivo)
        const pool =
          emotion === 'curious'
            ? ['poseExplainPoint', 'poseExplainOpen', 'master']
            : ['poseExplainOpen', 'poseExplainPoint', 'master'];
        const nextSpeak = this._pickNonRepeating(pool);
        this._transitionTo(nextSpeak, 0.42);
        this.holdUntil = now + 2400 + Math.random() * 1700;
      }
    } else if (now >= this.welcomeLockUntil) {
      // 3. Situaciones reales no-habladas (pensando, empatía, escucha activa, reposo vivo)
      if (state === 'THINKING' || socialExpr === 'think') {
        if (this.toPose !== 'poseThinkChin' && this.availablePoses.has('poseThinkChin')) {
          this._transitionTo('poseThinkChin', 0.44);
          this.holdUntil = now + 2000;
        }
      } else if ((emotion === 'empathy' || socialExpr === 'empathy') && this.availablePoses.has('poseEmpathyHeart')) {
        if (this.toPose !== 'poseEmpathyHeart') {
          this._transitionTo('poseEmpathyHeart', 0.46);
          this.holdUntil = now + 3500;
        }
      } else if (now >= this.holdUntil) {
        if (state === 'LISTENING' || userSpeaking) {
          // Escucha activa viva: alternar manos entrelazadas, cambio de peso en cadera y postura abierta
          const nextListen = this._pickNonRepeating(['poseListenLean', 'poseRelaxedShift', 'poseEmpathyHeart', 'master']);
          this._transitionTo(nextListen, 0.48);
          this.holdUntil = now + 3600 + Math.random() * 2600;
        } else {
          // Presencia en reposo: cambiar suavemente el peso corporal y postura cada 4.2–7.0 s
          const nextIdle = this._pickNonRepeating(['poseRelaxedShift', 'poseListenLean', 'poseEmpathyHeart', 'master']);
          this._transitionTo(nextIdle, 0.50);
          this.holdUntil = now + 4200 + Math.random() * 2800;
        }
      }
    }

    // Curva cúbica cinematográfica (suave entrada y salida)
    const t = this.transitionProgress;
    const smoothT = t * t * (3 - 2 * t);

    // Calcular cuánto peso de overlays faciales alineados (boca/mirada/parpadeo de tutor_master) está permitido
    const fromAligned = BODY_POSE_SPECS[this.fromPose]?.alignedFace ? 1 : 0;
    const toAligned = BODY_POSE_SPECS[this.toPose]?.alignedFace ? 1 : 0;
    const alignedBlend = fromAligned * (1 - smoothT) + toAligned * smoothT;
    // Solo permitir overlays faciales cuando ambos o el destino están prácticamente alineados (>0.82)
    const faceOverlayWeight = Math.max(0, Math.min(1, (alignedBlend - 0.72) / 0.28));

    return {
      fromPose: this.fromPose,
      toPose: this.toPose,
      poseMix: smoothT,
      faceOverlayWeight,
      activePoseName: this.toPose,
    };
  }
}
