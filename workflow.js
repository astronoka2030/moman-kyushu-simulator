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
  logRounds.push({
    round:battle.round,
    names:event.players.map(p=>p.name||'#'+p.id),
    before:event.before,
    after:event.players.map(p=>p.hp),
    remaining:battle.sides.map(remaining),
    events:event.events,
    result:outcome(battle)
  });
  $('openLog').disabled=false;
  $('logSummary').textContent=battle.round+'戦の記録があります。';
}
const logNumber=n=>fmt(n)+'億';
function roundEvents(row){
  return [...row.events,...(row.result===null?[]:[row.result===0?'引き分け':names[row.result===1?0:1]+'の勝利'])];
}
$('openLog').onclick=()=>{
  const last=logRounds.at(-1);
  if(!last)return;
  $('matchLogStatus').textContent=names.join(' × ')+' ／ '+last.round+'戦';
  $('copyStatus').textContent='';
  $('copyFallback').hidden=true;
  $('matchLogTable').innerHTML='<table><thead><tr><th>戦</th>'+
    names.map(name=>'<th>'+escapeHTML(name)+'</th>').join('')+
    '<th>発動・結果</th></tr></thead><tbody>'+logRounds.map(row=>
      '<tr><th>'+row.round+'</th>'+row.names.map((name,i)=>
        '<td><b>'+escapeHTML(name)+'</b><br>HP '+logNumber(row.before[i])+' → '+logNumber(row.after[i])+
        '<br><small>残り '+row.remaining[i]+'人</small></td>').join('')+
      '<td>'+roundEvents(row).map(escapeHTML).join('<br>')+'</td></tr>'
    ).join('')+'</tbody></table>';
  $('matchLog').showModal();
};
$('copyLog').onclick=async()=>{
  const copy=[names.join(' × '),...logRounds.map(row=>[
    '第'+row.round+'戦',
    ...row.names.map((name,i)=>names[i]+' '+name+' HP '+logNumber(row.before[i])+' → '+logNumber(row.after[i])+'（残り'+row.remaining[i]+'人）'),
    ...roundEvents(row)
  ].join(' ／ '))].join('\n');
  try{
    await navigator.clipboard.writeText(copy);
    $('copyStatus').textContent='戦闘ログをコピーしました。';
  }catch{
    const field=$('copyFallback');
    field.hidden=false;field.value=copy;field.focus();field.select();
    $('copyStatus').textContent='選択したログを端末のメニューからコピーできます。';
  }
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
  {name:'NoName',count:36,total:18600},{name:'天之川',count:35,total:25877.19}
];

function showOwnName(name){
  names[0]=name;
  document.querySelectorAll('[data-own]').forEach(el=>{el.textContent=name;});
  $('lineup0').querySelector('summary').textContent=name+'の出陣編成';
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
  const card=document.createElement('article');
  card.className='workflow-card';
  card.innerHTML=`<h3>${side?'相手同盟':'自分の同盟'}</h3>
    <div class="workflow-fields"><label>同盟名<input data-field="name" maxlength="32"></label>
    <label>出陣想定人数<input data-field="count" type="number" min="1" max="100"></label>
    <label>合計繁栄度（億）<input data-field="total" type="number" min="0.01" step="any"></label></div>
    <details><summary>個別の繁栄度を入れる（任意）</summary>
    <p>出陣を想定するメンバーの数値がそろうと、仮想編成の強弱が実態に近づきます。1行1人で、名前を入れる場合は「名前,繁栄度」。</p>
    <label>個別繁栄度（億）<textarea data-field="members" rows="5" placeholder="1273.37&#10;1482.09"></textarea></label>
    <label>同盟名簿のスクショ（最大6枚）<input type="file" data-field="photos" accept="image/*" multiple></label>
    <p data-field="photo-status" role="status"></p><div data-field="photo-rows"></div></details>
    <p data-field="estimate" aria-live="polite"></p><button type="button" data-field="apply">推定編成を反映</button>
    <p data-field="status" role="status"></p>`;
  $('allianceCards').append(card);
  const field=key=>card.querySelector('[data-field="'+key+'"]');
  const profile=Object.fromEntries(['name','count','total','members'].map(key=>[key,field(key)]));
  profiles.push(profile);
  for(const key of ['name','count','total','members']) profile[key].value=preset[key]??'';
  function estimate(){
    const entries=readProsperityEntries(profile.members.value);
    return estimateAlliance(profile.count.valueAsNumber,profile.total.valueAsNumber,entries);
  }
  function draw(){
    try{
      const result=estimate();
      field('estimate').textContent='推定総実力 約'+fmt(result.total)+'億 ／ '+(result.estimated.length?'個別繁栄度を使用':'同盟の合計繁栄度を使用');
      field('apply').disabled=false;
    }catch(error){
      field('estimate').textContent=error.message;
      field('apply').disabled=true;
    }
  }
  card.oninput=draw;
  field('apply').onclick=()=>{
    const result=estimate(), count=profile.count.valueAsNumber;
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
    roster(side);reset();updateCondition();storeProfiles();saveLineups();
    field('status').textContent=name+'の推定編成を②に反映しました。④ではこの編成を使います。';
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
  const card=document.createElement('article');
  card.className='workflow-card';
  card.innerHTML='<h3></h3><div class="workflow-fields">'+itemKeys.map(key=>
    '<label>'+itemNames[key]+'（人）<input type="number" data-item="'+key+'" min="0" step="1"></label>'
  ).join('')+'<label>追加名士の実力（億）<input type="number" data-extra min=".01" step="any" value="5"></label></div>'+
    '<p data-none></p><button type="button">人数どおりにランダム割り当て</button><p role="status"></p>';
  $('itemCards').append(card);
  const fields=Object.fromEntries(itemKeys.map(key=>[key,card.querySelector('[data-item="'+key+'"]')]));
  const extra=card.querySelector('[data-extra]');
  const button=card.querySelector('button');
  const read=()=>Object.fromEntries(itemKeys.map(key=>[key,fields[key].valueAsNumber]));
  function refresh(sync){
    if(sync){
      for(const key of itemKeys)fields[key].value=teams[side].filter(unit=>unit.item===key).length;
    }
    card.querySelector('h3').textContent=names[side]+' ／ '+teams[side].length+'人';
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
      roster(side);reset();updateCondition();
      status.textContent='割り当てました。もう一度押すと同じ人数で抽選し直します。';
      button.textContent='同じ人数でランダム更新';
    }catch(error){status.textContent=error.message;}
  };
  refresh(true);
  return refresh;
}

$('currentOnly').onclick=()=>analyze(false,true);
mountAlliance(0);mountAlliance(1);
if(savedProfiles[0]?.ownName)showOwnName(savedProfiles[0].ownName);
const updateItemCards=[mountItemCard(0),mountItemCard(1)];
const renderRoster=roster;
roster=function(side){
  renderRoster(side);
  updateItemCards[side](true);
};
roster(0);roster(1);reset();heat();updateCondition();
