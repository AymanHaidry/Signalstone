const socket = io();

// ========================= STATE =========================
let myStoneId = null;
let myProfile = null;
let conversations = new Map();
let activeConvId = null;
let composerType = 'text';
let peerConnection = null;
let localStream = null;
let currentCall = null;
let callTimerInterval = null;
let isMuted = false;
let pendingOffer = null;
let pendingCallFrom = null;
let pendingCallConvId = null;
let qsSelectedIndex = -1;
let qsResults = [];

const iceServers = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

const PRESENCE_LABELS = {
  available: 'Available',
  busy: 'Busy',
  dnd: 'Do Not Disturb',
  away: 'Away',
  gaming: '🎮 Gaming',
  studying: '📚 Studying',
  offline: 'Offline'
};

// ========================= DOM =========================
const $ = id => document.getElementById(id);

// ========================= ONBOARDING =========================

let obAvatar = '◈';
$('ob-avatars').addEventListener('click', (e) => {
  const btn = e.target.closest('.avatar-option');
  if (!btn) return;
  $('ob-avatars').querySelectorAll('.avatar-option').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  obAvatar = btn.dataset.avatar;
});

function createStone() {
  const name = $('ob-name').value.trim();
  const bio = $('ob-bio').value.trim();
  if (!name) { $('ob-error').textContent = 'Enter a display name'; return; }

  socket.emit('create-stone', { displayName: name, avatar: obAvatar, bio }, (res) => {
    if (res.success) {
      myStoneId = res.stoneId;
      myProfile = res.profile;
      $('ob-create').classList.add('hidden');
      $('ob-created').classList.remove('hidden');
      $('ob-stone-icon').textContent = myProfile.avatar;
      $('ob-stone-name').textContent = myProfile.displayName;
      $('ob-stone-id').textContent = myStoneId;
    } else {
      $('ob-error').textContent = res.error || 'Failed';
    }
  });
}

function enterApp() {
  $('onboarding').classList.add('hidden');
  $('main-app').classList.remove('hidden');
  updateSidebarUser();
  loadConversations();

  // Try to restore from localStorage
  localStorage.setItem('signalstone-id', myStoneId);
}

// Restore on refresh
window.addEventListener('DOMContentLoaded', () => {
  const saved = localStorage.getItem('signalstone-id');
  if (saved) {
    socket.emit('login-stone', { stoneId: saved }, (res) => {
      if (res.success) {
        myStoneId = res.stoneId;
        myProfile = res.profile;
        conversations = new Map(res.conversations.map(c => [c.id, c]));
        $('onboarding').classList.add('hidden');
        $('main-app').classList.remove('hidden');
        updateSidebarUser();
        renderSidebar();
      }
    });
  }
});

// ========================= SIDEBAR =========================

function updateSidebarUser() {
  if (!myProfile) return;
  $('su-avatar').textContent = myProfile.avatar;
  $('su-name').textContent = myProfile.displayName;
  const status = myProfile.presence?.status || 'available';
  $('su-status').textContent = myProfile.presence?.custom || PRESENCE_LABELS[status] || 'Available';
  $('su-presence-dot').className = 'su-presence';
  if (status === 'busy') $('su-presence-dot').style.background = 'var(--red)';
  else if (status === 'dnd') $('su-presence-dot').style.background = 'var(--violet)';
  else if (status === 'away') $('su-presence-dot').style.background = 'var(--yellow)';
  else if (status === 'offline') $('su-presence-dot').style.background = 'var(--faint)';
  else $('su-presence-dot').style.background = 'var(--green)';
}

function loadConversations() {
  socket.emit('get-conversations', (list) => {
    conversations = new Map(list.map(c => [c.id, c]));
    renderSidebar();
  });
}

function renderSidebar() {
  const list = $('sidebar-list');
  const items = Array.from(conversations.values()).sort((a, b) => {
    const ta = a.lastMessage?.timestamp || a.createdAt;
    const tb = b.lastMessage?.timestamp || b.createdAt;
    return tb - ta;
  });

  if (items.length === 0) {
    list.innerHTML = `<div style="padding:40px 20px;text-align:center;color:var(--faint);font-size:13px;"><div style="font-size:32px;margin-bottom:12px;opacity:.5;">📡</div>No conversations yet.<br><span style="font-size:11px;font-family:var(--font-mono);opacity:.6;">Press Ctrl+Space to reach someone</span></div>`;
    return;
  }

  list.innerHTML = items.map(conv => {
    const isActive = conv.id === activeConvId;
    const lastMsg = conv.lastMessage;
    let preview = 'No messages yet';
    if (lastMsg) {
      if (lastMsg.type === 'call_event') preview = lastMsg.content;
      else if (lastMsg.type === 'code') preview = 'Code snippet';
      else if (lastMsg.type === 'file') preview = 'File: ' + lastMsg.meta?.filename;
      else preview = lastMsg.content;
      if (preview.length > 40) preview = preview.slice(0, 40) + '...';
    }
    const time = lastMsg ? formatTime(lastMsg.timestamp) : '';
    const presenceClass = conv.presence?.status || '';

    return `
      <div class="conv-item ${isActive ? 'active' : ''}" onclick="openConversation('${conv.id}')">
        <div class="conv-item-avatar ${presenceClass}">${conv.avatar || '◈'}</div>
        <div class="conv-item-info">
          <div class="conv-item-name">${escapeHtml(conv.name || 'Unknown')}</div>
          <div class="conv-item-preview">${escapeHtml(preview)}</div>
        </div>
        <div class="conv-item-meta">
          ${time ? `<span class="conv-item-time">${time}</span>` : ''}
          ${conv.unread ? `<span class="conv-item-badge">${conv.unread}</span>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

function formatTime(ts) {
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function escapeHtml(t) {
  const d = document.createElement('div');
  d.textContent = t;
  return d.innerHTML;
}

// ========================= CONVERSATION =========================

function openConversation(convId) {
  activeConvId = convId;
  const conv = conversations.get(convId);
  if (!conv) return;

  renderSidebar();

  $('empty-state').classList.add('hidden');
  $('conversation-view').classList.remove('hidden');

  $('conv-avatar').textContent = conv.avatar || '◈';
  $('conv-name').textContent = conv.name || 'Unknown';

  const presence = conv.presence;
  if (presence) {
    const label = presence.custom || PRESENCE_LABELS[presence.status] || presence.status;
    $('conv-presence').textContent = label;
  } else {
    $('conv-presence').textContent = '';
  }

  // Load messages
  socket.emit('get-messages', { convId }, (msgs) => {
    renderMessages(msgs);
  });
}

function renderMessages(msgs) {
  const area = $('messages-area');
  if (!msgs || msgs.length === 0) {
    area.innerHTML = `<div style="text-align:center;color:var(--faint);padding:40px;font-size:13px;">Start the conversation</div>`;
    return;
  }

  area.innerHTML = msgs.map(msg => {
    if (msg.type === 'call_event') {
      return `<div class="msg-call-event"><span>📞</span> ${escapeHtml(msg.content)}</div>`;
    }

    const isMine = msg.sender === myStoneId;
    const sender = isMine ? myProfile : null; // we'd need sender profile lookup
    const avatar = isMine ? (myProfile?.avatar || '◈') : (conversations.get(activeConvId)?.avatar || '◈');

    let content = '';
    if (msg.type === 'code') {
      content = `<div class="msg-code">${escapeHtml(msg.content)}</div>`;
    } else if (msg.type === 'file') {
      content = `<div class="msg-file"><span class="msg-file-icon">📎</span><div><div class="msg-file-name">${escapeHtml(msg.meta?.filename || 'File')}</div><div class="msg-file-size">${msg.meta?.size || ''}</div></div></div>`;
    } else {
      content = `<div>${escapeHtml(msg.content)}</div>`;
    }

    return `
      <div class="msg-group ${isMine ? 'mine' : 'theirs'}">
        <div class="msg-avatar">${avatar}</div>
        <div>
          <div class="msg-bubble">${content}</div>
          <div class="msg-time">${formatTime(msg.timestamp)}</div>
        </div>
      </div>
    `;
  }).join('');

  area.scrollTop = area.scrollHeight;
}

// ========================= COMPOSER =========================

function toggleComposerType(type) {
  composerType = type;
  document.querySelectorAll('.composer-tool').forEach(b => b.classList.remove('active'));
  event.currentTarget.classList.add('active');
  $('composer-input').placeholder = type === 'code' ? 'Paste code...' : 'Message...';
}

function autoResize(textarea) {
  textarea.style.height = 'auto';
  textarea.style.height = Math.min(textarea.scrollHeight, 120) + 'px';
}

function handleComposerKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
}

function sendMessage() {
  if (!activeConvId) return;
  const input = $('composer-input');
  const text = input.value.trim();
  if (!text) return;

  const type = composerType;
  socket.emit('send-message', { convId: activeConvId, type, content: text, meta: {} }, (res) => {
    if (res.success) {
      input.value = '';
      input.style.height = 'auto';
      // Optimistically render
      const area = $('messages-area');
      const msgDiv = document.createElement('div');
      msgDiv.className = 'msg-group mine';
      let content = '';
      if (type === 'code') content = `<div class="msg-code">${escapeHtml(text)}</div>`;
      else content = `<div>${escapeHtml(text)}</div>`;
      msgDiv.innerHTML = `<div class="msg-avatar">${myProfile?.avatar || '◈'}</div><div><div class="msg-bubble">${content}</div><div class="msg-time">${formatTime(Date.now())}</div></div>`;
      area.appendChild(msgDiv);
      area.scrollTop = area.scrollHeight;
    }
  });
}

function handleFileSelect(input) {
  const file = input.files[0];
  if (!file || !activeConvId) return;

  // Simulate file message
  socket.emit('send-message', {
    convId: activeConvId,
    type: 'file',
    content: `Shared ${file.name}`,
    meta: { filename: file.name, size: formatFileSize(file.size) }
  }, (res) => {
    if (res.success) {
      socket.emit('get-messages', { convId: activeConvId }, renderMessages);
    }
  });
  input.value = '';
}

function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024*1024) return (bytes/1024).toFixed(1) + ' KB';
  return (bytes/(1024*1024)).toFixed(1) + ' MB';
}

// ========================= QUICK SWITCHER =========================

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.code === 'Space') {
    e.preventDefault();
    showQuickSwitcher();
  }
  if (e.key === 'Escape') {
    hideQuickSwitcher();
    hideNewMenu();
    hideStartDM();
    hideCreateCircle();
    hideStoneCard();
  }
});

function showQuickSwitcher() {
  $('quick-switcher').classList.remove('hidden');
  $('qs-input').value = '';
  $('qs-input').focus();
  $('qs-results').innerHTML = '';
  qsSelectedIndex = -1;
  qsResults = [];
}

function hideQuickSwitcher() {
  $('quick-switcher').classList.add('hidden');
}

function searchStones(query) {
  if (!query || query.length < 2) {
    $('qs-results').innerHTML = '';
    return;
  }
  socket.emit('search-stones', { query }, (results) => {
    qsResults = results;
    renderQsResults();
  });
}

function renderQsResults() {
  if (qsResults.length === 0) {
    $('qs-results').innerHTML = '<div style="padding:20px;text-align:center;color:var(--faint);font-size:13px;">No Stones found</div>';
    return;
  }
  $('qs-results').innerHTML = qsResults.map((r, i) => `
    <div class="qs-result ${i === qsSelectedIndex ? 'selected' : ''}" onclick="reachStone('${r.stoneId}')" data-index="${i}">
      <div class="qs-result-avatar">${r.avatar}</div>
      <div class="qs-result-info">
        <div class="qs-result-name">${escapeHtml(r.displayName)}</div>
        <div class="qs-result-meta">${r.stoneId}</div>
      </div>
    </div>
  `).join('');
}

function handleQsKey(e) {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    qsSelectedIndex = Math.min(qsSelectedIndex + 1, qsResults.length - 1);
    renderQsResults();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    qsSelectedIndex = Math.max(qsSelectedIndex - 1, 0);
    renderQsResults();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (qsSelectedIndex >= 0 && qsResults[qsSelectedIndex]) {
      reachStone(qsResults[qsSelectedIndex].stoneId);
    }
  }
}

function reachStone(stoneId) {
  hideQuickSwitcher();
  socket.emit('start-dm', { stoneId }, (res) => {
    if (res.success) {
      conversations.set(res.conversation.id, res.conversation);
      renderSidebar();
      openConversation(res.conversation.id);
    }
  });
}

// ========================= NEW MENU =========================

function showNewMenu() { $('new-menu-modal').classList.remove('hidden'); }
function hideNewMenu() { $('new-menu-modal').classList.add('hidden'); }

function showStartDM() { hideNewMenu(); $('start-dm-modal').classList.remove('hidden'); }
function hideStartDM() { $('start-dm-modal').classList.add('hidden'); }

function startDM() {
  const id = $('dm-stone-input').value.trim().toUpperCase();
  if (!id) return;
  hideStartDM();
  reachStone(id);
}

function showCreateCircle() { hideNewMenu(); $('create-circle-modal').classList.remove('hidden'); }
function hideCreateCircle() { $('create-circle-modal').classList.add('hidden'); }

function createCircle() {
  const name = $('circle-name').value.trim();
  const stonesStr = $('circle-stones').value.trim();
  if (!name) return;
  const participants = stonesStr.split(',').map(s => s.trim().toUpperCase()).filter(Boolean);

  socket.emit('create-circle', { name, participants }, (res) => {
    if (res.success) {
      conversations.set(res.conversation.id, res.conversation);
      renderSidebar();
      openConversation(res.conversation.id);
      hideCreateCircle();
      showToast('Circle created', 'success');
    }
  });
}

// ========================= PRESENCE =========================

$('su-presence-dot').addEventListener('click', (e) => {
  e.stopPropagation();
  $('presence-menu').classList.toggle('hidden');
});

document.addEventListener('click', (e) => {
  if (!$('presence-menu').contains(e.target) && e.target !== $('su-presence-dot')) {
    $('presence-menu').classList.add('hidden');
  }
});

function setPresence(status) {
  socket.emit('set-presence', { status, custom: '', emoji: '' }, (res) => {
    if (res.success) {
      myProfile.presence = { status, custom: '', emoji: '' };
      updateSidebarUser();
      $('presence-menu').classList.add('hidden');
    }
  });
}

function setCustomPresence() {
  const text = $('pm-custom-input').value.trim();
  if (!text) return;
  socket.emit('set-presence', { status: 'available', custom: text, emoji: '' }, (res) => {
    if (res.success) {
      myProfile.presence = { status: 'available', custom: text, emoji: '' };
      updateSidebarUser();
      $('presence-menu').classList.add('hidden');
    }
  });
}

// ========================= STONE CARD =========================

function showStoneCard() {
  if (!myProfile) return;
  $('sc-avatar').textContent = myProfile.avatar;
  $('sc-name').textContent = myProfile.displayName;
  $('sc-id').textContent = myStoneId;
  $('sc-bio').textContent = myProfile.bio || '';
  $('sc-qr').innerHTML = '<div class="qr-loading">Generating...</div>';

  socket.emit('generate-stone-qr', (res) => {
    if (res.success) {
      $('sc-qr').innerHTML = `<img src="${res.qr}" alt="QR">`;
    }
  });

  $('stone-card-modal').classList.remove('hidden');
}

function hideStoneCard() { $('stone-card-modal').classList.add('hidden'); }

function copyStoneId() {
  navigator.clipboard.writeText(myStoneId).then(() => showToast('Stone ID copied', 'success'));
}

function downloadQR() {
  const img = $('sc-qr').querySelector('img');
  if (!img) return;
  const a = document.createElement('a');
  a.href = img.src;
  a.download = `signalstone-${myStoneId}.png`;
  a.click();
}

// ========================= SEARCH SIDEBAR =========================

function searchConversations(query) {
  if (!query) { renderSidebar(); return; }
  const q = query.toLowerCase();
  const items = Array.from(conversations.values()).filter(c => 
    (c.name || '').toLowerCase().includes(q)
  );
  // Temporarily override render
  const list = $('sidebar-list');
  if (items.length === 0) {
    list.innerHTML = '<div style="padding:20px;text-align:center;color:var(--faint);font-size:12px;">No matches</div>';
    return;
  }
  list.innerHTML = items.map(conv => `
    <div class="conv-item ${conv.id === activeConvId ? 'active' : ''}" onclick="openConversation('${conv.id}')">
      <div class="conv-item-avatar">${conv.avatar || '◈'}</div>
      <div class="conv-item-info">
        <div class="conv-item-name">${escapeHtml(conv.name || 'Unknown')}</div>
        <div class="conv-item-preview">${conv.type === 'dm' ? 'Direct Message' : 'Circle'}</div>
      </div>
    </div>
  `).join('');
}

// ========================= CALLING =========================

async function getLocalStream() {
  if (localStream) return localStream;
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    return localStream;
  } catch (err) {
    showToast('Microphone access required', 'error');
    throw err;
  }
}

function createPeerConnection() {
  const pc = new RTCPeerConnection(iceServers);
  pc.onicecandidate = (e) => {
    if (e.candidate && currentCall) {
      socket.emit('ice-candidate', { to: currentCall.with, candidate: e.candidate });
    }
  };
  pc.ontrack = (e) => { $('remote-audio').srcObject = e.streams[0]; };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'connected') startCallTimer();
    else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') endCall();
  };
  return pc;
}

async function startCall(callType) {
  if (!activeConvId) return;
  const conv = conversations.get(activeConvId);
  if (!conv) return;

  const recipients = conv.participants.filter(p => p !== myStoneId);
  if (recipients.length === 0) return;
  const target = recipients[0]; // 1:1 for now

  await getLocalStream();
  peerConnection = createPeerConnection();
  currentCall = { with: target, convId: activeConvId, isCaller: true, callType };

  localStream.getTracks().forEach(t => peerConnection.addTrack(t, localStream));

  const targetProfile = await new Promise(r => socket.emit('get-stone', { stoneId: target }, r));
  showActiveCall(targetProfile?.displayName || target, targetProfile?.avatar || '◈');

  const offer = await peerConnection.createOffer();
  await peerConnection.setLocalDescription(offer);

  socket.emit('call-start', { convId: activeConvId, callType, offer });
}

socket.on('incoming-call', ({ from, fromName, fromAvatar, convId, callType, offer }) => {
  pendingOffer = offer;
  pendingCallFrom = from;
  pendingCallConvId = convId;

  $('inc-avatar').textContent = fromAvatar || '◈';
  $('inc-name').textContent = fromName || from;
  $('inc-sub').textContent = `Incoming ${callType} call`;
  $('incoming-call-modal').classList.remove('hidden');

  setTimeout(() => {
    if (!$('incoming-call-modal').classList.contains('hidden')) declineCall();
  }, 30000);
});

async function acceptCall() {
  if (!pendingOffer || !pendingCallFrom) return;
  $('incoming-call-modal').classList.add('hidden');
  await getLocalStream();

  peerConnection = createPeerConnection();
  currentCall = { with: pendingCallFrom, convId: pendingCallConvId, isCaller: false };

  localStream.getTracks().forEach(t => peerConnection.addTrack(t, localStream));
  await peerConnection.setRemoteDescription(new RTCSessionDescription(pendingOffer));
  const answer = await peerConnection.createAnswer();
  await peerConnection.setLocalDescription(answer);

  socket.emit('call-accept', { from: pendingCallFrom, answer });

  const profile = await new Promise(r => socket.emit('get-stone', { stoneId: pendingCallFrom }, r));
  showActiveCall(profile?.displayName || pendingCallFrom, profile?.avatar || '◈');

  pendingOffer = null; pendingCallFrom = null; pendingCallConvId = null;
}

function declineCall() {
  if (pendingCallFrom) {
    socket.emit('call-decline', { from: pendingCallFrom });
    pendingOffer = null; pendingCallFrom = null; pendingCallConvId = null;
  }
  $('incoming-call-modal').classList.add('hidden');
}

socket.on('call-accepted', async ({ by, answer }) => {
  if (!peerConnection) return;
  await peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
});

socket.on('call-declined', ({ by }) => {
  showToast('Call declined', 'error');
  cleanupCall();
});

socket.on('call-ended', ({ by }) => {
  showToast('Call ended', 'info');
  cleanupCall();
});

socket.on('ice-candidate', async ({ from, candidate }) => {
  if (peerConnection) {
    try { await peerConnection.addIceCandidate(new RTCIceCandidate(candidate)); }
    catch (e) { console.error(e); }
  }
});

// ========================= CALL UI =========================

function showActiveCall(name, avatar) {
  $('call-ov-avatar').textContent = avatar;
  $('call-ov-name').textContent = name;
  $('call-ov-timer').textContent = 'Connecting...';
  $('active-call-overlay').classList.remove('hidden');
}

function startCallTimer() {
  $('call-ov-timer').textContent = '00:00';
  let sec = 0;
  callTimerInterval = setInterval(() => {
    sec++;
    const m = Math.floor(sec/60).toString().padStart(2,'0');
    const s = (sec%60).toString().padStart(2,'0');
    $('call-ov-timer').textContent = `${m}:${s}`;
  }, 1000);
}

function toggleMute() {
  if (!localStream) return;
  isMuted = !isMuted;
  localStream.getAudioTracks().forEach(t => t.enabled = !isMuted);
  $('btn-mute').style.opacity = isMuted ? '0.5' : '1';
}

function endCall() {
  if (currentCall) {
    socket.emit('call-end', { convId: currentCall.convId, to: currentCall.with });
  }
  cleanupCall();
}

function cleanupCall() {
  if (peerConnection) { peerConnection.close(); peerConnection = null; }
  $('remote-audio').srcObject = null;
  if (callTimerInterval) { clearInterval(callTimerInterval); callTimerInterval = null; }
  currentCall = null; isMuted = false;
  $('btn-mute').style.opacity = '1';
  $('active-call-overlay').classList.add('hidden');
  $('incoming-call-modal').classList.add('hidden');
}

// ========================= SOCKET EVENTS =========================

socket.on('new-message', ({ convId, message }) => {
  if (convId === activeConvId) {
    // Append to current view
    const area = $('messages-area');
    const isMine = message.sender === myStoneId;
    const avatar = isMine ? (myProfile?.avatar || '◈') : (conversations.get(convId)?.avatar || '◈');

    let content = '';
    if (message.type === 'call_event') {
      const div = document.createElement('div');
      div.className = 'msg-call-event';
      div.innerHTML = `<span>📞</span> ${escapeHtml(message.content)}`;
      area.appendChild(div);
      area.scrollTop = area.scrollHeight;
      return;
    } else if (message.type === 'code') content = `<div class="msg-code">${escapeHtml(message.content)}</div>`;
    else if (message.type === 'file') content = `<div class="msg-file"><span class="msg-file-icon">📎</span><div><div class="msg-file-name">${escapeHtml(message.meta?.filename || 'File')}</div></div></div>`;
    else content = `<div>${escapeHtml(message.content)}</div>`;

    const div = document.createElement('div');
    div.className = `msg-group ${isMine ? 'mine' : 'theirs'}`;
    div.innerHTML = `<div class="msg-avatar">${avatar}</div><div><div class="msg-bubble">${content}</div><div class="msg-time">${formatTime(message.timestamp)}</div></div>`;
    area.appendChild(div);
    area.scrollTop = area.scrollHeight;
  }

  // Update conversation list
  socket.emit('get-conversations', (list) => {
    conversations = new Map(list.map(c => [c.id, c]));
    renderSidebar();
  });
});

socket.on('conversations-update', (list) => {
  conversations = new Map(list.map(c => [c.id, c]));
  renderSidebar();
});

socket.on('presence-update', ({ stoneId, presence }) => {
  const conv = Array.from(conversations.values()).find(c => c.stoneId === stoneId);
  if (conv) {
    conv.presence = presence;
    renderSidebar();
    if (activeConvId === conv.id) {
      const label = presence.custom || PRESENCE_LABELS[presence.status] || presence.status;
      $('conv-presence').textContent = label;
    }
  }
});

// ========================= TOASTS =========================

function showToast(msg, type = 'info') {
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.textContent = msg;
  $('toast-container').appendChild(t);
  setTimeout(() => { t.style.animation = 'toastIn .3s ease-in reverse forwards'; setTimeout(() => t.remove(), 300); }, 3000);
}

// ========================= UTILS =========================

function showConvInfo() {
  const conv = conversations.get(activeConvId);
  if (!conv) return;
  showToast(`${conv.name} — ${conv.type === 'dm' ? 'Direct Message' : 'Circle'}`, 'info');
}
