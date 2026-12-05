'use strict';
const initial = [2.70, 3.69, 4.13, 4.21, 4.25, 4.40, 4.97, 5.87, 5.91, 5.94, 6.13, 6.54, 6.75, 6.92, 6.97, 7.20, 9.34, 9.76, 10.49, 10.65, 11.35, 11.99, 12.35, 12.41, 12.76, 12.80, 13.13, 14.87, 16.02, 16.16, 21.52, 23.16, 27.93, 41.32, 5.08];
const defaults = {morale:'none'};
const moraleBonus = 0.10;
const streakLimit = 5;
const itemEffects = {last:4, decoy:30, boost:1.6};
const itemNames = {none:'なし',summon:'神兵降臨',decoy:'陽動作戦',boost:'破竹の勢い',last:'背水の陣'};
const orderNames = {keep:'現在の順',asc:'昇順',desc:'降順',random:'ランダム',mix:'強弱混合'};
const EPS = 1e-9;
const makeUnit = (power,id, item='none', extra=5) => ({power,id,item,extra});
const sum = units => units.reduce((s,u)=>s+u.power,0);
function rng(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let n = Math.imul(seed ^ seed>>>15, seed | 1);
    n ^= n + Math.imul(n ^ n>>>7, n | 61);
    return ((n ^ n>>>14)>>>0) / 4294967296;
  };
}
function arrange(units, order, random) {
  const out = units.slice();
  if (order === 'random') {
    for (let i=out.length-1;i>0;i--) {
      const j=Math.floor(random()*(i+1));
      [out[i],out[j]]=[out[j],out[i]];
    }
  }
  if (order==='asc' || order==='desc' || order==='mix') out.sort((a,b)=>(a.power-b.power)*(order==='desc'?-1:1));
  if (order==='mix') return out.map((_,i)=>i%2 ? out[out.length-1-(i>>1)] : out[i>>1]);
  return out;
}
function applyPolicy(units, policy, extra) {
  const weakest = new Set(arrange(units,'asc').slice(0,policy==='decoy7'?7:8));
  const strongest = new Set(arrange(units,'desc').slice(0,Math.max(1,Math.ceil(units.length/5))));
  return units.map((u,i)=>{
    let item=policy;
    if (policy.startsWith('decoy')) item=weakest.has(u)?'decoy':'summon';
    if (policy==='boost') item=i%5===0?'none':'boost';
    if (policy==='mix') item=strongest.has(u)?'last':i%3===0?'decoy':'boost';
    if (policy==='spread') item=strongest.has(u)?'boost':i%3===0?'decoy':'summon';
    return {...u,item,extra};
  });
}
function generate(cfg, random) {
  const cents=Math.round(cfg.total*100);
  const weights=Array.from({length:cfg.count},()=>Math.exp(cfg.spread*(random()+random()+random()-1.5)*3));
  const total=weights.reduce((a,b)=>a+b,0);
  let left=cents-cfg.count;
  const allocations=weights.map((w,i)=>{
    const raw=w/total*(cents-cfg.count);
    const whole=Math.floor(raw);
    left-=whole;
    return {i,whole,frac:raw-whole};
  });
  allocations.slice().sort((a,b)=>b.frac-a.frac).slice(0,left).forEach(x=>x.whole++);
  const units=allocations.map(x=>makeUnit((x.whole+1)/100,x.i+1));
  const policy=cfg.policy==='sample'?['none','summon','boost','mix','decoy8'][Math.floor(random()*5)]:cfg.policy;
  return applyPolicy(arrange(units,cfg.order,random),policy,cfg.extra);
}
function fighter(unit, factor) {
  const base=unit.power*factor;
  return {id:unit.id,name:unit.name,item:unit.item,extra:unit.extra,hp:base,base,streak:0,entered:false};
}
function createBattle(a,b,rules) {
  const sides=[a,b].map((units,i)=>{
    const factor=rules.morale===(i===0?'left':'right') ? 1+moraleBonus : 1;
    return {queue:units.map(u=>fighter(u,factor)), index:0, factor};
  });
  return {sides,rules,round:0};
}
const current = side => side.queue[side.index];
const remaining = side => side.queue.length-side.index;
function outcome(battle) {
  const [a,b]=battle.sides.map(remaining);
  return a&&b ? null : a ? 1 : b ? -1 : 0;
}
function step(battle, describe=false) {
  if(outcome(battle)!==null) return null;
  const {sides,rules}=battle;
  const players=sides.map(current);
  const events=describe?[]:null;
  const label=i=>names[i];
  const hpFactors=[1,1];
  for(const i of [0,1]){
    const p=players[i], side=sides[i];
    if(p.entered) continue;
    p.entered=true;
    if(p.item==='none') continue;
    if(events) events.push(label(i)+' #'+p.id+' '+itemNames[p.item]);
    if(p.item==='last') hpFactors[i]*=itemEffects.last;
    if(p.item==='boost') hpFactors[i]*=itemEffects.boost;
    if(p.item==='decoy') hpFactors[1-i]*=1-itemEffects.decoy/100;
    if(p.item==='summon'){
      const added=fighter(makeUnit(p.extra,p.id+'援'),side.factor);
      side.queue.splice(side.index+1,0,added);
    }
  }
  players.forEach((p,i)=>{p.hp*=hpFactors[i];});
  const before=describe?players.map(p=>p.hp):null;
  const diff=players[0].hp-players[1].hp;
  players.forEach((p,i)=>{
    p.hp=Math.max(0,i===0?diff:-diff);
    if(p.hp<=EPS) sides[i].index++;
    else p.streak++;
  });
  // A knockout of the final opponent ends the match before forced rotation.
  if(outcome(battle)===null){
    players.forEach((p,i)=>{
      if(p.hp<=EPS || (p.item!=='last' && p.streak<streakLimit)) return;
      sides[i].index++;
      if(events) events.push(label(i)+' #'+p.id+' '+(p.item==='last'?'背水':'連勝上限')+'で退場');
    });
  }
  battle.round++;
  return describe?{before,players,events}:null;
}
function finish(a,b,rules) {
  const battle=createBattle(a,b,rules);
  while(outcome(battle)===null) step(battle);
  return battle;
}
function run(a,b,rules) {
  return outcome(finish(a,b,rules));
}
function plans(units,extra) {
  return [
    {name:'現在の自同盟編成',units},
    {name:'全員神兵降臨',units:applyPolicy(units,'summon',extra)},
    {name:'陽動7人混合',units:applyPolicy(units,'decoy7',extra)},
    {name:'陽動8人混合',units:applyPolicy(units,'decoy8',extra)},
    {name:'破竹中心',units:applyPolicy(units,'boost',extra)},
    {name:'背水混合',units:applyPolicy(units,'mix',extra)},
    {name:'主力分散型',units:applyPolicy(arrange(units,'mix'),'spread',extra)}
  ];
}
function mutate(units,extra,random) {
  const out=units.slice(), i=Math.floor(random()*out.length), j=Math.floor(random()*out.length);
  if(!out.length) return out;
  const mode=random(), items=Object.keys(itemNames);
  if(mode<.4) [out[i],out[j]]=[out[j],out[i]];
  else if(mode<.65) {
    const a=out[i],b=out[j];
    out[i]={...a,item:b.item,extra:b.extra};
    out[j]={...b,item:a.item,extra:a.extra};
  } else out[i]={...out[i],item:items[Math.floor(random()*items.length)],extra:out[i].item==='summon'?out[i].extra:extra};
  return out;
}

const $=id=>document.getElementById(id);
const fmt=n=>n.toLocaleString('ja-JP',{maximumFractionDigits:2});
const opts=(items,selected)=>Object.entries(items).map(([v,t])=>`<option value="${v}" ${String(v)===String(selected)?'selected':''}>${t}</option>`).join('');
const select=(id,items,v)=>`<select id="${id}">${opts(items,v)}</select>`;
const input=(id,v,min=.01,max=999999)=>`<input id="${id}" type="number" step="any" min="${min}" max="${max}" value="${v}" required>`;
const helpText={
  compare:['勝率比較','同じ1万通りの仮想相手と、各編成案を対戦させます。\n例えば6,000勝なら推定勝率は60％。出した数字は設定した相手での目安です。\n「適用」で、その案をNoNameの出陣表に入れて対戦できます。'],
  optimize:['有利な編成を探索','出陣順やアイテムを少しずつ変えて、有利な案を探します。見つけた案は結果に「探索した編成」として追加されます。'],
  opponent:['同盟名','次に戦う同盟の名前を入れます。名前を変えると、対戦画面や結果に表示されます。'],
  total:['仮想総実力（億）','相手全員の実力を足した値です。出陣総実力が分かれば入力します。分からなければ仮の値で試せます。繁栄度とは別の数字です。'],
  count:['仮想人数','相手が実際に出す名士の人数を想定して入れます。分からなければ仮の人数で試せます。'],
  spread:['実力のばらつき','「均等」は全員がほぼ同じ実力。「大」は強い人と弱い人の差が大きくなります。迷ったら「中」で試せます。'],
  enemyOrder:['出陣順','相手が出てくる順番です。昇順は弱い人から、降順は強い人から。強弱混合は弱い人と強い人を交互に並べます。'],
  policy:['相手のアイテム','相手が使うアイテムの想定です。「なし」で試したあと、別のアイテムに変えると結果の違いを見られます。'],
  enemyExtra:['相手の追加名士','相手が神兵降臨を使ったときに増える名士1人分の実力です。'],
  mode:['対戦相手の作り方','仮想編成なら、相手を作り直しながら各案を1万回ずつ試します。固定編成なら、対戦相手の出陣表を使って各案を1回ずつ試します。'],
  extra:['候補案の追加名士','神兵降臨を使うNoNameの候補案で、追加される名士1人分の実力です。手動で編集中の名士は、出陣表から個別に設定できます。'],
  seed:['乱数シード','仮想の練習相手を選ぶための番号です。\n同じ数字なら、同じ条件で同じ相手が出ます。数字を変えると、別の組み合わせになります。\nNoNameの編成を比べるときは、数字をそのままにしておけばOKです。'],
  morale:['軍心優勢','軍心で有利な側を選びます。どちらが有利か分からなければ「なし」で試せます。'],
  battle:['対戦','「1戦進める」は名士同士の対戦を1回だけ進めます。「自動対戦」は決着まで進めます。リセットで対戦とログを初期化できます。'],
  lineups:['編成編集','自分の同盟の出陣編成を開くと、実力とアイテムを変更できます。↑↓で順番を変更。変更した編成を次回も使いたいなら「この端末に編成を保存」を押します。'],
  heat:['戦力別アイテム効果','縦がNoName、横が相手の実力です。例えば＋3なら、アイテムなしの場合より初戦後の実力差がNoNameに3億有利です。']
};
const label=(text,field)=>{
  const key=/id="([^"]+)"/.exec(field)?.[1];
  if(!helpText[key])return `<label>${text}${field}</label>`;
  return `<div class="help-field"><div class="help-group"><label for="${key}">${text}</label>
    <button type="button" class="help-button" data-help="${key}" aria-label="${text}の説明" aria-haspopup="dialog">？</button></div>${field}</div>`;
};
function openHelp(key){
  const entry=helpText[key];
  if(!entry)return;
  $('helpTitle').textContent=entry[0];
  $('helpBody').textContent=entry[1];
  $('helpDialog').showModal();
}
document.addEventListener('click',event=>{
  const button=event.target.closest('button[data-help]');
  if(button)openHelp(button.dataset.help);
});
const value=id=>$(id).value;
function num(id,integer=false){
  const field=$(id), n=field.valueAsNumber;
  if(!field.validity.valid||!Number.isFinite(n)||(integer&&!Number.isInteger(n))) throw Error((field.labels[0]?.textContent||field.getAttribute('aria-label')||id)+'の入力値を確認してください。');
  return n;
}
const enemyOrders={asc:'昇順',desc:'降順',random:'ランダム',mix:'強弱混合'};
$('enemyFields').innerHTML=[
  label('同盟名','<input id="opponent" type="text" placeholder="対戦相手" maxlength="32">'),
  label('仮想総実力（億）',input('total',420)),label('仮想人数',input('count',34,1,100)),
  label('実力のばらつき',select('spread',{0:'均等','0.55':'中',1:'大'},.55)),
  label('出陣順',select('enemyOrder',enemyOrders,'random')),
  label('アイテム',select('policy',{none:'なし',summon:'全員神兵',boost:'破竹中心',mix:'背水混合',decoy8:'陽動8人混合',sample:'試行ごとに変更'},'none')),
  label('追加名士（億）',input('enemyExtra',5))
].join('');
$('trialMode').innerHTML=label('試し方',select('mode',{virtual:'仮想相手で1万回',fixed:'出陣表の相手で1回'},'virtual'));
$('mode').onchange=()=>updateCondition();
$('analysisFields').innerHTML=[
  label('候補案の追加名士（億）',input('extra',5)),
  label('乱数シード',input('seed',20261203,-2147483648,4294967295))
].join('');
const rules=()=>({morale:value('morale')});
$('rules').innerHTML=label('軍心優勢',select('morale',{none:'なし',left:'自分の同盟',right:'対戦相手'},defaults.morale));

function config(){
  const total=num('total'),count=num('count',true);
  if(Math.round(total*100)<count||Math.abs(total*100-Math.round(total*100))>1e-7) throw Error('仮想総実力は小数2桁まで、1人あたり0.01億以上必要です。');
  return {total,count,spread:+value('spread'),order:value('enemyOrder'),policy:value('policy'),extra:num('enemyExtra')};
}
const seed=()=>num('seed',true);
const names=['NoName','対戦相手'];
const escapeHTML=text=>String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const storageKey='kyushu-lineups-v5';
function setOpponent(){
  names[1]=$('opponent').value.trim()||'対戦相手';
  document.querySelectorAll('[data-opponent]').forEach(el=>el.textContent=names[1]);
}
let teams=[initial.map((v,i)=>makeUnit(v,i+1)),generate(config(),rng(seed()))];
let battle,timer,job;
const savedFields=['opponent','total','count','spread','enemyOrder','policy','enemyExtra','mode','extra','seed','morale'];
function saveLineups(){
  try{
    validRosters();
    localStorage.setItem(storageKey,JSON.stringify({teams,fields:Object.fromEntries(savedFields.map(id=>[id,value(id)]))}));
    $('saveStatus').textContent='編成と条件をこのブラウザーに保存しました。';
    return true;
  }catch(error){
    $('saveStatus').textContent='保存できませんでした。 '+error.message;
    return false;
  }
}
try{
  const saved=JSON.parse(localStorage.getItem(storageKey));
  if(saved?.teams?.length===2){
    teams=saved.teams;
    savedFields.forEach(id=>{if(saved.fields?.[id]!==undefined)$(id).value=saved.fields[id];});
  }
}catch{}
$('saveLineups').onclick=saveLineups;
setOpponent();
function stop(){
  clearInterval(timer);timer=null;$('auto').textContent='自動対戦';
}
function reset(){
  stop();battle=null;clearMatchLog();
  $('next').disabled=$('auto').disabled=false;
  $('battleStatus').textContent='対戦待機中';
  $('arena').innerHTML=teams.map((t,i)=>`<div><b>${escapeHTML(names[i])}</b><br>残存 ${t.length}人</div>`).join('');
}
function totalText(i){
  const t=teams[i], s=sum(t);
  return `${t.length}人 ／ ${fmt(s)}億`;
}
function roster(i){
  const section=$('team'+i), t=teams[i];
  section.innerHTML=`<p id="sum${i}">${totalText(i)}</p><button data-action="add">名士を追加</button> ${select('sort'+i,orderNames,'keep')}
  <div class="scroll roster"><table><thead><tr><th>順（タップで移動） / ID</th><th>実力（億）</th><th>アイテム</th><th>追加（億）</th><th>移動・削除</th></tr></thead><tbody>
  ${t.map((u,j)=>`<tr data-row="${j}"><td><button type="button" class="roster-position" data-action="move" aria-label="${j+1}番の移動先を指定">${j+1}</button> / #${u.id}${u.name?'<br>'+escapeHTML(u.name):''}</td><td>${input('p'+i+'-'+j,u.power)}</td><td>${select('item'+i+'-'+j,itemNames,u.item)}</td><td>${u.item==='summon'?input('e'+i+'-'+j,u.extra):'—'}</td><td><button data-action="up" ${j?'':'disabled'}>↑</button> <button data-action="down" ${j<t.length-1?'':'disabled'}>↓</button> <button data-action="remove" aria-label="削除">×</button></td></tr>`).join('')}
  </tbody></table></div>`;
}
function validRosters(){
  for(const el of document.querySelectorAll('#team0 input,#team1 input')) num(el.id);
}
for(const i of [0,1]){
  const section=$('team'+i);
  section.oninput=e=>{
    if(e.target.tagName!=='INPUT') return;
    reset();
    if(e.target.validity.valid){
      const j=+e.target.closest('tr').dataset.row;
      teams[i][j][e.target.id[0]==='p'?'power':'extra']=e.target.valueAsNumber;
      $('sum'+i).textContent=totalText(i);
    }
  };
  section.onchange=e=>{
    if(e.target.tagName!=='SELECT') return;
    try{
      validRosters();
      if(e.target.id==='sort'+i) teams[i]=arrange(teams[i],e.target.value,rng(seed()));
      else teams[i][+e.target.closest('tr').dataset.row].item=e.target.value;
      roster(i);reset();
    }catch(error){$('battleStatus').textContent=error.message;}
  };
  section.onclick=e=>{
    const action=e.target.dataset.action,t=teams[i];
    if(!action) return;
    const j=Number(e.target.closest('tr')?.dataset.row);
    if(action==='add')t.push(makeUnit(5,Math.max(0,...t.map(u=>u.id))+1));
    else if(action==='remove')t.splice(j,1);
    else{
      let to=j+(action==='up'?-1:1);
      if(action==='move'){
        const answer=prompt((t[j].name||'#'+t[j].id)+'の移動先（1〜'+t.length+'番）',String(j+1));
        if(answer===null)return;
        to=Number(answer.normalize('NFKC').trim())-1;
        if(!Number.isInteger(to)||to<0||to>=t.length){
          alert('移動先は1〜'+t.length+'の整数で入力してください。');
          return;
        }
      }
      if(to===j||to<0||to>=t.length)return;
      try{validRosters();}catch(error){alert(error.message);return;}
      const scroll=section.querySelector('.scroll.roster');
      const left=scroll.scrollLeft, top=scroll.scrollTop;
      const rowTop=e.target.closest('tr').getBoundingClientRect().top;
      t.splice(to,0,t.splice(j,1)[0]);
      roster(i);reset();resetReplayBattle();
      const nextScroll=section.querySelector('.scroll.roster');
      nextScroll.scrollLeft=left;
      nextScroll.scrollTop=top;
      const row=nextScroll.querySelector('[data-row="'+to+'"]');
      const delta=row.getBoundingClientRect().top-rowTop;
      if(action!=='move'){
        nextScroll.scrollTop+=delta;
        window.scrollBy(0,row.getBoundingClientRect().top-rowTop);
      }else{
        row.scrollIntoView({block:'nearest',inline:'nearest'});
      }
      const button=row.querySelector('[data-action="'+action+'"]');
      (button.disabled?row.querySelector('[data-action="move"]'):button).focus({preventScroll:true});
      return;
    }
    roster(i);reset();
  };
}
$('generate').onclick=()=>{
  try{teams[1]=generate(config(),rng(seed()));roster(1);reset();$('generationStatus').textContent='対戦画面に仮想編成を反映しました。';updateCondition();}
  catch(error){$('generationStatus').textContent=error.message;}
};
$('rules').oninput=reset;
function advance(){
  try{
    if(!battle){validRosters();battle=createBattle(...teams,rules());}
    const event=step(battle,true), result=outcome(battle);
    if(event)recordMatchRound(event,battle);
    $('arena').innerHTML=battle.sides.map((side,i)=>{
      const p=current(side);
      return `<div class="hit"><b>${escapeHTML(names[i])}</b><br>残存 ${remaining(side)}人${p?`<br>#${p.id} ／ ${p.streak}連勝<br>HP ${fmt(p.hp)}億<progress max="${Math.max(p.base,p.hp)}" value="${p.hp}"></progress>`:''}</div>`;
    }).join('');
    $('battleStatus').textContent=`第${battle.round}戦`+(result===null?'':result===0?' ／ 引き分け':' ／ '+names[result===1?0:1]+' 勝利');
    if(result!==null){stop();$('next').disabled=$('auto').disabled=true;}
  }catch(error){stop();$('battleStatus').textContent=error.message;}
}
$('next').onclick=advance;
$('auto').onclick=()=>{if(timer){stop();return;}timer=setInterval(advance,520);$('auto').textContent='一時停止';advance();};
$('reset').onclick=reset;
function updateCondition(){
  const fixed=value('mode')==='fixed';
  $('scenarioHint').textContent=fixed
    ?'今の試行は②の対戦相手の出陣表を使います。下の条件から出陣表を作り直すには「仮想編成を対戦画面にも反映」を押してください。'
    :'下の総実力・人数・出陣順・アイテム設定で仮想相手を作ります。';
  $('compare').textContent=fixed?'固定編成で各案を対戦':'各案を1万回試す';
  const policy=$('policy').selectedOptions[0].textContent;
  $('condition').textContent=fixed?`対戦相手の編集済み編成を使用 ／ ${totalText(1)}`:
    `仮想 ${names[1]} ${value('total')||'—'}億・${value('count')||'—'}人 ／ アイテム ${policy}`;
  if(!job&&$('results').childElementCount) $('status').textContent='下の結果は前回の条件です。変更後の条件で比較を実行してください。';
}
$('scenarioSettings').oninput=e=>{if(e.target.id==='opponent'){setOpponent();reset();}updateCondition();};
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
async function analyze(optimize,currentOnly=false){
  if(job)return;
  job={cancel:false};
  $('currentOnly').disabled=$('compare').disabled=$('optimize').disabled=true;$('cancel').disabled=false;
  $('results').replaceChildren();
  const progress=$('trialProgress');
  progress.hidden=false;progress.max=10000;progress.value=0;
  try{
    validRosters();
    const r=rules(), fixed=value('mode')==='fixed', cfg=fixed?null:config(), key=seed(), extra=num('extra');
    const opponent=teams[1].map(u=>({...u})), candidates=plans(teams[0].map(u=>({...u})),extra);
    if(currentOnly)candidates.splice(1);
    if(!teams[0].length||fixed&&!opponent.length)throw Error('編成に名士を1人以上追加してください。');
    const generateEnemy=random=>fixed?opponent:generate(cfg,random);
    if(optimize){
      progress.max=107;
      const trainingRandom=rng(key^0x4b1720cd), mutationRandom=rng(key^0x1cbe7125);
      const training=Array.from({length:fixed?1:240},()=>generateEnemy(trainingRandom));
      let best=candidates[0].units,bestScore=-Infinity;
      for(let i=0;i<107&&!job.cancel;i++){
        const units=i<candidates.length?candidates[i].units:mutate(best,extra,mutationRandom);
        const score=training.reduce((acc,b)=>{
          const fight=createBattle(units,b,r);
          while(outcome(fight)===null)step(fight);
          const result=outcome(fight), margin=remaining(fight.sides[0])-remaining(fight.sides[1]);
          return acc+(result===1?training.length+1:result===0?1:0)+Math.tanh(margin/20)/(4*training.length);
        },0);
        if(score>=bestScore){best=units;bestScore=score;}
        if(i%3===0){progress.value=i+1;$('status').textContent=`編成探索 ${i+1} / 107`;await pause();}
      }
      candidates.push({name:'探索した編成',units:best});
    }
    const random=rng(key^0xa817c623), trials=fixed?1:10000;
    progress.max=trials;progress.value=0;
    const counts=candidates.map(()=>[0,0,0]);
    for(let i=0;i<trials&&!job.cancel;i++){
      const b=generateEnemy(random);
      candidates.forEach((p,j)=>counts[j][run(p.units,b,r)+1]++);
      if(i%80===0){progress.value=i+1;$('status').textContent=`対戦 ${fmt(i+1)} / ${fmt(trials)}`;await pause();}
    }
    if(job.cancel){$('status').textContent='中止しました。';return;}
    const resultLabel=counts=>fixed?(counts[2]?'勝利':counts[1]?'引き分け':'敗北'):(100*counts[2]/trials).toFixed(2)+'%';
    const ranked=candidates.map((p,i)=>({p,i,c:counts[i]})).sort((a,b)=>b.c[2]-a.c[2]||b.c[1]-a.c[1]);
    progress.value=trials;
    $('results').innerHTML=ranked.map(({p,i,c})=>`<article class="result">
      <header><strong>${p.name}</strong><span class="rate">${resultLabel(c)}</span></header>
      ${fixed?'':`<progress aria-label="${p.name}の推定勝率" max="${trials}" value="${c[2]}"></progress>`}
      <footer><small>${fmt(c[2])}勝・${fmt(c[1])}分・${fmt(c[0])}敗</small><button data-plan="${i}" aria-label="${p.name}をNoNameに適用">適用</button></footer>
    </article>`).join('');
    $('results').onclick=e=>{
      if(e.target.dataset.plan===undefined||job)return;
      teams[0]=candidates[+e.target.dataset.plan].units.map(u=>({...u}));
      roster(0);reset();openFold($('lineup'+0));$('status').textContent=candidates[+e.target.dataset.plan].name+'をNoNameの表に適用しました。';
    };
    $('status').textContent=fixed?'固定編成で各案を1回判定しました。':`各案10,000試行完了 ／ 仮想 ${names[1]} ${fmt(cfg.total)}億・${cfg.count}人`;
  }catch(error){$('status').textContent=error.message;}
  finally{if(progress.value<progress.max)progress.hidden=true;job=null;$('currentOnly').disabled=$('compare').disabled=$('optimize').disabled=false;$('cancel').disabled=true;}
}
$('compare').onclick=()=>analyze(false);
$('optimize').onclick=()=>analyze(true);
$('cancel').onclick=()=>{if(job)job.cancel=true;};
$('heatFields').innerHTML=label('アイテム',select('heatItem',Object.fromEntries(Object.entries(itemNames).filter(([key])=>key!=='none')),'decoy'));
function heat(){
  try{
    const r=rules(),extra=num('extra'),item=value('heatItem'),axis=[2,5,10,15,20,30,40,60];
    function margin(a,b,key){
      const fight=createBattle([makeUnit(a,1,key,extra)],[makeUnit(b,1)],r);
      step(fight);
      const sides=fight.sides.map(s=>s.queue.slice(s.index).reduce((total,p)=>total+p.hp,0));
      return sides[0]-sides[1];
    }
    const values=axis.map(a=>axis.map(b=>margin(a,b,item)-margin(a,b,'none')));
    const max=Math.max(.01,...values.flat().map(Math.abs));
    $('heat').innerHTML=`<table><thead><tr><th>自同盟 ↓ / 相手 →</th>${axis.map(n=>`<th>${n}億</th>`).join('')}</tr></thead><tbody>${values.map((row,i)=>`<tr><th>${axis[i]}億</th>${row.map(n=>`<td style="background:rgba(${n>=0?'38,173,134':'219,91,67'},${.08+.4*Math.abs(n)/max})">${n>EPS?'+':''}${fmt(Math.abs(n)<EPS?0:n)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }catch(error){$('heat').textContent=error.message;}
}
$('heatButton').onclick=$('heatItem').onchange=heat;


mountImporter({
  getTeam:i=>teams[i],
  getTeamName:i=>names[i],
  applyTeam:(i,units)=>{
    teams[i]=units;
    $('mode').value='fixed';
    roster(i);reset();resetReplayBattle();updateCondition();
    openFold($('lineup'+i));
  },
  itemOptions:selected=>opts(itemNames,selected),
  unit:makeUnit,
  save:saveLineups
});

const lineupCsvHeader = '出陣順,名士名,実力（億）,アイテム,追加実力（億）';
function parseLineupCsv(text){
  const lines=text.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/);
  if(lines[0].trim()!==lineupCsvHeader)throw Error('1行目はCSVひな形の見出しを使ってください。');
  const units=new Map();
  function powerOf(value){
    const n=Number(value);
    return /^\d+(?:\.\d{1,4})?$/.test(value)&&n>0&&n<=999999?n:null;
  }
  for(let i=1;i<lines.length;i++){
    if(!lines[i].trim())continue;
    const fields=[...(','+lines[i]).matchAll(/,(?:"((?:[^"]|"")*)"|([^,"]*))/g)];
    if(fields.length!==5||fields.map(match=>match[0]).join('')!==','+lines[i])throw Error((i+1)+'行目は5列で入力してください。');
    const clean=fields.map(match=>(match[1]??match[2]).replace(/""/g,'"').trim());
    const [order,name,powerText,itemName,extraText]=clean;
    const id=Number(order),power=powerOf(powerText);
    const item=Object.keys(itemNames).find(key=>itemNames[key]===itemName);
    const extra=item==='summon'?powerOf(extraText):5;
    if(!/^\d+$/.test(order)||id<1||id>100||units.has(id))throw Error((i+1)+'行目の出陣順が重複、または範囲外です。');
    if(power===null)throw Error((i+1)+'行目の実力は億単位の数字で入力してください（小数4桁まで）。');
    if(!item)throw Error((i+1)+'行目のアイテム名をひな形に合わせてください。未装備なら「なし」と入力してください。');
    if(extra===null)throw Error((i+1)+'行目の神兵降臨の追加実力を入力してください。');
    if(item!=='summon'&&extraText)throw Error((i+1)+'行目の追加実力は空欄にしてください（神兵降臨のみ入力）。');
    units.set(id,{...makeUnit(power,id,item,extra),name});
  }
  if(!units.size)throw Error('名士を1人以上入力してください。');
  const ordered=[...units.values()].sort((a,b)=>a.id-b.id);
  if(ordered.some((unit,index)=>unit.id!==index+1))throw Error('出陣順は1から欠番なしで入力してください。');
  return ordered;
}

let csvDraft=null,csvReadNumber=0,csvNeedsApply=false;
$('csvFile').onchange=async event=>{
  const read=++csvReadNumber;
  const file=event.target.files[0];
  csvDraft=null;
  csvNeedsApply=Boolean(file);
  $('csvApply').disabled=true;
  $('csvReview').replaceChildren();
  $('csvStatus').textContent=file?'確認中…':'';
  if(!file)return;
  try{
    if(file.size>128000)throw Error('CSVは128KB以内にしてください。');
    const units=parseLineupCsv(await file.text());
    if(read!==csvReadNumber)return;
    csvDraft=units;
    $('csvStatus').textContent=`${units.length}人・合計${fmt(sum(units))}億を読み込みました。内容と反映先を確認してください。`;
    $('csvReview').innerHTML='<table><thead><tr><th>順</th><th>名士</th><th>実力（億）</th><th>アイテム</th><th>追加（億）</th></tr></thead><tbody>'+
      units.map(u=>`<tr><td>${u.id}</td><td>${escapeHTML(u.name)}</td><td>${u.power}</td><td>${itemNames[u.item]}</td><td>${u.item==='summon'?u.extra:'—'}</td></tr>`).join('')+'</tbody></table>';
    $('csvApply').disabled=false;
  }catch(error){
    if(read===csvReadNumber)$('csvStatus').textContent=error.message;
  }
};
$('csvApply').onclick=()=>{
  if(!csvDraft)return;
  const side=Number(value('csvSide'));
  teams[side]=csvDraft.map(unit=>({...unit}));
  if(side===1)$('mode').value='fixed';
  roster(side);reset();updateCondition();
  openFold($('lineup'+side));
  csvNeedsApply=false;
  resetReplayBattle();
  $('csvStatus').textContent=names[side]+'の出陣編成に'+teams[side].length+'人を反映しました。下の「自動対戦」でリプレイログを取れます。';
};
