// Generates Vercel-only output without editing the source files used on a VPS.
const fs=require("node:fs");
const copy=(from,to)=>fs.cpSync(from,"dist/"+to,{recursive:true,force:true});
if(!fs.existsSync("web/index.html"))throw Error("Missing web/index.html");
copy("web",".");
copy("node_modules/socket.io/client-dist/socket.io.js","socket.io/socket.io.js");
copy("node_modules/three/build","three");
copy("node_modules/three/examples/jsm","addons");
copy("node_modules/lucide-static/icons","icons");
copy("node_modules/@fontsource/montserrat/files","fonts");
if(fs.existsSync("node_modules/gsap/dist/gsap.min.js"))copy("node_modules/gsap/dist/gsap.min.js","gsap.js");
let client=fs.readFileSync("web/app.js","utf8");
if(!client.includes('path: "/api/game"')){
  if(!/socket\s*=\s*io\(\{/.test(client)) throw Error("Check socket initialization in web/app.js");
  client=client.replace(/socket\s*=\s*io\(\{/, 'socket = io({ path: "/api/game", transports: ["websocket"], addTrailingSlash: false,');
}
fs.writeFileSync("dist/app.js",client);
let src=fs.readFileSync("server.js","utf8");
const end=src.indexOf("http.listen(");
if(end<0 || !src.includes("Server)(http, {") || !src.includes('env.DB || "scores.db"'))throw Error("Unsupported server.js version");
src=src.slice(0,end)
.replace("Server)(http, {",'Server)(http, { path: "/api/game", addTrailingSlash:false, transports:["websocket"], serveClient:false,')
.replace('env.DB || "scores.db"','"/tmp/astrorbita.db"')
.replace('db.exec(',`app.use((req,res,next)=>{
  const u=new URL(req.url,"http://localhost");
  const view=u.searchParams.get("view");
  if(view==="health")req.url="/healthz";
  if(view==="portrait")req.url="/portrait/"+encodeURIComponent(u.searchParams.get("person")||"");
  if(view==="qr")req.url="/join-qr"+u.search;
  next();
});
db.exec(`);
fs.writeFileSync("vercel-server.cjs",src+"\nmodule.exports=http;http.site=app;\n");
for(const file of ["index.html","style.css","stage.png","actors.png","app.js","studio.js","socket.io/socket.io.js"]){
  if(!fs.statSync("dist/"+file).size)throw Error("Empty: "+file);
}
console.log("Astrorbita: dist/index.html, scripts and stage ready");
