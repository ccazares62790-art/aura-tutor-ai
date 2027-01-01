/**
 * Motor Biomecánico Humanoide (52 Canales ARKit + Máquina de Estados Estable)
 *
 * El "sistema nervioso" que hace que la Tutora se comporte como una persona real
 * independientemente del motor visual conectado (LAM 3DGS, Video Neural o Retrato 2.5D):
 *
 * - Estados limpios: IDLE | LISTENING | THINKING | SPEAKING
 * - Microsacadas oculares orgánicas (los ojos humanos nunca están 100% inmóviles)
 * - Parpadeo natural asíncrono con 18% de parpadeos dobles
 * - Pausa de pensamiento humana (desvío breve de mirada arriba-derecha antes de responder)
 * - Escucha activa (inclinación sutil de cabeza + asentimientos suaves al escucharte)
 * - Respiración torácica/hombros continua de ~4.2 s y micro-asimetría expresiva
 */

import { SpanishLipSyncTimeline } from './spanishLipSync.js';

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
    mouthSmileLeft: 0.36, mouthSmileRight: 0.34,
    cheekSquintLeft: 0.22, cheekSquintRight: 0.20,
    browInnerUp: 0.12, eyeSquintLeft: 0.14, eyeSquintRight: 0.14,
  },
  listening: {
    mouthSmileLeft: 0.22, mouthSmileRight: 0.21,
    browInnerUp: 0.18, browOuterUpLeft: 0.10, browOuterUpRight: 0.10,
    eyeWideLeft: 0.12, eyeWideRight: 0.12,
  },
  curious: {
    mouthSmileLeft: 0.12, mouthSmileRight: 0.04,
    mouthPressLeft: 0.18, mouthPressRight: 0.22,
    browOuterUpLeft: 0.42, browInnerUp: 0.26, browDownRight: 0.12,
    eyeSquintRight: 0.14,
  },
  celebrate: {
    mouthSmileLeft: 0.78, mouthSmileRight: 0.76,
    cheekSquintLeft: 0.56, cheekSquintRight: 0.54,
    eyeSquintLeft: 0.42, eyeSquintRight: 0.40,
    browOuterUpLeft: 0.28, browOuterUpRight: 0.28,
    jawOpen: 0.18,
  },
  speaking: {
    mouthSmileLeft: 0.28, mouthSmileRight: 0.26,
    browInnerUp: 0.18, cheekSquintLeft: 0.16, cheekSquintRight: 0.16,
  },
};

export class HumanBehaviorEngine {
  constructor() {
    this.state = 'IDLE'; // IDLE | LISTENING | THINKING | SPEAKING
    this.emotion = 'warm'; // warm | listening | curious | celebrate | speaking

    this.blendshapes = {};
    for (const ch of ARKIT_CHANNELS) this.blendshapes[ch] = 0;

    this.headPose = { yaw: 0, pitch: 0, roll: 0 };
    this.bodyMotion = { breath: 0, swayX: 0, nodOffset: 0, shoulderLift: 0 };

    // Objetivo de mirada externa (posición del estudiante en cámara [-1, 1])
    this.studentGaze = { x: 0, y: 0 };

    // Microsacadas oculares (movimientos naturales del ojo humano)
    this.saccade = { x: 0, y: 0, nextAt: performance.now() + 900 };
    this.currentEye = { x: 0, y: 0 };

    // Parpadeo orgánico
    this.blink = { amount: 0, phase: 'idle', nextAt: performance.now() + 2600, doubleQueued: false };

    // Impulso de asentimiento (escucha activa)
    this.nodImpulse = 0;

    // Pausa de pensamiento (desvío breve de mirada al elaborar una respuesta)
    this.thinkingGazeOffset = { x: 0, y: 0 };

    // Lip-Sync fonético español + soporte de formantes acústicos reales (Audio2ArkEngine)
    this.lipSync = new SpanishLipSyncTimeline();
    this.audio2Ark = null;
    this.speechStress = 0;

    this.startTime = performance.now();
    this.lastTick = this.startTime;
  }

  setState(newState) {
    if (this.state === newState) return;
    this.state = newState;

    if (newState === 'THINKING') {
      // Micro-comportamiento humano: al pensar una respuesta, la mirada se desvía brevemente arriba a un lado
      const dir = Math.random() > 0.4 ? 1 : -1;
      this.thinkingGazeOffset = { x: dir * 0.42, y: -0.28 };
      this.triggerBlink();
    } else {
      this.thinkingGazeOffset = { x: 0, y: 0 };
    }

    if (newState === 'LISTENING') {
      this.setEmotion('listening');
    }
  }

  setEmotion(emotion) {
    const map = { master: 'warm', warm: 'warm', listening: 'listening', speaking: 'speaking', curious: 'curious', celebrate: 'celebrate' };
    this.emotion = map[emotion] || 'warm';
  }

  setStudentPosition(normX, normY) {
    this.studentGaze.x = Math.max(-1, Math.min(1, normX));
    this.studentGaze.y = Math.max(-1, Math.min(1, normY));
  }

  triggerNod(strength = 1.0) {
    this.nodImpulse = Math.max(this.nodImpulse, strength);
  }

  triggerBlink() {
    if (this.blink.phase === 'idle') {
      this.blink.phase = 'closing';
    }
  }

  attachAudioAnalyzer(audio2ArkEngine) {
    this.audio2Ark = audio2ArkEngine;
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
    this.speechStress = Math.min(1, this.speechStress + 0.55);
  }

  stopSpeech() {
    this.lipSync.stop();
    if (this.state === 'SPEAKING') {
      this.setState('IDLE');
    }
  }

  step(now = performance.now()) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTick) / 1000));
    this.lastTick = now;
    const t = (now - this.startTime) / 1000;

    // 1. Respiración orgánica (~4.2s ciclo) + balanceo postural suave
    const breathWave = Math.sin(t * 1.48);
    this.bodyMotion.breath = (breathWave + 1) * 0.5;
    this.bodyMotion.shoulderLift = breathWave * 0.5 + Math.sin(t * 0.74) * 0.15;
    this.bodyMotion.swayX = Math.sin(t * 0.58) * 0.65 + Math.cos(t * 1.07) * 0.25;

    if (this.nodImpulse > 0.001) {
      this.nodImpulse = Math.max(0, this.nodImpulse - dt * 2.0);
    }
    this.bodyMotion.nodOffset = Math.sin(this.nodImpulse * Math.PI * 2) * this.nodImpulse;

    // 2. Parpadeo asíncrono natural (2.5 - 5.5 s, más frecuente en transiciones)
    if (this.blink.phase === 'idle' && now >= this.blink.nextAt) {
      this.blink.phase = 'closing';
      this.blink.doubleQueued = Math.random() < 0.18;
    }
    if (this.blink.phase === 'closing') {
      this.blink.amount = Math.min(1, this.blink.amount + dt * 14.5);
      if (this.blink.amount >= 1) this.blink.phase = 'opening';
    } else if (this.blink.phase === 'opening') {
      this.blink.amount = Math.max(0, this.blink.amount - dt * 9.8);
      if (this.blink.amount <= 0) {
        this.blink.phase = 'idle';
        this.blink.nextAt = this.blink.doubleQueued
          ? now + 160
          : now + 2600 + Math.random() * 2900;
        this.blink.doubleQueued = false;
      }
    }

    // 3. Microsacadas oculares (saltos rápidos naturales entre ojo izq/der del estudiante)
    if (now >= this.saccade.nextAt) {
      const span = this.state === 'SPEAKING' ? 0.16 : 0.11;
      this.saccade.x = (Math.random() - 0.5) * 2 * span;
      this.saccade.y = (Math.random() - 0.5) * 1.4 * span;
      this.saccade.nextAt = now + 450 + Math.random() * 950;
    }

    const desiredEyeX = Math.max(-1, Math.min(1, this.studentGaze.x * 0.55 + this.saccade.x + this.thinkingGazeOffset.x));
    const desiredEyeY = Math.max(-1, Math.min(1, this.studentGaze.y * 0.45 + this.saccade.y + this.thinkingGazeOffset.y));
    const eyeLerp = Math.min(1, dt * 14);
    this.currentEye.x += (desiredEyeX - this.currentEye.x) * eyeLerp;
    this.currentEye.y += (desiredEyeY - this.currentEye.y) * eyeLerp;

    // 4. Pose de cabeza 3D natural (yaw, pitch, roll en radianes)
    const listeningRoll = this.state === 'LISTENING' ? 0.055 : 0;
    const curiousRoll = this.emotion === 'curious' ? -0.048 : 0;
    const speakPitch = this.state === 'SPEAKING' ? Math.sin(t * 4.4) * 0.028 * (0.4 + this.speechStress) : 0;
    const speakYaw = this.state === 'SPEAKING' ? Math.sin(t * 1.9) * 0.035 : 0;

    const targetYaw = this.studentGaze.x * 0.16 + this.thinkingGazeOffset.x * 0.12 + speakYaw + Math.sin(t * 0.42) * 0.025;
    const targetPitch =
      this.studentGaze.y * 0.10 +
      this.thinkingGazeOffset.y * 0.08 +
      this.bodyMotion.nodOffset * 0.14 +
      speakPitch +
      breathWave * 0.012;
    const targetRoll = listeningRoll + curiousRoll + Math.sin(t * 0.51) * 0.018 + this.studentGaze.x * 0.03;

    const headLerp = Math.min(1, dt * 4.6);
    this.headPose.yaw += (targetYaw - this.headPose.yaw) * headLerp;
    this.headPose.pitch += (targetPitch - this.headPose.pitch) * headLerp;
    this.headPose.roll += (targetRoll - this.headPose.roll) * headLerp;

    // 5. Mezclador de 52 canales ARKit (Emoción + Audio Acústico FFT Real + Fonemas Español + Parpadeo)
    this.speechStress = Math.max(0, this.speechStress - dt * 3.2);
    const emoTargets = EMOTION_TARGETS[this.emotion] || EMOTION_TARGETS.warm;
    const acousticViseme = this.audio2Ark ? this.audio2Ark.sampleAudioFormants() : null;
    const phoneticViseme = this.state === 'SPEAKING' ? this.lipSync.sample(now) : null;
    const viseme = acousticViseme
      ? {
          // Fusión de alta precisión: onda acústica real (Kokoro/TTS) + forma fonética de vocales/consonantes
          jawOpen: Math.max(acousticViseme.jawOpen, (phoneticViseme?.jawOpen || 0) * 0.55),
          mouthFunnel: Math.max(acousticViseme.mouthFunnel, (phoneticViseme?.mouthFunnel || 0) * 0.65),
          mouthPucker: Math.max(acousticViseme.mouthPucker, (phoneticViseme?.mouthPucker || 0) * 0.65),
          mouthSmile: Math.max(acousticViseme.mouthSmile, (phoneticViseme?.mouthSmile || 0) * 0.5),
          mouthClose: acousticViseme.mouthClose > 0.3 ? acousticViseme.mouthClose : (phoneticViseme?.mouthClose || 0) * 0.7,
          mouthUpperUp: acousticViseme.mouthUpperUp,
          stress: acousticViseme.stress,
        }
      : phoneticViseme;

    const smooth = Math.min(1, dt * 11.5);
    const mouthSmooth = Math.min(1, dt * 20.0);

    for (const ch of ARKIT_CHANNELS) {
      let target = emoTargets[ch] || 0;

      // Parpadeo (ligera asimetría realista de 3%)
      if (ch === 'eyeBlinkLeft') target = this.blink.amount;
      if (ch === 'eyeBlinkRight') target = Math.min(1, this.blink.amount * 0.97);

      // Dirección ocular
      if (ch === 'eyeLookOutLeft' || ch === 'eyeLookInRight') target = Math.max(0, -this.currentEye.x);
      if (ch === 'eyeLookInLeft' || ch === 'eyeLookOutRight') target = Math.max(0, this.currentEye.x);
      if (ch === 'eyeLookUpLeft' || ch === 'eyeLookUpRight') target = Math.max(0, -this.currentEye.y);
      if (ch === 'eyeLookDownLeft' || ch === 'eyeLookDownRight') target = Math.max(0, this.currentEye.y);

      // Lip-Sync fonético y énfasis facial al hablar
      if (viseme) {
        if (ch === 'jawOpen') target = Math.max(target, viseme.jawOpen);
        if (ch === 'mouthFunnel') target = viseme.mouthFunnel;
        if (ch === 'mouthPucker') target = viseme.mouthPucker;
        if (ch === 'mouthClose') target = viseme.mouthClose;
        if (ch === 'mouthUpperUpLeft' || ch === 'mouthUpperUpRight') target = viseme.mouthUpperUp;
        if (ch === 'mouthSmileLeft' || ch === 'mouthSmileRight') {
          target = Math.max(target * 0.7, viseme.mouthSmile * 0.65);
        }
        if (ch === 'browInnerUp' || ch === 'browOuterUpLeft' || ch === 'browOuterUpRight') {
          target = Math.min(1, target + ((viseme.stress || 0) * 0.25 + this.speechStress * 0.18));
        }
      }

      const rate = ch.startsWith('jaw') || ch.startsWith('mouth') || ch.startsWith('eyeBlink') ? mouthSmooth : smooth;
      this.blendshapes[ch] += (target - this.blendshapes[ch]) * rate;
    }

    return {
      state: this.state,
      emotion: this.emotion,
      blendshapes: this.blendshapes,
      headPose: this.headPose,
      bodyMotion: this.bodyMotion,
      eyeGaze: this.currentEye,
    };
  }
}
