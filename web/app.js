const $ = (id) => document.getElementById(id),
  modal = $("modal"),
  main = $("main"),
  socket = io({ path: "/api/game", addTrailingSlash: false, transports: ["websocket"], auth: { key: sessionStorage.quizToken } });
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
const act = (a, v) => socket.emit("act", a, a==="answer"&&r?.auto?{index:v,round:r.round}:v);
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
const roomFaces=new Map();
let soloFace="", cropImage=null, cropFile=0;
function faceSource(p){
  return (r?.solo && p.id===user.id ? soloFace : roomFaces.get(p.photo))||"";
}
function playerFace(p){
  const src=faceSource(p);
  return src?'<img class="face uploaded" alt="" src="'+src+'">':portrait(p.avatar);
}
socket.on("faceData",(ref,data)=>{
  if(!r?.players.some(p=>p.photo===ref)||typeof data!=="string"||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))return;
  roomFaces.set(ref,"data:image/jpeg;base64,"+data);
  render();
});
socket.on("portraitSaved",()=>{
  if(modal.querySelector(".closet"))modal.close();
});
function cropControls(training){
  return '<div class="uploadBox">'+
    '<input id="filePortrait" type="file" accept="image/jpeg,image/webp,image/png" hidden onchange="pickImage(this)">'+
    btn("Выбрать фото","$('filePortrait').click()","pickImage")+
    '<small>JPG, PNG или WebP до 12 МБ. '+(training?'Фото останется на устройстве.':'Миниатюру увидят участники комнаты. Она хранится до 24 часов, в рейтинг не попадает.')+'</small>'+
    '<div id="cropTools" hidden><canvas id="cropPreview" width="128" height="128"></canvas>'+
    [['zoom','Масштаб',100,350,100],['panX','По горизонтали',0,100,50],['panY','По вертикали',0,100,50]].map(([id,label,min,max,val])=>
      '<label>'+label+'<input type="range" id="'+id+'" min="'+min+'" max="'+max+'" value="'+val+'" oninput="drawPortrait()"></label>').join("")+
    btn("Применить фото","applyPhoto("+training+")","primary")+"</div></div>";
}
async function pickImage(input){
  const file=input.files?.[0],seq=++cropFile;
  if(!file)return;
  input.value="";
  $("cropTools").hidden=true;
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>12*1024*1024)
    return warn("Выберите JPG, PNG или WebP до 12 МБ.");
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();
    img.src=url;
    await img.decode();
    if(!input.isConnected||seq!==cropFile||!modal.open)return;
    if(!img.naturalWidth||!img.naturalHeight)throw Error();
    cropImage=img;
    $("msg").textContent="";
    $("zoom").value=100;
    $("panX").value=$("panY").value=50;
    $("cropTools").hidden=false;
    drawPortrait();
    $("cropTools").scrollIntoView({block:"nearest"});
  }catch{if(input.isConnected)warn("Не удалось открыть изображение.");}
  finally{URL.revokeObjectURL(url);}
}
function drawPortrait(){
  if(!cropImage)return;
  const ctx=$("cropPreview").getContext("2d");
  const w=cropImage.naturalWidth,h=cropImage.naturalHeight;
  const side=Math.min(w,h)*100/Number($("zoom").value);
  ctx.imageSmoothingQuality="high";
  ctx.fillStyle="#141838";
  ctx.fillRect(0,0,128,128);
  ctx.drawImage(cropImage,(w-side)*Number($("panX").value)/100,(h-side)*Number($("panY").value)/100,side,side,0,0,128,128);
}
function applyPhoto(training){
  if(!cropImage)return;
  let jpg;
  for(const quality of [.88,.76,.64,.50,.38,.25]){
    jpg=$("cropPreview").toDataURL("image/jpeg",quality);
    if(jpg.length<=12311)break;
  }
  if(!jpg.startsWith("data:image/jpeg;base64,")||jpg.length>12311)return warn("Выберите другое фото.");
  if(training){
    soloFace=jpg;
    $("trainingHero").innerHTML='<img class="face uploaded" alt="" src="'+jpg+'"><b>Моё фото</b>';
    $("cropTools").hidden=true;
    cropImage=null;
  }else if(r?.phase==="lobby"){
    $("msg").textContent="Сохраняем…";
    act("photo",jpg.split(",")[1]);
  }
}
function wardrobe(){
  const me=r.players.find(p=>p.id===user.id);
  pop("Аватар игрока",
    '<div class="closet">'+heroes.slice(1).map((name,i)=>{
      const n=i+1, taken=r.players.some(p=>p.id!==user.id && p.avatar===n);
      return btn(portrait(n)+'<small>'+esc(name)+'</small>',call("avatar",n),
        !me.photo&&me.avatar===n?"selected":"plain",taken);
    }).join("")+'</div><small>Выберите свободного персонажа или загрузите фото. Чтобы убрать фото, выберите персонажа.</small>'+cropControls(false));
}
function askHelp(key,friend){
  act("help",{key,friend,round:r.round});
}
function callFriend(){
  const friends=r.active&&!r.solo?r.players.filter(p=>p.id!==user.id&&p.answered):[];
  if(!friends.length)return askHelp("friend");
  pop("Кому позвонить?",friends.map(p=>btn(playerFace(p)+esc(p.name),
    "modal.close();askHelp('friend','"+p.id+"')")).join("")+
    btn("Виртуальный друг","modal.close();askHelp('friend')","plain"));
}
function lifelines(play){
  const a=r.advice||{keys:[]}, n=a.keys.length;
  const enabled=play&&!r.left&&r.answer==null;
  const line=r.rate||{points:0,nominal:0};
  const tools=[["half","split","50 на 50"],["hall","users","Помощь зала"],["friend","phone-call","Звонок другу"]];
  const next=Math.round(line.nominal*(4-n)/5);
  let html='<section class="tips"><div class="tipsHead"><b>Подсказки · '+(3-r.used.length)+' из 3</b>'+
    '<span>'+(play?'За верный ответ':'Начислено')+' <b>+'+fmt(play||r.answer===r.right?line.points:0)+'</b></span></div>';
  if(play)html+='<div class="tipGrid">'+tools.map(([k,img,label])=>{
    const used=r.used.includes(k);
    return btn(icon(img,"gold")+'<span>'+label+'</span><small>'+(a.keys.includes(k)?"Применена":used?"Использована":enabled?"Останется "+fmt(next):"")+'</small>',
      k==="friend"?"callFriend()":"askHelp('"+k+"')",a.keys.includes(k)?"tipActive":"",!enabled||used);
  }).join("")+'</div>';
  if(n)html+='<small>Подсказок в этом вопросе · '+n+'　Цена ответа · '+(100-20*n)+'%</small>';
  else if(enabled&&r.used.length<3)html+='<small>Каждая подсказка доступна один раз за игру. −20% базовых очков только за этот вопрос.</small>';
  if(a.hall){
    const total=a.hall.reduce((x,y)=>x+y,0);
    html+='<div class="audience"><small>'+(a.live?'Голосов игроков · '+a.live:'Виртуальный зал · 100 голосов')+'</small>'+
      a.hall.map((v,i)=>'<div><b>'+"ABCD"[i]+'</b><span><i style="width:'+100*v/total+'%"></i></span>'+Math.round(100*v/total)+'%</div>').join('')+'</div>';
  }
  if(a.suggestion!=null)html+='<div class="advice">'+icon("phone-call","gold")+'<span>'+esc(a.adviser||"Виртуальный друг")+' предлагает <b>'+"ABCD"[a.suggestion]+' · '+esc(r.options[a.suggestion])+'</b>'+(r.hidden.includes(a.suggestion)?" (вариант исключён)":"")+'</span></div>';
  return html+'</section>';
}

function chooseHero(n) {
  soloFace="";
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
      '</div>'+cropControls(true)+'<label>Категория<select id="topic">' +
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
function ceremony() {
  const final=r.phase==="end", step=final?4:r.step;
  const titles=["Основные очки","Верные ответы","Лучшая серия","Сложные вопросы","Итоги игры"];
  const hints=["Сейчас добавим три бонуса","По 4 000 за верный ответ","По 4 000 за ответ в лучшей серии","Ещё 16 000 за каждый сложный ответ",""];
  const top=[...r.players].sort((a,b)=>b.score-a.score);
  const first=top.filter(p=>p.score===top[0].score);
  let title=titles[step];
  if(final && r.complete && top.length>1) title=!top[0].score?"Ничья без очков":(first.length>1?"Победители · ":"Победа · ")+first.map(p=>esc(p.name)).join(", ");
  if(final&&!r.complete)title="Игра остановлена";
  const rows=top.map((p,i)=>{
    const diff=final?0:step?p.bonus[step-1]:p.base;
    const counts=[0,p.correct,p.bestRun,p.hard];
    const place=top.findIndex(x=>x.score===p.score)+1;
    const breakdown=final?
      '<div class="parts">'+[['База','',p.base],['Верно',p.correct,p.bonus[0]],['Подряд',p.bestRun,p.bonus[1]],['Сложные',p.hard,p.bonus[2]]].map(([label,n,val],j)=>
        '<span>'+label+' '+n+'<b>'+(j?'+':'')+fmt(val)+'</b></span>').join('')+'</div>':
      '<div class="meter"><i style="--old:'+100*(p.score-diff)/Math.max(1,top[0].score)+'%;--new:'+100*p.score/Math.max(1,top[0].score)+'%"></i></div>';
    return '<article class="result '+(final&&place===1?'champ':'')+'" data-player="'+p.id+'"><div class="resultTop">'+
      (final?'<b>№'+place+'</b>':'')+playerFace(p)+'<strong>'+esc(p.name)+(p.id===user.id?" · вы":"")+'</strong>'+
      (step&&!final?'<small>'+counts[step]+' × '+(step===3?'16':'4')+' тыс.</small>':'')+
      '<b class="amount" data-from="'+(p.score-diff)+'" data-to="'+p.score+'">'+fmt(p.score)+'</b></div>'+breakdown+(final?'<small>Подсказки · '+(p.helps||0)+' / 3</small>':'')+'</article>';
  }).join('');
  return '<div class="finish"><small>'+(final?(r.complete?'ФИНАЛ · '+r.topic:'ВНЕ ЗАЧЁТА'):'ПОДСЧЁТ · '+(step+1)+' / 4')+'</small><h2>'+title+'</h2>'+
    (final?'<p>'+(r.complete&&top.length>1?'Результат в общем рейтинге':'Вне общего рейтинга')+'</p>':'<p>'+hints[step]+'</p>')+
    rows+'</div>';
}
function animateResults(before) {
  if(matchMedia("(prefers-reduced-motion:reduce)").matches)return;
  for(const card of main.querySelectorAll(".result")){
    const last=before.get(card.dataset.player);
    if(last!=null)card.animate([{transform:"translateY("+(last-card.getBoundingClientRect().top)+"px)"},{transform:"translateY(0)"}],{duration:680,easing:"ease-out"});
    const el=card.querySelector(".amount"),a=+el.dataset.from,b=+el.dataset.to;
    if(a===b)continue;
    const start=performance.now();
    function frame(now){
      const t=Math.min(1,Math.max(0,(now-start)/1450));
      el.textContent=fmt(Math.round(a+(b-a)*(1-(1-t)**3)));
      if(t<1&&el.isConnected)requestAnimationFrame(frame);
    }
    frame(start);
  }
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
  modal.innerHTML =
    btn(icon("x"), "modal.close()", "plain close") +
    '<section class="stack"><h2>' +
    title +
    "</h2>" +
    body +
    '<small id="msg" role="alert"></small></section>';
  modal.showModal();
  modal.scrollTop=0;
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
modal.addEventListener("close",()=>{if(!modal.open){cropImage=null;cropFile++;modal.innerHTML="";}});
socket.on("warn", warn);
socket.on("connect_error", () => warn("Нет связи с сервером игры. Повторяем подключение…"));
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
  const before=new Map([...main.querySelectorAll(".result")].map(el=>[el.dataset.player,el.getBoundingClientRect().top]));
  const sameCount=state.phase==="count"&&r?.phase==="count"&&r.code===state.code&&r.step===state.step;
  if(sameCount)return;
  const change =
    r?.phase !== state.phase || state.q !== r?.q || r?.code !== state.code;
  if (change && state.phase === "show") {
    const own = state.answer ?? state.vote;
    cue(own == null ? "cheer" : own === state.right ? "win" : "miss");
  }
  if (state.phase==="count" && state.step) cue("win");
  if (change && state.phase === "end" && state.complete && state.players.some(p=>p.score>0)) {
    cue("cheer");
    celebration();
  }
  if (change || modal.querySelector("#code,#topic")) modal.close();
  for(const key of roomFaces.keys())if(!state.players.some(p=>p.photo===key))roomFaces.delete(key);
  const previous=r;
  r = state;
  narrate(state, previous, change);
  history.replaceState(null, "", "#" + r.code);
  render();
  if(state.phase==="count"||state.phase==="end")animateResults(before);
  if (change) {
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
  roomFaces.clear();soloFace="";cropImage=null;
  history.replaceState(null, "", location.pathname);
  main.innerHTML =
    '<section class="hero"><div class="crest">✦ ' +
    icon("crown", "gold") +
    ' ✦</div><h1>ПУТЬ К<strong>МИЛЛИОНУ</strong></h1><p>30 вопросов · До 10 игроков · Автоведущий</p><div class="row actions">' +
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
    "<h3>Автоведущий</h3><p>Создатель тоже играет. Компьютер даёт 30 секунд и открывает ответ, когда ответили все или истекло время. Три раунда по 10 вопросов дают по 10, 20 и 30 тысяч за ответ.</p><h3>Три личные подсказки</h3><p>50 на 50 убирает два неверных ответа. Зал показывает распределение голосов, друг предлагает вариант. Если зрителей нет, советы моделируются и могут быть ошибочными. Каждую подсказку можно потратить один раз за партию. За ответ без помощи — 100%, с одной подсказкой — 80%, с двумя — 60%, с тремя — 40%. На следующем вопросе цена снова полная. Финальные бонусы сохраняются.</p><h3>Финал</h3><p>К базе добавляются 4 000 за каждый верный ответ, 4 000 за каждый ответ в лучшей серии и 16 000 за каждый верный ответ на сложный вопрос. При равенстве очков место делится. Бонусы начисляются только за завершённую партию.</p><p><b>Машина времени.</b> Выберите три десятилетия голосованием. Дважды до финала можно удвоить очки за вопрос. В финале по два вопроса из каждой эпохи.</p><p>Ведущий создаёт комнату и делится шестизначным кодом. Каждый игрок входит со своего устройства.</p><h3>По очереди</h3><p>Ведущий выбирает игрока. Ошибка завершает попытку. На 10-м и 20-м вопросах сохраняется фактически набранная сумма. В режиме «По очереди» можно спросить уже проголосовавших зрителей.</p><h3>Все вместе</h3><p>У всех один вопрос. Верный ответ приносит разницу между ступенями. Ошибка даёт ноль за вопрос. До миллиона базовых очков.</p><p>Первый выбор окончательный. Ведущий раскрывает ответ вручную или запускает таймер на 30 секунд.</p>" +
      "<p>Отвечайте вместе с залом. Ваши подсказки видны игроку при запросе, остальные ответы открываются после раунда. Огонёк отмечает серию верных ответов до финального подсчёта.</p>" +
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
    if (host)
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
  if($("autoInfo"))$("autoInfo").hidden=!$("auto").checked;
  $("category").hidden = $("era").checked;
  $("eraInfo").hidden = !$("era").checked;
}
function create() {
  pop(
    "Новая комната",
    '<fieldset onchange="toggleEra()"><label class="option"><input type="radio" name="mode" id="auto" checked>Автоведущий · играют все</label><p id="autoInfo">Вы тоже отвечаете. Компьютер ведёт 30 вопросов, по 30 секунд на каждый. За идеальную игру с бонусами — миллион.</p><small>С человеком в роли ведущего</small><label class="option"><input type="radio" name="mode" id="classic">По очереди</label><label class="option"><input type="radio" name="mode">Все вместе</label><label class="option"><input id="era" name="mode" type="radio">Машина времени</label></fieldset><p hidden id="eraInfo">Голосуйте за три десятилетия. В каждом по восемь вопросов за 20 000 очков. Два удвоения на всю игру. В финале шесть вопросов по 80 000.</p><label id="category">Категория<select id="topic">' +
      cfg.topics.map((t) => "<option>" + t + "</option>").join("") +
      "</select></label>" +
      btn(
        "Создать комнату",
        "act('create',{auto:$('auto').checked,era:$('era').checked,classic:$('classic').checked,topic:$('topic').value})",
        "primary",
      ),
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
  const host = user.id === r.host,
    one = r.active === user.id,
    play = r.phase === "play",
    show = r.phase === "show",
    end = r.phase === "end",
    pick = ["lobby", "pick"].includes(r.phase),
    letter = "ABCD",
    others = r.players.filter((p) => p.id !== user.id);
  const person = (id) => esc(r.players.find((p) => p.id === id)?.name || "");
  let html =
    '<div class="row between bar"><b>' +
    (r.auto ? "Автоведущий" : r.era
      ? "Машина времени"
      : r.solo
        ? "Тренировка"
        : r.classic
          ? "По очереди"
          : "Все вместе") +
    " · " +
    r.topic +
    "</b>" +
    btn("Выйти", "home()", "plain") +
    "</div>";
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
        : r.auto ? "Пригласите друзей" : "Ждём ведущего") +
      "</h2>";
  if (pick && !host && r.phase === "lobby")
    html += btn(playerFace(r.players.find(p=>p.id===user.id))+"Аватар или своё фото", "wardrobe()","avatarBtn");
  if(pick && r.auto){
    const owner=r.players.find(p=>p.id===r.owner);
    html+= !owner?.online||r.owner===user.id ? btn(r.players.length>1?"Начать игру":"Играть одному",call("start"),"primary") : "<p>Запускает игру "+esc(owner.name)+"</p>";
    if(r.players.length<2)html+="<small>Для общего рейтинга нужны хотя бы два участника.</small>";
  }
  if(end || r.phase==="count"){
    html+=ceremony();
    if(end){
      if(!host)html+=btn("Разбор ответов","profile()");
      html+=btn("Рейтинг","rank()")+btn("На главную","stopSpeech();r=null;act('leave');home()","primary");
    }
    main.innerHTML='<section class="panel stack">'+html+'</section>';
    return;
  }
  if (r.era && !pick && !end) html += eraPanel(host);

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
              r.auto ? (1+Math.floor(i/10))*10000 : r.era
                ? i < cfg.eraRules.finalStart
                  ? cfg.eraRules.base
                  : cfg.eraRules.final
                : n,
            ) +
            '" class="' +
            (i === r.i ? "current" : i < r.i ? "passed" : "") +
            '"></i>',
        )
        .join("") +
      '</div><div class="row between tag"><span>' +
      (r.hard ? '<b class="hard">Сложный</b> ' : "") + r.cat +
      " · " +
      (r.i + 1) +
      " / " +
      cfg.levels.length +
      "</span><span>" +
      (r.active ? person(r.active) + " · " : "") +
      (can && r.rate ? "За ответ +" + fmt(r.rate.points) : "База +" + fmt(
        r.auto ? (1+Math.floor(r.i/10))*10000 : r.era
          ? r.i >= cfg.eraRules.finalStart ? cfg.eraRules.final : cfg.eraRules.base
          : cfg.levels[r.i] - (cfg.levels[r.i-1]||0))) +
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
              r.answer != null ||
              r.hidden.includes(i),
          ),
        )
        .join("") + "</div>";
    if(can)html+=lifelines(play);
    if (show && r.active && !r.solo)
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
    if (show && r.auto) html+="<small>"+(r.i===29?"Далее — подсчёт бонусов":"Скоро следующий вопрос")+"</small>";
    if (show)
      html +=
        "<h3>Верный ответ — " +
        letter[r.right] +
        ". " +
        r.options[r.right] +
        "</h3>";
    else if (r.left) html += "<h3>Пауза</h3>";
    else if (!host)
      html +=
        "<p>" +
        (can
          ? r.answer != null
            ? "Ответ принят"
            : "Выберите один вариант. Изменить ответ нельзя."
          : vote
            ? r.vote != null
              ? "Ваш совет передан"
              : r.help === user.id || r.help === "hall"
                ? "Посоветуйте ответ"
                : "Играйте с залом. Ваш выбор скрыт до раскрытия или подсказки."
            : "Вы в зале") +
        "</p>";
    if (host || (r.solo && show))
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

      .map(
        (p) =>
          '<div class="player row between"><span>' +
          playerFace(p) +
          (p.online ? "" : "○ ") +
          esc(p.name) +
          (p.id === user.id ? " (вы)" : "") +
          "</span><b>" +
          ((play || show) && p.answered
            ? (p.choice != null ? letter[p.choice] : "✓") + " · "
            : "") +
          ((end ? p.bestRun : p.streak) > 1
            ? "🔥 " + (end ? p.bestRun : p.streak) + " · "
            : "") +
          (p.score==null?"• • •":fmt(p.score)) +
          "</b>" +
          (host && pick && r.classic && !p.done
            ? btn("Выбрать", call("start", p.id), "", !p.online)
            : "") +
          "</div>",
      )
      .join("") +
    "</div>";

  if (host && pick && !r.classic)
    html += btn("Начать игру", call("start"), "primary", !r.players.length);
  if ((host && !pick && !end) || (host && r.phase === "pick"))
    html += btn(
      "Завершить игру",
      "if(confirm('Завершить игру?'))act('end')",
      "plain",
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
function tick() {
  if ($("time"))
    $("time").textContent =
      r.until || r.left
        ? Math.max(0, Math.ceil((r.left || r.until - Date.now()) / 1000)) + " с"
        : "";
}
setInterval(tick, 200);
