/**
 * Estudio Directo "Texto → Video Real (1 Clic)" + Encadenado Fotograma-a-Fotograma (5s–60s)
 * y Entrenador Persistente del Avatar Sofía (IndexedDB — $0)
 *
 * Funciones principales:
 * 1. Generación en 1 clic desde un solo texto en español (5s / 10s / 15s toma única o
 *    30s / 45s / 60s encadenados automáticamente fotograma-a-fotograma).
 * 2. Extractor automático de último fotograma en `<canvas>` (`extractLastFrameBlob`) para
 *    inyectar el último frame real del segmento N como fotograma inicial del segmento N+1.
 * 3. Motores reales sin ataduras:
 *    - `hf-ltx`: Lightricks LTX-Video Distilled en Hugging Face ($0; admite token HF gratuito `hf_...`)
 *    - `gemini-veo`: Google Gemini / Veo API usando la clave de Google AI Studio (si está habilitada)
 *    - `local-bridge`: Puente GPU local / ComfyUI / servidor gratuito
 *    - Generador de Script 1-Clic para Google Colab T4 gratis con la secuencia exacta encadenada
 * 4. Persistencia local en IndexedDB (`sofia_trained_motions_v1`) para asignar cualquier video
 *    generado o importado directamente a un comportamiento vivo de Sofía en 1 clic.
 */

import { choreographWithStrictBiomechanics, MOTION_TRAINING_SLOTS } from './biomechanicsChoreographer.js?v=60';

const DB_NAME = 'sofia_trained_motions_v1';
const DB_STORE = 'clips';
const LTX_SPACE_URL = 'https://lightricks-ltx-video-distilled.hf.space';

function openMotionDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DB_STORE)) {
        db.createObjectStore(DB_STORE, { keyPath: 'slot' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveTrainedMotionClip(slot, blob, meta = {}) {
  const db = await openMotionDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put({
      slot,
      blob,
      mimeType: blob.type || 'video/mp4',
      label: meta.label || slot,
      promptEs: meta.promptEs || '',
      updatedAt: Date.now(),
    });
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadAllTrainedMotionClips() {
  try {
    const db = await openMotionDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readonly');
      const req = tx.objectStore(DB_STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function deleteTrainedMotionClip(slot) {
  const db = await openMotionDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).delete(slot);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Extrae el ÚLTIMO fotograma exacto de un video (Blob/URL) como JPEG Blob para
 * encadenar automáticamente el siguiente segmento fotograma-a-fotograma sin cortes.
 */
export async function extractLastFrameBlob(videoUrl) {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.crossOrigin = 'anonymous';
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';

    let done = false;
    const finish = (err, blob) => {
      if (done) return;
      done = true;
      v.src = '';
      if (err) reject(err);
      else resolve(blob);
    };

    v.onerror = () => finish(new Error('No se pudo leer el último fotograma del segmento.'));
    v.onloadedmetadata = () => {
      const targetTime = Math.max(0, (v.duration || 1) - 0.08);
      v.currentTime = targetTime;
    };
    v.onseeked = () => {
      try {
        const c = document.createElement('canvas');
        c.width = v.videoWidth || 512;
        c.height = v.videoHeight || 704;
        const ctx = c.getContext('2d');
        ctx.drawImage(v, 0, 0, c.width, c.height);
        c.toBlob(
          (blob) => {
            if (blob) finish(null, blob);
            else finish(new Error('Error codificando último fotograma.'));
          },
          'image/jpeg',
          0.93
        );
      } catch (e) {
        finish(e);
      }
    };

    v.src = videoUrl;
    v.load();
    setTimeout(() => finish(new Error('Tiempo agotado extrayendo último fotograma.')), 12000);
  });
}

export class VideoStudioEngine {
  constructor({ onProgress, onSegmentReady, onError } = {}) {
    this.onProgress = onProgress || (() => {});
    this.onSegmentReady = onSegmentReady || (() => {});
    this.onError = onError || (() => {});
    this.lastChoreography = null;
    this.lastSegments = []; // [{ index, durationSec, blob, url, actionEs, promptEn }]
    this.isGenerating = false;
    this._abort = false;
  }

  cancel() {
    this._abort = true;
  }

  async _fetchMasterBlob() {
    const res = await fetch('./assets/tutor/tutor_master.jpg');
    if (!res.ok) throw new Error('No se pudo cargar tutor_master.jpg');
    return res.blob();
  }

  /**
   * Traduce en vivo la idea en español a dirección biomecánica estricta (sin gastar cuota de video)
   */
  async previewChoreography(textEs, { duration = 5, backend = 'hf-ltx', includeAudio = true, settings = {} } = {}) {
    const maxShot = backend === 'gemini-veo' ? 8 : backend === 'local-bridge' ? 10 : 5;
    this.onProgress('Coreografiando biomecánica humana y continuidad fotograma-a-fotograma...');
    const plan = await choreographWithStrictBiomechanics(textEs, {
      duration,
      maxSingleShotSec: maxShot,
      includeAudio,
      settings,
    });
    this.lastChoreography = plan;
    this.onProgress(
      plan.segmentCount === 1
        ? `Dirección biomecánica lista: Toma única de ${plan.totalDuration}s${plan.enhancedByAI ? ' (refinada con IA)' : ''}.`
        : `Dirección encadenada lista: ${plan.totalDuration}s en ${plan.segmentCount} tomas fotograma-a-fotograma${plan.enhancedByAI ? ' (refinada con IA)' : ''}.`
    );
    return plan;
  }

  /**
   * Estudio Directo "Texto → Video Real (1 Clic)":
   * Genera automáticamente 5s–15s o encadena 30s / 45s / 60s fotograma-a-fotograma desde 1 solo texto.
   */
  async generateOneClick(
    textEs,
    {
      duration = 5,
      backend = 'hf-ltx',
      includeAudio = true,
      hfToken = '',
      customSpaceUrl = '',
      localBridgeUrl = 'http://localhost:8188/sofia/generate',
      settings = {},
    } = {}
  ) {
    if (this.isGenerating) return null;
    if (!textEs?.trim()) throw new Error('Escribe primero qué movimiento o escena quieres generar.');

    this.isGenerating = true;
    this._abort = false;
    this._clearPreviousUrls();

    try {
      const plan = await this.previewChoreography(textEs, { duration, backend, includeAudio, settings });
      let currentAnchorBlob = await this._fetchMasterBlob();
      const generated = [];

      for (let i = 0; i < plan.segments.length; i++) {
        if (this._abort) throw new Error('Generación detenida por el usuario.');
        const seg = plan.segments[i];
        this.onProgress(
          `Renderizando toma ${seg.index}/${seg.total} (${seg.durationSec}s) — ${
            i === 0 ? 'anclada a Sofía real' : `encadenada desde último fotograma de toma ${i}`
          }...`
        );

        let videoBlob = null;
        if (backend === 'hf-ltx') {
          videoBlob = await this._runGradioLtxSegment(
            (customSpaceUrl || LTX_SPACE_URL).replace(/\/$/, ''),
            currentAnchorBlob,
            seg,
            hfToken
          );
        } else if (backend === 'gemini-veo') {
          videoBlob = await this._runGeminiVeoSegment(settings.geminiApiKey, currentAnchorBlob, seg);
        } else if (backend === 'local-bridge') {
          videoBlob = await this._runLocalBridgeSegment(localBridgeUrl, currentAnchorBlob, seg);
        } else {
          throw new Error(`Motor desconocido: ${backend}`);
        }

        const url = URL.createObjectURL(videoBlob);
        const item = {
          index: seg.index,
          total: seg.total,
          durationSec: seg.durationSec,
          actionEs: seg.actionEs,
          promptEn: seg.promptEn,
          blob: videoBlob,
          url,
        };
        generated.push(item);
        this.lastSegments = [...generated];
        this.onSegmentReady(item, generated);

        // Si hay siguiente toma (encadenado 10s–60s), extraer automáticamente el ÚLTIMO fotograma exacto
        if (i < plan.segments.length - 1) {
          this.onProgress(`Extrayendo último fotograma real de toma ${seg.index} para empalmar toma ${seg.index + 1}...`);
          currentAnchorBlob = await extractLastFrameBlob(url);
        }
      }

      this.onProgress(
        `¡Listo! Secuencia real de ${plan.totalDuration}s completada (${generated.length} ${
          generated.length === 1 ? 'toma única' : 'tomas encadenadas sin cortes'
        }).`
      );
      return { plan, segments: generated };
    } catch (err) {
      this.onError(err.message || String(err));
      throw err;
    } finally {
      this.isGenerating = false;
    }
  }

  async _runGradioLtxSegment(spaceUrl, anchorBlob, seg, hfToken = '') {
    const headers = {};
    if (hfToken?.trim()) {
      headers.Authorization = `Bearer ${hfToken.trim()}`;
    }

    // 1. Subir fotograma ancla (tutor_master.jpg en toma 1, o último fotograma real en tomas 2..N)
    const fd = new FormData();
    fd.append('files', anchorBlob, `anchor_seg_${seg.index}.jpg`);
    const upRes = await fetch(`${spaceUrl}/gradio_api/upload`, {
      method: 'POST',
      headers,
      body: fd,
    });
    if (!upRes.ok) {
      throw new Error(
        `No se pudo subir el fotograma a Hugging Face (${upRes.status}). Si estás en iPhone/navegador con bloqueo CORS o límite ZeroGPU, añade un token gratis de Hugging Face o usa el Script Colab T4 en 1 clic.`
      );
    }
    const uploadedPaths = await upRes.json();
    const remotePath = uploadedPaths?.[0];
    if (!remotePath) throw new Error('Hugging Face no devolvió ruta del fotograma.');

    // 2. Llamar a /gradio_api/call/image_to_video con parámetros biomecánicos exactos (vertical 512x672)
    const body = {
      data: [
        seg.promptEn,
        seg.negativePrompt,
        {
          path: remotePath,
          url: `${spaceUrl}/gradio_api/file=${remotePath}`,
          orig_name: `anchor_seg_${seg.index}.jpg`,
          meta: { _type: 'gradio.FileData' },
        },
        null, // input_video_filepath
        672,  // height_ui (retrato 3:4 compatible con Sofía)
        512,  // width_ui
        'image-to-video',
        Math.min(5, Math.max(2, seg.durationSec)),
        9,    // ui_frames_to_use
        Math.floor(Math.random() * 999999),
        true, // randomize_seed
        1,    // ui_guidance_scale
        true, // improve_texture_flag (anti piel plástica!)
      ],
    };

    const callRes = await fetch(`${spaceUrl}/gradio_api/call/image_to_video`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!callRes.ok) {
      throw new Error(`LTX-Video rechazó la solicitud (${callRes.status}).`);
    }
    const { event_id: eventId } = await callRes.json();
    if (!eventId) throw new Error('No se recibió event_id de LTX-Video.');

    // 3. Leer stream SSE de resultado
    const sseRes = await fetch(`${spaceUrl}/gradio_api/call/image_to_video/${encodeURIComponent(eventId)}`, {
      headers,
    });
    if (!sseRes.ok) throw new Error(`Error esperando resultado de LTX-Video (${sseRes.status}).`);
    const sseText = await sseRes.text();

    if (/^event:\s*error/m.test(sseText)) {
      const quotaHint = hfToken?.trim()
        ? 'El Space gratuito LTX-Video está saturado en este momento. Puedes descargar el Script Colab T4 (1 clic, $0) aquí abajo.'
        : 'Cuota ZeroGPU anónima agotada en Hugging Face. Pega un token gratuito de Hugging Face (huggingface.co/settings/tokens) o usa el botón "Descargar Script Colab T4 ($0)" para generarlo sin límites.';
      throw new Error(quotaHint);
    }

    const completeMatch = sseText.match(/event:\s*complete[\r\n]+data:\s*(.+)/);
    if (!completeMatch) throw new Error('LTX-Video cerró sin devolver el video.');

    const parsed = JSON.parse(completeMatch[1]);
    const vidObj = parsed?.[0]?.video || parsed?.[0]?.value?.video || parsed?.[0];
    const videoUrl =
      vidObj?.url || (vidObj?.path ? `${spaceUrl}/gradio_api/file=${vidObj.path}` : null);
    if (!videoUrl) throw new Error('No se encontró la URL del video generado.');

    const vidRes = await fetch(videoUrl, { headers });
    if (!vidRes.ok) throw new Error(`Error descargando video generado (${vidRes.status}).`);
    return vidRes.blob();
  }

  async _runGeminiVeoSegment(apiKey, anchorBlob, seg) {
    const key = (apiKey || '').trim();
    if (!key) {
      throw new Error('Primero guarda tu clave de Google AI Studio en ⚙️ Mente y Voz.');
    }

    // Descubrir si la cuenta tiene algún modelo veo-* disponible
    const listRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`
    );
    let veoModel = null;
    if (listRes.ok) {
      const data = await listRes.json();
      const found = (data.models || [])
        .map((m) => (m.name || '').replace(/^models\//, ''))
        .find((n) => /^veo-/i.test(n));
      if (found) veoModel = found;
    }

    if (!veoModel) {
      throw new Error(
        'Tu clave gratuita de Google AI Studio aún no tiene modelos Veo habilitados ($0). Usa el motor "Hugging Face LTX-Video ($0)" o el "Script Colab T4 1-Clic ($0)".'
      );
    }

    const base64Img = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(new Error('Error leyendo fotograma ancla.'));
      reader.readAsDataURL(anchorBlob);
    });

    const startRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(veoModel)}:predictLongRunning?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instances: [
            {
              prompt: seg.promptEn,
              image: { bytesBase64Encoded: base64Img, mimeType: 'image/jpeg' },
            },
          ],
          parameters: {
            aspectRatio: '9:16',
            negativePrompt: seg.negativePrompt,
            durationSeconds: Math.min(8, Math.max(5, seg.durationSec)),
          },
        }),
      }
    );

    if (!startRes.ok) {
      const errTxt = await startRes.text().catch(() => '');
      throw new Error(`Veo API (${startRes.status}): ${errTxt.slice(0, 160)}`);
    }

    const op = await startRes.json();
    const opName = op.name;
    if (!opName) throw new Error('Veo no devolvió identificador de operación.');

    // Esperar resultado con polling limpio
    for (let attempt = 0; attempt < 45; attempt++) {
      if (this._abort) throw new Error('Generación detenida.');
      await new Promise((r) => setTimeout(r, 4000));
      const pollRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/${opName}?key=${encodeURIComponent(key)}`
      );
      if (!pollRes.ok) continue;
      const status = await pollRes.json();
      if (status.done) {
        if (status.error) throw new Error(status.error.message || 'Error generando video en Veo.');
        const uri =
          status.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri ||
          status.response?.videos?.[0]?.uri;
        if (!uri) throw new Error('Veo terminó sin URL de video.');
        const dl = await fetch(`${uri}${uri.includes('?') ? '&' : '?'}key=${encodeURIComponent(key)}`);
        if (!dl.ok) throw new Error(`Error descargando video Veo (${dl.status}).`);
        return dl.blob();
      }
    }
    throw new Error('Tiempo de espera agotado en Veo.');
  }

  async _runLocalBridgeSegment(url, anchorBlob, seg) {
    const fd = new FormData();
    fd.append('image', anchorBlob, `anchor_${seg.index}.jpg`);
    fd.append('prompt', seg.promptEn);
    fd.append('negative_prompt', seg.negativePrompt);
    fd.append('duration', String(seg.durationSec));
    const res = await fetch(url, { method: 'POST', body: fd });
    if (!res.ok) throw new Error(`Servidor GPU local respondió ${res.status}.`);
    return res.blob();
  }

  /**
   * Genera un script Python 100% autocontenido para Google Colab GPU T4 ($0) que ejecuta
   * la coreografía exacta de 5s–60s encadenando último-fotograma-a-primer-fotograma + ffmpeg concat.
   */
  buildColabChainedScript(plan) {
    const segsJson = JSON.stringify(
      plan.segments.map((s) => ({
        index: s.index,
        duration: s.durationSec,
        prompt: s.promptEn,
        negative: s.negativePrompt,
      })),
      null,
      2
    );

    return `# ==============================================================================
# Sofía — Estudio Directo Biomecánico 1-Clic ($0 en Google Colab GPU T4 / L4)
# Duración total: ${plan.totalDuration}s (${plan.segmentCount} toma(s) encadenadas fotograma-a-fotograma)
# Descripción original: ${plan.sourceEs}
# ==============================================================================
# En Google Colab: Entorno de ejecución -> GPU T4 -> pega este código en una celda y pulsa Ejecutar.

import json, os, subprocess, torch
from PIL import Image

subprocess.run(["pip", "install", "-q", "diffusers>=0.32.0", "transformers", "accelerate", "imageio[ffmpeg]"], check=True)
from diffusers import LTXImageToVideoPipeline
from diffusers.utils import export_to_video, load_image

SEGMENTS = json.loads(r'''${segsJson}''')

os.makedirs("/content/sofia_studio", exist_ok=True)
subprocess.run([
    "wget", "-q",
    "https://raw.githubusercontent.com/ccazares62790-art/aura-tutor-ai/main/assets/tutor/tutor_master.jpg",
    "-O", "/content/sofia_studio/anchor_0.jpg"
], check=True)

pipe = LTXImageToVideoPipeline.from_pretrained(
    "Lightricks/LTX-Video-0.9.5",
    torch_dtype=torch.bfloat16
).to("cuda")
pipe.vae.enable_tiling()

anchor_path = "/content/sofia_studio/anchor_0.jpg"
clip_paths = []

for seg in SEGMENTS:
    idx = seg["index"]
    dur = seg["duration"]
    num_frames = int(dur * 24) + 1
    num_frames = ((num_frames - 1) // 8) * 8 + 1  # LTX requiere 8*k + 1 frames
    print(f"=== Generando toma {idx}/{len(SEGMENTS)} ({dur}s, {num_frames} frames) ===")

    image = load_image(anchor_path).resize((512, 672))
    video_frames = pipe(
        image=image,
        prompt=seg["prompt"],
        negative_prompt=seg["negative"],
        width=512,
        height=672,
        num_frames=num_frames,
        num_inference_steps=32,
        guidance_scale=3.2,
    ).frames[0]

    seg_mp4 = f"/content/sofia_studio/seg_{idx:02d}.mp4"
    export_to_video(video_frames, seg_mp4, fps=24)
    clip_paths.append(seg_mp4)

    # Extraer ÚLTIMO fotograma exacto para encadenar la siguiente toma sin corte
    next_anchor = f"/content/sofia_studio/anchor_{idx}.jpg"
    video_frames[-1].save(next_anchor, quality=95)
    anchor_path = next_anchor

# Unir todas las tomas encadenadas en un solo MP4 fluido optimizado para iPhone/iPad/PC
concat_txt = "/content/sofia_studio/concat.txt"
with open(concat_txt, "w") as f:
    for p in clip_paths:
        f.write(f"file '{p}'\\n")

final_mp4 = "/content/sofia_studio/sofia_biomecanica_${plan.totalDuration}s.mp4"
subprocess.run([
    "ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", concat_txt,
    "-c:v", "libx264", "-profile:v", "main", "-pix_fmt", "yuv420p",
    "-crf", "22", "-movflags", "+faststart", final_mp4
], check=True)

print("¡LISTO! Descargando:", final_mp4)
try:
    from google.colab import files
    files.download(final_mp4)
except Exception:
    print("Archivo guardado en:", final_mp4)
`;
  }

  _clearPreviousUrls() {
    for (const s of this.lastSegments) {
      if (s.url) URL.revokeObjectURL(s.url);
    }
    this.lastSegments = [];
  }
}

export { MOTION_TRAINING_SLOTS };
