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

import { REGIONAL_MODISMOS, SUBJECT_PRESETS, buildTutorSystemPrompt } from './config.js?v=60';

const WEBLLM_CDN = 'https://esm.run/@mlc-ai/web-llm';
const MEMORY_KEY = 'aura_tutor_memory_v2';

export class TutorBrain {
  constructor(settings, onEngineProgress) {
    this.settings = settings;
    this.onEngineProgress = onEngineProgress || (() => {});
    this.history = this._loadHistory();
    this.webllmEngine = null;
    this.webllmLoadedModel = null;
    this._resolvedGeminiModel = null;
    this._resolvedGeminiKey = null;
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

  async ask(userMessage, nonVerbalContext = '', analyticsContext = '', imageAttachment = null) {
    this.history.push({ role: 'user', content: userMessage, ts: Date.now() });
    this._saveHistory();

    const combinedContext = [nonVerbalContext, analyticsContext].filter(Boolean).join('\n');
    let rawReply = '';
    const engine = this.settings.aiEngine;

    try {
      if (engine === 'gemini-free') {
        rawReply = await this._askGeminiFree(combinedContext, imageAttachment);
      } else if (engine === 'groq-free') {
        rawReply = await this._askGroqFree(combinedContext, imageAttachment);
      } else if (engine === 'ollama') {
        rawReply = await this._askOllama(combinedContext, imageAttachment);
      } else if (engine === 'webllm') {
        rawReply = await this._askWebLLM(combinedContext);
      } else {
        rawReply = this._askSmartOffline(userMessage, nonVerbalContext, analyticsContext, imageAttachment);
      }
    } catch (err) {
      console.warn('[TutorBrain] Fallback seguro al motor offline:', err);
      this.onEngineProgress(`Aviso del motor: ${err.message}`);
      rawReply = this._askSmartOffline(userMessage, nonVerbalContext, analyticsContext, imageAttachment);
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

  async _resolveActiveGeminiModel(apiKey) {
    if (this._resolvedGeminiModel && this._resolvedGeminiKey === apiKey) {
      return this._resolvedGeminiModel;
    }

    try {
      const listRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
      );
      if (listRes.ok) {
        const listData = await listRes.json();
        const candidates = (listData.models || [])
          .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
          .map((m) => (m.name || '').replace(/^models\//, ''))
          .filter((name) => name.includes('gemini') && !/(embedding|imagen|veo|tts|audio|robotics|computer-use)/i.test(name));

        // Priorizar siempre el modelo Flash estable/más reciente disponible en la clave gratuita
        const score = (name) => {
          let s = 0;
          if (name.includes('flash')) s += 50;
          if (name.includes('flash-latest')) s += 30;
          if (/gemini-3(\.\d+)?-flash/i.test(name)) s += 45;
          if (/gemini-2\.5-flash-lite/i.test(name)) s += 20;
          if (/gemini-2\.0-flash/i.test(name)) s += 15;
          if (name.includes('lite')) s += 5;
          if (name.includes('pro')) s += 10;
          if (name.includes('exp') || name.includes('preview')) s -= 6;
          if (name.includes('thinking')) s -= 12;
          return s;
        };

        candidates.sort((a, b) => score(b) - score(a));
        if (candidates.length > 0) {
          this._resolvedGeminiModel = candidates[0];
          this._resolvedGeminiKey = apiKey;
          this.onEngineProgress(`Gemini conectado: ${candidates[0]}`);
          return candidates[0];
        }
      }
    } catch (err) {
      console.warn('[TutorBrain] No se pudo listar modelos Gemini:', err);
    }

    return 'gemini-flash-latest';
  }

  async _askGeminiFree(combinedContext, imageAttachment = null) {
    const apiKey = (this.settings.geminiApiKey || '').trim();
    if (!apiKey) {
      throw new Error('Falta tu clave gratuita de Google AI Studio en Mente y Voz.');
    }

    const model =
      this.settings.geminiModel && this.settings.geminiModel !== 'auto' && this.settings.geminiModel !== 'gemini-2.5-flash'
        ? this.settings.geminiModel
        : await this._resolveActiveGeminiModel(apiKey);

    const systemPrompt = buildTutorSystemPrompt(this.settings, combinedContext);

    const recent = this.history.slice(-14);
    const contents = recent.map((m, idx) => {
      const parts = [{ text: m.content }];
      if (imageAttachment && idx === recent.length - 1 && m.role === 'user') {
        parts.push({
          inlineData: {
            mimeType: imageAttachment.mimeType || 'image/jpeg',
            data: imageAttachment.base64,
          },
        });
      }
      return {
        role: m.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

    const callModel = async (targetModel) =>
      fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: { temperature: 0.78, maxOutputTokens: 360 },
          }),
        }
      );

    let res = await callModel(model);
    if (res.status === 404) {
      // Auto-recuperación instantánea si Google rotó el nombre del modelo
      this._resolvedGeminiModel = null;
      const freshModel = await this._resolveActiveGeminiModel(apiKey);
      if (freshModel && freshModel !== model) {
        res = await callModel(freshModel);
      }
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Gemini API (${res.status}): ${errText.slice(0, 120)}`);
    }
    const data = await res.json();
    this.onEngineProgress('');
    return data.candidates?.[0]?.content?.parts?.[0]?.text || '[warm] ¡Qué interesante! Cuéntame un poco más.';
  }

  async _askGroqFree(combinedContext, imageAttachment = null) {
    const apiKey = (this.settings.groqApiKey || '').trim();
    if (!apiKey) {
      throw new Error('Falta tu clave gratuita de Groq en Ajustes (console.groq.com).');
    }
    const systemPrompt = buildTutorSystemPrompt(this.settings, combinedContext);
    const recent = this.history.slice(-14);
    const messages = [
      { role: 'system', content: systemPrompt },
      ...recent.map((m, idx) => {
        if (imageAttachment && idx === recent.length - 1 && m.role === 'user') {
          return {
            role: 'user',
            content: [
              { type: 'text', text: m.content },
              {
                type: 'image_url',
                image_url: { url: `data:${imageAttachment.mimeType || 'image/jpeg'};base64,${imageAttachment.base64}` },
              },
            ],
          };
        }
        return { role: m.role, content: m.content };
      }),
    ];

    const modelToUse = imageAttachment
      ? this.settings.groqVisionModel || 'meta-llama/llama-4-scout-17b-16e-instruct'
      : this.settings.groqModel || 'llama-3.3-70b-versatile';

    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: modelToUse,
        messages,
        temperature: 0.75,
        max_tokens: 320,
      }),
    });

    if (!res.ok) {
      throw new Error(`Groq API error (${res.status})`);
    }
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '[warm] ¡Buen punto! Vamos a profundizar en eso.';
  }

  async _askOllama(combinedContext, imageAttachment = null) {
    const baseUrl = (this.settings.ollamaUrl || 'http://localhost:11434').replace(/\/$/, '');
    const systemPrompt = buildTutorSystemPrompt(this.settings, combinedContext);

    const recent = this.history.slice(-12);
    const messages = [
      { role: 'system', content: systemPrompt },
      ...recent.map((m, idx) => {
        const obj = { role: m.role, content: m.content };
        if (imageAttachment && idx === recent.length - 1 && m.role === 'user') {
          obj.images = [imageAttachment.base64];
        }
        return obj;
      }),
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

  _askSmartOffline(userMessage, nonVerbalContext, analyticsContext, imageAttachment = null) {
    const msg = userMessage.toLowerCase().trim();
    const region = REGIONAL_MODISMOS[this.settings.region] || REGIONAL_MODISMOS.mexico;
    const subject = SUBJECT_PRESETS[this.settings.subject] || SUBJECT_PRESETS.general;
    const name = this.settings.studentName ? `, ${this.settings.studentName}` : '';

    if (imageAttachment) {
      return `[curious] ¡Recibí tu imagen${name}! Para que pueda leer ecuaciones, apuntes de cuaderno o dibujos en detalle con visión real gratis, abre Ajustes y activa Gemini 2.5 Flash Gratis (solo pegas tu clave gratuita de aistudio.google.com y listo). [[PIZARRA: Cómo activar Visión de Cuadernos ($0) | 1. Entra a aistudio.google.com/apikey (gratis, sin tarjeta) ; 2. Pega tu clave en Ajustes → Gemini 2.5 Flash Gratis ; 3. Vuelve a tomar la foto de tu ejercicio o pizarra]]`;
    }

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
      return `[speaking] ¡Va que va, practiquemos inglés natural! Imagina que llegas a una cafetería y quieres pedir algo con buena vibra. Te lo anoté en la Pizarra: repite en voz alta "Hi! Could I get an iced latte, please?" y dime cómo te sentiste. [[PIZARRA: Inglés en Cafetería | Frase natural: "Hi! Could I get an iced latte, please?" ; Pronunciación: "Jai, cud ai guet an aist late, plis" ; Tip: "Could I get..." suena mucho más natural que "Give me"]]`;
    }

    if (/(código|codigo|programar|javascript|python|html|ia|inteligencia artificial|app)/i.test(msg)) {
      return `[speaking] ¡Gran tema${name}! Piensa en cualquier programa como una cocina: los datos son los ingredientes, las funciones son las recetas y la interfaz es el platillo servido. Te dejé el esquema en la Pizarra, ¿por qué parte quieres empezar? [[PIZARRA: Lógica de Programación | Datos = Ingredientes (variables) ; Funciones = Recetas paso a paso ; Interfaz = Platillo servido al usuario]]`;
    }

    if (/(matemática|matematica|álgebra|algebra|ecuación|ecuacion|fracción|cálculo|calculo|números)/i.test(msg)) {
      return `[curious] Las matemáticas se vuelven intuitivas cuando las ves como una balanza en equilibrio. Dibuja tu ejercicio en la pestaña Pizarra o tómale foto con el botón 📸 y lo resolvemos paso a paso juntos. [[PIZARRA: Regla de Oro en Ecuaciones | Una ecuación es una balanza: lo que haces a la izquierda, hazlo a la derecha ; Ejemplo: 2x + 4 = 10 → resta 4 en ambos lados → 2x = 6 → x = 3]]`;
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
