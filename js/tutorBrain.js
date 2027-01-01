/**
 * Cerebro Conversacional Evolucionado Gen 2 ($0 — 100% Gratuito)
 *
 * Motores soportados (todos gratuitos):
 * 1. "gemini-free": Google Gemini API Free Tier (sin tarjeta de crédito, <600ms,
 *    ideal para iPhone/iPad/PC con inteligencia de clase mundial).
 * 2. "groq-free": Groq Cloud Free Tier (Llama 3.3 70B / Qwen ultra rápido en <400ms, gratis).
 * 3. "webllm": IA Open-Source local en navegador vía WebGPU (@mlc-ai/web-llm).
 * 4. "ollama": IA Local en tu PC corriendo gratis en http://localhost:11434.
 * 5. "smart-offline": Motor Socrático Analítico mejorado (funciona al instante sin clave).
 */

import { REGIONAL_MODISMOS, SUBJECT_PRESETS, buildTutorSystemPrompt } from './config.js';

const WEBLLM_CDN = 'https://esm.run/@mlc-ai/web-llm';
const MEMORY_KEY = 'aura_tutor_memory_v2';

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
      return Array.isArray(parsed) ? parsed.slice(-30) : [];
    } catch {
      return [];
    }
  }

  _saveHistory() {
    try {
      localStorage.setItem(MEMORY_KEY, JSON.stringify(this.history.slice(-30)));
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
        'Este navegador no soporta WebGPU para WebLLM. Usa Gemini Gratis (ideal para iPhone) u Ollama en PC.'
      );
    }

    const modelId = this.settings.webllmModel;
    if (this.webllmEngine && this.webllmLoadedModel === modelId) {
      return this.webllmEngine;
    }

    this.onEngineProgress('Cargando WebLLM local en tu GPU...');
    const webllm = await import(WEBLLM_CDN);
    this.webllmEngine = await webllm.CreateMLCEngine(modelId, {
      initProgressCallback: (report) => {
        const pct = Math.round((report.progress || 0) * 100);
        this.onEngineProgress(report.text || `Descargando modelo local... ${pct}%`);
      },
    });
    this.webllmLoadedModel = modelId;
    this.onEngineProgress(`IA local lista (${modelId})`);
    return this.webllmEngine;
  }

  parseEmotionTag(rawText) {
    const cleanRaw = (rawText || '').replace(/\*\*/g, '').replace(/__/g, '').trim();
    const match = cleanRaw.match(/^\s*\[(listening|warm|speaking|curious|celebrate)\]\s*/i);
    if (match) {
      return {
        emotion: match[1].toLowerCase(),
        text: cleanRaw.slice(match[0].length).trim(),
      };
    }

    const lower = cleanRaw.toLowerCase();
    let emotion = 'warm';
    if (/(¡.*(genial|excelente|padre|chévere|re bien|guay|bravo|exacto))/i.test(lower)) {
      emotion = 'celebrate';
    } else if (/(duda|paso a paso|ejemplo|tranqui|no te apures|calma)/i.test(lower)) {
      emotion = 'curious';
    }
    return { emotion, text: cleanRaw };
  }

  async ask(userMessage, nonVerbalContext = '', analyticsContext = '') {
    this.history.push({ role: 'user', content: userMessage, ts: Date.now() });
    this._saveHistory();

    const combinedContext = [nonVerbalContext, analyticsContext].filter(Boolean).join('\n');
    let rawReply = '';
    const engine = this.settings.aiEngine;

    try {
      if (engine === 'gemini-free') {
        rawReply = await this._askGeminiFree(combinedContext);
      } else if (engine === 'groq-free') {
        rawReply = await this._askGroqFree(combinedContext);
      } else if (engine === 'ollama') {
        rawReply = await this._askOllama(combinedContext);
      } else if (engine === 'webllm') {
        rawReply = await this._askWebLLM(combinedContext);
      } else {
        rawReply = this._askSmartOffline(userMessage, nonVerbalContext, analyticsContext);
      }
    } catch (err) {
      console.warn('[TutorBrain] Fallback seguro al motor offline:', err);
      this.onEngineProgress(`Aviso del motor: ${err.message}`);
      rawReply = this._askSmartOffline(userMessage, nonVerbalContext, analyticsContext);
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

  async _askGeminiFree(combinedContext) {
    const apiKey = (this.settings.geminiApiKey || '').trim();
    if (!apiKey) {
      throw new Error('Falta tu clave gratuita de Google AI Studio en Ajustes (se obtiene gratis en aistudio.google.com).');
    }
    const model = this.settings.geminiModel || 'gemini-2.5-flash';
    const systemPrompt = buildTutorSystemPrompt(this.settings, combinedContext);

    const contents = this.history.slice(-14).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: { temperature: 0.78, maxOutputTokens: 280 },
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Gemini API (${res.status}): ${errText.slice(0, 90)}`);
    }
    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text || '[warm] ¡Qué interesante! Cuéntame un poco más.';
  }

  async _askGroqFree(combinedContext) {
    const apiKey = (this.settings.groqApiKey || '').trim();
    if (!apiKey) {
      throw new Error('Falta tu clave gratuita de Groq en Ajustes (console.groq.com).');
    }
    const systemPrompt = buildTutorSystemPrompt(this.settings, combinedContext);
    const messages = [
      { role: 'system', content: systemPrompt },
      ...this.history.slice(-14).map((m) => ({ role: m.role, content: m.content })),
    ];

    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: this.settings.groqModel || 'llama-3.3-70b-versatile',
        messages,
        temperature: 0.75,
        max_tokens: 260,
      }),
    });

    if (!res.ok) {
      throw new Error(`Groq API error (${res.status})`);
    }
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '[warm] ¡Buen punto! Vamos a profundizar en eso.';
  }

  async _askOllama(combinedContext) {
    const baseUrl = (this.settings.ollamaUrl || 'http://localhost:11434').replace(/\/$/, '');
    const systemPrompt = buildTutorSystemPrompt(this.settings, combinedContext);

    const messages = [
      { role: 'system', content: systemPrompt },
      ...this.history.slice(-12).map((m) => ({ role: m.role, content: m.content })),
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
      throw new Error(`Ollama no respondió en ${baseUrl} (${res.status})`);
    }
    const data = await res.json();
    return data.message?.content || '[warm] ¡Listo! Cuéntame un poco más.';
  }

  async _askWebLLM(combinedContext) {
    const engine = await this.initWebLLM();
    const systemPrompt = buildTutorSystemPrompt(this.settings, combinedContext);

    const messages = [
      { role: 'system', content: systemPrompt },
      ...this.history.slice(-8).map((m) => ({ role: m.role, content: m.content })),
    ];

    const completion = await engine.chat.completions.create({
      messages,
      temperature: 0.74,
      max_tokens: 230,
    });

    return completion.choices?.[0]?.message?.content || '[warm] ¡Qué buena pregunta! Vamos paso a paso.';
  }

  _askSmartOffline(userMessage, nonVerbalContext, analyticsContext) {
    const msg = userMessage.toLowerCase().trim();
    const region = REGIONAL_MODISMOS[this.settings.region] || REGIONAL_MODISMOS.mexico;
    const subject = SUBJECT_PRESETS[this.settings.subject] || SUBJECT_PRESETS.general;
    const name = this.settings.studentName ? `, ${this.settings.studentName}` : '';

    // 1. Detección inteligente de nombre (incluso si el usuario solo escribe su nombre propio como "Ernesto")
    const explicitName = userMessage.match(/(?:me llamo|soy|mi nombre es)\s+([A-ZÁÉÍÓÚÑa-záéíóúñ]{2,20})/i);
    const singleWordName =
      this.history.length <= 3 &&
      /^[A-ZÁÉÍÓÚÑa-záéíóúñ]{3,16}$/.test(userMessage.trim()) &&
      !/(hola|buenas|ayuda|ingles|inglés|codigo|código|mates|si|sí|no|gracias|bien|mal|listo)/i.test(msg);

    if (explicitName || singleWordName) {
      const detected = explicitName ? explicitName[1] : userMessage.trim();
      const formatted = detected.charAt(0).toUpperCase() + detected.slice(1).toLowerCase();
      this.settings.studentName = formatted;
      return `[celebrate] ¡Qué gusto conocerte, ${formatted}! Ya guardé tu nombre en mi memoria. Cuéntame, ¿qué tema quieres que dominemos hoy juntos?`;
    }

    // 2. Preguntas sobre cómo está Sofía o conversación casual humana
    if (/(cómo estás|como estas|qué tal|que tal|todo bien)/i.test(msg) && msg.length < 45) {
      return `[warm] ¡Súper bien${name}, con toda la energía para ayudarte! Me da mucho gusto platicar contigo. ¿Cómo va tu día y qué te gustaría practicar o explorar hoy?`;
    }

    if (/(hola|buenas|qué onda|que onda|ey|hey|buenos días|buenas tardes|buenas noches)/i.test(msg) && msg.length < 40) {
      return `[warm] ${region.greeting}`;
    }

    // 3. Reacción empática a confusión verbal o visual
    const looksConfused = nonVerbalContext.toLowerCase().includes('duda') || analyticsContext.includes('Simplificar');
    if (/(no entiendo|me confundí|confundido|difícil|dificil|ator|enred|ayuda|otra vez|explícame)/i.test(msg) || looksConfused) {
      const calmLead = {
        mexico: 'No te apures ni tantito',
        colombia: 'Tranqui, no pasa nada',
        argentina: 'Tranqui, che, es re normal',
        espana: 'No te preocupes en absoluto',
        latino: 'Tranquilo, es súper normal',
      }[region.id] || 'No te preocupes';
      return `[curious] ${calmLead}${name}. Vamos a desarmarlo en 2 piezas simples: dime qué parte exacta te hizo ruido y te pongo una analogía de la vida diaria para que haga clic al instante.`;
    }

    if (/(entendí|entendi|ya vi|claro|gracias|súper|super|perfecto|genial|listo|excelente)/i.test(msg)) {
      return `[celebrate] ${region.celebratePhrase} ¿Te late si te pongo un mini-reto rápido de 1 pregunta para confirmar que ya lo dominas al cien, o saltamos al siguiente nivel?`;
    }

    if (/(qué ves|que ves|me ves|mi cara|gesto|cámara|camara)/i.test(msg)) {
      return `[curious] ¡Sí te veo en tiempo real${name}! Ahora mismo detecto esto en tu expresión: ${nonVerbalContext || 'aún no enciendes la cámara; toca el botón Verme para que lea tus gestos'}. Intenta sonreír, negar con la cabeza o levantar la mano.`;
    }

    if (/(inglés|ingles|english|pronunciación|verbo|frases)/i.test(msg)) {
      return `[speaking] ¡Va que va, practiquemos inglés natural! Imagina que quieres pedir un café con buena vibra. Repite en voz alta: "Hi! Could I get an iced latte, please?" Cuando lo digas, dime cómo te sentiste y subimos un nivel.`;
    }

    if (/(código|codigo|programar|javascript|python|html|ia|inteligencia artificial|app)/i.test(msg)) {
      return `[speaking] ¡Gran tema${name}! Piensa en cualquier programa como una cocina: los datos son los ingredientes, las funciones son las recetas y la interfaz es el platillo servido. ¿Qué parte exacta quieres construir o entender primero?`;
    }

    if (/(matemática|matematica|álgebra|algebra|ecuación|ecuacion|fracción|cálculo|calculo|números)/i.test(msg)) {
      return `[curious] Las matemáticas se vuelven intuitivas cuando las ves como una balanza en equilibrio. Cuéntame el problema concreto que tienes enfrente y lo resolvemos paso a paso sin saltarnos nada.`;
    }

    // 4. Respuesta socrática natural adaptada al perfil y avisando suavemente cómo activar LLM real gratis
    const opener = {
      mexico: '¡Qué buen punto trajiste!',
      colombia: '¡Qué chévere que preguntes eso!',
      argentina: '¡Mirá qué buen tema trajiste!',
      espana: '¡Qué buena pregunta, fíjate!',
      latino: '¡Me encanta que traigas ese tema!',
    }[region.id] || '¡Muy buena pregunta!';

    return `[speaking] ${opener}${name} Para trabajar a fondo sobre "${userMessage.slice(0, 65)}" dentro de ${subject.label.toLowerCase()}, cuéntame primero qué idea ya tienes en mente y desde ahí te guío. Si quieres respuestas abiertas con cerebro IA completo gratis en tu iPhone, activa Gemini Gratis o Groq Gratis en Ajustes.`;
  }
}
