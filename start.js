const AVATAR_COLORS = [
    { id: 'cyan',    name: '電光青', hex: '#06b6d4', trimHex: '#67e8f9', armor: 0x06b6d4, trim: 0x67e8f9 },
    { id: 'blue',    name: '深海藍', hex: '#3b82f6', trimHex: '#93c5fd', armor: 0x3b82f6, trim: 0x93c5fd },
    { id: 'rose',    name: '玫瑰紅', hex: '#f43f5e', trimHex: '#fda4af', armor: 0xf43f5e, trim: 0xfda4af },
    { id: 'orange',  name: '烈焰橘', hex: '#f97316', trimHex: '#fdba74', armor: 0xf97316, trim: 0xfdba74 },
    { id: 'purple',  name: '霓虹紫', hex: '#a855f7', trimHex: '#d8b4fe', armor: 0xa855f7, trim: 0xd8b4fe },
    { id: 'emerald', name: '翡翠綠', hex: '#10b981', trimHex: '#6ee7b7', armor: 0x10b981, trim: 0x6ee7b7 },
    { id: 'gold',    name: '榮耀金', hex: '#eab308', trimHex: '#fef08a', armor: 0xeab308, trim: 0xfef08a },
    { id: 'white',   name: '極地白', hex: '#e2e8f0', trimHex: '#38bdf8', armor: 0xe2e8f0, trim: 0x38bdf8 }
];

const NAME_PREFIXES = ['暗影', '星辰', '雷霆', '極光', '蒼穹', '烈焰', '冰霜', '幻影', '量子', '零式', '疾風', '赤紅'];
const NAME_SUFFIXES = ['獵手', '幽靈', '先鋒', '狙神', '遊俠', '戰神', '行者', '狼王', '鷹眼', '騎士', '突擊手', '幻象'];

const STORAGE_COLOR_KEY = 'nexus_fps_avatar_color';
const STORAGE_NAME_KEY  = 'nexus_fps_player_name';

let selectedColor = AVATAR_COLORS.find(c => c.id === localStorage.getItem(STORAGE_COLOR_KEY)) || AVATAR_COLORS[0];

function generateCoolName() {
    const pre = NAME_PREFIXES[Math.floor(Math.random() * NAME_PREFIXES.length)];
    const suf = NAME_SUFFIXES[Math.floor(Math.random() * NAME_SUFFIXES.length)];
    const num = Math.floor(10 + Math.random() * 89);
    return `${pre}${suf}${num}`;
}

function sanitizePlayerName(raw) {
    const cleaned = (raw || '').trim().replace(/\s+/g, ' ').slice(0, 14);
    return cleaned || '無名戰士';
}

const nameInput       = document.getElementById('name-input');
const randomNameBtn   = document.getElementById('random-name-btn');
const previewNameTag  = document.getElementById('preview-name-tag');
const roomInput       = document.getElementById('room-input');
const hostBtn         = document.getElementById('host-btn');
const joinBtn         = document.getElementById('join-btn');
const randomBtn       = document.getElementById('random-btn');
const botBtn          = document.getElementById('bot-btn');

const savedName = localStorage.getItem(STORAGE_NAME_KEY) || generateCoolName();
nameInput.value = savedName;
previewNameTag.textContent = savedName;
localStorage.setItem(STORAGE_NAME_KEY, savedName);

function syncPlayerName() {
    const val = sanitizePlayerName(nameInput.value);
    previewNameTag.textContent = val;
    localStorage.setItem(STORAGE_NAME_KEY, val);
    return val;
}

nameInput.addEventListener('input', () => {
    const raw = nameInput.value.trim();
    previewNameTag.textContent = raw || '無名戰士';
    if (raw) localStorage.setItem(STORAGE_NAME_KEY, raw);
});

randomNameBtn.addEventListener('click', () => {
    nameInput.value = generateCoolName();
    syncPlayerName();
});

function generateRoomId() {
    return 'nexus-' + Math.random().toString(36).slice(2, 8);
}
function sanitizeRoomId(raw) {
    return raw.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
}

roomInput.value = generateRoomId();

randomBtn.addEventListener('click', () => {
    roomInput.value = generateRoomId();
    roomInput.focus();
    roomInput.select();
});

function buildTargetUrl(page, mode, room = null) {
    const playerName = syncPlayerName();
    const params = new URLSearchParams();
    params.set('mode', mode);
    if (room) params.set('room', room);
    params.set('color', selectedColor.id);
    params.set('name', playerName);
    return `${page}?${params.toString()}`;
}

// 建立／加入房間先進入 setup.html 等待大廳
hostBtn.addEventListener('click', () => {
    const room = sanitizeRoomId(roomInput.value);
    if (!room || room.length < 3) {
        alert('房號至少 3 個字元（只能有英文、數字、-）');
        return;
    }
    location.href = buildTargetUrl('setup.html', 'host', room);
});

joinBtn.addEventListener('click', () => {
    const room = sanitizeRoomId(roomInput.value);
    if (!room || room.length < 3) {
        alert('請輸入有效的房號');
        return;
    }
    location.href = buildTargetUrl('setup.html', 'join', room);
});

// 4v4 據點練習模式直接開戰
botBtn.addEventListener('click', () => {
    location.href = buildTargetUrl('game.html', 'bot');
});

roomInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinBtn.click();
});

/* =========================================================
   左側全高 3D 角色預覽
   ========================================================= */
(function initAvatarPreview() {
    const stageEl = document.getElementById('avatar-stage');
    const swatchesEl = document.getElementById('color-swatches');
    const colorNameEl = document.getElementById('color-name');
    if (!stageEl || typeof THREE === 'undefined') return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, stageEl.clientWidth / stageEl.clientHeight, 0.1, 50);
    camera.position.set(0, 1.48, 3.85);
    camera.lookAt(0, 1.32, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(stageEl.clientWidth, stageEl.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    stageEl.insertBefore(renderer.domElement, stageEl.firstChild);

    scene.add(new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 1.4));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
    keyLight.position.set(3, 5, 4);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.05);
    rimLight.position.set(-4, 3, -3);
    scene.add(rimLight);

    const avatarGroup = new THREE.Group();
    const armorMat = new THREE.MeshStandardMaterial({ color: selectedColor.armor, roughness: 0.28, metalness: 0.55 });
    const trimMat  = new THREE.MeshBasicMaterial({ color: selectedColor.trim });
    const gunMat   = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.22 });

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 1.02, 1.8, 32), armorMat);
    torso.position.y = 0.95;
    avatarGroup.add(torso);

    const core = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 0.2), trimMat);
    core.position.set(0, 1.1, -0.92);
    avatarGroup.add(core);

    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 0.22), trimMat);
    chestPlate.position.set(0, 1.25, 0.88);
    avatarGroup.add(chestPlate);

    for (const side of [-1, 1]) {
        const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.72), armorMat);
        pauldron.position.set(side * 1.06, 1.65, 0);
        pauldron.rotation.z = -side * 0.25;
        avatarGroup.add(pauldron);
    }

    const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.62, 28, 28),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28 })
    );
    head.position.y = 2.25;
    avatarGroup.add(head);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.24, 0.46), trimMat);
    visor.position.set(0, 2.28, 0.44);
    avatarGroup.add(visor);

    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 1.25), gunMat);
    gun.position.set(0.62, 1.45, 0.72);
    avatarGroup.add(gun);

    const gunStrip = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.9), trimMat);
    gunStrip.position.set(0.62, 1.45, 0.72);
    avatarGroup.add(gunStrip);

    const baseRing = new THREE.Mesh(
        new THREE.RingGeometry(1.22, 1.42, 42),
        new THREE.MeshBasicMaterial({ color: selectedColor.trim, side: THREE.DoubleSide })
    );
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = 0.02;
    avatarGroup.add(baseRing);

    scene.add(avatarGroup);

    function applyColorTheme(cfg) {
        selectedColor = cfg;
        localStorage.setItem(STORAGE_COLOR_KEY, cfg.id);
        armorMat.color.setHex(cfg.armor);
        trimMat.color.setHex(cfg.trim);
        baseRing.material.color.setHex(cfg.trim);
        rimLight.color.setHex(cfg.trim);

        colorNameEl.textContent = cfg.name;
        colorNameEl.style.color = cfg.trimHex;
        colorNameEl.style.borderColor = cfg.hex;
        previewNameTag.style.textShadow = `0 2px 14px rgba(0,0,0,0.85), 0 0 20px ${cfg.hex}`;

        document.querySelectorAll('.swatch-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.id === cfg.id);
        });
    }

    AVATAR_COLORS.forEach(cfg => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'swatch-btn' + (cfg.id === selectedColor.id ? ' active' : '');
        btn.dataset.id = cfg.id;
        btn.title = cfg.name;
        btn.style.background = cfg.hex;
        btn.style.setProperty('--swatch-glow', cfg.trimHex);
        btn.addEventListener('click', () => applyColorTheme(cfg));
        swatchesEl.appendChild(btn);
    });
    applyColorTheme(selectedColor);

    let isDragging = false;
    let prevX = 0;
    let rotY = 0.35;
    let autoSpin = true;

    stageEl.addEventListener('pointerdown', (e) => {
        isDragging = true;
        autoSpin = false;
        prevX = e.clientX;
        stageEl.setPointerCapture(e.pointerId);
    });
    stageEl.addEventListener('pointermove', (e) => {
        if (!isDragging) return;
        const dx = e.clientX - prevX;
        prevX = e.clientX;
        rotY += dx * 0.015;
    });
    stageEl.addEventListener('pointerup', () => { isDragging = false; });

    function renderLoop() {
        requestAnimationFrame(renderLoop);
        if (autoSpin) rotY += 0.011;
        avatarGroup.rotation.y = rotY;
        avatarGroup.position.y = Math.sin(performance.now() * 0.003) * 0.05;
        renderer.render(scene, camera);
    }
    renderLoop();

    function handleStageResize() {
        if (!stageEl.clientWidth || !stageEl.clientHeight) return;
        camera.aspect = stageEl.clientWidth / stageEl.clientHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(stageEl.clientWidth, stageEl.clientHeight);
    }
    window.addEventListener('resize', handleStageResize);
    setTimeout(handleStageResize, 60);
})();

/* =========================================================
   Canvas 粒子背景
   ========================================================= */
(function initParticles() {
    const canvas = document.getElementById('fx');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let W = 0, H = 0, DPR = 1;

    function resize() {
        DPR = Math.min(window.devicePixelRatio || 1, 2);
        W = window.innerWidth; H = window.innerHeight;
        canvas.width = W * DPR; canvas.height = H * DPR;
        canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    resize();

    const COLORS = ['rgba(34, 211, 238, 1)', 'rgba(168, 85, 247, 1)', 'rgba(244, 63, 94, 1)', 'rgba(250, 204, 21, 1)'];
    const particles = [];
    for (let i = 0; i < 65; i++) {
        particles.push({
            x: Math.random() * W, y: Math.random() * H,
            vx: (Math.random() - 0.5) * 0.2, vy: -(0.2 + Math.random() * 0.45),
            r: 0.8 + Math.random() * 2.0, color: COLORS[i % COLORS.length]
        });
    }

    function draw() {
        ctx.clearRect(0, 0, W, H);
        for (const p of particles) {
            p.x += p.vx; p.y += p.vy;
            if (p.y < -10) { p.y = H + 10; p.x = Math.random() * W; }
            ctx.fillStyle = p.color;
            ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        }
        requestAnimationFrame(draw);
    }
    requestAnimationFrame(draw);
    window.addEventListener('resize', resize);
})();