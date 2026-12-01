const assert = require("node:assert/strict");
const { io: Client } = require("socket.io-client");
const { createApp } = require("../server");

function emitAck(socket, event, payload = {}, timeoutMs = 7000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout emitAck(${event})`));
    }, timeoutMs);
    socket.emit(event, payload, (res) => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}

function waitForState(client, predicate, timeoutMs = 7000) {
  if (client.latest && predicate(client.latest)) {
    return Promise.resolve(client.latest);
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("Timeout esperando room:state; último estado: " + JSON.stringify(client.latest)));
    }, timeoutMs);

    const onState = (s) => {
      if (predicate(s)) {
        cleanup();
        resolve(s);
      }
    };

    function cleanup() {
      clearTimeout(timer);
      client.socket.off("room:state", onState);
    }

    client.socket.on("room:state", onState);
  });
}

async function connectClient(url) {
  const socket = Client(url, { transports: ["websocket"] });
  const client = { socket, latest: null, states: [] };
  socket.on("room:state", (s) => {
    client.latest = s;
    client.states.push(s);
  });
  await new Promise((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("connect_error", reject);
  });
  return client;
}

function assertNoAnonymityLeak(allClients) {
  const forbiddenKeys = [
    '"voteDetails"',
    '"token"',
    '"socketId"',
    '"verdicts"',
    '"infiltratedQuota"',
    '"author"',
    '"authorId"',
    '"stats"'
  ];
  for (const c of allClients) {
    for (const st of c.states) {
      const json = JSON.stringify(st);
      for (const fk of forbiddenKeys) {
        assert.ok(!json.includes(fk), `Fuga de privacidad detectada (${fk}) en estado: ${json}`);
      }
      if (st.phase === "teamTurn" || st.phase === "suspense") {
        assert.ok(!json.includes('"answers"'), "Fuga de respuestas antes de teamReveal");
        assert.ok(!json.includes('"yesIds"'), "Fuga de yesIds antes de teamReveal");
        assert.ok(!json.includes('"noIds"'), "Fuga de noIds antes de teamReveal");
      }
    }
  }
}

async function main() {
  const app = createApp({ debug: true });
  const port = await app.listen(0);
  const url = `http://127.0.0.1:${port}`;
  const allClients = [];

  try {
    const A = await connectClient(url);
    const B = await connectClient(url);
    const C = await connectClient(url);
    const D = await connectClient(url);
    allClients.push(A, B, C, D);

    const createRes = await emitAck(A.socket, "room:create", {
      name: "Ana",
      avatar: "😈",
      debugSurprise: "none,none,caza_traidor,confiesa,kamikaze,relampago,none"
    });
    assert.equal(createRes.ok, true);
    const code = createRes.roomCode;

    const jB = await emitAck(B.socket, "room:join", { roomCode: code, name: "Luis", avatar: "🦊" });
    const jC = await emitAck(C.socket, "room:join", { roomCode: code, name: "Marta", avatar: "🔥" });
    const jD = await emitAck(D.socket, "room:join", { roomCode: code, name: "Pablo", avatar: "👽" });
    assert.equal(jB.ok && jC.ok && jD.ok, true);

    const ids = {
      A: createRes.playerId,
      B: jB.playerId,
      C: jC.playerId,
      D: jD.playerId
    };

    await emitAck(A.socket, "host:updateSettings", { mode: "caos" });
    await waitForState(D, (s) => s.mode === "caos" && s.players.length === 4);

    // Iniciar partida
    const startRes = await emitAck(A.socket, "host:start", {});
    assert.equal(startRes.ok, true);

    // RONDA 1: Unanimidad (4 votan a B) — comprobar que drinks NO llega antes de resultados
    const r1 = await waitForState(A, (s) => s.phase === "question" && s.round === 1);
    assert.equal(r1.question.drinks, undefined);
    assert.equal(r1.question.isBomb, undefined);
    for (const c of [A, B, C, D]) {
      const vr = await emitAck(c.socket, "vote:cast", { targetId: ids.B });
      assert.equal(vr.ok, true);
    }
    const r1Res = await waitForState(A, (s) => s.phase === "results" && s.round === 1);
    const d1 = r1Res.results.drinks;
    assert.equal(typeof d1, "number");
    assert.equal(r1Res.results.isUnanimous, true);
    assert.equal(r1Res.results.drinksEach, Math.min(d1 + 1, 5));
    assert.equal(r1Res.results.isBomb, r1Res.results.drinksEach >= 4);
    const bAfterR1 = r1Res.players.find((p) => p.id === ids.B).drinks;
    assert.equal(bAfterR1, r1Res.results.drinksEach);

    // RONDA 2: Empate (A y B -> C, C y D -> B)
    await emitAck(A.socket, "host:next", {});
    const r2 = await waitForState(A, (s) => s.phase === "question" && s.round === 2);
    assert.equal(r2.question.drinks, undefined);
    await emitAck(A.socket, "vote:cast", { targetId: ids.C });
    await emitAck(B.socket, "vote:cast", { targetId: ids.C });
    await emitAck(C.socket, "vote:cast", { targetId: ids.B });
    await emitAck(D.socket, "vote:cast", { targetId: ids.B });
    const r2Res = await waitForState(A, (s) => s.phase === "results" && s.round === 2);
    const d2 = r2Res.results.drinks;
    assert.equal(r2Res.results.isTie, true);
    const expectedTie = Math.min(3, Math.max(1, d2 - 1));
    assert.equal(r2Res.results.drinksEach, expectedTie);
    const bAfterR2 = r2Res.players.find((p) => p.id === ids.B).drinks;
    const cAfterR2 = r2Res.players.find((p) => p.id === ids.C).drinks;
    assert.equal(bAfterR2, bAfterR1 + expectedTie);
    assert.equal(cAfterR2, expectedTie);

    // RONDA 3: Caza al Traidor (A,C,D -> B; B -> A)
    await emitAck(A.socket, "host:next", {});
    await waitForState(A, (s) => s.phase === "question" && s.round === 3);
    await emitAck(A.socket, "vote:cast", { targetId: ids.B });
    await emitAck(B.socket, "vote:cast", { targetId: ids.A });
    await emitAck(C.socket, "vote:cast", { targetId: ids.B });
    await emitAck(D.socket, "vote:cast", { targetId: ids.B });

    const r3B = await waitForState(B, (s) => s.phase === "results" && s.round === 3);
    const r3A = await waitForState(A, (s) => s.phase === "results" && s.round === 3);
    assert.equal(r3B.privateCard.kind, "traitor-pick");
    assert.equal(r3A.privateCard, null);

    // host:next debe fallar mientras esté pendiente
    const blockedNext = await emitAck(A.socket, "host:next", {});
    assert.equal(blockedNext.ok, false);
    assert.equal(blockedNext.error, "SURPRISE_PENDING");

    const aBeforeTraitor = r3A.players.find((p) => p.id === ids.A).drinks;
    await emitAck(B.socket, "traitor:pick", { suspectId: ids.A });
    const r3After = await waitForState(A, (s) => s.phase === "results" && s.surprise && s.surprise.status === "resolved");
    assert.equal(r3After.surprise.caught, true);
    const aAfterTraitor = r3After.players.find((p) => p.id === ids.A).drinks;
    assert.equal(aAfterTraitor, aBeforeTraitor + r3B.results.drinksEach);

    // RONDA 4: Confiesa o Bebe (A,B,D -> C; C -> A)
    await emitAck(A.socket, "host:next", {});
    await waitForState(A, (s) => s.phase === "question" && s.round === 4);
    await emitAck(A.socket, "vote:cast", { targetId: ids.C });
    await emitAck(B.socket, "vote:cast", { targetId: ids.C });
    await emitAck(C.socket, "vote:cast", { targetId: ids.A });
    await emitAck(D.socket, "vote:cast", { targetId: ids.C });

    const r4C = await waitForState(C, (s) => s.phase === "results" && s.round === 4);
    const r4A = await waitForState(A, (s) => s.phase === "results" && s.round === 4);
    assert.equal(r4C.privateCard.kind, "confession-offer");
    assert.equal(r4A.privateCard, null);

    const cPreConfess = r4C.players.find((p) => p.id === ids.C).drinks;
    const cWonDrinks = r4C.results.drinksEach;
    await emitAck(C.socket, "confession:respond", { accept: true });

    const jStateA = await waitForState(A, (s) => s.surprise && s.surprise.status === "judging");
    const jStateC = await waitForState(C, (s) => s.surprise && s.surprise.status === "judging");
    assert.equal(jStateA.juryCard.kind, "jury");
    assert.equal(jStateC.juryCard, null);

    // Mayoría de 3 = 2 votos para salvar
    await emitAck(A.socket, "confession:verdict", { saved: true });
    await emitAck(B.socket, "confession:verdict", { saved: true });
    const r4Resolved = await waitForState(C, (s) => s.surprise && s.surprise.status === "resolved");
    assert.equal(r4Resolved.surprise.outcome, "saved");
    const cPostConfess = r4Resolved.players.find((p) => p.id === ids.C).drinks;
    assert.equal(cPostConfess, cPreConfess - cWonDrinks);

    // RONDA 5: Kamikaze (A se vota a sí misma y gana)
    await emitAck(A.socket, "host:next", {});
    const r5 = await waitForState(A, (s) => s.phase === "question" && s.round === 5);
    assert.equal(r5.surprise.type, "kamikaze");
    const preKami = Object.fromEntries(r5.players.map((p) => [p.id, p.drinks]));
    await emitAck(A.socket, "vote:cast", { targetId: ids.A });
    await emitAck(B.socket, "vote:cast", { targetId: ids.A });
    await emitAck(C.socket, "vote:cast", { targetId: ids.A });
    await emitAck(D.socket, "vote:cast", { targetId: ids.B });

    const r5Res = await waitForState(A, (s) => s.phase === "results" && s.round === 5);
    assert.equal(r5Res.results.kamikaze, true);
    for (const p of r5Res.players) {
      const expectedDelta = p.id === ids.A ? 0 : 1;
      assert.equal(p.drinks, preKami[p.id] + expectedDelta);
    }

    // RONDA 6: Relámpago + permisos de Host
    await emitAck(A.socket, "host:next", {});
    const r6 = await waitForState(B, (s) => s.phase === "lightning" && s.round === 6);
    assert.ok(r6.lightning && r6.lightning.title);
    const nonHostNext = await emitAck(B.socket, "host:next", {});
    assert.equal(nonHostNext.ok, false);
    assert.equal(nonHostNext.error, "NOT_HOST");

    // RONDA 7: Reconexión a mitad de ronda + Forzar cierre
    await emitAck(A.socket, "host:next", {});
    await waitForState(C, (s) => s.phase === "question" && s.round === 7);
    await emitAck(C.socket, "vote:cast", { targetId: ids.A });
    const cWait = await waitForState(C, (s) => s.you.hasVoted === true);
    const cDrinksBeforeDrop = cWait.you.drinks;

    C.socket.disconnect();
    const C2 = await connectClient(url);
    allClients.push(C2);
    const resumeRes = await emitAck(C2.socket, "session:resume", {
      roomCode: code,
      playerId: ids.C,
      token: jC.token
    });
    assert.equal(resumeRes.ok, true);
    const c2State = await waitForState(C2, (s) => s.round === 7 && s.you.id === ids.C);
    assert.equal(c2State.you.hasVoted, true);
    assert.equal(c2State.you.drinks, cDrinksBeforeDrop);

    // A vota también a A, luego fuerza cierre (solo 2 votos de 4 -> nunca unanimidad)
    await emitAck(A.socket, "vote:cast", { targetId: ids.A });
    await emitAck(A.socket, "host:forceClose", {});
    const r7Res = await waitForState(C2, (s) => s.phase === "results" && s.round === 7);
    assert.equal(r7Res.results.isUnanimous, false);

    assertNoAnonymityLeak(allClients);
    console.log("✅ Simulación Clásico OK");
  } finally {
    for (const c of allClients) {
      if (c.socket.connected) c.socket.disconnect();
    }
    await app.close();
  }
}

async function simulateTeams() {
  const app = createApp({ debug: true });
  const port = await app.listen(0);
  const url = `http://127.0.0.1:${port}`;
  const allClients = [];

  try {
    const clients = [];
    for (let i = 0; i < 6; i++) {
      clients.push(await connectClient(url));
    }
    allClients.push(...clients);
    const [A, B, C, D, E, F] = clients;

    const createRes = await emitAck(A.socket, "room:create", {
      name: "Ana",
      avatar: "😈",
      debugTeamStarter: "red"
    });
    assert.equal(createRes.ok, true);
    const code = createRes.roomCode;

    const joins = [
      { id: createRes.playerId, token: createRes.token, client: A },
      { ...(await emitAck(B.socket, "room:join", { roomCode: code, name: "Luis", avatar: "🦊" })), client: B },
      { ...(await emitAck(C.socket, "room:join", { roomCode: code, name: "Marta", avatar: "🔥" })), client: C },
      { ...(await emitAck(D.socket, "room:join", { roomCode: code, name: "Pablo", avatar: "👽" })), client: D },
      { ...(await emitAck(E.socket, "room:join", { roomCode: code, name: "Lucia", avatar: "🦄" })), client: E },
      { ...(await emitAck(F.socket, "room:join", { roomCode: code, name: "Hugo", avatar: "💀" })), client: F }
    ];
    for (const j of joins) assert.equal(j.ok === undefined ? true : j.ok, true);

    await emitAck(A.socket, "host:updateSettings", { gameType: "teams", mode: "picante" });
    await waitForState(F, (s) => s.gameType === "teams" && s.players.length === 6);

    // Probar requisito de equipos equilibrados (poner 5 en rojo y 1 en azul)
    for (const c of [A, B, C, D, E]) {
      await emitAck(c.socket, "team:choose", { team: "red" });
    }
    await emitAck(F.socket, "team:choose", { team: "blue" });
    const unbalancedStart = await emitAck(A.socket, "host:start", {});
    assert.equal(unbalancedStart.ok, false);
    assert.equal(unbalancedStart.error, "TEAMS_UNBALANCED");

    // Repartir al azar equilibrado (3 vs 3)
    const shufRes = await emitAck(A.socket, "host:shuffleTeams", {});
    assert.equal(shufRes.ok, true);
    const lobbyState = await waitForState(
      A,
      (s) =>
        s.players.filter((p) => p.team === "red").length === 3 &&
        s.players.filter((p) => p.team === "blue").length === 3
    );

    const redMembers = lobbyState.players.filter((p) => p.team === "red").map((p) => joins.find((j) => (j.playerId || createRes.playerId) === p.id));
    const blueMembers = lobbyState.players.filter((p) => p.team === "blue").map((p) => joins.find((j) => (j.playerId || createRes.playerId) === p.id));
    assert.equal(redMembers.length, 3);
    assert.equal(blueMembers.length, 3);

    // Empezar partida (3 vs 3 -> startTarget = 2, empieza Rojo por debugTeamStarter)
    const startRes = await emitAck(A.socket, "host:start", {});
    assert.equal(startRes.ok, true);

    const t1 = await waitForState(A, (s) => s.phase === "teamTurn" && s.round === 1);
    assert.equal(t1.teamGame.startTarget, 2);
    assert.equal(t1.teamTurn.activeTeam, "red");
    assert.equal(t1.teamTurn.target, 2);

    // TURNO 1 (Rojo falla: 0 síes vs objetivo 2 -> 2 tragos cada rojo, mantiene Top 2, pasa a Azul)
    for (const m of redMembers) {
      const r = await emitAck(m.client.socket, "team:answer", { yes: false });
      assert.equal(r.ok, true);
    }
    const rev1 = await waitForState(A, (s) => s.phase === "teamReveal" && s.round === 1);
    assert.equal(rev1.teamReveal.success, false);
    assert.equal(rev1.teamReveal.drinksEach, 2);
    assert.equal(rev1.teamReveal.nextTeam, "blue");
    assert.equal(rev1.teamGame.red.currentTarget, 2);
    for (const p of rev1.players) {
      assert.equal(p.drinks, p.team === "red" ? 2 : 0);
    }

    // TURNO 2 (Azul acierta Top 2 -> 2 síes, 1 no -> baja a Top 1 y racha en Azul)
    await emitAck(A.socket, "host:next", {});
    const t2 = await waitForState(A, (s) => s.phase === "teamTurn" && s.round === 2);
    assert.equal(t2.teamTurn.activeTeam, "blue");
    assert.equal(t2.teamTurn.target, 2);
    await emitAck(blueMembers[0].client.socket, "team:answer", { yes: true });
    await emitAck(blueMembers[1].client.socket, "team:answer", { yes: true });
    await emitAck(blueMembers[2].client.socket, "team:answer", { yes: false });

    const rev2 = await waitForState(A, (s) => s.phase === "teamReveal" && s.round === 2);
    assert.equal(rev2.teamReveal.success, true);
    assert.equal(rev2.teamReveal.streak, true);
    assert.equal(rev2.teamReveal.nextTeam, "blue");
    assert.equal(rev2.teamReveal.nextTarget, 1);
    assert.equal(rev2.teamGame.blue.currentTarget, 1);

    // TURNO 3 (Azul acierta Top 1 -> Victoria Azul, cada Rojo +3 tragos = 5)
    await emitAck(A.socket, "host:next", {});
    const t3 = await waitForState(A, (s) => s.phase === "teamTurn" && s.round === 3);
    assert.equal(t3.teamTurn.activeTeam, "blue");
    assert.equal(t3.teamTurn.target, 1);
    await emitAck(blueMembers[0].client.socket, "team:answer", { yes: true });
    await emitAck(blueMembers[1].client.socket, "team:answer", { yes: false });
    await emitAck(blueMembers[2].client.socket, "team:answer", { yes: false });

    const vic = await waitForState(A, (s) => s.phase === "teamVictory");
    assert.equal(vic.teamVictory.winner, "blue");
    assert.equal(vic.teamVictory.loser, "red");
    for (const p of vic.players) {
      assert.equal(p.drinks, p.team === "red" ? 5 : 0);
    }

    // Revancha: mismos equipos, objetivos reiniciados a 2, tragos conservados
    const rematchRes = await emitAck(A.socket, "host:rematch", {});
    assert.equal(rematchRes.ok, true);
    const t4 = await waitForState(A, (s) => s.phase === "teamTurn" && s.round === 1 && s.teamGame.blue.currentTarget === 2);
    assert.equal(t4.teamGame.red.currentTarget, 2);

    // Reconexión de un jugador del equipo activo + Forzar cierre (no respondidos cuentan como NO)
    const activeTarget = t4.teamTurn.activeTeam === "red" ? redMembers[0] : blueMembers[0];
    const activeId = activeTarget.playerId || createRes.playerId;
    await emitAck(activeTarget.client.socket, "team:answer", { yes: true });
    await waitForState(activeTarget.client, (s) => s.you.hasAnswered === true);

    activeTarget.client.socket.disconnect();
    const resumedClient = await connectClient(url);
    allClients.push(resumedClient);
    const resAck = await emitAck(resumedClient.socket, "session:resume", {
      roomCode: code,
      playerId: activeId,
      token: activeTarget.token || createRes.token
    });
    assert.equal(resAck.ok, true);
    const resumedState = await waitForState(resumedClient, (s) => s.you.id === activeId && s.phase === "teamTurn");
    assert.equal(resumedState.you.hasAnswered, true);
    assert.equal(resumedState.you.isActiveTeam, true);

    // Forzar cierre (1 SÍ vs objetivo 2 -> falla por diferencia de 1, los no respondidos cuentan como NO)
    const hostSocket = activeId === createRes.playerId ? resumedClient.socket : A.socket;
    const fcRes = await emitAck(hostSocket, "host:forceClose", {});
    assert.equal(fcRes.ok, true);
    const revForced = await waitForState(resumedClient, (s) => s.phase === "teamReveal" && s.round === 1);
    assert.equal(revForced.teamReveal.yesCount, 1);
    assert.equal(revForced.teamReveal.noIds.length, 2);
    assert.equal(revForced.teamReveal.success, false);
    assert.equal(revForced.teamReveal.drinksEach, 1);

    assertNoAnonymityLeak(allClients);
    console.log("✅ Simulación Equipos OK");
  } finally {
    for (const c of allClients) {
      if (c.socket.connected) c.socket.disconnect();
    }
    await app.close();
  }
}

async function simulateNewFeatures() {
  const app = createApp({ debug: true, hostGraceMs: 350 });
  const port = await app.listen(0);
  const url = `http://127.0.0.1:${port}`;
  const allClients = [];

  try {
    const A = await connectClient(url);
    let B = await connectClient(url);
    const C = await connectClient(url);
    const D = await connectClient(url);
    allClients.push(A, B, C, D);

    const createRes = await emitAck(A.socket, "room:create", {
      name: "Ana",
      avatar: "😈",
      debugSurprise: "none,none,none,none,none,none"
    });
    assert.equal(createRes.ok, true);
    const code = createRes.roomCode;

    const jB = await emitAck(B.socket, "room:join", { roomCode: code, name: "Luis", avatar: "🦊" });
    const jC = await emitAck(C.socket, "room:join", { roomCode: code, name: "Marta", avatar: "🔥" });
    const jD = await emitAck(D.socket, "room:join", { roomCode: code, name: "Pablo", avatar: "👽" });
    assert.equal(jB.ok && jC.ok && jD.ok, true);

    const ids = { A: createRes.playerId, B: jB.playerId, C: jC.playerId, D: jD.playerId };
    const tokens = { B: jB.token };

    await emitAck(A.socket, "host:updateSettings", { mode: "picante" });
    await emitAck(A.socket, "host:start", {});
    await waitForState(B, (s) => s.phase === "question" && s.round === 1);

    // 1. Buzón de preguntas infiltradas (no-Host, límite 3, anónima, 1-3 posiciones)
    const badInf = await emitAck(B.socket, "question:infiltrate", { text: "   " });
    assert.equal(badInf.ok, false);
    assert.equal(badInf.error, "INVALID");

    const infText = "¿Quién de aquí finge que está trabajando?";
    const inf1 = await emitAck(B.socket, "question:infiltrate", { text: infText });
    const inf2 = await emitAck(B.socket, "question:infiltrate", { text: "¿Quién ha ghosteado esta semana?" });
    const inf3 = await emitAck(B.socket, "question:infiltrate", { text: "¿Quién se cree influencer?" });
    assert.equal(inf1.ok && inf2.ok && inf3.ok, true);

    const infOverLimit = await emitAck(B.socket, "question:infiltrate", { text: "Cuarta pregunta" });
    assert.equal(infOverLimit.ok, false);
    assert.equal(infOverLimit.error, "INFILTRATE_LIMIT");

    let sawInfiltrated = false;
    for (let targetRound = 1; targetRound <= 4; targetRound++) {
      const qState = await waitForState(A, (s) => s.phase === "question" && s.round === targetRound);
      assert.equal(qState.question.drinks, undefined);
      if (qState.question.isInfiltrated) {
        sawInfiltrated = true;
      }
      // B vota a A (traición cuando A, C, D votan a C), A vota a A (autovoto) en alguna ronda
      await emitAck(A.socket, "vote:cast", { targetId: targetRound === 1 ? ids.A : ids.C });
      await emitAck(B.socket, "vote:cast", { targetId: ids.A });
      await emitAck(C.socket, "vote:cast", { targetId: ids.C });
      await emitAck(D.socket, "vote:cast", { targetId: ids.C });

      const rState = await waitForState(A, (s) => s.phase === "results" && s.round === targetRound);
      if (qState.question.isInfiltrated) {
        assert.equal(rState.results.drinks, 2); // modo picante
      }
      if (targetRound < 4) {
        await emitAck(A.socket, "host:next", {});
      }
    }
    assert.equal(sawInfiltrated, true, "Debe salir una pregunta infiltrada en las primeras 4 rondas");

    // 2. Transferencia manual de Host
    const toastsOnB = [];
    B.socket.on("room:toast", (p) => toastsOnB.push(p));
    const txRes = await emitAck(A.socket, "host:transfer", { targetPlayerId: ids.B });
    assert.equal(txRes.ok, true);
    await waitForState(B, (s) => s.you.isHost === true);
    await waitForState(A, (s) => s.you.isHost === false && s.players.some((p) => p.id === ids.B && p.isHost));
    assert.ok(toastsOnB.some((t) => t.message.includes("Luis es el nuevo Host")), "Toast de nuevo Host esperado");

    const oldHostNext = await emitAck(A.socket, "host:next", {});
    assert.equal(oldHostNext.ok, false);
    assert.equal(oldHostNext.error, "NOT_HOST");

    // 3. Reconexión dentro de la ventana de gracia (host NO migra)
    B.socket.disconnect();
    await new Promise((r) => setTimeout(r, 80));
    B = await connectClient(url);
    allClients.push(B);
    const resumeGrace = await emitAck(B.socket, "session:resume", {
      roomCode: code,
      playerId: ids.B,
      token: tokens.B
    });
    assert.equal(resumeGrace.ok, true);
    await waitForState(B, (s) => s.you.isHost === true);
    await new Promise((r) => setTimeout(r, 420));
    const stillHost = await emitAck(B.socket, "host:next", {});
    assert.equal(stillHost.ok, true);
    await waitForState(B, (s) => s.phase === "question" && s.round === 5);

    // 4. Desconexión prolongada -> migración automática al jugador conectado más antiguo (Ana)
    const toastsOnA = [];
    A.socket.on("room:toast", (p) => toastsOnA.push(p));
    B.socket.disconnect();
    const migratedA = await waitForState(
      A,
      (s) => s.you.isHost === true && s.players.some((p) => p.id === ids.B && p.connected === false)
    );
    assert.equal(migratedA.players.find((p) => p.id === ids.B).connected, false);
    assert.ok(toastsOnA.some((t) => t.message.includes("Ana es el nuevo Host")), "Toast de migración automática esperado");

    // B reconecta después y vuelve como jugador normal
    B = await connectClient(url);
    allClients.push(B);
    const resumeAfterMig = await emitAck(B.socket, "session:resume", {
      roomCode: code,
      playerId: ids.B,
      token: tokens.B
    });
    assert.equal(resumeAfterMig.ok, true);
    await waitForState(B, (s) => s.you.isHost === false && s.players.some((p) => p.id === ids.A && p.isHost));

    // 5. Terminar fiesta -> partySummary -> Nueva Fiesta (host:newParty)
    const deniedEnd = await emitAck(B.socket, "host:endParty", {});
    assert.equal(deniedEnd.ok, false);
    assert.equal(deniedEnd.error, "NOT_HOST");

    const endRes = await emitAck(A.socket, "host:endParty", {});
    assert.equal(endRes.ok, true);
    const sumState = await waitForState(A, (s) => s.phase === "partySummary" && s.partySummary);
    await waitForState(B, (s) => s.phase === "partySummary");
    assert.equal(sumState.partySummary.podium.length, 3);
    assert.ok(sumState.partySummary.awards.some((a) => a.id === "higado"));
    assert.ok(sumState.partySummary.awards.some((a) => a.id === "diana"));

    const newRes = await emitAck(A.socket, "host:newParty", {});
    assert.equal(newRes.ok, true);
    const resetState = await waitForState(B, (s) => s.phase === "lobby" && s.round === 0);
    assert.equal(resetState.partySummary, null);
    assert.ok(resetState.players.every((p) => p.drinks === 0));

    // La cuota de infiltradas también se resetea en Nueva Fiesta
    const infAfterReset = await emitAck(B.socket, "question:infiltrate", { text: "Pregunta nueva fiesta" });
    assert.equal(infAfterReset.ok, true);

    assertNoAnonymityLeak(allClients);
    console.log("✅ Simulación Mejoras (Infiltradas, Party Wrapped, Host) OK");
  } finally {
    for (const c of allClients) {
      if (c.socket.connected) c.socket.disconnect();
    }
    await app.close();
  }
}

async function runAll() {
  await main();
  await simulateTeams();
  await simulateNewFeatures();
  console.log("✅ Simulación OK");
}

runAll().catch((err) => {
  console.error(err);
  process.exit(1);
});
