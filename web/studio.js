const voice = new Audio();
let reading = false;
function speechVolume() {
  voice.volume = Number(localStorage.voice ?? 0.85);
  music.volume =
    Number(localStorage.music ?? 0.16) * (reading && voice.volume ? 0.24 : 1);
}
function speaking(value) {
  reading = value;
  document.body.classList.toggle("speaking", value);
  speechVolume();
}
function stopSpeech() {
  window.speechSynthesis?.cancel();
  voice.pause();
  speaking(false);
}
function announce(id, manual = false) {
  stopSpeech();
  if (id == null || document.hidden) return;
  if (!voice.volume) {
    if (manual) warn("Включите голос в настройках звука");
    return;
  }
  voice.src = "/speech/" + id + ".mp3";
  voice.play().catch((e) => {
    if (e.name !== "AbortError") {
      speaking(false);
      if (manual) warn("Запись недоступна");
    }
  });
}
voice.onplaying = () => speaking(true);
voice.onerror = () => speaking(false);
voice.onended = () => {
  speaking(false);
  if (r?.phase === "break" && voice.volume && window.speechSynthesis) {
    const line = document.querySelector(".bill p")?.textContent;
    if (!line) return;
    const report = new SpeechSynthesisUtterance(line);
    report.lang = "ru-RU";
    report.volume = voice.volume;
    speechSynthesis.speak(report);
  }
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopSpeech();
});
function readQuestion(state, manual = false) {
  const id = speechIds.get(state.q);
  if (id != null) return announce(id, manual);
  stopSpeech();
  if (!voice.volume || !window.speechSynthesis || document.hidden) {
    if (manual) warn("Голос недоступен");
    return;
  }
  const speech = new SpeechSynthesisUtterance(state.q);
  speech.lang = "ru-RU";
  speech.volume = voice.volume;
  speech.onstart = () => speaking(true);
  speech.onend = speech.onerror = () => speaking(false);
  speechSynthesis.speak(speech);
}
function narrate(next, old, change) {
  if (change) {
    if (next.phase === "break") announce("intro" + (next.i / 5 - 1));
    else if (next.phase === "write") readQuestion(next);
    else if (next.phase === "play" && old?.phase === "write") stopSpeech();
    else if (next.phase === "play") readQuestion(next);
    else if (next.phase === "ballot") announce(345);
    else if (next.phase === "end") announce(346);
    else if (next.phase === "lobby") announce(344);
    else if (next.phase === "show" && next.answer != null)
      announce(next.answer === next.right ? 347 : 348);
    else stopSpeech();
  } else if (next.left || (next.answer != null && old?.answer == null))
    stopSpeech();
  else if (
    old?.left &&
    !next.left &&
    next.phase === "play" &&
    next.answer == null
  )
    readQuestion(next);
}
function cardIndex(q, topic) {
  if (/стран|соседи|карт|морю|коды|города/i.test(topic)) return 0;
  if (/хими|атомы|элемент|технолог/i.test(topic)) return 3;
  if (/музык|композитор/i.test(topic)) return 7;
  if (/художник/i.test(topic)) return 5;
  if (
    /писатели|запись|словарь|календарь|века|геометри|закономерности/i.test(
      topic,
    )
  )
    return 6;
  if (["Города мира", "Коды стран"].includes(topic)) return 0;
  if (
    ["Счёт в уме", "Римские числа", "Английский", "Книжная полка"].includes(
      topic,
    )
  )
    return 6;
  if (topic === "Живопись") return 5;
  if (topic === "Спорт") return 14;
  if (topic === "Мир животных") return 1;
  if (topic === "Химия") return 3;
  if (topic === "Музыка и сцена") return 7;
  if (
    /косм|орбит|телескоп|планет|марсох|астрон|на лун|млечн|комета|галактик|спутник|солнечн|перигел/i.test(
      q,
    )
  )
    return 2;
  if (/Олимп|футбол|стометр|кубок мира/i.test(q)) return 14;
  if (/фильм|кин|мультф|режисс|оскар|сериал/i.test(q) || topic === "Кино")
    return /снял|режисс/i.test(q) ? 8 : 9;
  if (topic === "Мемы")
    return /кота|кошк|кот |кэт|Cat|нян|собак|животн|Doge|ждун/i.test(q)
      ? 12
      : 15;
  if (topic === "Русский рэп")
    return /альбом|записал|битмейкер/i.test(q) ? 11 : 10;
  if (
    /песн|групп|хит|дуэт|музык|вокал|пев|балет|сочин|опер[уы]|фортепиан|альбом|спел|исполни|пианист|евровид/i.test(
      q,
    ) ||
    topic === "Хиты 2000-х"
  )
    return topic === "Культура"
      ? 7
      : /альбом|записал|2000-х/i.test(q)
        ? 13
        : 10;
  if (topic === "География")
    return /озеро|рек[аи]|вулкан|пустын|материк|горы|океан|остров|пролив/i.test(
      q,
    )
      ? 1
      : 0;
  if (topic === "Культура")
    return /музе|скульптур|картин|лувр/i.test(q) ? 5 : 6;
  if (topic === "История")
    return /битв|войн|древн|столиц|импер|фараон/i.test(q) ? 4 : 5;
  if (topic === "Наука") return /птиц|паук/i.test(q) ? 1 : 3;
  return /плеер|кассет|диск/i.test(q) ? 13 : 15;
}
function questionPanel() {
  const meme = r.cat === "Мемы" ? memeNames.indexOf(r.q) : -1;
  const i = meme < 0 ? cardIndex(r.q, r.cat) : meme % 16;
  const source = flagFiles[r.q]
    ? "background-image:url(/flags/" +
      flagFiles[r.q] +
      ");background-size:contain;background-repeat:no-repeat;background-position:center"
    : "background-image:url(/" +
      (meme < 0 ? "cards" : "memes" + Math.floor(meme / 16)) +
      ".png);background-position:" +
      ((i % 4) * 100) / 3 +
      "% " +
      (Math.floor(i / 4) * 100) / 3 +
      "%";
  return (
    '<div class="qpanel"><button class="illustration" aria-label="Увеличить картинку" onclick="zoomArt(this)" style="' +
    source +
    '"></button><h2>' +
    esc(r.q) +
    '</h2><button class="repeat" onclick="readQuestion(r,true)" title="Повторить вопрос" aria-label="Повторить вопрос">' +
    icon("volume-2") +
    "</button></div>"
  );
}
function tvStage() {
  const split = Math.ceil(r.players.length / 2);
  function seat(p) {
    const presenter = !p;
    const avatar = presenter ? 0 : p.avatar;
    const name = presenter ? r.leader : p.name;
    const mine = p?.id === user.id;
    const active = p && r.active === p.id && r.phase === "play";
    const correct = r.phase === "show" && p?.choice != null;
    const status = presenter
      ? "host"
      : correct
        ? p.choice === r.right
          ? "right"
          : "wrong"
        : p.answered
          ? "locked"
          : active
            ? "turn"
            : "";
    const score = presenter ? "Ведущий" : fmt(p.score);
    return (
      '<div class="seat ' +
      status +
      (mine ? " mineSeat" : "") +
      (p && !p.online ? " absent" : "") +
      '"><div class="nametag" title="' +
      esc(name) +
      '">' +
      esc(name) +
      '</div><div class="actor" style="--sprite-x:' +
      ((avatar % 4) * 100) / 3 +
      "%;--sprite-y:" +
      Math.floor(avatar / 4) * 50 +
      '%"></div><div class="desk"><strong>' +
      score +
      "</strong><i></i></div></div>"
    );
  }
  const wing = (people) =>
    '<div class="wing">' + people.map(seat).join("") + "</div>";
  return (
    '<section aria-label="Игровая сцена" class="theatre ' +
    (split >= 3 ? "crowded" : "") +
    '" style="--places:' +
    Math.max(1, split) +
    '">' +
    wing(r.players.slice(0, split)) +
    seat(null) +
    (r.players.length === 1
      ? '<div class="wing"><div class="tally">' +
        icon("trophy", "gold") +
        "<strong>" +
        (r.phase === "end"
          ? "Итог"
          : r.phase === "lobby"
            ? "Игроков"
            : "Вопрос") +
        "</strong><b>" +
        (r.phase === "end"
          ? fmt(r.players[0].score)
          : r.phase === "lobby"
            ? "1 / 10"
            : r.i + 1 + " / " + cfg.levels.length) +
        "</b></div></div>"
      : wing(r.players.slice(split))) +
    "</section>"
  );
}
document.addEventListener("pointerdown", (e) => {
  const button = e.target.closest("button:not(:disabled)");
  if (!button || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const bounds = button.getBoundingClientRect();
  const circle = document.createElement("i");
  circle.className = "ripple";
  circle.style.left = e.clientX - bounds.left + "px";
  circle.style.top = e.clientY - bounds.top + "px";
  button.append(circle);
  setTimeout(() => circle.remove(), 580);
});
