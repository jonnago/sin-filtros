const crypto = require("crypto");
const http = require("http");
const os = require("os");
const path = require("path");
const express = require("express");
const QRCode = require("qrcode");
const { Server } = require("socket.io");

const { QUESTIONS, CONFESSIONS, LIGHTNING_CARDS, TEAM_QUESTIONS, AVATARS } = require("./questions");
const {
  formatDrinks,
  questionBadge,
  shuffle,
  drawNoRepeat,
  rollSurprise,
  computeResults,
  juryOutcome,
  computeStartTarget,
  balancedTeams,
  buildTeamQuestionText,
  resolveTeamTurn,
  insertNearTop,
  computePartySummary
} = require("./gameLogic");

const VALID_MODES = new Set(["salseo", "picante", "caos"]);
const VALID_GAME_TYPES = new Set(["classic", "teams"]);
const VALID_TEAMS = new Set(["red", "blue"]);
const VALID_DEBUG_SURPRISES = new Set(["kamikaze", "confiesa", "caza_traidor", "relampago", "post", "none"]);
const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const ROOM_IDLE_EXPIRE_MS = 30 * 60 * 1000;
const SUSPENSE_MS = 3000;
const INFILTRATE_LIMIT = 3;

function makeEmptyStats() {
  return {
    classicRoundsPlayed: 0,
    votesReceived: 0,
    betrayals: 0,
    selfVotes: 0,
    teamYesCount: 0,
    teamRoundsPlayed: 0
  };
}

function getLanIp() {
  const ifaces = os.networkInterfaces();
  const skipNameRe = /vEthernet|WSL|VirtualBox|VMware|Hyper-V|Loopback|docker|vbox|Bluetooth/i;
  const wifiNameRe = /wi-?fi|wlan|wireless/i;
  const candidates = [];

  for (const [name, entries] of Object.entries(ifaces)) {
    if (!entries || skipNameRe.test(name)) continue;
    for (const info of entries) {
      const isV4 = info.family === "IPv4" || info.family === 4;
      if (!isV4 || info.internal) continue;
      if (info.address.startsWith("169.254.")) continue;
      candidates.push({ name, address: info.address });
    }
  }

  const wifi = candidates.find((c) => wifiNameRe.test(c.name));
  if (wifi) return wifi.address;
  if (candidates.length > 0) return candidates[0].address;
  return "localhost";
}

function normalizeName(raw) {
  return String(raw || "").trim().replace(/\s+/g, " ");
}

function isValidName(name) {
  const len = Array.from(name).length;
  return len >= 1 && len <= 16;
}

function validAvatar(av) {
  return AVATARS.includes(av) ? av : AVATARS[0];
}

function resolveBaseUrlFromHeaders(headers = {}, { protocol = "http", fallbackBaseUrl = "", env = process.env } = {}) {
  if (env.PUBLIC_URL && String(env.PUBLIC_URL).trim()) {
    return String(env.PUBLIC_URL).trim().replace(/\/+$/, "");
  }

  const host = String(headers["x-forwarded-host"] || headers.host || "")
    .split(",")[0]
    .trim();
  const isLocalLoopback = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);
  const isPrivateLan = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(host);
  const isProd = Boolean(env.RENDER) || env.NODE_ENV === "production";

  if (host && (!isLocalLoopback || isProd)) {
    const forwardedProto = String(headers["x-forwarded-proto"] || "")
      .split(",")[0]
      .trim()
      .toLowerCase();
    let proto;
    if (isProd && !isLocalLoopback && !isPrivateLan && !forwardedProto) {
      proto = "https";
    } else if (forwardedProto === "https" || forwardedProto === "http") {
      proto = forwardedProto;
    } else if (isProd && !isLocalLoopback && !isPrivateLan) {
      proto = "https";
    } else {
      proto = protocol || "http";
    }
    return `${proto}://${host}`;
  }

  return fallbackBaseUrl;
}

function createApp({ debug = false, rng = Math.random, hostGraceMs = 30000 } = {}) {
  const app = express();
  app.set("trust proxy", 1);
  const httpServer = http.createServer(app);
  const io = new Server(httpServer);
  const rooms = new Map();
  let listeningPort = null;

  function getBaseUrl() {
    if (process.env.PUBLIC_URL) {
      return process.env.PUBLIC_URL.replace(/\/+$/, "");
    }
    const port = listeningPort || Number(process.env.PORT) || 3000;
    return `http://${getLanIp()}:${port}`;
  }

  function getRequestBaseUrl(req) {
    return resolveBaseUrlFromHeaders(req.headers || {}, {
      protocol: req.protocol,
      fallbackBaseUrl: getBaseUrl()
    });
  }

  function getSocketBaseUrl(socket) {
    const handshake = (socket && socket.handshake) || {};
    return resolveBaseUrlFromHeaders(handshake.headers || {}, {
      protocol: handshake.secure ? "https" : "http",
      fallbackBaseUrl: getBaseUrl()
    });
  }

  app.use(express.static(path.join(__dirname, "public")));

  app.get("/api/qr/:code", async (req, res) => {
    const code = String(req.params.code || "").toUpperCase();
    if (!/^[A-Z]{4}$/.test(code)) {
      res.status(400).json({ error: "INVALID_CODE" });
      return;
    }
    try {
      const targetUrl = `${getRequestBaseUrl(req)}/?room=${code}`;
      const buf = await QRCode.toBuffer(targetUrl, { width: 320, margin: 1 });
      res.setHeader("Content-Type", "image/png");
      res.setHeader("Cache-Control", "no-store");
      res.send(buf);
    } catch {
      res.status(500).json({ error: "QR_ERROR" });
    }
  });

  app.get("/api/info", (req, res) => {
    res.json({ baseUrl: getRequestBaseUrl(req) });
  });

  function makeRoomCode() {
    for (let attempt = 0; attempt < 500; attempt++) {
      let code = "";
      for (let i = 0; i < 4; i++) {
        code += ROOM_ALPHABET[Math.floor(rng() * ROOM_ALPHABET.length)];
      }
      if (!rooms.has(code)) return code;
    }
    throw new Error("ROOM_CODE_EXHAUSTED");
  }

  function activePlayers(room) {
    return Array.from(room.players.values())
      .filter((p) => !p.left)
      .sort((a, b) => a.joinedAt - b.joinedAt);
  }

  function connectedActivePlayers(room) {
    return activePlayers(room).filter((p) => p.connected);
  }

  function consumeInfiltratedTicket(room, item) {
    if (!item || !room.infiltratedTickets) return;
    const authorId = room.infiltratedTickets.get(item);
    if (!authorId) return;
    room.infiltratedTickets.delete(item);
    const curCount = room.infiltratedQuota.get(authorId) || 0;
    if (curCount <= 1) room.infiltratedQuota.delete(authorId);
    else room.infiltratedQuota.set(authorId, curCount - 1);
  }

  function resetDecksForMode(room, { clearInfiltrated = false } = {}) {
    const m = room.mode;
    const pendingClassic = clearInfiltrated
      ? []
      : (room.decks.questions || []).filter((q) => q && q.isInfiltrated);
    const pendingTeam = clearInfiltrated
      ? []
      : (room.decks.teamQuestions || []).filter((q) => q && q.isInfiltrated);

    let qDeck = shuffle([...QUESTIONS[m]], rng);
    for (const inf of pendingClassic) {
      qDeck = insertNearTop(qDeck, inf, rng);
    }
    room.decks.questions = qDeck;
    room.decks.confessions = shuffle([...CONFESSIONS[m]], rng);
    room.decks.lightning = shuffle([...LIGHTNING_CARDS[m]], rng);

    let tDeck = shuffle([...TEAM_QUESTIONS[m]], rng);
    for (const inf of pendingTeam) {
      tDeck = insertNearTop(tDeck, inf, rng);
    }
    room.decks.teamQuestions = tDeck;
  }

  function drawQuestion(room) {
    const source = QUESTIONS[room.mode];
    const { item, deck } = drawNoRepeat(room.decks.questions, source, room.last.q, (x) => x.text, rng);
    room.decks.questions = deck;
    room.last.q = item.text;
    consumeInfiltratedTicket(room, item);
    return item;
  }

  function drawTeamQuestion(room) {
    const source = TEAM_QUESTIONS[room.mode];
    const { item, deck } = drawNoRepeat(room.decks.teamQuestions, source, room.last.tq, (x) => x.plural, rng);
    room.decks.teamQuestions = deck;
    room.last.tq = item.plural;
    consumeInfiltratedTicket(room, item);
    return item;
  }

  function pickSmallestTeam(room) {
    const list = activePlayers(room);
    const redCount = list.filter((p) => p.team === "red").length;
    const blueCount = list.filter((p) => p.team === "blue").length;
    return redCount <= blueCount ? "red" : "blue";
  }

  function assignMissingTeams(room) {
    const list = activePlayers(room);
    let redCount = list.filter((p) => p.team === "red").length;
    let blueCount = list.filter((p) => p.team === "blue").length;
    for (const p of list) {
      if (p.team !== "red" && p.team !== "blue") {
        if (redCount <= blueCount) {
          p.team = "red";
          redCount += 1;
        } else {
          p.team = "blue";
          blueCount += 1;
        }
      }
    }
  }

  function drawConfession(room) {
    const source = CONFESSIONS[room.mode];
    const { item, deck } = drawNoRepeat(room.decks.confessions, source, room.last.c, (x) => x, rng);
    room.decks.confessions = deck;
    room.last.c = item;
    return item;
  }

  function drawLightning(room) {
    const source = LIGHTNING_CARDS[room.mode];
    const { item, deck } = drawNoRepeat(room.decks.lightning, source, room.last.l, (x) => x.title, rng);
    room.decks.lightning = deck;
    room.last.l = item.title;
    return item;
  }

  function buildPublicSurprise(room, playerId) {
    const cur = room.current;
    if (!cur) return { publicSurprise: null, privateCard: null, juryCard: null };

    if (room.phase === "lightning") {
      return { publicSurprise: { type: "relampago" }, privateCard: null, juryCard: null };
    }

    if (room.phase === "question" || room.phase === "suspense") {
      return {
        publicSurprise: cur.surpriseType === "kamikaze" ? { type: "kamikaze", status: "active" } : null,
        privateCard: null,
        juryCard: null
      };
    }

    if (room.phase === "results" && cur.surpriseState) {
      const s = cur.surpriseState;
      if (s.type === "kamikaze") {
        return {
          publicSurprise: { type: "kamikaze", status: s.status, success: Boolean(s.success) },
          privateCard: null,
          juryCard: null
        };
      }

      if (s.type === "confiesa") {
        const winner = room.players.get(s.winnerId);
        const jurors = connectedActivePlayers(room).filter((p) => p.id !== s.winnerId);
        let saved = 0;
        let failed = 0;
        for (const j of jurors) {
          if (!s.verdicts.has(j.id)) continue;
          if (s.verdicts.get(j.id) === true) saved += 1;
          else failed += 1;
        }
        const me = room.players.get(playerId);
        const publicSurprise = {
          type: "confiesa",
          status: s.status,
          winnerId: s.winnerId,
          winnerName: winner ? winner.name : "",
          confession: s.status === "judging" || s.status === "resolved" ? s.confession : null,
          jury: { saved, failed, total: jurors.length },
          outcome: s.outcome
        };
        const privateCard =
          playerId === s.winnerId && s.status === "offered"
            ? { kind: "confession-offer" }
            : null;
        const juryCard =
          playerId !== s.winnerId && me && !me.left && s.status === "judging"
            ? {
                kind: "jury",
                yourVerdict: s.verdicts.has(playerId) ? s.verdicts.get(playerId) : null
              }
            : null;
        return { publicSurprise, privateCard, juryCard };
      }

      if (s.type === "caza_traidor") {
        const winner = room.players.get(s.winnerId);
        const publicSurprise = {
          type: "caza_traidor",
          status: s.status,
          winnerId: s.winnerId,
          winnerName: winner ? winner.name : "",
          resultText: s.resultText,
          caught: s.caught
        };
        const privateCard =
          playerId === s.winnerId && s.status === "picking"
            ? {
                kind: "traitor-pick",
                suspects: cur.roundPlayerIds
                  .filter((id) => id !== s.winnerId)
                  .map((id) => room.players.get(id))
                  .filter(Boolean)
                  .map((p) => ({ id: p.id, name: p.name, avatar: p.avatar }))
              }
            : null;
        return { publicSurprise, privateCard, juryCard: null };
      }
    }

    return { publicSurprise: null, privateCard: null, juryCard: null };
  }

  function buildStateFor(room, playerId) {
    const me = room.players.get(playerId);
    const cur = room.current;
    const list = activePlayers(room);
    const isTeamCur = Boolean(cur && cur.kind === "team");
    const isEligible = Boolean(cur && !isTeamCur && cur.eligibleVoterIds && cur.eligibleVoterIds.includes(playerId));
    const hasVoted = Boolean(cur && !isTeamCur && cur.voteDetails && cur.voteDetails.has(playerId));
    const isActiveTeam = Boolean(cur && isTeamCur && cur.memberIds.includes(playerId));
    const hasAnswered = Boolean(cur && isTeamCur && cur.answers.has(playerId));
    const { publicSurprise, privateCard, juryCard } = buildPublicSurprise(room, playerId);

    const redSize = list.filter((p) => p.team === "red").length;
    const blueSize = list.filter((p) => p.team === "blue").length;

    return {
      serverNow: Date.now(),
      code: room.code,
      phase: room.phase,
      round: room.round,
      gameType: room.gameType,
      mode: room.mode,
      surpriseEnabled: room.surpriseEnabled,
      joinUrl: `${room.baseUrl || getBaseUrl()}/?room=${room.code}`,
      qrUrl: `/api/qr/${room.code}`,
      you: {
        id: me.id,
        isHost: room.hostId === me.id,
        name: me.name,
        avatar: me.avatar,
        drinks: me.drinks,
        team: me.team,
        isEligible,
        hasVoted,
        isActiveTeam,
        hasAnswered
      },
      players: list.map((p) => {
        const entry = {
          id: p.id,
          name: p.name,
          avatar: p.avatar,
          drinks: p.drinks,
          team: p.team,
          connected: p.connected,
          isHost: room.hostId === p.id,
          inRound: cur
            ? isTeamCur
              ? cur.memberIds.includes(p.id)
              : cur.roundPlayerIds.includes(p.id)
            : false
        };
        if (room.phase === "question" && cur && cur.voteDetails) {
          entry.hasVoted = cur.voteDetails.has(p.id);
        }
        return entry;
      }),
      question:
        cur &&
        !isTeamCur &&
        cur.question &&
        (room.phase === "question" || room.phase === "suspense" || room.phase === "results")
          ? {
              text: cur.question.text,
              isInfiltrated: Boolean(cur.question.isInfiltrated)
            }
          : null,
      voteTargets:
        room.phase === "question" && cur && !isTeamCur
          ? cur.roundPlayerIds
              .map((id) => room.players.get(id))
              .filter(Boolean)
              .map((p) => ({ id: p.id, name: p.name, avatar: p.avatar }))
          : [],
      voteProgress:
        room.phase === "question" && cur && !isTeamCur
          ? { voted: cur.voteDetails.size, total: cur.eligibleVoterIds.length }
          : { voted: 0, total: 0 },
      countdownEndsAt: room.phase === "suspense" && cur ? cur.countdownEndsAt : null,
      results:
        room.phase === "results" && cur && cur.results
          ? {
              winnerIds: cur.results.winnerIds,
              drinks: cur.question ? cur.question.drinks : cur.results.drinksEach,
              drinksEach: cur.results.drinksEach,
              isBomb: cur.results.drinksEach >= 4 && !cur.results.pillSaved && !cur.results.kamikaze,
              tag: cur.results.tag,
              pill: cur.results.pill,
              pillSaved: Boolean(cur.results.pillSaved),
              kamikaze: Boolean(cur.results.kamikaze),
              isTie: Boolean(cur.results.isTie),
              isUnanimous: Boolean(cur.results.isUnanimous),
              bars: cur.results.bars.map((b) => ({ id: b.id, count: b.count, pct: b.pct }))
            }
          : null,
      surprise: publicSurprise,
      privateCard,
      juryCard,
      lightning:
        room.phase === "lightning" && cur && cur.lightning
          ? { title: cur.lightning.title, text: cur.lightning.text }
          : null,
      teamGame: room.teamGame
        ? {
            startTarget: room.teamGame.startTarget,
            red: { currentTarget: room.teamGame.red.currentTarget, size: redSize },
            blue: { currentTarget: room.teamGame.blue.currentTarget, size: blueSize },
            activeTeam: room.teamGame.activeTeam,
            winner: room.teamGame.winner
          }
        : null,
      teamTurn:
        isTeamCur && (room.phase === "teamTurn" || room.phase === "suspense")
          ? {
              activeTeam: cur.activeTeam,
              target: cur.target,
              questionText: cur.questionText,
              isInfiltrated: Boolean(cur.question && cur.question.isInfiltrated),
              answered: cur.answers.size,
              total: cur.memberIds.length,
              answeredIds: Array.from(cur.answers.keys()),
              memberIds: cur.memberIds
            }
          : null,
      teamReveal:
        isTeamCur && room.phase === "teamReveal" && cur.reveal
          ? {
              activeTeam: cur.reveal.activeTeam,
              target: cur.reveal.target,
              questionText: cur.reveal.questionText,
              isInfiltrated: Boolean(cur.reveal.isInfiltrated),
              yesCount: cur.reveal.yesCount,
              yesIds: cur.reveal.yesIds,
              noIds: cur.reveal.noIds,
              success: cur.reveal.success,
              drinksEach: cur.reveal.drinksEach,
              streak: cur.reveal.streak,
              nextTeam: cur.reveal.nextTeam,
              nextTarget: cur.reveal.nextTarget
            }
          : null,
      teamVictory:
        isTeamCur && room.phase === "teamVictory" && cur.reveal
          ? {
              winner: cur.reveal.winner,
              loser: cur.reveal.loser,
              loserDrinks: cur.reveal.loserDrinks,
              activeTeam: cur.reveal.activeTeam,
              target: cur.reveal.target,
              yesCount: cur.reveal.yesCount,
              yesIds: cur.reveal.yesIds,
              noIds: cur.reveal.noIds
            }
          : null,
      partySummary: room.phase === "partySummary" ? room.partySummary : null
    };
  }

  function broadcast(room) {
    room.lastActivity = Date.now();
    for (const p of room.players.values()) {
      if (!p.left && p.socketId) {
        io.to(p.socketId).emit("room:state", buildStateFor(room, p.id));
      }
    }
  }

  function emitRoomFx(room, type) {
    for (const p of room.players.values()) {
      if (!p.left && p.socketId) {
        io.to(p.socketId).emit("fx", { type });
      }
    }
  }

  function emitRoomToast(room, message) {
    for (const p of room.players.values()) {
      if (!p.left && p.socketId) {
        io.to(p.socketId).emit("room:toast", { message });
      }
    }
  }

  function clearHostGraceTimer(room) {
    if (room.hostGraceTimer) {
      clearTimeout(room.hostGraceTimer);
      room.hostGraceTimer = null;
    }
  }

  function deleteRoom(room) {
    if (room.timer) {
      clearTimeout(room.timer);
      room.timer = null;
    }
    clearHostGraceTimer(room);
    for (const p of room.players.values()) {
      if (p.socketId) {
        io.to(p.socketId).emit("room:closed");
      }
    }
    rooms.delete(room.code);
  }

  function startSuspense(room) {
    if ((room.phase !== "question" && room.phase !== "teamTurn") || !room.current) return;
    if (room.timer) {
      clearTimeout(room.timer);
      room.timer = null;
    }
    room.phase = "suspense";
    room.current.countdownEndsAt = Date.now() + SUSPENSE_MS;
    broadcast(room);

    room.timer = setTimeout(() => {
      room.timer = null;
      finishRound(room);
    }, SUSPENSE_MS);
  }

  function finishTeamRound(room) {
    const cur = room.current;
    const res = resolveTeamTurn({
      target: cur.target,
      answers: cur.answers,
      memberIds: cur.memberIds
    });

    for (const id of cur.memberIds) {
      const p = room.players.get(id);
      if (!p) continue;
      p.stats.teamRoundsPlayed += 1;
      if (cur.answers.get(id) === true) {
        p.stats.teamYesCount += 1;
      }
    }

    const isInfiltrated = Boolean(cur.question && cur.question.isInfiltrated);

    if (res.victory) {
      const winner = cur.activeTeam;
      const loser = winner === "red" ? "blue" : "red";
      for (const p of activePlayers(room)) {
        if (p.team === loser) p.drinks += 3;
      }
      room.teamGame.winner = winner;
      cur.reveal = {
        ...res,
        activeTeam: cur.activeTeam,
        target: cur.target,
        questionText: cur.questionText,
        isInfiltrated,
        streak: false,
        nextTeam: null,
        nextTarget: null,
        winner,
        loser,
        loserDrinks: 3
      };
      room.phase = "teamVictory";
      emitRoomFx(room, "team-victory");
      broadcast(room);
      return;
    }

    if (res.success) {
      const nextTarget = cur.target - 1;
      room.teamGame[cur.activeTeam].currentTarget = nextTarget;
      cur.reveal = {
        ...res,
        activeTeam: cur.activeTeam,
        target: cur.target,
        questionText: cur.questionText,
        isInfiltrated,
        streak: true,
        nextTeam: cur.activeTeam,
        nextTarget
      };
      room.phase = "teamReveal";
      emitRoomFx(room, "team-success");
      broadcast(room);
      return;
    }

    for (const id of cur.memberIds) {
      const p = room.players.get(id);
      if (p && !p.left) p.drinks += res.drinksEach;
    }
    const nextTeam = cur.activeTeam === "red" ? "blue" : "red";
    room.teamGame.activeTeam = nextTeam;
    cur.reveal = {
      ...res,
      activeTeam: cur.activeTeam,
      target: cur.target,
      questionText: cur.questionText,
      isInfiltrated,
      streak: false,
      nextTeam,
      nextTarget: room.teamGame[nextTeam].currentTarget
    };
    room.phase = "teamReveal";
    emitRoomFx(room, "team-fail");
    broadcast(room);
  }

  function finishRound(room) {
    if (room.phase !== "suspense" || !room.current) return;
    const cur = room.current;
    if (cur.kind === "team") {
      finishTeamRound(room);
      return;
    }

    const r = computeResults({
      question: cur.question,
      voteDetails: cur.voteDetails,
      eligibleVoterIds: cur.eligibleVoterIds,
      roundPlayerIds: cur.roundPlayerIds,
      surpriseType: cur.surpriseType
    });

    for (const id of cur.roundPlayerIds) {
      const p = room.players.get(id);
      if (p) p.stats.classicRoundsPlayed += 1;
    }
    for (const [voterId, targetId] of cur.voteDetails.entries()) {
      const voter = room.players.get(voterId);
      const target = room.players.get(targetId);
      if (target) target.stats.votesReceived += 1;
      if (voter) {
        if (voterId === targetId) {
          voter.stats.selfVotes += 1;
        } else if (r.winnerIds.includes(targetId)) {
          voter.stats.betrayals += 1;
        }
      }
    }

    for (const [id, delta] of Object.entries(r.deltas)) {
      const p = room.players.get(id);
      if (p && delta) p.drinks += delta;
    }
    cur.results = r;

    if (cur.surpriseType === "post" || cur.surpriseType === "confiesa" || cur.surpriseType === "caza_traidor") {
      if (r.isTie) {
        cur.surpriseState = null;
        room.surprise.cooldown = 0;
      } else {
        let resolvedType = cur.surpriseType;
        if (resolvedType === "post") {
          resolvedType = room.postToggle % 2 === 0 ? "confiesa" : "caza_traidor";
          room.postToggle += 1;
        }
        const winnerId = r.winnerIds[0];
        if (resolvedType === "confiesa") {
          cur.surpriseState = {
            type: "confiesa",
            status: "offered",
            winnerId,
            confession: null,
            verdicts: new Map(),
            outcome: null
          };
        } else {
          cur.surpriseState = {
            type: "caza_traidor",
            status: "picking",
            winnerId,
            suspectId: null,
            caught: null,
            resultText: null
          };
        }
        emitRoomFx(room, "surprise-reveal");
      }
    } else if (cur.surpriseType === "kamikaze") {
      cur.surpriseState = {
        type: "kamikaze",
        status: "resolved",
        success: r.kamikaze
      };
    }

    room.phase = "results";
    emitRoomFx(room, r.drinksEach >= 4 && !r.kamikaze ? "results-bomb" : "results");
    broadcast(room);
  }

  function startTeamTurn(room) {
    if (room.timer) {
      clearTimeout(room.timer);
      room.timer = null;
    }
    room.round += 1;
    const activeTeam = room.teamGame.activeTeam;
    const memberIds = activePlayers(room)
      .filter((p) => p.team === activeTeam)
      .map((p) => p.id);

    if (memberIds.length === 0) {
      room.phase = "lobby";
      room.current = null;
      room.teamGame = null;
      broadcast(room);
      return;
    }

    const target = Math.max(1, Math.min(room.teamGame[activeTeam].currentTarget, memberIds.length));
    room.teamGame[activeTeam].currentTarget = target;
    const question = drawTeamQuestion(room);
    const questionText = buildTeamQuestionText(question, target);

    room.current = {
      kind: "team",
      activeTeam,
      target,
      question,
      questionText,
      memberIds,
      answers: new Map(),
      countdownEndsAt: null,
      reveal: null
    };
    room.phase = "teamTurn";
    broadcast(room);
  }

  function startRound(room) {
    if (room.timer) {
      clearTimeout(room.timer);
      room.timer = null;
    }
    room.round += 1;

    let surpriseType = null;
    if (debug && room.debugQueue.length > 0) {
      const raw = room.debugQueue.shift();
      surpriseType = raw === "none" ? null : raw;
    } else {
      const rolled = rollSurprise(room.surprise, rng);
      surpriseType = rolled.type;
      room.surprise = rolled.state;
    }

    if (surpriseType === "relampago") {
      const card = drawLightning(room);
      room.current = {
        kind: "classic",
        question: null,
        surpriseType: "relampago",
        roundPlayerIds: [],
        eligibleVoterIds: [],
        voteDetails: new Map(),
        results: null,
        surpriseState: null,
        countdownEndsAt: null,
        lightning: card
      };
      room.phase = "lightning";
      emitRoomFx(room, "surprise-reveal");
      broadcast(room);
      return;
    }

    const question = drawQuestion(room);
    const roundPlayerIds = activePlayers(room).map((p) => p.id);
    const eligibleVoterIds = [...roundPlayerIds];
    room.current = {
      kind: "classic",
      question,
      surpriseType,
      roundPlayerIds,
      eligibleVoterIds,
      voteDetails: new Map(),
      results: null,
      surpriseState: null,
      countdownEndsAt: null,
      lightning: null
    };
    room.phase = "question";
    if (surpriseType === "kamikaze") {
      emitRoomFx(room, "surprise-reveal");
    }
    broadcast(room);
  }

  function evaluateJury(room) {
    const cur = room.current;
    if (!cur || !cur.surpriseState) return;
    const s = cur.surpriseState;
    if (s.type !== "confiesa" || s.status !== "judging") return;

    const jurorIds = connectedActivePlayers(room)
      .filter((p) => p.id !== s.winnerId)
      .map((p) => p.id);
    const outcome = juryOutcome(s.verdicts, jurorIds);
    if (!outcome) return;

    s.status = "resolved";
    s.outcome = outcome;
    const winner = room.players.get(s.winnerId);
    const drinksEach = cur.results.drinksEach;

    if (outcome === "saved") {
      if (winner) winner.drinks = Math.max(0, winner.drinks - drinksEach);
      cur.results.pill = "😇 ¡SALVADO! 0 TRAGOS";
      cur.results.pillSaved = true;
      emitRoomFx(room, "success");
    } else {
      if (winner) winner.drinks += 1;
      cur.results.pill = `🍺 BEBE ${formatDrinks(drinksEach + 1, true)}`;
      cur.results.pillSaved = false;
      emitRoomFx(room, "fail");
    }
  }

  function bindHandler(socket, event, fn) {
    socket.on(event, (payload, cb) => {
      const ack = typeof cb === "function" ? cb : () => {};
      try {
        fn(payload || {}, ack);
      } catch (err) {
        ack({ ok: false, error: "INVALID" });
      }
    });
  }

  function getSessionContext(socket) {
    const { roomCode, playerId } = socket.data || {};
    if (!roomCode || !playerId) return null;
    const room = rooms.get(roomCode);
    if (!room) return null;
    const player = room.players.get(playerId);
    if (!player || player.left || player.socketId !== socket.id) return null;
    return { room, player };
  }

  io.on("connection", (socket) => {
    bindHandler(socket, "room:create", (payload, ack) => {
      const name = normalizeName(payload.name);
      if (!isValidName(name)) {
        ack({ ok: false, error: "INVALID_NAME" });
        return;
      }
      const avatar = validAvatar(payload.avatar);
      const code = makeRoomCode();
      const playerId = crypto.randomBytes(6).toString("hex");
      const token = crypto.randomUUID();
      const now = Date.now();

      const debugQueue =
        debug && typeof payload.debugSurprise === "string"
          ? payload.debugSurprise
              .split(",")
              .map((s) => s.trim())
              .filter((s) => VALID_DEBUG_SURPRISES.has(s))
          : [];
      const debugTeamStarter =
        debug && VALID_TEAMS.has(payload.debugTeamStarter) ? payload.debugTeamStarter : null;

      const player = {
        id: playerId,
        token,
        name,
        avatar,
        drinks: 0,
        stats: makeEmptyStats(),
        team: null,
        socketId: socket.id,
        connected: true,
        left: false,
        joinedAt: now,
        disconnectedAt: null
      };

      const room = {
        code,
        baseUrl: getSocketBaseUrl(socket),
        hostId: playerId,
        gameType: "classic",
        mode: "picante",
        surpriseEnabled: true,
        phase: "lobby",
        round: 0,
        players: new Map([[playerId, player]]),
        decks: { questions: [], confessions: [], lightning: [], teamQuestions: [] },
        last: { q: null, c: null, l: null, tq: null },
        infiltratedQuota: new Map(),
        infiltratedTickets: new WeakMap(),
        surprise: { enabled: true, cooldown: 0, categoryIndex: 0 },
        postToggle: 0,
        debugQueue,
        debugTeamStarter,
        teamGame: null,
        partySummary: null,
        current: null,
        timer: null,
        hostGraceTimer: null,
        lastActivity: now
      };
      resetDecksForMode(room);
      rooms.set(code, room);

      socket.data.roomCode = code;
      socket.data.playerId = playerId;
      ack({ ok: true, roomCode: code, playerId, token });
      broadcast(room);
    });

    bindHandler(socket, "room:join", (payload, ack) => {
      const code = String(payload.roomCode || "").trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        ack({ ok: false, error: "ROOM_NOT_FOUND" });
        return;
      }
      const name = normalizeName(payload.name);
      if (!isValidName(name)) {
        ack({ ok: false, error: "INVALID_NAME" });
        return;
      }
      const lower = name.toLowerCase();
      if (activePlayers(room).some((p) => p.name.toLowerCase() === lower)) {
        ack({ ok: false, error: "NAME_TAKEN" });
        return;
      }

      const avatar = validAvatar(payload.avatar);
      const playerId = crypto.randomBytes(6).toString("hex");
      const token = crypto.randomUUID();
      const assignedTeam = room.gameType === "teams" ? pickSmallestTeam(room) : null;
      const player = {
        id: playerId,
        token,
        name,
        avatar,
        drinks: 0,
        stats: makeEmptyStats(),
        team: assignedTeam,
        socketId: socket.id,
        connected: true,
        left: false,
        joinedAt: Date.now(),
        disconnectedAt: null
      };

      room.players.set(playerId, player);
      socket.data.roomCode = code;
      socket.data.playerId = playerId;
      ack({ ok: true, roomCode: code, playerId, token });
      broadcast(room);
    });

    bindHandler(socket, "session:resume", (payload, ack) => {
      const code = String(payload.roomCode || "").trim().toUpperCase();
      const room = rooms.get(code);
      const player = room ? room.players.get(payload.playerId) : null;
      if (!room || !player || player.left || !payload.token || player.token !== payload.token) {
        ack({ ok: false, error: "EXPIRED" });
        return;
      }
      player.socketId = socket.id;
      player.connected = true;
      player.disconnectedAt = null;
      if (player.id === room.hostId) {
        clearHostGraceTimer(room);
      }
      socket.data.roomCode = code;
      socket.data.playerId = player.id;
      ack({ ok: true, roomCode: code, playerId: player.id });
      broadcast(room);
    });

    bindHandler(socket, "room:leave", (_payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) {
        ack({ ok: false, error: "INVALID" });
        return;
      }
      const { room, player } = ctx;
      socket.data.roomCode = null;
      socket.data.playerId = null;

      if (room.phase === "lobby") {
        room.players.delete(player.id);
      } else {
        player.left = true;
        player.connected = false;
        player.socketId = null;
        if (room.phase === "question" && room.current && room.current.kind !== "team") {
          const cur = room.current;
          if (!cur.voteDetails.has(player.id)) {
            cur.eligibleVoterIds = cur.eligibleVoterIds.filter((id) => id !== player.id);
          }
        } else if (room.phase === "teamTurn" && room.current && room.current.kind === "team") {
          const cur = room.current;
          if (!cur.answers.has(player.id)) {
            cur.memberIds = cur.memberIds.filter((id) => id !== player.id);
          }
          if (room.teamGame && player.team && room.teamGame[player.team]) {
            const teamSize = activePlayers(room).filter((p) => p.team === player.team).length;
            room.teamGame[player.team].currentTarget = Math.max(1, Math.min(room.teamGame[player.team].currentTarget, teamSize || 1));
            if (player.team === cur.activeTeam && cur.memberIds.length > 0) {
              cur.target = Math.max(1, Math.min(cur.target, cur.memberIds.length));
              cur.questionText = buildTeamQuestionText(cur.question, cur.target);
            }
          }
        }
      }

      const remaining = activePlayers(room);
      if (remaining.length === 0) {
        deleteRoom(room);
        ack({ ok: true });
        return;
      }

      if (room.hostId === player.id) {
        clearHostGraceTimer(room);
        const nextHost = connectedActivePlayers(room)[0] || remaining[0];
        room.hostId = nextHost.id;
        emitRoomToast(room, `👑 ${nextHost.name} es el nuevo Host de la sala`);
      }

      if (
        room.phase === "question" &&
        room.current &&
        room.current.kind !== "team" &&
        room.current.eligibleVoterIds.length > 0 &&
        room.current.voteDetails.size === room.current.eligibleVoterIds.length
      ) {
        ack({ ok: true });
        startSuspense(room);
        return;
      }

      if (room.phase === "teamTurn" && room.current && room.current.kind === "team") {
        if (room.current.memberIds.length === 0) {
          const redN = remaining.filter((p) => p.team === "red").length;
          const blueN = remaining.filter((p) => p.team === "blue").length;
          if (redN === 0 || blueN === 0) {
            room.phase = "lobby";
            room.current = null;
            room.teamGame = null;
            ack({ ok: true });
            broadcast(room);
            return;
          }
          room.teamGame.activeTeam = room.teamGame.activeTeam === "red" ? "blue" : "red";
          ack({ ok: true });
          startTeamTurn(room);
          return;
        }
        if (room.current.answers.size === room.current.memberIds.length) {
          ack({ ok: true });
          startSuspense(room);
          return;
        }
      }

      if (room.phase === "results") {
        evaluateJury(room);
      }

      ack({ ok: true });
      broadcast(room);
    });

    bindHandler(socket, "host:updateSettings", (payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) return ack({ ok: false, error: "INVALID" });
      const { room, player } = ctx;
      if (room.hostId !== player.id) return ack({ ok: false, error: "NOT_HOST" });
      if (room.phase !== "lobby") return ack({ ok: false, error: "INVALID" });

      if (payload.gameType !== undefined) {
        if (!VALID_GAME_TYPES.has(payload.gameType)) return ack({ ok: false, error: "INVALID" });
        room.gameType = payload.gameType;
        if (room.gameType === "teams") {
          assignMissingTeams(room);
        }
      }
      if (payload.mode !== undefined) {
        if (!VALID_MODES.has(payload.mode)) return ack({ ok: false, error: "INVALID" });
        if (room.mode !== payload.mode) {
          room.mode = payload.mode;
          room.last = { q: null, c: null, l: null, tq: null };
          resetDecksForMode(room);
        }
      }
      if (payload.surpriseEnabled !== undefined) {
        const enabled = Boolean(payload.surpriseEnabled);
        room.surpriseEnabled = enabled;
        room.surprise.enabled = enabled;
      }
      ack({ ok: true });
      broadcast(room);
    });

    bindHandler(socket, "team:choose", (payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) return ack({ ok: false, error: "INVALID" });
      const { room, player } = ctx;
      if (room.phase !== "lobby" || room.gameType !== "teams") {
        return ack({ ok: false, error: "INVALID" });
      }
      if (!VALID_TEAMS.has(payload.team)) return ack({ ok: false, error: "INVALID" });
      player.team = payload.team;
      ack({ ok: true });
      broadcast(room);
    });

    bindHandler(socket, "host:shuffleTeams", (_payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) return ack({ ok: false, error: "INVALID" });
      const { room, player } = ctx;
      if (room.hostId !== player.id) return ack({ ok: false, error: "NOT_HOST" });
      if (room.phase !== "lobby" || room.gameType !== "teams") {
        return ack({ ok: false, error: "INVALID" });
      }
      const list = activePlayers(room);
      const assigned = balancedTeams(list.map((p) => p.id), rng);
      for (const p of list) {
        p.team = assigned[p.id];
      }
      ack({ ok: true });
      broadcast(room);
    });

    bindHandler(socket, "host:start", (_payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) return ack({ ok: false, error: "INVALID" });
      const { room, player } = ctx;
      if (room.hostId !== player.id) return ack({ ok: false, error: "NOT_HOST" });
      if (room.phase !== "lobby") return ack({ ok: false, error: "INVALID" });

      const active = activePlayers(room);
      if (room.gameType === "teams") {
        const redCount = active.filter((p) => p.team === "red").length;
        const blueCount = active.filter((p) => p.team === "blue").length;
        if (active.length < 4 || redCount < 2 || blueCount < 2) {
          return ack({ ok: false, error: "TEAMS_UNBALANCED" });
        }
        const startTarget = computeStartTarget(redCount, blueCount);
        const activeTeam =
          debug && room.debugTeamStarter
            ? room.debugTeamStarter
            : rng() < 0.5
              ? "red"
              : "blue";
        room.teamGame = {
          startTarget,
          red: { currentTarget: startTarget },
          blue: { currentTarget: startTarget },
          activeTeam,
          winner: null
        };
        resetDecksForMode(room);
        room.round = 0;
        ack({ ok: true });
        startTeamTurn(room);
        return;
      }

      if (active.length < 3) return ack({ ok: false, error: "NOT_ENOUGH_PLAYERS" });

      room.teamGame = null;
      resetDecksForMode(room);
      room.round = 0;
      room.surprise.enabled = room.surpriseEnabled;
      room.surprise.cooldown = 0;
      room.surprise.categoryIndex = 0;
      ack({ ok: true });
      startRound(room);
    });

    bindHandler(socket, "host:skipQuestion", (_payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) return ack({ ok: false, error: "INVALID" });
      const { room, player } = ctx;
      if (room.hostId !== player.id) return ack({ ok: false, error: "NOT_HOST" });

      if (room.phase === "teamTurn" && room.current && room.current.kind === "team") {
        if (room.current.answers.size > 0) return ack({ ok: false, error: "INVALID" });
        room.current.question = drawTeamQuestion(room);
        room.current.questionText = buildTeamQuestionText(room.current.question, room.current.target);
        ack({ ok: true });
        broadcast(room);
        return;
      }

      if (room.phase !== "question" || !room.current || room.current.voteDetails.size > 0) {
        return ack({ ok: false, error: "INVALID" });
      }
      room.current.question = drawQuestion(room);
      ack({ ok: true });
      broadcast(room);
    });

    bindHandler(socket, "host:forceClose", (_payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) return ack({ ok: false, error: "INVALID" });
      const { room, player } = ctx;
      if (room.hostId !== player.id) return ack({ ok: false, error: "NOT_HOST" });

      if (room.phase === "teamTurn" && room.current && room.current.kind === "team") {
        if (room.current.answers.size < 1) return ack({ ok: false, error: "INVALID" });
        ack({ ok: true });
        startSuspense(room);
        return;
      }

      if (room.phase !== "question" || !room.current || room.current.voteDetails.size < 1) {
        return ack({ ok: false, error: "INVALID" });
      }
      ack({ ok: true });
      startSuspense(room);
    });

    bindHandler(socket, "team:answer", (payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) return ack({ ok: false, error: "INVALID" });
      const { room, player } = ctx;
      const cur = room.current;
      if (room.phase !== "teamTurn" || !cur || cur.kind !== "team") {
        return ack({ ok: false, error: "INVALID" });
      }
      if (!cur.memberIds.includes(player.id)) return ack({ ok: false, error: "INVALID" });
      if (cur.answers.has(player.id)) return ack({ ok: false, error: "ALREADY_VOTED" });

      cur.answers.set(player.id, Boolean(payload.yes));
      ack({ ok: true });
      io.to(socket.id).emit("fx", { type: "vote" });

      if (cur.answers.size === cur.memberIds.length) {
        startSuspense(room);
      } else {
        broadcast(room);
      }
    });

    bindHandler(socket, "vote:cast", (payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) return ack({ ok: false, error: "INVALID" });
      const { room, player } = ctx;
      const cur = room.current;
      if (room.phase !== "question" || !cur) return ack({ ok: false, error: "INVALID" });
      if (!cur.eligibleVoterIds.includes(player.id)) return ack({ ok: false, error: "INVALID" });
      if (cur.voteDetails.has(player.id)) return ack({ ok: false, error: "ALREADY_VOTED" });
      if (!cur.roundPlayerIds.includes(payload.targetId)) return ack({ ok: false, error: "INVALID" });

      cur.voteDetails.set(player.id, payload.targetId);
      ack({ ok: true });
      io.to(socket.id).emit("fx", { type: "vote" });

      if (cur.voteDetails.size === cur.eligibleVoterIds.length) {
        startSuspense(room);
      } else {
        broadcast(room);
      }
    });

    bindHandler(socket, "confession:respond", (payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) return ack({ ok: false, error: "INVALID" });
      const { room, player } = ctx;
      const cur = room.current;
      if (room.phase !== "results" || !cur || !cur.surpriseState) return ack({ ok: false, error: "INVALID" });
      const s = cur.surpriseState;
      if (s.type !== "confiesa" || s.status !== "offered" || s.winnerId !== player.id) {
        return ack({ ok: false, error: "INVALID" });
      }

      if (payload.accept) {
        s.confession = drawConfession(room);
        s.status = "judging";
        emitRoomFx(room, "surprise-reveal");
      } else {
        s.status = "resolved";
        s.outcome = "declined";
      }
      ack({ ok: true });
      broadcast(room);
    });

    bindHandler(socket, "confession:verdict", (payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) return ack({ ok: false, error: "INVALID" });
      const { room, player } = ctx;
      const cur = room.current;
      if (room.phase !== "results" || !cur || !cur.surpriseState) return ack({ ok: false, error: "INVALID" });
      const s = cur.surpriseState;
      if (s.type !== "confiesa" || s.status !== "judging" || s.winnerId === player.id) {
        return ack({ ok: false, error: "INVALID" });
      }

      s.verdicts.set(player.id, Boolean(payload.saved));
      evaluateJury(room);
      ack({ ok: true });
      broadcast(room);
    });

    bindHandler(socket, "traitor:pick", (payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) return ack({ ok: false, error: "INVALID" });
      const { room, player } = ctx;
      const cur = room.current;
      if (room.phase !== "results" || !cur || !cur.surpriseState) return ack({ ok: false, error: "INVALID" });
      const s = cur.surpriseState;
      if (s.type !== "caza_traidor" || s.status !== "picking" || s.winnerId !== player.id) {
        return ack({ ok: false, error: "INVALID" });
      }
      const suspectId = payload.suspectId;
      if (suspectId === s.winnerId || !cur.roundPlayerIds.includes(suspectId)) {
        return ack({ ok: false, error: "INVALID" });
      }

      const suspect = room.players.get(suspectId);
      const winner = room.players.get(s.winnerId);
      if (!suspect || !winner) return ack({ ok: false, error: "INVALID" });

      const caught = cur.voteDetails.get(suspectId) === s.winnerId;
      const drinksEach = cur.results.drinksEach;
      s.suspectId = suspectId;
      s.caught = caught;
      s.status = "resolved";

      if (caught) {
        suspect.drinks += drinksEach;
        s.resultText = `✅ ¡TRAIDOR CAZADO! ${suspect.name} votó a ${winner.name} y bebe ${formatDrinks(drinksEach)} con él/ella`;
        emitRoomFx(room, "success");
      } else {
        winner.drinks += 1;
        cur.results.pill = `🍺 BEBE ${formatDrinks(drinksEach + 1, true)}`;
        s.resultText = `❌ ¡FALLASTE! ${suspect.name} NO votó a ${winner.name}. ${winner.name} bebe +1 trago extra por paranoico`;
        emitRoomFx(room, "fail");
      }

      ack({ ok: true });
      broadcast(room);
    });

    bindHandler(socket, "host:skipSurprise", (_payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) return ack({ ok: false, error: "INVALID" });
      const { room, player } = ctx;
      if (room.hostId !== player.id) return ack({ ok: false, error: "NOT_HOST" });
      const cur = room.current;
      if (room.phase !== "results" || !cur || !cur.surpriseState || cur.surpriseState.status === "resolved") {
        return ack({ ok: false, error: "INVALID" });
      }
      cur.surpriseState.status = "resolved";
      cur.surpriseState.outcome = "skipped";
      ack({ ok: true });
      broadcast(room);
    });

    bindHandler(socket, "host:next", (_payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) return ack({ ok: false, error: "INVALID" });
      const { room, player } = ctx;
      if (room.hostId !== player.id) return ack({ ok: false, error: "NOT_HOST" });

      if (room.phase === "teamReveal" && room.teamGame) {
        ack({ ok: true });
        startTeamTurn(room);
        return;
      }

      if (room.phase === "lightning") {
        ack({ ok: true });
        startRound(room);
        return;
      }

      if (room.phase === "results" && room.current) {
        const s = room.current.surpriseState;
        if (s && s.status !== "resolved") {
          return ack({ ok: false, error: "SURPRISE_PENDING" });
        }
        ack({ ok: true });
        startRound(room);
        return;
      }

      ack({ ok: false, error: "INVALID" });
    });

    bindHandler(socket, "host:rematch", (_payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) return ack({ ok: false, error: "INVALID" });
      const { room, player } = ctx;
      if (room.hostId !== player.id) return ack({ ok: false, error: "NOT_HOST" });
      if (room.phase !== "teamVictory" || room.gameType !== "teams") {
        return ack({ ok: false, error: "INVALID" });
      }

      const active = activePlayers(room);
      const redCount = active.filter((p) => p.team === "red").length;
      const blueCount = active.filter((p) => p.team === "blue").length;
      if (active.length < 4 || redCount < 2 || blueCount < 2) {
        return ack({ ok: false, error: "TEAMS_UNBALANCED" });
      }

      const startTarget = computeStartTarget(redCount, blueCount);
      const activeTeam =
        debug && room.debugTeamStarter
          ? room.debugTeamStarter
          : rng() < 0.5
            ? "red"
            : "blue";
      room.teamGame = {
        startTarget,
        red: { currentTarget: startTarget },
        blue: { currentTarget: startTarget },
        activeTeam,
        winner: null
      };
      resetDecksForMode(room);
      room.round = 0;
      ack({ ok: true });
      startTeamTurn(room);
    });

    bindHandler(socket, "host:backToLobby", (_payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) return ack({ ok: false, error: "INVALID" });
      const { room, player } = ctx;
      if (room.hostId !== player.id) return ack({ ok: false, error: "NOT_HOST" });
      if (room.phase === "suspense") return ack({ ok: false, error: "INVALID" });

      if (room.timer) {
        clearTimeout(room.timer);
        room.timer = null;
      }
      room.phase = "lobby";
      room.current = null;
      room.teamGame = null;
      ack({ ok: true });
      broadcast(room);
    });

    bindHandler(socket, "host:transfer", (payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) return ack({ ok: false, error: "INVALID" });
      const { room, player } = ctx;
      if (room.hostId !== player.id) return ack({ ok: false, error: "NOT_HOST" });
      const targetId = payload.targetPlayerId;
      if (!targetId || targetId === player.id) return ack({ ok: false, error: "INVALID" });
      const target = room.players.get(targetId);
      if (!target || target.left || !target.connected) return ack({ ok: false, error: "INVALID" });

      clearHostGraceTimer(room);
      room.hostId = target.id;
      ack({ ok: true });
      emitRoomToast(room, `👑 ${target.name} es el nuevo Host de la sala`);
      broadcast(room);
    });

    bindHandler(socket, "host:endParty", (_payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) return ack({ ok: false, error: "INVALID" });
      const { room, player } = ctx;
      if (room.hostId !== player.id) return ack({ ok: false, error: "NOT_HOST" });
      if (room.phase === "suspense" || room.phase === "partySummary") {
        return ack({ ok: false, error: "INVALID" });
      }

      if (room.timer) {
        clearTimeout(room.timer);
        room.timer = null;
      }
      room.partySummary = computePartySummary(activePlayers(room));
      room.phase = "partySummary";
      room.current = null;
      ack({ ok: true });
      emitRoomFx(room, "team-victory");
      broadcast(room);
    });

    bindHandler(socket, "host:newParty", (_payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) return ack({ ok: false, error: "INVALID" });
      const { room, player } = ctx;
      if (room.hostId !== player.id) return ack({ ok: false, error: "NOT_HOST" });
      if (room.phase !== "partySummary") return ack({ ok: false, error: "INVALID" });

      for (const p of activePlayers(room)) {
        p.drinks = 0;
        p.stats = makeEmptyStats();
      }
      room.infiltratedQuota.clear();
      room.infiltratedTickets = new WeakMap();
      room.partySummary = null;
      room.teamGame = null;
      room.current = null;
      room.round = 0;
      room.last = { q: null, c: null, l: null, tq: null };
      resetDecksForMode(room, { clearInfiltrated: true });
      room.phase = "lobby";
      ack({ ok: true });
      broadcast(room);
    });

    const handleInfiltrate = (payload, ack) => {
      const ctx = getSessionContext(socket);
      if (!ctx) return ack({ ok: false, error: "INVALID" });
      const { room, player } = ctx;
      if (room.phase === "partySummary") return ack({ ok: false, error: "INVALID" });
      const text = normalizeName(payload.text);
      const len = Array.from(text).length;
      if (len < 5 || len > 140) return ack({ ok: false, error: "INVALID" });

      const pendingCount = room.infiltratedQuota.get(player.id) || 0;
      if (pendingCount >= INFILTRATE_LIMIT) {
        return ack({ ok: false, error: "INFILTRATE_LIMIT" });
      }

      let item;
      if (room.gameType === "teams") {
        item = { plural: text, singular: text, isInfiltrated: true };
        room.decks.teamQuestions = insertNearTop(room.decks.teamQuestions, item, rng);
      } else {
        const drinks = room.mode === "salseo" ? 1 : room.mode === "picante" ? 2 : 3;
        item = { text, drinks, isInfiltrated: true };
        room.decks.questions = insertNearTop(room.decks.questions, item, rng);
      }

      room.infiltratedTickets.set(item, player.id);
      room.infiltratedQuota.set(player.id, pendingCount + 1);
      ack({ ok: true });
    };

    bindHandler(socket, "question:infiltrate", handleInfiltrate);
    bindHandler(socket, "question:addCustom", handleInfiltrate);

    socket.on("disconnect", () => {
      const { roomCode, playerId } = socket.data || {};
      if (!roomCode || !playerId) return;
      const room = rooms.get(roomCode);
      if (!room) return;
      const player = room.players.get(playerId);
      if (!player || player.socketId !== socket.id) return;

      player.connected = false;
      player.socketId = null;
      player.disconnectedAt = Date.now();
      if (room.phase === "results") {
        evaluateJury(room);
      }

      if (room.hostId === player.id) {
        clearHostGraceTimer(room);
        room.hostGraceTimer = setTimeout(() => {
          room.hostGraceTimer = null;
          if (!rooms.has(room.code)) return;
          const currentHost = room.players.get(room.hostId);
          if (currentHost && !currentHost.left && currentHost.connected) return;
          const candidates = connectedActivePlayers(room);
          if (candidates.length === 0) return;
          const nextHost = candidates[0];
          room.hostId = nextHost.id;
          emitRoomToast(room, `👑 ${nextHost.name} es el nuevo Host de la sala`);
          broadcast(room);
        }, hostGraceMs);
        if (typeof room.hostGraceTimer.unref === "function") {
          room.hostGraceTimer.unref();
        }
      }

      broadcast(room);
    });
  });

  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      const connected = connectedActivePlayers(room);
      if (connected.length === 0 && now - room.lastActivity > ROOM_IDLE_EXPIRE_MS) {
        deleteRoom(room);
      }
    }
  }, 10000);
  cleanupInterval.unref();

  function listen(port = 3000) {
    return new Promise((resolve, reject) => {
      const onError = (err) => reject(err);
      httpServer.once("error", onError);
      httpServer.listen(port, () => {
        httpServer.removeListener("error", onError);
        const addr = httpServer.address();
        listeningPort = typeof addr === "object" && addr ? addr.port : port;
        resolve(listeningPort);
      });
    });
  }

  function close() {
    clearInterval(cleanupInterval);
    for (const room of rooms.values()) {
      if (room.timer) {
        clearTimeout(room.timer);
        room.timer = null;
      }
      clearHostGraceTimer(room);
    }
    return new Promise((resolve) => {
      io.close(() => resolve());
    });
  }

  return { httpServer, io, rooms, listen, close, getBaseUrl };
}

if (require.main === module) {
  const debug = process.env.SF_DEBUG === "1" || process.argv.includes("--debug");
  const PORT = process.env.PORT || 3000;
  const appInstance = createApp({ debug });
  appInstance
    .listen(PORT)
    .then((realPort) => {
      console.log("🔥 SIN FILTROS listo");
      if (debug) console.log("🧪 MODO DEBUG");
      console.log(`💻 En este equipo:  http://localhost:${realPort}`);
      console.log(`📱 Escanea o abre:  http://${getLanIp()}:${realPort}`);
    })
    .catch((err) => {
      console.error("Error al iniciar servidor:", err);
      process.exit(1);
    });
}

module.exports = { createApp, getLanIp, resolveBaseUrlFromHeaders };
