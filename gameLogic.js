function formatDrinks(n, upper = false) {
  const word = n === 1 ? "trago" : "tragos";
  return `${n} ${upper ? word.toUpperCase() : word}`;
}

function questionBadge(d) {
  const isBomb = d >= 4;
  if (d >= 5) {
    return { text: "💀 BOMBA EXTREMA · 5 TRAGOS EN JUEGO", isBomb: true };
  }
  if (d === 4) {
    return { text: "💀 BOMBA · 4 TRAGOS EN JUEGO", isBomb: true };
  }
  const icon = d >= 3 ? "🔥" : "🍺";
  return { text: `${icon} En juego: ${formatDrinks(d)}`, isBomb };
}

function shuffle(arr, rng = Math.random) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function drawNoRepeat(deck, source, lastKey, keyFn = (x) => x, rng = Math.random) {
  let nextDeck = Array.isArray(deck) ? [...deck] : [];
  if (nextDeck.length === 0) {
    nextDeck = shuffle(source, rng);
    if (nextDeck.length > 1 && lastKey !== null && lastKey !== undefined && keyFn(nextDeck[nextDeck.length - 1]) === lastKey) {
      const swapIdx = Math.floor(rng() * (nextDeck.length - 1));
      [nextDeck[nextDeck.length - 1], nextDeck[swapIdx]] = [nextDeck[swapIdx], nextDeck[nextDeck.length - 1]];
    }
  }
  const item = nextDeck.pop();
  return { item, deck: nextDeck };
}

function rollSurprise({ enabled, cooldown, categoryIndex }, rng = Math.random) {
  if (!enabled) {
    return { type: null, state: { enabled, cooldown, categoryIndex } };
  }
  if (cooldown > 0) {
    return { type: null, state: { enabled, cooldown: cooldown - 1, categoryIndex } };
  }
  if (rng() < 0.30) {
    const categories = ["pre", "post", "relampago"];
    const cat = categories[categoryIndex % categories.length];
    const type = cat === "pre" ? "kamikaze" : cat === "post" ? "post" : "relampago";
    return {
      type,
      state: { enabled, cooldown: 2, categoryIndex: categoryIndex + 1 }
    };
  }
  return { type: null, state: { enabled, cooldown, categoryIndex } };
}

function computeResults({ question, voteDetails, eligibleVoterIds, roundPlayerIds, surpriseType }) {
  const counts = {};
  for (const id of roundPlayerIds) counts[id] = 0;
  for (const targetId of voteDetails.values()) {
    if (Object.prototype.hasOwnProperty.call(counts, targetId)) {
      counts[targetId] += 1;
    }
  }

  const totalVotes = voteDetails.size;
  let maxCount = -1;
  for (const id of roundPlayerIds) {
    if (counts[id] > maxCount) maxCount = counts[id];
  }
  const winnerIds = roundPlayerIds.filter((id) => counts[id] === maxCount);
  const isTie = winnerIds.length > 1;
  const isUnanimous =
    !isTie &&
    eligibleVoterIds.length >= 4 &&
    totalVotes === eligibleVoterIds.length &&
    counts[winnerIds[0]] === totalVotes;

  const kamikaze =
    surpriseType === "kamikaze" &&
    !isTie &&
    voteDetails.get(winnerIds[0]) === winnerIds[0];

  const d = question.drinks;
  const deltas = {};
  for (const id of roundPlayerIds) deltas[id] = 0;

  let drinksEach;
  let tag;
  let pill;

  if (kamikaze) {
    drinksEach = 0;
    const wId = winnerIds[0];
    for (const id of roundPlayerIds) {
      if (id !== wId) deltas[id] = 1;
    }
    tag = "🎭 ¡FAROL KAMIKAZE LOGRADO! 🎭";
    pill = "🥂 SE SALVA · RESTO BEBE 1";
  } else if (isUnanimous) {
    drinksEach = Math.min(d + 1, 5);
    deltas[winnerIds[0]] = drinksEach;
    tag = "🚨 ¡UNANIMIDAD TOTAL! TODOS TE SEÑALAN 🚨";
    pill = drinksEach === 5
      ? "🚨 UNANIMIDAD · 5 TRAGOS O CHUPITO"
      : `🍻 ¡BEBE ${formatDrinks(drinksEach, true)}!`;
  } else if (isTie) {
    drinksEach = Math.min(3, Math.max(1, d - 1));
    for (const id of winnerIds) deltas[id] = drinksEach;
    tag = "⚖️ ¡EMPATE! BEBEN TODOS LOS EMPATADOS";
    pill = `🍺 BEBEN ${formatDrinks(drinksEach, true)} CADA UNO`;
  } else {
    drinksEach = d;
    deltas[winnerIds[0]] = drinksEach;
    tag = "🎯 EL GRUPO HA HABLADO";
    pill = `🍺 BEBE ${formatDrinks(drinksEach, true)}`;
  }

  const bars = [...roundPlayerIds]
    .sort((a, b) => counts[b] - counts[a])
    .map((id) => ({
      id,
      count: counts[id],
      pct: totalVotes > 0 ? Math.round((counts[id] / totalVotes) * 100) : 0
    }));

  return {
    counts,
    totalVotes,
    winnerIds,
    isTie,
    isUnanimous,
    kamikaze,
    drinksEach,
    deltas,
    tag,
    pill,
    bars
  };
}

function juryOutcome(verdicts, jurorIds) {
  const n = jurorIds.length;
  if (n === 0) return null;
  let saved = 0;
  let failed = 0;
  for (const id of jurorIds) {
    if (!verdicts.has(id)) continue;
    if (verdicts.get(id) === true) saved += 1;
    else failed += 1;
  }
  const maj = Math.floor(n / 2) + 1;
  if (saved >= maj) return "saved";
  if (failed >= maj) return "failed";
  if (saved + failed >= n) return "failed";
  return null;
}

function computeStartTarget(redCount, blueCount) {
  return Math.max(1, Math.min(redCount, blueCount) - 1);
}

function balancedTeams(ids, rng = Math.random) {
  const shuffled = shuffle(ids, rng);
  const result = {};
  shuffled.forEach((id, idx) => {
    result[id] = idx % 2 === 0 ? "red" : "blue";
  });
  return result;
}

function buildTeamQuestionText(q, target) {
  if (target > 1) {
    return `¿Estás entre los ${target} de tu equipo ${q.plural}?`;
  }
  return `¿Eres la persona nº 1 de tu equipo ${q.singular}?`;
}

function resolveTeamTurn({ target, answers, memberIds }) {
  const yesIds = memberIds.filter((id) => answers.get(id) === true);
  const noIds = memberIds.filter((id) => answers.get(id) !== true);
  const yesCount = yesIds.length;
  const success = yesCount === target;
  const victory = success && target === 1;
  const drinksEach = success ? 0 : Math.min(4, Math.abs(yesCount - target));
  return {
    yesCount,
    yesIds,
    noIds,
    success,
    drinksEach,
    victory
  };
}

function insertNearTop(deck, item, rng = Math.random) {
  const copy = [...deck];
  const offset = Math.floor(rng() * 3); // 0, 1 o 2
  const idx = Math.max(0, copy.length - offset);
  copy.splice(idx, 0, item);
  return copy;
}

function computePartySummary(players) {
  const podium = [...players]
    .sort((a, b) => b.drinks - a.drinks)
    .slice(0, 3)
    .map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      drinks: p.drinks
    }));

  const awards = [];
  const pushAward = (id, icon, title, winner, detail) => {
    awards.push({
      id,
      icon,
      title,
      winnerName: winner.name,
      winnerAvatar: winner.avatar,
      detail
    });
  };

  // 1. Hígado de Acero
  if (players.length > 0) {
    const topDrinker = [...players].sort((a, b) => b.drinks - a.drinks)[0];
    if (topDrinker && topDrinker.drinks > 0) {
      pushAward("higado", "🍺", "Hígado de Acero", topDrinker, formatDrinks(topDrinker.drinks));
    }
  }

  // 2 & 3. Diana Humana + El/La Intocable (Clásico)
  const classicPlayers = players.filter((p) => p.stats && p.stats.classicRoundsPlayed > 0);
  let dianaWinnerId = null;
  if (classicPlayers.length > 0) {
    const byVotesDesc = [...classicPlayers].sort((a, b) => b.stats.votesReceived - a.stats.votesReceived);
    const topTarget = byVotesDesc[0];
    if (topTarget.stats.votesReceived > 0) {
      dianaWinnerId = topTarget.id;
      const v = topTarget.stats.votesReceived;
      pushAward("diana", "🎯", "Diana Humana", topTarget, `${v} ${v === 1 ? "voto recibido" : "votos recibidos"}`);
    }

    if (classicPlayers.length >= 2 || !dianaWinnerId) {
      const byVotesAsc = [...classicPlayers].sort((a, b) => {
        const diff = a.stats.votesReceived - b.stats.votesReceived;
        if (diff !== 0) return diff;
        if (a.id === dianaWinnerId) return 1;
        if (b.id === dianaWinnerId) return -1;
        return 0;
      });
      const untouchable = byVotesAsc[0];
      if (untouchable && (untouchable.id !== dianaWinnerId || classicPlayers.length === 1)) {
        const v = untouchable.stats.votesReceived;
        pushAward("intocable", "👼", "El/La Intocable", untouchable, `${v} ${v === 1 ? "voto recibido" : "votos recibidos"}`);
      }
    }
  }

  // 4. Mayor Traidor/a (Clásico)
  const withBetrayals = players.filter((p) => p.stats && p.stats.betrayals > 0);
  if (withBetrayals.length > 0) {
    const topTraitor = [...withBetrayals].sort((a, b) => b.stats.betrayals - a.stats.betrayals)[0];
    const bCount = topTraitor.stats.betrayals;
    pushAward("traidor", "🐍", "Mayor Traidor/a", topTraitor, `${bCount} ${bCount === 1 ? "traición" : "traiciones"}`);
  }

  // 5 & 6. Rey/Reina del Ego + Perfil Bajo
  const teamPlayers = players.filter((p) => p.stats && p.stats.teamRoundsPlayed > 0);
  if (teamPlayers.length > 0) {
    const ratioOf = (p) => p.stats.teamYesCount / p.stats.teamRoundsPlayed;
    const byRatioDesc = [...teamPlayers].sort((a, b) => ratioOf(b) - ratioOf(a));
    const egoWinner = byRatioDesc[0];
    let egoWinnerId = null;
    if (egoWinner && egoWinner.stats.teamYesCount > 0) {
      egoWinnerId = egoWinner.id;
      const pct = Math.round(ratioOf(egoWinner) * 100);
      pushAward("ego", "🪞", "Rey/Reina del Ego", egoWinner, `${pct}% diciendo SÍ`);
    }

    const byRatioAsc = [...teamPlayers].sort((a, b) => {
      const diff = ratioOf(a) - ratioOf(b);
      if (diff !== 0) return diff;
      if (a.id === egoWinnerId) return 1;
      if (b.id === egoWinnerId) return -1;
      return 0;
    });
    const lowProfile = byRatioAsc[0];
    if (lowProfile && (lowProfile.id !== egoWinnerId || teamPlayers.length === 1)) {
      const pct = Math.round(ratioOf(lowProfile) * 100);
      pushAward("perfil_bajo", "👻", "Perfil Bajo", lowProfile, `${pct}% diciendo SÍ`);
    }
  } else {
    const withSelf = players.filter((p) => p.stats && p.stats.selfVotes > 0);
    if (withSelf.length > 0) {
      const topSelf = [...withSelf].sort((a, b) => b.stats.selfVotes - a.stats.selfVotes)[0];
      const sv = topSelf.stats.selfVotes;
      pushAward("ego", "🪞", "Rey/Reina del Ego", topSelf, `${sv} ${sv === 1 ? "autovoto" : "autovotos"}`);
    }
  }

  return { podium, awards };
}

module.exports = {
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
};
