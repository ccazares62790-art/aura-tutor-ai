/**
 * Motor de Analítica Cognitiva Multimodal en Tiempo Real ($0 — 100% Local)
 *
 * Fusiona señales visuales (MediaPipe 52 blendshapes + gestos) con el ritmo
 * conversacional para modelar el estado cognitivo del estudiante como lo haría
 * un tutor humano con 30 años de experiencia:
 *
 * - Atención (0-100%): estabilidad de contacto visual y presencia en cuadro
 * - Comprensión Estimada (0-100%): balance sonrisa/asentir vs ceño fruncido/dudas
 * - Compromiso Emocional: estado anímico predominante en la sesión
 * - Estrategia Pedagógica Dinámica: decide automáticamente qué técnica aplicar
 *   (Acelerar con reto | Mantener ritmo | Simplificar con analogía | Pausa activa)
 */

const PROFILE_KEY = 'aura_student_profile_v2';

export class CognitiveAnalyticsEngine {
  constructor() {
    this.attention = 82;
    this.comprehension = 75;
    this.engagement = 78;

    this.emotionWindow = []; // últimos 60 frames (~4s)
    this.confusionSignals = 0;
    this.positiveSignals = 0;
    this.turnsCount = 0;
    this.sessionStart = Date.now();

    this.profile = this._loadProfile();
  }

  _loadProfile() {
    try {
      const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}');
      return {
        topicsDiscussed: Array.isArray(saved.topicsDiscussed) ? saved.topicsDiscussed.slice(-12) : [],
        strengths: Array.isArray(saved.strengths) ? saved.strengths.slice(-8) : [],
        frictionPoints: Array.isArray(saved.frictionPoints) ? saved.frictionPoints.slice(-8) : [],
        totalSessions: (saved.totalSessions || 0) + 1,
        preferredPace: saved.preferredPace || 'equilibrado',
      };
    } catch {
      return {
        topicsDiscussed: [],
        strengths: [],
        frictionPoints: [],
        totalSessions: 1,
        preferredPace: 'equilibrado',
      };
    }
  }

  _saveProfile() {
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(this.profile));
    } catch {}
  }

  resetSession() {
    this.attention = 82;
    this.comprehension = 75;
    this.engagement = 78;
    this.emotionWindow = [];
    this.confusionSignals = 0;
    this.positiveSignals = 0;
    this.turnsCount = 0;
    this.sessionStart = Date.now();
  }

  /**
   * Ingiere telemetría visual frame a frame desde MediaPipe
   */
  ingestVision(telemetry) {
    if (!telemetry) return;

    const emo = telemetry.faceDetected ? telemetry.emotion : 'absent';
    this.emotionWindow.push(emo);
    if (this.emotionWindow.length > 60) this.emotionWindow.shift();

    // Suavizado exponencial estable (sin saltos nerviosos)
    if (!telemetry.faceDetected || emo === 'distracted') {
      this.attention = Math.max(15, this.attention - 0.65);
      this.engagement = Math.max(25, this.engagement - 0.25);
    } else {
      this.attention = Math.min(100, this.attention + 0.42);
      if (emo === 'happy' || emo === 'surprised') {
        this.comprehension = Math.min(100, this.comprehension + 0.55);
        this.engagement = Math.min(100, this.engagement + 0.6);
      } else if (emo === 'confused') {
        this.comprehension = Math.max(20, this.comprehension - 0.72);
      } else if (emo === 'focused') {
        this.comprehension = Math.min(92, this.comprehension + 0.08);
        this.engagement = Math.min(95, this.engagement + 0.12);
      }
    }
  }

  /**
   * Ingiere eventos discretos de gestos (asentir, negar, mano levantada, pulgar arriba)
   */
  ingestGesture(eventType) {
    if (eventType === 'nod' || eventType === 'thumbs_up' || eventType === 'smile') {
      this.positiveSignals++;
      this.comprehension = Math.min(100, this.comprehension + 6);
      this.engagement = Math.min(100, this.engagement + 5);
    } else if (eventType === 'confused' || eventType === 'shake') {
      this.confusionSignals++;
      this.comprehension = Math.max(18, this.comprehension - 9);
    } else if (eventType === 'hand_raised') {
      this.engagement = Math.min(100, this.engagement + 8);
    } else if (eventType === 'distracted') {
      this.attention = Math.max(20, this.attention - 12);
    }
  }

  /**
   * Analiza el mensaje verbal del estudiante para detectar comprensión, frustración y tema
   */
  ingestUserText(text) {
    if (!text) return;
    this.turnsCount++;
    const lower = text.toLowerCase();

    const confusionHits = /(no entiendo|confund|enred|difícil|dificil|otra vez|no sé|no se|ator|perdido|mal|qué significa)/i.test(lower);
    const masteryHits = /(entendí|entendi|ya vi|claro|fácil|facil|genial|perfecto|listo|exacto|sí tiene sentido)/i.test(lower);

    if (confusionHits) {
      this.confusionSignals++;
      this.comprehension = Math.max(20, this.comprehension - 12);
      const snippet = text.slice(0, 48);
      if (!this.profile.frictionPoints.includes(snippet)) {
        this.profile.frictionPoints = [...this.profile.frictionPoints.slice(-6), snippet];
      }
    } else if (masteryHits) {
      this.positiveSignals++;
      this.comprehension = Math.min(100, this.comprehension + 11);
      this.engagement = Math.min(100, this.engagement + 6);
    }

    // Extraer tema aproximado si es una frase sustantiva
    if (text.length > 12 && !/^(hola|buenas|gracias|ok|sí|si|no)\b/i.test(lower)) {
      const topic = text.replace(/[¿?¡!]/g, '').trim().slice(0, 42);
      if (topic && !this.profile.topicsDiscussed.includes(topic)) {
        this.profile.topicsDiscussed = [...this.profile.topicsDiscussed.slice(-9), topic];
      }
    }

    this._saveProfile();
  }

  /**
   * Determina la estrategia pedagógica adaptativa actual
   */
  getStrategy() {
    if (this.attention < 45) {
      return {
        code: 'reengage',
        label: 'Re-enfocar atención',
        directive: 'El estudiante muestra distracción o fatiga visual. Sé breve, enérgica, haz una pregunta directa y cercana para recuperar su atención.',
      };
    }
    if (this.comprehension < 52) {
      return {
        code: 'simplify',
        label: 'Simplificar con analogía',
        directive: 'El estudiante presenta señales de duda o baja comprensión. Baja el ritmo, usa una analogía súper cotidiana en 2 frases cortas y valida sin hacerlo sentir mal.',
      };
    }
    if (this.comprehension >= 82 && this.turnsCount >= 2) {
      return {
        code: 'challenge',
        label: 'Subir nivel / Mini-reto',
        directive: 'El estudiante domina bien el concepto actual. Celebra brevemente y lánzale un mini-reto práctico o siguiente nivel para mantenerlo motivado.',
      };
    }
    return {
      code: 'socratic',
      label: 'Guía socrática fluida',
      directive: 'Ritmo ideal. Explica con claridad cercana, ejemplo breve y cierra con una pregunta corta que lo haga pensar activamente.',
    };
  }

  getSnapshot() {
    const strategy = this.getStrategy();
    return {
      attention: Math.round(this.attention),
      comprehension: Math.round(this.comprehension),
      engagement: Math.round(this.engagement),
      strategy,
      turnsCount: this.turnsCount,
      minutesElapsed: Math.max(1, Math.round((Date.now() - this.sessionStart) / 60000)),
      recentTopics: this.profile.topicsDiscussed.slice(-4),
    };
  }

  /**
   * Genera el bloque analítico estructurado que se inyecta al cerebro IA de Sofía
   */
  buildAnalyticsContextForAI() {
    const s = this.getSnapshot();
    const topics = s.recentTopics.length ? `Temas recientes: ${s.recentTopics.join(' | ')}.` : '';
    return [
      `Telemetría cognitiva del estudiante -> Atención: ${s.attention}%, Comprensión estimada: ${s.comprehension}%, Compromiso: ${s.engagement}%.`,
      `Estrategia pedagógica recomendada ahora: [${s.strategy.label}] ${s.strategy.directive}`,
      topics,
    ]
      .filter(Boolean)
      .join(' ');
  }
}
