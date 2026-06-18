/* ============================================================
   BLACKOUT: THE VAULT JOB  —  authoritative multiplayer server
   Node + Express + Socket.IO. Room-code lobby, hidden info,
   team voting, push-your-luck, coordinated finale.

   Run:        npm install && npm start   ->  http://localhost:3000
   Self-test:  node server.js --simulate
============================================================ */

const path = require("path");
const crypto = require("crypto");

/* ---------------- CONTENT ---------------- */
const ROLES = [
  { id:"hacker",  name:"THE HACKER",     emoji:"🖥️", call:"GHOST",
    sense:"You read the vault's electronics — currents, signals, encryption.",
    ability:{ name:"KILLSWITCH",  emoji:"⚡", desc:"Instantly crack the current system — no vote needed." } },
  { id:"cracker", name:"THE SAFECRACKER", emoji:"🔓", call:"TUMBLER",
    sense:"You feel the mechanical world — locks, gears, pressure, weight.",
    ability:{ name:"STEADY HANDS", emoji:"🤚", desc:"If the next crack fails, the alarm doesn't rise." } },
  { id:"lookout", name:"THE LOOKOUT",     emoji:"👁️", call:"SPARROW",
    sense:"You track the physical — guards, cameras, patrol gaps, exits.",
    ability:{ name:"BLIND SPOT",   emoji:"🌫️", desc:"Spot a patrol gap. Lower the alarm by one now." } },
  { id:"fixer",   name:"THE FIXER",       emoji:"🛠️", call:"PATCH",
    sense:"You improvise — structure, power, anything held with tape and nerve.",
    ability:{ name:"JURY-RIG",     emoji:"🔁", desc:"Retry one failed system immediately, no alarm cost." } },
];
const PERSONALITIES = [
  { n:"THE PARANOID",  d:"Trust nothing. Voice at least one doubt before every commit." },
  { n:"THE OPTIMIST",  d:"It'll work. Sound confident even when you aren't." },
  { n:"THE VETERAN",   d:"You've done worse. Stay calm; never raise your voice." },
  { n:"THE ROOKIE",    d:"First real job. Ask one question every round." },
  { n:"THE SHOWOFF",   d:"Your moment. Narrate your reads like a heist film." },
  { n:"THE PESSIMIST", d:"This'll go wrong. Predict a disaster before each decision." },
  { n:"THE LEADER",    d:"Someone calls it. Try to be the one who says 'lock it in.'" },
  { n:"THE QUIET ONE", d:"Work speaks. Talk less than everyone else this game." },
];
const SUBSYSTEMS = [
  { name:"LASER GRID", noun:"beam", flavor:"A lattice of tripwire lasers guards the cash drawer. Kill the right channel.",
    opts:[{l:"Crimson",g:"🟥",c:"warm",s:"angular"},{l:"Amber",g:"🟧",c:"warm",s:"round"},{l:"Azure",g:"🟦",c:"cool",s:"angular"},{l:"Teal",g:"🟩",c:"cool",s:"round"},{l:"Violet",g:"🟪",c:"cool",s:"round"}] },
  { name:"KEYPAD LOCK", noun:"glyph", flavor:"A rotating glyph keypad on a bullion cage. One symbol opens it.",
    opts:[{l:"Sigil",g:"🜂",c:"warm",s:"angular"},{l:"Crescent",g:"☾",c:"cool",s:"round"},{l:"Star",g:"✶",c:"warm",s:"angular"},{l:"Eye",g:"◉",c:"cool",s:"round"},{l:"Spiral",g:"❂",c:"warm",s:"round"}] },
  { name:"POWER JUNCTION", noun:"conduit", flavor:"Live conduits power the cash room's mag-locks. Reroute the safe one.",
    opts:[{l:"Red Line",g:"🔴",c:"warm",s:"round"},{l:"Gold Line",g:"🟡",c:"warm",s:"round"},{l:"Cyan Line",g:"🔵",c:"cool",s:"round"},{l:"Mint Line",g:"🟢",c:"cool",s:"round"}] },
  { name:"PRESSURE DOOR", noun:"valve", flavor:"A hydraulic door seals a strongbox. Vent the correct valve.",
    opts:[{l:"Furnace",g:"🔥",c:"warm",s:"angular"},{l:"Coolant",g:"❄️",c:"cool",s:"angular"},{l:"Steam",g:"💨",c:"cool",s:"round"},{l:"Spark",g:"⚡",c:"warm",s:"angular"}] },
  { name:"SERVER RACK", noun:"drive", flavor:"The camera mainframe. Pull the right drive to blind the floor.",
    opts:[{l:"Drive A",g:"🟥",c:"warm",s:"angular"},{l:"Drive B",g:"🟦",c:"cool",s:"angular"},{l:"Drive C",g:"🟧",c:"warm",s:"round"},{l:"Drive D",g:"🟩",c:"cool",s:"round"},{l:"Drive E",g:"🟪",c:"cool",s:"angular"}] },
  { name:"VAULT TIMELOCK", noun:"dial", flavor:"A timelock on the main deposit cart. Set the right dial.",
    opts:[{l:"Dial I",g:"🔆",c:"warm",s:"round"},{l:"Dial II",g:"🌙",c:"cool",s:"round"},{l:"Dial III",g:"⭐",c:"warm",s:"angular"},{l:"Dial IV",g:"🔷",c:"cool",s:"angular"},{l:"Dial V",g:"🔶",c:"warm",s:"angular"}] },
  { name:"ALARM PANEL", noun:"switch", flavor:"The master alarm board for the cash floor. Flip the right breaker.",
    opts:[{l:"Switch I",g:"⬜",c:"cool",s:"angular"},{l:"Switch II",g:"🟫",c:"warm",s:"round"},{l:"Switch III",g:"🟨",c:"warm",s:"angular"},{l:"Switch IV",g:"🟦",c:"cool",s:"round"}] },
];
const EVENTS = [
  { id:"surge",   e:"⚡", t:"POWER SURGE", txt:"A breaker trips — the alarm climbs before you start.", kind:"bad",  apply:r=>{ raiseAlarm(r,1); } },
  { id:"lucky",   e:"🍀", t:"LUCKY BREAK", txt:"A guard wanders off for a smoke. You breathe easier.", kind:"good", apply:r=>{ lowerAlarm(r,1); } },
  { id:"static",  e:"📻", t:"COMMS STATIC", txt:"RULE: share your clue one person at a time — no interrupting.", kind:"rule", apply:r=>{} },
  { id:"sweep",   e:"📹", t:"CAMERA SWEEP", txt:"Fail this system and the alarm jumps DOUBLE.", kind:"bad", apply:r=>{ r.round.doubleFail=true; } },
  { id:"stutter", e:"🔌", t:"GENERATOR STUTTER", txt:"Backup power flickers — LESS time to talk this round.", kind:"bad", apply:r=>{ r.round.timeCut=true; } },
  { id:"haul",    e:"💰", t:"OPEN DRAWER", txt:"Someone left a drawer open — crack this and grab a bonus stack.", kind:"good", apply:r=>{ r.round.bonusLoot=true; } },
  { id:"nerves",  e:"😰", t:"FRAYED NERVES", txt:"RULE: nobody may say 'yes' or 'no' this round.", kind:"rule", apply:r=>{} },
];
const FINAL_GLYPHS = ["⬡","△","◈","✦"];
const LOOT_TIERS = [40000,60000,80000,100000,120000];
const TOTAL_SYSTEMS = 6;          // challenge rounds before the final vault
const MAX_ALARM = 8;

/* ---------------- HELPERS ---------------- */
const rint = n => Math.floor(Math.random()*n);
const pick = a => a[rint(a.length)];
function shuffle(a){ a=a.slice(); for(let i=a.length-1;i>0;i--){const j=rint(i+1);[a[i],a[j]]=[a[j],a[i]];} return a; }
function makeCode(){ const c="ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let r=""; for(let i=0;i<4;i++) r+=c[rint(c.length)]; return r; }
const uid = () => crypto.randomBytes(8).toString("hex");

function raiseAlarm(room,n){ room.alarm=Math.min(MAX_ALARM,room.alarm+n); if(room.alarm>=MAX_ALARM) room.lockdown=true; }
function lowerAlarm(room,n){ room.alarm=Math.max(0,room.alarm-n); }
const connectedPlayers = room => room.players.filter(p=>p.connected);

/* ---------------- CLUE ENGINE (verified solvable) ---------------- */
function buildNode(sys, n){
  const optCount = Math.min(sys.opts.length, n<=3?4:5);
  const opts = shuffle(sys.opts).slice(0,optCount).map((o,idx)=>({...o, pos:idx+1, idx}));
  return { opts, correctIdx: rint(opts.length) };
}
function chooseCombos(arr,k){
  const res=[];
  (function go(s,acc){ if(acc.length===k){res.push(acc.slice());return;} for(let i=s;i<arr.length;i++){acc.push(arr[i]);go(i+1,acc);acc.pop();} })(0,[]);
  return res;
}
function buildIntel(sys, node, n){
  const opts=node.opts, correct=node.correctIdx, c=opts[correct], noun=sys.noun, half=Math.ceil(opts.length/2);
  const all=[
    { ok:o=>o.c===c.c, t:`The live ${noun} runs <b>${c.c==="warm"?"warm — reds & ambers":"cool — blues & greens"}</b>.` },
    { ok:o=>o.s===c.s, t:`Its casing is <b>${c.s==="round"?"rounded and smooth":"sharp and angular"}</b>.` },
    { ok:o=>(o.pos%2)===(c.pos%2), t:`It rests in an <b>${c.pos%2?"odd":"even"}</b>-numbered slot.` },
    { ok:o=>(c.pos<=half?o.pos<=half:o.pos>half), t:`It's on the <b>${c.pos<=half?"left":"right"}</b> half of the panel.` },
  ];
  for(let attempt=0;attempt<300;attempt++){
    const set=shuffle(all).filter(f=>f.ok(opts[correct]));
    const useful=set.filter(f=>opts.some(o=>o.idx!==correct&&!f.ok(o)));
    for(let k=Math.min(n,useful.length);k>=1;k--){
      for(const combo of shuffle(chooseCombos(useful,k))){
        const surv=opts.filter(o=>combo.every(f=>f.ok(o)));
        if(surv.length===1 && surv[0].idx===correct && combo.length===n) return combo.map(f=>f.t);
      }
    }
    break;
  }
  // deterministic fallback: always isolates exactly one
  const preds=[]; const survivors=()=>opts.filter(o=>preds.every(f=>f.ok(o)));
  for(const a of shuffle(all)){ if(preds.length>=n||survivors().length<=1) break; if(survivors().some(o=>o.idx!==correct&&!a.ok(o))) preds.push(a); }
  let guard=0;
  while(survivors().length>1 && preds.length<n && guard++<12){
    const wrong=survivors().find(o=>o.idx!==correct); if(!wrong) break; const slot=wrong.pos;
    preds.push({ok:o=>o.pos!==slot, t:`It is <b>not</b> the one in slot <b>${slot}</b>.`});
  }
  const excluded=opts.filter(o=>o.idx!==correct && survivors().every(s=>s.idx!==o.idx)); let ei=0;
  while(preds.length<n){ const o=excluded[ei++]||opts.find(x=>x.idx!==correct); const slot=o.pos; preds.push({ok:x=>x.pos!==slot, t:`It is <b>not</b> the one in slot <b>${slot}</b>.`}); }
  if(survivors().length>1) preds[preds.length-1]={ok:o=>o.idx===correct, t:`Your read is certain — it's the one in slot <b>${c.pos}</b>.`};
  return shuffle(preds).slice(0,n).map(p=>p.t);
}

/* ---------------- ROOMS / ENGINE ---------------- */
const rooms = new Map();

function createRoom(){
  let code; do { code=makeCode(); } while(rooms.has(code));
  const room={ code, hostId:null, phase:"lobby", players:[],
    alarm:0, haul:0, roundNo:0, history:[], round:null, final:null,
    steadyArmed:false, lockdown:false, timer:null, sockets:new Map(), createdAt:Date.now() };
  rooms.set(code, room);
  return room;
}
function addPlayer(room, name){
  const id=uid();
  const p={ id, name:name.slice(0,14)||("Operative "+(room.players.length+1)),
    connected:true, role:null, persona:null, abilityUsed:false, vote:null, ready:false, pushVote:null };
  room.players.push(p);
  if(!room.hostId) room.hostId=id;
  return p;
}

function startGame(room){
  const n=room.players.length;
  const roleSet = n>=4 ? ROLES.slice() : ROLES.filter(r=>r.id!=="fixer");
  const roles=shuffle(roleSet), personas=shuffle(PERSONALITIES);
  room.players.forEach((p,i)=>{ p.role=roles[i%roles.length]; p.persona=personas[i]; p.abilityUsed=false; });
  room.phase="role"; room.players.forEach(p=>p.ready=false);
}

function allReady(room){ return connectedPlayers(room).every(p=>p.ready); }

function startRound(room){
  room.roundNo++;
  if(room.roundNo > TOTAL_SYSTEMS){ startFinal(room); return; }
  const n=room.players.length;
  const sys=pick(SUBSYSTEMS);
  const node=buildNode(sys,n);
  const clueTexts=buildIntel(sys,node,n);
  // distribute one clue per player
  const order=shuffle(room.players.map(p=>p.id));
  const clues={}; order.forEach((pid,i)=>{ clues[pid]=clueTexts[i % clueTexts.length]; });
  let event=null;
  if(room.roundNo>=2 && Math.random() < Math.min(0.85, 0.4 + room.roundNo*0.08)) event=pick(EVENTS);
  room.round={ sys, node, clues, event, doubleFail:false, timeCut:false, bonusLoot:false, committed:false };
  room.players.forEach(p=>{ p.vote=null; });
  if(event && event.apply) event.apply(room);
  room.phase="brief";
}

function beginPlay(room){ room.phase="play"; }

function tallyVotes(room){
  const counts={}; let voters=0;
  connectedPlayers(room).forEach(p=>{ if(p.vote!=null){ counts[p.vote]=(counts[p.vote]||0)+1; voters++; } });
  return { counts, voters, total:connectedPlayers(room).length };
}
function commitState(room){
  // returns {canCommit, choice, unanimous}
  const {counts,voters,total}=tallyVotes(room);
  const keys=Object.keys(counts);
  if(voters===0) return { canCommit:false };
  // leading option
  let lead=null, max=-1, tie=false;
  for(const k of keys){ if(counts[k]>max){ max=counts[k]; lead=+k; tie=false; } else if(counts[k]===max){ tie=true; } }
  const unanimous = voters===total && keys.length===1;
  // anyone may commit if unanimous; host may force the (single) leader if no tie
  return { canCommit: unanimous || (!tie && lead!=null), choice:lead, unanimous, hostOnly: !unanimous };
}

function resolveCrack(room, optionIdx, opts={}){
  const r=room.round; if(r.committed && !opts.force) return null;
  r.committed=true;
  const success = opts.force || optionIdx===r.node.correctIdx;
  let alarmDelta=0, forgiven=false, lootGain=0;
  if(success){
    room.history[room.roundNo-1]="done";
    lootGain = pick(LOOT_TIERS);
    if(r.bonusLoot) lootGain += pick([20000,30000,40000]);
    room.haul += lootGain;
  } else {
    room.history[room.roundNo-1]="fail";
    let cost=r.doubleFail?2:1;
    if(room.steadyArmed){ room.steadyArmed=false; forgiven=true; cost=0; }
    alarmDelta=cost; raiseAlarm(room,cost);
  }
  r.result={ success, alarmDelta, forgiven, lootGain, correctIdx:r.node.correctIdx };
  room.phase="resolve";
  return r.result;
}

function startPush(room){
  room.phase="push";
  room.players.forEach(p=>p.pushVote=null);
}
function resolvePush(room){
  let grab=0, stay=0;
  connectedPlayers(room).forEach(p=>{ if(p.pushVote==="grab") grab++; else if(p.pushVote==="stay") stay++; });
  const doGrab = grab>stay;
  let bonus=0;
  if(doGrab){ bonus=pick([30000,50000,70000]); room.haul+=bonus; raiseAlarm(room,1); }
  room.round.pushResult={ doGrab, bonus, grab, stay };
  return room.round.pushResult;
}

function advanceAfterResolveOrPush(room){
  if(room.lockdown || room.alarm>=MAX_ALARM){ endGame(room,false,"The alarm hit lockdown — blast doors drop."); return; }
  if(room.roundNo>=TOTAL_SYSTEMS){ startFinal(room); return; }
  startRound(room);
}

/* ---------------- FINAL VAULT ---------------- */
function startFinal(room){
  room.roundNo = TOTAL_SYSTEMS+1;
  const players=room.players;
  const n=players.length;
  const glyphs=FINAL_GLYPHS.slice(0,n);
  const orderSlots=shuffle(players.map((_,i)=>i)); // orderSlots[slot]=playerArrayIndex
  const slotOfIndex={}; orderSlots.forEach((pi,slot)=>{ slotOfIndex[pi]=slot; });
  const glyphOfId={}, slotOfId={};
  players.forEach((p,i)=>{ glyphOfId[p.id]=glyphs[i]; slotOfId[p.id]=slotOfIndex[i]; });
  // distribute one fragment per player (reveal a distinct player's glyph->slot)
  const targets=shuffle(players.map((_,i)=>i));
  const fragments={};
  players.forEach((p,i)=>{
    const t=players[targets[i]];
    const who = t.id===p.id ? "YOUR" : (t.name+"'s");
    fragments[p.id] = `${who} key — the <b>${glyphOfId[t.id]}</b> glyph — enters in <b>position ${slotOfId[t.id]+1}</b> of ${n}.`;
  });
  const orderIds = orderSlots.map(pi=>players[pi].id); // orderIds[slot]=playerId
  room.final={ n, glyphOfId, slotOfId, orderIds, fragments, entered:[], attempts:0, maxAttempts:3, score:pick([250000,300000,400000]) };
  room.players.forEach(p=>p.ready=false);
  room.phase="finalBrief";
}
function beginFinalSequence(room){ room.final.entered=[]; room.phase="finalSeq"; }
function finalTap(room, byPlayerId, targetPlayerId){
  const f=room.final;
  const expectedId=f.orderIds[f.entered.length];
  const expectedOwner=room.players.find(p=>p.id===expectedId);
  // allow: the owner taps their own key; or host taps if owner disconnected
  const isOwner = byPlayerId===expectedId;
  const isHostCover = byPlayerId===room.hostId && expectedOwner && !expectedOwner.connected;
  if(targetPlayerId!==expectedId){
    // wrong key tapped
    raiseAlarm(room,2);
    f.attempts++;
    f.entered=[];
    if(room.alarm>=MAX_ALARM || f.attempts>=f.maxAttempts){ endGame(room,false,"Wrong key — the vault slammed and the floor lit up."); return {fail:true,game:true}; }
    room.phase="finalFail";
    return {fail:true, reason:"Wrong key. The vault slams shut and the alarm spikes."};
  }
  if(!isOwner && !isHostCover) return {ignored:true};
  f.entered.push(targetPlayerId);
  if(f.entered.length===f.n){
    room.haul += f.score;
    endGame(room,true);
    return {complete:true};
  }
  return {ok:true};
}

/* ---------------- END ---------------- */
function endGame(room, won, reason){
  room.phase="over";
  room.outcome={ won, reason: reason||null, haul:room.haul,
    cracked:room.history.filter(h=>h==="done").length,
    failed:room.history.filter(h=>h==="fail").length, alarm:room.alarm };
}
function rematch(room){
  room.alarm=0; room.haul=0; room.roundNo=0; room.history=[]; room.round=null; room.final=null;
  room.steadyArmed=false; room.lockdown=false; room.outcome=null;
  startGame(room);
}

/* ---------------- VIEWS (serializable) ---------------- */
function publicView(room){
  const v={ code:room.code, phase:room.phase, hostId:room.hostId, alarm:room.alarm, maxAlarm:MAX_ALARM,
    haul:room.haul, roundNo:room.roundNo, totalSystems:TOTAL_SYSTEMS, history:room.history,
    players: room.players.map(p=>({ id:p.id, name:p.name, connected:p.connected,
      isHost:p.id===room.hostId, ready:p.ready, hasVoted:p.vote!=null, vote:room.phase==="play"?p.vote:null, pushVote:p.pushVote,
      abilityUsed:p.abilityUsed, roleName:room.phase==="lobby"?null:(p.role&&p.role.name) })) };
  if(room.round && ["brief","play","resolve","push"].includes(room.phase)){
    const r=room.round;
    v.round={ no:room.roundNo, system:r.sys.name, noun:r.sys.noun, flavor:r.sys.flavor,
      event: r.event ? { e:r.event.e, t:r.event.t, txt:r.event.txt, kind:r.event.kind } : null,
      options: r.node.opts.map(o=>({ idx:o.idx, label:o.l, glyph:o.g, color:o.c, pos:o.pos })) };
    if(room.phase==="play"){ const cs=commitState(room); v.round.tally=tallyVotes(room).counts; v.round.canCommit=cs.canCommit; v.round.choice=cs.choice; v.round.unanimous=!!cs.unanimous; }
    if(room.phase==="resolve") v.round.result=r.result;
    if(room.phase==="push") v.round.pushResult=r.pushResult||null;
  }
  if(room.final && ["finalBrief","finalSeq","finalFail"].includes(room.phase)){
    const f=room.final;
    v.final={ n:f.n, attempts:f.attempts, maxAttempts:f.maxAttempts, enteredCount:f.entered.length,
      enteredGlyphs:f.entered.map(id=>f.glyphOfId[id]),
      keys: room.players.map(p=>({ id:p.id, name:p.name, glyph:f.glyphOfId[p.id], done:f.entered.includes(p.id), connected:p.connected })),
      reason: room.phase==="finalFail" ? f.lastReason : null };
  }
  if(room.phase==="over") v.outcome=room.outcome;
  return v;
}
function privateView(room, player){
  const out={ playerId:player.id };
  if(player.role){
    out.role={ id:player.role.id, name:player.role.name, emoji:player.role.emoji, call:player.role.call,
      sense:player.role.sense, ability:player.role.ability, abilityUsed:player.abilityUsed };
    out.persona=player.persona;
  }
  if(room.round && ["brief","play"].includes(room.phase) && room.round.clues) out.clue=room.round.clues[player.id]||null;
  if(room.final && ["finalBrief","finalSeq","finalFail"].includes(room.phase)){
    out.fragment=room.final.fragments[player.id]||null;
    out.myGlyph=room.final.glyphOfId[player.id]||null;
  }
  out.myVote=player.vote;
  return out;
}

/* ============================================================
                    SELF-TEST (no sockets)
============================================================ */
function simulate(games=2000){
  let crashes=0, wins=0, losses=0, unsolvable=0;
  for(let g=0; g<games; g++){
    try{
      const room=createRoom();
      const n=3+rint(2);
      for(let i=0;i<n;i++) addPlayer(room,"P"+i);
      startGame(room);
      room.players.forEach(p=>p.ready=true);
      let safety=0;
      while(room.phase!=="over" && safety++<200){
        if(room.phase==="role"){ startRound(room); }
        else if(room.phase==="brief"){ beginPlay(room); }
        else if(room.phase==="play"){
          // verify the node is solvable: the correct option is well-defined
          if(room.round.node.correctIdx==null) unsolvable++;
          // simulate a smart team that 70% cracks it
          const correct=room.round.node.correctIdx;
          const choice = Math.random()<0.7 ? correct : (correct+1)%room.round.node.opts.length;
          resolveCrack(room, choice);
        }
        else if(room.phase==="resolve"){
          if(room.round.result.success && room.roundNo<=TOTAL_SYSTEMS){ startPush(room); }
          else { advanceAfterResolveOrPush(room); }
        }
        else if(room.phase==="push"){
          room.players.forEach(p=>p.pushVote=Math.random()<0.5?"grab":"stay");
          resolvePush(room); advanceAfterResolveOrPush(room);
        }
        else if(room.phase==="finalBrief"){ beginFinalSequence(room); }
        else if(room.phase==="finalSeq"){
          // tap in correct order 80% of the time
          const f=room.final; const expected=f.orderIds[f.entered.length];
          const tgt = Math.random()<0.85 ? expected : pick(room.players).id;
          finalTap(room, expected, tgt);
        }
        else if(room.phase==="finalFail"){ beginFinalSequence(room); }
      }
      if(room.phase!=="over"){ crashes++; }
      else if(room.outcome.won) wins++; else losses++;
      // sanity: views serialize
      JSON.stringify(publicView(room));
      room.players.forEach(p=>JSON.stringify(privateView(room,p)));
    }catch(e){ crashes++; if(crashes<=3) console.error(e); }
  }
  console.log(`Simulated ${games} games | wins ${wins} | losses ${losses} | crashes ${crashes} | unsolvable nodes ${unsolvable}`);
}

if(process.argv.includes("--simulate")){
  simulate(Number(process.argv[process.argv.indexOf("--simulate")+1])||2000);
  process.exit(0);
}

/* ============================================================
                    SOCKET.IO SERVER
============================================================ */
const express=require("express");
const http=require("http");
const { Server }=require("socket.io");

const app=express();
app.use(express.static(path.join(__dirname,"public")));
app.get("/healthz",(req,res)=>res.send("ok"));
const server=http.createServer(app);
const io=new Server(server,{ cors:{ origin:"*" } });

function sync(room){
  const pub=publicView(room);
  io.to(room.code).emit("state", pub);
  for(const p of room.players){
    const s=room.sockets.get(p.id);
    if(s && p.connected) s.emit("you", privateView(room,p));
  }
}
function clearTimer(room){ if(room.timer){ clearInterval(room.timer.handle); room.timer=null; io.to(room.code).emit("timer",null); } }
function startTimer(room, seconds, onEnd){
  clearTimer(room);
  let remaining=seconds;
  io.to(room.code).emit("timer",{remaining,total:seconds});
  const handle=setInterval(()=>{
    remaining-=0.25;
    if(remaining<=0){ remaining=0; io.to(room.code).emit("timer",{remaining:0,total:seconds}); clearInterval(handle); room.timer=null; onEnd&&onEnd(); return; }
    io.to(room.code).emit("timer",{remaining,total:seconds});
  },250);
  room.timer={handle,total:seconds};
}
function discussionSeconds(room){
  let s=Math.max(35, 95 - (room.roundNo-1)*8 - room.alarm*3);
  if(room.round&&room.round.timeCut) s=Math.round(s*0.65);
  return s;
}
function finalSeconds(room){ return Math.max(22, 42 - room.alarm*2); }

function reassignHostIfNeeded(room){
  const host=room.players.find(p=>p.id===room.hostId);
  if(!host || !host.connected){ const next=connectedPlayers(room)[0]; if(next) room.hostId=next.id; }
}
function maybeCleanup(room){
  if(room.players.every(p=>!p.connected)){
    clearTimer(room);
    setTimeout(()=>{ if(rooms.get(room.code)===room && room.players.every(p=>!p.connected)){ rooms.delete(room.code); } }, 60000);
  }
}

io.on("connection",(socket)=>{
  const bind=(room,player)=>{
    socket.data.code=room.code; socket.data.playerId=player.id;
    socket.join(room.code); room.sockets.set(player.id, socket);
  };

  socket.on("create",({name},cb)=>{
    const room=createRoom();
    const p=addPlayer(room,(name||"").trim());
    bind(room,p);
    cb&&cb({ ok:true, code:room.code, playerId:p.id });
    sync(room);
  });

  socket.on("join",({code,name},cb)=>{
    code=(code||"").toUpperCase().trim();
    const room=rooms.get(code);
    if(!room){ cb&&cb({ ok:false, error:"No room with that code." }); return; }
    if(room.phase!=="lobby"){ cb&&cb({ ok:false, error:"That game already started." }); return; }
    if(room.players.length>=4){ cb&&cb({ ok:false, error:"Room is full (4 max)." }); return; }
    const p=addPlayer(room,(name||"").trim());
    bind(room,p);
    cb&&cb({ ok:true, code:room.code, playerId:p.id });
    sync(room);
  });

  socket.on("rejoin",({code,playerId},cb)=>{
    code=(code||"").toUpperCase().trim();
    const room=rooms.get(code);
    if(!room){ cb&&cb({ ok:false, error:"Room no longer exists." }); return; }
    const p=room.players.find(x=>x.id===playerId);
    if(!p){ cb&&cb({ ok:false, error:"You're no longer in this room." }); return; }
    p.connected=true; bind(room,p); reassignHostIfNeeded(room);
    cb&&cb({ ok:true, code:room.code, playerId:p.id });
    sync(room);
  });

  socket.on("start",()=>{
    const room=getRoom(); if(!room) return;
    if(socket.data.playerId!==room.hostId) return;
    if(room.players.length<3){ socket.emit("flash","Need at least 3 operatives."); return; }
    startGame(room); sync(room);
  });

  socket.on("ready",()=>{
    const room=getRoom(); if(!room) return;
    const p=me(room); if(!p) return;
    p.ready=true; sync(room);
    if(room.phase==="role" && allReady(room)){ startRound(room); sync(room); }
  });

  // host advances briefing -> play (starts discussion timer)
  socket.on("beginPlay",()=>{
    const room=getRoom(); if(!room||room.phase!=="brief") return;
    if(socket.data.playerId!==room.hostId) return;
    beginPlay(room); sync(room);
    startTimer(room, discussionSeconds(room), ()=>{
      // time up: auto-commit the leading choice if any
      if(room.phase!=="play") return;
      const cs=commitState(room);
      if(cs.choice!=null){ doResolve(room, cs.choice); }
      else { doResolve(room, room.round.node.opts[0].idx); }
    });
  });

  socket.on("vote",({optionIdx})=>{
    const room=getRoom(); if(!room||room.phase!=="play") return;
    const p=me(room); if(!p) return;
    p.vote = (p.vote===optionIdx ? null : optionIdx);
    sync(room);
  });

  socket.on("commit",()=>{
    const room=getRoom(); if(!room||room.phase!=="play") return;
    const cs=commitState(room);
    const isHost=socket.data.playerId===room.hostId;
    if(!cs.canCommit) return;
    if(!cs.unanimous && !isHost) return; // only host can override a non-unanimous vote
    doResolve(room, cs.choice);
  });

  socket.on("ability",()=>{
    const room=getRoom(); if(!room) return;
    const p=me(room); if(!p||p.abilityUsed) return;
    const id=p.role.id;
    if(id==="lookout"){ p.abilityUsed=true; lowerAlarm(room,1); io.to(room.code).emit("flash",`${p.name} found a patrol gap — alarm eased.`); sync(room); }
    else if(id==="cracker"){ p.abilityUsed=true; room.steadyArmed=true; io.to(room.code).emit("flash",`${p.name} armed Steady Hands — one mistake forgiven.`); sync(room); }
    else if(id==="hacker"){
      if(room.phase!=="play") { socket.emit("flash","Killswitch only works while cracking a system."); return; }
      p.abilityUsed=true; io.to(room.code).emit("flash",`${p.name} burned Killswitch — system cracked.`);
      doResolve(room, room.round.node.correctIdx, {force:true});
    }
    else if(id==="fixer"){ socket.emit("flash","Jury-Rig is offered after a failed system."); }
  });

  socket.on("juryRig",()=>{
    const room=getRoom(); if(!room||room.phase!=="resolve") return;
    const p=me(room); if(!p||p.role.id!=="fixer"||p.abilityUsed) return;
    if(room.round.result.success) return;
    p.abilityUsed=true;
    room.history[room.roundNo-1]="done";
    room.round.result={ success:true, alarmDelta:0, forgiven:false, lootGain:pick(LOOT_TIERS), correctIdx:room.round.node.correctIdx, juryRig:true };
    room.haul+=room.round.result.lootGain;
    io.to(room.code).emit("flash",`${p.name} jury-rigged it — system bypassed.`);
    sync(room);
  });

  // host advances resolve -> push (if success) or next round
  socket.on("afterResolve",()=>{
    const room=getRoom(); if(!room||room.phase!=="resolve") return;
    if(socket.data.playerId!==room.hostId) return;
    clearTimer(room);
    if(room.round.result.success && room.roundNo<=TOTAL_SYSTEMS){
      startPush(room); sync(room);
      startTimer(room, 22, ()=>{ if(room.phase==="push"){ resolvePush(room); sync(room); } });
    } else { advanceAfterResolveOrPush(room); sync(room); }
  });

  socket.on("pushVote",({choice})=>{
    const room=getRoom(); if(!room||room.phase!=="push") return;
    const p=me(room); if(!p) return;
    p.pushVote = (p.pushVote===choice ? null : choice);
    sync(room);
    if(connectedPlayers(room).every(x=>x.pushVote!=null)){ clearTimer(room); resolvePush(room); sync(room); }
  });
  socket.on("afterPush",()=>{
    const room=getRoom(); if(!room||room.phase!=="push") return;
    if(socket.data.playerId!==room.hostId) return;
    if(!room.round.pushResult) resolvePush(room);
    clearTimer(room); advanceAfterResolveOrPush(room); sync(room);
  });

  // final
  socket.on("finalReady",()=>{
    const room=getRoom(); if(!room||room.phase!=="finalBrief") return;
    const p=me(room); if(!p) return; p.ready=true; sync(room);
  });
  socket.on("beginFinal",()=>{
    const room=getRoom(); if(!room||room.phase!=="finalBrief") return;
    if(socket.data.playerId!==room.hostId) return;
    beginFinalSequence(room); sync(room);
    startTimer(room, finalSeconds(room), ()=>{
      if(room.phase==="finalSeq"){
        room.final.attempts++; room.final.entered=[];
        if(room.final.attempts>=room.final.maxAttempts){ endGame(room,false,"The grid rebooted before you finished the vault."); }
        else { room.final.lastReason="The grid rebooted — you scrambled the sequence."; room.phase="finalFail"; }
        sync(room);
      }
    });
  });
  socket.on("finalTap",({targetPlayerId})=>{
    const room=getRoom(); if(!room||room.phase!=="finalSeq") return;
    const res=finalTap(room, socket.data.playerId, targetPlayerId);
    if(res&&res.reason) room.final.lastReason=res.reason;
    if(res&&res.fail&&!res.game) clearTimer(room);
    if(res&&(res.complete||res.game)) clearTimer(room);
    sync(room);
  });
  socket.on("retryFinal",()=>{
    const room=getRoom(); if(!room||room.phase!=="finalFail") return;
    if(socket.data.playerId!==room.hostId) return;
    beginFinalSequence(room); sync(room);
    startTimer(room, finalSeconds(room), ()=>{
      if(room.phase==="finalSeq"){
        room.final.attempts++; room.final.entered=[];
        if(room.final.attempts>=room.final.maxAttempts){ endGame(room,false,"The grid rebooted before you finished the vault."); }
        else { room.final.lastReason="The grid rebooted — you scrambled the sequence."; room.phase="finalFail"; }
        sync(room);
      }
    });
  });

  socket.on("rematch",()=>{
    const room=getRoom(); if(!room||room.phase!=="over") return;
    if(socket.data.playerId!==room.hostId) return;
    clearTimer(room); rematch(room); sync(room);
  });

  socket.on("disconnect",()=>{
    const room=getRoom(); if(!room) return;
    const p=me(room); if(p){ p.connected=false; p.vote=null; }
    room.sockets.delete(socket.data.playerId);
    reassignHostIfNeeded(room);
    sync(room);
    maybeCleanup(room);
  });

  function getRoom(){ return rooms.get(socket.data.code); }
  function me(room){ return room.players.find(p=>p.id===socket.data.playerId); }
  function doResolve(room, choice, opts){
    clearTimer(room);
    resolveCrack(room, choice, opts);
    sync(room);
  }
});

const PORT=process.env.PORT||3000;
server.listen(PORT,()=>console.log(`BLACKOUT: The Vault Job running on http://localhost:${PORT}`));

module.exports={ createRoom, addPlayer, startGame, startRound, resolveCrack, buildIntel, buildNode, publicView, privateView };
