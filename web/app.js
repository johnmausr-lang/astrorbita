const $ = (id) => document.getElementById(id),
  modal = $("modal"),
  main = $("main"),
  socket = io({ auth: { key: sessionStorage.quizToken } });
let cfg, user, r, pending, timeout;
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const icon = (i, c = "") =>
  '<img alt="" class="' + c + '" src="/icons/' + i + '.svg">';
const btn = (t, a, c = "", off = false) =>
  '<button class="' +
  c +
  '" onclick="' +
  a +
  '" ' +
  (off ? "disabled" : "") +
  ">" +
  t +
  "</button>";
const call = (a, v) =>
  "act(" +
  [a, v]
    .filter((x) => x !== undefined)
    .map((x) => (typeof x === "string" ? "'" + x + "'" : x))
    .join(",") +
  ")";
const act = (a, v) => socket.emit("act", a, v);
const fmt = (n) => n.toLocaleString("ru");
const music = new Audio("/audio/theme.mp3");
music.loop = true;
const clips = Object.fromEntries(
  ["win", "miss", "cheer"].map((k) => [k, new Audio("/audio/" + k + ".mp3")]),
);
function volumes() {
  speechVolume();
  for (let clip of Object.values(clips))
    clip.volume = Number(localStorage.fx ?? 0.48);
  $("sound").innerHTML = icon(
    voice.volume || music.volume || clips.win.volume ? "volume-2" : "volume-x",
  );
}
volumes();
const startMusic = () => music.play().catch(() => {});
document.addEventListener("click", startMusic, { once: true });
document.addEventListener("visibilitychange", () => {
  if (document.hidden) music.pause();
  else if (navigator.userActivation.hasBeenActive) startMusic();
});
function soundMenu() {
  pop(
    "Звук",
    ["Музыка", "Эффекты", "Голос ведущего"]
      .map(
        (name, i) =>
          "<label>" +
          name +
          '<input type="range" min="0" max="1" step=".01" value="' +
          (i === 2
            ? voice.volume
            : i
              ? clips.win.volume
              : Number(localStorage.music ?? 0.16)) +
          '" oninput="localStorage.' +
          ["music", "fx", "voice"][i] +
          '=this.value;volumes()" ' +
          (i === 2
            ? 'onchange="announce(347)"'
            : i
              ? "onchange=\"cue('win')\""
              : "") +
          "></label>",
      )
      .join("") + btn("Готово", "modal.close()", "primary"),
  );
}
function cue(k) {
  const a = clips[k];
  a.currentTime = 0;
  a.play().catch(() => {});
}
function portrait(n = 0) {
  return (
    '<i class="face" style="background-position:' +
    ((n % 4) * 100) / 3 +
    "% " +
    Math.floor(n / 4) * 50 +
    '%"></i>'
  );
}
function wardrobe() {
  pop(
    "Ваш персонаж",
    '<div class="closet">' +
      Array.from({ length: 11 }, (_, i) =>
        btn(
          portrait(i + 1),
          call("avatar", i + 1),
          "plain",
          r.players.some((p) => p.avatar === i + 1),
        ),
      ).join("") +
      "</div><small>Занятые персонажи выделены серым.</small>",
  );
}
function chooseHero(n) {
  $("trainingHero").innerHTML = portrait(n) + "<b>" + heroes[n] + "</b>";
  $("trainingHero").dataset.avatar = n;
}
function train() {
  pop(
    "Тренировка",
    '<p>30 вопросов с автоматическим ведущим. Ошибка завершает попытку. Голоса зала моделируются, очки не входят в рейтинг.</p><div class="row">' +
      btn(
        icon("chevron-left"),
        "chooseHero((+$('trainingHero').dataset.avatar+9)%11+1)",
      ) +
      '<span class="row" id="trainingHero"></span>' +
      btn(
        icon("chevron-right"),
        "chooseHero(+$('trainingHero').dataset.avatar%11+1)",
      ) +
      '</div><label>Категория<select id="topic">' +
      cfg.topics.map((t) => "<option>" + t + "</option>").join("") +
      "</select></label>" +
      btn(
        "Начать тренировку",
        "act('create',{solo:true,avatar:+$('trainingHero').dataset.avatar,topic:$('topic').value})",
        "primary",
      ) +
      btn(
        "Машина времени",
        "act('create',{solo:true,avatar:+$('trainingHero').dataset.avatar,era:true,topic:'Общие знания'})",
      ) +
      "<small>В машине времени вы выбираете три десятилетия и играете все 30 вопросов. Дважды можно удвоить очки до финала.</small>",
  );
  chooseHero(2);
}
function podium() {
  const top = [...r.players].sort((a, b) => b.score - a.score).slice(0, 3);
  return (
    '<div class="podium">' +
    top
      .map(
        (p, i) =>
          '<section style="--place:' +
          top.findIndex((q) => q.score === p.score) +
          '">' +
          portrait(p.avatar) +
          "<b>" +
          esc(p.name) +
          "</b><strong>" +
          fmt(p.score) +
          "</strong><span>" +
          (1 + top.findIndex((q) => q.score === p.score)) +
          " место</span></section>",
      )
      .join("") +
    "</div>"
  );
}
function poll() {
  let total = r.counts.reduce((a, b) => a + b, 0);
  return (
    '<div class="poll">' +
    r.counts
      .map(
        (v, i) =>
          "<div><b>" +
          "ABCD"[i] +
          '</b><div><i style="width:' +
          (total ? (v * 100) / total : 0) +
          '%"></i></div>' +
          (total ? Math.round((v * 100) / total) + "%" : "—") +
          "</div>",
      )
      .join("") +
    "</div>"
  );
}
function celebration() {
  if (matchMedia("(prefers-reduced-motion:reduce)").matches) return;
  for (let i = 0; i < 60; i++) {
    const bit = document.createElement("i");
    bit.className = "bit";
    bit.style.cssText =
      "left:" +
      Math.random() * 100 +
      "%;background:" +
      ["#ffbf35", "#779aff", "#ffe799", "#ae70ff"][i % 4] +
      ";animation-delay:" +
      Math.random() +
      "s";
    document.body.append(bit);
    setTimeout(() => bit.remove(), 4200);
  }
}
function pop(title, body) {
  modal.dataset.view = "";
  modal.scrollTop = 0;
  modal.innerHTML =
    btn(icon("x"), "modal.close()", "plain close") +
    '<section class="stack"><h2>' +
    title +
    "</h2>" +
    body +
    '<small id="msg" role="alert"></small></section>';
  modal.showModal();
}
function warn(m) {
  if (modal.open) {
    $("msg").textContent = m;
    return;
  }
  $("toast").textContent = m;
  clearTimeout(timeout);
  timeout = setTimeout(() => ($("toast").textContent = ""), 3500);
}
socket.on("warn", warn);
socket.on("disconnect", () => warn("Восстанавливаем соединение…"));
socket.on("config", (c) => {
  cfg = c;
  if (!c.resume) {
    user = null;
    r = null;
    $("account").textContent = "Войти";
    if (location.hash) join();
  }
});
socket.on("user", (u) => {
  user = u;
  if (u.guest) localStorage.lastGuest = u.key;
  socket.auth.key = sessionStorage.quizToken = u.key;
  $("account").innerHTML = icon("user-round") + esc(u.name);
  modal.close();
  if (pending) {
    let f = pending;
    pending = null;
    f();
  } else if (location.hash) act("join", location.hash.slice(1));
});
socket.on("sent", () => {
  $("pin").hidden = false;
  $("pin").required = true;
  $("msg").textContent = "Код отправлен на почту";
  $("pin").focus();
});
socket.on("state", (state) => {
  const change =
    r?.phase !== state.phase || state.q !== r?.q || r?.code !== state.code;
  if (change && state.phase === "show") {
    const own = state.answer ?? state.vote;
    cue(own == null ? "cheer" : own === state.right ? "win" : "miss");
  }
  if (change && state.phase === "end") {
    cue("cheer");
    celebration();
  }
  if (change || modal.querySelector("#code,.closet,#topic")) modal.close();
  narrate(state, r, change);
  const draft = !change && $("fiction");
  r = state;
  history.replaceState(null, "", "#" + r.code);
  render();
  if (draft && $("fiction")) {
    $("fiction").replaceWith(draft);
    draft.focus({ preventScroll: true });
  }
  if (change) {
    moveShow();
    main.querySelector(".panel").classList.add("arrive");
    if (state.phase !== "show") window.scrollTo(0, 0);
  }
});
function home() {
  if (r) {
    if (!confirm("Выйти из комнаты? Для возврата сохраните код " + r.code))
      return;
    stopSpeech();
    act("leave");
    r = null;
  }
  if (window.moveShow) moveShow();
  history.replaceState(null, "", location.pathname);
  main.innerHTML =
    '<section class="hero"><div class="crest">✦ ' +
    icon("crown", "gold") +
    ' ✦</div><h1>ПУТЬ К<strong>МИЛЛИОНУ</strong></h1><p>30 вопросов · До 10 игроков · Живой ведущий</p><div class="row actions">' +
    btn(icon("sparkles") + "Большое шоу", "enter(bigIntro)", "marquee") +
    btn(icon("plus") + "Создать комнату", "enter(create)", "primary") +
    btn(icon("log-in") + "Войти по коду", "enter(join)") +
    "</div>" +
    '<div class="row extras">' +
    btn(icon("play") + "Тренировка", "enter(train)", "plain") +
    btn(icon("circle-help") + "Как играть", "rules()", "plain") +
    "</div>" +
    "</section>";
}
const invite = location.hash;
home();
if (invite) history.replaceState(null, "", invite);
function rules() {
  pop(
    "Как играть",
    "<p><b>Машина времени.</b> Выберите три десятилетия голосованием. Дважды до финала можно удвоить очки за вопрос. В финале по два вопроса из каждой эпохи.</p><p>Ведущий создаёт комнату и делится шестизначным кодом. Каждый игрок входит со своего устройства.</p><h3>По очереди</h3><p>Ведущий выбирает игрока. Ошибка завершает попытку. Пройдите 10 или 20 вопросов, чтобы сохранить 1 000 или 32 000 очков. Доступны четыре разовые подсказки. Друг и зал советуют вариант со своих экранов.</p><h3>Все вместе</h3><p>У всех один вопрос. За первые десять вопросов дают по 20 000, затем по 30 000 и по 50 000. Ошибка даёт ноль за вопрос. Максимум за 30 ответов — миллион.</p><p>Перевыбор один раз до раскрытия стоит 20% очков вопроса. Участнику можно отправить личную подсказку через список игроков. Ведущий раскрывает ответ вручную или запускает таймер на 30 секунд.</p>" +
      "<p>Отвечайте вместе с залом. Ваши подсказки видны игроку при запросе, остальные ответы открываются после раунда. Огонёк отмечает серию верных ответов без бонусных очков.</p>" +
      btn("Понятно", "modal.close()", "primary"),
  );
}
function enter(f) {
  if (user) return f();
  pending = f;
  login();
}
function login() {
  if (!cfg) return warn("Подключение…");
  pop(
    cfg.mail ? "Вход и регистрация" : "Знакомство",
    (cfg.guests && localStorage.lastGuest
      ? btn(
          "Вернуться в гостевой профиль",
          "socket.emit('resumeGuest',localStorage.lastGuest)",
        )
      : "") +
      '<form class="stack" onsubmit="auth(event)"><label>Имя в игре<input required maxlength="18" id="nick" placeholder="Ваше имя"></label>' +
      (cfg.mail
        ? '<input id="email" type="email" placeholder="Электронная почта"><input hidden id="pin" inputmode="numeric" placeholder="Код из письма"><button class="primary">Продолжить по почте</button>'
        : "<p>Пока доступен гостевой вход.</p>") +
      (cfg.guests
        ? '<button value="guest" class="' +
          (cfg.mail ? "" : "primary") +
          '">Войти как гость</button>'
        : "") +
      "</form>",
  );
}
function auth(e) {
  e.preventDefault();
  socket.emit("auth", {
    name: $("nick").value,
    email: $("email")?.value,
    pin: $("pin")?.value,
    guest: e.submitter?.value === "guest",
  });
}
function eraPanel(host) {
  let html =
    '<div class="route">' +
    [0, 1, 2]
      .map(
        (n) =>
          '<b class="' +
          (n === Math.floor(r.i / cfg.eraRules.block) ? "live" : "") +
          '">' +
          (r.route[n] || "Этап " + (n + 1)) +
          "</b>",
      )
      .join("") +
    '<b class="' +
    (r.i >= cfg.eraRules.finalStart ? "live" : "") +
    '">Финал</b></div>';
  if (r.phase === "ballot") {
    html +=
      '<h2>Куда отправимся?</h2><p>Восемь вопросов из выбранного десятилетия. При равенстве голосов решает жребий.</p><div class="years">' +
      r.choices
        .map((t, i) =>
          btn(
            "<b>" +
              t +
              "</b><small>" +
              (r.ballot === t ? "Ваш голос · " : "") +
              r.totals[i] +
              "</small>",
            call("decade", t),
            r.ballot === t ? "selected" : "",
            host,
          ),
        )
        .join("") +
      "</div>";
    if (r.director === user.id)
      html += btn(
        "Завершить голосование",
        call("launch"),
        "primary",
        !r.totals.some(Boolean),
      );
    else if (!r.solo)
      html += "<p>Можно менять голос, пока ведущий не закроет выбор.</p>";
  } else if (
    r.phase === "play" &&
    r.i < cfg.eraRules.finalStart &&
    !host &&
    r.answer == null
  ) {
    const remaining =
      2 - (r.players.find((p) => p.id === user.id)?.boostCount || 0);
    html += btn(
      r.boosted
        ? "×2 активно · 40 000 очков"
        : "Удвоить очки · осталось " + remaining,
      call("boost"),
      "multiplier",
      r.boosted || !remaining || r.left,
    );
  }
  return html;
}
function join() {
  if (!user) return enter(join);
  pop(
    "Войти по коду",
    '<form class="stack" onsubmit="event.preventDefault();act(\'join\',$(\'code\').value)"><input id="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required placeholder="Код комнаты" value="' +
      esc(location.hash.slice(1)) +
      '"><button class="primary">Присоединиться</button></form>',
  );
}
function toggleEra() {
  $("category").hidden = $("era").checked;
  $("eraInfo").hidden = !$("era").checked;
}
function create() {
  pop(
    "Новая комната",
    '<p>Вы будете ведущим</p><fieldset onchange="toggleEra()"><label class="option"><input type="radio" name="mode" id="classic" checked>По очереди</label><label class="option"><input type="radio" name="mode">Все вместе</label><label class="option"><input id="era" name="mode" type="radio">Машина времени</label></fieldset><p hidden id="eraInfo">Голосуйте за три десятилетия. В каждом по восемь вопросов за 20 000 очков. Два удвоения на всю игру. В финале шесть вопросов по 80 000.</p><label id="category">Категория<select id="topic">' +
      cfg.topics.map((t) => "<option>" + t + "</option>").join("") +
      "</select></label>" +
      btn(
        "Создать комнату",
        "act('create',{era:$('era').checked,classic:$('classic').checked,topic:$('topic').value})",
        "primary",
      ) +
      btn("Свои вопросы", "editor()"),
  );
}
async function copy() {
  try {
    await navigator.clipboard.writeText(location.href);
    warn("Ссылка скопирована");
  } catch {
    prompt("Ссылка", location.href);
  }
}
function render() {
  const lead = user.id === r.director,
    host = user.id === r.host,
    one = r.active === user.id,
    play = r.phase === "play",
    show = r.phase === "show",
    end = r.phase === "end",
    pick = ["lobby", "pick"].includes(r.phase),
    letter = "ABCDEFGHIJK",
    others = r.players.filter((p) => p.id !== user.id);
  const person = (id) => esc(r.players.find((p) => p.id === id)?.name || "");
  let html =
    '<div class="row between bar"><b>' +
    (r.big
      ? "Большое шоу"
      : r.era
        ? "Машина времени"
        : r.solo
          ? "Тренировка"
          : r.classic
            ? "По очереди"
            : "Все вместе") +
    " · " +
    r.topic +
    " · Игра " +
    r.number +
    " / 10" +
    "</b>" +
    btn("Выйти", "home()", "plain") +
    "</div>";
  if (!r.solo && r.director !== r.host)
    html += "<b>Временный ведущий — " + person(r.director) + "</b>";
  if (host && r.phase === "lobby")
    html +=
      "<small>" +
      (r.screen
        ? "Ответы скрыты до раскрытия."
        : "Ведущий видит правильный ответ заранее. Для трансляции включите общий экран.") +
      "</small>" +
      btn(
        r.screen ? "Общий экран включён" : "Скрывать ответы на общем экране",
        call("screen"),
      );
  if (r.teams && !pick) html += teamsBar();
  if (end || pick) html += seriesTable();
  if (pick)
    html +=
      '<p>Код комнаты</p><div class="row"><b class="code">' +
      r.code +
      "</b>" +
      btn(icon("copy") + "Ссылка", "copy()") +
      "</div><h2>" +
      (host
        ? r.players.length
          ? r.classic
            ? "Выберите игрока"
            : "Можно начинать"
          : "Пригласите друзей"
        : "Ждём ведущего") +
      "</h2>";
  if (r.phase === "lobby" && host)
    html +=
      '<img id="qr" alt="QR-код входа в комнату" src="/join-qr?link=' +
      encodeURIComponent(location.href) +
      '">';
  if (r.big && pick)
    html += "<small>От 2 игроков · " + acts.join(" · ") + "</small>";
  if (r.big && !pick && !end) html += showPanel(host);
  if (pick && !host && r.phase === "lobby")
    html += btn("Сменить персонажа", "wardrobe()");
  if (r.era && !pick && !end) html += eraPanel(host);
  if (show && r.big && r.authors.length) html += authors();
  if (end) html += "<h2>Итоги игры</h2>" + postgame(lead) + podium();
  if (
    r.big &&
    play &&
    !host &&
    !r.left &&
    r.i < 15 &&
    r.answer == null &&
    !r.players.find((p) => p.id === user.id)?.detected
  )
    html += btn(
      "Детектив · убрать один неверный ответ",
      call("detect", r.questionId),
    );
  if (play || show) {
    let can = !host && (!r.active || one),
      vote = !host && !can;
    html +=
      '<div class="steps">' +
      cfg.levels
        .map(
          (n, i) =>
            '<i title="' +
            fmt(
              r.big
                ? [15000, 20000, 25000, 25000, 35000, 70000][Math.floor(i / 5)]
                : r.era
                  ? i < cfg.eraRules.finalStart
                    ? cfg.eraRules.base
                    : cfg.eraRules.final
                  : r.active
                    ? n
                    : [20000, 30000, 50000][Math.floor(i / 10)],
            ) +
            '" class="' +
            (i === r.i ? "current" : i < r.i ? "passed" : "") +
            '"></i>',
        )
        .join("") +
      '</div><div class="row between tag"><span>' +
      r.cat +
      " · " +
      (r.i + 1) +
      " / " +
      cfg.levels.length +
      "</span><span>" +
      (r.active ? person(r.active) + " · +" : "За ответ +") +
      fmt(
        (r.changed ? 0.8 : 1) *
          (r.value ??
            (r.era
              ? r.i >= cfg.eraRules.finalStart
                ? cfg.eraRules.final
                : cfg.eraRules.base * (r.boosted ? 2 : 1)
              : cfg.levels[r.i] - (cfg.levels[r.i - 1] || 0))),
      ) +
      ' очков</span><span id="time"></span></div>' +
      questionPanel() +
      '<div class="grid">';
    html +=
      r.options
        .map((a, i) =>
          btn(
            '<span class="tag">' +
              letter[i] +
              "</span>" +
              esc(a) +
              (i === r.own ? " · Ваша версия" : "") +
              (r.help ? " · " + r.counts[i] : ""),
            call("answer", i),
            "answer " +
              (r.hidden.includes(i)
                ? "hide"
                : r.right === i
                  ? "good"
                  : (r.answer ?? r.vote) === i
                    ? show
                      ? "bad"
                      : "selected"
                    : ""),
            show ||
              r.left ||
              !(can || vote) ||
              i === r.own ||
              r.answer != null ||
              r.hidden.includes(i),
          ),
        )
        .join("") + "</div>";
    if (play && !host && !r.left) {
      if (can && r.answer != null)
        html +=
          '<div class="row">' +
          (r.changed
            ? '<span class="tag">Перевыбор · −20%</span>'
            : btn("Перевыбор · −20%", "changePick()")) +
          (r.solo ? btn("Подтвердить ответ", call("confirm"), "primary") : "") +
          "</div>";
      if (can) html += hints();
      if (r.sentTip) html += "<small>Подсказка отправлена</small>";
    }
    if (r.help || (show && r.active && !r.solo))
      html +=
        poll() +
        "<p>" +
        (show
          ? "Ответы зала"
          : r.solo
            ? "Виртуальный зал"
            : r.help === "hall"
              ? "Совет зала"
              : "Советует " + person(r.help)) +
        "</p>";
    if (show)
      html +=
        "<h3>Верный ответ — " +
        letter[r.right] +
        ". " +
        esc(r.options[r.right]) +
        "</h3>";
    else if (r.left) html += "<h3>Пауза</h3>";
    else if (!host)
      html +=
        "<p>" +
        (can
          ? r.answer != null
            ? "Ответ принят"
            : "До раскрытия можно сменить ответ один раз за 20% очков вопроса."
          : vote
            ? r.vote != null
              ? "Ваш совет передан"
              : r.help === user.id || r.help === "hall"
                ? "Посоветуйте ответ"
                : "Играйте с залом. Ваш выбор скрыт до раскрытия или подсказки."
            : "Вы в зале") +
        "</p>";
    if (one && play && !r.left && r.answer == null)
      html +=
        '<div class="row">' +
        [
          ["half", "50 на 50"],
          ["hall", "Помощь зала"],
          ["friend", "Звонок другу"],
          ["swap", "Замена вопроса"],
        ]
          .filter(([k]) => !r.solo || k !== "friend")
          .map(([k, t]) =>
            btn(
              icon(
                {
                  half: "split",
                  hall: "users",
                  friend: "phone-call",
                  swap: "refresh-cw",
                }[k],
                "gold",
              ) + t,
              k === "friend" ? "friends()" : call("help", k),
              "",
              r.used.includes(k) ||
                (!r.solo && !others.length && ["friend", "hall"].includes(k)),
            ),
          )
          .join("") +
        "</div>";
    if (lead || (r.solo && show))
      html +=
        '<div class="row">' +
        (show
          ? btn("Далее", call("next"), "primary")
          : btn(
              r.left ? "Продолжить" : r.until ? "Пауза" : "Таймер 30 с",
              call("timer"),
            ) + btn("Раскрыть ответ", call("show"), "primary", r.left)) +
        "</div>";
  }
  html +=
    (r.solo
      ? "<h3>Ваш результат</h3>"
      : "<h3>Игроки · " + r.players.length + " / 10</h3>") +
    '<div class="grid roster">' +
    [...r.players]
      .sort((a, b) => b.score - a.score)
      .map(
        (p) =>
          '<div class="player row between"><span>' +
          btn(
            portrait(p.avatar) + esc(p.name),
            inlineProfile(p.id),
            "plain inspect",
          ) +
          (r.teams && !pick ? (p.team ? " · Янтарь" : " · Лазурь") : "") +
          (p.online ? "" : "○ ") +
          (p.id === user.id ? " (вы)" : "") +
          "</span><b>" +
          ((play || show) && p.answered
            ? (p.choice != null ? letter[p.choice] : "✓") + " · "
            : "") +
          ((end ? p.bestRun : p.streak) > 1
            ? "🔥 " + (end ? p.bestRun : p.streak) + " · "
            : "") +
          fmt(p.score) +
          "</b>" +
          (play &&
          !r.left &&
          !host &&
          !r.sentTip &&
          p.id !== user.id &&
          p.online &&
          !p.answered &&
          (!r.active || p.id === r.active)
            ? btn("Подсказать", "sendHint('" + p.id + "')", "hint")
            : "") +
          (lead && pick && r.classic && !p.done
            ? btn("Выбрать", call("start", p.id), "", !p.online)
            : "") +
          "</div>",
      )
      .join("") +
    "</div>";
  if (end && !host) html += btn("Разбор ответов", "profile()");
  if (lead && r.phase === "lobby" && !r.era && !r.big && !r.custom)
    html +=
      '<label>Тема партии<select onchange="act(&quot;topic&quot;,this.value)">' +
      cfg.topics
        .map(
          (t) =>
            "<option " +
            (r.topic === t ? "selected" : "") +
            ">" +
            t +
            "</option>",
        )
        .join("") +
      "</select></label>";
  if (lead && pick && !r.classic)
    html += btn(
      "Начать игру",
      call("start"),
      "primary",
      r.players.length < (r.big ? 2 : 1),
    );
  if ((lead && !pick && !end) || (lead && r.phase === "pick"))
    html += btn(
      "Завершить игру",
      "if(confirm('Завершить игру?'))act('end')",
      "plain",
    );
  if (end)
    html += btn(
      "На главную",
      "stopSpeech();r=null;act('leave');home()",
      "primary",
    );
  if (main.querySelector(".theatre")) {
    const tmp = document.createElement("div");
    tmp.innerHTML = tvStage();
    const current = main.querySelector(".theatre");
    if (current.innerHTML !== tmp.firstChild.innerHTML)
      current.replaceWith(tmp.firstChild);
    main.querySelector(".panel").innerHTML = html;
  } else
    main.innerHTML =
      tvStage() + '<section class="panel stack">' + html + "</section>";
  tick();
}
function friends() {
  pop(
    "Кому позвонить?",
    r.players
      .filter((p) => p.id !== user.id)
      .map((p) =>
        btn(
          portrait(p.avatar) + esc(p.name),
          "modal.close();" + call("help", p.id),
        ),
      )
      .join(""),
  );
}
function tick() {
  if ($("time"))
    $("time").textContent =
      r.until || r.left
        ? Math.max(0, Math.ceil((r.left || r.until - Date.now()) / 1000)) + " с"
        : "";
}
setInterval(tick, 200);
