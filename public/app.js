(() => {
  const AVATARS = ["😈", "🦊", "🔥", "👽", "🦄", "💀", "🐯", "🌶️", "⚡", "🪩", "🍾", "🐍"];
  const MODE_LABELS = { salseo: "😏 Salseo", picante: "🔥 Picante", caos: "💀 Sin Filtros" };
  const GAME_TYPE_LABELS = { classic: "🔥 Clásico", teams: "⚔️ Equipos" };
  const TEAM_LABELS = { red: "Equipo Rojo", blue: "Equipo Azul" };
  const ERROR_MESSAGES = {
    ROOM_NOT_FOUND: "No existe ninguna sala con ese código.",
    NAME_TAKEN: "Ese nombre ya está cogido en la sala.",
    INVALID_NAME: "Escribe un nombre válido (1 a 16 caracteres).",
    NOT_HOST: "Solo el Host puede hacer eso.",
    NOT_ENOUGH_PLAYERS: "Hacen falta mínimo 3 jugadores para empezar.",
    TEAMS_UNBALANCED: "Hacen falta mínimo 4 jugadores y al menos 2 por equipo.",
    ALREADY_VOTED: "Ya has emitido tu voto en esta ronda.",
    SURPRISE_PENDING: "Resuelve antes la carta sorpresa pendiente.",
    INFILTRATE_LIMIT: "Ya tienes 3 preguntas infiltradas pendientes en el mazo.",
    INVALID: "Acción no válida en este momento."
  };

  const urlParams = new URLSearchParams(window.location.search);
  const PROFILE = urlParams.get("perfil");
  const SESSION_KEY = "sinfiltros.session" + (PROFILE ? "." + PROFILE : "");
  const initialRoomParam = (urlParams.get("room") || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
  const debugSurpriseParam = urlParams.get("debugSurprise") || "";

  const $ = (id) => document.getElementById(id);

  // --- SESSION HELPERS ---
  function loadSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveSession(session) {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }

  function clearSession() {
    localStorage.removeItem(SESSION_KEY);
  }

  function cleanUrlParams() {
    const next = new URLSearchParams(window.location.search);
    next.delete("room");
    next.delete("debugSurprise");
    const qs = next.toString();
    const target = window.location.pathname + (qs ? "?" + qs : "");
    window.history.replaceState(null, "", target);
  }

  // --- SCREEN WAKE LOCK API ---
  let wakeLockSentinel = null;

  async function requestWakeLock() {
    if (!("wakeLock" in navigator)) return;
    try {
      if (wakeLockSentinel && !wakeLockSentinel.released) return;
      wakeLockSentinel = await navigator.wakeLock.request("screen");
      wakeLockSentinel.addEventListener("release", () => {
        wakeLockSentinel = null;
      });
    } catch {
      wakeLockSentinel = null;
    }
  }

  async function releaseWakeLock() {
    if (!wakeLockSentinel) return;
    try {
      await wakeLockSentinel.release();
    } catch {
      // Silencioso en navegadores sin soporte completo
    } finally {
      wakeLockSentinel = null;
    }
  }

  // --- AUDIO & HAPTICS ---
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  let audioCtx = null;
  let soundEnabled = true;

  function unlockAudio() {
    if (!AudioCtx) return;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
  }

  document.addEventListener("pointerdown", unlockAudio, { once: true });

  function playTone(freq, duration = 0.12, type = "sine", vol = 0.15) {
    if (!soundEnabled || !AudioCtx) return;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(vol, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  }

  function vibrate(pattern) {
    if (navigator.vibrate) navigator.vibrate(pattern);
  }

  function playSurpriseSound(variant = "reveal") {
    if (variant === "reveal") {
      vibrate([60, 40, 60, 40, 120]);
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        setTimeout(() => playTone(f, 0.16, "sawtooth", 0.12), idx * 75);
      });
    } else if (variant === "success") {
      vibrate([50, 35, 110]);
      [587.33, 880, 1174.66].forEach((f, idx) => {
        setTimeout(() => playTone(f, 0.2, "triangle", 0.18), idx * 90);
      });
    } else if (variant === "fail") {
      vibrate([110, 50, 160]);
      [360, 270, 185].forEach((f, idx) => {
        setTimeout(() => playTone(f, 0.22, "sawtooth", 0.14), idx * 110);
      });
    }
  }

  function launchConfetti(pieceCount = 70) {
    const canvas = $("confetti");
    const ctx = canvas.getContext("2d");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const colors = ["#ff2e93", "#ff6b00", "#00f0ff", "#8a2be2", "#ffe600"];
    const pieces = Array.from({ length: pieceCount }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * 100,
      r: 4 + Math.random() * 6,
      c: colors[Math.floor(Math.random() * colors.length)],
      vy: 3 + Math.random() * 5,
      vx: (Math.random() - 0.5) * 4,
      rot: Math.random() * 360
    }));

    let frames = 0;
    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += 6;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rot * Math.PI) / 180);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r * 1.4);
        ctx.restore();
      });
      frames++;
      if (frames < 110) requestAnimationFrame(draw);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    draw();
  }

  // --- UI HELPERS ---
  let toastTimer = null;
  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
  }

  function showError(code) {
    showToast(ERROR_MESSAGES[code] || "No se pudo completar la acción.");
  }

  function showScreen(id) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
    $(id).classList.add("active");
  }

  function formatDrinks(n) {
    return `${n} ${n === 1 ? "trago" : "tragos"}`;
  }

  // --- CLIENT STATE ---
  let state = null;
  let clockOffset = 0;
  let profileMode = "create"; // "create" | "join"
  let chosenAvatar = AVATARS[0];
  let voteLocked = false;
  let teamAnswerLocked = false;
  let suspenseTimer = null;
  let lastCountdownShown = null;

  function renderAvatarGrid() {
    const grid = $("avatarGrid");
    grid.textContent = "";
    AVATARS.forEach((av) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "avatar-opt" + (av === chosenAvatar ? " selected" : "");
      btn.textContent = av;
      btn.addEventListener("click", () => {
        chosenAvatar = av;
        renderAvatarGrid();
        playTone(460, 0.06);
      });
      grid.appendChild(btn);
    });
  }

  function openProfile(mode, prefillCode = "") {
    profileMode = mode;
    $("profileTitle").textContent = mode === "create" ? "🔥 Crear Sala" : "📱 Unirse a Sala";
    $("profileSubmitBtn").textContent = mode === "create" ? "Crear Sala 🔥" : "Entrar a la Sala 🚀";
    if (mode === "join") {
      $("roomCodeGroup").classList.remove("hidden");
      if (prefillCode) $("roomCodeInput").value = prefillCode;
    } else {
      $("roomCodeGroup").classList.add("hidden");
    }
    renderAvatarGrid();
    showScreen("screen-profile");
  }

  function stopSuspenseTimer() {
    if (suspenseTimer) {
      clearInterval(suspenseTimer);
      suspenseTimer = null;
    }
    lastCountdownShown = null;
  }

  function startSuspenseCountdown(countdownEndsAt) {
    if (suspenseTimer) return;
    const tick = () => {
      const remainingMs = countdownEndsAt - (Date.now() + clockOffset);
      const sec = Math.max(1, Math.min(3, Math.ceil(remainingMs / 1000)));
      $("countdownNum").textContent = String(sec);
      if (sec !== lastCountdownShown) {
        lastCountdownShown = sec;
        playTone(300 + (3 - sec) * 120, 0.15, "sawtooth", 0.1);
        vibrate(40);
      }
    };
    tick();
    suspenseTimer = setInterval(tick, 100);
  }

  function buildPlayerNameMap(playersList) {
    const map = new Map();
    playersList.forEach((p) => map.set(p.id, p));
    return map;
  }

  function renderTeamScoreboard(s) {
    const bar = $("teamScoreboard");
    const show =
      s.gameType === "teams" &&
      s.teamGame &&
      (s.phase === "teamTurn" || s.phase === "suspense" || s.phase === "teamReveal" || s.phase === "teamVictory");

    if (!show) {
      bar.classList.add("hidden");
      return;
    }

    bar.classList.remove("hidden");
    const redTarget = s.teamGame.red.currentTarget;
    const blueTarget = s.teamGame.blue.currentTarget;
    $("scoreRedPill").textContent = `🔴 Rojo: Top ${redTarget}`;
    $("scoreBluePill").textContent = `🔵 Azul: Top ${blueTarget}`;
    $("scoreRedPill").classList.toggle("active-turn", s.teamGame.activeTeam === "red" && s.phase !== "teamVictory");
    $("scoreBluePill").classList.toggle("active-turn", s.teamGame.activeTeam === "blue" && s.phase !== "teamVictory");
  }

  function getRoomJoinUrl(s) {
    const { hostname, origin } = window.location;
    const isLoopback = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
    if (!isLoopback && origin && origin !== "null") {
      return `${origin}/?room=${s.code}`;
    }
    return s.joinUrl || `${origin}/?room=${s.code}`;
  }

  function renderLobby(s) {
    $("lobbyCode").textContent = s.code;
    const qrImg = $("lobbyQr");
    if (qrImg.dataset.code !== s.code) {
      qrImg.dataset.code = s.code;
      qrImg.src = s.qrUrl;
    }
    $("joinUrlText").textContent = getRoomJoinUrl(s);

    const isTeams = s.gameType === "teams";
    $("classicPlayersSection").classList.toggle("hidden", isTeams);
    $("teamsLobbySection").classList.toggle("hidden", !isTeams);
    $("surpriseToggleRow").classList.toggle("hidden", isTeams);

    if (!isTeams) {
      $("lobbyCountBadge").textContent = String(s.players.length);
      const list = $("lobbyPlayers");
      list.textContent = "";
      s.players.forEach((p) => {
        const row = document.createElement("div");
        row.className = "player-row";

        const left = document.createElement("div");
        left.className = "player-row-left";
        const avatarSpan = document.createElement("span");
        avatarSpan.textContent = p.avatar;
        const nameSpan = document.createElement("span");
        nameSpan.textContent = p.name + (p.id === s.you.id ? " (tú)" : "");
        left.appendChild(avatarSpan);
        left.appendChild(nameSpan);
        if (p.isHost) {
          const crown = document.createElement("span");
          crown.textContent = "👑";
          left.appendChild(crown);
        }

        const dot = document.createElement("span");
        dot.className = "status-dot " + (p.connected ? "on" : "off");
        dot.title = p.connected ? "Conectado" : "Desconectado";

        row.appendChild(left);
        row.appendChild(dot);
        list.appendChild(row);
      });
    } else {
      const redPlayers = s.players.filter((p) => p.team === "red");
      const bluePlayers = s.players.filter((p) => p.team === "blue");
      $("redCountBadge").textContent = String(redPlayers.length);
      $("blueCountBadge").textContent = String(bluePlayers.length);
      $("teamRedBox").classList.toggle("my-team", s.you.team === "red");
      $("teamBlueBox").classList.toggle("my-team", s.you.team === "blue");
      $("shuffleTeamsBtn").classList.toggle("hidden", !s.you.isHost);

      const fillTeamList = (el, members) => {
        el.textContent = "";
        members.forEach((p) => {
          const item = document.createElement("div");
          item.className = "team-member-chip";
          const label = document.createElement("span");
          label.textContent = `${p.avatar} ${p.name}${p.isHost ? " 👑" : ""}`;
          const dot = document.createElement("span");
          dot.className = "status-dot " + (p.connected ? "on" : "off");
          item.appendChild(label);
          item.appendChild(dot);
          el.appendChild(item);
        });
      };
      fillTeamList($("teamRedList"), redPlayers);
      fillTeamList($("teamBlueList"), bluePlayers);
    }

    if (s.you.isHost) {
      $("hostControls").classList.remove("hidden");
      $("guestLobbyInfo").classList.add("hidden");
      $("startBtn").classList.remove("hidden");

      document.querySelectorAll(".gametype-btn").forEach((b) => {
        b.classList.toggle("selected", b.dataset.gametype === s.gameType);
      });
      document.querySelectorAll(".mode-btn").forEach((b) => {
        b.classList.toggle("selected", b.dataset.mode === s.mode);
      });
      $("surpriseToggle").checked = Boolean(s.surpriseEnabled);

      if (isTeams) {
        const redCount = s.players.filter((p) => p.team === "red").length;
        const blueCount = s.players.filter((p) => p.team === "blue").length;
        const ready = s.players.length >= 4 && redCount >= 2 && blueCount >= 2;
        $("startBtn").disabled = !ready;
        $("startBtn").textContent = ready
          ? `⚔️ Empezar ${redCount} vs ${blueCount}`
          : "Mín. 4 jugadores y 2 por equipo";
      } else {
        const count = s.players.length;
        $("startBtn").disabled = count < 3;
        $("startBtn").textContent =
          count < 3
            ? `Faltan ${3 - count} jugadores (mín. 3)`
            : `🔥 Empezar con ${count} jugadores`;
      }
    } else {
      $("hostControls").classList.add("hidden");
      $("guestLobbyInfo").classList.remove("hidden");
      $("startBtn").classList.add("hidden");
      const typeTxt = GAME_TYPE_LABELS[s.gameType] || s.gameType;
      const modeTxt = MODE_LABELS[s.mode] || s.mode;
      const extraTxt = isTeams ? "" : s.surpriseEnabled ? " · 🃏 Sorpresas ON" : " · Sorpresas OFF";
      $("guestModeReadout").textContent = `${typeTxt} · ${modeTxt}${extraTxt}`;
    }

    showScreen("screen-lobby");
  }

  function renderVoteScreen(s) {
    const modeLabel = s.mode === "caos" ? "SIN FILTROS" : s.mode.toUpperCase();
    $("voteRoundBadge").textContent = `Ronda ${s.round} · ${modeLabel}`;
    $("voteMiniProgress").textContent = `${s.voteProgress.voted}/${s.voteProgress.total} votos`;

    const isKamikaze = s.surprise && s.surprise.type === "kamikaze";
    $("kamikazeBanner").classList.toggle("active", Boolean(isKamikaze));

    $("classicInfiltratedBadge").classList.toggle("hidden", !(s.question && s.question.isInfiltrated));
    $("questionText").textContent = s.question.text;

    const grid = $("voteGrid");
    grid.textContent = "";
    s.voteTargets.forEach((target) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "vote-card";
      card.disabled = voteLocked;

      const av = document.createElement("span");
      av.className = "vote-avatar";
      av.textContent = target.avatar;

      const nm = document.createElement("span");
      nm.textContent = target.name;

      card.appendChild(av);
      card.appendChild(nm);
      card.addEventListener("click", () => {
        if (voteLocked) return;
        voteLocked = true;
        grid.querySelectorAll("button").forEach((b) => {
          b.disabled = true;
        });
        socket.emit("vote:cast", { targetId: target.id }, (res) => {
          if (!res || !res.ok) {
            voteLocked = false;
            grid.querySelectorAll("button").forEach((b) => {
              b.disabled = false;
            });
            showError(res && res.error);
          }
        });
      });
      grid.appendChild(card);
    });

    if (s.you.isHost) {
      $("hostVoteTools").classList.remove("hidden");
      $("skipQBtn").classList.toggle("hidden", s.voteProgress.voted > 0);
      $("forceCloseBtn").classList.toggle("hidden", s.voteProgress.voted < 1);
    } else {
      $("hostVoteTools").classList.add("hidden");
    }

    showScreen("screen-vote");
  }

  function renderWaitingScreen(s) {
    $("waitingTitle").textContent = s.you.isEligible
      ? "✅ Voto registrado"
      : "👀 Entras en la próxima ronda";
    $("waitingText").textContent = `Han votado ${s.voteProgress.voted} de ${s.voteProgress.total} jugadores...`;
    $("waitingQuestionReminder").textContent = s.question ? s.question.text : "";

    const list = $("waitingList");
    list.textContent = "";
    s.players.forEach((p) => {
      if (!p.inRound) return;
      const row = document.createElement("div");
      row.className = "player-row";

      const left = document.createElement("div");
      left.className = "player-row-left";
      const av = document.createElement("span");
      av.textContent = p.avatar;
      const nm = document.createElement("span");
      nm.textContent = p.name;
      left.appendChild(av);
      left.appendChild(nm);

      const status = document.createElement("span");
      status.textContent = p.hasVoted ? "✅" : "⏳";

      row.appendChild(left);
      row.appendChild(status);
      list.appendChild(row);
    });

    if (s.you.isHost && s.voteProgress.voted >= 1) {
      $("hostWaitingTools").classList.remove("hidden");
    } else {
      $("hostWaitingTools").classList.add("hidden");
    }

    showScreen("screen-waiting");
  }

  function renderSurpriseArea(s) {
    const area = $("surpriseArea");
    area.textContent = "";
    const sup = s.surprise;
    if (!sup) return;

    const card = document.createElement("div");
    card.className = "surprise-card";

    const title = document.createElement("div");
    title.className = "surprise-card-title";
    card.appendChild(title);

    if (sup.type === "kamikaze") {
      if (!sup.success) return;
      title.textContent = "🎭 FAROL KAMIKAZE · ACTIVADO";
      const alert = document.createElement("div");
      alert.className = "surprise-alert success";
      alert.textContent = "🔥 ¡Jugada maestra! Se votó a sí mismo y ganó la ronda: bebe 0 y el resto suma 1 trago.";
      card.appendChild(alert);
      area.appendChild(card);
      return;
    }

    if (sup.type === "confiesa") {
      if (sup.status === "offered") {
        title.textContent = "🗣️ CARTA SORPRESA · CONFIESA O BEBE";
        if (s.privateCard && s.privateCard.kind === "confession-offer") {
          const sub = document.createElement("div");
          sub.className = "surprise-card-sub";
          sub.textContent = "Puedes intentar salvarte cumpliendo una confesión en voz alta ante el grupo.";
          card.appendChild(sub);

          const actions = document.createElement("div");
          actions.className = "surprise-actions-row";

          const btnAccept = document.createElement("button");
          btnAccept.type = "button";
          btnAccept.className = "btn btn-gold";
          btnAccept.textContent = "⚡ Ver reto para salvarme";
          btnAccept.addEventListener("click", () => {
            btnAccept.disabled = true;
            btnDecline.disabled = true;
            socket.emit("confession:respond", { accept: true }, (res) => {
              if (!res || !res.ok) showError(res && res.error);
            });
          });

          const btnDecline = document.createElement("button");
          btnDecline.type = "button";
          btnDecline.className = "btn btn-secondary btn-compact";
          btnDecline.textContent = "🍺 Paso, prefiero beber";
          btnDecline.addEventListener("click", () => {
            btnAccept.disabled = true;
            btnDecline.disabled = true;
            socket.emit("confession:respond", { accept: false }, (res) => {
              if (!res || !res.ok) showError(res && res.error);
            });
          });

          actions.appendChild(btnAccept);
          actions.appendChild(btnDecline);
          card.appendChild(actions);
        } else {
          const sub = document.createElement("div");
          sub.className = "surprise-card-sub";
          sub.style.marginBottom = "0";
          sub.textContent = `⏳ ${sup.winnerName} está viendo una carta secreta...`;
          card.appendChild(sub);
        }
        area.appendChild(card);
        return;
      }

      if (sup.status === "judging") {
        title.textContent = "🗣️ CONFIESA O BEBE · JURADO";
        const box = document.createElement("div");
        box.className = "confession-box";
        box.textContent = sup.confession || "";
        card.appendChild(box);

        const countInfo = document.createElement("div");
        countInfo.className = "surprise-card-sub";
        const votedCount = sup.jury.saved + sup.jury.failed;
        countInfo.textContent = `Votos del jurado: ${votedCount}/${sup.jury.total} (✅ ${sup.jury.saved} · ❌ ${sup.jury.failed})`;
        card.appendChild(countInfo);

        if (s.juryCard && s.juryCard.kind === "jury") {
          const already = s.juryCard.yourVerdict !== null;
          const actions = document.createElement("div");
          actions.className = "surprise-actions-row";

          const btnSave = document.createElement("button");
          btnSave.type = "button";
          btnSave.className = "btn btn-success";
          btnSave.textContent = "✅ Se salva (0 tragos)";
          btnSave.disabled = already;
          btnSave.addEventListener("click", () => {
            btnSave.disabled = true;
            btnFail.disabled = true;
            socket.emit("confession:verdict", { saved: true }, (res) => {
              if (!res || !res.ok) showError(res && res.error);
            });
          });

          const btnFail = document.createElement("button");
          btnFail.type = "button";
          btnFail.className = "btn btn-danger";
          btnFail.textContent = "❌ Se ha rajado (+1 trago extra)";
          btnFail.disabled = already;
          btnFail.addEventListener("click", () => {
            btnSave.disabled = true;
            btnFail.disabled = true;
            socket.emit("confession:verdict", { saved: false }, (res) => {
              if (!res || !res.ok) showError(res && res.error);
            });
          });

          actions.appendChild(btnSave);
          actions.appendChild(btnFail);
          card.appendChild(actions);
        } else {
          const waitMsg = document.createElement("div");
          waitMsg.className = "surprise-card-sub";
          waitMsg.style.marginBottom = "0";
          waitMsg.textContent = "⏳ El jurado está decidiendo…";
          card.appendChild(waitMsg);
        }

        area.appendChild(card);
        return;
      }

      if (sup.status === "resolved") {
        title.textContent = "🗣️ CONFIESA O BEBE · RESUELTO";
        const alert = document.createElement("div");
        if (sup.outcome === "saved") {
          alert.className = "surprise-alert success";
          alert.textContent = `✅ ¡${sup.winnerName} ha cumplido la confesión y se salva con 0 tragos!`;
        } else if (sup.outcome === "failed") {
          alert.className = "surprise-alert fail";
          alert.textContent = `❌ ¡El jurado dice que se ha rajado! ${sup.winnerName} suma +1 trago extra.`;
        } else if (sup.outcome === "declined") {
          alert.className = "surprise-alert neutral";
          alert.textContent = `🍺 ${sup.winnerName} pasó de la confesión y bebe sus tragos.`;
        } else {
          alert.className = "surprise-alert neutral";
          alert.textContent = "⏭️ Carta saltada por el Host.";
        }
        card.appendChild(alert);
        area.appendChild(card);
        return;
      }
    }

    if (sup.type === "caza_traidor") {
      if (sup.status === "picking") {
        title.textContent = "🕵️‍♂️ CARTA SORPRESA · CAZA AL TRAIDOR";
        if (s.privateCard && s.privateCard.kind === "traitor-pick") {
          const sub = document.createElement("div");
          sub.className = "surprise-card-sub";
          sub.textContent = "Elige a 1 persona que creas que te ha votado:";
          card.appendChild(sub);

          const grid = document.createElement("div");
          grid.className = "traitor-grid";
          s.privateCard.suspects.forEach((sus) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "traitor-btn";
            btn.textContent = `${sus.avatar} ${sus.name}`;
            btn.addEventListener("click", () => {
              grid.querySelectorAll("button").forEach((b) => {
                b.disabled = true;
              });
              socket.emit("traitor:pick", { suspectId: sus.id }, (res) => {
                if (!res || !res.ok) showError(res && res.error);
              });
            });
            grid.appendChild(btn);
          });
          card.appendChild(grid);
        } else {
          const sub = document.createElement("div");
          sub.className = "surprise-card-sub";
          sub.style.marginBottom = "0";
          sub.textContent = `🕵️‍♂️ ${sup.winnerName} tiene 1 bala para cazar a un traidor...`;
          card.appendChild(sub);
        }
        area.appendChild(card);
        return;
      }

      if (sup.status === "resolved") {
        title.textContent = "🕵️‍♂️ CAZA AL TRAIDOR · RESUELTO";
        const alert = document.createElement("div");
        if (sup.outcome === "skipped") {
          alert.className = "surprise-alert neutral";
          alert.textContent = "⏭️ Carta saltada por el Host.";
        } else {
          alert.className = "surprise-alert " + (sup.caught ? "success" : "fail");
          alert.textContent = sup.resultText || "";
        }
        card.appendChild(alert);
        area.appendChild(card);
      }
    }
  }

  function renderResultsScreen(s) {
    const r = s.results;
    const pMap = buildPlayerNameMap(s.players);

    const isBombResult = Boolean(r.isBomb && !r.kamikaze && !r.pillSaved);
    $("winnerBanner").classList.toggle("kamikaze-win", Boolean(r.kamikaze));
    $("winnerBanner").classList.toggle("bomb-win", isBombResult);
    const bombBadge = $("resultBombBadge");
    bombBadge.classList.toggle("hidden", !isBombResult);
    if (isBombResult) {
      bombBadge.textContent = r.drinksEach >= 5 ? "💀 PREGUNTA BOMBA EXTREMA" : "💀 PREGUNTA BOMBA";
    }
    $("resultTag").textContent = r.tag;
    $("winnerNames").textContent = r.winnerIds
      .map((id) => {
        const p = pMap.get(id);
        return p ? `${p.avatar} ${p.name}` : "";
      })
      .filter(Boolean)
      .join(" & ");

    const pill = $("drinkPill");
    pill.textContent = r.pill;
    pill.classList.toggle("saved", Boolean(r.pillSaved || r.kamikaze));

    renderSurpriseArea(s);

    const bars = $("resultBars");
    bars.textContent = "";
    r.bars.forEach((b) => {
      const p = pMap.get(b.id);
      if (!p) return;
      const row = document.createElement("div");
      row.className = "bar-row";

      const head = document.createElement("div");
      head.className = "bar-head";

      const left = document.createElement("span");
      left.textContent = `${p.avatar} ${p.name}`;

      const right = document.createElement("span");
      right.textContent = `${b.count} ${b.count === 1 ? "voto" : "votos"} (${b.pct}%)`;

      head.appendChild(left);
      head.appendChild(right);

      const track = document.createElement("div");
      track.className = "bar-track";
      const fill = document.createElement("div");
      fill.className = "bar-fill";
      fill.style.width = `${b.pct}%`;
      track.appendChild(fill);

      row.appendChild(head);
      row.appendChild(track);
      bars.appendChild(row);
    });

    const surprisePending =
      s.surprise &&
      (s.surprise.type === "confiesa" || s.surprise.type === "caza_traidor") &&
      s.surprise.status !== "resolved";

    if (s.you.isHost) {
      $("hostResultTools").classList.remove("hidden");
      $("guestResultWait").classList.add("hidden");
      $("hostNextBtn").disabled = Boolean(surprisePending);
      $("skipSurpriseBtn").classList.toggle("hidden", !surprisePending);
    } else {
      $("hostResultTools").classList.add("hidden");
      $("guestResultWait").classList.remove("hidden");
    }

    showScreen("screen-results");
  }

  function renderLightningScreen(s) {
    $("lightningRoundBadge").textContent = `Ronda ${s.round} · ⚡ RELÁMPAGO`;
    $("lightningTitle").textContent = s.lightning ? s.lightning.title : "⚡ RELÁMPAGO";
    $("lightningText").textContent = s.lightning ? s.lightning.text : "";

    if (s.you.isHost) {
      $("lightningNextBtn").classList.remove("hidden");
      $("guestLightningWait").classList.add("hidden");
    } else {
      $("lightningNextBtn").classList.add("hidden");
      $("guestLightningWait").classList.remove("hidden");
    }

    showScreen("screen-lightning");
  }

  // --- TEAM MODE RENDERERS ---
  function renderTeamMemberStatusList(el, memberIds, answeredSet, pMap) {
    el.textContent = "";
    memberIds.forEach((id) => {
      const p = pMap.get(id);
      if (!p) return;
      const row = document.createElement("div");
      row.className = "player-row";
      const left = document.createElement("div");
      left.className = "player-row-left";
      const av = document.createElement("span");
      av.textContent = p.avatar;
      const nm = document.createElement("span");
      nm.textContent = p.name;
      left.appendChild(av);
      left.appendChild(nm);

      const st = document.createElement("span");
      st.textContent = answeredSet.has(id) ? "✅" : "⏳";

      row.appendChild(left);
      row.appendChild(st);
      el.appendChild(row);
    });
  }

  function renderTeamTurn(s) {
    const tt = s.teamTurn;
    const pMap = buildPlayerNameMap(s.players);
    const answeredSet = new Set(tt.answeredIds);
    const teamName = TEAM_LABELS[tt.activeTeam] || tt.activeTeam;
    const modeLabel = s.mode === "caos" ? "SIN FILTROS" : s.mode.toUpperCase();

    if (s.you.isActiveTeam && !s.you.hasAnswered) {
      $("teamActiveRoundBadge").textContent = `Turno ${s.round} · ${teamName} · ${modeLabel}`;
      $("teamActiveProgress").textContent = `${tt.answered}/${tt.total} listos`;
      $("teamActiveInfiltratedBadge").classList.toggle("hidden", !tt.isInfiltrated);
      $("teamActiveTargetBadge").textContent = `🎯 OBJETIVO: Exactamente ${tt.target} debéis pulsar SÍ`;
      $("teamActiveQuestion").textContent = tt.questionText;
      $("btnTeamYes").textContent = `✋ SÍ, estoy en el Top ${tt.target}`;
      $("btnTeamYes").disabled = teamAnswerLocked;
      $("btnTeamNo").disabled = teamAnswerLocked;

      if (s.you.isHost) {
        $("hostTeamActiveTools").classList.remove("hidden");
        $("skipTeamQBtn").classList.toggle("hidden", tt.answered > 0);
        $("forceCloseTeamBtn").classList.toggle("hidden", tt.answered < 1);
      } else {
        $("hostTeamActiveTools").classList.add("hidden");
      }

      showScreen("screen-team-active");
      return;
    }

    if (s.you.isActiveTeam && s.you.hasAnswered) {
      $("teamWaitTitle").textContent = "✅ Respuesta registrada";
      $("teamWaitText").textContent = `Han votado ${tt.answered} de ${tt.total} de tu equipo...`;
      $("teamWaitQuestion").textContent = tt.questionText;
      renderTeamMemberStatusList($("teamWaitList"), tt.memberIds, answeredSet, pMap);
      $("hostTeamWaitTools").classList.toggle("hidden", !(s.you.isHost && tt.answered >= 1));
      showScreen("screen-team-wait");
      return;
    }

    // Rival team or late joiner spectator view
    $("teamSpecRoundBadge").textContent = `Turno ${s.round} · ${teamName}`;
    $("teamSpecMini").textContent = `${tt.answered}/${tt.total} listos`;
    $("teamSpecInfiltratedBadge").classList.toggle("hidden", !tt.isInfiltrated);
    $("teamSpecTarget").textContent = `🎯 OBJETIVO: Exactamente ${tt.target} del ${teamName}`;
    $("teamSpecQuestion").textContent = tt.questionText;
    $("teamSpecProgress").textContent = `Han votado ${tt.answered} de ${tt.total} del ${teamName}...`;
    renderTeamMemberStatusList($("teamSpecList"), tt.memberIds, answeredSet, pMap);

    if (s.you.isHost) {
      $("hostTeamSpecTools").classList.remove("hidden");
      $("skipTeamSpecQBtn").classList.toggle("hidden", tt.answered > 0);
      $("forceCloseTeamSpecBtn").classList.toggle("hidden", tt.answered < 1);
    } else {
      $("hostTeamSpecTools").classList.add("hidden");
    }

    showScreen("screen-team-spectator");
  }

  function renderYesNoColumns(yesEl, noEl, yesIds, noIds, pMap) {
    const fill = (el, ids, emptyText) => {
      el.textContent = "";
      if (ids.length === 0) {
        const empty = document.createElement("div");
        empty.className = "sub";
        empty.textContent = emptyText;
        el.appendChild(empty);
        return;
      }
      ids.forEach((id) => {
        const p = pMap.get(id);
        if (!p) return;
        const item = document.createElement("div");
        item.className = "reveal-person";
        item.textContent = `${p.avatar} ${p.name}`;
        el.appendChild(item);
      });
    };
    fill(yesEl, yesIds, "Nadie");
    fill(noEl, noIds, "Nadie");
  }

  function renderTeamReveal(s) {
    const tr = s.teamReveal;
    const pMap = buildPlayerNameMap(s.players);
    const activeLabel = TEAM_LABELS[tr.activeTeam];
    const banner = $("teamRevealBanner");
    const pill = $("teamRevealPill");

    banner.classList.toggle("team-success-banner", tr.success);
    banner.classList.toggle("team-fail-banner", !tr.success);
    pill.classList.toggle("saved", tr.success);

    $("teamRevealTag").textContent = tr.success
      ? `🔥 ¡ACIERTO DEL ${activeLabel.toUpperCase()}!`
      : `💥 ¡FALLO DEL ${activeLabel.toUpperCase()}!`;
    $("teamRevealCount").textContent = `Objetivo: ${tr.target} · Han pulsado SÍ: ${tr.yesCount}`;
    pill.textContent = tr.success
      ? `🔥 ¡RACHA! Baja a Top ${tr.nextTarget}`
      : `🍺 El ${activeLabel} bebe ${formatDrinks(tr.drinksEach)} cada uno`;

    $("teamRevealInfiltratedBadge").classList.toggle("hidden", !tr.isInfiltrated);
    $("teamRevealQuestion").textContent = tr.questionText;
    renderYesNoColumns($("teamRevealYesList"), $("teamRevealNoList"), tr.yesIds, tr.noIds, pMap);

    if (s.you.isHost) {
      $("hostTeamRevealTools").classList.remove("hidden");
      $("guestTeamRevealWait").classList.add("hidden");
      $("teamNextBtn").textContent = tr.streak
        ? `🔥 ¡Racha! A por el Top ${tr.nextTarget}`
        : `➡️ Turno del ${TEAM_LABELS[tr.nextTeam]}`;
    } else {
      $("hostTeamRevealTools").classList.add("hidden");
      $("guestTeamRevealWait").classList.remove("hidden");
    }

    showScreen("screen-team-reveal");
  }

  function renderTeamVictory(s) {
    const tv = s.teamVictory;
    const pMap = buildPlayerNameMap(s.players);
    const winnerName = tv.winner === "red" ? "EQUIPO ROJO" : "EQUIPO AZUL";
    $("teamVictoryTitle").textContent = `🏆 ¡VICTORIA DEL ${winnerName}!`;
    $("teamVictoryPenalty").textContent = `🍺 EL EQUIPO PERDEDOR BEBE ${tv.loserDrinks} TRAGOS (O CHUPITO)`;
    $("teamVictoryStats").textContent = `Objetivo: ${tv.target} · Han pulsado SÍ: ${tv.yesCount}`;
    renderYesNoColumns($("teamVictoryYesList"), $("teamVictoryNoList"), tv.yesIds, tv.noIds, pMap);

    if (s.you.isHost) {
      $("hostVictoryTools").classList.remove("hidden");
      $("guestVictoryWait").classList.add("hidden");
    } else {
      $("hostVictoryTools").classList.add("hidden");
      $("guestVictoryWait").classList.remove("hidden");
    }

    showScreen("screen-team-victory");
  }

  function renderRanking() {
    const list = $("rankList");
    list.textContent = "";
    if (!state || state.players.length === 0) {
      const p = document.createElement("p");
      p.className = "sub";
      p.textContent = "Aún no hay jugadores.";
      list.appendChild(p);
      return;
    }
    const ranked = [...state.players].sort((a, b) => b.drinks - a.drinks);
    ranked.forEach((p, idx) => {
      const row = document.createElement("div");
      row.className = "rank-row";

      const left = document.createElement("span");
      const teamDot = p.team === "red" ? "🔴 " : p.team === "blue" ? "🔵 " : "";
      left.textContent = `#${idx + 1} ${teamDot}${p.avatar} ${p.name}`;

      const right = document.createElement("span");
      right.textContent = `🍺 ${formatDrinks(p.drinks)}`;

      row.appendChild(left);
      row.appendChild(right);
      list.appendChild(row);
    });
  }

  function renderPartySummary(s) {
    const sum = s.partySummary || { podium: [], awards: [] };
    const medals = ["🥇", "🥈", "🥉"];

    const podiumEl = $("summaryPodium");
    podiumEl.textContent = "";
    if (!sum.podium || sum.podium.length === 0) {
      const empty = document.createElement("p");
      empty.className = "sub";
      empty.textContent = "Sin jugadores.";
      podiumEl.appendChild(empty);
    } else {
      sum.podium.forEach((p, idx) => {
        const row = document.createElement("div");
        row.className = "podium-row";

        const left = document.createElement("span");
        left.textContent = `${medals[idx] || `#${idx + 1}`} ${p.avatar} ${p.name}`;

        const right = document.createElement("span");
        right.textContent = `🍺 ${formatDrinks(p.drinks)}`;

        row.appendChild(left);
        row.appendChild(right);
        podiumEl.appendChild(row);
      });
    }

    const awardsEl = $("summaryAwards");
    awardsEl.textContent = "";
    (sum.awards || []).forEach((a) => {
      const card = document.createElement("div");
      card.className = "award-card";

      const left = document.createElement("div");
      left.className = "award-left";

      const icon = document.createElement("span");
      icon.className = "award-icon";
      icon.textContent = a.icon;

      const textWrap = document.createElement("div");
      const titleEl = document.createElement("div");
      titleEl.className = "award-title";
      titleEl.textContent = a.title;

      const winnerEl = document.createElement("div");
      winnerEl.className = "award-winner";
      winnerEl.textContent = `${a.winnerAvatar} ${a.winnerName}`;

      textWrap.appendChild(titleEl);
      textWrap.appendChild(winnerEl);
      left.appendChild(icon);
      left.appendChild(textWrap);

      const detailEl = document.createElement("div");
      detailEl.className = "award-detail";
      detailEl.textContent = a.detail;

      card.appendChild(left);
      card.appendChild(detailEl);
      awardsEl.appendChild(card);
    });

    $("newPartyBtn").classList.toggle("hidden", !s.you.isHost);
    $("guestSummaryWait").classList.toggle("hidden", s.you.isHost);
    showScreen("screen-party-summary");
  }

  function renderTransferHostList() {
    if (!state) return;
    const list = $("transferHostList");
    list.textContent = "";
    const candidates = state.players.filter((p) => p.id !== state.you.id && p.connected);
    if (candidates.length === 0) {
      const p = document.createElement("p");
      p.className = "sub";
      p.textContent = "No hay otros jugadores conectados ahora mismo.";
      list.appendChild(p);
      return;
    }
    candidates.forEach((c) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "transfer-host-btn";

      const left = document.createElement("span");
      left.textContent = `${c.avatar} ${c.name}`;

      const right = document.createElement("span");
      right.textContent = "Ceder 👑";

      btn.appendChild(left);
      btn.appendChild(right);
      btn.addEventListener("click", () => {
        socket.emit("host:transfer", { targetPlayerId: c.id }, (res) => {
          if (!res || !res.ok) {
            showError(res && res.error);
            return;
          }
          $("transferHostModal").classList.remove("open");
          playTone(720, 0.12, "triangle");
        });
      });
      list.appendChild(btn);
    });
  }

  function updateInfiltratePreview() {
    if (!state) return;
    const isTeams = state.gameType === "teams";
    $("infiltratePreviewWrap").classList.toggle("hidden", !isTeams);
    if (isTeams) {
      $("infiltrateInput").placeholder = "Ej: con más probabilidades de ligar hoy";
      const target = state.teamTurn ? state.teamTurn.target : 2;
      const body = $("infiltrateInput").value.trim() || "...";
      $("infiltratePreview").textContent =
        target > 1
          ? `¿Estás entre los ${target} de tu equipo ${body}?`
          : `¿Eres la persona nº 1 de tu equipo ${body}?`;
    } else {
      $("infiltrateInput").placeholder = "Ej: ¿Quién del grupo...";
    }
  }

  function render() {
    if (!state) return;

    const inSummary = state.phase === "partySummary";
    const otherConnected = state.players.some((p) => p.id !== state.you.id && p.connected);

    $("topbarRoomChip").textContent = state.code;
    $("topbarRoomChip").classList.remove("hidden");
    $("btnInfiltrate").classList.toggle("hidden", inSummary);
    $("btnTransferHost").classList.toggle("hidden", !(state.you.isHost && otherConnected && !inSummary));
    $("btnEndParty").classList.toggle("hidden", !(state.you.isHost && !inSummary));
    $("btnRank").classList.remove("hidden");

    if (!state.you.isHost || inSummary) {
      $("transferHostModal").classList.remove("open");
      $("endPartyConfirmModal").classList.remove("open");
    }
    if (inSummary) {
      $("infiltrateModal").classList.remove("open");
    }

    if (state.phase !== "suspense") {
      stopSuspenseTimer();
    }
    if (state.phase !== "question" || !state.you.hasVoted) {
      voteLocked = false;
    }
    if (state.phase !== "teamTurn" || !state.you.hasAnswered) {
      teamAnswerLocked = false;
    }

    renderTeamScoreboard(state);

    if (state.phase === "lobby") {
      renderLobby(state);
    } else if (state.phase === "question") {
      if (state.you.isEligible && !state.you.hasVoted) {
        renderVoteScreen(state);
      } else {
        renderWaitingScreen(state);
      }
    } else if (state.phase === "suspense") {
      $("suspenseLabel").textContent =
        state.gameType === "teams" ? "Comprobando telepatía... 🥁" : "Contando votos anónimos... 🥁";
      showScreen("screen-suspense");
      startSuspenseCountdown(state.countdownEndsAt);
    } else if (state.phase === "results") {
      renderResultsScreen(state);
    } else if (state.phase === "lightning") {
      renderLightningScreen(state);
    } else if (state.phase === "teamTurn") {
      renderTeamTurn(state);
    } else if (state.phase === "teamReveal") {
      renderTeamReveal(state);
    } else if (state.phase === "teamVictory") {
      renderTeamVictory(state);
    } else if (state.phase === "partySummary") {
      renderPartySummary(state);
    }

    if ($("rankModal").classList.contains("open")) {
      renderRanking();
    }
    if ($("transferHostModal").classList.contains("open")) {
      renderTransferHostList();
    }
    if ($("infiltrateModal").classList.contains("open")) {
      updateInfiltratePreview();
    }
  }

  function resetToHome() {
    state = null;
    stopSuspenseTimer();
    releaseWakeLock();
    $("teamScoreboard").classList.add("hidden");
    $("topbarRoomChip").classList.add("hidden");
    $("btnInfiltrate").classList.add("hidden");
    $("btnTransferHost").classList.add("hidden");
    $("btnEndParty").classList.add("hidden");
    $("btnRank").classList.add("hidden");
    $("rankModal").classList.remove("open");
    $("infiltrateModal").classList.remove("open");
    $("transferHostModal").classList.remove("open");
    $("endPartyConfirmModal").classList.remove("open");
    if (initialRoomParam) {
      openProfile("join", initialRoomParam);
    } else {
      showScreen("screen-home");
    }
  }

  // --- SOCKET CONNECTION ---
  const socket = io({
    reconnectionDelay: 500,
    reconnectionDelayMax: 3000
  });

  socket.on("connect", () => {
    $("reconnectBanner").classList.remove("show");
    const saved = loadSession();
    if (saved && saved.roomCode && saved.playerId && saved.token) {
      socket.emit("session:resume", saved, (res) => {
        if (!res || !res.ok) {
          clearSession();
          showToast("La sala ha caducado o ya no existe.");
          resetToHome();
        } else {
          requestWakeLock();
        }
      });
    } else if (!state) {
      resetToHome();
    }
  });

  socket.on("disconnect", () => {
    $("reconnectBanner").classList.add("show");
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      if (!socket.connected) socket.connect();
      if (state) requestWakeLock();
    }
  });

  socket.on("room:state", (nextState) => {
    state = nextState;
    clockOffset = nextState.serverNow - Date.now();
    render();
  });

  socket.on("room:toast", ({ message }) => {
    if (message) showToast(message);
  });

  socket.on("fx", ({ type }) => {
    if (type === "vote") {
      playTone(720, 0.1, "sine");
      vibrate(30);
    } else if (type === "surprise-reveal") {
      playSurpriseSound("reveal");
    } else if (type === "success") {
      playSurpriseSound("success");
      launchConfetti();
    } else if (type === "fail") {
      playSurpriseSound("fail");
    } else if (type === "results-bomb") {
      playTone(180, 0.28, "sawtooth", 0.2);
      setTimeout(() => playTone(260, 0.3, "sawtooth", 0.18), 110);
      setTimeout(() => playTone(120, 0.45, "triangle", 0.22), 230);
      vibrate([120, 60, 120, 60, 260]);
      launchConfetti();
    } else if (type === "results") {
      playTone(880, 0.25, "triangle", 0.2);
      setTimeout(() => playTone(1100, 0.35, "triangle", 0.18), 140);
      vibrate([80, 50, 140]);
      launchConfetti();
    } else if (type === "team-success") {
      playSurpriseSound("success");
      launchConfetti(45);
    } else if (type === "team-fail") {
      playSurpriseSound("fail");
      vibrate([120, 60, 180]);
    } else if (type === "team-victory") {
      playSurpriseSound("success");
      setTimeout(() => playTone(1318.5, 0.3, "triangle", 0.2), 240);
      vibrate([100, 50, 100, 50, 220]);
      launchConfetti(110);
    }
  });

  socket.on("room:closed", () => {
    clearSession();
    showToast("La sala se ha cerrado.");
    resetToHome();
  });

  // --- STATIC EVENT HANDLERS ---
  $("btnGoCreate").addEventListener("click", () => openProfile("create"));
  $("btnGoJoin").addEventListener("click", () => openProfile("join", initialRoomParam));
  $("profileBackBtn").addEventListener("click", () => showScreen("screen-home"));

  $("roomCodeInput").addEventListener("input", (e) => {
    e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, "");
  });

  function submitProfile() {
    const name = $("nameInput").value.trim();
    if (!name) {
      showError("INVALID_NAME");
      return;
    }
    $("profileSubmitBtn").disabled = true;

    if (profileMode === "create") {
      socket.emit(
        "room:create",
        { name, avatar: chosenAvatar, debugSurprise: debugSurpriseParam },
        (res) => {
          $("profileSubmitBtn").disabled = false;
          if (!res || !res.ok) {
            showError(res && res.error);
            return;
          }
          saveSession({ roomCode: res.roomCode, playerId: res.playerId, token: res.token });
          cleanUrlParams();
          requestWakeLock();
          playTone(620, 0.1, "triangle");
        }
      );
    } else {
      const code = $("roomCodeInput").value.trim().toUpperCase();
      if (code.length !== 4) {
        $("profileSubmitBtn").disabled = false;
        showError("ROOM_NOT_FOUND");
        return;
      }
      socket.emit("room:join", { roomCode: code, name, avatar: chosenAvatar }, (res) => {
        $("profileSubmitBtn").disabled = false;
        if (!res || !res.ok) {
          showError(res && res.error);
          return;
        }
        saveSession({ roomCode: res.roomCode, playerId: res.playerId, token: res.token });
        cleanUrlParams();
        requestWakeLock();
        playTone(620, 0.1, "triangle");
      });
    }
  }

  $("profileSubmitBtn").addEventListener("click", submitProfile);
  $("nameInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") submitProfile();
  });

  document.querySelectorAll(".gametype-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      socket.emit("host:updateSettings", { gameType: btn.dataset.gametype }, (res) => {
        if (!res || !res.ok) showError(res && res.error);
        else playTone(520, 0.08, "triangle");
      });
    });
  });

  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      socket.emit("host:updateSettings", { mode: btn.dataset.mode }, (res) => {
        if (!res || !res.ok) showError(res && res.error);
        else playTone(440, 0.07);
      });
    });
  });

  $("surpriseToggle").addEventListener("change", (e) => {
    socket.emit("host:updateSettings", { surpriseEnabled: e.target.checked }, (res) => {
      if (!res || !res.ok) showError(res && res.error);
      else playTone(e.target.checked ? 620 : 320, 0.08, "triangle");
    });
  });

  $("teamRedBox").addEventListener("click", () => {
    if (!state || state.phase !== "lobby" || state.gameType !== "teams") return;
    socket.emit("team:choose", { team: "red" }, (res) => {
      if (!res || !res.ok) showError(res && res.error);
      else playTone(500, 0.07);
    });
  });

  $("teamBlueBox").addEventListener("click", () => {
    if (!state || state.phase !== "lobby" || state.gameType !== "teams") return;
    socket.emit("team:choose", { team: "blue" }, (res) => {
      if (!res || !res.ok) showError(res && res.error);
      else playTone(560, 0.07);
    });
  });

  $("shuffleTeamsBtn").addEventListener("click", () => {
    socket.emit("host:shuffleTeams", {}, (res) => {
      if (!res || !res.ok) showError(res && res.error);
      else playTone(640, 0.1, "triangle");
    });
  });

  $("startBtn").addEventListener("click", () => {
    socket.emit("host:start", {}, (res) => {
      if (!res || !res.ok) showError(res && res.error);
      else playTone(660, 0.14, "triangle");
    });
  });

  $("leaveBtn").addEventListener("click", () => {
    socket.emit("room:leave", {}, () => {
      clearSession();
      resetToHome();
    });
  });

  const handleSkipQuestion = () => {
    socket.emit("host:skipQuestion", {}, (res) => {
      if (!res || !res.ok) showError(res && res.error);
      else playTone(350, 0.08);
    });
  };
  $("skipQBtn").addEventListener("click", handleSkipQuestion);
  $("skipTeamQBtn").addEventListener("click", handleSkipQuestion);
  $("skipTeamSpecQBtn").addEventListener("click", handleSkipQuestion);

  const handleForceClose = () => {
    socket.emit("host:forceClose", {}, (res) => {
      if (!res || !res.ok) showError(res && res.error);
    });
  };
  $("forceCloseBtn").addEventListener("click", handleForceClose);
  $("forceCloseWaitBtn").addEventListener("click", handleForceClose);
  $("forceCloseTeamBtn").addEventListener("click", handleForceClose);
  $("forceCloseTeamWaitBtn").addEventListener("click", handleForceClose);
  $("forceCloseTeamSpecBtn").addEventListener("click", handleForceClose);

  function submitTeamAnswer(yes) {
    if (teamAnswerLocked) return;
    teamAnswerLocked = true;
    $("btnTeamYes").disabled = true;
    $("btnTeamNo").disabled = true;
    socket.emit("team:answer", { yes }, (res) => {
      if (!res || !res.ok) {
        teamAnswerLocked = false;
        $("btnTeamYes").disabled = false;
        $("btnTeamNo").disabled = false;
        showError(res && res.error);
      }
    });
  }
  $("btnTeamYes").addEventListener("click", () => submitTeamAnswer(true));
  $("btnTeamNo").addEventListener("click", () => submitTeamAnswer(false));

  const handleHostNext = () => {
    socket.emit("host:next", {}, (res) => {
      if (!res || !res.ok) showError(res && res.error);
    });
  };
  $("hostNextBtn").addEventListener("click", handleHostNext);
  $("lightningNextBtn").addEventListener("click", handleHostNext);
  $("teamNextBtn").addEventListener("click", handleHostNext);

  $("rematchBtn").addEventListener("click", () => {
    socket.emit("host:rematch", {}, (res) => {
      if (!res || !res.ok) showError(res && res.error);
    });
  });

  $("skipSurpriseBtn").addEventListener("click", () => {
    socket.emit("host:skipSurprise", {}, (res) => {
      if (!res || !res.ok) showError(res && res.error);
    });
  });

  const handleBackLobby = () => {
    socket.emit("host:backToLobby", {}, (res) => {
      if (!res || !res.ok) showError(res && res.error);
    });
  };
  $("backLobbyBtn").addEventListener("click", handleBackLobby);
  $("teamBackLobbyBtn").addEventListener("click", handleBackLobby);
  $("victoryLobbyBtn").addEventListener("click", handleBackLobby);

  $("btnRank").addEventListener("click", () => {
    renderRanking();
    $("rankModal").classList.add("open");
  });
  $("closeRankBtn").addEventListener("click", () => $("rankModal").classList.remove("open"));

  $("btnInfiltrate").addEventListener("click", () => {
    $("infiltrateInput").value = "";
    updateInfiltratePreview();
    $("infiltrateModal").classList.add("open");
  });
  $("infiltrateInput").addEventListener("input", updateInfiltratePreview);
  $("cancelInfiltrateBtn").addEventListener("click", () => $("infiltrateModal").classList.remove("open"));
  $("saveInfiltrateBtn").addEventListener("click", () => {
    const text = $("infiltrateInput").value.trim();
    if (text.length < 5) {
      showToast("Escribe una pregunta de al menos 5 caracteres.");
      return;
    }
    socket.emit("question:infiltrate", { text }, (res) => {
      if (!res || !res.ok) {
        showError(res && res.error);
        return;
      }
      $("infiltrateModal").classList.remove("open");
      playTone(600, 0.12);
      showToast("🕵️ Pregunta infiltrada en el mazo");
    });
  });

  $("btnTransferHost").addEventListener("click", () => {
    renderTransferHostList();
    $("transferHostModal").classList.add("open");
  });
  $("cancelTransferHostBtn").addEventListener("click", () => $("transferHostModal").classList.remove("open"));

  $("btnEndParty").addEventListener("click", () => {
    $("endPartyConfirmModal").classList.add("open");
  });
  $("cancelEndPartyBtn").addEventListener("click", () => $("endPartyConfirmModal").classList.remove("open"));
  $("confirmEndPartyBtn").addEventListener("click", () => {
    socket.emit("host:endParty", {}, (res) => {
      if (!res || !res.ok) {
        showError(res && res.error);
        return;
      }
      $("endPartyConfirmModal").classList.remove("open");
    });
  });

  $("newPartyBtn").addEventListener("click", () => {
    socket.emit("host:newParty", {}, (res) => {
      if (!res || !res.ok) showError(res && res.error);
      else playTone(620, 0.12, "triangle");
    });
  });

  $("btnSound").addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    $("btnSound").textContent = soundEnabled ? "🔊" : "🔇";
  });

  // --- PWA: SERVICE WORKER E INSTALACIÓN ---
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }

  let deferredInstallPrompt = null;

  function isRunningStandalone() {
    return (
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true
    );
  }

  function updateInstallButton() {
    const btn = $("btnInstallApp");
    if (!btn) return;
    btn.classList.toggle("hidden", isRunningStandalone());
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    updateInstallButton();
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    updateInstallButton();
    showToast("🎉 ¡SIN FILTROS instalada en tu móvil!");
  });

  const btnInstallApp = $("btnInstallApp");
  if (btnInstallApp) {
    btnInstallApp.addEventListener("click", async () => {
      if (deferredInstallPrompt) {
        try {
          deferredInstallPrompt.prompt();
          await deferredInstallPrompt.userChoice;
        } catch {
          // Ignorar cancelaciones
        }
        deferredInstallPrompt = null;
        updateInstallButton();
        return;
      }
      $("installModal").classList.add("open");
    });
  }

  const closeInstallModalBtn = $("closeInstallModalBtn");
  if (closeInstallModalBtn) {
    closeInstallModalBtn.addEventListener("click", () => {
      $("installModal").classList.remove("open");
    });
  }

  updateInstallButton();
})();
