const app = require("express")(),
  http = require("http").createServer(app),
  io = new (require("socket.io").Server)(http, { maxHttpBufferSize: 4096, path: "/api/game", addTrailingSlash: false, serveClient: false, transports: ["websocket"] });
const { randomInt, randomUUID } = require("crypto"),
  env = process.env,
  db = new (require("node:sqlite").DatabaseSync)(env.DB || "/tmp/million.db");
db.exec(
  "CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE,name TEXT,best INTEGER DEFAULT 0,games INTEGER DEFAULT 0)",
);
const records = require("../records")(db);
const mail =
  env.SMTP_URL && require("nodemailer").createTransport(env.SMTP_URL);
const guests = !mail || env.GUESTS === "1",
  sessions = new Map(),
  rooms = new Map(),
  codes = new Map(),
  limits = new Map();
const bank = {};
const levels = [
  100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1500, 2000, 3000, 4000,
  6000, 8000, 12000, 16000, 24000, 32000, 48000, 64000, 96000, 125000, 180000,
  250000, 375000, 500000, 750000, 1000000,
];
const eraRules = { block: 8, finalStart: 24, base: 20000, final: 80000 };
let cat;
for (const line of ["questions.txt", "eras.txt"]
  .map((f) => require("fs").readFileSync(f, "utf8").trim())
  .join("\n")
  .trim()
  .split(/\r?\n/)) {
  if (line.startsWith("#")) bank[(cat = line.slice(1))] = [];
  else {
    let [q, ...a] = line.split("|");
    if (!q || a.length !== 4 || new Set(a).size !== 4) throw Error(q);
    bank[cat].push({ q, a, cat });
  }
}
const decades = Object.keys(bank).filter((t) => /^\d{4}-е$/.test(t));
const topics = [
  "Общие знания",
  ...Object.keys(bank).filter((t) => !decades.includes(t)),
];
for (const [topic, items] of Object.entries(bank)) {
  const minimum = decades.includes(topic)
    ? eraRules.block + 2
    : levels.length + 1;
  if (
    items.length < minimum ||
    new Set(items.map((x) => x.q)).size !== items.length
  )
    throw Error("Проверьте число и уникальность вопросов в теме " + topic);
}
app.disable("x-powered-by");
if (process.env.LOCAL_PREVIEW === "1") app.use(require("express").static("dist"));
app.get("/healthz", (_req, res) => {
  db.prepare("SELECT 1").get();
  res.json({ ok: true, questions: levels.length });
});
function ballot(r) {
  r.phase = "ballot";
  r.ballots = {};
  r.answers = {};
  r.votes = {};
  r.choices = decades.filter((t) => !r.route.includes(t));
  r.boosts = {};
}
function launch(r) {
  r.deck = [];
  r.seen = new Set();
  r.i = 0;
  r.route = [];
  r.used = [];
  ballot(r);
}
function choose(r) {
  let counts = r.choices.map(
    (t) => Object.values(r.ballots).filter((x) => x === t).length,
  );
  const winner = shuffle(
    r.choices.filter((_, i) => counts[i] === Math.max(...counts)),
  )[0];
  r.route.push(winner);
  r.deck.push(...shuffle(bank[winner]).slice(0, eraRules.block));
  if (r.route.length === 3)
    for (const t of r.route)
      r.deck.push(
        ...shuffle(bank[t].filter((x) => !r.deck.includes(x))).slice(0, 2),
      );
  ask(r);
}
function shuffle(list) {
  let a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    let j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function deal(r) {
  const pool = bank[r.topic]
    ? [bank[r.topic]]
    : topics.slice(1).map((t) => bank[t]);
  r.seen ??= new Set();
  const fresh = (a) =>
    shuffle(a).sort((x, y) => Number(r.seen.has(x)) - Number(r.seen.has(y)));
  r.deck = [0, 10, 20].flatMap((n) =>
    fresh(pool.flatMap((a) => a.slice(n, n === 20 ? undefined : n + 10))).slice(
      0,
      10,
    ),
  );
  r.spare = fresh(pool.flat().filter((x) => !r.deck.includes(x)))[0];
  r.i = 0;
  r.used = [];
  ask(r);
}
function ask(r) {
  r.seen.add(r.deck[r.i]);
  let { q, a, cat } = r.deck[r.i],
    options = shuffle(a);
  Object.assign(r, {
    boosts: {},
    q,
    cat,
    options,
    right: options.indexOf(a[0]),
    answers: {},
    votes: {},
    hidden: [],
    help: null,
    phase: "play",
    until: null,
    left: null,
  });
}
function reveal(r) {
  r.phase = "show";
  r.until = null;
  r.left = null;
  for (let p of r.players)
    if (!r.active || p.id === r.active) {
      const correct = r.answers[p.id] === r.right;
      (p.log ??= []).push({
        cat: r.cat,
        q: r.q,
        correct,
        chosen: r.options[r.answers[p.id]] ?? null,
        answer: r.options[r.right],
        boost: !!r.boosts[p.id],
        helps: r.active ? r.used.length - (p.helps || 0) : 0,
      });
      p.helps = r.used.length;
      p.streak = r.answers[p.id] === r.right ? (p.streak || 0) + 1 : 0;
      p.bestRun = Math.max(p.bestRun || 0, p.streak);
      if (r.answers[p.id] === r.right)
        p.score += r.era
          ? r.i >= eraRules.finalStart
            ? eraRules.final
            : eraRules.base * (r.boosts[p.id] ? 2 : 1)
          : r.active
            ? levels[r.i] - p.score
            : levels[r.i] - (levels[r.i - 1] || 0);
      else if (r.active)
        p.score = r.i >= 20 ? levels[19] : r.i >= 10 ? levels[9] : 0;
    }
}
function end(r, finished = true) {
  r.phase = "end";
  r.until = null;
  r.left = null;
  r.finished = finished;
}
function broadcast(r) {
  r.touch = Date.now();
  const {
    ballots = {},
    boosts = {},
    seen,
    deck,
    spare,
    right,
    answers = {},
    votes = {},
    touch, connections, uid, version, finished,
    ...pub
  } = r;
  for (let s of io.sockets.sockets.values())
    if (s.room?.uid === r.uid && s.room.version < r.version) {
      if(s.user.id!==r.host && !r.players.some(p=>p.id===s.user.id)){s.room=null;continue;}
      s.room.version=r.version;
      s.room.until=r.until;
      const id = s.user.id,
        host = id === r.host,
        open = r.phase === "show";
      s.emit("state", {
        ...pub,
        ballot: ballots[id],
        totals: r.choices?.map(
          (t) => Object.values(ballots).filter((x) => x === t).length,
        ),
        boosted: !!boosts[id],
        players: r.players.map(({ log, ...p }) => ({
          ...p,
          online: Object.values(connections).some(
            (t) => t.id===p.id && t.until>Date.now(),
          ),
          answered:
            r.phase === "ballot"
              ? p.id in ballots
              : p.id in answers || p.id in votes,
          choice: open
            ? (answers[p.id] ?? votes[p.id])
            : host
              ? answers[p.id]
              : undefined,
        })),
        right: host || open ? right : undefined,
        answer: answers[id],
        vote: votes[id],
        counts: [0, 1, 2, 3].map(
          (i) =>
            (open || r.help === "hall"
              ? Object.values(votes)
              : r.help
                ? [votes[r.help]]
                : []
            ).filter((v) => v === i).length,
        ),
      });
    }
}
// Shared rooms for the Vercel deployment. Keep REST credentials server-side.
const [url, token] = [
  [env.ASTRORBITA_KV_REST_API_URL, env.ASTRORBITA_KV_REST_API_TOKEN],
  [env.KV_REST_API_URL, env.KV_REST_API_TOKEN],
  [env.UPSTASH_REDIS_REST_URL, env.UPSTASH_REDIS_REST_TOKEN],
].find(([endpoint, secret]) => endpoint && secret) || [];
const shared = Boolean(url && token);
const ns = 'million:v2:' + (env.VERCEL_ENV || 'local') + ':';
const keyOf = code => ns + 'room:' + code;
const sessionKey = key => ns + 'user:' + require("node:crypto").createHash('sha256').update(key).digest('hex');
const storeError = 'Нет связи с хранилищем комнат. Проверьте подключение Redis и повторите попытку.';
async function redis(...args) {
  const res = await fetch(url, {
    method:'POST', headers: { Authorization:'Bearer '+token, 'Content-Type':'application/json' },
    body:JSON.stringify(args), signal:AbortSignal.timeout(4500), redirect:'error'
  });
  if (!res.ok) throw Error('Redis HTTP '+res.status);
  const data = await res.json();
  if (data.error || !Object.hasOwn(data,'result')) throw Error('Redis command failed');
  return data.result;
}
// Use canonical questions so deck.includes() and seen.has() survive a round trip.
const allQuestions = Object.values(bank).flat();
const refs = new Map(allQuestions.map((q,i)=>[q,i]));
function encode(r) {
  const {seen,deck,spare,...rest} = r;
  return JSON.stringify({...rest,seen:seen && [...seen].map(q=>refs.get(q)),
    deck:deck?.map(q=>refs.get(q)),spare:refs.get(spare)});
}
function decode(raw) {
  const r = JSON.parse(raw);
  if(r.seen) r.seen = new Set(r.seen.map(i=>allQuestions[i]));
  if(r.deck) r.deck = r.deck.map(i=>allQuestions[i]);
  if(r.spare != null) r.spare = allQuestions[r.spare];
  return r;
}
// One atomic compare-and-set per action. Poll only the revision, not the deck.
const CAS = `
local v = redis.call('HGET',KEYS[1],'v') or '0'
if v ~= ARGV[1] then return 0 end
redis.call('HSET',KEYS[1],'v',ARGV[2],'data',ARGV[3])
redis.call('EXPIRE',KEYS[1],86400)
return 1`;
async function readRoom(code) {
  const value=shared ? await redis('HGET',keyOf(code),'data') : rooms.get(code);
  return value ? decode(value) : null;
}
async function commit(r) {
  const old = r.version || 0;
  r.version = old+1;
  r.touch = Date.now();
  const data = encode(r);
  if(shared) return await redis('EVAL',CAS,1,keyOf(r.code),String(old),String(r.version),data)===1;
  if ((JSON.parse(rooms.get(r.code)||'{}').version||0)!==old) return false;
  rooms.set(r.code,data);
  return true;
}
function deliver(r) {
  broadcast(r);
}
async function change(s,act,v) {
  if(!s.user) return;
  if(!shared && act==='create' && v?.solo!==true) return s.emit('warn','Подключите Upstash Redis к проекту Vercel и выполните Redeploy.');
  const code = act==='join' ? String(v).trim() : s.room?.code;
  if(act!=='create' && !/^\d{6}$/.test(code||'')) return;
  const original = s.room;
  for(let i=0;i<16;i++) {
    const room = act==='create' ? null : await readRoom(code);
    if(act!=='create' && !room) {
      if(act==='disconnect') return;
      return s.emit('warn',shared ? 'Комната не найдена. Проверьте код или создайте новую комнату.' : 'Для сетевой игры подключите Upstash Redis и выполните Redeploy.');
    }
    if(room && act!=='join' && (room.uid!==original.uid ||
      (room.host!==s.user.id && !room.players.some(p=>p.id===s.user.id)))) return;
    const oldPhase=room?.phase;
    const r = applyAction(s,act,v,room);
    if(!r) return;
    r.uid ??= randomUUID();
    r.connections ??= {};
    for(const [k,c] of Object.entries(r.connections)) if(c.until<Date.now()) delete r.connections[k];
    const leaving = act==='leave'||act==='disconnect';
    if(leaving) delete r.connections[s.id];
    else if(s.connected) r.connections[s.id]={id:s.user.id,until:Date.now()+100000};
    if(await commit(r)) {
      if(!leaving && s.connected) {
        s.room={code:r.code,uid:r.uid,version:0};
        s.pulse=Date.now();
      } else s.room=null;
      if(r.finished!==undefined && oldPhase!=="end") {
        try { records.save(r,r.finished); } catch { console.error('Result save failed'); }
      }
      deliver(r);
      return;
    }
    await new Promise(resolve=>setTimeout(resolve,randomInt(10,65)));
  }
  s.emit('warn','Комната занята. Повторите действие.');
}
function enqueue(s,act,v) {
  s.chain=(s.chain||Promise.resolve()).then(()=>change(s,act,v)).catch(()=>s.emit('warn',storeError));
}
let checking=false;
setInterval(async()=>{
  if(checking) return;
  checking=true;
  try {
    const now=Date.now();
    for(const [k,v] of codes) if(v.until<now) codes.delete(k);
    for(const [k,v] of rooms) if(now-JSON.parse(v).touch>86400000) rooms.delete(k);
    const active = new Map();
    for(const s of io.sockets.sockets.values()) if(s.room){
      if(!active.has(s.room.code)) active.set(s.room.code,s);
      if(now-s.pulse>45000){s.pulse=now;enqueue(s,'pulse');}
    }
    await Promise.all([...active].map(async ([code,s])=>{
      const current=s.room;
      const version=shared ? await redis('HGET',keyOf(code),'v') : JSON.parse(rooms.get(code)||'{}').version;
      if(s.room!==current) return;
      if(version && +version>current.version) {
        const r=await readRoom(code);
        if(r) deliver(r);
      }
      if(s.room?.until && Date.now()>=s.room.until) enqueue(s,'expire');
      s.syncError=false;
    }));
  } catch {
    for(const s of io.sockets.sockets.values()) if(s.room&&!s.syncError){s.syncError=true;s.emit('warn',storeError);}
  } finally { checking=false; }
},800).unref();
function applyAction(s,act,v,r) {
    const fail=m=>{s.emit("warn",m);};
    const {id,name}=s.user;
    if(r?.until && Date.now()>=r.until) {
      reveal(r);
      if(!["join","leave","disconnect"].includes(act)) return r;
    }
    if(act==="expire") return;
    if(act==="pulse" || act==="disconnect") return r;
    if (act === "create" && topics.includes(v?.topic)) {
      let code;
      do {
        code = String(randomInt(100000, 1000000));
      } while (rooms.has(code));
      r = {
        code,
        host: id,
        leader: name,
        classic: !!v.classic,
        topic: v.topic,
        phase: "lobby",
        players: [],
      };
      if (v.era === true) {
        r.classic = false;
        r.era = true;
        r.topic = "Десятилетия";
      }
      if (v.solo === true) {
        r.solo = true;
        r.host = null;
        r.leader = "Автоведущий";
        if (!r.era) {
          r.classic = true;
          r.active = id;
        }
        r.players = [
          {
            id,
            name,
            score: 0,
            avatar:
              Number.isInteger(v.avatar) && v.avatar > 0 && v.avatar <= 11
                ? v.avatar
                : 2,
          },
        ];
        if (r.era) launch(r);
        else deal(r);
      }

    } else if (act === "join") {

      if (!r) return fail("Комната не найдена");
      if (r.host !== id && !r.players.some((p) => p.id === id)) {
        if (r.phase !== "lobby" || r.players.length >= 10)
          return fail("Игра началась или нет мест");
        r.players.push({
          id,
          name,
          score: 0,
          avatar: Array.from({ length: 11 }, (_, i) => i + 1).find(
            (n) => !r.players.some((p) => p.avatar === n),
          ),
        });
      }
    } else if (!r) return;
    else if (act === "leave") {
      if (r.phase === "lobby" && r.host !== id)
        r.players = r.players.filter((p) => p.id !== id);
      return r;
    } else {

      let host = id === r.host,
        playing = r.phase === "play",
        active = !host && (!r.active || r.active === id);
      if (
        act === "avatar" &&
        Number.isInteger(v) &&
        v >= 1 &&
        v <= 11 &&
        r.phase === "lobby" &&
        !host
      ) {
        if (r.players.some((p) => p.avatar === v))
          return fail("Персонаж занят");
        r.players.find((p) => p.id === id).avatar = v;
      } else if (
        host &&
        act === "end" &&
        ["play", "show", "pick", "ballot"].includes(r.phase)
      )
        end(r, false);
      else if (
        r.phase === "ballot" &&
        act === "decade" &&
        !host &&
        r.choices.includes(v)
      ) {
        r.ballots[id] = v;
        if (r.solo) choose(r);
      } else if (
        r.phase === "ballot" &&
        host &&
        act === "launch" &&
        Object.keys(r.ballots).length
      )
        choose(r);
      else if (
        host &&
        act === "start" &&
        ["lobby", "pick"].includes(r.phase) &&
        r.players.length
      ) {
        if (r.classic) {
          if (!r.players.some((p) => p.id === v && !p.done)) return;
          r.active = v;
        }
        if (r.era) launch(r);
        else deal(r);
      } else if ((host || r.solo) && act === "next" && r.phase === "show") {
        if (
          r.active &&
          (r.answers[r.active] !== r.right || r.i === levels.length - 1)
        ) {
          r.players.find((p) => p.id === r.active).done = true;
          if (r.players.every((p) => p.done)) end(r);
          else r.phase = "pick";
        } else if (++r.i === levels.length) end(r);
        else if (
          r.era &&
          r.i < eraRules.finalStart &&
          r.i % eraRules.block === 0
        )
          ballot(r);
        else ask(r);
      } else if (!playing) return;
      else if (host && act === "timer") {
        if (r.until) {
          r.left = Math.max(1, r.until - Date.now());
          r.until = null;
        } else {
          r.until = Date.now() + (r.left || 30000);
          r.left = null;
        }
      } else if (r.left) return;
      else if (
        r.era &&
        !host &&
        act === "boost" &&
        r.i < eraRules.finalStart &&
        !(id in r.answers) &&
        !r.boosts[id]
      ) {
        const player = r.players.find((p) => p.id === id);
        if (player.boostCount >= 2) return;
        player.boostCount = (player.boostCount || 0) + 1;
        r.boosts[id] = true;
      } else if (host && act === "show") reveal(r);
      else if (
        act === "answer" &&
        !host &&
        Number.isInteger(v) &&
        v >= 0 &&
        v < 4 &&
        !r.hidden.includes(v)
      ) {
        if (active && !(id in r.answers)) {
          r.answers[id] = v;
          if (r.solo) reveal(r);
        } else if (!active) r.votes[id] = v;
        else return;
      } else if (
        act === "help" &&
        id === r.active &&
        !(id in r.answers) &&
        !r.used.includes(v)
      ) {
        if (r.solo && v === "hall") {
          r.help = v;
          for (let i = 0; i < 30; i++)
            r.votes[i] =
              randomInt(100) < 65 - Math.round((r.i * 42) / (levels.length - 1))
                ? r.right
                : shuffle([0, 1, 2, 3].filter((x) => !r.hidden.includes(x)))[0];
        } else if (v === "half")
          r.hidden = shuffle([0, 1, 2, 3].filter((i) => i !== r.right)).slice(
            0,
            2,
          );
        else if (v === "swap") {
          r.deck[r.i] = r.spare;
          let { until } = r;
          ask(r);
          r.until = until;
        } else if (v === "hall" && r.players.length > 1) {
          r.help = v;
        } else if (
          !r.used.includes("friend") &&
          r.players.some((p) => p.id === v && v !== id)
        ) {
          r.help = v;
          v = "friend";
        } else return;
        r.used.push(v);
      } else return;
    }
    return r;
}
io.on("connection", async (s) => {
  const fail = (m) => s.emit("warn", m);
  async function login(user, key = randomUUID()) {
    if(s.loggingIn || s.user) return;
    s.loggingIn=true;
    try {
      if(shared) await redis("SET",sessionKey(key),JSON.stringify(user),"EX",user.guest?2592000:86400);
    } catch { return fail(storeError); } finally {s.loggingIn=false;}
    s.user = user;
    if(!shared) sessions.set(key, user);
    if (!shared && user.guest) records.remember(key, user);
    s.emit("user", { ...user, key });
  }
  async function restore(key) {
    if(typeof key!=="string" || key.length!==36) return;
    if(!shared) return sessions.get(key) || (guests && records.resume(key));
    const u=JSON.parse(await redis("GET",sessionKey(key)));
    if(u && (u.guest?guests:mail)) return u;
  }
  let saved;
  try { saved=await restore(s.handshake.auth.key); }
  catch { s.emit("warn",storeError); return; }
  s.emit("config", {
    topics,
    levels,
    eraRules,
    mail: !!mail,
    guests,
    resume: !!saved,
  });

  if (saved) await login(saved, s.handshake.auth.key);
  s.on("resumeGuest", async (key) => {
    if (s.user || !guests) return;
    let u;
    try {u=await restore(key);} catch {return fail(storeError);}
    if (u?.guest) login(u, key);
    else fail("Профиль не найден");
  });
  s.on("auth", async (data) => {
    if (s.user || !data) return;
    const name = String(data.name || "")
        .trim()
        .slice(0, 18),
      email = String(data.email || "")
        .trim()
        .toLowerCase();
    if (!name) return fail("Введите имя");
    if (guests && data.guest)
      return login({ name, id: randomUUID(), guest: true });
    if (!mail || !/^\S+@[^@\s]+\.\w+$/.test(email) || email.length > 200)
      return fail("Проверьте почту");
    const c = codes.get(email),
      now = Date.now();
    if (data.pin) {
      if (!c || c.until < now || ++c.tries > 5 || c.pin !== data.pin)
        return fail("Код неверный или устарел");
      codes.delete(email);
      db.prepare(
        "INSERT OR IGNORE INTO users(id,email,name) VALUES(?,?,?)",
      ).run(randomUUID(), email, name);
      return login(
        db.prepare("SELECT id,name FROM users WHERE email=?").get(email),
      );
    }
    const ip = s.handshake.address,
      lim = limits.get(ip) || [];
    const recent = lim.filter((t) => now - t < 600000);
    if (recent.length >= 20 || (c && now < c.until - 540000))
      return fail("Попробуйте позже");
    limits.set(ip, [...recent, now]);
    const pin = String(randomInt(100000, 1000000));
    codes.set(email, { pin, until: now + 600000, tries: 0 });
    try {
      await mail.sendMail({
        from: env.MAIL_FROM,
        to: { address: email },
        subject: "Путь к миллиону",
        text: "Код входа на 10 минут — " + pin,
      });
      s.emit("sent");
    } catch {
      codes.delete(email);
      fail("Не удалось отправить письмо");
    }
  });
  s.on("rank", (avatar = 0) => {
    if (s.user) {
      const list = records.ranking(s.user.id, avatar);
      if (list) s.emit("rank", list);
    }
  });
  s.on("profile", () => {
    if (s.user) s.emit("profile", records.profile(s.user.id));
  });
  s.on("act",(act,v)=>{
    if(["expire","disconnect","pulse"].includes(act)) return;
    enqueue(s,act,v);
  });
  s.on("disconnect",()=>enqueue(s,"disconnect"));
});
module.exports = http;
