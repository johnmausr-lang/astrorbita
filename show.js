const stages = [
  "Разминка",
  "Мемная битва",
  "Машина времени",
  "Обмани друзей",
  "Блиц",
  "Суперфинал",
];
const points = [15000, 20000, 25000, 25000, 35000, 70000];
const themes = [
  [],
  ["Звери", "Музыка", "Герои"],
  ["1980-е", "1990-е", "2000-е", "2010-е", "2020-е"],
  ["Кино", "История", "География"],
  ["Спорт", "Флаги", "Мир животных"],
  ["Наука", "Русский рэп", "Хиты 2000-х"],
];
const pets = [0, 1, 4, 6, 8, 9, 10, 11, 18, 26, 27, 28, 29, 30],
  music = [7, 12, 17, 19, 20, 21, 23, 25, 31];
const normalize = (s) =>
  s
    .toLowerCase()
    .replaceAll("ё", "е")
    .replace(/[^\p{L}\p{N}]/gu, "");
module.exports = function (bank, shuffle, ask) {
  function begin(r) {
    const n = r.i / 5;
    const winner = n
      ? shuffle(r.choices).sort((a, b) => count(b) - count(a))[0]
      : "Общие знания";
    function count(t) {
      return Object.values(r.ballots).filter((x) => x === t).length;
    }
    r.route.push(winner);
    let pool =
      n === 0
        ? ["Наука", "История", "Культура", "Кино", "География"].flatMap((t) =>
            bank[t].slice(0, 12),
          )
        : n === 1
          ? bank["Мемы"].filter((_, i) =>
              winner === "Звери"
                ? pets.includes(i)
                : winner === "Музыка"
                  ? music.includes(i)
                  : !pets.includes(i) && !music.includes(i),
            )
          : bank[winner];
    const used = new Set(r.deck.map((x) => x.q));
    const candidates = shuffle(pool.filter((x) => !used.has(x.q))).sort(
      (x, y) => Number(r.seen.has(x.q)) - Number(r.seen.has(y.q)),
    );
    r.deck.push(...candidates.slice(0, 5));
    r.choices = [];
    r.ballots = {};
    ask(r);
  }
  function next(r) {
    if (r.i % 5) return ask(r);
    Object.assign(r, {
      phase: "break",
      choices: themes[r.i / 5],
      ballots: {},
      answers: {},
      votes: {},
      authors: [],
      drafts: {},
      options: [],
      right: null,
    });
  }
  function prepare(r) {
    const stage = Math.floor(r.i / 5);
    Object.assign(r, {
      authors: [],
      drafts: {},
      value: points[stage],
      stage: stages[stage],
    });
    if (stage === 3)
      Object.assign(r, { phase: "write", options: [], right: null });
    if (stage === 4) r.until = Date.now() + 7000;
  }
  function invent(r, id, v) {
    if (v?.qid !== r.questionId || typeof v.text !== "string" || r.drafts[id])
      return false;
    const text = v.text.trim().replace(/\s+/g, " "),
      key = normalize(text);
    if (!key || text.length > 60) return false;
    r.drafts[id] = text;
    return true;
  }
  function publish(r) {
    const [truth, ...fakes] = r.deck[r.i].a,
      entries = [[null, truth]];
    for (const [id, text] of Object.entries(r.drafts))
      if (!entries.some(([, s]) => normalize(s) === normalize(text)))
        entries.push([id, text]);
    for (const fake of shuffle(fakes))
      if (
        entries.length < 4 &&
        !entries.some(([, s]) => normalize(s) === normalize(fake))
      )
        entries.push([null, fake]);
    const mix = shuffle(entries);
    r.options = mix.map((x) => x[1]);
    r.authors = mix.map((x) => x[0]);
    r.right = r.options.indexOf(truth);
    r.drafts = {};
    r.phase = "play";
  }
  return { begin, next, prepare, invent, publish };
};
