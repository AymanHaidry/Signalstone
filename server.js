const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const QRCode = require('qrcode');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ========================= DATA =========================

// stoneId -> { socketId, displayName, avatar, bio, accent, presence, privacy, createdAt }
const stones = new Map();

// socket.id -> stoneId
const socketToStone = new Map();

// convId -> { id, type: 'dm'|'circle', name, avatar, participants: [stoneId], messages: [], createdAt }
const conversations = new Map();

// stoneId -> Set<stoneId> (blocked)
const blocked = new Map();

// ========================= HELPERS =========================

function generateStoneId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = '';
  for (let i = 0; i < 8; i++) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

function getOrCreateDM(a, b) {
  const pair = [a, b].sort();
  const convId = 'dm_' + pair.join('_');
  if (!conversations.has(convId)) {
    const other = stones.get(b);
    conversations.set(convId, {
      id: convId,
      type: 'dm',
      name: other?.displayName || b,
      avatar: other?.avatar || '◈',
      participants: pair,
      messages: [],
      createdAt: Date.now()
    });
  }
  return conversations.get(convId);
}

function getStoneConversations(stoneId) {
  const list = [];
  for (const conv of conversations.values()) {
    if (conv.participants.includes(stoneId)) {
      const enriched = { ...conv };
      if (conv.type === 'dm') {
        const other = conv.participants.find(p => p !== stoneId);
        const otherProfile = stones.get(other);
        if (otherProfile) {
          enriched.name = otherProfile.displayName;
          enriched.avatar = otherProfile.avatar;
          enriched.presence = otherProfile.presence;
          enriched.stoneId = other;
        }
      }
      enriched.messages = undefined; // don't send full history
      enriched.lastMessage = conv.messages[conv.messages.length - 1] || null;
      enriched.unread = conv.messages.filter(m => m.sender !== stoneId && !m.readBy?.includes(stoneId)).length;
      list.push(enriched);
    }
  }
  return list.sort((a, b) => (b.lastMessage?.timestamp || b.createdAt) - (a.lastMessage?.timestamp || a.createdAt));
}

function getPublicProfile(stoneId, viewerId) {
  const s = stones.get(stoneId);
  if (!s) return null;
  const priv = s.privacy || {};
  const isSelf = viewerId === stoneId;

  const canSee = (key, def) => {
    if (isSelf) return true;
    const setting = priv[key] || def;
    if (setting === 'everyone') return true;
    if (setting === 'nobody') return false;
    // contacts logic simplified
    return true;
  };

  return {
    stoneId,
    displayName: canSee('displayName', 'everyone') ? s.displayName : 'Unknown',
    avatar: canSee('avatar', 'everyone') ? s.avatar : '◈',
    bio: canSee('bio', 'everyone') ? s.bio : '',
    accent: s.accent || '#00d4aa',
    presence: canSee('presence', 'contacts') ? s.presence : { status: 'offline', custom: '', emoji: '' },
    voiceEnabled: s.voiceEnabled !== false,
    videoEnabled: s.videoEnabled !== false,
    messageEnabled: s.messageEnabled !== false,
    allowUnknown: s.allowUnknown !== false,
    createdAt: s.createdAt
  };
}

function broadcastPresence(stoneId) {
  const profile = stones.get(stoneId);
  if (!profile) return;
  const payload = {
    stoneId,
    presence: profile.presence
  };
  // Send to all sockets
  io.emit('presence-update', payload);
}

// ========================= SOCKET =========================

io.on('connection', (socket) => {
  console.log('Connected:', socket.id);

  // -------- CREATE STONE --------
  socket.on('create-stone', (data, callback) => {
    const { displayName, avatar, bio, accent } = data;
    const stoneId = generateStoneId();

    const profile = {
      socketId: socket.id,
      displayName: displayName || 'Unknown',
      avatar: avatar || '◈',
      bio: bio || '',
      accent: accent || '#00d4aa',
      presence: { status: 'available', custom: '', emoji: '' },
      voiceEnabled: true,
      videoEnabled: true,
      messageEnabled: true,
      allowUnknown: true,
      privacy: { displayName: 'everyone', avatar: 'everyone', bio: 'everyone', presence: 'contacts' },
      createdAt: Date.now(),
      totalCalls: 0,
      totalMinutes: 0
    };

    stones.set(stoneId, profile);
    socketToStone.set(socket.id, stoneId);
    socket.stoneId = stoneId;

    callback({ success: true, stoneId, profile });
    broadcastPresence(stoneId);
  });

  // -------- LOGIN EXISTING --------
  socket.on('login-stone', ({ stoneId }, callback) => {
    const profile = stones.get(stoneId);
    if (!profile) return callback({ success: false, error: 'Stone not found' });

    profile.socketId = socket.id;
    socketToStone.set(socket.id, stoneId);
    socket.stoneId = stoneId;

    callback({ success: true, stoneId, profile, conversations: getStoneConversations(stoneId) });
    broadcastPresence(stoneId);
  });

  // -------- GET CONVERSATIONS --------
  socket.on('get-conversations', (callback) => {
    const stoneId = socket.stoneId;
    if (!stoneId) return callback([]);
    callback(getStoneConversations(stoneId));
  });

  // -------- GET MESSAGES --------
  socket.on('get-messages', ({ convId }, callback) => {
    const stoneId = socket.stoneId;
    if (!stoneId) return callback([]);
    const conv = conversations.get(convId);
    if (!conv || !conv.participants.includes(stoneId)) return callback([]);

    // Mark as read
    conv.messages.forEach(m => {
      if (!m.readBy) m.readBy = [];
      if (!m.readBy.includes(stoneId)) m.readBy.push(stoneId);
    });

    callback(conv.messages);
  });

  // -------- SEND MESSAGE --------
  socket.on('send-message', ({ convId, type, content, meta }, callback) => {
    const stoneId = socket.stoneId;
    if (!stoneId) return callback({ success: false });

    const conv = conversations.get(convId);
    if (!conv || !conv.participants.includes(stoneId)) return callback({ success: false });

    const msg = {
      id: uuidv4(),
      sender: stoneId,
      type: type || 'text',
      content,
      meta: meta || {},
      timestamp: Date.now(),
      readBy: [stoneId]
    };

    conv.messages.push(msg);

    // Notify participants
    conv.participants.forEach(pid => {
      const p = stones.get(pid);
      if (p && p.socketId) {
        io.to(p.socketId).emit('new-message', { convId, message: msg });
        io.to(p.socketId).emit('conversations-update', getStoneConversations(pid));
      }
    });

    callback({ success: true, message: msg });
  });

  // -------- CREATE CIRCLE --------
  socket.on('create-circle', ({ name, participants }, callback) => {
    const stoneId = socket.stoneId;
    if (!stoneId) return callback({ success: false });

    const allParticipants = [...new Set([stoneId, ...participants])];
    const convId = 'circle_' + uuidv4();

    const conv = {
      id: convId,
      type: 'circle',
      name: name || 'Untitled Circle',
      avatar: '⭕',
      participants: allParticipants,
      messages: [],
      createdAt: Date.now(),
      creator: stoneId
    };

    conversations.set(convId, conv);

    // Notify all participants
    allParticipants.forEach(pid => {
      const p = stones.get(pid);
      if (p && p.socketId) {
        io.to(p.socketId).emit('conversations-update', getStoneConversations(pid));
      }
    });

    callback({ success: true, conversation: conv });
  });

  // -------- START DM --------
  socket.on('start-dm', ({ stoneId: otherId }, callback) => {
    const myId = socket.stoneId;
    if (!myId) return callback({ success: false });
    if (!stones.has(otherId)) return callback({ success: false, error: 'Stone not found' });

    const conv = getOrCreateDM(myId, otherId);
    callback({ success: true, conversation: conv });
  });

  // -------- PRESENCE --------
  socket.on('set-presence', ({ status, custom, emoji }, callback) => {
    const stoneId = socket.stoneId;
    if (!stoneId) return callback({ success: false });

    const profile = stones.get(stoneId);
    profile.presence = { status: status || 'available', custom: custom || '', emoji: emoji || '' };

    callback({ success: true });
    broadcastPresence(stoneId);
  });

  // -------- GET STONE PROFILE --------
  socket.on('get-stone', ({ stoneId }, callback) => {
    const myId = socket.stoneId;
    callback(getPublicProfile(stoneId, myId));
  });

  // -------- SEARCH STONES --------
  socket.on('search-stones', ({ query }, callback) => {
    const results = [];
    const q = query.toLowerCase();
    for (const [sid, profile] of stones.entries()) {
      if (sid.toLowerCase().includes(q) || profile.displayName.toLowerCase().includes(q)) {
        results.push(getPublicProfile(sid, socket.stoneId));
      }
    }
    callback(results.slice(0, 10));
  });

  // -------- QR / CONTACT CARD --------
  socket.on('generate-stone-qr', async (callback) => {
    const stoneId = socket.stoneId;
    if (!stoneId) return callback({ success: false });
    const profile = stones.get(stoneId);
    const data = JSON.stringify({ type: 'signalstone-stone', stoneId, displayName: profile.displayName });
    try {
      const qr = await QRCode.toDataURL(data, { width: 280, margin: 2, color: { dark: '#4df0ff', light: '#00000000' } });
      callback({ success: true, qr });
    } catch (e) {
      callback({ success: false });
    }
  });

  // -------- CALLING --------
  socket.on('call-start', ({ convId, callType, offer }) => {
    const stoneId = socket.stoneId;
    if (!stoneId) return;
    const conv = conversations.get(convId);
    if (!conv) return;

    const recipients = conv.participants.filter(p => p !== stoneId);
    const myProfile = stones.get(stoneId);

    recipients.forEach(pid => {
      const p = stones.get(pid);
      if (p && p.socketId) {
        io.to(p.socketId).emit('incoming-call', {
          from: stoneId,
          fromName: myProfile.displayName,
          fromAvatar: myProfile.avatar,
          convId,
          callType: callType || 'voice',
          offer
        });
      }
    });

    // Add call event to conversation
    const callMsg = {
      id: uuidv4(),
      sender: stoneId,
      type: 'call_event',
      content: `${myProfile.displayName} started a ${callType} call`,
      meta: { callType, status: 'started' },
      timestamp: Date.now(),
      readBy: [stoneId]
    };
    conv.messages.push(callMsg);
    recipients.forEach(pid => {
      const p = stones.get(pid);
      if (p && p.socketId) {
        io.to(p.socketId).emit('new-message', { convId, message: callMsg });
      }
    });
  });

  socket.on('call-accept', ({ from, answer }) => {
    const p = stones.get(from);
    if (p && p.socketId) {
      io.to(p.socketId).emit('call-accepted', { by: socket.stoneId, answer });
    }
  });

  socket.on('call-decline', ({ from }) => {
    const p = stones.get(from);
    if (p && p.socketId) {
      io.to(p.socketId).emit('call-declined', { by: socket.stoneId });
    }
  });

  socket.on('call-end', ({ convId, to }) => {
    const p = stones.get(to);
    if (p && p.socketId) {
      io.to(p.socketId).emit('call-ended', { by: socket.stoneId });
    }

    // Add end event
    const conv = conversations.get(convId);
    if (conv) {
      const myProfile = stones.get(socket.stoneId);
      const endMsg = {
        id: uuidv4(),
        sender: socket.stoneId,
        type: 'call_event',
        content: 'Call ended',
        meta: { status: 'ended' },
        timestamp: Date.now(),
        readBy: [socket.stoneId]
      };
      conv.messages.push(endMsg);
      conv.participants.forEach(pid => {
        const prof = stones.get(pid);
        if (prof && prof.socketId) {
          io.to(prof.socketId).emit('new-message', { convId, message: endMsg });
        }
      });
    }
  });

  socket.on('ice-candidate', ({ to, candidate }) => {
    const p = stones.get(to);
    if (p && p.socketId) {
      io.to(p.socketId).emit('ice-candidate', { from: socket.stoneId, candidate });
    }
  });

  // -------- DISCONNECT --------
  socket.on('disconnect', () => {
    const stoneId = socketToStone.get(socket.id);
    if (stoneId) {
      const profile = stones.get(stoneId);
      if (profile) {
        profile.socketId = null;
        profile.presence.status = 'offline';
        broadcastPresence(stoneId);
      }
      socketToStone.delete(socket.id);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n🪨 Signalstone v2 running at http://localhost:${PORT}`);
  console.log(`Open in multiple browsers to test\n`);
});
