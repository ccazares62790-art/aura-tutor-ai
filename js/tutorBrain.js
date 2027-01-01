/**
 * Cerebro Conversacional de la Tutora ($0 — 100% Gratuito)
 *
 * Soporta 3 motores intercambiables sin costo de uso ni tarjetas de crédito:
 * 1. "smart-offline": Motor Socrático instantáneo integrado (0 descargas, 0 latencia,
 *    reacciona a modismos, gestos no verbales y memoria de sesión).
 * 2. "webllm": IA Open-Source real corriendo en el navegador con WebGPU (@mlc-ai/web-llm).
 * 3. "ollama": IA Local en tu PC corriendo gratis en http://localhost:11434 (Qwen, Gemma, Llama).
 */

import { REGIONAL_MODISMOS, SUBJECT_PRESETS, buildTutorSystemPrompt } from './config.js';

const WEBLLM_CDN = 'https://esm.run/@mlc-ai/web-llm';
const MEMORY_KEY = 'aura_tutor_memory_v1';

export class TutorBrain {
  constructor(settings, onEngineProgress) {
    this.settings = settings;
    this.onEngineProgress = onEngineProgress || (() => {});
    this.history = this._loadHistory();
    this.webllmEngine = null;
    this.webllmLoadedModel = null;
  }

  updateSettings(newSettings) {
    this.settings = { ...this.settings, ...newSettings };
  }

  _loadHistory() {
    try {
      const raw = localStorage.getItem(MEMORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.slice(-24) : [];
    } catch {
      return [];
    }
  }

  _saveHistory() {
    try {
      localStorage.setItem(MEMORY_KEY, JSON.stringify(this.history.slice(-24)));
    } catch {}
  }

  clearHistory() {
    this.history = [];
    this._saveHistory();
  }

  getHistory() {
    return this.history;
  }

  async initWebLLM() {
    if (!navigator.gpu) {
      throw new Error(
        'Tu navegador o tarjeta gráfica no soporta WebGPU para WebLLM. Puedes usar Ollama local o el Modo Tutor Instantáneo.'
      );
    }

    const modelId = this.settings.webllmModel;
    if (this.webllmEngine && this.webllmLoadedModel === modelId) {
      return this.webllmEngine;
    }

    this.onEngineProgress('Conectando con WebLLM (IA 100% local en tu navegador)...');
    const webllm = await import(WEBLLM_CDN);
    this.webllmEngine = await webllm.CreateMLCEngine(modelId, {
      initProgressCallback: (report) => {
        const pct = Math.round((report.progress || 0) * 100);
        this.onEngineProgress(report.text || `Descargando modelo local gratis... ${pct}%`);
      },
    });
    this.webllmLoadedModel = modelId;
    this.onEngineProgress(`IA local lista (${modelId})`);
    return this.webllmEngine;
  }

  parseEmotionTag(rawText) {
    const match = rawText.match(/^\s*\[(listening|warm|speaking|curious|celebrate)\]\s*/i);
    if (match) {
      return {
        emotion: match[1].toLowerCase(),
        text: rawText.slice(match[0].length).trim(),
      };
    }

    // Inferir emoción si el modelo no puso etiqueta explícita
    const lower = rawText.toLowerCase();
    let emotion = 'warm';
    if (lower.includes('¡') && (lower.includes('genial') || lower.includes('excelente') || lower.includes('padre') || lower.includes('chévere') || lower.includes('re bien') || lower.includes('guay'))) {
      emotion = 'celebrate';
    } else if (lower.includes('?') || lower.includes('duda') || lower.includes('paso a paso')) {
      emotion = 'curious';
    }
    return { emotion, text: rawText.trim() };
  }

  async ask(userMessage, nonVerbalContext = '') {
    this.history.push({ role: 'user', content: userMessage, ts: Date.now() });
    this._saveHistory();

    let rawReply = '';
    const engine = this.settings.aiEngine;

    try {
      if (engine === 'ollama') {
        rawReply = await this._askOllama(userMessage, nonVerbalContext);
      } else if (engine === 'webllm') {
        rawReply = await this._askWebLLM(userMessage, nonVerbalContext);
      } else {
        rawReply = this._askSmartOffline(userMessage, nonVerbalContext);
      }
    } catch (err) {
      console.warn('[TutorBrain] Fallback al modo instantáneo por error del motor:', err);
      this.onEngineProgress(`Aviso: ${err.message} (usando Tutor Instantáneo)`);
      rawReply = this._askSmartOffline(userMessage, nonVerbalContext);
    }

    const parsed = this.parseEmotionTag(rawReply);
    this.history.push({
      role: 'assistant',
      content: parsed.text,
      emotion: parsed.emotion,
      ts: Date.now(),
    });
    this._saveHistory();

    return parsed;
  }

  async _askOllama(userMessage, nonVerbalContext) {
    const baseUrl = (this.settings.ollamaUrl || 'http://localhost:11434').replace(/\/$/, '');
    const systemPrompt = buildTutorSystemPrompt(this.settings, nonVerbalContext);

    const messages = [
      { role: 'system', content: systemPrompt },
      ...this.history.slice(-10).map((m) => ({ role: m.role, content: m.content })),
    ];

    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.settings.ollamaModel || 'qwen2.5:3b',
        messages,
        stream: false,
      }),
    });

    if (!res.ok) {
      throw new Error(`No pude conectar con Ollama en ${baseUrl} (código ${res.status})`);
    }
    const data = await res.json();
    return data.message?.content || '[warm] ¡Listo! Cuéntame un poco más para ayudarte mejor.';
  }

  async _askWebLLM(userMessage, nonVerbalContext) {
    const engine = await this.initWebLLM();
    const systemPrompt = buildTutorSystemPrompt(this.settings, nonVerbalContext);

    const messages = [
      { role: 'system', content: systemPrompt },
      ...this.history.slice(-8).map((m) => ({ role: m.role, content: m.content })),
    ];

    const completion = await engine.chat.completions.create({
      messages,
      temperature: 0.72,
      max_tokens: 220,
    });

    return completion.choices?.[0]?.message?.content || '[warm] ¡Qué buena pregunta! Vamos a verla paso a paso.';
  }

  _askSmartOffline(userMessage, nonVerbalContext) {
    const msg = userMessage.toLowerCase();
    const region = REGIONAL_MODISMOS[this.settings.region] || REGIONAL_MODISMOS.mexico;
    const subject = SUBJECT_PRESETS[this.settings.subject] || SUBJECT_PRESETS.general;
    const name = this.settings.studentName ? `, ${this.settings.studentName}` : '';

    // Detectar presentación de nombre
    const nameMatch = userMessage.match(/(?:me llamo|soy)\s+([A-ZÁÉÍÓÚÑa-záéíóúñ]{2,20})/i);
    if (nameMatch && !msg.includes('estudiando') && !msg.includes('aprendiendo')) {
      const detectedName = nameMatch[1];
      this.settings.studentName = detectedName;
      return `[celebrate] ¡Qué gusto conocerte, ${detectedName}! Ya me lo guardé en mi memoria. Cuéntame, ¿qué quieres que practiquemos hoy en ${subject.label.toLowerCase()}?`;
    }

    // Reacción explícita a señales no verbales si hay duda
    const looksConfused = nonVerbalContext.toLowerCase().includes('duda');

    if (/(hola|buenas|qué onda|que onda|ey|hey|buenos días|buenas tardes|buenas noches)/i.test(msg) && msg.length < 40) {
      return `[warm] ${region.greeting}`;
    }

    if (/(no entiendo|me confundí|confundido|difícil|atoré|atore|enred|ayuda|otra vez|explícame)/i.test(msg) || looksConfused) {
      const prefix = {
        mexico: 'No te apures ni tantito',
        colombia: 'Tranqui, no pasa nada',
        argentina: 'Tranqui, che, es re normal',
        espana: 'No te preocupes en absoluto',
        latino: 'Tranquilo, es súper normal',
      }[region.id] || 'No te preocupes';
      return `[curious] ${prefix}${name}. Vamos a partirlo en piezas chiquitas: dime exactamente en qué palabra o paso sentiste que se desconectó la idea, y te pongo un ejemplo de la vida diaria.`;
    }

    if (/(entendí|entendi|ya vi|claro|gracias|súper|super|perfecto|genial|listo)/i.test(msg)) {
      return `[celebrate] ${region.celebratePhrase} ¿Quieres que hagamos un mini-reto rápido para asegurarnos de que ya quedó súper firme, o pasamos al siguiente punto?`;
    }

    if (/(inglés|ingles|english|pronunciación|verbo|frases)/i.test(msg)) {
      return `[speaking] ¡Me encanta practicar inglés! Hagámoslo natural: imagina que llegas a una cafetería y quieres pedir algo con buena vibra. Di en voz alta: "Hi! Could I get a coffee, please?" ¿Te animas a intentarlo o prefieres que veamos otra situación?`;
    }

    if (/(código|codigo|programar|javascript|python|html|ia|inteligencia artificial|app)/i.test(msg)) {
      return `[speaking] ¡Qué gran tema${name}! El secreto para programar sin enredarte es pensar cada función como una receta de cocina: qué ingredientes entran, qué pasa adentro y qué sale listo. ¿Quieres que empecemos por variables, lógica o cómo funciona esta misma app?`;
    }

    if (/(matemática|matematica|álgebra|algebra|ecuación|ecuacion|fracción|cálculo|calculo|números)/i.test(msg)) {
      return `[curious] Las mates se vuelven facilísimas cuando las ves como una balanza: lo que haces de un lado, lo haces del otro para mantener el equilibrio. Dime el ejercicio que tienes enfrente y lo resolvemos paso a paso juntos.`;
    }

    if (/(ejercicio|fitness|entrenar|hábito|habito|rutina|salud|dormir|estudio)/i.test(msg)) {
      return `[warm] La constancia le gana siempre a la intensidad de un solo día. Si combinamos bloques cortos de enfoque de 25 minutos con pausas activas de 5 minutos, tu cerebro retiene el doble. ¿Cómo va tu rutina hoy?`;
    }

    if (/(qué ves|que ves|me ves|mi cara|gesto|cámara|camara)/i.test(msg)) {
      return `[curious] ¡Sí te estoy viendo en vivo! Ahora mismo noto esto por tu cámara: ${nonVerbalContext || 'aún no activas la cámara; pruébala con el botón de video para que pueda leer tus gestos y mirarte directo'}. Prueba sonreír, fruncir el ceño o levantar la mano.`;
    }

    // Respuesta socrática inteligente con sabor regional + invitación a IA local avanzada
    const opener = {
      mexico: '¡Qué buena onda que preguntes eso!',
      colombia: '¡Qué buena pregunta, súper interesante!',
      argentina: '¡Mirá qué buen punto trajiste!',
      espana: '¡Qué buena pregunta, fíjate!',
      latino: '¡Me encanta que traigas ese tema!',
    }[region.id] || '¡Muy buena pregunta!';

    return `[speaking] ${opener}${name} Sobre "${userMessage.slice(0, 75)}", lo mejor para dominarlo de verdad es aterrizarlo a un caso concreto. Cuéntame qué sabes ya de esto con tus propias palabras y desde ahí lo construimos juntos. (Tip: en Ajustes puedes activar **WebLLM** u **Ollama** 100% gratis para conversaciones abiertas profundas).`;
  }
}
