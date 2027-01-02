/**
 * Motor Biomecánico Humanoide v5.0 (52 Canales ARKit + Kinesia Social Recíproca)
 *
 * El "sistema nervioso" que gobierna a Sofía en tiempo real (60 FPS):
 * - Estados conversacionales: IDLE | LISTENING | THINKING | SPEAKING
 * - Integra `KinesicsEngine` para comunicación no verbal real y sutil (Regla del 30%):
 *     • Coordinación "Ojos lideran a la Cabeza" con Zona Muerta (12%) y resorte amortiguado
 *     • Espejo emocional sutil (sonrisa, empatía, asentimiento) con latencia orgánica 380–650 ms
 *     • Backchanneling discreto al escucharte hablar
 *     • Desvío cognitivo elegante de mirada al pensar una respuesta
 *     • Reflejo real de parpadeo al cambiar dirección de mirada + 18% parpadeos dobles
 *     • Respiración biológica variable (3.8–4.7 s) y micro-gestos asimétricos de manos
 */

import { SpanishLipSyncTimeline } from './spanishLipSync.js';
import { KinesicsEngine } from './kinesicsEngine.js?v=70';

export const ARKIT_CHANNELS = [
  'eyeBlinkLeft', 'eyeBlinkRight',
  'eyeLookUpLeft', 'eyeLookUpRight', 'eyeLookDownLeft', 'eyeLookDownRight',
  'eyeLookInLeft', 'eyeLookInRight', 'eyeLookOutLeft', 'eyeLookOutRight',
  'eyeSquintLeft', 'eyeSquintRight', 'eyeWideLeft', 'eyeWideRight',
  'browDownLeft', 'browDownRight', 'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight',
  'cheekPuff', 'cheekSquintLeft', 'cheekSquintRight',
  'jawOpen', 'jawForward', 'jawLeft', 'jawRight',
  'mouthClose', 'mouthFunnel', 'mouthPucker',
  'mouthSmileLeft', 'mouthSmileRight', 'mouthFrownLeft', 'mouthFrownRight',
  'mouthUpperUpLeft', 'mouthUpperUpRight', 'mouthLowerDownLeft', 'mouthLowerDownRight',
  'mouthPressLeft', 'mouthPressRight', 'mouthStretchLeft', 'mouthStretchRight',
  'noseSneerLeft', 'noseSneerRight',
];

const EMOTION_TARGETS = {
  warm: {
    mouthSmileLeft: 0.34, mouthSmileRight: 0.32,
    cheekSquintLeft: 0.20, cheekSquintRight: 0.18,
    browInnerUp: 0.10, eyeSquintLeft: 0.12, eyeSquintRight: 0.12,
  },
  listening: {
    mouthSmileLeft: 0.20, mouthSmileRight: 0.19,
    browInnerUp: 0.16, browOuterUpLeft: 0.08, browOuterUpRight: 0.08,
    eyeWideLeft: 0.08, eyeWideRight: 0.08,
  },
  empathy: {
    mouthSmileLeft: 0.15, mouthSmileRight: 0.14,
    browInnerUp: 0.32, browOuterUpLeft: 0.06, browOuterUpRight: 0.06,
    eyeSquintLeft: 0.14, eyeSquintRight: 0.14,
  },
  think: {
    mouthSmileLeft: 0.06, mouthSmileRight: 0.06,
    mouthPressLeft: 0.14, mouthPressRight: 0.14,
    browInnerUp: 0.14, browOuterUpRight: 0.12,
  },
  curious: {
    mouthSmileLeft: 0.14, mouthSmileRight: 0.06,
    mouthPressLeft: 0.14, mouthPressRight: 0.18,
    browOuterUpLeft: 0.38, browInnerUp: 0.24, browDownRight: 0.10,
    eyeSquintRight: 0.12,
  },
  celebrate: {
    mouthSmileLeft: 0.72, mouthSmileRight: 0.70,
    cheekSquintLeft: 0.50, cheekSquintRight: 0.48,
    eyeSquintLeft: 0.36, eyeSquintRight: 0.34,
    browOuterUpLeft: 0.24, browOuterUpRight: 0.24,
    jawOpen: 0.12,
  },
  speaking: {
    mouthSmileLeft: 0.26, mouthSmileRight: 0.24,
    browInnerUp: 0.16, cheekSquintLeft: 0.14, cheekSquintRight: 0.14,
  },
};

export class HumanBehaviorEngine {
  constructor() {
    this.state = 'IDLE'; // IDLE | LISTENING | THINKING | SPEAKING
    this.emotion = 'warm'; // warm | listening | empathy | think | curious | celebrate | speaking

    this.kinesics = new KinesicsEngine();

    this.blendshapes = {};
    for (const ch of ARKIT_CHANNELS) this.blendshapes[ch] = 0;

    this.headPose = { yaw: 0, pitch: 0, roll: 0 };
    this.bodyMotion = { breath: 0.5, swayX: 0, lean: 0, nodOffset: 0, shoulderLift: 0 };
    this.hands = { left: 0, right: 0 };

    // Microsacadas oculares (movimientos rápidos fisiológicos entre ojo izq/der de quien te habla)
    this.saccade = { x: 0, y: 0, nextAt: performance.now() + 950 };
    this.currentEye = { x: 0, y: 0 };
    this._prevEyeX = 0;

    // Parpadeo orgánico asíncrono
    this.blink = { amount: 0, phase: 'idle', nextAt: performance.now() + 2600, doubleQueued: false };

    // Lip-Sync fonético español + analizador acústico FFT
    this.lipSync = new SpanishLipSyncTimeline();
    this.audio2Ark = null;
    this.speechStress = 0;
    this.isClausePaused = false;

    this.startTime = performance.now();
    this.lastTick = this.startTime;
  }

  setState(newState) {
    if (this.state === newState) return;
    this.state = newState;
    this.kinesics.setConversationState(newState);

    if (newState === 'THINKING' || newState === 'SPEAKING') {
      this.triggerBlink();
    }
    if (newState === 'LISTENING') {
      this.setEmotion('listening');
    }
  }

  setEmotion(emotion) {
    const map = {
      master: 'warm',
      warm: 'warm',
      listening: 'listening',
      empathy: 'empathy',
      think: 'think',
      speaking: 'speaking',
      curious: 'curious',
      celebrate: 'celebrate',
    };
    this.emotion = map[emotion] || 'warm';
  }

  setStudentPosition(normX, normY) {
    this.kinesics.ingestVision({
      faceDetected: true,
      faceX: normX,
      faceY: normY,
      faceScale: this.kinesics.user.faceScale,
      userRoll: this.kinesics.user.userRoll,
      emotion: this.kinesics.user.emotion,
      smileScore: this.kinesics.user.smileScore,
      frownScore: this.kinesics.user.frownScore,
    });
  }

  ingestVision(telemetry) {
    this.kinesics.ingestVision(telemetry);
  }

  ingestUserGesture(type) {
    this.kinesics.ingestUserGesture(type);
  }

  notifyUserSpeakingPulse() {
    this.kinesics.notifyUserSpeakingPulse();
  }

  triggerNod(strength = 0.55) {
    this.kinesics.triggerSoftNod(strength, 1);
  }

  triggerBlink() {
    if (this.blink.phase === 'idle') {
      this.blink.phase = 'closing';
    }
  }

  attachAudioAnalyzer(audio2ArkEngine) {
    this.audio2Ark = audio2ArkEngine;
  }

  setClausePaused(paused) {
    this.isClausePaused = Boolean(paused);
  }

  prepareSpeech(text, rate = 1.0) {
    this.lipSync.prepare(text, rate);
  }

  startSpeech() {
    this.setState('SPEAKING');
    this.lipSync.start();
  }

  syncSpeechWord(charIndex, totalChars) {
    this.lipSync.syncToCharIndex(charIndex, totalChars);
    this.speechStress = Math.min(1, this.speechStress + 0.52);
  }

  stopSpeech() {
    this.lipSync.stop();
    this.isClausePaused = false;
    if (this.state === 'SPEAKING') {
      this.setState('IDLE');
    }
  }

  step(now = performance.now()) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTick) / 1000));
    this.lastTick = now;

    // 1. Mezclador acústico + fonético para sincronía labial y énfasis facial
    this.speechStress = Math.max(0, this.speechStress - dt * 3.0);
    const acousticViseme = this.audio2Ark ? this.audio2Ark.sampleAudioFormants() : null;
    const phoneticViseme = this.state === 'SPEAKING' && !this.isClausePaused ? this.lipSync.sample(now) : null;
    const viseme = acousticViseme
      ? {
          jawOpen: Math.max(acousticViseme.jawOpen, (phoneticViseme?.jawOpen || 0) * 0.55),
          mouthFunnel: Math.max(acousticViseme.mouthFunnel, (phoneticViseme?.mouthFunnel || 0) * 0.65),
          mouthPucker: Math.max(acousticViseme.mouthPucker, (phoneticViseme?.mouthPucker || 0) * 0.65),
          mouthSmile: Math.max(acousticViseme.mouthSmile, (phoneticViseme?.mouthSmile || 0) * 0.5),
          mouthClose: acousticViseme.mouthClose > 0.3 ? acousticViseme.mouthClose : (phoneticViseme?.mouthClose || 0) * 0.7,
          mouthUpperUp: acousticViseme.mouthUpperUp,
          stress: acousticViseme.stress,
        }
      : phoneticViseme;

    // 2. Avanzar Kinesia Social Recíproca (Ojos lideran a la Cabeza, Zona Muerta, Backchanneling, Respiración)
    const kin = this.kinesics.step(now, dt, {
      speaking: this.state === 'SPEAKING',
      jaw: viseme?.jawOpen || 0,
      stress: Math.max(this.speechStress, viseme?.stress || 0),
      clausePaused: this.isClausePaused,
    });

    // 3. Parpadeo asíncrono natural (2.7–5.8 s + 18% doble parpadeo + reflejo en cambios de mirada)
    if (Math.abs(kin.eyeGaze.x - this._prevEyeX) > 0.24 && this.blink.phase === 'idle') {
      this.blink.phase = 'closing';
      this.blink.doubleQueued = false;
    }
    this._prevEyeX += (kin.eyeGaze.x - this._prevEyeX) * Math.min(1, dt * 8);

    if (this.blink.phase === 'idle' && now >= this.blink.nextAt) {
      this.blink.phase = 'closing';
      this.blink.doubleQueued = Math.random() < 0.18;
    }
    if (this.blink.phase === 'closing') {
      this.blink.amount = Math.min(1, this.blink.amount + dt * 15.0);
      if (this.blink.amount >= 1) this.blink.phase = 'opening';
    } else if (this.blink.phase === 'opening') {
      this.blink.amount = Math.max(0, this.blink.amount - dt * 10.2);
      if (this.blink.amount <= 0) {
        this.blink.phase = 'idle';
        this.blink.nextAt = this.blink.doubleQueued
          ? now + 170
          : now + 2700 + Math.random() * 3100;
        this.blink.doubleQueued = false;
      }
    }

    // 4. Microsacadas fisiológicas sutiles (el ojo vivo nunca está 100% congelado)
    if (now >= this.saccade.nextAt) {
      const span = this.state === 'SPEAKING' ? 0.12 : 0.08;
      this.saccade.x = (Math.random() - 0.5) * 2 * span;
      this.saccade.y = (Math.random() - 0.5) * 1.2 * span;
      this.saccade.nextAt = now + 520 + Math.random() * 1100;
    }

    this.currentEye.x = Math.max(-1, Math.min(1, kin.eyeGaze.x + this.saccade.x));
    this.currentEye.y = Math.max(-1, Math.min(1, kin.eyeGaze.y + this.saccade.y));

    this.headPose = kin.headPose;
    this.bodyMotion = {
      breath: kin.torso.breath,
      swayX: kin.torso.swayX,
      lean: kin.torso.lean,
      nodOffset: kin.headPose.pitch,
      shoulderLift: (kin.torso.breath - 0.5) * 0.85,
    };
    this.hands = kin.hands;

    // 5. Fusión de 52 canales ARKit (Emoción base + Overlay social recíproco + Visema + Parpadeo)
    const baseEmoTargets = EMOTION_TARGETS[this.emotion] || EMOTION_TARGETS.warm;
    const socialEmo = kin.socialOverlay.expression && kin.socialOverlay.strength > 0.02
      ? EMOTION_TARGETS[kin.socialOverlay.expression]
      : null;
    const socialAlpha = socialEmo ? kin.socialOverlay.strength : 0;

    const smooth = Math.min(1, dt * 10.5);
    const mouthSmooth = Math.min(1, dt * 19.0);

    for (const ch of ARKIT_CHANNELS) {
      let target = baseEmoTargets[ch] || 0;
      if (socialEmo) {
        target = target * (1 - socialAlpha * 0.75) + (socialEmo[ch] || 0) * (socialAlpha * 0.75);
      }

      if (ch === 'eyeBlinkLeft') target = this.blink.amount;
      if (ch === 'eyeBlinkRight') target = Math.min(1, this.blink.amount * 0.97);

      if (ch === 'eyeLookOutLeft' || ch === 'eyeLookInRight') target = Math.max(0, -this.currentEye.x);
      if (ch === 'eyeLookInLeft' || ch === 'eyeLookOutRight') target = Math.max(0, this.currentEye.x);
      if (ch === 'eyeLookUpLeft' || ch === 'eyeLookUpRight') target = Math.max(0, -this.currentEye.y);
      if (ch === 'eyeLookDownLeft' || ch === 'eyeLookDownRight') target = Math.max(0, this.currentEye.y);

      if (viseme) {
        if (ch === 'jawOpen') target = Math.max(target, viseme.jawOpen);
        if (ch === 'mouthFunnel') target = viseme.mouthFunnel;
        if (ch === 'mouthPucker') target = viseme.mouthPucker;
        if (ch === 'mouthClose') target = viseme.mouthClose;
        if (ch === 'mouthUpperUpLeft' || ch === 'mouthUpperUpRight') target = viseme.mouthUpperUp;
        if (ch === 'mouthSmileLeft' || ch === 'mouthSmileRight') {
          target = Math.max(target * 0.72, viseme.mouthSmile * 0.62);
        }
        if (ch === 'browInnerUp' || ch === 'browOuterUpLeft' || ch === 'browOuterUpRight') {
          target = Math.min(1, target + ((viseme.stress || 0) * 0.22 + this.speechStress * 0.16));
        }
      }

      const rate = ch.startsWith('jaw') || ch.startsWith('mouth') || ch.startsWith('eyeBlink') ? mouthSmooth : smooth;
      this.blendshapes[ch] += (target - this.blendshapes[ch]) * rate;
    }

    return {
      state: this.state,
      emotion: this.emotion,
      socialOverlay: kin.socialOverlay,
      gazeAversionActive: kin.gazeAversionActive,
      motionNode: kin.motionNode,
      blendshapes: this.blendshapes,
      headPose: this.headPose,
      bodyMotion: this.bodyMotion,
      hands: this.hands,
      eyeGaze: this.currentEye,
    };
  }
}
