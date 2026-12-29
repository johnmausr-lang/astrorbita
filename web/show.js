const acts = [
  "Разминка",
  "Мемная битва",
  "Машина времени",
  "Обмани друзей",
  "Блиц",
  "Суперфинал",
];
function bigIntro() {
  pop(
    "Большое шоу",
    '<div class="stack"><div class="bill"><small>2–10 ИГРОКОВ   •   1 ВЕДУЩИЙ</small><h2>Шесть этапов по пять заданий</h2>Компания выбирает темы. Ведущий открывает раунды и объявляет результаты.</div>' +
      acts
        .map(
          (t, i) =>
            '<div class="chapter"><b>0' +
            (i + 1) +
            "</b> " +
            t +
            "<small>" +
            [
              "Общие знания",
              "Мемы в картинках",
              "Выбор эпохи",
              "Придумайте ложный ответ",
              "7 секунд",
              "70 000 за ответ",
            ][i] +
            "</small></div>",
        )
        .join("") +
      '<label class="option"><input type="checkbox" id="teams">Две команды · 4, 6, 8 или 10 игроков</label>' +
      btn(
        "Создать шоу",
        "act('create',{big:true,teams:$('teams').checked,topic:'Общие знания'})",
        "primary",
      ) +
      "</div>",
  );
}
function showPanel(host) {
  const n = Math.min(5, Math.floor((r.i || 0) / 5)),
    pause = r.phase === "break";
  const head =
    '<div class="bill"><div class="segments">' +
    acts
      .map(
        (a, i) =>
          '<i class="' +
          (i === n ? "live" : i < n ? "past" : "") +
          '" title="' +
          a +
          '"></i>',
      )
      .join("") +
    "</div><small>ЭТАП " +
    (n + 1) +
    " / 6" +
    (pause ? " • ВЫБОР ТЕМЫ" : " • " + esc(r.route[n])) +
    "</small><h2>" +
    acts[n] +
    "</h2>";
  if (pause) {
    const best = Math.max(...r.players.map((p) => p.score)),
      leaders = r.players.filter((p) => p.score === best);
    const words =
      best === 0
        ? "Пока без очков. Всё впереди!"
        : leaders.length === 1
          ? "Впереди " +
            esc(leaders[0].name) +
            " с результатом " +
            fmt(best) +
            "!"
          : "На первом месте сразу " +
            leaders.length +
            " игроков. У каждого по " +
            fmt(best) +
            "!";
    return (
      head +
      "<p>«" +
      acts[n - 1] +
      "» позади. " +
      words +
      "</p></div><b>" +
      (host ? "Голосование игроков" : "Выберите тему следующего этапа") +
      '</b><div class="topics">' +
      r.choices
        .map((t, i) =>
          btn(
            t + " · " + r.totals[i],
            call("theme", t),
            r.ballot === t ? "primary" : "",
            host,
          ),
        )
        .join("") +
      "</div><small>Проголосовали " +
      r.totals.reduce((a, b) => a + b, 0) +
      " из " +
      r.players.length +
      " · При равенстве решает жребий</small>" +
      (r.director === user.id
        ? btn(
            "Открыть этап",
            call("launch"),
            "primary",
            !r.totals.some(Boolean),
          )
        : "")
    );
  }
  if (r.phase === "write")
    return (
      head +
      "<p>Придумайте убедительный неверный ответ. Если ваш вариант выберут, получите 10 000 очков. Дубли и верный ответ отсеиваются.</p></div>" +
      questionPanel() +
      "<b>Получено версий " +
      r.written +
      " / " +
      r.players.length +
      "</b>" +
      (r.director === user.id
        ? btn("Открыть голосование", "publishAnswers()", "primary")
        : "") +
      (host
        ? ""
        : r.drafted
          ? "<p>Версия принята. Дождитесь голосования.</p>"
          : '<form id="invent" class="stack" onsubmit="event.preventDefault();act(\'invent\',{qid:r.questionId,text:$(\'fiction\').value})"><input id="fiction" autocomplete="off" required maxlength="60" placeholder="Ваша версия"><button class="primary">Отправить версию</button></form>')
    );
  return (
    head +
    (n === 4
      ? "<b>7 секунд на ответ</b>"
      : n === 3
        ? "<b>Найдите правду среди выдуманных версий</b>"
        : "") +
    "</div>"
  );
}
function publishAnswers() {
  if (
    r.written === r.players.length ||
    confirm("Открыть голосование без оставшихся версий?")
  )
    act("publish");
}
function authors() {
  return r.authors
    .map((id, i) =>
      id
        ? '<div class="chapter"><b>' +
          String.fromCharCode(65 + i) +
          "</b>" +
          esc(r.players.find((p) => p.id === id)?.name) +
          "<small>" +
          (r.players.some((p) => p.choice === i) ? "+10 000" : "Без бонуса") +
          "</small></div>"
        : "",
    )
    .join("");
}
function moveShow() {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.body.classList.toggle("onAir", !!r?.big);
  window.moveStudio?.(r?.big ? r.phase : "off", r?.i || 0);
  if (!r?.big || reduce || !window.gsap) return;
  if (r.phase === "break") {
    const audience = document.querySelectorAll(".theatre .wing .actor");
    if (audience.length)
      gsap.fromTo(
        audience,
        { y: 0 },
        {
          y: -9,
          repeat: 1,
          yoyo: true,
          stagger: 0.09,
          duration: 0.32,
          clearProps: "transform",
        },
      );
  }
  if (r.phase === "break")
    gsap.fromTo(
      ".theatre",
      { scale: 1.13, xPercent: r.i % 2 ? 4 : -4 },
      {
        scale: 1,
        xPercent: 0,
        duration: 1.35,
        ease: "power2.out",
        clearProps: "transform",
      },
    );
  if (r.phase === "show") {
    for (const [key, y] of [
      ["right", -13],
      ["wrong", 6],
    ]) {
      const seats = document.querySelectorAll("." + key + " .actor");
      if (seats.length)
        gsap.to(seats, {
          y,
          duration: 0.22,
          repeat: 1,
          yoyo: true,
          stagger: 0.04,
        });
    }
  }
}
function seriesTable() {
  if (!r.standings) return "";
  return (
    "<details><summary>Турнир комнаты · Сумма очков</summary>" +
    Object.values(r.standings)
      .sort((a, b) => b.points - a.points)
      .map(
        (p, i) =>
          '<div class="chapter"><b>' +
          (i + 1) +
          "</b>" +
          esc(p.name) +
          "<small>Игр " +
          p.games +
          " · " +
          fmt(p.points) +
          "</small></div>",
      )
      .join("") +
    "</details>"
  );
}
function teamsBar() {
  const scores = [0, 1].map((t) =>
    r.players.filter((p) => p.team === t).reduce((s, p) => s + p.score, 0),
  );
  return (
    '<div class="row"><b>Лазурь · ' +
    fmt(scores[0]) +
    "</b> ✦ <b>Янтарь · " +
    fmt(scores[1]) +
    "</b></div>" +
    (r.phase === "end"
      ? "<h2>" +
        (scores[0] === scores[1]
          ? "Ничья"
          : "Победа команды «" +
            (scores[0] > scores[1] ? "Лазурь" : "Янтарь") +
            "»") +
        "</h2>"
      : "")
  );
}
function editor() {
  pop(
    "Свои вопросы",
    '<div class="stack"><p>Введите 30 строк. В каждой — вопрос и четыре ответа через |. Первый ответ верный. До 120 знаков на каждое поле. Игра вне рейтинга и без монет.</p><textarea id="pack" rows="9" placeholder="Столица Италии?|Рим|Париж|Берлин|Мадрид" oninput="countPack()"></textarea><small id="packSize"></small>' +
      btn("Создать комнату с подборкой", "sendPack()", "primary") +
      "</div>",
  );
  $("pack").value = localStorage.getItem("questions-" + user.id) || "";
  countPack();
}
function countPack() {
  const text = $("pack").value;
  $("packSize").textContent =
    text.split("\n").filter((l) => l.trim()).length +
    " / 30 · Черновик хранится на этом устройстве";
  localStorage.setItem("questions-" + user.id, text);
}
function sendPack() {
  const pack = $("pack")
    .value.split("\n")
    .filter((l) => l.trim())
    .map((l) => l.split("|").map((x) => x.trim()));
  const i = pack.findIndex(
    (row) =>
      row.length !== 5 ||
      row.some((x) => !x || x.length > 120) ||
      new Set(row.slice(1).map((x) => x.toLowerCase())).size !== 4,
  );
  if (i >= 0) return warn("Проверьте строку " + (i + 1));
  if (pack.length !== 30 || new Set(pack.map((row) => row[0])).size !== 30)
    return warn("Требуется 30 разных вопросов");
  act("create", { pack, topic: "Общие знания" });
}
const circle = (id, action) => socket.emit("circle", id, action);
function relation(id, title, action) {
  return btn(title, "circle('" + id + "','" + action + "')");
}
socket.on("circle", (rows) => {
  pop(
    "Друзья",
    '<div class="stack">' +
      (rows
        .map(
          (x) =>
            '<div class="stack">' +
            btn(
              esc(x.name) +
                " · " +
                (x.mutual
                  ? "Друг"
                  : x.mine === "block"
                    ? "Подсказки заблокированы"
                    : x.mine
                      ? "Заявка отправлена"
                      : "Входящая заявка"),
              inlineProfile(x.id),
              "plain",
            ) +
            '<div class="row">' +
            (!x.mine ? relation(x.id, "Принять", "add") : "") +
            relation(
              x.id,
              x.mine === "block"
                ? "Разблокировать"
                : x.mutual
                  ? "Удалить из друзей"
                  : x.mine
                    ? "Отменить"
                    : "Отклонить",
              "remove",
            ) +
            "</div></div>",
        )
        .join("") ||
        "<p>Откройте карточку участника в комнате или рейтинге и отправьте заявку.</p>") +
      btn("Мой профиль", "profile()") +
      "</div>",
  );
});
