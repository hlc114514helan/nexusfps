/* =========================================================
   NEXUS FPS — 戰前等待大廳（全員到齊並準備就緒後開戰）
   ========================================================= */
const urlParams = new URLSearchParams(location.search);
const modeParam = urlParams.get('mode') || 'host';
const roomId = (urlParams.get('room') || '').trim().toLowerCase();
const myColorId = urlParams.get('color') || localStorage.getItem('nexus_fps_avatar_color') || 'cyan';
const myName = (urlParams.get('name') || localStorage.getItem('nexus_fps_player_name') || '無名戰士').trim().slice(0, 14) || '無名戰士';

if (!roomId) {
    alert('缺少房間號碼，請回主選單重新建立或加入房間');
    location.href = 'index.html';
}

const COLOR_HEX_MAP = {
    cyan: '#06b6d4',
    blue: '#3b82f6',
    rose: '#f43f5e',
    orange: '#f97316',
    purple: '#a855f7',
    emerald: '#10b981',
    gold: '#eab308',
    white: '#e2e8f0'
};

const isHost = modeParam === 'host';
const clientId = 'lobby-' + Math.random().toString(36).slice(2, 9);

const roomCodeEl     = document.getElementById('room-code-display');
const copyRoomBtn    = document.getElementById('copy-room-btn');
const backBtn        = document.getElementById('back-btn');
const connStateEl    = document.getElementById('conn-state-text');
const readyCountEl   = document.getElementById('ready-count-text');
const joinBlueBtn    = document.getElementById('join-blue-btn');
const joinRedBtn     = document.getElementById('join-red-btn');
const blueListEl     = document.getElementById('blue-player-list');
const redListEl      = document.getElementById('red-player-list');
const readyBtn       = document.getElementById('ready-btn');
const startMatchBtn  = document.getElementById('start-match-btn');

roomCodeEl.textContent = roomId;

// 玩家名單 Map<id, { id, name, colorId, team, ready, isHost, lastSeen }>
const players = new Map();

const me = {
    id: clientId,
    name: myName,
    colorId: myColorId,
    team: isHost ? 'blue' : 'red',
    ready: false,
    isHost: isHost,
    lastSeen: performance.now()
};
players.set(clientId, me);

/* =========================================================
   連線通道（PeerJS 跨裝置 + BroadcastChannel 同瀏覽器多分頁）
   ========================================================= */
let peer = null;
const hostConns = new Map(); // peerId -> DataConnection
let clientConn = null;
let matchStarting = false;
const bc = new BroadcastChannel('nexus_fps_lobby_' + roomId);

function setConnStatus(text, color = '#facc15') {
    connStateEl.textContent = text;
    connStateEl.style.color = color;
}

function chooseBalancedTeam() {
    let blue = 0, red = 0;
    for (const p of players.values()) {
        if (p.team === 'blue') blue++;
        else red++;
    }
    return blue <= red ? 'blue' : 'red';
}

function sendToAll(packet) {
    if (isHost) {
        for (const conn of hostConns.values()) {
            if (conn.open) conn.send(packet);
        }
    } else if (clientConn && clientConn.open) {
        clientConn.send(packet);
    }
    bc.postMessage(packet);
}

function broadcastMyState() {
    me.lastSeen = performance.now();
    sendToAll({
        type: 'player_state',
        player: {
            id: me.id,
            name: me.name,
            colorId: me.colorId,
            team: me.team,
            ready: me.ready,
            isHost: me.isHost
        }
    });
}

function broadcastFullRoster() {
    if (!isHost) return;
    const list = Array.from(players.values()).map(p => ({
        id: p.id,
        name: p.name,
        colorId: p.colorId,
        team: p.team,
        ready: p.ready,
        isHost: p.isHost
    }));
    sendToAll({ type: 'roster_sync', players: list });
}

function launchMatch() {
    if (matchStarting) return;
    matchStarting = true;

    const latestMe = players.get(clientId) || me;
    const params = new URLSearchParams();
    params.set('mode', isHost ? 'host' : 'join');
    params.set('room', roomId);
    params.set('team', latestMe.team);
    params.set('color', latestMe.colorId);
    params.set('name', latestMe.name);

    try {
        for (const c of hostConns.values()) c.close();
        if (clientConn) clientConn.close();
        if (peer && !peer.destroyed) peer.destroy();
    } catch (e) {}

    location.href = `game.html?${params.toString()}`;
}

function handleLobbyPacket(data) {
    if (!data || !data.type) return;

    if (data.type === 'hello') {
        const incoming = data.player;
        if (!incoming || incoming.id === clientId) return;
        if (!players.has(incoming.id)) {
            incoming.team = isHost ? chooseBalancedTeam() : (incoming.team || 'red');
        }
        players.set(incoming.id, { ...incoming, lastSeen: performance.now() });
        renderLobby();
        if (isHost) {
            broadcastFullRoster();
        } else {
            broadcastMyState();
        }
        return;
    }

    if (data.type === 'player_state') {
        const p = data.player;
        if (!p || p.id === clientId) return;
        players.set(p.id, { ...p, lastSeen: performance.now() });
        renderLobby();
        if (isHost) broadcastFullRoster();
        return;
    }

    if (data.type === 'roster_sync' && Array.isArray(data.players)) {
        const seenIds = new Set();
        for (const p of data.players) {
            seenIds.add(p.id);
            if (p.id === clientId) {
                // 若房主為新加入者自動分配了平衡陣營，同步套用
                if (!me.teamAssignedByHost) {
                    me.team = p.team;
                    me.teamAssignedByHost = true;
                }
                players.set(clientId, me);
            } else {
                players.set(p.id, { ...p, lastSeen: performance.now() });
            }
        }
        for (const id of Array.from(players.keys())) {
            if (id !== clientId && !seenIds.has(id)) {
                players.delete(id);
            }
        }
        renderLobby();
        return;
    }

    if (data.type === 'player_leave') {
        if (data.playerId && data.playerId !== clientId) {
            players.delete(data.playerId);
            renderLobby();
            if (isHost) broadcastFullRoster();
        }
        return;
    }

    if (data.type === 'start_match') {
        setConnStatus('🚀 全員到齊！正在進入據點戰場…', '#4ade80');
        setTimeout(launchMatch, 250);
    }
}

bc.onmessage = (event) => handleLobbyPacket(event.data);

function bindConnection(conn) {
    conn.on('open', () => {
        if (isHost) {
            hostConns.set(conn.peer, conn);
            setConnStatus(`房間已開啟（${players.size} 人在線）`, '#4ade80');
            broadcastFullRoster();
        } else {
            setConnStatus(`已連線至房間：${roomId}`, '#4ade80');
            sendToAll({
                type: 'hello',
                player: {
                    id: me.id,
                    name: me.name,
                    colorId: me.colorId,
                    team: me.team,
                    ready: me.ready,
                    isHost: false
                }
            });
        }
    });
    conn.on('data', (data) => handleLobbyPacket(data));
    conn.on('close', () => {
        if (isHost) {
            hostConns.delete(conn.peer);
            broadcastFullRoster();
        } else {
            setConnStatus('與房主的 P2P 連線中斷（同分頁通道仍保持）', '#facc15');
        }
    });
}

function initLobbyNetwork() {
    // 透過 BroadcastChannel 廣播進房訊息
    bc.postMessage({
        type: 'hello',
        player: {
            id: me.id,
            name: me.name,
            colorId: me.colorId,
            team: me.team,
            ready: me.ready,
            isHost: me.isHost
        }
    });

    if (typeof Peer === 'undefined') {
        setConnStatus('已就緒（同瀏覽器多分頁模式）', '#38bdf8');
        return;
    }

    if (isHost) {
        try {
            peer = new Peer(roomId);
            peer.on('open', () => {
                setConnStatus(`房間已建立：${roomId}（等待玩家加入）`, '#38bdf8');
            });
            peer.on('connection', (conn) => bindConnection(conn));
            peer.on('error', (err) => {
                console.warn('Lobby Host Peer error:', err);
                setConnStatus(`房間已建立（P2P 提示：${err.type || '本地通道可用'}）`, '#facc15');
            });
        } catch (e) {
            setConnStatus('房間已開啟（本地通道可用）', '#38bdf8');
        }
    } else {
        try {
            peer = new Peer();
            peer.on('open', () => {
                setConnStatus(`正在連線至房主 ${roomId}…`, '#facc15');
                clientConn = peer.connect(roomId, { reliable: true });
                bindConnection(clientConn);
            });
            peer.on('error', (err) => {
                console.warn('Lobby Join Peer error:', err);
                setConnStatus(`連線提示：${err.type || '使用本地通道'}`, '#facc15');
            });
        } catch (e) {
            setConnStatus('已透過本地通道加入房間', '#38bdf8');
        }
    }
}

/* =========================================================
   UI 渲染與互動
   ========================================================= */
function createPlayerCard(p) {
    const card = document.createElement('div');
    card.className = 'player-card';

    const dotColor = COLOR_HEX_MAP[p.colorId] || '#38bdf8';
    const isMe = p.id === clientId;

    card.innerHTML = `
        <div class="player-info">
            <span class="color-dot" style="background:${dotColor}; box-shadow: 0 0 10px ${dotColor};"></span>
            <span class="player-name">${escapeHtml(p.name)}</span>
            ${p.isHost ? '<span class="tag-badge host">房主</span>' : ''}
            ${isMe ? '<span class="tag-badge">你</span>' : ''}
        </div>
        <span class="ready-status ${p.ready ? 'is-ready' : 'not-ready'}">
            ${p.ready ? '✅ 已準備' : '⏳ 準備中'}
        </span>
    `;
    return card;
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function renderLobby() {
    blueListEl.innerHTML = '';
    redListEl.innerHTML = '';

    let blueCount = 0;
    let redCount = 0;
    let readyCount = 0;
    const totalCount = players.size;

    for (const p of players.values()) {
        if (p.ready) readyCount++;
        if (p.team === 'blue') {
            blueCount++;
            blueListEl.appendChild(createPlayerCard(p));
        } else {
            redCount++;
            redListEl.appendChild(createPlayerCard(p));
        }
    }

    if (blueCount === 0) {
        blueListEl.innerHTML = '<div class="empty-slot-tip">尚無藍隊成員，點擊右上角加入</div>';
    }
    if (redCount === 0) {
        redListEl.innerHTML = '<div class="empty-slot-tip">尚無紅隊成員，點擊右上角加入</div>';
    }

    readyCountEl.textContent = `已準備：${readyCount} / ${totalCount} 人`;

    // 更新自己的準備按鈕外觀
    if (me.ready) {
        readyBtn.classList.add('active');
        readyBtn.textContent = '🔄 取消準備';
    } else {
        readyBtn.classList.remove('active');
        readyBtn.textContent = '✅ 點擊準備就緒';
    }

    // 判斷是否全員到齊且全數準備完成（至少 2 人且全部準備）
    const everyoneArrivedAndReady = totalCount >= 2 && readyCount === totalCount;

    if (isHost) {
        if (everyoneArrivedAndReady) {
            startMatchBtn.disabled = false;
            startMatchBtn.textContent = `🚀 全員到齊（${totalCount} 人）！立即開始據點戰`;
            setConnStatus('✅ 全員已到齊並準備就緒！', '#4ade80');
        } else if (totalCount < 2) {
            startMatchBtn.disabled = true;
            startMatchBtn.textContent = '⏳ 等待其他玩家加入房間…';
        } else {
            startMatchBtn.disabled = true;
            startMatchBtn.textContent = `⏳ 等待全員準備（${readyCount}/${totalCount}）…`;
        }
    } else {
        startMatchBtn.disabled = true;
        if (everyoneArrivedAndReady) {
            startMatchBtn.textContent = '✅ 全員準備完成，等待房主按下開始…';
            setConnStatus('✅ 全員已到齊，等待房主開戰！', '#4ade80');
        } else {
            startMatchBtn.textContent = `⏳ 等待全員到齊並準備（${readyCount}/${totalCount}）…`;
        }
    }
}

joinBlueBtn.addEventListener('click', () => {
    if (me.team === 'blue') return;
    me.team = 'blue';
    me.teamAssignedByHost = true;
    me.ready = false;
    renderLobby();
    broadcastMyState();
});

joinRedBtn.addEventListener('click', () => {
    if (me.team === 'red') return;
    me.team = 'red';
    me.teamAssignedByHost = true;
    me.ready = false;
    renderLobby();
    broadcastMyState();
});

readyBtn.addEventListener('click', () => {
    me.ready = !me.ready;
    renderLobby();
    broadcastMyState();
});

startMatchBtn.addEventListener('click', () => {
    if (!isHost || startMatchBtn.disabled) return;
    sendToAll({ type: 'start_match' });
    setConnStatus('🚀 正在啟動戰場…', '#4ade80');
    setTimeout(launchMatch, 200);
});

copyRoomBtn.addEventListener('click', async () => {
    try {
        await navigator.clipboard.writeText(roomId);
        copyRoomBtn.textContent = '✅ 已複製';
        setTimeout(() => { copyRoomBtn.textContent = '📋 複製'; }, 1500);
    } catch (e) {
        prompt('請手動複製房間代碼：', roomId);
    }
});

backBtn.addEventListener('click', () => {
    sendToAll({ type: 'player_leave', playerId: clientId });
    try {
        for (const c of hostConns.values()) c.close();
        if (clientConn) clientConn.close();
        if (peer && !peer.destroyed) peer.destroy();
    } catch (e) {}
    location.href = 'index.html';
});

window.addEventListener('beforeunload', () => {
    if (!matchStarting) {
        sendToAll({ type: 'player_leave', playerId: clientId });
    }
});

// 定期心跳與清理離線玩家
setInterval(() => {
    broadcastMyState();
    const now = performance.now();
    let changed = false;
    for (const [id, p] of players.entries()) {
        if (id !== clientId && now - p.lastSeen > 9000) {
            players.delete(id);
            changed = true;
        }
    }
    if (changed) {
        renderLobby();
        if (isHost) broadcastFullRoster();
    }
}, 2000);

renderLobby();
initLobbyNetwork();