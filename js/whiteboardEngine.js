/**
 * Motor de Pizarra Visual Interactiva (Opción C de Evolución Gen 3 — $0)
 *
 * Combina dos capacidades pedagógicas esenciales en un espacio limpio y táctil:
 * 1. Tarjetas Didácticas Automáticas: detecta bloques `[[PIZARRA: Título | punto 1 ; punto 2]]`
 *    en las explicaciones de Sofía y los muestra como apuntes estructurados claros.
 * 2. Lienzo Táctil Libre (iPhone, iPad con Apple Pencil y PC con mouse):
 *    permite al estudiante dibujar ecuaciones, diagramas o notas y enviar una captura
 *    PNG limpia directamente al cerebro multimodal de Sofía para revisión hablada.
 */

export class WhiteboardEngine {
  constructor({ canvasEl, cardsContainerEl, onCardAdded }) {
    this.canvas = canvasEl;
    this.ctx = canvasEl ? canvasEl.getContext('2d') : null;
    this.cardsContainer = cardsContainerEl;
    this.onCardAdded = onCardAdded || (() => {});

    this.drawing = false;
    this.strokeColor = '#f7f8fb';
    this.strokeWidth = 3;
    this.isEraser = false;
    this.hasDrawing = false;

    if (this.canvas && this.ctx) {
      this._initCanvas();
      this._bindPointerEvents();
    }
  }

  _initCanvas() {
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    if (!this.canvas || !this.ctx) return;
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    // Preservar dibujo existente al redimensionar
    const prev = this.hasDrawing ? this.canvas.toDataURL('image/png') : null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(rect.width * dpr);
    this.canvas.height = Math.floor(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Fondo pizarra oscura elegante (alto contraste para visión IA)
    this.ctx.fillStyle = '#111521';
    this.ctx.fillRect(0, 0, rect.width, rect.height);
    this._drawSubtleGrid(rect.width, rect.height);

    if (prev) {
      const img = new Image();
      img.onload = () => this.ctx.drawImage(img, 0, 0, rect.width, rect.height);
      img.src = prev;
    }
  }

  _drawSubtleGrid(w, h) {
    this.ctx.save();
    this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    this.ctx.lineWidth = 1;
    const step = 24;
    for (let x = step; x < w; x += step) {
      this.ctx.beginPath();
      this.ctx.moveTo(x, 0);
      this.ctx.lineTo(x, h);
      this.ctx.stroke();
    }
    for (let y = step; y < h; y += step) {
      this.ctx.beginPath();
      this.ctx.moveTo(0, y);
      this.ctx.lineTo(w, y);
      this.ctx.stroke();
    }
    this.ctx.restore();
  }

  _getPoint(ev) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ev.clientX - rect.left,
      y: ev.clientY - rect.top,
    };
  }

  _bindPointerEvents() {
    const onDown = (ev) => {
      ev.preventDefault();
      this.canvas.setPointerCapture?.(ev.pointerId);
      this.drawing = true;
      this.hasDrawing = true;
      const p = this._getPoint(ev);
      this.ctx.beginPath();
      this.ctx.moveTo(p.x, p.y);
    };

    const onMove = (ev) => {
      if (!this.drawing) return;
      ev.preventDefault();
      const p = this._getPoint(ev);
      this.ctx.lineCap = 'round';
      this.ctx.lineJoin = 'round';
      this.ctx.strokeStyle = this.isEraser ? '#111521' : this.strokeColor;
      this.ctx.lineWidth = this.isEraser ? 16 : this.strokeWidth;
      this.ctx.lineTo(p.x, p.y);
      this.ctx.stroke();
    };

    const onUp = () => {
      if (!this.drawing) return;
      this.drawing = false;
      this.ctx.closePath();
    };

    this.canvas.addEventListener('pointerdown', onDown);
    this.canvas.addEventListener('pointermove', onMove);
    this.canvas.addEventListener('pointerup', onUp);
    this.canvas.addEventListener('pointercancel', onUp);
  }

  setColor(hex) {
    this.isEraser = false;
    this.strokeColor = hex;
  }

  setEraser(active) {
    this.isEraser = Boolean(active);
  }

  clearCanvas() {
    this.hasDrawing = false;
    if (!this.canvas || !this.ctx) return;
    const rect = this.canvas.getBoundingClientRect();
    this.ctx.fillStyle = '#111521';
    this.ctx.fillRect(0, 0, rect.width, rect.height);
    this._drawSubtleGrid(rect.width, rect.height);
  }

  exportCanvasBase64() {
    if (!this.canvas) return null;
    const dataUrl = this.canvas.toDataURL('image/jpeg', 0.88);
    return {
      dataUrl,
      mimeType: 'image/jpeg',
      base64: dataUrl.split(',')[1],
    };
  }

  /**
   * Extrae bloques [[PIZARRA: Título | punto 1 ; punto 2]] de la respuesta de Sofía
   * y devuelve el texto limpio para el chat + las tarjetas creadas.
   */
  extractAndRenderCards(rawText) {
    const regex = /\[\[PIZARRA:\s*([^|\]]+?)\s*\|\s*([^\]]+?)\s*\]\]/gi;
    let match;
    let count = 0;

    while ((match = regex.exec(rawText)) !== null) {
      const title = match[1].trim();
      const bullets = match[2]
        .split(/[;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      this.addCard(title, bullets);
      count++;
    }

    const cleanText = rawText.replace(regex, '').replace(/\s{2,}/g, ' ').trim();
    return { cleanText, cardsAdded: count };
  }

  addCard(title, bullets = []) {
    if (!this.cardsContainer) return;
    const emptyMsg = this.cardsContainer.querySelector('.wb-empty');
    if (emptyMsg) emptyMsg.remove();

    const card = document.createElement('article');
    card.className = 'wb-card';

    const h4 = document.createElement('h4');
    h4.textContent = title;
    card.appendChild(h4);

    if (bullets.length) {
      const ul = document.createElement('ul');
      for (const b of bullets) {
        const li = document.createElement('li');
        li.textContent = b;
        ul.appendChild(li);
      }
      card.appendChild(ul);
    }

    this.cardsContainer.prepend(card);
    this.onCardAdded(title);
  }

  clearCards() {
    if (!this.cardsContainer) return;
    this.cardsContainer.innerHTML =
      '<div class="wb-empty">Aquí aparecerán las tarjetas de estudio, fórmulas y ejemplos clave que Sofía anote para ti.</div>';
  }
}
