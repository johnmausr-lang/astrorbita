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
  voice.pause();
  window.speechSynthesis?.cancel();
  speaking(false);
}
function announce(id, manual = false) {
  stopSpeech();
  if(document.hidden)return;
  if (!voice.volume) {
    if (manual) warn("Включите голос в настройках звука");
    return;
  }
  if(id==null){
    if(window.speechSynthesis && r?.q){
      const line=new SpeechSynthesisUtterance(r.q);
      line.lang="ru-RU";line.volume=voice.volume;
      line.onstart=()=>speaking(true);line.onend=line.onerror=()=>speaking(false);
      speechSynthesis.speak(line);
    } else if(manual) warn("Синтез речи недоступен");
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
voice.onended = voice.onerror = () => speaking(false);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopSpeech();
});
function narrate(next, old, change) {
  if (change) {
    if (next.phase === "play") announce(speechIds.get(next.q));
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
    announce(speechIds.get(next.q));
}
function cardIndex(q, topic) {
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
  const i = cardIndex(r.q, r.cat);
  return (
    '<div class="qpanel"><div class="illustration" aria-hidden="true" style="background-position:' +
    ((i % 4) * 100) / 3 +
    "% " +
    (Math.floor(i / 4) * 100) / 3 +
    '%"></div><h2>' +
    esc(r.q) +
    '</h2><button class="repeat" onclick="announce(speechIds.get(r.q),true)" title="Повторить вопрос" aria-label="Повторить вопрос">' +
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
    const score = presenter ? "Ведущий" : p.score==null?"• • •":fmt(p.score);
    return (
      '<div class="seat ' +
      status +
      (mine ? " mineSeat" : "") +
      (p && !p.online ? " absent" : "") +
      '"><div class="nametag" title="' +
      esc(name) +
      '">' +
      esc(name) +
      '</div>' + (p && faceSource(p) ? '<div class="actor photoActor">'+playerFace(p)+'</div>' : '<div class="actor" style="--sprite-x:' +
      ((avatar % 4) * 100) / 3 +
      "%;--sprite-y:" +
      Math.floor(avatar / 4) * 50 +
      '%"></div>')+'<div class="desk"><strong>' +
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
