let personal;
const visit = (id) => (id === user.id ? profile() : socket.emit("card", id));
const inlineProfile = (id) => "visit('" + id + "')";
function userPic(a) {
  const pic = a.photo
    ? '<img alt="" src="/portrait/' + a.id + "?v=" + a.rev + '">'
    : portrait(a.avatar || 2);
  return '<span class="pfp ' + a.frame + '">' + pic + "</span>";
}
function heading(a) {
  return (
    '<div class="identity skin ' +
    a.theme +
    '">' +
    userPic(a) +
    "<div><h3>" +
    esc(a.name) +
    "</h3><span>Уровень " +
    a.level +
    " · " +
    a.badges.filter((b) => b.earned).length +
    " из " +
    a.badges.length +
    " наград</span></div></div>"
  );
}
function honors(a) {
  return (
    '<div class="honors">' +
    a.badges
      .map(
        (b, i) =>
          '<div class="' +
          (b.earned ? "won" : "") +
          '">' +
          icon(
            [
              "rocket",
              "flame",
              "gem",
              "trophy",
              "smile",
              "star",
              "crown",
              "award",
            ][i % 8],
            "gold",
          ) +
          "<b>" +
          b.title +
          "</b><small>" +
          b.desc +
          "</small>" +
          (b.earned ? "<span>Получено</span>" : "") +
          "</div>",
      )
      .join("") +
    "</div>"
  );
}
function personalHeader() {
  return (
    heading(personal) +
    '<div class="row">' +
    btn(
      icon("coins", "gold") + fmt(personal.coins) + " · Магазин",
      "boutique()",
    ) +
    btn("Друзья", "circle()") +
    btn(icon("camera") + "Аватар", "uploadBox()") +
    "</div><details><summary>Мои достижения</summary>" +
    honors(personal) +
    "</details>"
  );
}
socket.on("card", (a) => {
  if (a.id === user.id) {
    personal = a;
    if (modal.dataset.view === "store") boutique();
    else showStats(0);
    return;
  }
  const s = a.stats;
  pop(
    "Профиль игрока",
    heading(a) +
      '<div class="tiles">' +
      [
        ["Игр", s.games],
        ["Побед", s.wins],
        ["Рекорд", fmt(s.best)],
        ["КПД", pct(s.pure, s.total)],
        ["Точность", pct(s.correct, s.total)],
        ["Серия", s.run],
      ]
        .map(
          ([k, v]) =>
            "<div><strong>" + v + "</strong><small>" + k + "</small></div>",
        )
        .join("") +
      "</div>" +
      '<div class="row">' +
      relation(a.id, "Добавить в друзья", "add") +
      relation(a.id, "Блокировать подсказки", "block") +
      "</div><details><summary>Достижения</summary>" +
      honors(a) +
      "</details>" +
      btn("Рейтинг", "rank()"),
  );
});
function boutique() {
  const a = personal;
  pop(
    "Магазин",
    '<div class="row tag">' +
      icon("coins", "gold") +
      fmt(a.coins) +
      " монет</div><small>За верный ответ в завершённой партии вы получаете 2 монеты, в тренировке — 1. Победа в зачётном матче приносит ещё 25. Покупки меняют только оформление.</small>" +
      ["frame", "theme"]
        .map(
          (type) =>
            "<h3>" +
            (type === "frame" ? "Рамки" : "Стили профиля") +
            '</h3><div class="goods">' +
            a.items
              .filter((i) => i.type === type)
              .map((i) => {
                const equipped = a[type] === i.key,
                  paid = a.owned.includes(i.key) || !i.price;
                const copy = { ...a, [type]: i.key };
                return (
                  '<section class="skin ' +
                  copy.theme +
                  '">' +
                  userPic(copy) +
                  "<b>" +
                  i.title +
                  "</b>" +
                  btn(
                    equipped
                      ? "Выбрано"
                      : paid
                        ? "Применить"
                        : i.price + " монет",
                    "purchase('" + i.key + "')",
                    equipped ? "selected" : "",
                    equipped || (!paid && a.coins < i.price),
                  ) +
                  "</section>"
                );
              })
              .join("") +
            "</div>",
        )
        .join("") +
      btn("В кабинет", "profile()", "plain"),
  );
  modal.dataset.view = "store";
}
function purchase(key) {
  const item = personal.items.find((i) => i.key === key);
  if (
    !item ||
    (item.price &&
      !personal.owned.includes(key) &&
      !confirm("Купить «" + item.title + "» за " + item.price + " монет?"))
  )
    return;
  socket.emit("shop", key);
}
function uploadBox() {
  pop(
    "Мой аватар",
    heading(personal) +
      '<label>Выбрать фотографию<input id="photoFile" type="file" accept="image/jpeg,image/png,image/webp" onchange="readPhoto(this.files[0])"></label><small>До 8 МБ. Квадрат по центру будет виден другим участникам. Метаданные исходного файла не сохраняются.</small><canvas id="crop" width="192" height="192" hidden></canvas>' +
      btn("Сохранить", "savePhoto()", "primary", true) +
      (personal.photo
        ? btn("Удалить фото", "socket.emit('photo',null)", "plain")
        : ""),
  );
}
async function readPhoto(file) {
  const save = modal.querySelector(".primary");
  save.disabled = true;
  if (
    !file ||
    file.size > 8388608 ||
    !["image/png", "image/jpeg", "image/webp"].includes(file.type)
  )
    return warn("Выберите PNG, JPEG или WebP до 8 МБ");
  try {
    const im = await createImageBitmap(file),
      size = Math.min(im.width, im.height),
      canvas = $("crop");
    canvas
      .getContext("2d")
      .drawImage(
        im,
        (im.width - size) / 2,
        (im.height - size) / 2,
        size,
        size,
        0,
        0,
        192,
        192,
      );
    im.close();
    canvas.hidden = false;
    save.disabled = false;
  } catch {
    warn("Не удалось открыть фото");
  }
}
function savePhoto() {
  $("crop").toBlob((blob) => socket.emit("photo", blob), "image/jpeg", 0.84);
}
function changePick() {
  pop(
    "Перевыбор",
    "<p>Один раз до раскрытия ответа. За верный ответ начислится 80% очков этого вопроса.</p>" +
      r.options
        .map((a, i) =>
          btn(
            "ABCDEFGHIJK"[i] + " · " + esc(a),
            "modal.close();act('change'," + i + ")",
            "",
            i === r.own || i === r.answer || r.hidden.includes(i),
          ),
        )
        .join(""),
  );
}
function sendHint(id) {
  const p = r.players.find((p) => p.id === id);
  pop(
    "Подсказать",
    "<p>Только для " +
      esc(p.name) +
      ' · одно сообщение на вопрос</p><form class="stack" id="letter"><input required maxlength="120" placeholder="Напиши подсказку" autocomplete="off" id="hintText"><button class="primary">Отправить</button></form>',
  );
  const qid = r.questionId;
  $("letter").onsubmit = (e) => {
    e.preventDefault();
    act("whisper", { to: id, text: $("hintText").value, qid });
    modal.close();
  };
}
function hints() {
  if (!r.incoming.length || r.answer != null) return "";
  return r.incoming[0].text
    ? "<aside>" +
        r.incoming
          .map((t) => "<p><b>" + esc(t.name) + "</b> · " + esc(t.text) + "</p>")
          .join("") +
        "</aside>"
    : btn("Прочитать подсказку · без чистого ответа", call("readTip"));
}
function postgame(host) {
  const me = r.players.find((p) => p.id === user.id);
  let result = me
    ? '<div class="row tag">' +
      icon("coins", "gold") +
      "+" +
      (me.earned || 0) +
      " монет" +
      (me.unlocked?.length ? " · Награды — " + me.unlocked.join(", ") : "") +
      "</div>"
    : "";
  if (r.number === 10) return result + "<h3>Серия из 10 игр завершена</h3>";
  return (
    result +
    (host || r.solo
      ? btn("Начать заново", call("again"), "primary")
      : "<p>Ведущий может вернуть всех в эту же комнату.</p>")
  );
}
function zoomArt(button) {
  pop("Иллюстрация", '<div class="illustration largeArt"></div>');
  modal.querySelector(".largeArt").style.cssText = button.style.cssText;
}
