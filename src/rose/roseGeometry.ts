import * as THREE from 'three';

const TAU = Math.PI * 2;
export const ROSE_T_MIN = -2.0;
export const ROSE_T_MAX = 15.0 * Math.PI;

export interface RoseSurfacePoint {
  pos: THREE.Vector3;
  normal: THREE.Vector3;
  tangentT: THREE.Vector3;
  tangentR: THREE.Vector3;
  phase: number;
  uVal: number;
}

/**
 * Evaluates the mathematical spiral rose surface at parameter (t, r).
 */
export function evalRosePosition(t: number, r: number, target = new THREE.Vector3()): THREE.Vector3 {
  const phi = (Math.PI / 2) * Math.exp(-t / (8 * Math.PI));
  const phase = (((3.6 * t) % TAU) + TAU) % TAU;
  const u = 1 - Math.pow(1 - phase / Math.PI, 4) / 2;
  const yCurl = 2 * Math.pow(r * r - r, 2) * Math.sin(phi);
  const R = u * (r * Math.sin(phi) + yCurl * Math.cos(phi));

  target.set(
    R * Math.sin(t),
    u * (r * Math.cos(phi) - yCurl * Math.sin(phi)),
    R * Math.cos(t)
  );
  return target;
}

const _pA = new THREE.Vector3();
const _pB = new THREE.Vector3();
const _pC = new THREE.Vector3();
const _pD = new THREE.Vector3();

export function evalRoseFrame(t: number, r: number): RoseSurfacePoint {
  const pos = evalRosePosition(t, r, new THREE.Vector3());
  const dt = 0.004;
  const dr = 0.004;

  evalRosePosition(t + dt, r, _pA);
  evalRosePosition(t - dt, r, _pB);
  evalRosePosition(t, Math.min(1, r + dr), _pC);
  evalRosePosition(t, Math.max(0.001, r - dr), _pD);

  const tangentT = _pA.clone().sub(_pB).normalize();
  const tangentR = _pC.clone().sub(_pD).normalize();
  const normal = new THREE.Vector3().crossVectors(tangentT, tangentR).normalize();
  tangentR.crossVectors(normal, tangentT).normalize();

  const phase = (((3.6 * t) % TAU) + TAU) % TAU;
  const uVal = 1 - Math.pow(1 - phase / Math.PI, 4) / 2;

  return { pos, normal, tangentT, tangentR, phase, uVal };
}

export function stemCenterX(y: number): number {
  return 0.12 * Math.sin(y * 2.2);
}

/**
 * Clean flat tangent-aligned quad (zero solid block thickness) for rendering
 * pure sculpted 3D letters along the rose petals, stem, calyx, and leaves.
 */
export function createLetterQuadGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    -0.5, -0.5, 0,
     0.5, -0.5, 0,
     0.5,  0.5, 0,
    -0.5,  0.5, 0,
  ]);
  const normals = new Float32Array([
    0, 0, 1,
    0, 0, 1,
    0, 0, 1,
    0, 0, 1,
  ]);
  // flipY = false on CanvasTexture: top vertex (+0.5) maps to v = 0, bottom (-0.5) maps to v = 1
  const uvs = new Float32Array([
    0, 1,
    1, 1,
    1, 0,
    0, 0,
  ]);
  const indices = [0, 1, 2, 0, 2, 3];

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Continuous velvet rose petal surface mesh matching the exact parametric rose.
 */
export function createRosePetalSurfaceGeometry(): THREE.BufferGeometry {
  const NT = 840;
  const NR = 24;

  const positions = new Float32Array(NT * NR * 3);
  const normals = new Float32Array(NT * NR * 3);
  const uvs = new Float32Array(NT * NR * 2);
  const buildOrder = new Float32Array(NT * NR);
  const petalMask = new Float32Array(NT * NR);

  for (let i = 0; i < NT; i++) {
    const tFrac = i / (NT - 1);
    const t = ROSE_T_MIN + (ROSE_T_MAX - ROSE_T_MIN) * tFrac;
    for (let j = 0; j < NR; j++) {
      const r = 0.04 + 0.96 * (j / (NR - 1));
      const idx = i * NR + j;
      const frame = evalRoseFrame(t, r);

      positions[idx * 3] = frame.pos.x;
      positions[idx * 3 + 1] = frame.pos.y;
      positions[idx * 3 + 2] = frame.pos.z;

      normals[idx * 3] = frame.normal.x;
      normals[idx * 3 + 1] = frame.normal.y;
      normals[idx * 3 + 2] = frame.normal.z;

      uvs[idx * 2] = tFrac * 24;
      uvs[idx * 2 + 1] = r;

      buildOrder[idx] = 0.22 + 0.78 * (tFrac * 0.88 + r * 0.12);
      petalMask[idx] = r;
    }
  }

  const indices: number[] = [];
  for (let i = 0; i < NT - 1; i++) {
    for (let j = 0; j < NR - 1; j++) {
      const a = i * NR + j;
      const b = (i + 1) * NR + j;
      const c = (i + 1) * NR + (j + 1);
      const d = i * NR + (j + 1);
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aBuildOrder', new THREE.BufferAttribute(buildOrder, 1));
  geo.setAttribute('aPetalR', new THREE.BufferAttribute(petalMask, 1));
  geo.setIndex(indices);
  return geo;
}

export interface LetterInstanceData {
  matrices: Float32Array;
  buildOrder: Float32Array;
  materialType: Float32Array; // 0 = inner/mid petal letter, 1 = outer rim letter, 2 = stem/leaf/calyx letter
  randomSeed: Float32Array;
  seqIndex: Int32Array;
  count: number;
}

/**
 * Generates arc-length-sampled 3D letter instances spelling "I LOVE YOU" across
 * the spiral rose petals, curved stem, calyx, sepals, and serrated leaves.
 */
export function buildRoseLettersData(): LetterInstanceData {
  const mats: number[] = [];
  const builds: number[] = [];
  const mTypes: number[] = [];
  const rands: number[] = [];
  const seqs: number[] = [];

  const dummyMat = new THREE.Matrix4();
  const basis = new THREE.Matrix4();

  const pushLetter = (
    pos: THREE.Vector3,
    tDir: THREE.Vector3,
    bDir: THREE.Vector3,
    nDir: THREE.Vector3,
    w: number,
    h: number,
    order: number,
    mType: number,
    seq: number
  ) => {
    basis.makeBasis(tDir, bDir, nDir);
    dummyMat.copy(basis);
    dummyMat.scale(new THREE.Vector3(w, h, 1));
    dummyMat.setPosition(pos);

    const arr = dummyMat.elements;
    for (let k = 0; k < 16; k++) mats.push(arr[k]);
    builds.push(order);
    mTypes.push(mType);
    rands.push(Math.random());
    seqs.push(seq);
  };

  // 1. Rose bloom letters in crisp staggered spiral courses
  const N_COURSES = 25;
  const rMin = 0.09;
  const rMax = 0.975;
  const rStep = (rMax - rMin) / (N_COURSES - 1);

  const prevPos = new THREE.Vector3();
  const curPos = new THREE.Vector3();

  for (let c = 0; c < N_COURSES; c++) {
    const r = rMin + c * rStep;
    const isOdd = c % 2 === 1;

    const dt = 0.008;
    let arc = 0;
    let nextArc = isOdd ? 0.032 : 0.004;
    let courseSeq = c * 2;

    evalRosePosition(ROSE_T_MIN, r, prevPos);

    for (let t = ROSE_T_MIN + dt; t <= ROSE_T_MAX; t += dt) {
      evalRosePosition(t, r, curPos);
      const stepDist = curPos.distanceTo(prevPos);
      arc += stepDist;
      prevPos.copy(curPos);

      const tFrac = (t - ROSE_T_MIN) / (ROSE_T_MAX - ROSE_T_MIN);
      const pitch = 0.046 + 0.028 * (0.5 * tFrac + 0.5 * r);

      if (arc >= nextArc) {
        const frame = evalRoseFrame(t, r);

        const pUp = evalRosePosition(t, Math.min(1, r + rStep * 0.55), new THREE.Vector3());
        const pDn = evalRosePosition(t, Math.max(0.02, r - rStep * 0.55), new THREE.Vector3());
        const radialSpan = pUp.distanceTo(pDn);

        // Generous crisp letter sizing so every character reads clearly
        const lw = Math.min(pitch * 1.08, 0.088);
        const lh = Math.max(0.026, Math.min(radialSpan * 1.08, 0.078));

        const offsetPos = frame.pos.clone().addScaledVector(frame.normal, 0.005);
        const order = 0.22 + 0.78 * (tFrac * 0.88 + r * 0.12);
        const mType = r > 0.78 ? 1 : 0;

        pushLetter(
          offsetPos,
          frame.tangentT,
          frame.tangentR,
          frame.normal,
          lw,
          lh,
          order,
          mType,
          courseSeq++
        );
        nextArc = arc + pitch;
      }
    }
  }

  // 2. Curved Stem formed by emerald "I LOVE YOU" letters
  const stemRings = 46;
  const stemCols = 11;
  let stemSeq = 0;
  for (let i = 0; i < stemRings; i++) {
    const frac = i / (stemRings - 1);
    const y = -1.82 + frac * 1.77;
    const cx = stemCenterX(y);
    const dxDy = 0.12 * 2.2 * Math.cos(y * 2.2);
    const radius = 0.06 - 0.006 * Math.sin(frac * Math.PI);

    const upVec = new THREE.Vector3(dxDy, 1, 0).normalize();
    const oddOffset = i % 2 === 1 ? Math.PI / stemCols : 0;

    for (let k = 0; k < stemCols; k++) {
      const a = (k / stemCols) * TAU + oddOffset;
      const nDir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).normalize();
      const tDir = new THREE.Vector3().crossVectors(upVec, nDir).normalize();
      const bDir = new THREE.Vector3().crossVectors(nDir, tDir).normalize();

      const pos = new THREE.Vector3(cx + radius * Math.cos(a), y, radius * Math.sin(a));
      const lw = ((TAU * radius) / stemCols) * 1.15;
      const lh = (1.77 / stemRings) * 1.12;
      pushLetter(pos, tDir, bDir, nDir, lw, lh, frac * 0.16, 2, stemSeq++);
    }
  }

  // 3. Calyx & 5 pointed sepals in emerald letters
  const calyxRings = 7;
  const calyxCols = 18;
  for (let i = 0; i < calyxRings; i++) {
    const frac = (i + 0.5) / calyxRings;
    const la = frac * Math.PI * 0.55;
    const s = Math.sin(la);
    const co = Math.cos(la);
    const oddOffset = i % 2 === 1 ? Math.PI / calyxCols : 0;

    for (let k = 0; k < calyxCols; k++) {
      const a = (k / calyxCols) * TAU + oddOffset;
      const nDir = new THREE.Vector3(s * Math.cos(a), -co * 0.7, s * Math.sin(a)).normalize();
      const tDir = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)).normalize();
      const bDir = new THREE.Vector3().crossVectors(nDir, tDir).normalize();
      const pos = new THREE.Vector3(0.21 * s * Math.cos(a), -0.08 - 0.13 * co, 0.21 * s * Math.sin(a));
      pushLetter(pos, tDir, bDir, nDir, 0.058, 0.044, 0.16 + frac * 0.05, 2, stemSeq++);
    }
  }

  for (let sp = 0; sp < 5; sp++) {
    const baseAz = (sp / 5) * TAU + 0.2;
    const dx = Math.cos(baseAz);
    const dz = Math.sin(baseAz);
    for (let i = 0; i < 8; i++) {
      const u = (i + 0.5) / 8;
      const widthScale = Math.sin(Math.PI * Math.pow(u, 0.75)) * (1 - u * 0.35);
      const count = Math.max(1, Math.round(widthScale * 4));
      for (let k = 0; k < count; k++) {
        const v = count === 1 ? 0 : (k / (count - 1) - 0.5) * 2;
        const rad = 0.17 + u * 0.36;
        const y = -0.11 + 0.12 * Math.sin(u * Math.PI * 0.7) - 0.12 * u * u;
        const pos = new THREE.Vector3(
          dx * rad - dz * v * widthScale * 0.08,
          y,
          dz * rad + dx * v * widthScale * 0.08
        );
        const nDir = new THREE.Vector3(dx * 0.4, 0.85, dz * 0.4).normalize();
        const tDir = new THREE.Vector3(-dz, 0, dx).normalize();
        const bDir = new THREE.Vector3().crossVectors(nDir, tDir).normalize();
        pushLetter(pos, tDir, bDir, nDir, 0.048, 0.046, 0.19 + u * 0.03, 2, stemSeq++);
      }
    }
  }

  // 4. Two serrated leaves woven from emerald letters
  const leaves: Array<[number, number]> = [
    [-0.72, 0.62],
    [-1.18, 0.62 + Math.PI * 0.92],
  ];
  for (let lIdx = 0; lIdx < leaves.length; lIdx++) {
    const [ya, az] = leaves[lIdx];
    const dx = Math.cos(az);
    const dz = Math.sin(az);
    const rows = 15;
    for (let i = 0; i < rows; i++) {
      const u = (i + 0.5) / rows;
      const w = 0.22 * Math.sin(Math.PI * Math.pow(u, 0.72)) * (1 + 0.06 * Math.sin(u * 48));
      const cols = Math.max(1, Math.round(w * 34));
      const dist = 0.06 + u * 0.88;
      const baseX = stemCenterX(ya);

      for (let k = 0; k < cols; k++) {
        const v = cols === 1 ? 0 : (k / (cols - 1)) * 2 - 1;
        const px = baseX + dx * dist - dz * v * w;
        const py = ya + 0.3 * Math.sin(u * 2) - 0.26 * u * u + 0.14 * Math.abs(v) * w;
        const pz = dz * dist + dx * v * w;
        const pos = new THREE.Vector3(px, py, pz);

        const nDir = new THREE.Vector3(-dz * v * 0.35, 0.9, dx * v * 0.35).normalize();
        const tDir = new THREE.Vector3(-dz, 0.12 * v, dx).normalize();
        const bDir = new THREE.Vector3().crossVectors(nDir, tDir).normalize();
        const buildT = (lIdx === 0 ? 0.11 : 0.06) + u * 0.06;
        pushLetter(pos, tDir, bDir, nDir, 0.056, 0.056, buildT, 2, stemSeq++);
      }
    }
  }

  return {
    matrices: new Float32Array(mats),
    buildOrder: new Float32Array(builds),
    materialType: new Float32Array(mTypes),
    randomSeed: new Float32Array(rands),
    seqIndex: new Int32Array(seqs),
    count: builds.length,
  };
}

/**
 * Creates a gracefully curved 3D rose petal geometry for floating swirling petals.
 */
export function createFloatingPetalGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(0.16, 0.21, 6, 8);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const nx = x / 0.08;
    const ny = y / 0.105;
    const widthCurve =
      0.35 +
      0.65 *
        Math.pow((ny + 1) * 0.5, 0.55) *
        (1 - 0.18 * Math.pow((ny + 1) * 0.5, 3));
    const sx = x * widthCurve;
    const cupZ =
      0.025 * (nx * nx) -
      0.028 * Math.pow(Math.max(0, ny), 2) +
      0.012 * Math.sin(ny * 2.2);
    pos.setXYZ(i, sx, y, cupZ);
  }
  geo.computeVertexNormals();
  return geo;
}
