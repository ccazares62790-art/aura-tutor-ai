/**
 * Coreógrafo de Biomecánica Humana y Realidad Estricta (v6.0 — $0)
 *
 * El secreto profesional para que personajes generados desde texto o imagen tengan
 * VIDA PROPIA real (cero rigidez, cero "efecto muñeco", cero piel plástica):
 *
 * Traduce cualquier descripción natural en español a dirección física y óptica estricta:
 * 1. Transferencia de peso y centro de gravedad (pelvis inicia el movimiento, gravedad real)
 * 2. Respiración visible en pecho, clavícula y hombros (~4 s ciclo orgánico)
 * 3. Parpadeo asíncrono y micro-movimientos oculares (microsacadas vivas, sin mirada vacía)
 * 4. Manos anatómicamente estrictas de 5 dedos con agarre físico y contacto real
 * 5. Inercia física real en cabello (coleta rubia/fleco) y pliegues de ropa (retardo 120–240 ms)
 * 6. Sombras de contacto reales en piso y superficies (ambient occlusion, cero flotación)
 * 7. Piel humana real (poros, subsurface scattering, luz natural 50mm f/2.0, anti-plástico)
 * 8. Transiciones continuas sin cortes (encadenado fotograma-a-fotograma para 30s / 45s / 60s)
 *    y diseño de audio natural real (respiración, roce de tela, pasos, ambiente, voz).
 */

export const SOFIA_IDENTITY_ANCHOR =
  'Photorealistic 21-year-old athletic blonde woman with natural high ponytail and soft curtain bangs, pastel blush-pink fitted zip-up athletic jacket, dark charcoal leggings, sunlit minimalist wooden studio room with window on the left and green plants, natural skin pores, fine peach fuzz, subtle subsurface scattering in cheeks and ears, shot on 50mm f/2.0 cinema lens with subtle organic 35mm film grain.';

export const STRICT_REALITY_NEGATIVE =
  'plastic skin, waxy face, airbrushed skin, doll look, mannequin stiffness, robotic motion, frozen torso, uncanny valley, dead stare, extra fingers, 6 fingers, fused fingers, deformed hands, bad anatomy, floating feet, missing contact shadows, teleporting objects, jump cut, hard cut, scene change, flickering lighting, warped background, CGI gloss, 3D render look, oversaturated, exaggerated cartoonish grimace, jittery camera.';

export const MOTION_TRAINING_SLOTS = [
  { id: 'idle_calm', label: 'Presencia viva (Reposo natural)' },
  { id: 'idle_warm', label: 'Presencia cálida (Sonrisa sutil)' },
  { id: 'listen_attentive', label: 'Escucha activa (Inclinación atenta)' },
  { id: 'listen_nod', label: 'Backchanneling (Asentimiento discreto)' },
  { id: 'listen_empathy', label: 'Empatía suave (Ante duda del usuario)' },
  { id: 'think_glance', label: 'Pausa pensativa (Desvío de mirada)' },
  { id: 'react_smile', label: 'Reacción sonrisa genuina' },
  { id: 'speak_warm', label: 'Hablando (Plática cálida)' },
  { id: 'speak_explain', label: 'Hablando (Explicación con manos)' },
];

export const BIOMECHANICS_PRESETS = [
  {
    id: 'breathing_presence',
    label: '🌬️ Respiración viva y micro-mirada (5s)',
    duration: 5,
    slot: 'idle_calm',
    promptEs:
      'Sofía permanece de pie relajada en el estudio luminoso, respirando suavemente con movimiento visible en pecho y hombros, parpadeando con naturalidad, haciendo micro-ajustes sutiles de mirada y transfiriendo ligeramente su peso de un pie al otro.',
  },
  {
    id: 'active_listening',
    label: '👂 Escucha atenta con asentimiento suave (5s)',
    duration: 5,
    slot: 'listen_nod',
    promptEs:
      'Sofía escucha con atención genuina, inclina muy suavemente la cabeza unos grados, hace un asentimiento humano discreto confirmando que entiende, con leve sonrisa cálida, respiración tranquila y caída natural de su coleta.',
  },
  {
    id: 'explain_hands',
    label: '🗣️ Explicando con manos naturales de 5 dedos (10s)',
    duration: 10,
    slot: 'speak_explain',
    promptEs:
      'Sofía explica una idea con tono cercano, moviendo sus manos de 5 dedos con gestos conversacionales suaves y asimétricos frente al pecho, respiración natural entre frases, micro-movimientos oculares y ligera inercia en su cabello rubio.',
  },
  {
    id: 'walk_coffee',
    label: '☕ Caminar, transferencia de peso y agarre real (15s)',
    duration: 15,
    slot: 'idle_warm',
    promptEs:
      'Sofía da dos pasos pausados hacia la mesa con transferencia real de peso y sombras de contacto en el piso, toma una taza de cerámica con agarre firme y natural de sus 5 dedos, respira profundo sintiendo el aroma y voltea suavemente a mirarme con calidez.',
  },
  {
    id: 'sequence_30s',
    label: '🎬 Secuencia continua 30s (Encadenada fotograma-a-fotograma)',
    duration: 30,
    slot: 'speak_warm',
    promptEs:
      'Sofía entra suavemente en cuadro con pasos naturales y sombras en el suelo, se acomoda el fleco con su mano derecha de 5 dedos, respira visiblemente relajando los hombros, escucha una pregunta asintiendo despacio, mira un instante arriba mientras piensa y finalmente sonríe explicando con gestos naturales y audio ambiente real.',
  },
];

/**
 * Calcula la arquitectura exacta de tomas:
 * - 5s, 10s, 15s -> Toma única (1 clic directo)
 * - 30s, 45s, 60s -> Secuencia encadenada automáticamente fotograma-a-fotograma (segmentos de 5s–10s)
 */
export function computeShotPlan(totalDurationSec, maxSingleShotSec = 5) {
  const dur = Number(totalDurationSec) || 5;
  if (dur <= 15 && dur <= maxSingleShotSec) {
    return {
      mode: 'single-take',
      totalDuration: dur,
      segmentCount: 1,
      segmentDurations: [dur],
    };
  }

  // Para 10s/15s en motores de 5s máx., o 30s/45s/60s encadenados automáticamente fotograma-a-fotograma
  const chunk = Math.min(maxSingleShotSec, dur <= 15 ? 5 : dur === 45 ? 5 : 5);
  const count = Math.max(1, Math.round(dur / chunk));
  const segmentDurations = Array.from({ length: count }, () => chunk);
  return {
    mode: count === 1 ? 'single-take' : 'chained-frame-to-frame',
    totalDuration: count * chunk,
    segmentCount: count,
    segmentDurations,
  };
}

/**
 * Analiza verbos y acciones del texto en español para activar directivas físicas específicas
 */
function detectPhysicalCues(textEs) {
  const lower = (textEs || '').toLowerCase();
  return {
    locomotion: /(camin|corr|paso|and|avanz|acerc|entr|gira|vuelta|salta|sienta|levant)/.test(lower),
    handGrip: /(toma|agarr|sost|taza|lápiz|lapiz|cuaderno|celular|teléfono|mesa|toca|acomod|cabello|fleco|señal|escrib|mano|dedo)/.test(lower),
    speaking: /(habl|explic|dice|plat|salud|pregunt|convers|voz|responde|enseñ)/.test(lower),
    thinking: /(piens|reflex|duda|analiz|recuerd|mira arriba)/.test(lower),
    empathy: /(escuch|asient|empat|sonrí|sonri|calid|tranquil|respir)/.test(lower),
  };
}

/**
 * Divide una sola descripción libre en español en N arcos de continuidad física
 * para encadenado automático fotograma-a-fotograma (30s / 45s / 60s sin cortes).
 */
function splitSpanishNarrativeIntoArcs(textEs, count) {
  if (count <= 1) return [textEs.trim()];

  // Primero intentar dividir por cláusulas naturales del usuario (, ; . "y luego" "después" "finalmente")
  const rawClauses = textEs
    .split(/(?:[.;]\s+|,\s+(?=(?:luego|después|despues|entonces|finalmente|mientras|y\s)))/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 6);

  if (rawClauses.length >= count) {
    // Agrupar equitativamente en `count` segmentos manteniendo el orden temporal
    const arcs = [];
    for (let i = 0; i < count; i++) {
      const start = Math.floor((i * rawClauses.length) / count);
      const end = Math.floor(((i + 1) * rawClauses.length) / count);
      arcs.push(rawClauses.slice(start, Math.max(start + 1, end)).join(', '));
    }
    return arcs;
  }

  // Si es una sola oración continua, expandirla en progresión orgánica de inicio -> desarrollo -> cierre
  const phases = [
    'Inicio fluido desde postura natural estable: ',
    'Continuación orgánica con transferencia gradual de peso y ritmo humano: ',
    'Desarrollo natural del gesto principal manteniendo contacto visual y respiración visible: ',
    'Micro-pausa orgánica, ajuste postural sutil e inercia suave en cabello y ropa: ',
    'Transición física serena manteniendo la misma luz, ángulo y continuidad espacial: ',
    'Cierre natural estabilizando postura y respiración hacia mirada cálida y presente: ',
  ];

  const arcs = [];
  for (let i = 0; i < count; i++) {
    const p = phases[Math.min(phases.length - 1, Math.floor((i / Math.max(1, count - 1)) * (phases.length - 1)))];
    arcs.push(`${p}${textEs.trim()} (segmento continuo ${i + 1} de ${count}, sin cortes de cámara).`);
  }
  return arcs;
}

/**
 * Compilador determinista de Biomecánica Humana y Realidad Estricta ($0 instantáneo, funciona 100% offline)
 */
export function buildDeterministicChoreography(textEs, { duration = 5, maxSingleShotSec = 5, includeAudio = true } = {}) {
  const cleanEs = (textEs || '').trim();
  const plan = computeShotPlan(duration, maxSingleShotSec);
  const arcs = splitSpanishNarrativeIntoArcs(cleanEs, plan.segmentCount);
  const cues = detectPhysicalCues(cleanEs);

  const segments = arcs.map((arcEs, idx) => {
    const segDur = plan.segmentDurations[idx];
    const isChained = idx > 0;
    const hasNext = idx < arcs.length - 1;

    const physicsDirectives = [
      // 1. Transferencia de peso y gravedad
      cues.locomotion
        ? 'Strict human biomechanics: hip and pelvis initiate weight transfer before each step, natural center-of-gravity shift, grounded foot-plant with crisp ambient-occlusion contact shadows on the wooden floor, zero foot sliding or floating.'
        : 'Subtle grounded weight shift between feet, relaxed spine alignment, natural gravity and anchored contact shadows on the floor.',
      // 2. Respiración y micro-expresiones oculares
      'Visible gentle thoracic breathing in chest, ribcage, and relaxed collarbones (~4s rhythm), asynchronous natural blinking, alive ocular micro-saccades and authentic eye moisture catchlights (never a blank mannequin stare).',
      // 3. Manos de 5 dedos con agarre físico real
      cues.handGrip
        ? 'Anatomically strict 5-finger hands with realistic knuckle articulation, genuine tactile grip pressure and finger-pad deformation against physical objects, natural wrist rotation.'
        : 'Anatomically strict 5-finger hands with relaxed natural finger curvature and subtle asymmetric conversational gestures.',
      // 4. Inercia secundaria de cabello y tela
      'Authentic secondary motion inertia: soft 150ms follow-through lag in the blonde high ponytail, wispy curtain bangs, and natural fabric creases on the pastel pink athletic zip-up jacket.',
      // 5. Óptica anti-plástico y continuidad sin cortes
      isChained
        ? 'Seamless frame-to-frame continuation from the exact last frame of the previous shot, identical studio lighting, identical camera lens (50mm f/2.0), zero jump cut or scene reset.'
        : 'Single unbroken continuous cinematic shot on 50mm f/2.0 natural daylight lens, locked stable studio camera with microscopic organic handheld breath, true skin texture with visible pores and warm subsurface scattering (strictly anti-plastic).',
      hasNext
        ? 'Settle smoothly at the final half-second into a clean balanced mid-motion pose ready for seamless next-frame chaining.'
        : 'Settle smoothly into calm natural eye contact and soft relaxed breathing.',
    ];

    const audioParts = [];
    if (includeAudio) {
      audioParts.push('natural quiet sunlit studio room tone');
      audioParts.push('soft subtle human breathing and faint athletic-fabric rustle');
      if (cues.locomotion) audioParts.push('authentic soft footsteps on wooden studio floor');
      if (cues.handGrip) audioParts.push('realistic tactile ceramic/object contact sound');
      if (cues.speaking) audioParts.push('warm natural Mexican Spanish conversational voice with human cadence');
    }

    const technicalPrompt = [
      SOFIA_IDENTITY_ANCHOR,
      `Action (${segDur}s${plan.segmentCount > 1 ? `, continuous take ${idx + 1}/${plan.segmentCount}` : ', single continuous take'}): ${arcEs}`,
      ...physicsDirectives,
      includeAudio ? `Natural real audio: ${audioParts.join(', ')}.` : '',
    ]
      .filter(Boolean)
      .join(' ');

    return {
      index: idx + 1,
      total: plan.segmentCount,
      durationSec: segDur,
      actionEs: arcEs,
      promptEn: technicalPrompt,
      negativePrompt: STRICT_REALITY_NEGATIVE,
      audioDesign: includeAudio ? audioParts.join(' · ') : 'Silencioso (sin pista de audio)',
      physicsChecklist: {
        weightTransfer: cues.locomotion ? 'Transferencia de pelvis/centro de gravedad + pisada con gravedad' : 'Balanceo postural sutil y anclaje de gravedad',
        breathingAndEyes: 'Respiración visible en pecho/hombros + parpadeo asíncrono + microsacadas',
        handsAndGrip: cues.handGrip ? 'Manos estrictas 5 dedos + agarre físico con presión real' : 'Manos 5 dedos relajadas + micro-gesto natural',
        inertiaAndShadows: 'Inercia en coleta/fleco/chamarra + sombras de contacto en el piso',
        continuity: isChained ? `Encadenado exacto desde último fotograma de Toma ${idx}` : 'Anclado a tutor_master.jpg (sin cortes)',
      },
    };
  });

  return {
    sourceEs: cleanEs,
    mode: plan.mode,
    totalDuration: plan.totalDuration,
    segmentCount: plan.segmentCount,
    enhancedByAI: false,
    segments,
  };
}

/**
 * Refina opcionalmente la coreografía biomecánica usando el cerebro IA gratuito activo
 * (Google Gemini Flash Gratis o Ollama local), garantizando siempre salida válida sin fallos.
 */
export async function choreographWithStrictBiomechanics(
  textEs,
  { duration = 5, maxSingleShotSec = 5, includeAudio = true, settings = {} } = {}
) {
  const base = buildDeterministicChoreography(textEs, { duration, maxSingleShotSec, includeAudio });

  // Si el usuario tiene Gemini Flash Gratis activo, enriquecemos la traducción física al inglés cinematográfico exacto
  const geminiKey = (settings.geminiApiKey || '').trim();
  if (!geminiKey) return base;

  try {
    const resList = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(geminiKey)}`
    );
    let model = 'gemini-2.5-flash';
    if (resList.ok) {
      const data = await resList.json();
      const valid = (data.models || [])
        .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map((m) => (m.name || '').replace(/^models\//, ''))
        .filter((n) => /gemini/i.test(n) && /flash/i.test(n) && !/(tts|image|audio|embedding|veo|thinking)/i.test(n));
      if (valid.length) model = valid[0];
    }

    const systemDirective = [
      'You are a world-class AI cinema director specializing in photorealistic human biomechanics and anti-uncanny realism.',
      `Translate the user's Spanish action into EXACTLY ${base.segmentCount} seamless chained video-generation prompt(s) in English (each ${base.segments[0].durationSec}s).`,
      'Every segment MUST keep this exact subject & room:',
      SOFIA_IDENTITY_ANCHOR,
      'Every segment MUST enforce: real center-of-gravity weight transfer, visible chest/shoulder breathing, natural blinking & eye micro-saccades, anatomically strict 5-finger hands with real physical grip/contact, hair & clothing inertia lag, grounded floor contact shadows, zero plastic skin, zero jump cuts, and real natural ambient audio.',
      base.segmentCount > 1
        ? 'CRITICAL FOR CHAINING: Segment N+1 MUST explicitly begin from the exact ending pose/momentum/frame of Segment N so all segments chain seamlessly frame-to-frame without any cut.'
        : '',
      'Respond ONLY with raw valid JSON array of objects: [{"actionEs":"breve resumen en español","promptEn":"detailed cinematic English prompt","audioDesign":"real sound cue in Spanish"}]',
    ]
      .filter(Boolean)
      .join('\n');

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [{ text: `${systemDirective}\n\nDescripción del usuario en español (${base.totalDuration}s totales):\n"${textEs}"` }],
            },
          ],
          generationConfig: { temperature: 0.45, maxOutputTokens: 1600 },
        }),
      }
    );

    if (!res.ok) return base;
    const payload = await res.json();
    const rawText = (payload.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
    const jsonMatch = rawText.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return base;

    const aiSegs = JSON.parse(jsonMatch[0]);
    if (!Array.isArray(aiSegs) || aiSegs.length !== base.segmentCount) return base;

    base.segments = base.segments.map((seg, i) => ({
      ...seg,
      actionEs: aiSegs[i]?.actionEs || seg.actionEs,
      promptEn: aiSegs[i]?.promptEn || seg.promptEn,
      audioDesign: aiSegs[i]?.audioDesign || seg.audioDesign,
    }));
    base.enhancedByAI = true;
    return base;
  } catch (err) {
    console.warn('[BiomechanicsChoreographer] Usando compilador biomecánico local:', err);
    return base;
  }
}
