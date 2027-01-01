/**
 * Director Autónomo de Vida y Comportamiento Humano (Zero-Button Presence)
 *
 * Reemplaza por completo la lógica de botones manuales ("Verme", "Llamar", "Hablar", "Sonreír").
 * Gobierna el comportamiento social real de Sofía igual que una persona viva:
 *
 * 1. Detección de presencia: te saluda sola cuando entras a cuadro o cuando regresas.
 * 2. Filtro de atención mutua (Mutual-Gaze Gate): solo toma iniciativa cuando miras hacia ella.
 * 3. Interrupción real (Barge-In): si hablas encima o levantas la mano, cede el turno al instante.
 * 4. Iniciativa empática y ritmo natural:
 *    - Si te ve dudando >2.8s → ofrece explicarlo distinto sin que lo pidas.
 *    - Si guardas silencio mirándola ~22s → rompe el hielo con naturalidad.
 *    - Si te alejas de la cámara >12s → entra en reposo tranquilo hasta que vuelvas.
 */

import { REGIONAL_MODISMOS } from './config.js?v=50';

export class AutonomousLifeDirector {
  constructor({ onProactiveSpeak, onAutonomousState, getContext }) {
    this.onProactiveSpeak = onProactiveSpeak || (async () => {});
    this.onAutonomousState = onAutonomousState || (() => {});
    this.getContext = getContext || (() => ({}));

    this.running = false;
    this.timerId = null;

    this.hasGreetedInitial = false;
    this.userPresent = false;
    this.userLookingAtMe = false;
    this.lastFaceSeenAt = 0;
    this.absentSince = 0;
    this.lastInteractionAt = Date.now();
    this.lastProactiveAt = 0;
    this.currentEmotion = 'focused';
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastInteractionAt = Date.now();
    this.timerId = setInterval(() => this._tick(), 1200);
  }

  stop() {
    this.running = false;
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  markHumanActivity() {
    this.lastInteractionAt = Date.now();
  }

  /**
   * Recibe telemetría continua de MediaPipe (sin ningún botón)
   */
  ingestPresence(telemetry) {
    if (!this.running || !telemetry) return;
    const now = Date.now();

    if (telemetry.faceDetected) {
      const wasAbsentLong = !this.userPresent && this.absentSince > 0 && now - this.absentSince > 12000;
      this.userPresent = true;
      this.lastFaceSeenAt = now;
      this.absentSince = 0;
      this.userLookingAtMe = telemetry.emotion !== 'distracted' && Math.abs(telemetry.faceX) < 0.55;
      this.currentEmotion = telemetry.emotion;

      if (!this.hasGreetedInitial) {
        this.hasGreetedInitial = true;
        this._triggerProactive('initial_greeting');
      } else if (wasAbsentLong) {
        this._triggerProactive('welcome_back');
      }
    } else {
      if (this.userPresent && now - this.lastFaceSeenAt > 3500) {
        this.userPresent = false;
        this.userLookingAtMe = false;
        this.absentSince = now;
        this.onAutonomousState('WAITING_ALONE');
      }
    }
  }

  /**
   * Reacciona de forma autónoma a gestos naturales
   */
  ingestGesture(ev) {
    if (!this.running || !ev) return;
    const ctx = this.getContext();
    if (ctx.isBusy) return;

    const region = REGIONAL_MODISMOS[ctx.region] || REGIONAL_MODISMOS.mexico;

    if (ev.type === 'hand_raised') {
      this.markHumanActivity();
      this.onProactiveSpeak(region.handRaisedReply, 'listening', { interrupt: true });
    } else if (ev.type === 'confused' && !ctx.isSpeaking && this.userLookingAtMe) {
      this._triggerProactive('empathy_confusion');
    } else if (ev.type === 'thumbs_up' && !ctx.isSpeaking) {
      this._triggerProactive('celebrate_thumbs');
    }
  }

  /**
   * Si el usuario entró sin cámara (o cámara denegada), Sofía igualmente saluda de forma autónoma
   */
  triggerEntryGreetingIfNeeded() {
    setTimeout(() => {
      if (this.running && !this.hasGreetedInitial) {
        this.hasGreetedInitial = true;
        this._triggerProactive('initial_greeting');
      }
    }, 1800);
  }

  _tick() {
    if (!this.running) return;
    const now = Date.now();
    const ctx = this.getContext();

    if (ctx.isBusy || ctx.isSpeaking || ctx.userSpeaking) {
      this.lastInteractionAt = now;
      return;
    }

    // Si el estudiante está frente a Sofía mirándola en silencio por ~24s, ella rompe el hielo con naturalidad
    const silentMs = now - this.lastInteractionAt;
    const sinceProactiveMs = now - this.lastProactiveAt;
    if (this.userPresent && this.userLookingAtMe && silentMs > 24000 && sinceProactiveMs > 35000) {
      this._triggerProactive('natural_checkin');
    }
  }

  async _triggerProactive(kind) {
    const now = Date.now();
    const ctx = this.getContext();
    if (ctx.isBusy || ctx.isSpeaking) return;
    if (kind !== 'initial_greeting' && now - this.lastProactiveAt < 14000) return;

    const region = REGIONAL_MODISMOS[ctx.region] || REGIONAL_MODISMOS.mexico;
    const name = ctx.studentName ? `, ${ctx.studentName}` : '';

    this.lastProactiveAt = now;
    this.lastInteractionAt = now;

    if (kind === 'initial_greeting') {
      const hello = ctx.studentName
        ? `¡Hola${name}! Qué gusto verte por acá. ¿De qué te gustaría que platiquemos o qué aprendemos hoy?`
        : region.greeting;
      await this.onProactiveSpeak(hello, 'warm', { interrupt: false });
    } else if (kind === 'welcome_back') {
      await this.onProactiveSpeak(`¡Volviste${name}! Aquí seguía esperándote. ¿Retomamos donde nos quedamos?`, 'celebrate', { interrupt: false });
    } else if (kind === 'empathy_confusion') {
      await this.onProactiveSpeak(region.confusionPrompt, 'curious', { interrupt: false });
    } else if (kind === 'celebrate_thumbs') {
      await this.onProactiveSpeak(region.nodAck, 'celebrate', { interrupt: false });
    } else if (kind === 'natural_checkin') {
      const prompts = [
        `Te veo pensativo${name}… ¿en qué estás pensando o quieres que te proponga un reto rápido?`,
        `Aquí estoy contigo${name}. Si quieres practicar algo o contarme una idea, solo háblame con confianza.`,
      ];
      const pick = prompts[Math.floor(Math.random() * prompts.length)];
      await this.onProactiveSpeak(pick, 'warm', { interrupt: false });
    }
  }
}
