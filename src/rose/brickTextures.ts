import * as THREE from 'three';

export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 8;
export const GLYPH_LIST =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789♥·•!?.,-&+:;/()[]★❀✿ ';

const GLYPH_MAP = new Map<string, number>();
for (let i = 0; i < GLYPH_LIST.length; i++) {
  GLYPH_MAP.set(GLYPH_LIST[i], i);
}

export function charToGlyphIndex(ch: string): number {
  const upper = ch.toUpperCase();
  if (upper === ' ') return GLYPH_LIST.length - 1;
  const idx = GLYPH_MAP.get(upper);
  if (idx !== undefined) return idx;
  if (ch === '<3') return GLYPH_MAP.get('♥') ?? 36;
  return GLYPH_MAP.get('♥') ?? 36;
}

export interface LetterToken {
  glyphIndex: number;
  isWordBreakAfter: boolean;
}

/**
 * Converts a phrase (default "I LOVE YOU") into tightly-kerned letter tokens
 * so words flow continuously across the rose without blank holes.
 */
export function buildMessageTokenSequence(rawMessage: string): LetterToken[] {
  const cleaned = (rawMessage.trim() || 'I LOVE YOU').replace(/\s+/g, ' ');
  const words = cleaned.split(' ').filter(Boolean);
  const tokens: LetterToken[] = [];

  for (let w = 0; w < words.length; w++) {
    const chars = words[w].split('');
    for (let c = 0; c < chars.length; c++) {
      tokens.push({
        glyphIndex: charToGlyphIndex(chars[c]),
        isWordBreakAfter: c === chars.length - 1,
      });
    }
  }

  if (tokens.length === 0) {
    tokens.push({ glyphIndex: charToGlyphIndex('I'), isWordBreakAfter: true });
  }
  return tokens;
}

/**
 * Generates a high-resolution 8x8 glyph atlas texture:
 * - Red channel: crisp anti-aliased letter silhouette
 * - Alpha channel: crisp letter + subtle outer contour halo for depth separation
 */
export function createGlyphAtlasTexture(): THREE.CanvasTexture {
  const cellSize = 128;
  const width = ATLAS_COLS * cellSize;
  const height = ATLAS_ROWS * cellSize;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, width, height);

  const scratch = document.createElement('canvas');
  scratch.width = cellSize;
  scratch.height = cellSize;
  const sctx = scratch.getContext('2d')!;

  for (let i = 0; i < ATLAS_COLS * ATLAS_ROWS; i++) {
    const glyph = i < GLYPH_LIST.length ? GLYPH_LIST[i] : ' ';
    const col = i % ATLAS_COLS;
    const row = Math.floor(i / ATLAS_COLS);
    const dx = col * cellSize;
    const dy = row * cellSize;

    sctx.clearRect(0, 0, cellSize, cellSize);

    if (glyph !== ' ') {
      const isHeart = glyph === '♥' || glyph === '❀' || glyph === '✿' || glyph === '★';
      const fontSize = isHeart ? 82 : 96;
      sctx.textAlign = 'center';
      sctx.textBaseline = 'middle';
      sctx.font = `700 ${fontSize}px "Cormorant Garamond", Georgia, serif`;

      // Outer contour stroke + soft glow in green/alpha for depth separation
      sctx.save();
      sctx.lineJoin = 'round';
      sctx.lineWidth = 10;
      sctx.strokeStyle = 'rgba(0, 255, 0, 0.55)';
      sctx.strokeText(glyph, cellSize / 2, cellSize / 2 + 3);

      sctx.shadowColor = 'rgba(0, 255, 0, 0.9)';
      sctx.shadowBlur = 12;
      sctx.fillStyle = 'rgba(0, 255, 0, 0.7)';
      sctx.fillText(glyph, cellSize / 2, cellSize / 2 + 3);
      sctx.restore();

      // Razor-sharp core letterform in red + white
      sctx.fillStyle = '#ffffff';
      sctx.fillText(glyph, cellSize / 2, cellSize / 2 + 3);
    }

    ctx.drawImage(scratch, dx, dy);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Procedural organic rose-petal vein & alpha texture for floating 3D petals.
 */
export function createPetalTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.88,
    10,
    size * 0.5,
    size * 0.4,
    size * 0.55
  );
  grad.addColorStop(0, '#4a0414');
  grad.addColorStop(0.35, '#c81034');
  grad.addColorStop(0.8, '#ff2a4b');
  grad.addColorStop(1, '#ff758f');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.96);
  ctx.bezierCurveTo(size * 0.12, size * 0.78, size * 0.08, size * 0.25, size * 0.38, size * 0.08);
  ctx.quadraticCurveTo(size * 0.5, size * 0.14, size * 0.62, size * 0.08);
  ctx.bezierCurveTo(size * 0.92, size * 0.25, size * 0.88, size * 0.78, size * 0.5, size * 0.96);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 190, 200, 0.16)';
  ctx.lineWidth = 1.4;
  for (let i = -5; i <= 5; i++) {
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.92);
    ctx.quadraticCurveTo(
      size * (0.5 + i * 0.055),
      size * 0.52,
      size * (0.5 + i * 0.078),
      size * (0.14 + Math.abs(i) * 0.015)
    );
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
