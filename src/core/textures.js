import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function createProceduralTextures() {
  // 1. High-detail Spruce Foliage Bough Atlas (Alpha Cutout)
  const spruceCanvas = makeCanvas(256, 256);
  const sctx = spruceCanvas.getContext('2d');
  sctx.clearRect(0, 0, 256, 256);
  // Central woody twig
  sctx.strokeStyle = '#362a20';
  sctx.lineWidth = 4;
  sctx.beginPath();
  sctx.moveTo(128, 252);
  sctx.lineTo(128, 22);
  sctx.stroke();

  // Layered dark-to-bright conifer needles
  for (let pass = 0; pass < 3; pass++) {
    const count = pass === 0 ? 220 : pass === 1 ? 180 : 110;
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const y = 242 - t * 218;
      const spread = (1.0 - t * 0.86) * 98 + 10;
      const side = (i % 2 === 0 ? 1 : -1);
      const len = spread * (0.55 + Math.sin(i * 19.3) * 0.25 + 0.2);
      const angle = side * (0.55 + (1 - t) * 0.42 + Math.sin(i * 7.1) * 0.14);
      const ex = 128 + Math.sin(angle) * len;
      const ey = y - Math.cos(angle) * len * 0.48;

      const gBase = pass === 0 ? 44 : pass === 1 ? 64 : 84;
      const rBase = pass === 0 ? 28 : pass === 1 ? 42 : 56;
      const bBase = pass === 0 ? 30 : pass === 1 ? 40 : 48;
      const jitter = Math.floor(Math.sin(i * 31.7 + pass) * 10);
      sctx.strokeStyle = `rgb(${rBase + jitter}, ${gBase + jitter}, ${bBase + jitter})`;
      sctx.lineWidth = pass === 0 ? 5.2 : pass === 1 ? 3.4 : 2.1;
      sctx.lineCap = 'round';
      sctx.beginPath();
      sctx.moveTo(128 + side * 2, y);
      sctx.lineTo(ex, ey);
      sctx.stroke();

      // Secondary sub-needles
      if (pass > 0) {
        for (let k = 1; k <= 3; k++) {
          const u = k / 4;
          const mx = 128 + (ex - 128) * u;
          const my = y + (ey - y) * u;
          sctx.lineWidth = 1.6;
          sctx.beginPath();
          sctx.moveTo(mx, my);
          sctx.lineTo(mx + side * 8, my - 9);
          sctx.stroke();
        }
      }
    }
  }
  const spruceBoughTex = new THREE.CanvasTexture(spruceCanvas);
  spruceBoughTex.colorSpace = THREE.SRGBColorSpace;
  spruceBoughTex.anisotropy = 4;

  // 2. Distant Spruce Silhouette Cross-Card Impostor
  const impCanvas = makeCanvas(256, 512);
  const ictx = impCanvas.getContext('2d');
  ictx.clearRect(0, 0, 256, 512);
  // Trunk
  ictx.fillStyle = '#2d231b';
  ictx.fillRect(121, 360, 14, 150);
  // 11 tiered drooping spruce crowns
  for (let tier = 0; tier < 11; tier++) {
    const f = tier / 10;
    const cy = 44 + f * 370;
    const halfW = 18 + Math.pow(f, 0.85) * 96;
    const h = 46 + f * 34;
    for (let j = 0; j < 26; j++) {
      const u = (j / 25) * 2 - 1;
      const bx = 128 + u * halfW;
      const droop = Math.abs(u) * h * 0.55 + Math.sin(j * 11.3 + tier) * 8;
      const shade = 0.65 + (1 - f) * 0.25 + (u < 0 ? 0.12 : -0.06);
      const r = Math.floor(38 * shade);
      const g = Math.floor(58 * shade);
      const b = Math.floor(42 * shade);
      ictx.strokeStyle = `rgb(${r},${g},${b})`;
      ictx.lineWidth = 10 + f * 6;
      ictx.lineCap = 'round';
      ictx.beginPath();
      ictx.moveTo(128, cy - 8);
      ictx.lineTo(bx, cy + droop);
      ictx.stroke();
    }
  }
  const spruceImpostorTex = new THREE.CanvasTexture(impCanvas);
  spruceImpostorTex.colorSpace = THREE.SRGBColorSpace;
  spruceImpostorTex.anisotropy = 4;

  // 3. Fissured Conifer Bark Texture
  const barkCanvas = makeCanvas(128, 256);
  const bctx = barkCanvas.getContext('2d');
  bctx.fillStyle = '#3b2e24';
  bctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 240; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1 * 128;
    const y = (Math.sin(i * 78.233) * 43758.5453 % 1 + 1) % 1 * 256;
    const w = 2 + (i % 5);
    const h = 16 + (i % 34);
    const v = i % 3 === 0 ? '#241b15' : i % 3 === 1 ? '#4d3d30' : '#31261d';
    bctx.fillStyle = v;
    bctx.fillRect(x, y, w, h);
  }
  const barkTex = new THREE.CanvasTexture(barkCanvas);
  barkTex.wrapS = barkTex.wrapT = THREE.RepeatWrapping;
  barkTex.colorSpace = THREE.SRGBColorSpace;

  // 4. Alpine Grass Tuft Texture
  const grassCanvas = makeCanvas(128, 128);
  const gctx = grassCanvas.getContext('2d');
  gctx.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 28; i++) {
    const bx = 24 + (i / 27) * 80 + Math.sin(i * 7.3) * 5;
    const h = 48 + Math.abs(Math.sin(i * 13.1)) * 68;
    const bend = (bx - 64) * 0.55 + Math.sin(i * 5.7) * 18;
    const grad = gctx.createLinearGradient(bx, 128, bx + bend, 128 - h);
    grad.addColorStop(0, '#303b22');
    grad.addColorStop(0.55, i % 4 === 0 ? '#6e6a3c' : '#4f6132');
    grad.addColorStop(1, i % 3 === 0 ? '#968b55' : '#738249');
    gctx.strokeStyle = grad;
    gctx.lineWidth = 3.2;
    gctx.lineCap = 'round';
    gctx.beginPath();
    gctx.moveTo(bx, 128);
    gctx.quadraticCurveTo(bx + bend * 0.35, 128 - h * 0.55, bx + bend, 128 - h);
    gctx.stroke();
  }
  const grassTex = new THREE.CanvasTexture(grassCanvas);
  grassTex.colorSpace = THREE.SRGBColorSpace;

  // 5. Weathered Timber Plank Texture (for Lakeside Pier & Driftwood)
  const woodCanvas = makeCanvas(256, 256);
  const wctx = woodCanvas.getContext('2d');
  wctx.fillStyle = '#6c6358';
  wctx.fillRect(0, 0, 256, 256);
  // Subtle wood grain + silvery weathered patina + moss tint at edges
  for (let y = 0; y < 256; y += 2) {
    const n = Math.sin(y * 0.18) * 10 + Math.sin(y * 0.67) * 5;
    const r = Math.max(30, Math.min(180, Math.floor(104 + n)));
    const g = Math.max(30, Math.min(180, Math.floor(96 + n * 0.95)));
    const b = Math.max(30, Math.min(180, Math.floor(85 + n * 0.9)));
    wctx.fillStyle = `rgb(${r},${g},${b})`;
    wctx.fillRect(0, y, 256, 2);
  }
  // Plank cracks & dark grain streaks
  for (let i = 0; i < 90; i++) {
    const x = ((Math.sin(i * 17.1) * 9999) % 1 + 1) % 1 * 256;
    const y = ((Math.sin(i * 43.7) * 9999) % 1 + 1) % 1 * 256;
    wctx.fillStyle = i % 5 === 0 ? 'rgba(62, 74, 48, 0.25)' : 'rgba(38, 32, 26, 0.32)';
    wctx.fillRect(x, y, 24 + (i % 45), 1.5);
  }
  const woodTex = new THREE.CanvasTexture(woodCanvas);
  woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
  woodTex.colorSpace = THREE.SRGBColorSpace;
  woodTex.anisotropy = 4;

  // 6. Soft Mist Puff Texture (for Drifting Lake Morning Mist)
  const mistCanvas = makeCanvas(256, 256);
  const mctx = mistCanvas.getContext('2d');
  mctx.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 18; i++) {
    const cx = 128 + Math.cos(i * 2.3) * (20 + (i % 4) * 14);
    const cy = 128 + Math.sin(i * 1.9) * (16 + (i % 3) * 12);
    const r = 46 + (i % 5) * 16;
    const g = mctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    g.addColorStop(0, 'rgba(255,255,255,0.16)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.06)');
    g.addColorStop(1, 'rgba(255,255,255,0.0)');
    mctx.fillStyle = g;
    mctx.beginPath();
    mctx.arc(cx, cy, r, 0, Math.PI * 2);
    mctx.fill();
  }
  const mistTex = new THREE.CanvasTexture(mistCanvas);

  return {
    spruceBoughTex,
    spruceImpostorTex,
    barkTex,
    grassTex,
    woodTex,
    mistTex,
  };
}
