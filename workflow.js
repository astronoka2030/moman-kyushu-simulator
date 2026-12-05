'use strict';

const prosperityRate = .0263;
const itemKeys = ['boost','summon','decoy','last'];
const logRounds = [];

function clearMatchLog(){
  logRounds.length=0;
  $('logSummary').textContent='戦闘ログはまだありません。';
  $('openLog').disabled=true;
}
function recordMatchRound(event,battle){
  logRounds.push(matchRound(event,battle));
  $('openLog').disabled=false;
  $('logSummary').textContent=battle.round+'戦の記録があります。';
}
function matchRound(event,battle){
  return {
    round:battle.round,
    names:event.players.map(p=>p.name||'#'+p.id),
    before:event.before,
    after:event.players.map(p=>p.hp),
    remaining:battle.sides.map(remaining),
    events:event.events,
    result:outcome(battle)
  };
}
const logNumber=n=>fmt(n)+'億';
function roundEvents(row,labels){
  return [...row.events,...(row.result===null?[]:[row.result===0?'引き分け':labels[row.result===1?0:1]+'の勝利'])];
}
let displayedLog;
$('openLog').onclick=()=>showMatchLog(logRounds,names);
function showMatchLog(rounds,labels){
  const last=rounds.at(-1);
  if(!last)return;
  displayedLog={rounds:rounds.slice(),labels:labels.slice()};
  $('matchLogStatus').textContent=labels.join(' × ')+' ／ '+last.round+'戦';
  $('copyStatus').textContent='';
  $('copyFallback').hidden=true;
  $('matchLogTable').innerHTML='<table><thead><tr><th>戦</th>'+
    labels.map(name=>'<th>'+escapeHTML(name)+'</th>').join('')+
    '<th>発動・結果</th></tr></thead><tbody>'+rounds.map(row=>
      '<tr><th>'+row.round+'</th>'+row.names.map((name,i)=>
        '<td><b>'+escapeHTML(name)+'</b><br>HP '+logNumber(row.before[i])+' → '+logNumber(row.after[i])+
        '<br><small>残り '+row.remaining[i]+'人</small></td>').join('')+
      '<td>'+roundEvents(row,labels).map(escapeHTML).join('<br>')+'</td></tr>'
    ).join('')+'</tbody></table>';
  $('matchLog').showModal();
};
$('copyLog').onclick=async()=>{
  const {rounds,labels}=displayedLog;
  const copy=[labels.join(' × '),...rounds.map(row=>[
    '第'+row.round+'戦',
    ...row.names.map((name,i)=>labels[i]+' '+name+' HP '+logNumber(row.before[i])+' → '+logNumber(row.after[i])+'（残り'+row.remaining[i]+'人）'),
    ...roundEvents(row,labels)
  ].join(' ／ '))].join('\n');
  await copyText(copy,'copyStatus','copyFallback','戦闘ログ');
};

async function copyText(text,statusId,fallbackId,label){
  const status=$(statusId), field=$(fallbackId);
  try{
    await navigator.clipboard.writeText(text);
    field.hidden=true;
    status.textContent=label+'をコピーしました。';
  }catch{
    field.hidden=false;field.value=text;field.focus();field.select();
    field.setSelectionRange(0,text.length);
    status.textContent='選択した'+label+'を端末のメニューからコピーできます。';
  }
}

$('copyGeminiPrompt').onclick=()=>{
  const text=[...$('geminiPrompt').querySelectorAll('p,li')].map(el=>
    (el.tagName==='LI'?'・':'')+el.textContent.trim()
  ).join('\n');
  return copyText(text,'geminiCopyStatus','geminiCopyFallback','Geminiへの指示文');
};

function readProsperityEntries(raw){
  return raw.split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map((line,index)=>{
    const cells=line.split(/[\t,]/).map(s=>s.trim());
    const amount=cells.at(-1).replace(/億$/,'');
    if(cells.length>2||!/^\d+(\.\d+)?$/.test(amount)||Number(amount)<=0||Number(amount)>999999){
      throw Error((index+1)+'行目の繁栄度を確認してください。');
    }
    return {name:cells.length===2?cells[0]:'',amount:+amount};
  });
}

function estimateAlliance(count,total,entries){
  if(!Number.isInteger(count)||count<1||count>100||!Number.isFinite(total)||total<=0||total>999999){
    throw Error('人数は1〜100人、合計繁栄度は億単位で入力してください。');
  }
  if(entries.length&&entries.length!==count)throw Error('個別繁栄度は出陣人数と同じ件数で入力してください。');
  const estimated=entries.length
    ?entries.map(row=>({...row,power:Math.max(.01,Math.round(row.amount*prosperityRate*100)/100)}))
    :[];
  return {estimated,total:estimated.length?sum(estimated):Math.max(count*.01,Math.round(total*prosperityRate*100)/100)};
}

function randomItems(units,counts,extra,random){
  let total=0;
  const pool=[];
  for(const item of itemKeys){
    const count=counts[item];
    if(!Number.isInteger(count)||count<0||count>units.length)throw Error('アイテム人数は0以上の整数で入力してください。');
    total+=count;
    for(let i=0;i<count;i++)pool.push({item});
  }
  if(total>units.length)throw Error('アイテム人数の合計が出陣人数を超えています。');
  if(counts.summon&&(!Number.isFinite(extra)||extra<.01||extra>999999))throw Error('神兵降臨の追加名士の実力を入力してください。');
  while(pool.length<units.length)pool.push({item:'none'});
  const shuffled=arrange(pool,'random',random);
  return units.map((u,i)=>({...u,item:shuffled[i].item,extra:shuffled[i].item==='summon'?extra:u.extra}));
}

const profileKey='kyushu-estimate-profiles';
let savedProfiles=[];
try{savedProfiles=JSON.parse(localStorage.getItem(profileKey))||[];}catch{}
const profiles=[];
const profileDefaults=[
  {name:'NoName',count:36,total:18600},{name:'対戦相手',count:35,total:25877.19}
];

function showOwnName(name){
  names[0]=name;
  document.querySelectorAll('[data-own]').forEach(el=>{el.textContent=name;});
  $('lineup0').querySelector('summary').textContent=name+'の出陣編成を見てみる';
  $('csvSide').options[1].textContent=name;
  $('importSide').options[0].textContent=name;
}
function storeProfiles(){
  try{
    localStorage.setItem(profileKey,JSON.stringify(profiles.map(p=>({name:p.name.value,count:p.count.value,total:p.total.value,members:p.members.value,ownName:names[0]}))));
  }catch{}
}

function mountAlliance(side){
  const preset={...profileDefaults[side],...savedProfiles[side]};
  const card=document.createElement('details');
  card.open=true;
  const destination=side?'対戦相手':'自分の同盟';
  card.className='workflow-card';
  card.innerHTML=`<summary>${side?'相手同盟':'自分の同盟'}</summary>
    <div class="workflow-fields"><label>同盟名<input data-field="name" maxlength="32"></label>
    <label>出陣想定人数<input data-field="count" type="number" min="1" max="100"></label>
    <label>合計繁栄度（億）<input data-field="total" type="number" min="0.01" step="any"></label></div>
    <details><summary>一人ずつの繁栄度も入れてみる（任意）</summary>
    <p>出陣を想定するメンバーの数値がそろうと、仮想編成の強弱が実態に近づきます。1行1人で、名前を入れる場合は「名前,繁栄度」。個別繁栄度がある場合は、その件数と合計で出陣人数・合計繁栄度を更新します。</p>
    <label>個別繁栄度（億）<textarea data-field="members" rows="5" placeholder="1273.37&#10;1482.09"></textarea></label>
    <label>同盟名簿のスクショ（最大6枚）<input type="file" data-field="photos" accept="image/*" multiple></label>
    <p data-field="photo-status" role="status"></p><div data-field="photo-rows"></div></details>
    <p data-field="estimate" aria-live="polite"></p><p><small>②「出陣編成を整えてみる」の${destination}の出陣編成を、推定した編成に置き換えます。</small></p>
    <button type="button" data-field="apply">推定編成を反映</button>
    <p data-field="status" role="status"></p>`;
  $('allianceCards').append(card);
  const field=key=>card.querySelector('[data-field="'+key+'"]');
  const profile=Object.fromEntries(['name','count','total','members'].map(key=>[key,field(key)]));
  profiles.push(profile);
  for(const key of ['name','count','total','members']) profile[key].value=preset[key]??'';
  function estimate(){
    const entries=readProsperityEntries(profile.members.value);
    const count=entries.length||profile.count.valueAsNumber;
    const total=entries.length?entries.reduce((sum,row)=>sum+row.amount,0):profile.total.valueAsNumber;
    return {...estimateAlliance(count,total,entries),count,prosperityTotal:total};
  }
  function draw(){
    try{
      const result=estimate();
      field('estimate').textContent='推定総実力 約'+fmt(result.total)+'億 ／ '+result.count+'人 ／ '+(result.estimated.length?'個別繁栄度を使用':'同盟の合計繁栄度を使用');
      field('apply').disabled=false;
    }catch(error){
      field('estimate').textContent=error.message;
      field('apply').disabled=true;
    }
  }
  card.oninput=draw;
  field('apply').onclick=()=>{
    const result=estimate(), {count,prosperityTotal}=result;
    profile.count.value=count;
    profile.total.value=prosperityTotal;
    const name=profile.name.value.trim()||profileDefaults[side].name;
    const cfg={total:result.total,count,spread:.55,order:'keep',policy:'none',extra:5};
    teams[side]=result.estimated.length
      ?result.estimated.map((r,i)=>({...makeUnit(r.power,i+1),name:r.name}))
      :generate(cfg,rng(20261204+side));
    if(side){
      $('opponent').value=name;setOpponent();
      $('total').value=result.total;$('count').value=count;
    }else showOwnName(name);
    $('mode').value='fixed';
    roster(side);reset();resetReplayBattle();updateCondition();storeProfiles();saveLineups();
    const lineup=$('lineup'+side);
    const link=document.createElement('a');
    link.href='#'+lineup.id;
    link.textContent='② '+destination+'の出陣編成を見る';
    link.onclick=()=>openFold(lineup);
    field('status').textContent='推定編成を反映しました。下の「💡編成を試してみる」でもこの編成を使います。';
    field('status').append(document.createElement('br'),link);
  };
  mountProsperityPhotos(field('photos'),field('photo-rows'),field('photo-status'),values=>{
    profile.members.value=values.join('\n');
    profile.count.value=values.length;
    profile.total.value=String(Math.round(values.reduce((a,b)=>a+b,0)*100)/100);
    draw();
  });
  draw();
}

function mountItemCard(side){
  const label=()=>side?'対戦相手':names[0];
  const card=document.createElement('article');
  card.className='workflow-card';
  card.innerHTML='<h3></h3><div class="workflow-fields">'+itemKeys.map(key=>
    '<label>'+itemNames[key]+'（人）<input type="number" data-item="'+key+'" min="0" step="1"></label>'
  ).join('')+'<label>追加名士の実力（億）<input type="number" data-extra min=".01" step="any" value="5"></label></div>'+
    '<p data-none></p><button type="button">人数どおりにランダム割り当て</button><p role="status"></p>';
  $('itemCards'+side).append(card);
  const fields=Object.fromEntries(itemKeys.map(key=>[key,card.querySelector('[data-item="'+key+'"]')]));
  const extra=card.querySelector('[data-extra]');
  const button=card.querySelector('button');
  const read=()=>Object.fromEntries(itemKeys.map(key=>[key,fields[key].valueAsNumber]));
  function refresh(sync){
    if(sync){
      for(const key of itemKeys)fields[key].value=teams[side].filter(unit=>unit.item===key).length;
    }
    card.querySelector('h3').textContent=label()+' ／ '+teams[side].length+'人';
    const rest=teams[side].length-Object.values(read()).reduce((a,b)=>a+b,0);
    card.querySelector('[data-none]').textContent=Number.isNaN(rest)?'各アイテムの人数を入力':rest<0?'合計が出陣人数を超えています。':'アイテムなし '+rest+'人';
  }
  card.oninput=()=>refresh(false);
  button.onclick=()=>{
    const status=card.querySelector('[role=status]');
    try{
      validRosters();
      if(!teams[side].length)throw Error('先に②の編成を入力してください。');
      teams[side]=randomItems(teams[side],read(),extra.valueAsNumber,Math.random);
      $('mode').value='fixed';
      roster(side);reset();resetReplayBattle();updateCondition();
      const lineup=$('lineup'+side);
      const link=document.createElement('a');
      link.href='#'+lineup.id;
      link.textContent=label()+'の割り当て結果を見る';
      link.onclick=()=>openFold(lineup);
      const tally=[...itemKeys,'none'].filter(item=>teams[side].some(unit=>unit.item===item))
        .map(item=>itemNames[item]+' '+teams[side].filter(unit=>unit.item===item).length+'人').join('・');
      status.textContent='②「'+label()+'の出陣編成」のアイテム欄を更新しました。';
      status.append(document.createElement('br'),tally,document.createElement('br'),link);
      button.textContent='同じ人数でランダム更新';
    }catch(error){status.textContent=error.message;}
  };
  refresh(true);
  return refresh;
}

$('currentOnly').onclick=()=>analyze(false,true);
mountAlliance(0);mountAlliance(1);
if(savedProfiles[0]?.ownName)showOwnName(savedProfiles[0].ownName);
const updateItems=[0,1].map(mountItemCard);
const renderRoster=roster;
roster=function(side){
  renderRoster(side);
  updateItems[side](true);
};
roster(0);roster(1);reset();heat();updateCondition();

function compareReplay(own,enemy,settings,random){
  const base=finish(own,enemy,settings);
  const margin=b=>remaining(b.sides[0])-remaining(b.sides[1]);
  const better=(a,b)=>outcome(a)>outcome(b)||(outcome(a)===outcome(b)&&margin(a)>margin(b));
  const best=[null,null,null];
  const cards=own.map(({item,extra})=>({item,extra}));
  let wins=0;
  for(let i=0;i<240;i++){
    const changed=i%own.length;
    const alternatives=Object.keys(itemNames).filter(item=>item!==own[changed].item);
    const replacement=alternatives[Math.floor(i/own.length)%alternatives.length];
    const variants=[
      arrange(own,'random',random),
      arrange(cards,'random',random).map((card,j)=>({...own[j],...card})),
      own.map((u,j)=>j===changed?{...u,item:replacement}:u)
    ];
    variants.forEach((units,j)=>{
      const fight=finish(units,enemy,settings);
      if(j===0&&outcome(fight)===1)wins++;
      if(!best[j]||better(fight,best[j].fight))best[j]={units,fight};
    });
  }
  return {base,best,wins};
}

$('reviewReplay').onclick=()=>{
  const output=$('replayResults');
  output.replaceChildren();
  try{
    validRosters();
    if(teams.some(t=>!t.length))throw Error('両軍に名士を入力してください。');
    const [own,enemy]=teams.map(side=>side.map(u=>({...u})));
    const settings=rules(),labels=names.slice();
    const {base,best,wins}=compareReplay(own,enemy,settings,rng(seed()));
    const result=fight=>outcome(fight)===0?'引き分け':labels[outcome(fight)===1?0:1]+'の勝利';
    function add(title,entry){
      const {units,fight}=entry;
      const card=document.createElement('article');
      card.className='workflow-card';
      const h=document.createElement('h3');h.textContent=title;
      const description=document.createElement('p');
      description.textContent=result(fight)+' ／ 残り '+fight.sides.map((s,i)=>labels[i]+' '+remaining(s)+'人').join('・');
      const button=document.createElement('button');button.type='button';button.textContent='戦闘ログを見る';
      button.onclick=()=>{
        const rounds=[],battle=createBattle(units,enemy,settings);
        while(outcome(battle)===null)rounds.push(matchRound(step(battle,true),battle));
        showMatchLog(rounds,labels);
      };
      card.append(h,description,button);
      if(units!==own){
        const formation=document.createElement('details');
        formation.innerHTML='<summary>この案の出陣順とアイテムを見る</summary><ol>'+units.map(u=>
          '<li>'+escapeHTML(u.name||'#'+u.id)+' ／ '+itemNames[u.item]+(u.item==='summon'?'（追加 '+fmt(u.extra)+'億）':'')+'</li>'
        ).join('')+'</ol>';
        card.append(formation);
      }
      output.append(card);
    }
    add('元の編成', {units:own,fight:base});
    const hint=document.createElement('p');
    hint.textContent='順番だけ変えた240案のうち、'+wins+'案で自分側が勝利。'+
      (outcome(base)!==1&&best.some(entry=>outcome(entry.fight)===1)
        ?'同じ相手に勝てる変更案が見つかりました。下の勝利案で、誰の順番やアイテムが変わったか確認できます。'
        :outcome(base)===1?'元の編成で勝利。候補案の残り人数と戦闘ログを見比べられます。':'今回試した範囲では、勝利に変わる案は見つかりませんでした。');
    output.append(hint);
    ['出陣順だけ変更','アイテムを持つ名士を入れ替え（種類別の個数は同じ）','アイテム1人分を変更（個数も変わる）'].forEach((title,i)=>add(title,best[i]));
  }catch(error){output.textContent=error.message;}
};

const replayRounds=[];
let replayBattle,replayTimer,replayLabels;
function pauseReplayBattle(){
  clearInterval(replayTimer);
  replayTimer=null;
  $('replayAuto').textContent=replayBattle?'自動対戦を再開':'自動対戦';
}
function renderReplayArena(){
  const sides=replayBattle?.sides;
  $('replayArena').innerHTML=(replayLabels||names).map((name,i)=>{
    const fighter=sides&&current(sides[i]);
    return '<div><b>'+escapeHTML(name)+'</b><br>残存 '+(sides?remaining(sides[i]):teams[i].length)+'人'+
      (fighter?'<br>'+escapeHTML(fighter.name||'#'+fighter.id)+' ／ '+fighter.streak+'連勝<br>HP '+logNumber(fighter.hp):'')+'</div>';
  }).join('');
}
function resetReplayBattle(){
  replayBattle=null;
  replayLabels=null;
  replayRounds.length=0;
  pauseReplayBattle();
  $('replayAuto').disabled=false;
  $('replayLog').disabled=true;
  $('replayBattleStatus').textContent='対戦待機中';
  renderReplayArena();
}
function advanceReplayBattle(){
  const event=step(replayBattle,true);
  if(event)replayRounds.push(matchRound(event,replayBattle));
  const result=outcome(replayBattle);
  renderReplayArena();
  $('replayLog').disabled=!replayRounds.length;
  const status='第'+replayBattle.round+'戦';
  if(result===null){$('replayBattleStatus').textContent=status;return;}
  pauseReplayBattle();
  $('replayAuto').textContent='自動対戦';
  $('replayAuto').disabled=true;
  $('replayBattleStatus').textContent=status+'で決着 ／ '+(result===0?'引き分け':replayLabels[result===1?0:1]+'の勝利')+'。ログを確認できます。';
}
$('replayAuto').onclick=()=>{
  if(replayTimer){pauseReplayBattle();return;}
  try{
    if(csvNeedsApply)throw Error('選んだCSVをまだ反映していません。上の読み込み結果を確認してください。');
    if(!replayBattle){
      validRosters();
      if(teams.some(team=>!team.length))throw Error('両軍の出陣編成を入力してください。');
      replayLabels=names.slice();
      replayBattle=createBattle(...teams,rules());
    }
    $('replayAuto').textContent='一時停止';
    replayTimer=setInterval(advanceReplayBattle,520);
    advanceReplayBattle();
  }catch(error){$('replayBattleStatus').textContent=error.message;}
};
$('replayReset').onclick=resetReplayBattle;
$('replayLog').onclick=()=>showMatchLog(replayRounds,replayLabels);
resetReplayBattle();

const foldAnimations=new WeakMap();

function openFold(panel){
  for(let current=panel;current;current=current.parentElement?.closest('details')){
    foldAnimations.get(current)?.animation.cancel();
    current.open=true;
  }
}

for(const panel of document.querySelectorAll('details')){
  const summary=panel.querySelector(':scope > summary');
  const footer=document.createElement('div');
  footer.className='fold-footer';
  const close=document.createElement('button');
  close.type='button';
  close.textContent='閉じる';
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  function toggleFold(open,fromFooter=false){
    const start=panel.getBoundingClientRect().height;
    foldAnimations.get(panel)?.animation.cancel();
    if(fromFooter){
      summary.focus({preventScroll:true});
      summary.scrollIntoView({block:'nearest',behavior:reducedMotion.matches?'auto':'smooth'});
    }
    panel.open=open;
    const end=panel.getBoundingClientRect().height;
    if(reducedMotion.matches||!panel.animate||start===end)return;
    // Keep the content visible until the closing animation completes.
    panel.open=true;
    const animation=panel.animate(
      [{height:start+'px',overflow:'clip'},{height:end+'px',overflow:'clip'}],
      {duration:300,easing:'cubic-bezier(.25,.8,.25,1)'}
    );
    foldAnimations.set(panel,{animation,open});
    animation.onfinish=()=>{
      foldAnimations.delete(panel);
      panel.open=open;
      if(fromFooter)summary.scrollIntoView({block:'nearest'});
    };
    animation.oncancel=()=>{
      if(foldAnimations.get(panel)?.animation===animation)foldAnimations.delete(panel);
    };
  }
  summary.addEventListener('click',event=>{
    if(event.defaultPrevented)return;
    event.preventDefault();
    toggleFold(!(foldAnimations.get(panel)?.open??panel.open));
  });
  close.onclick=()=>toggleFold(false,true);
  footer.append(close);
  panel.append(footer);
}

function openLinkedFold(){
  const target=document.getElementById(location.hash.slice(1));
  const panel=target?.closest('details');
  if(panel)openFold(panel);
}
window.addEventListener('hashchange',openLinkedFold);
document.querySelector('nav').addEventListener('click',event=>{
  const link=event.target.closest('a');
  const panel=link&&document.getElementById(link.hash.slice(1));
  if(panel?.matches('details'))openFold(panel);
});
openLinkedFold();

$('resetResults').onclick=()=>{
  if(job){
    $('resetOptionsStatus').textContent='試行を中止してからリセットしてください。';
    return;
  }
  reset();
  resetReplayBattle();
  $('results').replaceChildren();
  $('trialProgress').hidden=true;
  $('trialProgress').value=0;
  $('status').textContent='比較すると、勝数と推定勝率がここに表示されます。';
  $('resetOptionsStatus').textContent='対戦ログと比較結果をリセットしました。';
};

$('restoreSaved').onclick=()=>{
  if(confirm('現在の未保存の変更を破棄して、最後に保存した状態に戻しますか？'))location.reload();
};

$('resetAll').onclick=()=>{
  if(!confirm('保存した同盟情報・出陣編成・試行条件を削除し、初期状態に戻しますか？'))return;
  try{
    localStorage.removeItem(profileKey);
    localStorage.removeItem(storageKey);
    location.reload();
  }catch{
    $('resetOptionsStatus').textContent='保存データを削除できませんでした。';
  }
};
