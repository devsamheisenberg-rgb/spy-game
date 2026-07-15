// سيرفر لعبة "مين الجاسوس" - كل البيانات مؤقتة في الذاكرة فقط (لا يوجد قاعدة بيانات)
const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// كلمات اللعبة (كل جولة تُختار كلمة عشوائية منها)
const WORDS = [
  'مستشفى', 'مطعم', 'مدرسة', 'شاطئ', 'طائرة', 'ملعب كرة قدم', 'سينما',
  'مكتبة', 'سوق', 'حديقة', 'فندق', 'مسبح', 'محطة قطار', 'صيدلية',
  'مطار', 'بنك', 'حفلة زفاف', 'مقهى', 'متحف', 'صالة رياضية'
];

// حالة اللعبة الوحيدة (غرفة واحدة بسيطة - تُمسح تلقائياً بدون تخزين دائم)
let players = {};      // { socketId: name }
let state = 'lobby';   // lobby | playing | voting | results
let spyId = null;
let word = '';
let votes = {};         // { voterId: targetId }

function playerList() {
  return Object.entries(players).map(([id, name]) => ({ id, name }));
}

function resetGame() {
  state = 'lobby';
  spyId = null;
  word = '';
  votes = {};
}

function broadcastPlayers() {
  io.emit('players', playerList());
}

io.on('connection', (socket) => {
  socket.on('join', (name) => {
    players[socket.id] = (name || 'لاعب').toString().slice(0, 16);
    broadcastPlayers();
    socket.emit('state', state);
  });

  socket.on('start', () => {
    const ids = Object.keys(players);
    if (ids.length < 2 || ids.length > 8) return;
    if (state !== 'lobby' && state !== 'results') return;

    state = 'playing';
    votes = {};
    word = WORDS[Math.floor(Math.random() * WORDS.length)];
    spyId = ids[Math.floor(Math.random() * ids.length)];

    ids.forEach((id) => {
      io.to(id).emit('role', {
        isSpy: id === spyId,
        word: id === spyId ? null : word,
      });
    });
    io.emit('state', state);
  });

  socket.on('goToVote', () => {
    if (state !== 'playing') return;
    state = 'voting';
    io.emit('state', state);
  });

  socket.on('vote', (targetId) => {
    if (state !== 'voting') return;
    if (!players[targetId]) return;
    votes[socket.id] = targetId;

    const totalPlayers = Object.keys(players).length;
    const totalVotes = Object.keys(votes).length;
    io.emit('voteProgress', { totalVotes, totalPlayers });

    if (totalVotes >= totalPlayers) {
      // احسب النتيجة
      const tally = {};
      Object.values(votes).forEach((t) => (tally[t] = (tally[t] || 0) + 1));
      let accusedId = null;
      let max = -1;
      Object.entries(tally).forEach(([id, count]) => {
        if (count > max) {
          max = count;
          accusedId = id;
        }
      });

      const spyWon = accusedId !== spyId;
      state = 'results';
      io.emit('results', {
        spyName: players[spyId] || '؟',
        accusedName: players[accusedId] || '؟',
        word,
        spyWon,
      });
    }
  });

  socket.on('restart', () => {
    resetGame();
    io.emit('state', state);
  });

  socket.on('disconnect', () => {
    delete players[socket.id];
    delete votes[socket.id];
    broadcastPlayers();
    // لو خرج لاعب أثناء الجولة، أبسط حل: رجّع اللعبة لغرفة الانتظار
    if (state !== 'lobby' && Object.keys(players).length < 2) {
      resetGame();
      io.emit('state', state);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`السيرفر شغال على المنفذ ${PORT}`);
});
