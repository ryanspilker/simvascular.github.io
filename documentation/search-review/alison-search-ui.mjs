import {packageMentionResults,packageMentionExcerpt} from './remainder-mention-gate.mjs?v=a009e62ba898';
import {selectPilotRecords} from './scope-index.mjs?v=19ceec7d5b50';
import {taskNavigation,excludedClinicalQuery} from './task-navigation.mjs?v=79786a2ccb79';

const RESULT_LIMIT=2;
const EXAMPLES=['boundary layer mesh','steady flow simulation','Save less visualization data'];
const RECENT_KEY='simvascular.documentation.recent-searches.v1';
const LOCAL_TOPICS=[
 {query:/^(?:pulsatile|unsteady)(?:\s+(?:flow|cfd|simulation))?$/i,scope:'svMultiPhysics',title:'Pulsatile CFD',paths:[['/documentation/multi_physics.html#cfd_ug_example_2_intro','Unsteady simulation with RCR outlet boundary conditions']]},
 {query:/^rigid(?:[ -]wall(?:\s+cfd)?)?$/i,scope:'svMultiPhysics',title:'Rigid-wall CFD',paths:[['/documentation/multi_physics.html#cfd_ug_equations','Adding the fluid equation in the steady CFD example']]}
];

function searchSuggestions(input,submit,topics){
 const group=document.getElementById('query-and-examples');
 const panel=document.getElementById('query-examples');
 const recent=document.getElementById('recent-searches');
 const recentList=document.getElementById('recent-queries');
 let dismissed=false;
 let entries=[];
 function clean(entries){
  if(!Array.isArray(entries))return [];
  return entries.filter(entry=>entry&&typeof entry.query==='string'&&entry.query.trim()&&
   entry.query.length<=input.maxLength&&topics.has(entry.context)).slice(0,5);
 }
 try{entries=clean(JSON.parse(localStorage.getItem(RECENT_KEY)||'[]'));}catch{}
 function save(){
  try{localStorage.setItem(RECENT_KEY,JSON.stringify(entries));}catch{}
 }
 function buttonFor(entry,label){
  const button=document.createElement('button');
  button.type='button';
  button.textContent=label;
  button.addEventListener('click',()=>submit(entry));
  return button;
 }
 for(const query of EXAMPLES){
  const item=document.createElement('li');
  item.append(buttonFor({query,context:'all'},query));
  document.getElementById('example-queries').append(item);
 }
 function renderRecent(){
  recentList.replaceChildren();
  recent.hidden=!entries.length;
  for(const entry of entries){
   const item=document.createElement('li');
   const label=entry.context==='all'?entry.query:`${entry.query} · ${entry.context}`;
   const button=buttonFor(entry,label);
   const remove=document.createElement('button');
   remove.className='remove-recent';
   remove.type='button';
   remove.textContent='×';
   remove.setAttribute('aria-label','Remove recent search: '+label);
   remove.addEventListener('click',()=>{
    const index=entries.indexOf(entry);
    entries.splice(index,1);
    save();
    renderRecent();
    (recentList.children[index]?.lastElementChild||recentList.lastElementChild?.lastElementChild||input).focus();
   });
   item.append(button,remove);
   recentList.append(item);
  }
 }
 function remember(query,context){
  entries=[{query,context},...entries.filter(entry=>
   entry.context!==context||entry.query.toLowerCase()!==query.toLowerCase())].slice(0,5);
  save();
  renderRecent();
 }
 function update(){
  panel.hidden=Boolean(input.value)||dismissed;
 }
 input.addEventListener('focus',()=>{dismissed=false;update();});
 input.addEventListener('input',()=>{dismissed=false;update();});
 group.addEventListener('keydown',event=>{
  if(panel.hidden||(event.target!==input&&!panel.contains(event.target)))return;
  if(event.key==='Escape'){
   event.preventDefault();
   input.focus();
   dismissed=true;
   update();
  }else if(event.key==='ArrowDown'||event.key==='ArrowUp'){
   const buttons=[...panel.querySelectorAll('button')].filter(button=>!button.closest('[hidden]'));
   const current=buttons.indexOf(document.activeElement);
   if(current<0&&event.key==='ArrowUp')return;
   event.preventDefault();
   const next=event.key==='ArrowDown'?Math.min(current+1,buttons.length-1):current-1;
   (buttons[next]||input).focus();
  }
 });
 renderRecent();
 return {update,remember,reset(){dismissed=false;update();}};
}

// Canonical-destination UI. All text is authored excerpt data, never HTML answers.
export function initializeSearch(base,{indexPath='search-records.json?v=41eeadce7b8e'}={}){
 const $=id=>document.getElementById(id),input=$('query'),context=$('context'),status=$('search-status'),list=$('search-results'),choices=$('context-choices');
 const form=$('search-form');
 const allTopics=$('search-all');
 const searchScope=$('search-scope');
 const expand=$('expand-results');
 const contents=$('documentation-outline');
 const linkedRows=new Map();
 for(const row of contents.querySelectorAll('li[data-contents-row]')){
  for(const {href} of row.querySelectorAll('a')){
   if(!href)continue;
   const previous=linkedRows.get(href);
   linkedRows.set(href,previous===undefined||previous===row?row:null);
  }
 }
 let engine,index,outline,loading,timer,selectedRecords,packageRegistry,failed=false,outsideScope=false;
 const topics=new Set([...context.options].map(option=>option.value));
 const suggestions=searchSuggestions(input,entry=>{
  input.value=entry.query;
  context.value=entry.context;
  input.focus();
  submit();
 },topics);

 const narrow=matchMedia('(max-width: 768px)');
 function placeExpandControl(){
  const inOrder=narrow.matches?expand.nextElementSibling===list:list.nextElementSibling===expand;
  if(inOrder)return;
  // Move the same button so reading order and keyboard order match the layout.
  const hadFocus=document.activeElement===expand;
  if(narrow.matches)list.before(expand);
  else list.after(expand);
  if(hadFocus)expand.focus({preventScroll:true});
 }
 narrow.addEventListener('change',placeExpandControl);
 placeExpandControl();

 function expandResults(){
  for(const item of list.children)item.hidden=false;
  expand.hidden=true;
 }
 expand.addEventListener('click',()=>{
  expandResults();
  list.querySelector('a')?.focus({preventScroll:true});
 });
 function compactResults(selected){
  const results=Array.from(list.children);
  if(results.length<=RESULT_LIMIT)return;
  const selectedIndex=results.indexOf(selected);
  const kept=selectedIndex>=RESULT_LIMIT?[...results.slice(0,RESULT_LIMIT-1),selected]:results.slice(0,RESULT_LIMIT);
  displayCompactResults(results,kept);
 }
 function displayCompactResults(results,kept){
  for(const item of results)item.hidden=!kept.includes(item);
  expand.textContent=`Show all ${results.length} results`;
  expand.hidden=false;
 }
 function resultPresentation(){
  if(expand.hidden)return null;
  const results=Array.from(list.children);
  return {total:results.length,visible:results.flatMap((item,index)=>item.hidden?[]:[index])};
 }
 function restoreResultPresentation(saved){
  if(saved===null){
   if(!expand.hidden)expandResults();
   return;
  }
  const results=Array.from(list.children);
  if(saved?.total!==results.length||!Array.isArray(saved.visible)||saved.visible.length!==RESULT_LIMIT||
     new Set(saved.visible).size!==RESULT_LIMIT||!saved.visible.every(index=>Number.isInteger(index)&&results[index]))return;
  const current=resultPresentation();
  if(current?.visible.join()===saved.visible.join())return;
  displayCompactResults(results,saved.visible.map(index=>results[index]));
 }

 const state=()=>{const u=new URL(location.href);input.value=u.searchParams.get('q')||'';const requested=u.searchParams.get('context')||'all';context.value=requested;outsideScope=requested!=='all'&&context.value!==requested;if(outsideScope)context.value='all';};
 const address=(push=false)=>{
  const u=new URL(location.href);
  input.value.trim()?u.searchParams.set('q',input.value.trim()):u.searchParams.delete('q');
  context.value==='all'?u.searchParams.delete('context'):u.searchParams.set('context',context.value);
  if(u.href!==location.href)history[push?'pushState':'replaceState']({},'',u);
 };
 const load=()=>loading||=Promise.all([import('./engine/adapter.mjs?v=6b35a4189c6a'),fetch(new URL(indexPath,base)).then(r=>{if(!r.ok)throw Error('Index unavailable');return r.json();}),fetch(new URL('alison-outline-map.json?v=289a04b0450e',base)).then(r=>{if(!r.ok)throw Error('Outline unavailable');return r.json();}),fetch(new URL('pilot-scope.json?v=fb0108109e5e',base)).then(r=>{if(!r.ok)throw Error('Scope unavailable');return r.json();}),fetch(new URL('capability-links.json?v=93fe1eb885c8',base)).then(r=>r.ok?r.json():null).catch(()=>null)]).then(([e,d,m,s,registry])=>{const records=selectPilotRecords(d,m,s);selectedRecords=records;packageRegistry=registry;if(m.source_commit!==d.source_commit||records.some(r=>!/^source-[a-f0-9]{16}$/.test(m.documents[r.source_id]?.outline_anchor)||document.getElementById(m.documents[r.source_id]?.outline_anchor)?.dataset.sourceId!==r.source_id||m.documents[r.source_id]?.source_sha256!==r.source_sha256||m.documents[r.source_id]?.source_path!==r.source||m.documents[r.source_id]?.website_url!==r.original_url))throw Error('Outline/source binding mismatch');engine=e;outline=m;index=e.createIndex(records);}).catch(()=>{failed=true;});
 function locationNote(r){
  const group=document.createElement('div');
  group.className='result-location';
  const note=document.createElement('small');
  note.className='outline-location';
  const source=outline.documents[r.source_id];
  const anchor=$(source?.outline_anchor);
  const target=linkedRows.get(r.href)||anchor?.closest('li[data-contents-row]');
  if(!target||!contents.contains(target)){
   note.textContent='No matching location in the current contents.';
   group.append(note);
   return group;
  }
  const jump=document.createElement('button');
  jump.type='button';
  jump.className='contents-jump';
  jump.dataset.outlineTarget=target.id;
  jump.dataset.outlineHref=r.href;
  jump.textContent='Show in contents';
  jump.setAttribute('aria-label',`Show in contents: ${r.title}`);
  note.textContent=target.dataset.trail;
  group.append(jump,note);
  return group;
 }
 function destinationText(r){return (r.draft_excerpt?'Draft excerpt · ':'')+'Opens: '+(r.destination_precision==='authored_section'?'the matching authored section':r.destination_precision==='authored_parent_section'?'its parent section; the excerpt is within it':'a broader source section; use Find on the page')+' · '+r.context+(r.token?' · '+r.token:'')+(r.draft_excerpt?' · Published link shows the base version':'')+(outline.documents[r.source_id].applicability_note?' · '+outline.documents[r.source_id].applicability_note:'');}
 function render(){
  const navigation=$('task-navigation');if(navigation){navigation.replaceChildren();navigation.hidden=true;}
  list.replaceChildren();expand.hidden=true;choices.replaceChildren();choices.hidden=true;const q=input.value.trim();
  const scoped=context.value!=='all';
  searchScope.classList.toggle('is-filtered',scoped);
  allTopics.hidden=!scoped;
  if(outsideScope){status.textContent='Choose a listed topic or browse the contents for this subject.';return;}
  if(!q){status.textContent='';return;}
  if(failed){status.textContent='Search is unavailable. You can still browse the contents below.';return;}
  if(!index){status.textContent='Loading search…';return;}
  const matches=packageRegistry?packageMentionResults(selectedRecords,packageRegistry,q,context.value):null;const result=matches===null?engine.search(index,q,{context:context.value,limit:8,variant:new URL(location.href).searchParams.get('ranking')==='candidate'?'candidate':'baseline'}):{intent:'registered-package-mention',results:matches};const packageName=matches===null?null:packageRegistry.links.find(r=>r.status==='active'&&r.package_name.replace(/\s+/g,'').toLowerCase()===q.replace(/\s+/g,'').toLowerCase()).package_name;
  const messages={'exact-setting-not-found':'No exact setting or identifier with that name was found in this topic. Check the spelling, choose another topic, or use the contents below.','empty':'Enter a word or exact setting name.','no-terms':'Enter a word or exact setting name.','too-long':'Please use 240 characters or fewer.','unsupported-guarantee':'Search can find documentation, but cannot establish clinical safety or a diagnostic guarantee.'};
  if(navigation&&matches===null&&result.intent==='normal'){
   const topic=LOCAL_TOPICS.find(item=>item.query.test(q)&&(context.value==='all'||context.value===item.scope));
   if(topic){
    const title=document.createElement('h2'),kind=document.createElement('small'),routes=document.createElement('ul');
    title.textContent=topic.title;
    kind.textContent='Suggested reading';
    navigation.append(title,kind);
    if(topic.note){const p=document.createElement('p');p.textContent=topic.note;navigation.append(p);}
    for(const [path,label] of topic.paths){
     const li=document.createElement('li'),a=document.createElement('a');
     a.href=new URL(path,'https://simvascular.github.io');a.textContent=label;
     if(!linkedRows.get(a.href))continue;
     li.append(a,locationNote({href:a.href,title:label}));routes.append(li);
    }
    if(routes.children.length){navigation.append(routes);navigation.hidden=false;}else navigation.replaceChildren();
   }
  }
  if(navigation&&matches===null&&result.intent==='normal'){
   for(const group of taskNavigation(selectedRecords,outline,q,{context:context.value})){
    const heading=document.createElement('h2'),kind=document.createElement('small'),note=document.createElement('p'),routes=document.createElement('ul');
    heading.textContent=group.title;kind.textContent='Suggested reading';note.textContent=group.note;
    for(const route of group.routes){const li=document.createElement('li'),a=document.createElement('a');a.textContent=route.label;a.href=route.record.href;li.append(a,locationNote(route.record));routes.append(li);}
    navigation.append(heading,kind,note,routes);navigation.hidden=false;
   }
  }
  if(messages[result.intent]){
   status.textContent=(scoped?`In ${context.value}: `:'')+messages[result.intent];
   if(result.intent==='exact-setting-not-found'&&result.related_results?.length){
    status.textContent+=' Related authored text matches, not exact identifier matches:';
    for(const r of result.related_results){const li=document.createElement('li'),a=document.createElement('a'),p=document.createElement('p');a.href=r.href;a.textContent=r.title;p.textContent=engine.excerpt(r.text,q);const destination=document.createElement('small');destination.textContent=destinationText(r);li.append(a,locationNote(r),p,destination);list.append(li);}
   }
   return;
  }
  if(result.context_options?.length&&context.value==='all'){
   choices.hidden=false;
   for(const option of result.context_options){const b=document.createElement('button');b.type='button';b.textContent=option.context;b.onclick=()=>{context.value=option.context;address(true);run();context.focus();};choices.append(b);}
  }
  status.textContent=result.results.length?(scoped?`Results in ${context.value}.`:''):(scoped?`No matches in ${context.value}.`:'No matches. Try a shorter term or browse the contents.');
  if(result.intent==='registered-package-mention')status.textContent=result.results.length?'Authored passages naming this software project.':'No indexed passage names this software project in this topic. The related software link opens separate project documentation.';
  if(result.intent==='ambiguous'&&context.value==='all')status.textContent='This term spans several topics. Choose one above or make the search more specific.';
  if(result.intent==='normal'&&excludedClinicalQuery(q))status.textContent='Search does not cover clinical case instructions. Browse Clinical Examples in the contents.';
  const shown=new Set();
  for(const r of result.results){
   if(shown.has(r.href))continue;shown.add(r.href);
   const li=document.createElement('li'),a=document.createElement('a'),p=document.createElement('p'),meta=document.createElement('small');
   a.href=r.href;a.textContent=r.title;
   p.textContent=packageName?packageMentionExcerpt(r.text,packageName):engine.excerpt(r.text,q);
   meta.textContent=destinationText(r);
   li.append(a);
   if(r.phrase_match_reason?.authored_excerpt){const reason=document.createElement('small');reason.className='match-reason';reason.textContent='Matched phrase in documentation: “'+r.phrase_match_reason.authored_excerpt+'”.';li.append(reason);}
   li.append(locationNote(r),p,meta);list.append(li);
  }
 }
 async function run(){
  suggestions.update();
  render();
  if(outsideScope)return;
  if(input.value.trim()&&!index&&!failed){await load();render();}
  compactResults();
 }
 function submit(){
  outsideScope=false;clearTimeout(timer);address(true);
  rememberCurrent();
  return run();
 }
 function rememberCurrent(){
  const query=input.value.trim();
  if(query)suggestions.remember(query,context.value);
 }
 form.addEventListener('submit',event=>{event.preventDefault();submit();});
 input.addEventListener('input',()=>{
  outsideScope=false;clearTimeout(timer);address();compactResults();timer=setTimeout(run,180);
 });
 input.addEventListener('focus',()=>load(),{once:true});
 context.addEventListener('change',()=>{outsideScope=false;address(true);run();});
 allTopics.addEventListener('click',()=>{context.value='all';submit();input.focus({preventScroll:true});});
 $('clear-search').onclick=()=>{
  outsideScope=false;clearTimeout(timer);input.value='';context.value='all';address();render();suggestions.reset();input.focus();
 };
 function restoreFromUrl(){clearTimeout(timer);state();suggestions.reset();return run();}
 state();
 const ready=run();
 return{input,context,ready,compactResults,resultPresentation,restoreResultPresentation,restoreFromUrl,rememberCurrent};
}
