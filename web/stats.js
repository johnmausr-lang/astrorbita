const heroes = [
  "Ведущий",
  "Искра",
  "Макс",
  "Луна",
  "Феликс",
  "Руби",
  "Бит",
  "Астра",
  "Неон",
  "Солнце",
  "Кэп",
  "Виола",
];
const pct = (n, d) => (d ? Math.round((n * 100) / d) + "%" : "—");
function rank(n = 0) {
  enter(() => socket.emit("rank", n));
}
function profile() {
  enter(() => socket.emit("profile"));
}
function logout() {
  if (
    user.guest &&
    !confirm(
      "При выходе удалится ключ гостевого профиля на этом устройстве. Продолжить?",
    )
  )
    return;
  if (user.key === localStorage.lastGuest) localStorage.removeItem("lastGuest");
  sessionStorage.removeItem("quizToken");
  location.replace(location.pathname);
  location.reload();
}
socket.on("rank", ({ rows, avatar, cast }) => {
  const results = rows
    .map(
      (p, i) =>
        '<button onclick="' +
        inlineProfile(p.id) +
        '" class="line ' +
        (p.mine ? "mine" : "") +
        '"><b>' +
        (i + 1) +
        ". " +
        esc(p.name) +
        (p.mine ? " · вы" : "") +
        "</b><span>" +
        fmt(p.best) +
        "<small>Побед " +
        p.wins +
        " · игр " +
        p.games +
        "</small></span></button>",
    )
    .join("");
  const cards = Array.from(
    { length: 11 },
    (_, i) =>
      cast.find((x) => x.avatar === i + 1) || {
        avatar: i + 1,
        wins: 0,
        games: 0,
        best: 0,
      },
  ).sort((a, b) => b.wins - a.wins || b.best - a.best);
  pop(
    "Рейтинг",
    '<div class="row">' +
      btn("Общий", "rank()", avatar ? "" : "selected") +
      btn("Персонажи", "$('cast').open=!$('cast').open") +
      '</div><details id="cast"><summary>По победам персонажей</summary><div class="castlist">' +
      cards
        .map((p) =>
          btn(
            portrait(p.avatar) +
              "<span>" +
              heroes[p.avatar] +
              "<small>Побед " +
              p.wins +
              " · игр " +
              p.games +
              "</small></span><b>" +
              fmt(p.best) +
              "</b>",
            "rank(" + p.avatar + ")",
            avatar === p.avatar ? "selected" : "",
          ),
        )
        .join("") +
      '</div></details><div class="row">' +
      (avatar ? portrait(avatar) : icon("trophy", "gold")) +
      "<h3>" +
      (avatar ? "За персонажа «" + heroes[avatar] + "»" : "Все игроки") +
      "</h3></div><small>Сначала лучший результат, затем победы. Учитываются полные игры от двух участников.</small>" +
      (results || "<p>Пока нет зачётных игр.</p>"),
  );
  modal.scrollTop = 0;
});
let games = [];
socket.on("profile", (data, card) => {
  personal = card;
  games = data;
  showStats(0);
});
function showStats(filter) {
  const list = games.filter(
    (g) =>
      filter === 0 ||
      (filter === 1 ? g.ranked : g.mode.startsWith("Тренировка")),
  );
  const log = list.flatMap((g) => g.log),
    wins = list.filter((g) => g.won).length,
    ranked = list.filter((g) => g.ranked).length;
  const correct = log.filter((a) => a.correct).length;
  const tiles = [
    ["Игры", list.length],
    ["Победы", wins],
    ["Доля побед", pct(wins, ranked)],
    ["Рекорд", Math.max(0, ...list.map((g) => g.score))],
    [
      "Средний счёт",
      Math.round(list.reduce((v, g) => v + g.score, 0) / (list.length || 1)),
    ],
    ["Лучшая серия", Math.max(0, ...list.map((g) => g.run))],
    ["Верно", correct + " / " + log.length],
    ["Точность", pct(correct, log.length)],
    [
      "КПД",
      pct(
        log.filter((a) => a.correct && !a.changed && !a.tip && !a.helps).length,
        log.length,
      ),
    ],
    ["Перевыборы", log.filter((a) => a.changed).length],
    ["Советы", log.filter((a) => a.tip).length],
    ["Пропуски", log.filter((a) => a.chosen === null).length],
    ["Подсказки", log.reduce((n, a) => n + a.helps, 0)],
    ["Удвоения", log.filter((a) => a.boost).length],
    ["Зачётные игры", ranked],
  ];
  const groups = [...new Set(log.map((a) => a.cat))]
    .map((cat) => {
      const group = log.filter((a) => a.cat === cat),
        n = group.filter((a) => a.correct).length;
      return (
        '<div class="line">' +
        esc(cat) +
        "<b>" +
        n +
        " / " +
        group.length +
        " · " +
        pct(n, group.length) +
        "</b></div>"
      );
    })
    .join("");
  const characters = [...new Set(list.map((g) => g.avatar))]
    .map((n) => {
      const matches = list.filter((g) => g.avatar === n);
      return btn(
        portrait(n) +
          heroes[n] +
          "<small>Игр " +
          matches.length +
          " · рекорд " +
          fmt(Math.max(...matches.map((g) => g.score))) +
          "</small>",
        "rank(" + n + ")",
      );
    })
    .join("");
  const history = list
    .map(
      (g) =>
        "<details><summary>" +
        new Date(g.stamp).toLocaleDateString("ru") +
        " · " +
        g.topic +
        " · " +
        fmt(g.score) +
        (g.won ? " 🏆" : "") +
        "</summary><p>" +
        g.mode +
        " · " +
        heroes[g.avatar] +
        (g.ranked ? "" : " · вне зачёта") +
        "</p>" +
        (g.room
          ? "<p>Комната " +
            esc(g.room) +
            " · Игра " +
            g.game +
            " · +" +
            g.coins +
            " монет" +
            (g.finished ? "" : " · прервана") +
            "<br>" +
            JSON.parse(g.opponents).map(esc).join(", ") +
            "</p>"
          : "") +
        g.log
          .map(
            (a, i) =>
              '<p class="review">' +
              (i + 1) +
              ". " +
              esc(a.q) +
              '<br><b class="' +
              (a.correct ? "yes" : "no") +
              '">' +
              esc(a.chosen ?? "Пропуск") +
              "</b>" +
              (a.correct ? "" : " → " + esc(a.answer)) +
              (a.boost ? " · ×2" : "") +
              (a.changed ? " · перевыбор −20%" : "") +
              (a.tip ? " · с советом" : "") +
              (a.points != null ? " · +" + fmt(a.points) : "") +
              "</p>",
          )
          .join("") +
        "</details>",
    )
    .join("");
  pop(
    "Личный кабинет",
    personalHeader() +
      "<small>КПД — доля верных ответов с первой попытки без подсказок среди всех вопросов. " +
      (user.guest
        ? "Гостевой профиль доступен в этом браузере."
        : "Вход по почте.") +
      ' Победы учитываются в зачётных матчах.</small><div class="row tabs">' +
      ["Все", "Зачёт", "Тренировки"]
        .map((t, i) =>
          btn(t, "showStats(" + i + ")", filter === i ? "selected" : ""),
        )
        .join("") +
      '</div><div class="tiles">' +
      tiles
        .map(
          ([k, v]) =>
            "<div><strong>" +
            fmt(v) +
            "</strong><small>" +
            k +
            "</small></div>",
        )
        .join("") +
      "</div>" +
      (list.length
        ? "<details><summary>Точность по темам</summary>" +
          groups +
          '</details><details><summary>Мои персонажи</summary><div class="stack">' +
          characters +
          "</div></details><h3>История и разбор ответов</h3>" +
          history
        : "<p>Здесь появятся завершённые партии.</p>") +
      btn("Выйти из профиля", "logout()", "plain"),
  );
  modal.scrollTop = 0;
}
