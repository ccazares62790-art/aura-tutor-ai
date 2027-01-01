/**
 * Normalizador Ortográfico y Prosódico para Español de México (es-MX)
 *
 * Asegura que todas las voces (Gemini Humana, Kokoro-82M y voces locales Dalia/Paulina)
 * hablen con naturalidad mexicana cálida, respetando ortografía, tildes, signos
 * de interrogación/exclamación y evitando lecturas robóticas de símbolos o emojis.
 */

const EMOJI_REGEX = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu;

export function normalizeMexicanSpeechText(rawText) {
  if (!rawText) return '';

  let text = String(rawText)
    // Quitar etiquetas internas de emoción y bloques de pizarra
    .replace(/\[[^\]]+\]/g, ' ')
    .replace(/\[\[PIZARRA:[\s\S]*?\]\]/gi, ' ')
    // Quitar formato markdown y emojis para que jamás lea "asterisco" ni nombres de emojis
    .replace(/[*_`#~<>]/g, '')
    .replace(EMOJI_REGEX, '')
    // Quitar URLs crudas
    .replace(/https?:\/\/\S+/gi, 'el enlace en pantalla')
    // Normalizar abreviaturas comunes al español de México hablado
    .replace(/\bp\.\s*ej\./gi, 'por ejemplo')
    .replace(/\bej\./gi, 'por ejemplo')
    .replace(/\betc\./gi, 'etcétera')
    .replace(/\bSrta\./g, 'señorita')
    .replace(/\bSra\./g, 'señora')
    .replace(/\bSr\./g, 'señor')
    .replace(/\bDr\./g, 'doctor')
    .replace(/\bDra\./g, 'doctora')
    .replace(/\bProf\./gi, 'profesor')
    .replace(/\bmin\b/gi, 'minutos')
    .replace(/\bseg\b/gi, 'segundos')
    .replace(/\bkm\b/gi, 'kilómetros')
    .replace(/(\d+)\s*°\s*C\b/gi, '$1 grados centígrados')
    .replace(/(\d+)\s*%/g, '$1 por ciento')
    .replace(/\bIA\b/g, 'inteligencia artificial')
    .replace(/\bPDF\b/g, 'pe de efe')
    .replace(/\bAPI\b/g, 'A P I')
    // Limpiar espacios y puntuaciones repetidas respetando signos ¿ ¡ y puntos suspensivos
    .replace(/\.{3,}/g, '…')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  return text;
}

/**
 * Envuelve audio crudo PCM 16-bit mono (24 kHz devuelto por Gemini Native Audio TTS)
 * en un archivo WAV estándar reproducible en cualquier iPhone, iPad y PC Windows.
 */
export function pcm16Base64ToWavBlob(base64Pcm, sampleRate = 24000, numChannels = 1) {
  const binStr = atob(base64Pcm);
  const pcmLength = binStr.length;
  const buffer = new ArrayBuffer(44 + pcmLength);
  const view = new DataView(buffer);

  const writeAscii = (offset, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  const byteRate = sampleRate * numChannels * 2;
  const blockAlign = numChannels * 2;

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + pcmLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // Subchunk1Size (PCM)
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM lineal)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // BitsPerSample
  writeAscii(36, 'data');
  view.setUint32(40, pcmLength, true);

  const outBytes = new Uint8Array(buffer, 44);
  for (let i = 0; i < pcmLength; i++) {
    outBytes[i] = binStr.charCodeAt(i);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export const GEMINI_MEXICAN_VOICES = [
  { id: 'Aoede', label: 'Aoede — Cálida, relajada y cercana (Recomendada MX)' },
  { id: 'Leda', label: 'Leda — Juvenil, fresca y expresiva' },
  { id: 'Zephyr', label: 'Zephyr — Suave, amable y reconfortante' },
  { id: 'Kore', label: 'Kore — Clara, segura y natural' },
];
