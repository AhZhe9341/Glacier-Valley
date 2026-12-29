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
  sctx.strokeStyle = '#362a20';
  sctx.lineWidth = 4;
  sctx.beginPath();
  sctx.moveTo(128, 252);
  sctx.lineTo(128, 22);
  sctx.stroke();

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
  ictx.fillStyle = '#2d231b';
  ictx.fillRect(121, 360, 14, 150);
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
  for (let y = 0; y < 256; y += 2) {
    const n = Math.sin(y * 0.18) * 10 + Math.sin(y * 0.67) * 5;
    const r = Math.max(30, Math.min(180, Math.floor(104 + n)));
    const g = Math.max(30, Math.min(180, Math.floor(96 + n * 0.95)));
    const b = Math.max(30, Math.min(180, Math.floor(85 + n * 0.9)));
    wctx.fillStyle = `rgb(${r},${g},${b})`;
    wctx.fillRect(0, y, 256, 2);
  }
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

  // 7. Aged Varnished Larch Clinker-Plank Texture (for Moored Rowboat)
  const boatCanvas = makeCanvas(256, 256);
  const btctx = boatCanvas.getContext('2d');
  btctx.fillStyle = '#5a3f2d';
  btctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const grain = Math.sin(y * 0.23) * 9 + Math.sin(y * 0.85) * 4;
    const strake = (y % 36 < 3) ? -22 : 0;
    const r = Math.max(24, Math.min(185, Math.floor(96 + grain + strake)));
    const g = Math.max(18, Math.min(155, Math.floor(68 + grain * 0.78 + strake * 0.8)));
    const b = Math.max(14, Math.min(130, Math.floor(47 + grain * 0.62 + strake * 0.7)));
    btctx.fillStyle = `rgb(${r},${g},${b})`;
    btctx.fillRect(0, y, 256, 2);
  }
  // Subtle copper rivets along clinker strake overlaps
  btctx.fillStyle = 'rgba(176, 134, 82, 0.48)';
  for (let row = 35; row < 256; row += 36) {
    for (let x = 14; x < 256; x += 28) {
      btctx.beginPath();
      btctx.arc(x, row, 1.8, 0, Math.PI * 2);
      btctx.fill();
    }
  }
  const boatWoodTex = new THREE.CanvasTexture(boatCanvas);
  boatWoodTex.wrapS = boatWoodTex.wrapT = THREE.RepeatWrapping;
  boatWoodTex.colorSpace = THREE.SRGBColorSpace;
  boatWoodTex.anisotropy = 4;

  // 8. Alpine Wooden Elevation & Trail Signboard Texture (512x256)
  const signCanvas = makeCanvas(512, 256);
  const snctx = signCanvas.getContext('2d');
  snctx.fillStyle = '#4f3f30';
  snctx.fillRect(0, 0, 512, 256);
  // Horizontal weathered cedar wood grain
  for (let y = 0; y < 256; y += 2) {
    const g = Math.sin(y * 0.16) * 8 + Math.cos(y * 0.51) * 4;
    const plankGap = (y === 84 || y === 170) ? -24 : 0;
    const r = Math.max(28, Math.min(140, Math.floor(82 + g + plankGap)));
    const gr = Math.max(24, Math.min(125, Math.floor(66 + g * 0.88 + plankGap)));
    const b = Math.max(18, Math.min(110, Math.floor(51 + g * 0.75 + plankGap)));
    snctx.fillStyle = `rgb(${r},${gr},${b})`;
    snctx.fillRect(0, y, 512, 2);
  }
  // Routed recessed border
  snctx.strokeStyle = 'rgba(30, 22, 16, 0.72)';
  snctx.lineWidth = 6;
  snctx.strokeRect(14, 14, 484, 228);
  snctx.strokeStyle = 'rgba(218, 206, 184, 0.32)';
  snctx.lineWidth = 2;
  snctx.strokeRect(21, 21, 470, 214);

  // Corner iron rivets
  snctx.fillStyle = '#262422';
  for (const [bx, by] of [[32, 32], [480, 32], [32, 224], [480, 224]]) {
    snctx.beginPath();
    snctx.arc(bx, by, 5.5, 0, Math.PI * 2);
    snctx.fill();
  }

  // Carved / off-white alpine enamel typography
  snctx.textAlign = 'center';
  snctx.fillStyle = 'rgba(20, 15, 11, 0.65)';
  snctx.font = 'bold 34px Georgia, "Noto Serif SC", serif';
  snctx.fillText('GLACIER LAKE · 1,680 m', 258, 74);
  snctx.fillStyle = '#e7dfd0';
  snctx.fillText('GLACIER LAKE · 1,680 m', 256, 72);

  snctx.fillStyle = 'rgba(20, 15, 11, 0.60)';
  snctx.font = '600 26px "PingFang SC", "Noto Sans SC", sans-serif';
  snctx.fillText('冰川湖畔栈道 · 海拔 1680 米', 258, 126);
  snctx.fillStyle = '#d7cdb9';
  snctx.fillText('冰川湖畔栈道 · 海拔 1680 米', 256, 124);

  // Divider rule
  snctx.strokeStyle = 'rgba(215, 205, 185, 0.45)';
  snctx.lineWidth = 2;
  snctx.beginPath();
  snctx.moveTo(64, 149);
  snctx.lineTo(448, 149);
  snctx.stroke();

  // Trail distance indicators
  snctx.font = '500 22px "PingFang SC", "Noto Sans SC", sans-serif';
  snctx.fillStyle = '#cbbba0';
  snctx.textAlign = 'left';
  snctx.fillText('↖ 冰川溪口  120 m', 48, 196);
  snctx.textAlign = 'right';
  snctx.fillText('东岸眺望  95 m ↗', 464, 196);

  snctx.textAlign = 'center';
  snctx.font = '15px ui-monospace, Menlo, monospace';
  snctx.fillStyle = 'rgba(204, 194, 174, 0.72)';
  snctx.fillText('N 61°52′ · E 08°19′  ALPINE TRAIL #04', 256, 224);

  const signTex = new THREE.CanvasTexture(signCanvas);
  signTex.colorSpace = THREE.SRGBColorSpace;
  signTex.anisotropy = 4;

  // 9. Warm Radial Lantern Halo Texture (128x128)
  const haloCanvas = makeCanvas(128, 128);
  const hctx = haloCanvas.getContext('2d');
  const hGrad = hctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  hGrad.addColorStop(0.0, 'rgba(255, 232, 175, 1.0)');
  hGrad.addColorStop(0.22, 'rgba(255, 172, 76, 0.65)');
  hGrad.addColorStop(0.55, 'rgba(235, 118, 34, 0.18)');
  hGrad.addColorStop(1.0, 'rgba(220, 95, 20, 0.0)');
  hctx.fillStyle = hGrad;
  hctx.fillRect(0, 0, 128, 128);
  const lanternHaloTex = new THREE.CanvasTexture(haloCanvas);
  lanternHaloTex.colorSpace = THREE.SRGBColorSpace;


  // 10. Interlocked Nordic Pine Log Wall Texture (for Opposite-Shore Refuge Cabin)
  const logWallCanvas = makeCanvas(256, 256);
  const lwctx = logWallCanvas.getContext('2d');
  lwctx.fillStyle = '#4e3a28';
  lwctx.fillRect(0, 0, 256, 256);
  const logRows = 8;
  const rowH = 256 / logRows;
  for (let r = 0; r < logRows; r++) {
    const y0 = r * rowH;
    const grad = lwctx.createLinearGradient(0, y0, 0, y0 + rowH);
    grad.addColorStop(0.0, '#231911');
    grad.addColorStop(0.14, '#5a432f');
    grad.addColorStop(0.45, '#72563d');
    grad.addColorStop(0.82, '#4a3625');
    grad.addColorStop(1.0, '#1e150e');
    lwctx.fillStyle = grad;
    lwctx.fillRect(0, y0, 256, rowH);
    // Subtle wood grain fibers along each round log
    for (let k = 0; k < 14; k++) {
      const fy = y0 + 4 + ((k * 7.3 + r * 3.1) % (rowH - 8));
      lwctx.fillStyle = k % 2 === 0 ? 'rgba(28, 19, 12, 0.24)' : 'rgba(138, 108, 78, 0.16)';
      lwctx.fillRect(0, fy, 256, 1.3);
    }
    // Pale Nordic wool/moss chinking line between logs
    lwctx.fillStyle = 'rgba(168, 156, 134, 0.26)';
    lwctx.fillRect(0, y0 + rowH - 2, 256, 1.5);
  }
  const cabinLogTex = new THREE.CanvasTexture(logWallCanvas);
  cabinLogTex.wrapS = cabinLogTex.wrapT = THREE.RepeatWrapping;
  cabinLogTex.colorSpace = THREE.SRGBColorSpace;
  cabinLogTex.anisotropy = 4;

  // 11. Warm 6-Pane Mullioned Timber Cabin Window Texture
  const winCanvas = makeCanvas(256, 256);
  const wnctx = winCanvas.getContext('2d');
  const wGrad = wnctx.createRadialGradient(128, 136, 12, 128, 128, 155);
  wGrad.addColorStop(0.0, '#fff2c4');
  wGrad.addColorStop(0.45, '#f2a84a');
  wGrad.addColorStop(0.85, '#b8621d');
  wGrad.addColorStop(1.0, '#6e3710');
  wnctx.fillStyle = wGrad;
  wnctx.fillRect(0, 0, 256, 256);
  // Subtle interior frost condensation corners
  wnctx.fillStyle = 'rgba(255, 245, 224, 0.14)';
  wnctx.fillRect(16, 16, 224, 224);
  // Dark timber outer casing & 6-pane mullions
  wnctx.fillStyle = '#2d2117';
  wnctx.fillRect(0, 0, 256, 18);
  wnctx.fillRect(0, 238, 256, 18);
  wnctx.fillRect(0, 0, 18, 256);
  wnctx.fillRect(238, 0, 18, 256);
  wnctx.fillRect(122, 0, 12, 256);
  wnctx.fillRect(0, 82, 256, 10);
  wnctx.fillRect(0, 164, 256, 10);
  const cabinWindowTex = new THREE.CanvasTexture(winCanvas);
  cabinWindowTex.colorSpace = THREE.SRGBColorSpace;

  // 12. Soft Wispy Chimney Smoke Puff Texture
  const smokeCanvas = makeCanvas(128, 128);
  const smctx = smokeCanvas.getContext('2d');
  smctx.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 9; i++) {
    const cx = 64 + Math.cos(i * 1.9) * (10 + (i % 3) * 8);
    const cy = 64 + Math.sin(i * 2.3) * (10 + (i % 3) * 7);
    const r = 24 + (i % 4) * 10;
    const g = smctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    g.addColorStop(0, 'rgba(240,244,248,0.22)');
    g.addColorStop(0.55, 'rgba(225,232,238,0.08)');
    g.addColorStop(1, 'rgba(215,222,230,0.0)');
    smctx.fillStyle = g;
    smctx.beginPath();
    smctx.arc(cx, cy, r, 0, Math.PI * 2);
    smctx.fill();
  }
  const smokeTex = new THREE.CanvasTexture(smokeCanvas);

  return {
    spruceBoughTex,
    spruceImpostorTex,
    barkTex,
    grassTex,
    woodTex,
    mistTex,
    boatWoodTex,
    signTex,
    lanternHaloTex,
    cabinLogTex,
    cabinWindowTex,
    smokeTex,
  };
}
