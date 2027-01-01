/**
 * Motor de Visión y Lenguaje No Verbal en Tiempo Real ($0 — 100% Local y Privado)
 *
 * Usa MediaPipe Tasks Vision (Google, open-source) corriendo en WebAssembly/WebGPU
 * directamente dentro del navegador del usuario. El video NUNCA sale del dispositivo.
 *
 * Detecta:
 * - Expresiones faciales (52 blendshapes): sonrisa, duda/ceño fruncido, sorpresa, atención
 * - Seguimiento de mirada / posición del rostro para que la Tutora te mire
 * - Movimientos de cabeza: asentir (sí) / negar (no)
 * - Gestos de mano: levantar la mano para preguntar, pulgar arriba
 */

const MEDIAPIPE_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export class VisionEngine {
  constructor({ videoEl, onTelemetry, onGestureEvent, onStatus }) {
    this.videoEl = videoEl;
    this.onTelemetry = onTelemetry || (() => {});
    this.onGestureEvent = onGestureEvent || (() => {});
    this.onStatus = onStatus || (() => {});

    this.stream = null;
    this.faceLandmarker = null;
    this.handLandmarker = null;
    this.running = false;
    this.rafId = null;
    this.lastVideoTime = -1;
    this.lastProcessTs = 0;

    // Historial para detectar asentir/negar y emociones sostenidas
    this.noseHistory = [];
    this.emotionCounters = {
      confused: 0,
      happy: 0,
      distracted: 0,
    };
    this.lastEventTimestamps = {};
  }

  async start() {
    this.onStatus('Solicitando acceso a cámara...');
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        facingMode: 'user',
      },
      audio: false,
    });

    this.videoEl.srcObject = this.stream;
    await this.videoEl.play();

    this.onStatus('Cargando MediaPipe (Visión local $0)...');
    try {
      const visionModule = await import(`${MEDIAPIPE_CDN}/vision_bundle.mjs`);
      const { FilesetResolver, FaceLandmarker, HandLandmarker } = visionModule;

      const fileset = await FilesetResolver.forVisionTasks(`${MEDIAPIPE_CDN}/wasm`);

      this.faceLandmarker = await FaceLandmarker.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: FACE_MODEL_URL,
          delegate: 'GPU',
        },
        outputFaceBlendshapes: true,
        runningMode: 'VIDEO',
        numFaces: 1,
      });

      this.handLandmarker = await HandLandmarker.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: HAND_MODEL_URL,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 1,
      });

      this.onStatus('Visión activa (52 puntos faciales + gestos de mano)');
    } catch (err) {
      console.warn('[VisionEngine] Error cargando MediaPipe, usando modo cámara básica:', err);
      this.onStatus('Cámara activa (MediaPipe offline — sin lectura avanzada)');
    }

    this.running = true;
    this._loop();
  }

  stop() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.videoEl.srcObject = null;
    this.onStatus('Cámara desactivada');
  }

  _canEmitEvent(eventName, cooldownMs = 6000) {
    const now = performance.now();
    const last = this.lastEventTimestamps[eventName] || 0;
    if (now - last < cooldownMs) return false;
    this.lastEventTimestamps[eventName] = now;
    return true;
  }

  _loop() {
    if (!this.running) return;
    const now = performance.now();

    // Analizar a ~15 FPS para mantener el CPU súper ligero
    if (
      now - this.lastProcessTs > 65 &&
      this.videoEl.readyState >= 2 &&
      this.videoEl.currentTime !== this.lastVideoTime
    ) {
      this.lastVideoTime = this.videoEl.currentTime;
      this.lastProcessTs = now;
      this._analyzeFrame(now);
    }

    this.rafId = requestAnimationFrame(() => this._loop());
  }

  _analyzeFrame(now) {
    const telemetry = {
      faceDetected: false,
      emotion: 'neutral',
      emotionLabel: 'Atento',
      faceX: 0,
      faceY: 0,
      faceScale: 0.24,
      userRoll: 0,
      smileScore: 0,
      frownScore: 0,
      handGesture: null,
      confidence: 0,
      summaryForAI: '',
    };

    // 1. Análisis facial (52 blendshapes + posición + distancia + inclinación + cabeceo)
    if (this.faceLandmarker) {
      const result = this.faceLandmarker.detectForVideo(this.videoEl, now);
      if (result.faceLandmarks?.length > 0) {
        telemetry.faceDetected = true;
        const landmarks = result.faceLandmarks[0];
        const nose = landmarks[1]; // Punta de la nariz
        // Espejo horizontal (cámara frontal)
        telemetry.faceX = (0.5 - nose.x) * 2;
        telemetry.faceY = (nose.y - 0.5) * 2;

        // Distancia aproximada (escala facial entre comisuras oculares externas 33 y 263) e inclinación (roll)
        const leftEyeOuter = landmarks[33];
        const rightEyeOuter = landmarks[263];
        if (leftEyeOuter && rightEyeOuter) {
          const dx = rightEyeOuter.x - leftEyeOuter.x;
          const dy = rightEyeOuter.y - leftEyeOuter.y;
          telemetry.faceScale = Math.hypot(dx, dy);
          // Espejo horizontal para que inclinar cabeza a tu derecha refleje naturalidad
          telemetry.userRoll = -Math.atan2(dy, Math.max(0.001, Math.abs(dx)));
        }

        // Guardar historial de nariz para detectar asentir / negar
        this.noseHistory.push({ x: nose.x, y: nose.y, t: now });
        this.noseHistory = this.noseHistory.filter((p) => now - p.t < 900);
        this._detectHeadMotion();

        const shapes = {};
        const categories = result.faceBlendshapes?.[0]?.categories || [];
        for (const c of categories) {
          shapes[c.categoryName] = c.score;
        }

        const smile = ((shapes.mouthSmileLeft || 0) + (shapes.mouthSmileRight || 0)) / 2;
        const frown = ((shapes.browDownLeft || 0) + (shapes.browDownRight || 0)) / 2;
        telemetry.smileScore = smile;
        telemetry.frownScore = frown;
        const squint = ((shapes.eyeSquintLeft || 0) + (shapes.eyeSquintRight || 0)) / 2;
        const surprise = ((shapes.browInnerUp || 0) + (shapes.jawOpen || 0)) / 2;
        const lookAway =
          Math.abs(telemetry.faceX) > 0.58 ||
          Math.max(shapes.eyeLookOutLeft || 0, shapes.eyeLookOutRight || 0) > 0.65;

        if (smile > 0.42) {
          telemetry.emotion = 'happy';
          telemetry.emotionLabel = 'Sonriendo';
          telemetry.confidence = smile;
          this.emotionCounters.happy++;
          this.emotionCounters.confused = 0;
          if (this.emotionCounters.happy > 8 && this._canEmitEvent('student_smile', 12000)) {
            this.onGestureEvent({ type: 'smile', label: 'Sonrisa detectada' });
          }
        } else if (frown > 0.38 || (frown > 0.25 && squint > 0.35)) {
          telemetry.emotion = 'confused';
          telemetry.emotionLabel = 'Con duda / pensativo';
          telemetry.confidence = frown;
          this.emotionCounters.confused++;
          this.emotionCounters.happy = 0;
          if (this.emotionCounters.confused > 18 && this._canEmitEvent('student_confused', 18000)) {
            this.onGestureEvent({ type: 'confused', label: 'Expresión de duda sostenida' });
          }
        } else if (surprise > 0.45) {
          telemetry.emotion = 'surprised';
          telemetry.emotionLabel = 'Sorprendido / ¡Ajá!';
          telemetry.confidence = surprise;
        } else if (lookAway) {
          telemetry.emotion = 'distracted';
          telemetry.emotionLabel = 'Mirada desviada';
          telemetry.confidence = 0.7;
          this.emotionCounters.distracted++;
          if (this.emotionCounters.distracted > 38 && this._canEmitEvent('student_distracted', 28000)) {
            this.onGestureEvent({ type: 'distracted', label: 'Distracción detectada' });
          }
        } else {
          telemetry.emotion = 'focused';
          telemetry.emotionLabel = 'Atento';
          telemetry.confidence = 0.85;
          this.emotionCounters.confused = Math.max(0, this.emotionCounters.confused - 1);
          this.emotionCounters.distracted = 0;
        }
      }
    }

    // 2. Análisis de manos (mano levantada / pulgar arriba)
    if (this.handLandmarker) {
      const handRes = this.handLandmarker.detectForVideo(this.videoEl, now);
      if (handRes.landmarks?.length > 0) {
        const lm = handRes.landmarks[0];
        const gesture = this._classifyHandGesture(lm);
        if (gesture) {
          telemetry.handGesture = gesture;
          if (gesture === 'hand_raised' && this._canEmitEvent('hand_raised', 5500)) {
            this.onGestureEvent({ type: 'hand_raised', label: 'Mano levantada' });
          } else if (gesture === 'thumbs_up' && this._canEmitEvent('thumbs_up', 6000)) {
            this.onGestureEvent({ type: 'thumbs_up', label: 'Pulgar arriba' });
          }
        }
      }
    }

    telemetry.summaryForAI = this._buildNonVerbalSummary(telemetry);
    this.onTelemetry(telemetry);
  }

  _detectHeadMotion() {
    if (this.noseHistory.length < 8) return;
    const ys = this.noseHistory.map((p) => p.y);
    const xs = this.noseHistory.map((p) => p.x);
    const yRange = Math.max(...ys) - Math.min(...ys);
    const xRange = Math.max(...xs) - Math.min(...xs);

    // Asentir (movimiento vertical pronunciado, horizontal estable)
    if (yRange > 0.055 && xRange < 0.035 && this._canEmitEvent('head_nod', 4500)) {
      this.onGestureEvent({ type: 'nod', label: 'Asintiendo con la cabeza' });
      this.noseHistory = [];
    } else if (xRange > 0.075 && yRange < 0.035 && this._canEmitEvent('head_shake', 4500)) {
      this.onGestureEvent({ type: 'shake', label: 'Negando con la cabeza' });
      this.noseHistory = [];
    }
  }

  _classifyHandGesture(lm) {
    // Índices MediaPipe: 0=muñeca, 4=pulgar tip, 8=índice tip, 12=medio tip, 16=anular tip, 20=meñique tip
    const wrist = lm[0];
    const indexUp = lm[8].y < lm[6].y;
    const middleUp = lm[12].y < lm[10].y;
    const ringUp = lm[16].y < lm[14].y;
    const pinkyUp = lm[20].y < lm[18].y;
    const thumbUp = lm[4].y < lm[3].y && lm[4].y < lm[2].y;

    // Mano abierta levantada en la parte superior/media de la pantalla
    if (indexUp && middleUp && ringUp && pinkyUp && wrist.y < 0.78) {
      return 'hand_raised';
    }
    // Pulgar arriba con demás dedos cerrados
    if (thumbUp && !indexUp && !middleUp && !ringUp && !pinkyUp) {
      return 'thumbs_up';
    }
    return null;
  }

  _buildNonVerbalSummary(t) {
    if (!t.faceDetected && !t.handGesture) return 'Sin cámara activa o rostro fuera de cuadro.';
    const parts = [];
    if (t.faceDetected) parts.push(`expresión facial: ${t.emotionLabel}`);
    if (t.handGesture === 'hand_raised') parts.push('el estudiante levantó la mano para pedir la palabra');
    if (t.handGesture === 'thumbs_up') parts.push('el estudiante hizo señal de pulgar arriba');
    return parts.join('; ');
  }
}
