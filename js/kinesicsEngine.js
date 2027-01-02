/**
 * Motor de Comunicación No Verbal Recíproca y Kinesia Humana (v5.0 — $0)
 *
 * Implementa las reglas reales de comunicación no verbal que diferencian a un humano
 * digital premium de un prototipo básico (Regla del 30%: sutileza > exageración):
 *
 * 1. Latencia Orgánica Humana (380–650 ms): nunca reacciona como un semáforo en 0 ms;
 *    encola micro-respuestas con retardo natural y curvas suaves.
 * 2. Presupuesto de Movimiento (Motion Budget) y enfriamientos inteligentes: evita
 *    gestos encimados o hiperactivos.
 * 3. Efecto Camaleón Sutil (Social Mirroring):
 *    - Si sonríes → 460 ms después devuelve calidez genuina en ojos y sonrisa suave.
 *    - Si frunces el ceño / dudas → inclinación empática suave (~3.5°) + expresión 'empathy'.
 *    - Si asientes → micro-asentimiento confirmatorio discreto.
 *    - Si apartas la mirada → relaja contacto visual; al volver, re-engancha con parpadeo suave.
 * 4. Escucha Activa (Visual Backchanneling):
 *    - Mientras hablas (micrófono activo / texto parcial), dispara micro-asentimientos
 *      discretos cada 3.2–5.2 s o al pausar una idea ("ajá, te sigo").
 * 5. Desvío Cognitivo Elegante (Gaze Aversion):
 *    - Al pensar una respuesta, parpadea y desvía brevemente la mirada arriba-costado
 *      durante 0.65–1.15 s, regresando a tus ojos justo al empezar a hablar.
 * 6. Coordinación "Ojos lideran a la Cabeza" (Eye-leads-Head) con Zona Muerta (12%)
 *    y Física de Resorte Críticamente Amortiguado (ζ = 1.0).
 */

class CriticallyDampedSpring {
  constructor(initial = 0, smoothTime = 0.24) {
    this.value = initial;
    this.velocity = 0;
    this.smoothTime = smoothTime;
  }

  step(target, dt, smoothTimeOverride = null) {
    const st = Math.max(0.02, smoothTimeOverride ?? this.smoothTime);
    const omega = 2.0 / st;
    const x = omega * dt;
    const exp = 1.0 / (1.0 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = this.value - target;
    const temp = (this.velocity + omega * change) * dt;
    this.velocity = (this.velocity - omega * temp) * exp;
    this.value = target + (change + temp) * exp;
    return this.value;
  }
}

export class KinesicsEngine {
  constructor() {
    this.now = performance.now();

    // Estado perceptual suavizado del usuario (desde MediaPipe)
    this.user = {
      faceDetected: false,
      faceX: 0,
      faceY: 0,
      faceScale: 0.24,
      userRoll: 0,
      emotion: 'focused',
      smileScore: 0,
      frownScore: 0,
      lookingAtSofia: true,
      lastSeenAt: 0,
      wasAway: false,
    };

    // Estado conversacional
    this.convState = 'IDLE'; // IDLE | LISTENING | THINKING | SPEAKING
    this.userSpeaking = false;
    this.lastUserSpeechPulse = 0;
    this.nextBackchannelAt = this.now + 3400;

    // Cola de latencia orgánica humana (retardo 380–650 ms antes de manifestar una reacción)
    this.pendingReactions = [];
    this.cooldowns = {};

    // Micro-expresión recíproca temporal (overlay sutil sobre emoción base)
    this.socialOverlay = {
      expression: null, // 'warm' | 'empathy' | 'curious' | 'celebrate' | 'think' | 'listening'
      strength: 0,
      expiresAt: 0,
    };

    // Desvío cognitivo de mirada al pensar (Gaze Aversion)
    this.gazeAversion = {
      active: false,
      targetX: 0,
      targetY: 0,
      until: 0,
      nextIdleGlanceAt: this.now + 7500 + Math.random() * 5500,
    };

    // Impulsos posturales suaves
    this.nodQueue = { strength: 0, phase: 0, active: false, cycles: 1 };
    this.empathyTilt = 0;
    this.proximityInterest = 0;

    // Retardo natural "Ojos lideran a la Cabeza" (buffer de ~180 ms para la cabeza)
    this.gazeHistory = [];

    // Resortes críticamente amortiguados (ζ = 1.0) para suavidad cinematográfica sin tirones
    this.springs = {
      eyeX: new CriticallyDampedSpring(0, 0.14),
      eyeY: new CriticallyDampedSpring(0, 0.16),
      headYaw: new CriticallyDampedSpring(0, 0.36),
      headPitch: new CriticallyDampedSpring(0, 0.34),
      headRoll: new CriticallyDampedSpring(0, 0.42),
      torsoSwayX: new CriticallyDampedSpring(0, 0.85),
      torsoLean: new CriticallyDampedSpring(0, 0.65),
      leftHand: new CriticallyDampedSpring(0, 0.28),
      rightHand: new CriticallyDampedSpring(0, 0.32),
    };

    // Respiración biológica con variabilidad orgánica (3.8 s – 4.7 s)
    this.breathPhase = 0;
    this.breathPeriod = 4.2;
    this.breathTargetPeriod = 4.2;
    this.preSpeechInhale = 0;

    // Selector de estado del Grafo de Movimiento (para sincronizar clips reales MP4 cuando existan)
    this.desiredMotionNode = 'idle_calm';
    this.lastIdleVariant = 'idle_calm';
    this.nextIdleShiftAt = this.now + 6500;
  }

  _canTrigger(key, cooldownMs) {
    const now = performance.now();
    if (now - (this.cooldowns[key] || 0) < cooldownMs) return false;
    this.cooldowns[key] = now;
    return true;
  }

  _scheduleReaction(delayMs, fn) {
    this.pendingReactions.push({ at: performance.now() + delayMs, fn });
  }

  /**
   * Ingiere telemetría facial en vivo de MediaPipe (~15 FPS)
   */
  ingestVision(t) {
    const now = performance.now();
    const prevDetected = this.user.faceDetected;
    const prevLooking = this.user.lookingAtSofia;

    this.user.faceDetected = Boolean(t.faceDetected);
    if (t.faceDetected) {
      this.user.lastSeenAt = now;
      // Suavizado suave anti-jitter del tracker de cámara
      this.user.faceX += ((t.faceX || 0) - this.user.faceX) * 0.32;
      this.user.faceY += ((t.faceY || 0) - this.user.faceY) * 0.32;
      this.user.faceScale += ((t.faceScale || 0.24) - this.user.faceScale) * 0.2;
      this.user.userRoll += ((t.userRoll || 0) - this.user.userRoll) * 0.22;
      this.user.smileScore = t.smileScore || 0;
      this.user.frownScore = t.frownScore || 0;
      this.user.emotion = t.emotion || 'focused';
      this.user.lookingAtSofia = t.emotion !== 'distracted';

      // Re-enganche natural al regresar a cámara o volver la mirada
      if ((!prevDetected || !prevLooking) && this.user.lookingAtSofia && this._canTrigger('reengage', 5000)) {
        this._scheduleReaction(320, () => {
          this.triggerSoftNod(0.32, 1);
          this._setSocialOverlay('warm', 0.55, 2200);
        });
      }

      // Efecto Camaleón Sutil: devolver sonrisa genuina con retardo humano (450 ms)
      if (
        this.user.smileScore > 0.44 &&
        this.convState !== 'SPEAKING' &&
        this._canTrigger('mirror_smile', 8500)
      ) {
        this._scheduleReaction(420 + Math.random() * 180, () => {
          this._setSocialOverlay('celebrate', 0.48, 2800);
        });
      }

      // Empatía discreta si frunces el ceño / muestras duda sostenida
      if (
        (this.user.emotion === 'confused' || this.user.frownScore > 0.36) &&
        this._canTrigger('mirror_empathy', 9000)
      ) {
        this._scheduleReaction(480 + Math.random() * 160, () => {
          this._setSocialOverlay('empathy', 0.78, 3600);
          this.empathyTilt = 0.055; // inclinación cálida muy sutil (~3.1°)
        });
      }
    } else if (now - this.user.lastSeenAt > 3500) {
      // Usuario ausente brevemente: relajar suavemente mirada al centro
      this.user.faceX *= 0.94;
      this.user.faceY *= 0.94;
      this.user.lookingAtSofia = false;
    }
  }

  /**
   * Ingiere eventos discretos no verbales del usuario (nod, shake, smile, hand_raised, thumbs_up)
   */
  ingestUserGesture(type) {
    if (type === 'nod' && this._canTrigger('ack_nod', 4200)) {
      this._scheduleReaction(380, () => {
        this.triggerSoftNod(0.52, 1);
        this._setSocialOverlay('warm', 0.5, 2000);
      });
    } else if (type === 'shake' && this._canTrigger('ack_shake', 5500)) {
      this._scheduleReaction(440, () => {
        this._setSocialOverlay('empathy', 0.8, 3400);
        this.empathyTilt = -0.05;
      });
    } else if (type === 'hand_raised' && this._canTrigger('ack_hand', 4500)) {
      this._scheduleReaction(340, () => {
        this._setSocialOverlay('curious', 0.72, 2800);
        this.triggerSoftNod(0.45, 1);
      });
    } else if (type === 'thumbs_up' && this._canTrigger('ack_thumb', 5500)) {
      this._scheduleReaction(360, () => {
        this._setSocialOverlay('celebrate', 0.68, 2800);
        this.triggerSoftNod(0.55, 1);
      });
    }
  }

  /**
   * Notifica que el usuario está hablando en este instante (STT interim / VAD) → Backchanneling vivo
   */
  notifyUserSpeakingPulse() {
    const now = performance.now();
    this.userSpeaking = true;
    this.lastUserSpeechPulse = now;

    if (this.convState !== 'SPEAKING' && now >= this.nextBackchannelAt) {
      // Asentimiento discreto de escucha activa ("ajá, te sigo")
      this._scheduleReaction(280 + Math.random() * 220, () => {
        if (this.convState !== 'SPEAKING') {
          this.triggerSoftNod(0.36 + Math.random() * 0.16, 1);
          this._setSocialOverlay('listening', 0.65, 2400);
        }
      });
      this.nextBackchannelAt = now + 3400 + Math.random() * 2400;
    }
  }

  setConversationState(state) {
    if (this.convState === state) return;
    const prev = this.convState;
    this.convState = state;
    const now = performance.now();

    if (state === 'THINKING') {
      // Desvío cognitivo natural arriba-izquierda (alineado con tutor_think.jpg, 0.75–1.25 s)
      this.gazeAversion = {
        active: true,
        targetX: -(0.36 + Math.random() * 0.16),
        targetY: -(0.30 + Math.random() * 0.12),
        until: now + 750 + Math.random() * 500,
        nextIdleGlanceAt: now + 7000,
      };
      this._setSocialOverlay('think', 0.85, 1600);
    } else if (state === 'SPEAKING') {
      // Regresar mirada a tus ojos con micro-inspiración justo antes de empezar a hablar
      this.gazeAversion.active = false;
      this.preSpeechInhale = 1.0;
      if (prev === 'THINKING') {
        this.triggerSoftNod(0.28, 1);
      }
    } else if (state === 'LISTENING') {
      this.gazeAversion.active = false;
      this.nextBackchannelAt = now + 2600 + Math.random() * 1800;
    }
  }

  triggerSoftNod(strength = 0.48, cycles = 1) {
    this.nodQueue = {
      strength: Math.min(0.85, Math.max(0.2, strength)),
      phase: 0,
      active: true,
      cycles,
    };
  }

  _setSocialOverlay(expression, strength, durationMs) {
    this.socialOverlay = {
      expression,
      strength: Math.max(0, Math.min(1, strength)),
      expiresAt: performance.now() + durationMs,
    };
  }

  /**
   * Avanza la simulación biomecánica de comunicación no verbal un frame (60 FPS)
   */
  step(now, dt, speechInfo = { speaking: false, jaw: 0, stress: 0, clausePaused: false }) {
    this.now = now;

    // 1. Ejecutar reacciones orgánicas cuyo retardo humano ya venció
    if (this.pendingReactions.length) {
      const ready = [];
      const keep = [];
      for (const item of this.pendingReactions) {
        if (now >= item.at) ready.push(item);
        else keep.push(item);
      }
      this.pendingReactions = keep;
      for (const item of ready) item.fn();
    }

    // Expiración suave de userSpeaking
    if (this.userSpeaking && now - this.lastUserSpeechPulse > 1600) {
      this.userSpeaking = false;
    }

    // Expiración suave del overlay social
    if (this.socialOverlay.expression && now > this.socialOverlay.expiresAt) {
      this.socialOverlay.strength = Math.max(0, this.socialOverlay.strength - dt * 1.4);
      if (this.socialOverlay.strength <= 0.01) {
        this.socialOverlay.expression = null;
        this.socialOverlay.strength = 0;
      }
    }
    this.empathyTilt *= Math.pow(0.55, dt);

    // 2. Respiración biológica con variabilidad orgánica (3.8–4.7 s) + micro-inspiración pre-habla
    this.breathPeriod += (this.breathTargetPeriod - this.breathPeriod) * dt * 0.4;
    this.breathPhase += (dt * Math.PI * 2) / this.breathPeriod;
    if (this.breathPhase > Math.PI * 2) {
      this.breathPhase -= Math.PI * 2;
      this.breathTargetPeriod = 3.8 + Math.random() * 0.95;
    }
    this.preSpeechInhale = Math.max(0, this.preSpeechInhale - dt * 2.2);
    // Forma asimétrica real: inhalación ligeramente más corta (42%) que exhalación relajada (58%)
    const rawBreath = Math.sin(this.breathPhase - 0.18 * Math.sin(this.breathPhase));
    const breath = Math.min(1, (rawBreath + 1) * 0.5 + this.preSpeechInhale * 0.28);

    // 3. Desvío de mirada natural ocasional en reposo (evita mirada fija "estatua" >8 s)
    if (this.gazeAversion.active && now > this.gazeAversion.until) {
      this.gazeAversion.active = false;
    }
    if (
      !this.gazeAversion.active &&
      this.convState === 'IDLE' &&
      !speechInfo.speaking &&
      now >= this.gazeAversion.nextIdleGlanceAt
    ) {
      const side = Math.random() > 0.5 ? 1 : -1;
      this.gazeAversion = {
        active: true,
        targetX: side * (0.24 + Math.random() * 0.16),
        targetY: (Math.random() - 0.6) * 0.16,
        until: now + 900 + Math.random() * 750,
        nextIdleGlanceAt: now + 7500 + Math.random() * 6500,
      };
    }

    // 4. Asentimiento suave (curva seno amortiguada natural, 1 o 2 ciclos discretos)
    let nodPitch = 0;
    if (this.nodQueue.active) {
      this.nodQueue.phase += dt * 3.1;
      const maxPhase = Math.PI * this.nodQueue.cycles;
      if (this.nodQueue.phase >= maxPhase) {
        this.nodQueue.active = false;
      } else {
        const env = Math.sin((this.nodQueue.phase / maxPhase) * Math.PI);
        nodPitch = Math.sin(this.nodQueue.phase * 2.0) * this.nodQueue.strength * env * 0.058;
      }
    }

    // 5. Coordinación "Ojos lideran a la Cabeza" (Eye-leads-Head) con Zona Muerta (12%)
    const rawUserX = this.user.faceDetected ? Math.max(-1, Math.min(1, this.user.faceX)) : 0;
    const rawUserY = this.user.faceDetected ? Math.max(-1, Math.min(1, this.user.faceY)) : 0;

    // Los ojos siguen suavemente desde el primer momento (más desvío cognitivo si está pensando)
    let targetEyeX = rawUserX * 0.68;
    let targetEyeY = rawUserY * 0.45;
    if (this.gazeAversion.active) {
      targetEyeX = this.gazeAversion.targetX;
      targetEyeY = this.gazeAversion.targetY;
    } else if (!this.user.lookingAtSofia && this.user.faceDetected) {
      // Si el usuario miró a otro lado, Sofía suaviza la intensidad del contacto visual
      targetEyeX *= 0.45;
      targetEyeY += 0.08;
    }

    const eyeX = this.springs.eyeX.step(Math.max(-1, Math.min(1, targetEyeX)), dt);
    const eyeY = this.springs.eyeY.step(Math.max(-1, Math.min(1, targetEyeY)), dt);

    // Guardar historial para que la cabeza siga a los ojos con ~180 ms de retardo biológico
    this.gazeHistory.push({ t: now, x: rawUserX, y: rawUserY });
    while (this.gazeHistory.length > 1 && now - this.gazeHistory[0].t > 210) {
      this.gazeHistory.shift();
    }
    const lagged = this.gazeHistory[0] || { x: rawUserX, y: rawUserY };

    // Zona muerta del 12%: micro-movimientos tuyos solo los siguen sus ojos; desplazamientos mayores los acompaña su cabeza
    const applyDeadzone = (v, dz = 0.12) => {
      if (Math.abs(v) <= dz) return 0;
      return Math.sign(v) * ((Math.abs(v) - dz) / (1 - dz));
    };

    const dzX = applyDeadzone(lagged.x, 0.12);
    const dzY = applyDeadzone(lagged.y, 0.14);

    // Regla del 30%: ángulos de cabeza elegantes y discretos (máx. ~4.5°)
    const tSec = now * 0.001;
    const microDriftYaw = Math.sin(tSec * 0.37) * 0.011 + Math.cos(tSec * 0.71) * 0.006;
    const microDriftRoll = Math.sin(tSec * 0.43) * 0.010;
    const speakAccentYaw = speechInfo.speaking && !speechInfo.clausePaused
      ? Math.sin(tSec * 1.45) * 0.018 * (0.4 + speechInfo.stress * 0.6)
      : 0;
    const speakAccentPitch = speechInfo.speaking && !speechInfo.clausePaused
      ? Math.sin(tSec * 3.2) * 0.014 * (0.35 + speechInfo.jaw * 0.65)
      : 0;

    // Espejo sutil de inclinación de cabeza cuando escuchas/hablas + inclinación de escucha atenta
    const listenTilt = this.convState === 'LISTENING' || this.userSpeaking ? 0.032 : 0;
    const subtleUserRollMirror = this.user.faceDetected ? Math.max(-0.025, Math.min(0.025, this.user.userRoll * 0.22)) : 0;
    const thinkYaw = this.gazeAversion.active ? this.gazeAversion.targetX * 0.055 : 0;
    const thinkPitch = this.gazeAversion.active ? this.gazeAversion.targetY * 0.042 : 0;

    // Proximidad: si te acercas un poco, interés sutil sin zoom exagerado
    const proximityDelta = Math.max(-0.1, Math.min(0.15, (this.user.faceScale - 0.24) * 0.8));
    this.proximityInterest += (proximityDelta - this.proximityInterest) * dt * 2.0;

    const targetHeadYaw = Math.max(-0.075, Math.min(0.075, dzX * 0.058 + thinkYaw + speakAccentYaw + microDriftYaw));
    const targetHeadPitch = Math.max(-0.068, Math.min(0.068, dzY * 0.042 + thinkPitch + nodPitch + speakAccentPitch + (breath - 0.5) * 0.008));
    const targetHeadRoll = Math.max(-0.072, Math.min(0.072, listenTilt + this.empathyTilt + subtleUserRollMirror + dzX * 0.018 + microDriftRoll));

    const headYaw = this.springs.headYaw.step(targetHeadYaw, dt);
    const headPitch = this.springs.headPitch.step(targetHeadPitch, dt);
    const headRoll = this.springs.headRoll.step(targetHeadRoll, dt);

    // 6. Balanceo postural del torso (figura-8 orgánica visible pero elegante)
    const targetTorsoSway = Math.sin(tSec * 0.34) * 0.0085 + Math.cos(tSec * 0.61) * 0.003 + dzX * 0.0065;
    const targetTorsoLean = this.proximityInterest * 0.05 + (this.userSpeaking ? 0.010 : 0);
    const torsoSwayX = this.springs.torsoSwayX.step(targetTorsoSway, dt);
    const torsoLean = this.springs.torsoLean.step(targetTorsoLean, dt);

    // 7. Micro-gestos asimétricos y naturales de manos (solo activos suavemente al hablar / explicar)
    let targetLeftHand = Math.sin(tSec * 0.45) * 0.06;
    let targetRightHand = Math.cos(tSec * 0.39) * 0.06;
    if (speechInfo.speaking && !speechInfo.clausePaused) {
      const energy = 0.38 + speechInfo.jaw * 0.42 + speechInfo.stress * 0.35;
      targetLeftHand = (Math.sin(tSec * 1.95) * 0.55 + Math.sin(tSec * 3.1 + 0.7) * 0.28) * energy;
      targetRightHand = (Math.sin(tSec * 1.65 + 1.8) * 0.62 + Math.cos(tSec * 2.75) * 0.25) * energy;
    } else if (this.userSpeaking) {
      targetLeftHand = Math.sin(tSec * 0.6) * 0.12;
      targetRightHand = Math.cos(tSec * 0.55) * 0.10;
    }
    const leftHand = this.springs.leftHand.step(targetLeftHand, dt);
    const rightHand = this.springs.rightHand.step(targetRightHand, dt);

    // 8. Nodo sugerido del Grafo de Movimiento (Markov no repetitivo para clips MP4)
    this._updateDesiredMotionNode(now, speechInfo);

    return {
      eyeGaze: { x: eyeX, y: eyeY },
      headPose: { yaw: headYaw, pitch: headPitch, roll: headRoll },
      torso: { breath, swayX: torsoSwayX, lean: torsoLean },
      hands: { left: leftHand, right: rightHand },
      socialOverlay: { ...this.socialOverlay },
      gazeAversionActive: this.gazeAversion.active,
      motionNode: this.desiredMotionNode,
    };
  }

  _updateDesiredMotionNode(now, speechInfo) {
    if (speechInfo.speaking && !speechInfo.clausePaused) {
      this.desiredMotionNode = speechInfo.stress > 0.45 ? 'speak_explain' : 'speak_warm';
      return;
    }
    if (this.convState === 'THINKING' || this.socialOverlay.expression === 'think') {
      this.desiredMotionNode = 'think_glance';
      return;
    }
    if (this.socialOverlay.expression === 'empathy' && this.socialOverlay.strength > 0.25) {
      this.desiredMotionNode = 'listen_empathy';
      return;
    }
    if (this.socialOverlay.expression === 'celebrate' && this.socialOverlay.strength > 0.25) {
      this.desiredMotionNode = 'react_smile';
      return;
    }
    if (this.nodQueue.active) {
      this.desiredMotionNode = 'listen_nod';
      return;
    }
    if (this.userSpeaking || this.convState === 'LISTENING') {
      this.desiredMotionNode = 'listen_attentive';
      return;
    }

    // Rotación Markov en reposo (nunca repite el mismo estado indefinidamente)
    if (now >= this.nextIdleShiftAt) {
      const pool = ['idle_calm', 'idle_calm_b', 'idle_warm'];
      const choices = pool.filter((p) => p !== this.lastIdleVariant);
      this.lastIdleVariant = choices[Math.floor(Math.random() * choices.length)];
      this.nextIdleShiftAt = now + 5200 + Math.random() * 4800;
    }
    this.desiredMotionNode = this.lastIdleVariant;
  }
}
