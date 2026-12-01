const test = require("node:test");
const assert = require("node:assert/strict");

const { QUESTIONS, CONFESSIONS, LIGHTNING_CARDS, TEAM_QUESTIONS, AVATARS } = require("../questions");
const {
  formatDrinks,
  questionBadge,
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
} = require("../gameLogic");

test("questions.js cumple exactamente la distribución 30/30/40 sin duplicados", () => {
  assert.equal(AVATARS.length, 12);

  assert.equal(QUESTIONS.salseo.length, 30);
  assert.equal(QUESTIONS.salseo.filter((q) => q.drinks === 1).length, 21);
  assert.equal(QUESTIONS.salseo.filter((q) => q.drinks === 2).length, 9);

  assert.equal(QUESTIONS.picante.length, 30);
  assert.equal(QUESTIONS.picante.filter((q) => q.drinks === 1).length, 15);
  assert.equal(QUESTIONS.picante.filter((q) => q.drinks === 2).length, 15);

  assert.equal(QUESTIONS.caos.length, 40);
  assert.equal(QUESTIONS.caos.filter((q) => q.drinks === 2).length, 20);
  assert.equal(QUESTIONS.caos.filter((q) => q.drinks === 3).length, 14);
  assert.equal(QUESTIONS.caos.filter((q) => q.drinks === 4).length, 4);
  assert.equal(QUESTIONS.caos.filter((q) => q.drinks === 5).length, 2);

  const allTexts = [
    ...QUESTIONS.salseo,
    ...QUESTIONS.picante,
    ...QUESTIONS.caos
  ].map((q) => q.text);
  assert.equal(new Set(allTexts).size, 100);

  for (const mode of ["salseo", "picante", "caos"]) {
    assert.equal(CONFESSIONS[mode].length, 12);
    assert.equal(LIGHTNING_CARDS[mode].length, 5);
  }
  const totalLightning =
    LIGHTNING_CARDS.salseo.length +
    LIGHTNING_CARDS.picante.length +
    LIGHTNING_CARDS.caos.length;
  assert.equal(totalLightning, 15);
});

test("questionBadge y formatDrinks", () => {
  assert.equal(formatDrinks(1), "1 trago");
  assert.equal(formatDrinks(3, true), "3 TRAGOS");

  assert.deepEqual(questionBadge(1), { text: "🍺 En juego: 1 trago", isBomb: false });
  assert.deepEqual(questionBadge(3), { text: "🔥 En juego: 3 tragos", isBomb: false });
  assert.deepEqual(questionBadge(4), { text: "💀 BOMBA · 4 TRAGOS EN JUEGO", isBomb: true });
  assert.deepEqual(questionBadge(5), { text: "💀 BOMBA EXTREMA · 5 TRAGOS EN JUEGO", isBomb: true });
});

test("computeResults: ganador único, unanimidad, empates y kamikaze", () => {
  const players4 = ["a", "b", "c", "d"];

  // Ganador único
  const single = computeResults({
    question: { text: "q", drinks: 3 },
    voteDetails: new Map([["a", "b"], ["b", "b"], ["c", "b"], ["d", "a"]]),
    eligibleVoterIds: players4,
    roundPlayerIds: players4,
    surpriseType: null
  });
  assert.deepEqual(single.winnerIds, ["b"]);
  assert.equal(single.isUnanimous, false);
  assert.equal(single.drinksEach, 3);
  assert.equal(single.deltas.b, 3);

  // Unanimidad con 4 votantes: d=4 -> 5
  const unan4 = computeResults({
    question: { text: "q", drinks: 4 },
    voteDetails: new Map([["a", "b"], ["b", "b"], ["c", "b"], ["d", "b"]]),
    eligibleVoterIds: players4,
    roundPlayerIds: players4,
    surpriseType: null
  });
  assert.equal(unan4.isUnanimous, true);
  assert.equal(unan4.drinksEach, 5);
  assert.ok(unan4.pill.includes("5 TRAGOS O CHUPITO"));

  // Unanimidad con 4 votantes: d=5 -> tope 5
  const unan5 = computeResults({
    question: { text: "q", drinks: 5 },
    voteDetails: new Map([["a", "b"], ["b", "b"], ["c", "b"], ["d", "b"]]),
    eligibleVoterIds: players4,
    roundPlayerIds: players4,
    surpriseType: null
  });
  assert.equal(unan5.isUnanimous, true);
  assert.equal(unan5.drinksEach, 5);
  assert.ok(unan5.pill.includes("5 TRAGOS O CHUPITO"));

  // Con 3 votantes todos al mismo: no hay unanimidad
  const threeOnly = computeResults({
    question: { text: "q", drinks: 4 },
    voteDetails: new Map([["a", "b"], ["b", "b"], ["c", "b"]]),
    eligibleVoterIds: ["a", "b", "c"],
    roundPlayerIds: ["a", "b", "c"],
    surpriseType: null
  });
  assert.equal(threeOnly.isUnanimous, false);
  assert.equal(threeOnly.drinksEach, 4);

  // Con 4 elegibles, 3 votos todos al mismo (forzar cierre): no hay unanimidad
  const forced = computeResults({
    question: { text: "q", drinks: 4 },
    voteDetails: new Map([["a", "b"], ["b", "b"], ["c", "b"]]),
    eligibleVoterIds: players4,
    roundPlayerIds: players4,
    surpriseType: null
  });
  assert.equal(forced.isUnanimous, false);
  assert.equal(forced.drinksEach, 4);

  // Empates: d=5->3, d=4->3, d=2->1, d=1->1
  for (const [d, expected] of [[5, 3], [4, 3], [2, 1], [1, 1]]) {
    const tie = computeResults({
      question: { text: "q", drinks: d },
      voteDetails: new Map([["a", "b"], ["b", "c"], ["c", "b"], ["d", "c"]]),
      eligibleVoterIds: players4,
      roundPlayerIds: players4,
      surpriseType: null
    });
    assert.equal(tie.isTie, true);
    assert.equal(tie.drinksEach, expected);
    assert.equal(tie.deltas.b, expected);
    assert.equal(tie.deltas.c, expected);
  }

  // Kamikaze conseguido: ganador 0, resto +1
  const kami = computeResults({
    question: { text: "q", drinks: 3 },
    voteDetails: new Map([["a", "a"], ["b", "a"], ["c", "a"], ["d", "b"]]),
    eligibleVoterIds: players4,
    roundPlayerIds: players4,
    surpriseType: "kamikaze"
  });
  assert.equal(kami.kamikaze, true);
  assert.equal(kami.drinksEach, 0);
  assert.deepEqual(kami.deltas, { a: 0, b: 1, c: 1, d: 1 });

  // Kamikaze con empate: reglas normales de empate
  const kamiTie = computeResults({
    question: { text: "q", drinks: 4 },
    voteDetails: new Map([["a", "a"], ["b", "b"], ["c", "a"], ["d", "b"]]),
    eligibleVoterIds: players4,
    roundPlayerIds: players4,
    surpriseType: "kamikaze"
  });
  assert.equal(kamiTie.kamikaze, false);
  assert.equal(kamiTie.isTie, true);
  assert.equal(kamiTie.drinksEach, 3);
});

test("rollSurprise: cooldown de 2 rondas, rotación y desactivado", () => {
  let state = { enabled: true, cooldown: 0, categoryIndex: 0 };
  const seq = [];
  for (let i = 0; i < 9; i++) {
    const res = rollSurprise(state, () => 0);
    seq.push(res.type);
    state = res.state;
  }
  assert.deepEqual(seq, ["kamikaze", null, null, "post", null, null, "relampago", null, null]);

  assert.equal(rollSurprise({ enabled: false, cooldown: 0, categoryIndex: 0 }, () => 0).type, null);
  assert.equal(rollSurprise({ enabled: true, cooldown: 0, categoryIndex: 0 }, () => 0.99).type, null);
});

test("drawNoRepeat evita repetir la última pregunta al recargar el mazo", () => {
  const source = [{ text: "Q1" }, { text: "Q2" }];
  const { item } = drawNoRepeat([], source, "Q2", (x) => x.text, () => 0.99);
  assert.equal(item.text, "Q1");
});

test("juryOutcome: mayoría, empate e incompleto", () => {
  const jurors3 = ["a", "b", "c"];
  assert.equal(juryOutcome(new Map([["a", true]]), jurors3), null);
  assert.equal(juryOutcome(new Map([["a", true], ["b", true]]), jurors3), "saved");
  assert.equal(juryOutcome(new Map([["a", false], ["b", false]]), jurors3), "failed");

  const jurors2 = ["a", "b"];
  assert.equal(juryOutcome(new Map([["a", true]]), jurors2), null);
  assert.equal(juryOutcome(new Map([["a", true], ["b", false]]), jurors2), "failed");
});

test("TEAM_QUESTIONS tiene 20 preguntas únicas por nivel con plural y singular", () => {
  const allPlural = [];
  for (const mode of ["salseo", "picante", "caos"]) {
    assert.equal(TEAM_QUESTIONS[mode].length, 20);
    for (const q of TEAM_QUESTIONS[mode]) {
      assert.equal(typeof q.plural, "string");
      assert.equal(typeof q.singular, "string");
      assert.ok(q.plural.length > 5 && q.singular.length > 5);
      allPlural.push(q.plural);
    }
  }
  assert.equal(new Set(allPlural).size, 60);
});

test("Modo Equipos: computeStartTarget, balancedTeams, textos y resolveTeamTurn", () => {
  assert.equal(computeStartTarget(5, 5), 4);
  assert.equal(computeStartTarget(5, 4), 3);
  assert.equal(computeStartTarget(2, 2), 1);

  const teams = balancedTeams(["1", "2", "3", "4", "5"]);
  const reds = Object.values(teams).filter((t) => t === "red").length;
  const blues = Object.values(teams).filter((t) => t === "blue").length;
  assert.ok(Math.abs(reds - blues) <= 1);
  assert.equal(reds + blues, 5);

  const q = { plural: "que más ligan", singular: "que más liga" };
  assert.equal(buildTeamQuestionText(q, 3), "¿Estás entre los 3 de tu equipo que más ligan?");
  assert.equal(buildTeamQuestionText(q, 1), "¿Eres la persona nº 1 de tu equipo que más liga?");

  // Acierto con racha (target 2, 2 síes)
  const hit = resolveTeamTurn({
    target: 2,
    answers: new Map([["a", true], ["b", true], ["c", false]]),
    memberIds: ["a", "b", "c"]
  });
  assert.equal(hit.success, true);
  assert.equal(hit.victory, false);
  assert.equal(hit.drinksEach, 0);
  assert.deepEqual(hit.yesIds, ["a", "b"]);
  assert.deepEqual(hit.noIds, ["c"]);

  // Victoria (target 1, 1 sí)
  const win = resolveTeamTurn({
    target: 1,
    answers: new Map([["a", false], ["b", true], ["c", false]]),
    memberIds: ["a", "b", "c"]
  });
  assert.equal(win.success, true);
  assert.equal(win.victory, true);

  // Fallo con tope de 4 y no respondido cuenta como NO
  const fail = resolveTeamTurn({
    target: 6,
    answers: new Map([["a", true]]),
    memberIds: ["a", "b", "c", "d", "e", "f"]
  });
  assert.equal(fail.success, false);
  assert.equal(fail.yesCount, 1);
  assert.equal(fail.drinksEach, 4); // |1 - 6| = 5 -> tope 4
  assert.equal(fail.noIds.length, 5);
});

test("insertNearTop inserta entre las últimas 3 posiciones del mazo sin mutar", () => {
  const original = ["q1", "q2", "q3", "q4", "q5"];
  const atEnd = insertNearTop(original, "inf0", () => 0);
  assert.equal(original.length, 5);
  assert.deepEqual(atEnd, ["q1", "q2", "q3", "q4", "q5", "inf0"]);

  const oneBefore = insertNearTop(original, "inf1", () => 0.4);
  assert.deepEqual(oneBefore, ["q1", "q2", "q3", "q4", "inf1", "q5"]);

  const twoBefore = insertNearTop(original, "inf2", () => 0.99);
  assert.deepEqual(twoBefore, ["q1", "q2", "q3", "inf2", "q4", "q5"]);

  const empty = insertNearTop([], "infEmpty", () => 0.99);
  assert.deepEqual(empty, ["infEmpty"]);
});

test("computePartySummary calcula podio Top 3 y premios de Clásico", () => {
  const players = [
    {
      id: "p1",
      name: "Ana",
      avatar: "😈",
      drinks: 5,
      stats: { classicRoundsPlayed: 3, votesReceived: 6, betrayals: 0, selfVotes: 0, teamYesCount: 0, teamRoundsPlayed: 0 }
    },
    {
      id: "p2",
      name: "Luis",
      avatar: "🦊",
      drinks: 8,
      stats: { classicRoundsPlayed: 3, votesReceived: 1, betrayals: 3, selfVotes: 2, teamYesCount: 0, teamRoundsPlayed: 0 }
    },
    {
      id: "p3",
      name: "Marta",
      avatar: "🔥",
      drinks: 1,
      stats: { classicRoundsPlayed: 3, votesReceived: 0, betrayals: 1, selfVotes: 0, teamYesCount: 0, teamRoundsPlayed: 0 }
    },
    {
      id: "p4",
      name: "Pablo",
      avatar: "👽",
      drinks: 3,
      stats: { classicRoundsPlayed: 3, votesReceived: 2, betrayals: 0, selfVotes: 0, teamYesCount: 0, teamRoundsPlayed: 0 }
    }
  ];

  const summary = computePartySummary(players);
  assert.equal(summary.podium.length, 3);
  assert.deepEqual(summary.podium.map((p) => p.name), ["Luis", "Ana", "Pablo"]);

  const byId = Object.fromEntries(summary.awards.map((a) => [a.id, a]));
  assert.equal(byId.higado.winnerName, "Luis");
  assert.equal(byId.diana.winnerName, "Ana");
  assert.equal(byId.intocable.winnerName, "Marta");
  assert.equal(byId.traidor.winnerName, "Luis");
  assert.equal(byId.ego.winnerName, "Luis");
  assert.equal(byId.ego.detail, "2 autovotos");
});

test("computePartySummary calcula premios de Equipos y omite premios vacíos", () => {
  const teamPlayers = [
    {
      id: "p1",
      name: "Ana",
      avatar: "😈",
      drinks: 2,
      stats: { classicRoundsPlayed: 0, votesReceived: 0, betrayals: 0, selfVotes: 0, teamYesCount: 4, teamRoundsPlayed: 4 }
    },
    {
      id: "p2",
      name: "Luis",
      avatar: "🦊",
      drinks: 0,
      stats: { classicRoundsPlayed: 0, votesReceived: 0, betrayals: 0, selfVotes: 0, teamYesCount: 1, teamRoundsPlayed: 4 }
    }
  ];

  const teamSummary = computePartySummary(teamPlayers);
  const byId = Object.fromEntries(teamSummary.awards.map((a) => [a.id, a]));
  assert.equal(byId.ego.winnerName, "Ana");
  assert.equal(byId.ego.detail, "100% diciendo SÍ");
  assert.equal(byId.perfil_bajo.winnerName, "Luis");
  assert.equal(byId.perfil_bajo.detail, "25% diciendo SÍ");
  assert.equal(byId.diana, undefined);
  assert.equal(byId.traidor, undefined);

  const emptySummary = computePartySummary([
    {
      id: "p1",
      name: "Cero",
      avatar: "😇",
      drinks: 0,
      stats: { classicRoundsPlayed: 0, votesReceived: 0, betrayals: 0, selfVotes: 0, teamYesCount: 0, teamRoundsPlayed: 0 }
    }
  ]);
  assert.equal(emptySummary.podium.length, 1);
  assert.equal(emptySummary.awards.length, 0);
});
