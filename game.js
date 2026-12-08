/* =========================================================
   URL 參數 & 陣營設定 & 角色配色 & 玩家代號
   ========================================================= */
const urlParams = new URLSearchParams(location.search);
const gameMode = urlParams.get('mode') || 'bot';
const roomIdParam = urlParams.get('room');
let myRoomId = roomIdParam ? roomIdParam : null;
const myTeam = (urlParams.get('team') === 'red') ? 'red' : 'blue';

const AVATAR_COLORS = {
    cyan:    { armor: 0x06b6d4, trim: 0x67e8f9 },
    blue:    { armor: 0x3b82f6, trim: 0x93c5fd },
    rose:    { armor: 0xf43f5e, trim: 0xfda4af },
    orange:  { armor: 0xf97316, trim: 0xfdba74 },
    purple:  { armor: 0xa855f7, trim: 0xd8b4fe },
    emerald: { armor: 0x10b981, trim: 0x6ee7b7 },
    gold:    { armor: 0xeab308, trim: 0xfef08a },
    white:   { armor: 0xe2e8f0, trim: 0x38bdf8 }
};
const myColorId = urlParams.get('color') || localStorage.getItem('nexus_fps_avatar_color') || 'cyan';
const myColorCfg = AVATAR_COLORS[myColorId] || AVATAR_COLORS.cyan;
const myPlayerName = (urlParams.get('name') || localStorage.getItem('nexus_fps_player_name') || '無名戰士').trim().slice(0, 14) || '無名戰士';

const STAND_EYE_HEIGHT = 2.15;
const CROUCH_EYE_HEIGHT = 1.22;

const HEADSHOT_MULT = 1.8;
const KILL_HEAL_AMOUNT = 35;

/* =========================================================
   場景 / 相機 / 渲染器
   ========================================================= */
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x7dd3fc);
scene.fog = new THREE.FogExp2(0xbae6fd, 0.0026);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 460);
camera.rotation.order = 'YXZ';

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
document.getElementById('stage').appendChild(renderer.domElement);

window.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

/* =========================================================
   🔊 音效系統
   ========================================================= */
let audioCtx = null, noiseBuffer = null, masterGain = null;

function initAudio() {
    if (audioCtx) return;
    try {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        masterGain = audioCtx.createGain();
        masterGain.gain.value = 0.6;
        masterGain.connect(audioCtx.destination);
        const len = audioCtx.sampleRate * 1.0;
        noiseBuffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    } catch (e) { console.warn('Audio init failed', e); }
}

function playNoise(duration, freq, gainVal, type = 'lowpass', delay = 0) {
    if (!audioCtx || !noiseBuffer) return;
    const t = audioCtx.currentTime + delay;
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = audioCtx.createBiquadFilter();
    filter.type = type; filter.frequency.value = freq; filter.Q.value = 1.2;
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    src.connect(filter); filter.connect(g); g.connect(masterGain);
    src.start(t); src.stop(t + duration);
}

function playTone(freq, endFreq, duration, gainVal, type = 'square', delay = 0) {
    if (!audioCtx) return;
    const t = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t + duration);
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(g); g.connect(masterGain);
    osc.start(t); osc.stop(t + duration);
}

function sfxShoot(k) {
    if (!audioCtx) return;
    if (k === 'sniper') {
        playTone(180, 38, 0.22, 0.32, 'sawtooth');
        playNoise(0.22, 900, 0.5, 'lowpass');
        playNoise(0.08, 3200, 0.3, 'bandpass');
    } else if (k === 'pistol') {
        playNoise(0.055, 2900, 0.24, 'bandpass');
        playTone(460, 145, 0.045, 0.14, 'triangle');
    } else {
        playNoise(0.08, 2400, 0.32, 'bandpass');
        playTone(340, 110, 0.06, 0.16, 'square');
    }
}
function sfxEnemyShoot() { if (audioCtx) playNoise(0.07, 1800, 0.14, 'bandpass'); }
function sfxHit(isHeadshot = false) {
    if (!audioCtx) return;
    if (isHeadshot) {
        playTone(2200, 2900, 0.09, 0.26, 'sine');
        playTone(3300, 4100, 0.07, 0.2, 'triangle', 0.02);
    } else {
        playTone(1150, 1650, 0.06, 0.18, 'square');
        playTone(1750, 2200, 0.04, 0.1, 'sine', 0.02);
    }
}
function sfxKill() {
    if (!audioCtx) return;
    playTone(660, 880, 0.08, 0.22, 'square');
    playTone(880, 1180, 0.08, 0.22, 'square', 0.09);
    playTone(1180, 1580, 0.14, 0.24, 'square', 0.18);
}
function sfxHurt() {
    if (!audioCtx) return;
    playTone(220, 90, 0.2, 0.28, 'sawtooth');
    playNoise(0.15, 400, 0.22, 'lowpass');
}
function sfxExplosion() {
    if (!audioCtx) return;
    playNoise(0.4, 380, 0.42, 'lowpass');
    playTone(90, 30, 0.35, 0.25, 'sawtooth');
}
function sfxReloadStart() {
    if (!audioCtx) return;
    playNoise(0.06, 900, 0.2, 'bandpass');
    playTone(180, 120, 0.05, 0.12, 'square', 0.08);
}
function sfxReloadDone() {
    if (!audioCtx) return;
    playNoise(0.05, 1400, 0.22, 'bandpass');
    playTone(320, 460, 0.08, 0.16, 'square', 0.06);
}
function sfxEmpty() { if (audioCtx) playNoise(0.04, 2800, 0.14, 'bandpass'); }
function sfxJump()  { if (audioCtx) playTone(240, 420, 0.1, 0.12, 'sine'); }
function sfxSlideJump() {
    if (!audioCtx) return;
    playTone(320, 680, 0.16, 0.2, 'sine');
    playNoise(0.16, 1200, 0.22, 'bandpass');
}
function sfxLand()  { if (audioCtx) playNoise(0.1, 500, 0.18, 'lowpass'); }
function sfxSlide() { if (audioCtx) playNoise(0.22, 680, 0.24, 'bandpass'); }
function sfxCapturePoint() {
    if (!audioCtx) return;
    playTone(523, 659, 0.12, 0.22, 'triangle');
    playTone(659, 1046, 0.22, 0.24, 'triangle', 0.11);
}

/* =========================================================
   晴朗藍天 & 陽光照明
   ========================================================= */
const skyGeo = new THREE.SphereGeometry(280, 48, 36);
const skyCanvas = document.createElement('canvas');
skyCanvas.width = 512; skyCanvas.height = 512;
const skyCtx = skyCanvas.getContext('2d');
const skyGrad = skyCtx.createLinearGradient(0, 0, 0, 512);
skyGrad.addColorStop(0.0,  '#0284c7');
skyGrad.addColorStop(0.45, '#38bdf8');
skyGrad.addColorStop(0.75, '#bae6fd');
skyGrad.addColorStop(1.0,  '#f0f9ff');
skyCtx.fillStyle = skyGrad;
skyCtx.fillRect(0, 0, 512, 512);
skyCtx.fillStyle = 'rgba(255, 255, 255, 0.55)';
for (let i = 0; i < 36; i++) {
    const x = Math.random() * 512, y = 110 + Math.random() * 190;
    const w = 36 + Math.random() * 65, h = 12 + Math.random() * 16;
    skyCtx.beginPath();
    skyCtx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    skyCtx.fill();
}
const skyTex = new THREE.CanvasTexture(skyCanvas);
scene.add(new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, depthWrite: false })));

scene.add(new THREE.HemisphereLight(0xf0f9ff, 0x64748b, 1.35));
const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
sunLight.position.set(48, 85, 42);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 5;
sunLight.shadow.camera.far = 250;
const shadowExtent = 82;
sunLight.shadow.camera.left   = -shadowExtent;
sunLight.shadow.camera.right  =  shadowExtent;
sunLight.shadow.camera.top    =  shadowExtent;
sunLight.shadow.camera.bottom = -shadowExtent;
scene.add(sunLight);

/* =========================================================
   場地常數 & 地面貼圖
   ========================================================= */
const ARENA_HALF_W = 80;
const ARENA_HALF_D = 64;
const TUNNEL_FLOOR_Y = -3.6;

function createArenaTileTexture(repeatX = 22, repeatY = 18, c1 = '#cbd5e1', c2 = '#94a3b8', line = '#64748b') {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = c1;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = c2;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillRect(128, 128, 128, 128);
    ctx.strokeStyle = line;
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 124, 124);
    ctx.strokeRect(130, 130, 124, 124);
    ctx.strokeRect(130, 2, 124, 124);
    ctx.strokeRect(2, 130, 124, 124);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    return tex;
}

const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(ARENA_HALF_W * 2, ARENA_HALF_D * 2),
    new THREE.MeshStandardMaterial({
        map: createArenaTileTexture(28, 22, '#4d5660', '#434b54', '#2e353d'),
        roughness: 0.85, metalness: 0.15
    })
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

/* =========================================================
   中央據點光柱 & 佔領光環（Domination Control Zone）
   ========================================================= */
const CAPTURE_RADIUS = 11.2;
const EGG_Y = 7.8;

const goldenEgg = new THREE.Mesh(
    new THREE.OctahedronGeometry(1.45, 1),
    new THREE.MeshStandardMaterial({
        color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.55,
        roughness: 0.2, metalness: 0.75
    })
);
goldenEgg.position.set(0, EGG_Y, 0);
scene.add(goldenEgg);

const eggRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.3, 0.1, 12, 48),
    new THREE.MeshBasicMaterial({ color: 0xfacc15 })
);
eggRing.rotation.x = Math.PI / 2;
eggRing.position.set(0, EGG_Y, 0);
scene.add(eggRing);

// 據點地面佔領圈（在中央平台 Y = 1.8 上方）
const captureZoneRing = new THREE.Mesh(
    new THREE.RingGeometry(CAPTURE_RADIUS - 0.45, CAPTURE_RADIUS, 64),
    new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
);
captureZoneRing.rotation.x = -Math.PI / 2;
captureZoneRing.position.set(0, 1.86, 0);
scene.add(captureZoneRing);

const captureBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(CAPTURE_RADIUS, CAPTURE_RADIUS, 6.5, 48, 1, true),
    new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.11,
        side: THREE.DoubleSide,
        depthWrite: false
    })
);
captureBeam.position.set(0, 5.05, 0);
scene.add(captureBeam);

/* =========================================================
   外圍圍牆
   ========================================================= */
function addOuterWall(w, h, d, x, z, wallColor, trimColor) {
    const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.6, metalness: 0.15 })
    );
    m.position.set(x, h / 2, z);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
    const topGlow = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.1, 0.35, d + 0.1),
        new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.4 })
    );
    topGlow.position.set(x, h + 0.17, z);
    scene.add(topGlow);
}
addOuterWall(ARENA_HALF_W * 2 + 2, 12, 1.2, 0, -ARENA_HALF_D - 0.6, 0x475569, 0xfacc15);
addOuterWall(ARENA_HALF_W * 2 + 2, 12, 1.2, 0,  ARENA_HALF_D + 0.6, 0x475569, 0xfacc15);
addOuterWall(1.2, 12, ARENA_HALF_D * 2, -ARENA_HALF_W - 0.6, 0, 0x3b82f6, 0x93c5fd);
addOuterWall(1.2, 12, ARENA_HALF_D * 2,  ARENA_HALF_W + 0.6, 0, 0xef4444, 0xfca5a5);

/* =========================================================
   地形資料結構與建造工具（含雙層樓房產生器）
   ========================================================= */
const platforms = [];
const ramps = [];
const wallSegments = [];
const obstaclesData = [];

const blockTexNeutral = createArenaTileTexture(4, 4, '#e2e8f0', '#cbd5e1', '#94a3b8');
const blockTexBlue    = createArenaTileTexture(4, 4, '#93c5fd', '#60a5fa', '#2563eb');
const blockTexRed     = createArenaTileTexture(4, 4, '#fca5a5', '#f87171', '#dc2626');
const blockTexGold    = createArenaTileTexture(3, 3, '#fde047', '#facc15', '#ca8a04');
const houseFloorTex   = createArenaTileTexture(4, 4, '#cbd5e1', '#94a3b8', '#475569');

const containerTexBlue   = createArenaTileTexture(4, 2, '#3b82f6', '#2563eb', '#1e40af');
const containerTexRed    = createArenaTileTexture(4, 2, '#ef4444', '#dc2626', '#991b1b');
const containerTexGreen  = createArenaTileTexture(4, 2, '#22c55e', '#16a34a', '#166534');
const containerTexOrange = createArenaTileTexture(4, 2, '#f97316', '#ea580c', '#9a3412');
const containerTexYellow = createArenaTileTexture(4, 2, '#eab308', '#ca8a04', '#854d0e');

const rampMat = new THREE.MeshStandardMaterial({
    map: createArenaTileTexture(2, 4, '#fde047', '#facc15', '#ca8a04'),
    roughness: 0.55, metalness: 0.15
});

function addWallSegment(x1, z1, x2, z2, h, thickness = 0.55, mat = null, y0 = 0) {
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) return null;
    const useMat = mat || new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.65 });
    const geo = new THREE.BoxGeometry(thickness, h, len);
    const mesh = new THREE.Mesh(geo, useMat);
    mesh.position.set((x1 + x2) / 2, y0 + h / 2, (z1 + z2) / 2);
    mesh.rotation.y = Math.atan2(dx, dz);
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    wallSegments.push({ x1, z1, x2, z2, h, thickness, y0 });
    return mesh;
}

function addPlatform(cx, cz, w, d, h, tex, trimColor, y0 = 0) {
    const slabH = h - y0;
    const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, slabH, d),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.12 })
    );
    mesh.position.set(cx, y0 + slabH / 2, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    if (trimColor !== null) {
        const rimMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.4 });
        const rimH = 0.12, rimT = 0.16;
        const edges = [
            [cx, h + 0.04, cz - d / 2, w, rimH, rimT],
            [cx, h + 0.04, cz + d / 2, w, rimH, rimT],
            [cx - w / 2, h + 0.04, cz, rimT, rimH, d],
            [cx + w / 2, h + 0.04, cz, rimT, rimH, d]
        ];
        for (const [ex, ey, ez, ew, eh, ed] of edges) {
            const bar = new THREE.Mesh(new THREE.BoxGeometry(ew, eh, ed), rimMat);
            bar.position.set(ex, ey, ez);
            scene.add(bar);
        }
    }
    platforms.push({ x: cx, z: cz, w, d, h, y0 });
}

function addRamp(x, z, w, d, baseH, topH, axis, dir, railColor) {
    const rise = topH - baseH;
    const run = axis === 'x' ? w : d;
    const angle = Math.atan2(rise, run);
    const slopeLen = Math.hypot(run, rise);
    const geo = new THREE.BoxGeometry(
        axis === 'x' ? slopeLen : w,
        0.34,
        axis === 'z' ? slopeLen : d
    );
    const mesh = new THREE.Mesh(geo, rampMat);
    mesh.position.set(x, (baseH + topH) / 2 - 0.15, z);
    if (axis === 'x') mesh.rotation.z = dir * angle;
    else              mesh.rotation.x = -dir * angle;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    for (const off of [-0.47, 0.47]) {
        const strip = new THREE.Mesh(
            new THREE.BoxGeometry(
                axis === 'x' ? slopeLen : 0.16,
                0.14,
                axis === 'z' ? slopeLen : 0.16
            ),
            new THREE.MeshStandardMaterial({ color: railColor, roughness: 0.4 })
        );
        if (axis === 'x') {
            strip.position.set(x, (baseH + topH) / 2 + 0.05, z + off * d);
            strip.rotation.z = dir * angle;
        } else {
            strip.position.set(x + off * w, (baseH + topH) / 2 + 0.05, z);
            strip.rotation.x = -dir * angle;
        }
        scene.add(strip);
    }
    ramps.push({ x, z, w, d, baseH, topH, axis, dir });
}

function addContainer(cx, cz, w, d, h, tex, trimColorHex, y0 = 0) {
    const topH = y0 + h;
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.72, metalness: 0.35 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    body.position.set(cx, y0 + h / 2, cz);
    body.castShadow = body.receiveShadow = true;
    scene.add(body);

    const trimMat = new THREE.MeshStandardMaterial({ color: trimColorHex, roughness: 0.55, metalness: 0.45 });
    for (const yy of [y0 + 0.1, topH - 0.1]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.2, d + 0.2), trimMat);
        bar.position.set(cx, yy, cz);
        scene.add(bar);
    }

    const longerIsW = w >= d;
    const longLen = longerIsW ? w : d;
    const shortLen = longerIsW ? d : w;
    const stripeCount = Math.max(3, Math.round(longLen / 1.6));
    const stripeGap = longLen / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
        const off = -longLen / 2 + (i + 0.5) * stripeGap;
        for (const side of [-1, 1]) {
            const sMesh = new THREE.Mesh(
                longerIsW
                    ? new THREE.BoxGeometry(stripeGap * 0.32, h * 0.78, 0.08)
                    : new THREE.BoxGeometry(0.08, h * 0.78, stripeGap * 0.32),
                trimMat
            );
            if (longerIsW) sMesh.position.set(cx + off, y0 + h / 2, cz + side * (shortLen / 2 + 0.02));
            else           sMesh.position.set(cx + side * (shortLen / 2 + 0.02), y0 + h / 2, cz + off);
            scene.add(sMesh);
        }
    }

    platforms.push({ x: cx, z: cz, w, d, h: topH, y0 });
}

/* =========================================================
   可進入的「一樓＋二樓」雙層戰術建築產生器
   ========================================================= */
function buildTwoStoryHouse(cx, cz, wallColorHex, trimColorHex, rampDir = 1) {
    const W = 14;
    const D = 14;
    const H1 = 4.0; // 二樓地板高度
    const H2 = 3.6; // 二樓天花板／屋頂高度 (總高 7.6)
    const wallMat = new THREE.MeshStandardMaterial({ color: wallColorHex, roughness: 0.68, metalness: 0.18 });
    const trimMat = new THREE.MeshStandardMaterial({ color: trimColorHex, roughness: 0.45 });

    const minX = cx - W / 2, maxX = cx + W / 2;
    const minZ = cz - D / 2, maxZ = cz + D / 2;

    // 1. 室內斜坡樓梯（沿北側內牆 z = minZ + 2.0，寬 3.4m，從 0 升至 4.0）
    const stairZ = minZ + 2.0;
    const stairW = 3.4;
    const rampCenterX = cx - rampDir * 0.5;
    addRamp(rampCenterX, stairZ, 8.0, stairW, 0, H1, 'x', rampDir, trimColorHex);

    // 2. 二樓樓板（避開樓梯上升通道，分為南側主樓板＋樓梯頂端平台）
    const mainSlabD = D - 3.7;
    addPlatform(cx, minZ + 3.7 + mainSlabD / 2, W, mainSlabD, H1, houseFloorTex, trimColorHex, H1 - 0.35);

    const landingX = rampDir === 1 ? (maxX - 1.5) : (minX + 1.5);
    addPlatform(landingX, stairZ, 3.0, stairW, H1, houseFloorTex, trimColorHex, H1 - 0.35);

    // 3. 屋頂樓板（玩家亦可從外側高台跳上屋頂）
    addPlatform(cx, cz, W + 0.8, D + 0.8, H1 + H2, blockTexNeutral, trimColorHex, H1 + H2 - 0.35);

    // 輔助函式：建立帶「大門開口」的牆面
    function addWallWithDoor(x1, z1, x2, z2, y0, h, doorRatio = 0.5) {
        const dx = x2 - x1, dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        const doorW = 3.8;
        const sideLen = (len - doorW) * 0.5;
        const ux = dx / len, uz = dz / len;
        addWallSegment(x1, z1, x1 + ux * sideLen, z1 + uz * sideLen, h, 0.55, wallMat, y0);
        addWallSegment(x2 - ux * sideLen, z2 - uz * sideLen, x2, z2, h, 0.55, wallMat, y0);
        addWallSegment(x1 + ux * sideLen, z1 + uz * sideLen, x2 - ux * sideLen, z2 - uz * sideLen, h - 2.85, 0.55, trimMat, y0 + 2.85);
    }

    // 輔助函式：建立帶「射擊窗戶」的牆面
    function addWallWithWindow(x1, z1, x2, z2, y0, h) {
        const dx = x2 - x1, dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        const winW = Math.min(5.2, len * 0.46);
        const sideLen = (len - winW) * 0.5;
        const ux = dx / len, uz = dz / len;
        addWallSegment(x1, z1, x1 + ux * sideLen, z1 + uz * sideLen, h, 0.55, wallMat, y0);
        addWallSegment(x2 - ux * sideLen, z2 - uz * sideLen, x2, z2, h, 0.55, wallMat, y0);
        addWallSegment(x1 + ux * sideLen, z1 + uz * sideLen, x2 - ux * sideLen, z2 - uz * sideLen, 1.15, 0.55, trimMat, y0);
        addWallSegment(x1 + ux * sideLen, z1 + uz * sideLen, x2 - ux * sideLen, z2 - uz * sideLen, h - 2.6, 0.55, wallMat, y0 + 2.6);
    }

    // 4. 一樓四面牆體
    addWallWithDoor(minX, maxZ, maxX, maxZ, 0, H1);
    addWallWithDoor(minX, minZ, minX, maxZ, 0, H1);
    addWallWithDoor(maxX, minZ, maxX, maxZ, 0, H1);
    addWallWithWindow(minX, minZ, maxX, minZ, 0, H1);

    // 一樓室內半高掩體柱
    addContainer(cx, cz + 1.5, 2.6, 1.4, 1.35, containerTexYellow, 0x854d0e, 0);

    // 5. 二樓四面牆體
    addWallWithWindow(minX, maxZ, maxX, maxZ, H1, H2);
    addWallWithWindow(minX, minZ, maxX, minZ, H1, H2);
    addWallWithWindow(minX, minZ, minX, maxZ, H1, H2);
    addWallWithWindow(maxX, minZ, maxX, maxZ, H1, H2);

    // 二樓室內戰術矮掩體
    addContainer(cx, cz + 2.0, 2.8, 1.2, 1.15, containerTexOrange, 0x9a3412, H1);
}

/* =========================================================
   建立整個高密度據點戰場（中央據點 ＋ 6 棟雙層樓房 ＋ 密集街區掩體）
   ========================================================= */
addPlatform(0, 0, 26, 26, 1.8, blockTexNeutral, 0xfacc15);

addRamp(-17, 0, 8, 8, 0, 1.8, 'x',  1, 0x38bdf8);
addRamp( 17, 0, 8, 8, 0, 1.8, 'x', -1, 0xfb7185);
addRamp(0, -17, 8, 8, 0, 1.8, 'z',  1, 0xfacc15);
addRamp(0,  17, 8, 8, 0, 1.8, 'z', -1, 0xfacc15);

addContainer(-9.5, -9.5, 3.2, 3.2, 1.35, containerTexBlue,   0x1d4ed8, 1.8);
addContainer( 9.5, -9.5, 3.2, 3.2, 1.35, containerTexRed,    0xb91c1c, 1.8);
addContainer(-9.5,  9.5, 3.2, 3.2, 1.35, containerTexBlue,   0x1d4ed8, 1.8);
addContainer( 9.5,  9.5, 3.2, 3.2, 1.35, containerTexRed,    0xb91c1c, 1.8);

buildTwoStoryHouse(-36, -24, 0x334155, 0x38bdf8,  1);
buildTwoStoryHouse(-36,  24, 0x334155, 0x38bdf8,  1);

buildTwoStoryHouse( 36, -24, 0x3f3338, 0xfb7185, -1);
buildTwoStoryHouse( 36,  24, 0x3f3338, 0xfb7185, -1);

buildTwoStoryHouse(0, -38, 0x3b4252, 0xfacc15,  1);
buildTwoStoryHouse(0,  38, 0x3b4252, 0xfacc15, -1);

const wallMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7, metalness: 0.25 });

addContainer(-22, -13, 4.5, 2.8, 2.2, containerTexBlue,   0x1d4ed8);
addContainer(-22,  13, 4.5, 2.8, 2.2, containerTexBlue,   0x1d4ed8);
addContainer( 22, -13, 4.5, 2.8, 2.2, containerTexRed,    0xb91c1c);
addContainer( 22,  13, 4.5, 2.8, 2.2, containerTexRed,    0xb91c1c);

addContainer(-15, -24, 3.5, 3.5, 1.6, containerTexOrange, 0x9a3412);
addContainer( 15, -24, 3.5, 3.5, 1.6, containerTexYellow, 0x854d0e);
addContainer(-15,  24, 3.5, 3.5, 1.6, containerTexGreen,  0x166534);
addContainer( 15,  24, 3.5, 3.5, 1.6, containerTexOrange, 0x9a3412);

addContainer(-54, -14, 4.0, 9.0, 3.0, containerTexBlue,   0x1d4ed8);
addContainer(-54, -14, 3.6, 5.0, 2.0, containerTexYellow, 0x854d0e, 3.0);
addContainer(-54,  14, 4.0, 9.0, 3.0, containerTexBlue,   0x1d4ed8);
addContainer(-54,  14, 3.6, 5.0, 2.0, containerTexGreen,  0x166534, 3.0);
addContainer(-46,   0, 3.2, 7.0, 1.5, containerTexBlue,   0x1d4ed8);

addContainer( 54, -14, 4.0, 9.0, 3.0, containerTexRed,    0xb91c1c);
addContainer( 54, -14, 3.6, 5.0, 2.0, containerTexYellow, 0x854d0e, 3.0);
addContainer( 54,  14, 4.0, 9.0, 3.0, containerTexRed,    0xb91c1c);
addContainer( 54,  14, 3.6, 5.0, 2.0, containerTexOrange, 0x9a3412, 3.0);
addContainer( 46,   0, 3.2, 7.0, 1.5, containerTexRed,    0xb91c1c);

addPlatform(-64, -46, 12, 10, 4.2, blockTexBlue, 0x93c5fd);
addRamp(-54, -46, 8, 5, 0, 4.2, 'x', -1, 0x38bdf8);
addContainer(-66, -46, 3.5, 3.5, 1.4, containerTexYellow, 0x854d0e, 4.2);

addPlatform( 64,  46, 12, 10, 4.2, blockTexRed, 0xfca5a5);
addRamp( 54,  46, 8, 5, 0, 4.2, 'x',  1, 0xfb7185);
addContainer( 66,  46, 3.5, 3.5, 1.4, containerTexYellow, 0x854d0e, 4.2);

addContainer(-62,  46, 10, 3.5, 3.2, containerTexGreen,  0x166534);
addContainer(-62,  46,  6, 3.2, 2.0, containerTexBlue,   0x1d4ed8, 3.2);
addContainer( 62, -46, 10, 3.5, 3.2, containerTexOrange, 0x9a3412);
addContainer( 62, -46,  6, 3.2, 2.0, containerTexRed,    0xb91c1c, 3.2);

addWallSegment(-24, -50, -14, -50, 3.6, 0.6, wallMat);
addWallSegment( 14, -50,  24, -50, 3.6, 0.6, wallMat);
addWallSegment(-24,  50, -14,  50, 3.6, 0.6, wallMat);
addWallSegment( 14,  50,  24,  50, 3.6, 0.6, wallMat);

addContainer(-20, -44, 4, 3, 1.5, containerTexBlue,   0x1d4ed8);
addContainer( 20, -44, 4, 3, 1.5, containerTexRed,    0xb91c1c);
addContainer(-20,  44, 4, 3, 1.5, containerTexGreen,  0x166534);
addContainer( 20,  44, 4, 3, 1.5, containerTexOrange, 0x9a3412);

/* =========================================================
   分層地面高度計算（支援一樓、斜坡、二樓、屋頂）
   ========================================================= */
function evalRampHeightAt(rp, x, z) {
    const rise = rp.topH - rp.baseH;
    if (rp.axis === 'x') {
        const norm = rp.dir === 1
            ? (x - (rp.x - rp.w / 2)) / rp.w
            : ((rp.x + rp.w / 2) - x) / rp.w;
        return rp.baseH + Math.max(0, Math.min(1, norm)) * rise;
    } else {
        const norm = rp.dir === 1
            ? (z - (rp.z - rp.d / 2)) / rp.d
            : ((rp.z + rp.d / 2) - z) / rp.d;
        return rp.baseH + Math.max(0, Math.min(1, norm)) * rise;
    }
}

function getGroundHeightAt(x, z, refY = 0) {
    const candidates = [0];

    for (const pf of platforms) {
        if (Math.abs(x - pf.x) <= pf.w / 2 && Math.abs(z - pf.z) <= pf.d / 2) {
            candidates.push(pf.h);
        }
    }

    for (const rp of ramps) {
        if (Math.abs(x - rp.x) <= rp.w / 2 && Math.abs(z - rp.z) <= rp.d / 2) {
            const rh = evalRampHeightAt(rp, x, z);
            if (Math.abs(rh - refY) <= 1.35) return rh;
            candidates.push(rh);
        }
    }

    let bestY = candidates[0];
    let bestDiff = Math.abs(bestY - refY);
    for (let i = 1; i < candidates.length; i++) {
        const h = candidates[i];
        if (h - refY > 1.35) continue;
        const diff = Math.abs(h - refY);
        if (diff < bestDiff) {
            bestDiff = diff;
            bestY = h;
        }
    }
    return bestY;
}

/* =========================================================
   武器設定
   ========================================================= */
const WEAPONS = {
    rifle:  { name: '突擊步槍', slot: '1', damage: 12, bulletSpeed: 1.45, cooldownMs: 135, auto: true,  recoilKick: 0.11, hasScope: false },
    sniper: { name: '狙擊步槍', slot: '2', damage: 85, bulletSpeed: 2.45, cooldownMs: 650, auto: false, recoilKick: 0.25, hasScope: true  },
    pistol: { name: '小手槍',   slot: '3', damage: 22, bulletSpeed: 1.65, cooldownMs: 175, auto: false, recoilKick: 0.08, hasScope: false }
};
const AMMO_CFG = {
    rifle:  { mag: 30, reloadMs: 1450 },
    sniper: { mag: 5,  reloadMs: 1950 },
    pistol: { mag: 15, reloadMs: 1000 }
};
const SNIPER_SCOPE = { label: '3x', fov: 30, sensScale: 0.45 };
const DEFAULT_CAMERA = { label: '無', fov: 75, sensScale: 1.0 };

/* =========================================================
   第一人稱武器模型
   ========================================================= */
const weaponGroup = new THREE.Group();
const bodyMat   = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.22 });
const metalMat  = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.88, roughness: 0.18 });
const myCustomTrimMat = new THREE.MeshBasicMaterial({ color: myColorCfg.trim });

const rifleGroup = new THREE.Group();
const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.15, 0.62), bodyMat);
receiver.position.set(0.32, -0.25, -0.52);
rifleGroup.add(receiver);
const accentStrip = new THREE.Mesh(new THREE.BoxGeometry(0.136, 0.024, 0.44), myCustomTrimMat);
accentStrip.position.set(0.32, -0.25, -0.52);
rifleGroup.add(accentStrip);
const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.36), metalMat);
handguard.position.set(0.32, -0.24, -0.96);
rifleGroup.add(handguard);
const barrelMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.25, 10), metalMat);
barrelMesh.rotation.x = Math.PI / 2;
barrelMesh.position.set(0.32, -0.24, -1.22);
rifleGroup.add(barrelMesh);
const holoMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.14), myCustomTrimMat);
holoMesh.position.set(0.32, -0.14, -0.45);
rifleGroup.add(holoMesh);
weaponGroup.add(rifleGroup);

const sniperGroup = new THREE.Group();
const sniperBody = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.85), bodyMat);
sniperBody.position.set(0.33, -0.26, -0.58);
sniperGroup.add(sniperBody);
const sniperStrip = new THREE.Mesh(new THREE.BoxGeometry(0.126, 0.024, 0.64), myCustomTrimMat);
sniperStrip.position.set(0.33, -0.26, -0.58);
sniperGroup.add(sniperStrip);
const sniperBarrelMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.03, 0.65, 12), metalMat);
sniperBarrelMesh.rotation.x = Math.PI / 2;
sniperBarrelMesh.position.set(0.33, -0.23, -1.28);
sniperGroup.add(sniperBarrelMesh);
const scopeTubeMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.36, 12), bodyMat);
scopeTubeMesh.rotation.x = Math.PI / 2;
scopeTubeMesh.position.set(0.33, -0.12, -0.55);
sniperGroup.add(scopeTubeMesh);
const scopeLensMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 12), myCustomTrimMat);
scopeLensMesh.rotation.x = Math.PI / 2;
scopeLensMesh.position.set(0.33, -0.12, -0.735);
sniperGroup.add(scopeLensMesh);
sniperGroup.visible = false;
weaponGroup.add(sniperGroup);

const pistolGroup = new THREE.Group();
const pistolSlide = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.1, 0.34), metalMat);
pistolSlide.position.set(0.32, -0.22, -0.52);
pistolGroup.add(pistolSlide);
const pistolStrip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.018, 0.24), myCustomTrimMat);
pistolStrip.position.set(0.32, -0.22, -0.52);
pistolGroup.add(pistolStrip);
const pistolGrip = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.16, 0.1), bodyMat);
pistolGrip.position.set(0.32, -0.32, -0.4);
pistolGrip.rotation.x = 0.25;
pistolGroup.add(pistolGrip);
pistolGroup.visible = false;
weaponGroup.add(pistolGroup);

const muzzleFlash = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.92 })
);
muzzleFlash.position.set(0.32, -0.24, -1.45);
muzzleFlash.visible = false;
weaponGroup.add(muzzleFlash);

camera.add(weaponGroup);
scene.add(camera);

/* =========================================================
   角色模型 + 陣營／友軍識別名牌產生器
   ========================================================= */
function drawNameplateCanvas(canvas, name, hp, colorId, team = 'red') {
    const pal = AVATAR_COLORS[colorId] || AVATAR_COLORS.rose;
    const isAlly = team === myTeam;
    const borderHex = team === 'blue' ? '#38bdf8' : '#fb7185';
    const trimHex = '#' + pal.trim.toString(16).padStart(6, '0');
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = isAlly ? 'rgba(12, 34, 58, 0.88)' : 'rgba(35, 12, 22, 0.88)';
    ctx.beginPath();
    ctx.roundRect(12, 8, w - 24, h - 16, 18);
    ctx.fill();

    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(12, 8, w - 24, h - 16, 18);
    ctx.stroke();

    const prefix = isAlly ? '[友軍] ' : '[敵軍] ';
    ctx.fillStyle = isAlly ? '#7dd3fc' : '#fda4af';
    ctx.font = 'bold 26px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(prefix + (name || '戰士'), w / 2, 36);

    const barX = 44, barY = 58, barW = w - 88, barH = 10;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.9)';
    ctx.fillRect(barX, barY, barW, barH);
    const ratio = Math.max(0, Math.min(1, (hp ?? 100) / 100));
    ctx.fillStyle = isAlly ? '#4ade80' : (ratio > 0.35 ? trimHex : '#f43f5e');
    ctx.fillRect(barX, barY, barW * ratio, barH);
}

function createCharacterMesh(colorId = 'rose', name = '對手', team = 'red') {
    const pal = AVATAR_COLORS[colorId] || AVATAR_COLORS.rose;
    const group = new THREE.Group();
    const armorMat = new THREE.MeshStandardMaterial({ color: pal.armor, roughness: 0.3, metalness: 0.5 });
    const trimMat  = new THREE.MeshBasicMaterial({ color: pal.trim });
    const teamRingColor = team === 'blue' ? 0x38bdf8 : 0xf43f5e;

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 1.02, 1.8, 22), armorMat);
    torso.position.y = 0.95; torso.castShadow = true; group.add(torso);
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 0.2), trimMat);
    core.position.set(0, 1.1, -0.92); group.add(core);
    for (const side of [-1, 1]) {
        const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.72), armorMat);
        pauldron.position.set(side * 1.06, 1.65, 0);
        pauldron.rotation.z = -side * 0.25;
        group.add(pauldron);
    }
    const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.62, 22, 22),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
    );
    head.position.y = 2.25; head.castShadow = true; group.add(head);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.24, 0.46), trimMat);
    visor.position.set(0, 2.28, 0.44); group.add(visor);
    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 1.25), bodyMat);
    gun.position.set(0.62, 1.45, 0.72); group.add(gun);

    const feetRing = new THREE.Mesh(
        new THREE.RingGeometry(0.95, 1.18, 28),
        new THREE.MeshBasicMaterial({ color: teamRingColor, side: THREE.DoubleSide })
    );
    feetRing.rotation.x = -Math.PI / 2;
    feetRing.position.y = 0.05;
    group.add(feetRing);

    const plateCanvas = document.createElement('canvas');
    plateCanvas.width = 380;
    plateCanvas.height = 84;
    drawNameplateCanvas(plateCanvas, name, 100, colorId, team);
    const plateTex = new THREE.CanvasTexture(plateCanvas);
    const plateMat = new THREE.SpriteMaterial({ map: plateTex, transparent: true, depthTest: false });
    const plateSprite = new THREE.Sprite(plateMat);
    plateSprite.position.set(0, 3.45, 0);
    plateSprite.scale.set(2.9, 0.66, 1);
    group.add(plateSprite);

    group.userData = {
        armorMat, trimMat, colorId, team,
        name, hp: 100,
        plateCanvas, plateTex, plateSprite
    };
    scene.add(group);
    return group;
}

function updateCharacterAppearance(mesh, colorId, name, hp, team) {
    if (!mesh || !mesh.userData) return;
    const ud = mesh.userData;
    const nextColor = colorId || ud.colorId;
    const nextName  = name || ud.name;
    const nextHp    = typeof hp === 'number' ? hp : ud.hp;
    const nextTeam  = team || ud.team;

    if (ud.colorId !== nextColor) {
        const pal = AVATAR_COLORS[nextColor] || AVATAR_COLORS.rose;
        ud.armorMat.color.setHex(pal.armor);
        ud.trimMat.color.setHex(pal.trim);
    }

    if (ud.colorId !== nextColor || ud.name !== nextName || ud.hp !== nextHp || ud.team !== nextTeam) {
        ud.colorId = nextColor;
        ud.name = nextName;
        ud.hp = nextHp;
        ud.team = nextTeam;
        drawNameplateCanvas(ud.plateCanvas, nextName, nextHp, nextColor, nextTeam);
        ud.plateTex.needsUpdate = true;
    }
}

/* =========================================================
   陣營出生點（藍隊西側基地 / 紅隊東側基地）
   ========================================================= */
const BLUE_SPAWNS = [
    { x: -68, z: -26 }, { x: -68, z: 0 }, { x: -68, z: 26 },
    { x: -58, z: -34 }, { x: -58, z: 34 }
];
const RED_SPAWNS = [
    { x: 68, z: -26 }, { x: 68, z: 0 }, { x: 68, z: 26 },
    { x: 58, z: -34 }, { x: 58, z: 34 }
];

function getTeamSpawnPoint(team) {
    const list = team === 'red' ? RED_SPAWNS : BLUE_SPAWNS;
    return list[Math.floor(Math.random() * list.length)];
}

/* =========================================================
   移動與滑行跳躍（Slide-Jump）物理參數
   ========================================================= */
const PLAYER_RADIUS     = 0.72;
const WALK_SPEED        = 0.165;
const CROUCH_SPEED      = 0.095;
const SPRINT_SPEED      = 0.235;
const SCOPED_SPEED_MULT = 0.65;

const slide = {
    active: false,
    frames: 0,
    maxFrames: 24,
    cooldownUntil: 0,
    cooldownMs: 750,
    dirX: 0,
    dirZ: 0,
    speed: 0.34,
    eyeHeight: 0.85
};

let chSpread = 7;

const initSp = getTeamSpawnPoint(myTeam);
const me = {
    x: initSp.x, y: 0, z: initSp.z, vy: 0, onGround: true,
    airBoostVx: 0, airBoostVz: 0,
    yaw: myTeam === 'blue' ? -Math.PI / 2 : Math.PI / 2,
    pitch: 0,
    hp: 100, score: 0, recoil: 0, walkBob: 0, flashTimer: 0,
    weaponKey: 'rifle', isScoped: false, lastShotAt: 0,
    mouseDown: false, isCrouching: false, eyeHeight: STAND_EYE_HEIGHT,
    shake: 0, streak: 0, colorId: myColorId, name: myPlayerName, team: myTeam,
    ammo: {
        rifle:  { mag: 30, reserve: 150 },
        sniper: { mag: 5,  reserve: 30  },
        pistol: { mag: 15, reserve: 75  }
    },
    reloading: false, reloadEndAt: 0
};
me.y = getGroundHeightAt(me.x, me.z, 0);

/* =========================================================
   據點爭奪戰局狀態（Domination State）
   ========================================================= */
const dom = {
    blueScore: 0,
    redScore: 0,
    capProgress: 0,
    owner: 'neutral',
    status: 'neutral',
    matchOver: false,
    winner: null
};

const remotePlayers = new Map();
const aiBots = [];

function getOrCreateRemotePlayer(id, colorId = 'rose', name = '對手', team = 'red') {
    if (remotePlayers.has(id)) {
        const existing = remotePlayers.get(id);
        if (name) existing.name = name;
        if (colorId) existing.colorId = colorId;
        if (team) existing.team = team;
        updateCharacterAppearance(existing.mesh, existing.colorId, existing.name, existing.hp, existing.team);
        return existing;
    }
    const p = {
        id,
        name: name || '對手',
        colorId: colorId || 'rose',
        team: team || 'red',
        x: 68, y: 0, z: 0,
        yaw: Math.PI / 2,
        hp: 100,
        score: 0,
        isCrouching: false,
        isSliding: false,
        lastSeenAt: performance.now(),
        mesh: createCharacterMesh(colorId || 'rose', name || '對手', team || 'red')
    };
    remotePlayers.set(id, p);
    updateHUD();
    return p;
}

function removeRemotePlayer(id) {
    const p = remotePlayers.get(id);
    if (!p) return;
    scene.remove(p.mesh);
    remotePlayers.delete(id);
    updateHUD();
}

/* =========================================================
   UI 元素
   ========================================================= */
const lockToast         = document.getElementById('lock-toast');
const crosshair         = document.getElementById('crosshair');
const killBanner        = document.getElementById('kill-banner');
const damageFlashEl     = document.getElementById('damage-flash');
const healFlashEl       = document.getElementById('heal-flash');
const lowHpVignette     = document.getElementById('low-hp-vignette');
const leaveBtn          = document.getElementById('leave-btn');
const topRightEl        = document.getElementById('top-right');
const roomPlayersEl     = document.getElementById('room-players-text');
const myTeamBadgeEl     = document.getElementById('my-team-badge');

const blueDomBarEl      = document.getElementById('blue-dom-bar');
const blueDomScoreEl    = document.getElementById('blue-dom-score');
const redDomBarEl       = document.getElementById('red-dom-bar');
const redDomScoreEl     = document.getElementById('red-dom-score');
const pointBadgeEl      = document.getElementById('point-state-badge');
const capProgressBarEl  = document.getElementById('cap-progress-bar');

const matchOverOverlay  = document.getElementById('match-over-overlay');
const matchResultTag    = document.getElementById('match-result-tag');
const matchResultTitle  = document.getElementById('match-result-title');
const matchResultSum    = document.getElementById('match-result-summary');
const rematchBtn        = document.getElementById('rematch-btn');
const homeBtn           = document.getElementById('home-btn');

myTeamBadgeEl.textContent = myTeam === 'blue' ? '💙 藍隊' : '❤️ 紅隊';
myTeamBadgeEl.className = 'team-pill ' + myTeam;

const weaponHud = document.createElement('div');
weaponHud.id = 'weapon-hud';
weaponHud.style.cssText = [
    'position:fixed', 'right:20px', 'bottom:22px', 'z-index:16',
    'padding:10px 16px', 'border-radius:12px',
    'background:rgba(15,23,42,0.82)', 'backdrop-filter:blur(10px)',
    'border:1px solid rgba(148,163,184,0.28)', 'color:#f8fafc',
    'font-size:13px', 'font-weight:700', 'pointer-events:none', 'line-height:1.5'
].join(';');
document.body.appendChild(weaponHud);

const scopeOverlay = document.createElement('div');
scopeOverlay.style.cssText = [
    'position:fixed', 'inset:0', 'z-index:11',
    'pointer-events:none', 'display:none',
    'background:radial-gradient(circle at center, transparent 155px, #000000 156.5px, #000000 100%)'
].join(';');

const scopeCircleBorder = document.createElement('div');
scopeCircleBorder.style.cssText = [
    'position:absolute', 'top:50%', 'left:50%',
    'width:312px', 'height:312px',
    'transform:translate(-50%,-50%)',
    'border-radius:50%',
    'border:2px solid rgba(248,250,252,0.85)',
    'box-shadow:inset 0 0 18px rgba(0,0,0,0.45)'
].join(';');

const scopeLineH = document.createElement('div');
scopeLineH.style.cssText = [
    'position:absolute', 'top:50%', 'left:calc(50% - 156px)',
    'width:312px', 'height:1px',
    'background:rgba(248,250,252,0.45)'
].join(';');

const scopeLineV = document.createElement('div');
scopeLineV.style.cssText = [
    'position:absolute', 'top:calc(50% - 156px)', 'left:50%',
    'width:1px', 'height:312px',
    'background:rgba(248,250,252,0.45)'
].join(';');

scopeOverlay.appendChild(scopeCircleBorder);
scopeOverlay.appendChild(scopeLineH);
scopeOverlay.appendChild(scopeLineV);
document.body.appendChild(scopeOverlay);

function returnToLobbyOrHome() {
    try {
        for (const c of hostConns.values()) c.close();
        if (clientConn) clientConn.close();
        if (peer && !peer.destroyed) peer.destroy();
    } catch (e) {}
    if (gameMode !== 'bot' && myRoomId) {
        const params = new URLSearchParams();
        params.set('mode', gameMode);
        params.set('room', myRoomId);
        params.set('color', myColorId);
        params.set('name', myPlayerName);
        location.href = `setup.html?${params.toString()}`;
    } else {
        location.href = 'index.html';
    }
}

leaveBtn.addEventListener('click', returnToLobbyOrHome);
rematchBtn.addEventListener('click', () => {
    if (gameMode === 'bot') location.reload();
    else returnToLobbyOrHome();
});
homeBtn.addEventListener('click', () => { location.href = 'index.html'; });

function setConnectionStatus(text, color) {
    const el = document.getElementById('connection-status');
    if (!el) return;
    el.innerText = text;
    el.style.color = color || '#facc15';
}

/* =========================================================
   武器 / 狙擊 3 倍鏡控制
   ========================================================= */
const WEAPON_ORDER = ['rifle', 'sniper', 'pistol'];

function getActiveScopeCfg() {
    if (me.weaponKey === 'sniper' && me.isScoped) return SNIPER_SCOPE;
    return DEFAULT_CAMERA;
}

let lastHudHtml = '';
function updateWeaponHud() {
    const w = WEAPONS[me.weaponKey];
    const scopeCfg = getActiveScopeCfg();
    const ammo = me.ammo[me.weaponKey];
    const fireMode = w.auto ? '全自動' : '單發';
    const isAirBoosting = !me.onGround && (Math.hypot(me.airBoostVx, me.airBoostVz) > 0.05);
    const stance = isAirBoosting ? '⚡ 滑行跳躍' : (slide.active ? '💨 滑行中' : (me.isCrouching ? '蹲伏' : '站立'));
    const zoomText = w.hasScope ? `倍鏡：${scopeCfg.label}` : '無倍鏡';
    let ammoText;
    if (me.reloading) {
        ammoText = '<span style="color:#facc15">換彈中…</span>';
    } else if (ammo.mag === 0) {
        ammoText = '<span style="color:#f43f5e">彈匣空！按 R</span>';
    } else {
        ammoText = `<span style="color:#f8fafc">${ammo.mag}</span><span style="color:#64748b">/${ammo.reserve}</span>`;
    }
    const html = `[${w.slot}] ${w.name}（${fireMode}·${w.damage}傷）<br>彈藥：${ammoText} ｜ ${zoomText} ｜ ${stance}`;
    if (html !== lastHudHtml) {
        weaponHud.innerHTML = html;
        lastHudHtml = html;
    }
}

function syncWeaponAndZoomUI() {
    const w = WEAPONS[me.weaponKey];
    if (!w.hasScope) me.isScoped = false;

    const scopeCfg = getActiveScopeCfg();
    rifleGroup.visible  = me.weaponKey === 'rifle';
    sniperGroup.visible = me.weaponKey === 'sniper';
    pistolGroup.visible = me.weaponKey === 'pistol';

    if (me.weaponKey === 'sniper') muzzleFlash.position.z = -1.64;
    else if (me.weaponKey === 'pistol') muzzleFlash.position.z = -0.78;
    else muzzleFlash.position.z = -1.38;

    camera.fov = scopeCfg.fov;
    camera.updateProjectionMatrix();
    weaponGroup.visible = !me.isScoped;
    scopeOverlay.style.display = me.isScoped ? 'block' : 'none';
    updateWeaponHud();
}

function selectWeapon(key) {
    if (!WEAPONS[key] || me.weaponKey === key) return;
    me.weaponKey = key;
    me.isScoped = false;
    if (me.reloading) me.reloading = false;
    syncWeaponAndZoomUI();
}

function toggleSniperScope() {
    if (!WEAPONS[me.weaponKey].hasScope) return;
    me.isScoped = !me.isScoped;
    syncWeaponAndZoomUI();
}

syncWeaponAndZoomUI();

/* =========================================================
   相機 / 玩家姿勢
   ========================================================= */
function getEyeY() {
    const bob = (me.onGround && !slide.active)
        ? Math.sin(me.walkBob) * (me.isCrouching ? 0.03 : 0.065)
        : 0;
    return me.y + me.eyeHeight + bob;
}

function applyPlayerToCamera() {
    const targetEye = slide.active
        ? slide.eyeHeight
        : (me.isCrouching ? CROUCH_EYE_HEIGHT : STAND_EYE_HEIGHT);
    me.eyeHeight += (targetEye - me.eyeHeight) * 0.28;
    camera.position.set(me.x, getEyeY(), me.z);
    if (me.shake > 0.001) {
        camera.position.x += (Math.random() - 0.5) * me.shake;
        camera.position.y += (Math.random() - 0.5) * me.shake;
        camera.position.z += (Math.random() - 0.5) * me.shake;
        me.shake *= 0.82;
    }
    camera.rotation.y = me.yaw;
    camera.rotation.x = me.pitch;
    weaponGroup.position.z = me.recoil;
    weaponGroup.position.x = Math.cos(me.walkBob * 0.5) * 0.025;
    me.recoil = Math.max(0, me.recoil - 0.028);
    if (me.flashTimer > 0) {
        me.flashTimer -= 1;
        muzzleFlash.visible = weaponGroup.visible;
        muzzleFlash.rotation.z += 0.7;
    } else {
        muzzleFlash.visible = false;
    }
}
applyPlayerToCamera();

/* =========================================================
   UI 回饋
   ========================================================= */
function triggerHitCrosshair(isHeadshot = false) {
    crosshair.classList.remove('hit', 'headshot');
    crosshair.classList.add(isHeadshot ? 'headshot' : 'hit');
    clearTimeout(crosshair._t);
    crosshair._t = setTimeout(() => {
        crosshair.classList.remove('hit', 'headshot');
    }, isHeadshot ? 220 : 140);
}

function getStreakText(streak, healed, victimName = '對手') {
    const healTag = healed > 0 ? `（+${healed} HP）` : '（HP 已滿）';
    if (streak >= 5) return `💫 超神 ${streak} 連殺！淘汰 ${victimName}${healTag}`;
    if (streak >= 4) return `💥 四連殺！淘汰 ${victimName}${healTag}`;
    if (streak >= 3) return `⚡ 三連殺！淘汰 ${victimName}${healTag}`;
    if (streak >= 2) return `✨ 雙殺！淘汰 ${victimName}${healTag}`;
    return `淘汰 ${victimName}！${healTag}`;
}

function showKillBanner(streak, healed = 0, victimName = '對手') {
    killBanner.textContent = getStreakText(streak || 1, healed, victimName);
    killBanner.classList.add('show');
    clearTimeout(killBanner._t);
    killBanner._t = setTimeout(() => killBanner.classList.remove('show'), 1800);
}

function flashDamage() {
    damageFlashEl.style.transition = 'none';
    damageFlashEl.style.opacity = '0.9';
    requestAnimationFrame(() => {
        damageFlashEl.style.transition = 'opacity 0.5s ease';
        damageFlashEl.style.opacity = '0';
    });
}

function flashHeal() {
    healFlashEl.style.transition = 'none';
    healFlashEl.style.opacity = '0.85';
    requestAnimationFrame(() => {
        healFlashEl.style.transition = 'opacity 0.6s ease';
        healFlashEl.style.opacity = '0';
    });
}

function showDamageNumber(worldPos, dmg, isKill, isHeadshot = false) {
    const v = worldPos.clone().project(camera);
    if (v.z > 1) return;
    const x = (v.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-v.y * 0.5 + 0.5) * window.innerHeight;
    const el = document.createElement('div');
    el.className = 'damage-number' + (isKill ? ' kill' : (isHeadshot ? ' headshot' : ''));
    if (isKill) {
        el.textContent = isHeadshot ? '爆頭擊殺！' : '擊殺！';
    } else {
        el.textContent = isHeadshot ? `爆頭 -${dmg}` : `-${dmg}`;
    }
    el.style.left = x + 'px';
    el.style.top  = y + 'px';
    el.style.transform = 'translate(-50%, -50%)';
    document.body.appendChild(el);
    requestAnimationFrame(() => {
        el.style.transform = 'translate(-50%, -180%) scale(1.18)';
        el.style.opacity = '0';
    });
    setTimeout(() => el.remove(), 900);
}

function onScoredKill(targetPos, victimName = '對手') {
    me.score += 1;
    me.streak += 1;
    const beforeHp = me.hp;
    me.hp = Math.min(100, me.hp + KILL_HEAL_AMOUNT);
    const healed = me.hp - beforeHp;

    if (targetPos) {
        spawnExplosion(targetPos.x, targetPos.y + 1.5, targetPos.z, 0xfb7185, 28);
    }
    if (healed > 0) flashHeal();
    triggerHitCrosshair(true);
    showKillBanner(me.streak, healed, victimName);
    sfxKill();
    updateHUD();
}

/* =========================================================
   子彈 / 粒子
   ========================================================= */
const bullets = [];
const bulletGeo       = new THREE.SphereGeometry(0.18, 8, 8);
const sniperBulletGeo = new THREE.SphereGeometry(0.22, 10, 10);
const myBulletMat     = new THREE.MeshBasicMaterial({ color: myColorCfg.trim });
const sniperBulletMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
const blueBulletMat   = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
const redBulletMat    = new THREE.MeshBasicMaterial({ color: 0xfb7185 });

const particles = [];
const particleGeo = new THREE.BoxGeometry(0.25, 0.25, 0.25);
function spawnExplosion(x, y, z, colorHex, count = 16) {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(particleGeo, mat);
        m.position.set(x, y, z);
        scene.add(m);
        particles.push({
            mesh: m,
            vx: (Math.random() - 0.5) * 0.45,
            vy: Math.random() * 0.35 + 0.06,
            vz: (Math.random() - 0.5) * 0.45,
            life: 24
        });
    }
}

function getAimDirection(yaw, pitch) {
    return new THREE.Vector3(
        -Math.sin(yaw) * Math.cos(pitch),
        Math.sin(pitch),
        -Math.cos(yaw) * Math.cos(pitch)
    ).normalize();
}

function spawnBullet(x, y, z, yaw, pitch, owner, speed = 1.45, weaponKey = 'rifle', shooterId = null, shooterTeam = 'red') {
    const dir = getAimDirection(yaw, pitch);
    const startPos = new THREE.Vector3(x, y, z).addScaledVector(dir, 1.35);
    const geo = (owner === 'me' && weaponKey === 'sniper') ? sniperBulletGeo : bulletGeo;
    const mat = owner === 'me'
        ? (weaponKey === 'sniper' ? sniperBulletMat : myBulletMat)
        : (shooterTeam === 'blue' ? blueBulletMat : redBulletMat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(startPos);
    scene.add(mesh);
    bullets.push({
        pos: startPos,
        vel: dir.multiplyScalar(speed),
        owner,
        weaponKey,
        shooterId,
        shooterTeam,
        mesh,
        life: 120
    });
}

/* =========================================================
   射擊 / 換彈
   ========================================================= */
function tryShootWeapon() {
    if (me.reloading || dom.matchOver) return;
    const now = performance.now();
    const w = WEAPONS[me.weaponKey];
    if (now - me.lastShotAt < w.cooldownMs) return;
    const ammo = me.ammo[me.weaponKey];
    if (ammo.mag <= 0) { sfxEmpty(); startReload(); return; }
    me.lastShotAt = now;
    ammo.mag--;
    updateWeaponHud();

    chSpread = Math.min(30, chSpread + (me.weaponKey === 'sniper' ? 11 : (me.weaponKey === 'pistol' ? 4 : 5.5)));
    const spreadFactor = me.isScoped ? 0.001 : ((chSpread - 7) * 0.0012);
    const shotYaw   = me.yaw   + (Math.random() - 0.5) * spreadFactor;
    const shotPitch = me.pitch + (Math.random() - 0.5) * spreadFactor;

    const eyeY = getEyeY();
    me.recoil = me.isCrouching ? w.recoilKick * 0.65 : w.recoilKick;
    me.flashTimer = 3;
    me.shake = Math.min(0.15, me.shake + (me.weaponKey === 'sniper' ? 0.11 : 0.035));
    sfxShoot(me.weaponKey);
    spawnBullet(me.x, eyeY - 0.12, me.z, shotYaw, shotPitch, 'me', w.bulletSpeed, me.weaponKey, clientId, me.team);
    broadcastGameData({
        type: 'shoot', x: me.x, y: eyeY - 0.12, z: me.z,
        yaw: shotYaw, pitch: shotPitch, speed: w.bulletSpeed, weaponKey: me.weaponKey, team: me.team
    });
    if (ammo.mag === 0) startReload();
}

function startReload() {
    if (me.reloading) return;
    const ammo = me.ammo[me.weaponKey];
    const cfg  = AMMO_CFG[me.weaponKey];
    if (ammo.mag >= cfg.mag || ammo.reserve <= 0) return;
    me.reloading = true;
    me.reloadEndAt = performance.now() + cfg.reloadMs;
    sfxReloadStart();
    updateWeaponHud();
}

function updateReload() {
    if (!me.reloading) return;
    if (performance.now() >= me.reloadEndAt) {
        const ammo = me.ammo[me.weaponKey];
        const cfg  = AMMO_CFG[me.weaponKey];
        const need = cfg.mag - ammo.mag;
        const take = Math.min(need, ammo.reserve);
        ammo.mag += take;
        ammo.reserve -= take;
        me.reloading = false;
        sfxReloadDone();
        updateWeaponHud();
    }
}

/* =========================================================
   碰撞偵測與一樓天花板防穿模修正
   ========================================================= */
function hitWall3D(x, y, z, radius, height) {
    for (const ws of wallSegments) {
        const wb = ws.y0, wt = ws.y0 + ws.h;
        if (y + height <= wb + 0.05) continue;
        if (y >= wt - 0.05) continue;
        const dx = ws.x2 - ws.x1;
        const dz = ws.z2 - ws.z1;
        const lenSq = dx * dx + dz * dz;
        let t = 0;
        if (lenSq > 0.0001) {
            t = ((x - ws.x1) * dx + (z - ws.z1) * dz) / lenSq;
            t = Math.max(0, Math.min(1, t));
        }
        const px = ws.x1 + dx * t;
        const pz = ws.z1 + dz * t;
        if (Math.hypot(x - px, z - pz) < radius + ws.thickness / 2) return true;
    }
    return false;
}

function hitObstacleAt(x, y, z, radius, bodyHeight) {
    if (x - radius < -ARENA_HALF_W || x + radius > ARENA_HALF_W ||
        z - radius < -ARENA_HALF_D || z + radius > ARENA_HALF_D) return true;
    if (y < TUNNEL_FLOOR_Y - 1.5) return true;

    for (const ob of obstaclesData) {
        const baseY = ob.y0 || 0;
        const top = baseY + ob.h;
        if (y >= top - 0.45 || y + bodyHeight <= baseY + 0.05) continue;
        const cx = Math.max(ob.x - ob.w / 2, Math.min(x, ob.x + ob.w / 2));
        const cz = Math.max(ob.z - ob.d / 2, Math.min(z, ob.z + ob.d / 2));
        const dx = x - cx, dz = z - cz;
        if (dx * dx + dz * dz < radius * radius) return true;
    }

    for (const pf of platforms) {
        const baseY = pf.y0 || 0;
        if (y + 0.45 < pf.h && y + bodyHeight > baseY + 0.05) {
            const cx = Math.max(pf.x - pf.w / 2, Math.min(x, pf.x + pf.w / 2));
            const cz = Math.max(pf.z - pf.d / 2, Math.min(z, pf.z + pf.d / 2));
            const dx = x - cx, dz = z - cz;
            if (dx * dx + dz * dz < radius * radius) return true;
        }
    }

    if (hitWall3D(x, y, z, radius, bodyHeight)) return true;
    return false;
}

function hitObstacle3D(x, footY, z, radius) {
    return hitObstacleAt(x, footY, z, radius, 1.85);
}

function clampCeilingCollision(ent, radius) {
    if (ent.vy <= 0) return;
    const headY = ent.y + 1.9;
    for (const pf of platforms) {
        const baseY = pf.y0 || 0;
        if (baseY > 0.5 && ent.y < baseY && headY >= baseY) {
            if (Math.abs(ent.x - pf.x) <= pf.w / 2 + radius * 0.4 &&
                Math.abs(ent.z - pf.z) <= pf.d / 2 + radius * 0.4) {
                ent.y = baseY - 1.9;
                ent.vy = 0;
            }
        }
    }
}

function resolveEntityCollisions(ent, radius) {
    const bodyHeight = 1.85;

    ent.x = Math.max(-ARENA_HALF_W + radius, Math.min(ARENA_HALF_W - radius, ent.x));
    ent.z = Math.max(-ARENA_HALF_D + radius, Math.min(ARENA_HALF_D - radius, ent.z));

    for (const ws of wallSegments) {
        const wb = ws.y0, wt = ws.y0 + ws.h;
        if (ent.y + bodyHeight <= wb + 0.05 || ent.y >= wt - 0.05) continue;
        const dx = ws.x2 - ws.x1;
        const dz = ws.z2 - ws.z1;
        const lenSq = dx * dx + dz * dz;
        let t = 0;
        if (lenSq > 0.0001) {
            t = ((ent.x - ws.x1) * dx + (ent.z - ws.z1) * dz) / lenSq;
            t = Math.max(0, Math.min(1, t));
        }
        const px = ws.x1 + dx * t;
        const pz = ws.z1 + dz * t;
        const distX = ent.x - px;
        const distZ = ent.z - pz;
        const dist = Math.hypot(distX, distZ);
        const minDist = radius + ws.thickness / 2;
        if (dist < minDist) {
            if (dist > 0.0001) {
                const push = minDist - dist + 0.002;
                ent.x += (distX / dist) * push;
                ent.z += (distZ / dist) * push;
            } else {
                ent.x += minDist;
            }
        }
    }

    for (const pf of platforms) {
        const baseY = pf.y0 || 0;
        if (ent.y + 0.45 < pf.h && ent.y + bodyHeight > baseY + 0.05) {
            const minX = pf.x - pf.w / 2, maxX = pf.x + pf.w / 2;
            const minZ = pf.z - pf.d / 2, maxZ = pf.z + pf.d / 2;
            const cx = Math.max(minX, Math.min(ent.x, maxX));
            const cz = Math.max(minZ, Math.min(ent.z, maxZ));
            const distX = ent.x - cx;
            const distZ = ent.z - cz;
            const dist = Math.hypot(distX, distZ);
            if (dist < radius) {
                if (dist > 0.0001) {
                    const push = radius - dist + 0.002;
                    ent.x += (distX / dist) * push;
                    ent.z += (distZ / dist) * push;
                } else {
                    const dLeft = Math.abs(ent.x - minX);
                    const dRight = Math.abs(maxX - ent.x);
                    const dTop = Math.abs(ent.z - minZ);
                    const dBot = Math.abs(maxZ - ent.z);
                    const m = Math.min(dLeft, dRight, dTop, dBot);
                    if (m === dLeft) ent.x = minX - radius;
                    else if (m === dRight) ent.x = maxX + radius;
                    else if (m === dTop) ent.z = minZ - radius;
                    else ent.z = maxZ + radius;
                }
            }
        }
    }
}

function hitBulletTerrain3D(x, y, z, radius) {
    if (hitObstacleAt(x, y, z, radius, 0.2)) return true;

    for (const pf of platforms) {
        if (y <= pf.h && y >= (pf.y0 || 0)) {
            const cx = Math.max(pf.x - pf.w / 2, Math.min(x, pf.x + pf.w / 2));
            const cz = Math.max(pf.z - pf.d / 2, Math.min(z, pf.z + pf.d / 2));
            const dx = x - cx, dz = z - cz;
            if (dx * dx + dz * dz < radius * radius) return true;
        }
    }

    if (y <= getGroundHeightAt(x, z, y)) return true;
    return false;
}

function hasLineOfSight(x1, y1, z1, x2, y2, z2) {
    const steps = 20;
    for (let i = 1; i < steps; i++) {
        const t = i / steps;
        if (hitBulletTerrain3D(
            x1 + (x2 - x1) * t,
            y1 + (y2 - y1) * t,
            z1 + (z2 - z1) * t,
            0.15
        )) return false;
    }
    return true;
}

/* =========================================================
   據點佔領邏輯與視覺同步
   ========================================================= */
function isInsideCaptureZone(x, y, z) {
    return Math.hypot(x, z) <= CAPTURE_RADIUS && y >= 1.4 && y <= 6.2;
}

function updateDomination(dtSec) {
    if (dom.matchOver) return;

    if (gameMode === 'join' && !isHost) {
        applyDominationVisuals();
        return;
    }

    let blueOnPoint = 0;
    let redOnPoint = 0;

    if (me.hp > 0 && isInsideCaptureZone(me.x, me.y, me.z)) {
        if (me.team === 'blue') blueOnPoint++;
        else redOnPoint++;
    }

    if (gameMode === 'bot') {
        for (const b of aiBots) {
            if (b.hp > 0 && performance.now() >= b.deadUntil && isInsideCaptureZone(b.x, b.y, b.z)) {
                if (b.team === 'blue') blueOnPoint++;
                else redOnPoint++;
            }
        }
    } else {
        for (const rp of remotePlayers.values()) {
            if (rp.hp > 0 && isInsideCaptureZone(rp.x, rp.y, rp.z)) {
                if (rp.team === 'blue') blueOnPoint++;
                else redOnPoint++;
            }
        }
    }

    const prevOwner = dom.owner;

    if (blueOnPoint > 0 && redOnPoint > 0) {
        dom.status = 'contested';
    } else if (blueOnPoint > 0) {
        const rate = 15 + Math.min(3, blueOnPoint - 1) * 5;
        dom.capProgress = Math.min(100, dom.capProgress + rate * dtSec);
        if (dom.capProgress >= 100) {
            dom.owner = 'blue';
            dom.status = 'blue';
        } else {
            dom.status = 'capturing_blue';
        }
    } else if (redOnPoint > 0) {
        const rate = 15 + Math.min(3, redOnPoint - 1) * 5;
        dom.capProgress = Math.max(-100, dom.capProgress - rate * dtSec);
        if (dom.capProgress <= -100) {
            dom.owner = 'red';
            dom.status = 'red';
        } else {
            dom.status = 'capturing_red';
        }
    } else {
        dom.status = dom.owner;
    }

    if (prevOwner !== dom.owner && (dom.owner === 'blue' || dom.owner === 'red')) {
        sfxCapturePoint();
    }

    if (dom.status !== 'contested') {
        if (dom.owner === 'blue') {
            dom.blueScore = Math.min(100, dom.blueScore + 2.2 * dtSec);
        } else if (dom.owner === 'red') {
            dom.redScore = Math.min(100, dom.redScore + 2.2 * dtSec);
        }
    }

    if (dom.blueScore >= 100 || dom.redScore >= 100) {
        dom.matchOver = true;
        dom.winner = dom.blueScore >= 100 ? 'blue' : 'red';
        showMatchOverScreen();
    }

    applyDominationVisuals();
}

function applyDominationVisuals() {
    const bPct = Math.round(dom.blueScore);
    const rPct = Math.round(dom.redScore);
    blueDomBarEl.style.width = `${bPct}%`;
    blueDomScoreEl.textContent = `${bPct}%`;
    redDomBarEl.style.width = `${rPct}%`;
    redDomScoreEl.textContent = `${rPct}%`;

    let hexColor = 0xfacc15;
    let cssFill = '#facc15';
    let badgeText = '🚩 中央據點：中立';
    let badgeCls = 'neutral';

    if (dom.status === 'contested') {
        hexColor = 0xf97316;
        cssFill = '#f97316';
        badgeText = '⚡ 據點爭奪交火中！';
        badgeCls = 'contested';
    } else if (dom.owner === 'blue' || dom.status === 'capturing_blue') {
        hexColor = 0x38bdf8;
        cssFill = '#38bdf8';
        badgeText = dom.owner === 'blue' ? '💙 藍隊已佔領據點' : '💙 藍隊佔領中…';
        badgeCls = 'blue';
    } else if (dom.owner === 'red' || dom.status === 'capturing_red') {
        hexColor = 0xf43f5e;
        cssFill = '#fb7185';
        badgeText = dom.owner === 'red' ? '❤️ 紅隊已佔領據點' : '❤️ 紅隊佔領中…';
        badgeCls = 'red';
    }

    pointBadgeEl.textContent = badgeText;
    pointBadgeEl.className = 'point-badge ' + badgeCls;
    capProgressBarEl.style.width = `${Math.abs(dom.capProgress)}%`;
    capProgressBarEl.style.background = cssFill;

    captureZoneRing.material.color.setHex(hexColor);
    captureBeam.material.color.setHex(hexColor);
    goldenEgg.material.color.setHex(hexColor);
    eggRing.material.color.setHex(hexColor);
}

function showMatchOverScreen() {
    if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock();
    }
    const isMyWin = dom.winner === me.team;
    matchResultTag.textContent = isMyWin ? 'VICTORY · 勝利' : 'DEFEAT · 戰敗';
    matchResultTag.style.color = isMyWin ? '#4ade80' : '#fb7185';
    matchResultTitle.textContent = dom.winner === 'blue'
        ? '💙 藍隊佔領據點贏得勝利！'
        : '❤️ 紅隊佔領據點贏得勝利！';
    matchResultSum.textContent = `最終據點進度 — 藍隊 ${Math.round(dom.blueScore)}% ： 紅隊 ${Math.round(dom.redScore)}% ｜ 你的淘汰數：${me.score}`;
    matchOverOverlay.classList.remove('hidden');
}

/* =========================================================
   多人連線核心
   ========================================================= */
let peer = null;
const hostConns = new Map();
let clientConn = null;
let isHost = false;
const clientId = 'p-' + Math.random().toString(36).slice(2, 9);
const bc = new BroadcastChannel('nexus_fps_room_' + (myRoomId || 'default'));

const processedMsgs = new Set();
let msgSeq = 0;

function hasAnyRemoteConnection() {
    return hostConns.size > 0 || (clientConn && clientConn.open) || remotePlayers.size > 0;
}

function getMyMovePacket() {
    return {
        type: 'move',
        x: me.x, y: me.y, z: me.z,
        yaw: me.yaw, hp: me.hp, score: me.score,
        crouch: me.isCrouching, sliding: slide.active,
        colorId: me.colorId,
        name: me.name,
        team: me.team
    };
}

function updateHUD() {
    document.getElementById('my-hp-text').innerText = me.hp;
    document.getElementById('my-hp-bar').style.width = `${me.hp}%`;
    document.getElementById('score-board').innerText = `${me.name} · 淘汰：${me.score}`;

    if (gameMode === 'bot') {
        roomPlayersEl.innerText = `4v4 據點戰（雙方共 8 人）`;
    } else {
        const totalPlayers = 1 + remotePlayers.size;
        roomPlayersEl.innerText = `戰場人數：${totalPlayers} 人`;
    }

    if (me.hp <= 35 && me.hp > 0) lowHpVignette.classList.add('active');
    else lowHpVignette.classList.remove('active');
}

function refreshConnectionBanner() {
    if (gameMode === 'bot') return;
    const count = 1 + remotePlayers.size;
    if (count > 1) {
        setConnectionStatus(`據點戰連線中（${count} 人）`, '#4ade80');
    } else if (isHost && myRoomId) {
        setConnectionStatus(`房間：${myRoomId}（連線中）`, '#38bdf8');
    }
}

function broadcastGameData(payload) {
    const packet = {
        ...payload,
        senderId: clientId,
        colorId: me.colorId,
        name: me.name,
        team: me.team,
        _msgId: clientId + '_' + (++msgSeq)
    };

    if (isHost) {
        for (const conn of hostConns.values()) {
            if (conn.open) conn.send(packet);
        }
    } else if (clientConn && clientConn.open) {
        clientConn.send(packet);
    }

    bc.postMessage(packet);
}

function relayFromHost(packet, excludePeerId) {
    if (!isHost) return;
    for (const [peerId, conn] of hostConns.entries()) {
        if (peerId !== excludePeerId && conn.open) {
            conn.send(packet);
        }
    }
    bc.postMessage(packet);
}

function respawnMe() {
    me.hp = 100;
    me.streak = 0;
    slide.active = false;
    me.airBoostVx = 0;
    me.airBoostVz = 0;
    const sp = getTeamSpawnPoint(me.team);
    me.x = sp.x;
    me.z = sp.z;
    me.y = getGroundHeightAt(me.x, me.z, 0);
    me.vy = 0;
    me.ammo.rifle.mag = 30;
    me.ammo.sniper.mag = 5;
    me.ammo.pistol.mag = 15;
    me.reloading = false;
    updateHUD();
    updateWeaponHud();
    broadcastGameData(getMyMovePacket());
}

function applyDamageToMe(amount, attackerId = null, attackerName = '對手') {
    if (me.hp <= 0 || dom.matchOver) return;
    spawnExplosion(me.x, getEyeY() - 0.3, me.z, 0x38bdf8, 12);
    me.hp = Math.max(0, me.hp - amount);
    me.shake = Math.min(0.3, me.shake + 0.09);
    flashDamage();
    sfxHurt();
    updateHUD();

    if (me.hp <= 0) {
        spawnExplosion(me.x, me.y + 1.5, me.z, 0xfacc15, 30);
        sfxExplosion();
        const deathPos = { x: me.x, y: me.y, z: me.z };
        respawnMe();
        if (attackerId) {
            broadcastGameData({
                type: 'killed_player',
                victimId: clientId,
                victimName: me.name,
                killerId: attackerId,
                killerName: attackerName,
                x: deathPos.x,
                y: deathPos.y,
                z: deathPos.z
            });
        }
    } else {
        broadcastGameData(getMyMovePacket());
    }
}

function handleIncomingPacket(data, fromPeerId = null) {
    if (!data || !data.senderId || data.senderId === clientId) return;

    if (data._msgId) {
        if (processedMsgs.has(data._msgId)) return;
        processedMsgs.add(data._msgId);
        if (processedMsgs.size > 1500) {
            const first = processedMsgs.values().next().value;
            processedMsgs.delete(first);
        }
    }

    if (isHost && fromPeerId) {
        relayFromHost(data, fromPeerId);
    }

    const senderId = data.senderId;

    if (data.type === 'leave') {
        removeRemotePlayer(senderId);
        refreshConnectionBanner();
        return;
    }

    const rp = getOrCreateRemotePlayer(senderId, data.colorId || 'rose', data.name || '對手', data.team || 'red');
    rp.lastSeenAt = performance.now();
    refreshConnectionBanner();

    if (data.type === 'move') {
        rp.x = data.x;
        rp.y = typeof data.y === 'number' ? data.y : 0;
        rp.z = data.z;
        rp.yaw = data.yaw;
        rp.hp = data.hp;
        rp.isCrouching = Boolean(data.crouch);
        rp.isSliding = Boolean(data.sliding);
        if (typeof data.score === 'number') rp.score = data.score;
        if (data.name) rp.name = data.name;
        if (data.colorId) rp.colorId = data.colorId;
        if (data.team) rp.team = data.team;
        updateCharacterAppearance(rp.mesh, rp.colorId, rp.name, rp.hp, rp.team);
        rp.mesh.position.set(rp.x, rp.y, rp.z);
        rp.mesh.rotation.y = rp.yaw + Math.PI;
        rp.mesh.scale.y = rp.isSliding ? 0.48 : (rp.isCrouching ? 0.62 : 1.0);
        updateHUD();
    } else if (data.type === 'dom_sync' && !isHost) {
        dom.blueScore = data.blueScore;
        dom.redScore = data.redScore;
        dom.capProgress = data.capProgress;
        dom.owner = data.owner;
        dom.status = data.status;
        if (data.matchOver && !dom.matchOver) {
            dom.matchOver = true;
            dom.winner = data.winner;
            showMatchOverScreen();
        }
        applyDominationVisuals();
    } else if (data.type === 'shoot') {
        spawnBullet(
            data.x, data.y, data.z, data.yaw, data.pitch,
            'enemy', data.speed || 1.45, data.weaponKey || 'rifle', senderId, data.team || rp.team
        );
        sfxEnemyShoot();
    } else if (data.type === 'hit_player') {
        if (data.targetId === clientId && (data.team || rp.team) !== me.team) {
            applyDamageToMe(data.damage || WEAPONS.rifle.damage, senderId, data.name || rp.name);
        }
    } else if (data.type === 'killed_player') {
        if (data.killerId === clientId) {
            onScoredKill({ x: data.x, y: data.y, z: data.z }, data.victimName || rp.name);
            broadcastGameData(getMyMovePacket());
        } else {
            spawnExplosion(data.x, data.y + 1.5, data.z, 0xfb7185, 22);
        }
    }
}

bc.onmessage = (event) => {
    const data = event.data;
    if (!data || data.senderId === clientId) return;
    if (data.type === 'hello') {
        getOrCreateRemotePlayer(data.senderId, data.colorId || 'rose', data.name || '對手', data.team || 'red');
        refreshConnectionBanner();
        broadcastGameData(getMyMovePacket());
        return;
    }
    handleIncomingPacket(data, null);
};

function bindPeerDataConnection(conn) {
    conn.on('open', () => {
        if (isHost) hostConns.set(conn.peer, conn);
        refreshConnectionBanner();
        broadcastGameData(getMyMovePacket());
    });
    conn.on('data', (data) => handleIncomingPacket(data, conn.peer));
    conn.on('close', () => {
        if (isHost) hostConns.delete(conn.peer);
        refreshConnectionBanner();
    });
    conn.on('error', (err) => {
        console.warn('DataConnection error:', err);
        if (isHost) hostConns.delete(conn.peer);
    });
}

function initHostPeer(roomId) {
    isHost = true;
    setConnectionStatus(`據點戰房主：${roomId}`, '#38bdf8');
    bc.postMessage({ type: 'hello', senderId: clientId, colorId: me.colorId, name: me.name, team: me.team });

    if (typeof Peer === 'undefined') return;
    try { peer = new Peer(roomId + '-match'); }
    catch (err) { return; }
    peer.on('open', () => {
        setConnectionStatus(`據點戰房間已啟動：${roomId}`, '#4ade80');
    });
    peer.on('connection', (connection) => bindPeerDataConnection(connection));
}

function initJoinPeer(roomId) {
    isHost = false;
    setConnectionStatus(`加入戰場 ${roomId}…`, '#facc15');
    bc.postMessage({ type: 'hello', senderId: clientId, colorId: me.colorId, name: me.name, team: me.team });

    if (typeof Peer === 'undefined') return;
    try { peer = new Peer(); }
    catch (err) { return; }
    peer.on('open', () => {
        clientConn = peer.connect(roomId + '-match', { reliable: true });
        bindPeerDataConnection(clientConn);
    });
}

window.addEventListener('beforeunload', () => {
    broadcastGameData({ type: 'leave' });
});

/* =========================================================
   4v4 據點爭奪 AI 團隊模式（3 友軍 + 4 敵軍）
   ========================================================= */
function startBotMode() {
    const configs = [
        { name: '藍鋒_01', team: 'blue', colorId: 'cyan' },
        { name: '藍鋒_02', team: 'blue', colorId: 'blue' },
        { name: '藍鋒_03', team: 'blue', colorId: 'emerald' },
        { name: '紅刃_01', team: 'red',  colorId: 'rose' },
        { name: '紅刃_02', team: 'red',  colorId: 'orange' },
        { name: '紅刃_03', team: 'red',  colorId: 'purple' },
        { name: '紅刃_04', team: 'red',  colorId: 'gold' }
    ];

    configs.forEach((cfg, idx) => {
        const sp = getTeamSpawnPoint(cfg.team);
        const y0 = getGroundHeightAt(sp.x, sp.z, 0);
        const b = {
            id: 'ai-' + idx,
            name: cfg.name,
            team: cfg.team,
            colorId: cfg.colorId,
            x: sp.x + (Math.random() - 0.5) * 4,
            y: y0,
            z: sp.z + (Math.random() - 0.5) * 4,
            yaw: cfg.team === 'blue' ? -Math.PI / 2 : Math.PI / 2,
            hp: 100,
            lastShotAt: performance.now() + 1200 + idx * 180,
            nextThinkAt: 0,
            strafeDir: idx % 2 === 0 ? 1 : -1,
            crouchUntil: 0,
            fireCooldown: 900 + Math.random() * 400,
            deadUntil: 0,
            mesh: createCharacterMesh(cfg.colorId, cfg.name, cfg.team)
        };
        b.mesh.position.set(b.x, b.y, b.z);
        aiBots.push(b);
    });

    setConnectionStatus('🤖 4v4 據點爭奪練習中', '#a78bfa');
    updateHUD();
}

function handleAiBotKilled(b, killerIsMe) {
    if (killerIsMe) {
        onScoredKill({ x: b.x, y: b.y, z: b.z }, b.name);
    } else {
        spawnExplosion(b.x, b.y + 1.5, b.z, 0xfb7185, 20);
    }
    b.deadUntil = performance.now() + 2600;
    b.hp = 0;
    b.mesh.visible = false;
    setTimeout(() => {
        const sp = getTeamSpawnPoint(b.team);
        b.hp = 100;
        b.x = sp.x;
        b.z = sp.z;
        b.y = getGroundHeightAt(b.x, b.z, 0);
        b.mesh.visible = true;
        updateCharacterAppearance(b.mesh, null, b.name, 100, b.team);
    }, 2600);
}

function updateAiBots(dtScale = 1) {
    if (gameMode !== 'bot' || dom.matchOver) return;
    const now = performance.now();

    for (const b of aiBots) {
        if (now < b.deadUntil) continue;

        let target = null;
        let minDist = Infinity;

        if (me.hp > 0 && me.team !== b.team) {
            const d = Math.hypot(me.x - b.x, me.z - b.z);
            if (d < minDist) {
                minDist = d;
                target = { x: me.x, y: me.y, z: me.z, eyeY: getEyeY(), isMe: true };
            }
        }
        for (const other of aiBots) {
            if (other === b || other.team === b.team || now < other.deadUntil || other.hp <= 0) continue;
            const d = Math.hypot(other.x - b.x, other.z - b.z);
            if (d < minDist) {
                minDist = d;
                target = { x: other.x, y: other.y, z: other.z, eyeY: other.y + 2.0, botRef: other };
            }
        }

        if (now > b.nextThinkAt) {
            b.nextThinkAt = now + 850 + Math.random() * 950;
            b.strafeDir = Math.random() > 0.5 ? 1 : -1;
            if (Math.random() < 0.25) b.crouchUntil = now + 700;
        }
        const crouching = now < b.crouchUntil;
        const speed = (crouching ? 0.10 : 0.19) * dtScale;

        const distToPoint = Math.hypot(-b.x, -b.z);
        let moveX = 0, moveZ = 0;

        if (target && minDist < 26) {
            const dx = target.x - b.x;
            const dz = target.z - b.z;
            const desiredYaw = Math.atan2(-dx, -dz);
            b.yaw = desiredYaw;
            moveX = (-dz / minDist) * speed * b.strafeDir;
            moveZ = ( dx / minDist) * speed * b.strafeDir;
        } else if (distToPoint > 5.5) {
            const dx = -b.x;
            const dz = -b.z;
            b.yaw = Math.atan2(-dx, -dz);
            moveX = (dx / distToPoint) * speed + (-dz / distToPoint) * speed * 0.25 * b.strafeDir;
            moveZ = (dz / distToPoint) * speed + ( dx / distToPoint) * speed * 0.25 * b.strafeDir;
        } else {
            moveX = Math.cos(now * 0.002 + b.strafeDir) * speed * 0.65;
            moveZ = Math.sin(now * 0.002 + b.strafeDir) * speed * 0.65;
            if (target) b.yaw = Math.atan2(-(target.x - b.x), -(target.z - b.z));
        }

        const nextX = b.x + moveX;
        const nextZ = b.z + moveZ;
        const gX = getGroundHeightAt(nextX, b.z, b.y);
        if (gX - b.y <= 0.65 && !hitObstacle3D(nextX, Math.max(b.y, gX), b.z, 0.7)) b.x = nextX;
        const gZ = getGroundHeightAt(b.x, nextZ, b.y);
        if (gZ - b.y <= 0.65 && !hitObstacle3D(b.x, Math.max(b.y, gZ), nextZ, 0.7)) b.z = nextZ;
        resolveEntityCollisions(b, 0.7);
        b.y = getGroundHeightAt(b.x, b.z, b.y);

        b.mesh.position.set(b.x, b.y, b.z);
        b.mesh.rotation.y = b.yaw + Math.PI;
        b.mesh.scale.y = crouching ? 0.62 : 1.0;

        if (target && now - b.lastShotAt > b.fireCooldown && minDist < 62) {
            const eyeY = b.y + (crouching ? 1.4 : 2.05);
            if (hasLineOfSight(b.x, eyeY, b.z, target.x, target.eyeY, target.z)) {
                b.lastShotAt = now;
                b.fireCooldown = 850 + Math.random() * 500;
                const aimYaw   = Math.atan2(-(target.x - b.x), -(target.z - b.z)) + (Math.random() - 0.5) * 0.09;
                const aimPitch = Math.atan2(target.eyeY - eyeY, minDist) + (Math.random() - 0.5) * 0.04;
                spawnBullet(b.x, eyeY, b.z, aimYaw, aimPitch, 'enemy', 1.45, 'rifle', b.id, b.team);
                sfxEnemyShoot();
            }
        }
    }
}

/* =========================================================
   鍵盤與滑鼠輸入（含滑行跳躍 Shift + Space）
   ========================================================= */
renderer.domElement.addEventListener('mousedown', (e) => {
    if (dom.matchOver) return;
    if (!audioCtx) initAudio();
    if (document.pointerLockElement !== renderer.domElement) {
        renderer.domElement.requestPointerLock();
        return;
    }
    if (e.button === 0) { me.mouseDown = true; tryShootWeapon(); }
    else if (e.button === 2) toggleSniperScope();
});

window.addEventListener('mouseup', (e) => { if (e.button === 0) me.mouseDown = false; });
window.addEventListener('blur', () => {
    me.mouseDown = false;
    me.isCrouching = false;
    slide.active = false;
    me.isScoped = false;
    for (const k in keys) keys[k] = false;
    for (const c in codes) codes[c] = false;
    syncWeaponAndZoomUI();
});

window.addEventListener('wheel', (e) => {
    if (document.pointerLockElement !== renderer.domElement) return;
    const curIdx = WEAPON_ORDER.indexOf(me.weaponKey);
    const step = e.deltaY > 0 ? 1 : -1;
    const nextIdx = (curIdx + step + WEAPON_ORDER.length) % WEAPON_ORDER.length;
    selectWeapon(WEAPON_ORDER[nextIdx]);
}, { passive: true });

document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === renderer.domElement;
    lockToast.style.display = locked ? 'none' : 'block';
    if (!locked) {
        me.mouseDown = false;
        if (me.isScoped) { me.isScoped = false; syncWeaponAndZoomUI(); }
    }
});

document.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement !== renderer.domElement || dom.matchOver) return;
    const baseSens = 0.0021 * getActiveScopeCfg().sensScale;
    me.yaw -= e.movementX * baseSens;
    me.pitch -= e.movementY * baseSens;
    me.pitch = Math.max(-Math.PI / 2.2, Math.min(Math.PI / 2.2, me.pitch));
});

const keys = {};
const codes = {};

function isMoveForward()  { return !!(keys['w'] || keys['arrowup']    || codes['KeyW'] || codes['ArrowUp']); }
function isMoveBackward() { return !!(keys['s'] || keys['arrowdown']  || codes['KeyS'] || codes['ArrowDown']); }
function isMoveRight()    { return !!(keys['d'] || keys['arrowright'] || codes['KeyD'] || codes['ArrowRight']); }
function isMoveLeft()     { return !!(keys['a'] || keys['arrowleft']  || codes['KeyA'] || codes['ArrowLeft']); }
function isSprintHeld()   { return !!(keys['shift'] || codes['ShiftLeft'] || codes['ShiftRight']); }

window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    keys[k] = true;
    codes[e.code] = true;

    if (e.code === 'KeyH') topRightEl.classList.toggle('hidden');
    if (e.code === 'Digit1') selectWeapon('rifle');
    if (e.code === 'Digit2') selectWeapon('sniper');
    if (e.code === 'Digit3') selectWeapon('pistol');
    if (e.code === 'KeyQ') toggleSniperScope();
    if (e.code === 'KeyR') startReload();
    if (e.code === 'KeyC' || e.code === 'ControlLeft' || e.code === 'ControlRight') {
        if (!me.isCrouching) { me.isCrouching = true; syncWeaponAndZoomUI(); }
    }

    // Shift 觸發高速戰術滑行
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) {
        const now = performance.now();
        if (me.onGround && !me.isCrouching && !slide.active && now >= slide.cooldownUntil) {
            const fx = -Math.sin(me.yaw);
            const fz = -Math.cos(me.yaw);
            const rx = Math.cos(me.yaw);
            const rz = -Math.sin(me.yaw);
            let dx = 0, dz = 0;
            if (isMoveForward())  { dx += fx; dz += fz; }
            if (isMoveBackward()) { dx -= fx; dz -= fz; }
            if (isMoveRight())    { dx += rx; dz += rz; }
            if (isMoveLeft())     { dx -= rx; dz -= rz; }
            const l = Math.hypot(dx, dz);
            if (l > 0) {
                slide.dirX = dx / l;
                slide.dirZ = dz / l;
            } else {
                slide.dirX = fx;
                slide.dirZ = fz;
            }
            slide.active = true;
            slide.frames = slide.maxFrames;
            slide.cooldownUntil = now + slide.cooldownMs;
            chSpread = Math.min(28, chSpread + 8);
            sfxSlide();
            updateWeaponHud();
        }
    }

    // Space 跳躍 / 滑行跳躍（Slide-Jump：保留並增幅滑行水平衝量！）
    if (e.code === 'Space' && me.onGround && !me.isCrouching) {
        if (slide.active) {
            slide.active = false;
            me.airBoostVx = slide.dirX * 0.30;
            me.airBoostVz = slide.dirZ * 0.30;
            me.vy = 0.35;
            me.onGround = false;
            sfxSlideJump();
            updateWeaponHud();
        } else {
            me.airBoostVx = 0;
            me.airBoostVz = 0;
            me.vy = 0.325;
            me.onGround = false;
            sfxJump();
        }
    }
});

window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    keys[k] = false;
    codes[e.code] = false;
    if (e.code === 'KeyC' || e.code === 'ControlLeft' || e.code === 'ControlRight') {
        if (me.isCrouching) { me.isCrouching = false; syncWeaponAndZoomUI(); }
    }
});

/* =========================================================
   主遊戲迴圈更新
   ========================================================= */
let wasOnGround = true;
let lastFrameTime = performance.now();
let lastDomBroadcastAt = 0;

function update() {
    const now = performance.now();
    const dtSec = Math.min(0.05, (now - lastFrameTime) / 1000);
    const dtScale = dtSec * 60;
    lastFrameTime = now;
    const t = now * 0.001;

    eggRing.rotation.z += 0.015;
    goldenEgg.rotation.y += 0.022;
    const eggY = EGG_Y + Math.sin(t * 2.4) * 0.35;
    goldenEgg.position.y = eggY;
    eggRing.position.y = eggY;

    updateReload();
    updateDomination(dtSec);

    if (me.mouseDown && WEAPONS[me.weaponKey].auto && document.pointerLockElement === renderer.domElement) {
        tryShootWeapon();
    }

    const forwardX = -Math.sin(me.yaw);
    const forwardZ = -Math.cos(me.yaw);
    const rightX = Math.cos(me.yaw);
    const rightZ = -Math.sin(me.yaw);

    let inputX = 0, inputZ = 0;
    if (isMoveForward())  { inputX += forwardX; inputZ += forwardZ; }
    if (isMoveBackward()) { inputX -= forwardX; inputZ -= forwardZ; }
    if (isMoveRight())    { inputX += rightX;   inputZ += rightZ;   }
    if (isMoveLeft())     { inputX -= rightX;   inputZ -= rightZ;   }

    const inputLen = Math.hypot(inputX, inputZ);

    if (slide.active) {
        slide.frames -= dtScale;
        const ratio = Math.max(0, slide.frames / slide.maxFrames);
        const curSpeed = slide.speed * (0.52 + 0.48 * ratio) * dtScale;
        const stepX = slide.dirX * curSpeed;
        const stepZ = slide.dirZ * curSpeed;

        const g1 = getGroundHeightAt(me.x + stepX, me.z, me.y);
        if (g1 - me.y <= 0.65 && !hitObstacle3D(me.x + stepX, Math.max(me.y, g1), me.z, PLAYER_RADIUS)) {
            me.x += stepX;
        }
        const g2 = getGroundHeightAt(me.x, me.z + stepZ, me.y);
        if (g2 - me.y <= 0.65 && !hitObstacle3D(me.x, Math.max(me.y, g2), me.z + stepZ, PLAYER_RADIUS)) {
            me.z += stepZ;
        }
        resolveEntityCollisions(me, PLAYER_RADIUS);
        me.y = getGroundHeightAt(me.x, me.z, me.y);
        me.walkBob += 0.14 * dtScale;

        if (slide.frames <= 0) {
            slide.active = false;
            updateWeaponHud();
        }
    } else {
        const isAirBoosting = !me.onGround && Math.hypot(me.airBoostVx, me.airBoostVz) > 0.04;
        let speed = me.isCrouching ? CROUCH_SPEED : (isSprintHeld() ? SPRINT_SPEED : WALK_SPEED);
        if (me.isScoped) speed *= SCOPED_SPEED_MULT;
        const airControlScale = isAirBoosting ? 0.35 : 1.0;

        let stepX = me.airBoostVx * dtScale;
        let stepZ = me.airBoostVz * dtScale;

        if (inputLen > 0) {
            stepX += (inputX / inputLen) * speed * airControlScale * dtScale;
            stepZ += (inputZ / inputLen) * speed * airControlScale * dtScale;
            if (me.onGround) {
                me.walkBob += (me.isCrouching ? 0.18 : (isSprintHeld() ? 0.34 : 0.25)) * dtScale;
            }
        }

        if (Math.hypot(stepX, stepZ) > 0.0001) {
            const g1 = getGroundHeightAt(me.x + stepX, me.z, me.y);
            if (g1 - me.y <= 0.65 && !hitObstacle3D(me.x + stepX, Math.max(me.y, g1), me.z, PLAYER_RADIUS)) {
                me.x += stepX;
            }
            const g2 = getGroundHeightAt(me.x, me.z + stepZ, me.y);
            if (g2 - me.y <= 0.65 && !hitObstacle3D(me.x, Math.max(me.y, g2), me.z + stepZ, PLAYER_RADIUS)) {
                me.z += stepZ;
            }
        }

        const airDecay = Math.pow(0.985, dtScale);
        me.airBoostVx *= airDecay;
        me.airBoostVz *= airDecay;
        resolveEntityCollisions(me, PLAYER_RADIUS);
    }

    // 重力與樓層天花板／地面判定
    me.vy -= 0.0105 * dtScale;
    me.y += me.vy * dtScale;
    clampCeilingCollision(me, PLAYER_RADIUS);

    const groundY = getGroundHeightAt(me.x, me.z, me.y);
    if (me.y <= groundY) {
        if (!wasOnGround && me.vy < -0.1) sfxLand();
        me.y = groundY;
        me.vy = 0;
        me.onGround = true;
        wasOnGround = true;
        me.airBoostVx = 0;
        me.airBoostVz = 0;
    } else {
        me.onGround = false;
        wasOnGround = false;
    }

    const isAirBoosting = !me.onGround && Math.hypot(me.airBoostVx, me.airBoostVz) > 0.05;
    const targetSpread = slide.active ? 15 : (isAirBoosting ? 16 : (inputLen > 0 ? 11.5 : 7));
    chSpread += (targetSpread - chSpread) * 0.24;
    crosshair.style.setProperty('--spread', `${chSpread.toFixed(1)}px`);

    if (!me.isScoped) {
        const targetFov = isAirBoosting ? 87 : (slide.active ? 84 : 75);
        if (Math.abs(camera.fov - targetFov) > 0.05) {
            camera.fov += (targetFov - camera.fov) * 0.22;
            camera.updateProjectionMatrix();
        }
    }

    applyPlayerToCamera();

    if (gameMode === 'bot') updateAiBots(dtScale);

    if (gameMode !== 'bot') {
        for (const [id, rp] of remotePlayers.entries()) {
            if (now - rp.lastSeenAt > 8000) {
                removeRemotePlayer(id);
                refreshConnectionBanner();
            }
        }
        if (hasAnyRemoteConnection()) {
            broadcastGameData(getMyMovePacket());
            if (isHost && now - lastDomBroadcastAt > 250) {
                lastDomBroadcastAt = now;
                broadcastGameData({
                    type: 'dom_sync',
                    blueScore: dom.blueScore,
                    redScore: dom.redScore,
                    capProgress: dom.capProgress,
                    owner: dom.owner,
                    status: dom.status,
                    matchOver: dom.matchOver,
                    winner: dom.winner
                });
            }
        }
    }

    /* =====================================================
       子彈飛行與陣營命中判定（友軍免疫傷害）
       ===================================================== */
    for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.pos.add(b.vel);
        b.mesh.position.copy(b.pos);
        b.life -= 1;

        if (b.life <= 0 || hitBulletTerrain3D(b.pos.x, b.pos.y, b.pos.z, 0.18)) {
            spawnExplosion(b.pos.x, b.pos.y, b.pos.z, 0x93c5fd, 5);
            scene.remove(b.mesh);
            bullets.splice(i, 1);
            continue;
        }

        if (b.owner === 'me') {
            if (gameMode === 'bot') {
                for (const targetBot of aiBots) {
                    if (targetBot.team === me.team || now < targetBot.deadUntil || targetBot.hp <= 0) continue;
                    const crouching = now < targetBot.crouchUntil;
                    const targetHeight = crouching ? 2.1 : 3.3;
                    const headMinY = targetBot.y + (crouching ? 1.15 : 1.85);
                    const horizDist = Math.hypot(b.pos.x - targetBot.x, b.pos.z - targetBot.z);

                    if (horizDist < 1.35 && b.pos.y >= targetBot.y + 0.05 && b.pos.y <= targetBot.y + targetHeight) {
                        const isHeadshot = b.pos.y >= headMinY;
                        const baseDmg = (WEAPONS[b.weaponKey] || WEAPONS.rifle).damage;
                        const dmg = isHeadshot ? Math.round(baseDmg * HEADSHOT_MULT) : baseDmg;

                        spawnExplosion(
                            b.pos.x, b.pos.y, b.pos.z,
                            isHeadshot ? 0xfacc15 : 0xfb7185,
                            isHeadshot ? 22 : 12
                        );
                        triggerHitCrosshair(isHeadshot);
                        sfxHit(isHeadshot);
                        scene.remove(b.mesh);
                        bullets.splice(i, 1);

                        targetBot.hp = Math.max(0, targetBot.hp - dmg);
                        updateCharacterAppearance(targetBot.mesh, null, targetBot.name, targetBot.hp, targetBot.team);
                        const killed = targetBot.hp <= 0;
                        showDamageNumber(b.pos.clone(), dmg, killed, isHeadshot);
                        if (killed) handleAiBotKilled(targetBot, true);
                        updateHUD();
                        break;
                    }
                }
            } else {
                for (const rp of remotePlayers.values()) {
                    if (rp.team === me.team) continue;

                    const targetHeight = rp.isSliding ? 1.65 : (rp.isCrouching ? 2.1 : 3.3);
                    const headMinY = rp.y + (rp.isSliding ? 0.85 : (rp.isCrouching ? 1.15 : 1.85));
                    const horizDist = Math.hypot(b.pos.x - rp.x, b.pos.z - rp.z);

                    if (horizDist < 1.35 && b.pos.y >= rp.y + 0.05 && b.pos.y <= rp.y + targetHeight) {
                        const isHeadshot = b.pos.y >= headMinY;
                        const baseDmg = (WEAPONS[b.weaponKey] || WEAPONS.rifle).damage;
                        const dmg = isHeadshot ? Math.round(baseDmg * HEADSHOT_MULT) : baseDmg;

                        spawnExplosion(
                            b.pos.x, b.pos.y, b.pos.z,
                            isHeadshot ? 0xfacc15 : 0xfb7185,
                            isHeadshot ? 22 : 12
                        );
                        triggerHitCrosshair(isHeadshot);
                        sfxHit(isHeadshot);
                        scene.remove(b.mesh);
                        bullets.splice(i, 1);

                        const estimatedKilled = (rp.hp - dmg) <= 0;
                        showDamageNumber(b.pos.clone(), dmg, estimatedKilled, isHeadshot);
                        broadcastGameData({
                            type: 'hit_player',
                            targetId: rp.id,
                            damage: dmg,
                            headshot: isHeadshot,
                            team: me.team
                        });
                        break;
                    }
                }
            }
        } else if (b.owner === 'enemy') {
            if (gameMode === 'bot' && b.shooterTeam !== me.team) {
                const myHeight = slide.active ? 1.6 : (me.isCrouching ? 2.0 : 3.2);
                const horizDist = Math.hypot(b.pos.x - me.x, b.pos.z - me.z);
                if (horizDist < 1.25 && b.pos.y >= me.y + 0.05 && b.pos.y <= me.y + myHeight) {
                    spawnExplosion(b.pos.x, b.pos.y, b.pos.z, 0x38bdf8, 8);
                    scene.remove(b.mesh);
                    bullets.splice(i, 1);
                    applyDamageToMe(8, b.shooterId, '敵方突擊兵');
                    continue;
                }
            }

            if (gameMode === 'bot') {
                for (const targetBot of aiBots) {
                    if (targetBot.id === b.shooterId || targetBot.team === b.shooterTeam || now < targetBot.deadUntil || targetBot.hp <= 0) continue;
                    const horizDist = Math.hypot(b.pos.x - targetBot.x, b.pos.z - targetBot.z);
                    if (horizDist < 1.25 && b.pos.y >= targetBot.y + 0.05 && b.pos.y <= targetBot.y + 3.1) {
                        spawnExplosion(b.pos.x, b.pos.y, b.pos.z, 0xfb7185, 8);
                        scene.remove(b.mesh);
                        bullets.splice(i, 1);
                        targetBot.hp = Math.max(0, targetBot.hp - 10);
                        updateCharacterAppearance(targetBot.mesh, null, targetBot.name, targetBot.hp, targetBot.team);
                        if (targetBot.hp <= 0) handleAiBotKilled(targetBot, false);
                        break;
                    }
                }
            }
        }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.mesh.position.x += pt.vx;
        pt.mesh.position.y += pt.vy;
        pt.mesh.position.z += pt.vz;
        pt.vy -= 0.015;
        pt.life -= 1;
        pt.mesh.scale.setScalar(Math.max(0.01, pt.life / 24));
        if (pt.life <= 0) {
            scene.remove(pt.mesh);
            particles.splice(i, 1);
        }
    }

    updateHUD();
    updateWeaponHud();
}

function animate() {
    requestAnimationFrame(animate);
    update();
    renderer.render(scene, camera);
}

function bootstrap() {
    if (gameMode === 'bot') {
        startBotMode();
    } else if (gameMode === 'host') {
        if (!myRoomId) { setConnectionStatus('缺少房號，請回主選單', '#f43f5e'); return; }
        initHostPeer(myRoomId);
    } else if (gameMode === 'join') {
        if (!myRoomId) { setConnectionStatus('缺少房號，請回主選單', '#f43f5e'); return; }
        initJoinPeer(myRoomId);
    } else {
        setConnectionStatus('未知模式，請回主選單', '#f43f5e');
    }
    updateHUD();
    updateWeaponHud();
    animate();
}

bootstrap();
