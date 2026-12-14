import {savedPatches, savePatches, forgetPatches} from './storage.ts';
import {PanelMotion} from './motion.ts';
import {droppedItems, patchInputs, type ImportItem} from './imports.ts';
import {value, compare, byteDifferences, jsonReport, markdownReport, hex, regions, type Patch, type Value} from './patch.ts';
import {groups, referenceURL} from './schema.ts';
import {Library, location, titleOf, sourceOf, unpack} from './library.ts';
import {stage, setup, panelControls, routeLabels, startPanel, moveRoute, selectRoute, targetOf, shiftFunctions, globalFunctions, keys, type Mode} from './panel.ts';
import {coefficientNote, destinations, desktopInit, matrixNote} from './desktop.ts';
import {effectCheck, snapshotSummary, voiceText} from './voices.ts';
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]!));
const model = new Library();
const {entries} = model;
const panel = startPanel();
const motion = new PanelMotion();
const picker = $<HTMLDialogElement>('#picker');
let tab = 'device', bytePage = 0;
const current = () => model.current?.patch;
const search = $<HTMLInputElement>('#search');
const packs = $<HTMLSelectElement>('#packs');
const banks = $<HTMLSelectElement>('#banks');
let noticeTimeout:number | undefined;
function notice(message:string,error=false) {
  const banner=$('#notice');
  banner.textContent=message;
  banner.classList.toggle('error',error);
  window.clearTimeout(noticeTimeout);
  if(message && !error) noticeTimeout=window.setTimeout(()=>notice(''),3500);
}
$('#notice').addEventListener('click',()=>notice(''));
const modifier = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';
$('#command-key').textContent = modifier+'K';
const results = $('#patches');
let hasSavedPatches=false;
let savedThrough=0;
let commandsFirst = false;
let comparing = false;
function highlight(item: HTMLElement | null, scroll=true) {
  const old=results.querySelector('[aria-selected=true]');
  old?.setAttribute('aria-selected','false');
  if (!item) { search.removeAttribute('aria-activedescendant'); return; }
  item.setAttribute('aria-selected','true');
  search.setAttribute('aria-activedescendant',item.id);
  if(scroll) item.scrollIntoView({block:'nearest'});
}
function initIcon(diagram=false) {
  const art=diagram?'<rect x="1" y="3" width="16" height="12" rx="2"/><path d="M5 6v6m4-6v6m4-6v6M4 8h2m2 2h2m2-3h2"/>':
    '<path d="M4 1.5h6l4 4v11H4zM10 2v4h4M7 10h4m-4 3h4"/>';
  return `<svg aria-hidden="true" viewBox="0 0 18 18" width="17" height="17">${art}</svg>`;
}
function library() {
  const shown = model.filter(packs.value,banks.value,search.value).filter(e=>!comparing || (!e.diagram && e!==model.current));
  const selected=comparing?model.target:model.current;
  const query = search.value.trim().toLowerCase();
  const initAction=model.current===model.init?'Return from INIT':model.init?'Compare with INIT File':'Compare with INIT Setup';
  const commands = [
    ['open','Open patches',modifier+'O'],['folder','Open folder',''],
    ['forget','Forget saved patches…',''],['theme','Change theme',''],['help','Keyboard shortcuts','?'],
    ['values','Toggle values','V'],['list','List','L'],['init',initAction,'I'],['panel','Panel','P'],['shift','Shift','S'],['mod','Mod Assign','M'],
  ] as const;
  const actions = commands.filter(([id,label])=>label.toLowerCase().includes(query)
    && (id!=='forget'||hasSavedPatches)
    && (id!=='init'||model.canToggleInit)
    && (!['values','list','panel','shift','mod'].includes(id)||current())
    && (id!=='values'||!$<HTMLButtonElement>('#values').disabled));
  const group=(name:string,body:string)=>body?`<div role="group" aria-label="${name}"><div class="pack-title">${name}</div>${body}</div>`:'';
  const rows=shown.map(e=>`<button id="p-${e.id}" role="option" tabindex="-1" aria-selected="false" class="patch-item" data-patch="${e.id}" ${e===selected?'aria-current="true"':''}>
    <span class="slot">${e.init?initIcon(e.diagram):location(e.patch)}</span><span class="patch-name">${esc(titleOf(e))}</span>
    <span class="aside">${esc(e.diagram?'UDO · Page 18':e.init?'Desktop · .s6':e.pack)}</span></button>`).join('');
  const choices=group(comparing?'Compare with':'Patches',rows);
  const tools=comparing?'':group('Commands',actions.map(([id,label,hint])=>`<button id="cmd-${id}" data-command="${id}" role="option" tabindex="-1" aria-selected="false" class="patch-item">${label}<kbd>${hint}</kbd></button>`).join(''));
  results.innerHTML = (commandsFirst ? tools+choices : choices+tools) || '<p class="list-empty">No matches</p>';
  $('#count').textContent = `${shown.length} ${shown.length===1?'entry':'entries'}`;
  $<HTMLButtonElement>('#clear').disabled = !(packs.value||banks.value||search.value);
  results.scrollTop=0;
  highlight((!commandsFirst && !query ? results.querySelector<HTMLElement>('[aria-current]') : null) ?? results.querySelector('[role=option]'));
}
function filters(pack='', bank='') {
  const options = (values: string[]) => values.map(v => `<option>${esc(v)}</option>`).join('');
  packs.innerHTML = '<option value="">All packs</option>' + options(model.packs.filter(name=>name!==model.init?.pack));
  packs.value=pack;
  banks.innerHTML = '<option value="">All banks</option>' + options(model.banksFor(pack));
  banks.value=bank;
}
function selectionChanged(repeating=false) {
  bytePage = 0;
  panel.route = 0;
  panel.manual = !model.current || !!model.current.diagram;
  if(picker.open) picker.close();
  render(repeating);
}
async function restoreLibrary() {
  motion.update($('#main'));
  const files=unpack(JSON.parse($('#patch-data').textContent ?? '[]'));
  let warning='';
  try {
    const saved=await savedPatches();
    hasSavedPatches=!!saved.length;
    files.push(...saved);
  } catch {
    warning='Couldn’t read this browser’s patch library. You can still open files.';
  }
  const {errors}=await model.restore(files);
  savedThrough=entries.length;
  const example=entries.find(entry=>entry.example);
  if(example) {
    const button=$<HTMLButtonElement>('#example');
    $('#example strong').textContent=`Try “${titleOf(example)}”`;
    button.title='Open example patch · '+location(example.patch);
    button.hidden=false;
    button.onclick=()=>{model.select(example,true); selectionChanged();};
  }
  panel.manual=!model.current;
  if(errors.length || warning) notice([warning,...errors.slice(0,3)].join(' '),true);
}

async function ingest(items:ImportItem[]) {
  notice('Looking for .s6 patches…');
  const {files,skipped}=await patchInputs(items);
  if(!files.length) { notice(skipped[0] ?? 'No .s6 patch files found.',true); return; }
  notice(`Reading ${files.length} ${files.length===1?'patch':'patches'}…`);
  const {added,duplicates,errors}=await model.add(files);
  const summary=[`${added} loaded`, `${duplicates} already in library`];
  if(errors.length) summary.push(`${errors.length} rejected`);
  errors.push(...skipped);
  // Retry any unsaved imports if the browser has space again.
  if((added || duplicates) && savedThrough<entries.length) {
    try {
      await savePatches(entries.slice(savedThrough));
      savedThrough=entries.length;
      hasSavedPatches=true;
    } catch {
      errors.unshift('Couldn’t save new patches in this browser. They’re available only in this tab.');
    }
  }
  if(added || duplicates) selectionChanged();
  notice([...summary,...errors.slice(0,3)].join(' · '),errors.length>0);
}

async function forget() {
  if(!confirm('Forget all patches saved in this browser? Your original files will stay on disk.')) return;
  try {
    await forgetPatches();
    window.location.reload();
  } catch {
    notice('Couldn’t clear this browser’s patch library.',true);
  }
}

function importFiles(items:ImportItem[]) {
  pending=pending.then(()=>ingest(items)).catch(error=>notice(String(error),true));
}
function waveGraph(samples: number[], label: string, other?: number[]) {
  const points = (data: number[]) => Array.from({length: 513}, (_, i) => { const index = Math.min(data.length - 1, i * 8); return `${i},${70 - (data[index] ?? 0) / 32768 * 60}`; }).join(' ');
  return `<svg class="wave" viewBox="0 0 512 140" role="img" aria-label="${label}" preserveAspectRatio="none"><path d="M0 70H512M128 8V132M256 8V132M384 8V132" class="gridline"/>${other ? `<polyline points="${points(other)}" class="comparison-line"/>` : ''}<polyline points="${points(samples)}" class="signal"/></svg>`;
}
function envelope(p: Patch, index: 1 | 2) {
  const vals = ['attack','decay','sustain','release'].map(k => value(p, `env${index}.${k}`));
  if (vals.some(v => v.normalized === null)) return '<p>Envelope shape unavailable.</p>';
  const [a,d,s,r] = vals.map(v => v.normalized!);
  const durations = [0.08 + a!, 0.08 + d!, .6, .08 + r!];
  const total = durations.reduce((a,b) => a+b, 0);
  const x1 = durations[0]! / total * 480 + 16, x2 = x1 + durations[1]! / total * 480, x3 = x2 + durations[2]! / total * 480, y = 125 - s! * 100;
  return `<svg class="envelope" viewBox="0 0 512 145" role="img" aria-label="Envelope ${index} relative ADSR shape"><path class="gridline" d="M16 125H496M16 25H496M16 75H496"/><path class="envelope-fill" d="M16 125L${x1} 25L${x2} ${y}H${x3}L496 125Z"/><path class="signal" d="M16 125L${x1} 25L${x2} ${y}H${x3}L496 125"/></svg><p class="graph-note">Relative ADSR shape${index === 1 ? ' · hold and loop behavior omitted' : ''}</p>`;
}
const diagram=document.querySelector<HTMLTemplateElement>('#diagram');
function setupView() {
  return `<section class="panel-section reference">
    <div class="section-head"><h2>Desktop setup · UDO page 18</h2>${diagram?'<button id="zoom">Zoom in</button>':''}</div>
    <p>These are the physical control positions for Manual mode. INIT File contains different settings, including ENV 2 decay and ENV 1 release.</p>
    ${diagram?'<figure></figure>':''}
    <details ${diagram?'':'open'}><summary>Control positions</summary><dl>${desktopInit.settings.map(([group,setting])=>`<dt>${group}</dt><dd>${setting}</dd>`).join('')}</dl></details>
    ${diagram?'<a id="save-diagram" download="Super 6 Desktop INIT.png">Save diagram</a> · ':''}<a href="${desktopInit.source}" target="_blank" rel="noreferrer">Owner’s manual ↗</a>
  </section>`;
}
function panelView(p: Patch) {
  return `<div class="panel-grid">
  <section class="panel-section wide"><div class="section-head"><h2>Stored waveforms</h2><span class="muted">One cycle · 4,096 samples</span></div>
    <div class="wave-pair"><div><h3>DDS 1 · ${value(p,'dds1.wave').storedWave??'Unrecognized'}</h3>${waveGraph(p.waves[0], 'Stored DDS 1 waveform')}</div><div><h3>LFO 1 · ${value(p,'lfo1.wave').storedWave??'Unrecognized'}</h3>${waveGraph(p.waves[1], 'Stored LFO 1 waveform')}</div></div>
    <p class="graph-note">Stored cycles may differ from the active sound.</p>
  </section>
  <section class="panel-section"><h2>Envelope 1</h2>${envelope(p,1)}</section>
  <section class="panel-section"><h2>Envelope 2</h2>${envelope(p,2)}</section>
  </div>`;
}
function modulationView(p:Patch) {
  if(!p.amounts.length) return '<div class="no-routes">No decoded modulation amounts</div>';
  const rows=p.amounts.map((a,index)=>{
    const note=coefficientNote(a);
    return `<tr data-route="${index}" class="${index===panel.route?'selected':''}" title="Saved coefficient ${a.coefficient??'unknown'}">
    <td><button data-action="show-route:${index}" aria-label="Show ${a.source} to ${a.destination} on panel">${a.source}</button></td>
    <td>${a.destination}${note ? `<br><small class="muted">${note}</small>` : ''}</td><td class="mono">${a.raw>0?'+':''}${a.amount.toFixed(2)}</td>
    <td class="mono">${a.raw}</td><td class="mono">${hex(a.offset)}</td></tr>`;
  });
  return `<div class="table-wrap mod-list"><table><thead><tr><th>Source</th><th>Destination</th><th>Amount</th><th>Raw</th><th>Offset</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table></div><p class="graph-note">${matrixNote(p.amounts)}</p>`;
}
let selectedParameter='dds1.range';
function tableView(p: Patch) {
  const row=(v:Value)=>{
    const d=v.definition;
    return `<tr data-parameter="${d.id}" class="${selectedParameter===d.id?'selected':''}">
      <td><button data-detail="${d.id}" aria-pressed="${selectedParameter===d.id}">${d.name}</button></td>
      <td>${v.text}</td><td class="mono">${v.raw??'—'}</td><td class="mono">${v.raw===null?'—':hex(d.offset)}</td></tr>`;
  };
  return `<div class="readings">
    <div class="table-wrap"><table><thead><tr><th>Parameter</th><th>Value</th><th>Raw</th><th>Offset</th></tr></thead>
    ${groups.map(g=>`<tbody><tr class="group-row"><th colspan="4">${g}</th></tr>${p.values.filter(v=>v.definition.group===g).map(row).join('')}</tbody>`).join('')}
    </table></div>
    <aside id="reading" aria-live="polite">${reading(value(p,selectedParameter))}</aside>
  </div>`;
}
function reading(v:Value) {
  const d=v.definition;
  const shared=v.snapshot?.voices[0]?.shared;
  const pair=({'dds1.detune':'spread','dds1.range':'pitch','dds2.tune':'pitch','filter.env':'depth','amp.level':'gain','voice.unison':'note'} as Record<string,string>)[d.id]??'cutoff';
  const heading=v.snapshot?.voices[0]?.dds1 ? 'Saved gains · DDS 1 / DDS 2'
    : shared ? (shared.earlier===undefined ? 'Saved value' : 'Saved values · earlier → final')
    : 'Raw '+pair+' · left / right';
  const mapping=d.kind==='candidate'?'Candidate':v.mirror!==undefined?'Conflicting words':v.confidence==='unknown'?'Unknown':d.kind==='raw'?'Raw only':'Inferred';
  return `<p class="eyebrow">${d.group}</p><h2>${d.name}</h2>
    <div class="detail-value">${v.text}</div>
    <p class="muted">${mapping}${v.normalized===null?'':d.signed?' · Relative scale −10 to +10':' · Relative scale 0–10'}</p>
    <p>${d.note}</p>
    ${v.raw===null?'':`<dl><dt>Raw</dt><dd>${v.raw}</dd><dt>Offset</dt><dd>${hex(d.offset!)}</dd>
    ${v.storedWave===undefined?'':`<dt>Stored wave</dt><dd>${v.storedWave??'Unrecognized'}</dd>`}
    ${v.effect || v.mirror===undefined?'':`<dt>Other word</dt><dd>${v.mirror} at ${hex(d.mirror!)}</dd>`}
    ${v.effect || v.copy===undefined?'':`<dt>Copy</dt><dd>${v.copy} at ${hex(d.copy!)}</dd>`}</dl>`}
    ${v.effect ? `<h3>Shared delay values</h3>
    <dl><dt>Base</dt><dd>${v.effect.earlier} at ${hex(d.mirror!)}</dd>
    <dt>Final</dt><dd>${v.effect.raw} at ${hex(d.mirror!+256)}</dd></dl>
    <p class="muted">Modulation check · ${effectCheck(v.effect)}. Uses the stored base, not the panel setting.</p>` : ''}
    ${v.snapshot ? `<h3>${heading}</h3>
    <dl>${v.snapshot.base===undefined?'':`<dt>Keytracked base</dt><dd>${v.snapshot.base??'Unknown'}</dd>`}
    ${v.snapshot.keytrack ? `<dt>Keytrack coefficient</dt><dd>${v.snapshot.keytrack.raw}</dd>` : ''}
    ${v.snapshot.voices.map((voice,i)=>`<dt>Voice ${i+1}</dt><dd>${voiceText(voice)}</dd>`).join('')}</dl>
    <p class="muted">Saved-word check · ${snapshotSummary(v.snapshot)}</p>` : ''}
    <a href="${referenceURL}" target="_blank" rel="noreferrer">Mapping evidence ↗</a>`;
}
function comparisonView(p: Patch) {
  const target=model.target;
  if (!target) return '<div class="empty-small">Load another patch to compare its parameters and stored waveforms.</div>';
  const q=target.patch;
  const rawLabel=(v:Value)=>v.raw===null?'':`<small>raw ${v.raw}</small>`;
  const label=target.init?titleOf(target):[target.pack,location(target.patch),titleOf(target)].join(' · ');
  return `<div class="compare-picker"><label for="compare-with">Compare with</label><button id="compare-with" aria-haspopup="dialog">
    <span>${esc(label)}</span><svg aria-hidden="true" viewBox="0 0 20 20"><circle cx="8.5" cy="8.5" r="6"/><path d="M13 13L18 18"/></svg>
    </button></div><p class="muted">${compare(p,q).length} mapped values differ · ${byteDifferences(p,q).toLocaleString()} bytes differ across the whole file, including unmapped data.</p><div class="legend"><span>● ${esc(titleOf(model.current!))}</span><span>┄ ${esc(titleOf(model.target!))}</span></div><div class="wave-pair compare-waves"><div><h2>DDS 1</h2>${waveGraph(p.waves[0], 'DDS 1 waveform comparison', q.waves[0])}</div><div><h2>LFO 1</h2>${waveGraph(p.waves[1], 'LFO 1 waveform comparison', q.waves[1])}</div></div><div class="table-wrap"><table><thead><tr><th>Parameter</th><th>${esc(titleOf(model.current!))}</th><th>${esc(titleOf(model.target!))}</th></tr></thead><tbody>${compare(p,q).map(({left,right}) => `<tr><td>${left.definition.group} / ${left.definition.name}</td><td>${left.text}${rawLabel(left)}</td><td>${right.text}${rawLabel(right)}</td></tr>`).join('') || '<tr><td colspan="3">No mapped parameter differences. Unmapped bytes may still differ.</td></tr>'}</tbody></table></div>`;
}
function bytesView(p: Patch) {
  const start = bytePage * 256, end = Math.min(start + 256, p.bytes.length);
  const rows = [];
  for (let i = start; i < end; i+=16) {
    const bytes = p.bytes.slice(i, i+16);
    rows.push(`<tr><th>${hex(i)}</th><td>${[...bytes].map(b => b.toString(16).toUpperCase().padStart(2,'0')).join(' ')}</td><td>${esc([...bytes].map(b => b>=32 && b<127 ? String.fromCharCode(b) : '·').join(''))}</td></tr>`);
  }
  return `<div class="file-meta"><span>${esc(p.filename)}</span><span>Header revision ${p.version} · ${p.bytes.length.toLocaleString()} bytes</span></div><div class="region-buttons">${regions.filter(r => r.start < p.bytes.length).map(r => `<button data-region="${r.start}">${r.name}</button>`).join('')}</div><div class="byte-nav"><button id="prev-bytes" ${start === 0 ? 'disabled' : ''}>← Previous</button><label>Offset <input id="byte-offset" class="mono" value="${hex(start)}" aria-label="Byte offset"></label><button id="next-bytes" ${end === p.bytes.length ? 'disabled' : ''}>Next →</button></div><div class="table-wrap hex-view"><table><tbody>${rows.join('')}</tbody></table></div>`;
}
function renderRoutes(p:Patch|undefined) {
  const routes=$('#routes');
  routes.hidden=!p;
  if(!p) return;
  const active=tab==='device' && panel.mode==='mod';
  const route=p.amounts[panel.route];
  const toggle=$<HTMLButtonElement>('#route-toggle');
  toggle.disabled=!route;
  toggle.setAttribute('aria-pressed',String(active));
  const {count,name}=routeLabels(p,panel.route);
  $('#route-count').textContent=count;
  $('#route-name').textContent=name;
  toggle.setAttribute('aria-label',route?`Mod Assign · ${count} · ${route.source} → ${route.destination}`:'Mod Assign · No decoded routes');
  const leds=$<HTMLButtonElement>('#route-leds');
  leds.disabled=!active || !route;
  $('#route-leds span').textContent=panel.showAmount===false?'Routing':'Amount';
  leds.setAttribute('aria-label',panel.showAmount===false?'LEDs show routing. Show amount':'LEDs show amount. Show routing');
  for (const button of routes.querySelectorAll<HTMLButtonElement>('[data-action^="route:"]')) {
    button.disabled=!active || p.amounts.length<2;
  }
}
let panelLeft=0;
function syncOverview() {
  const stage=$('.stage');
  if(!stage) return;
  const range=$<HTMLInputElement>('.overview input');
  range.max=String(stage.scrollWidth-stage.clientWidth);
  range.style.setProperty('--visible',100*stage.clientWidth/stage.scrollWidth+'%');
  stage.scrollLeft=panelLeft;
  range.value=String(stage.scrollLeft);
}
new ResizeObserver(syncOverview).observe($('#main'));
$('#main').addEventListener('scroll',e=>{
  if(e.target instanceof HTMLElement && e.target.matches('.stage')) {
    panelLeft=e.target.scrollLeft;
    $<HTMLInputElement>('.overview input').value=String(panelLeft);
  }
},true);
$('#main').addEventListener('input',e=>{
  if(e.target instanceof HTMLInputElement && e.target.type==='range') $('.stage').scrollLeft=e.target.valueAsNumber;
});

let lastRoute:Patch['amounts'][number]|undefined;
function revealRoute(route?:Patch['amounts'][number]) {
  if(route===lastRoute) return;
  lastRoute=route;
  if(!route) return;
  const stage=$('.stage');
  if(stage.scrollWidth<=stage.clientWidth && stage.scrollHeight<=stage.clientHeight) return;
  const part=stage.querySelector(`[data-part="${targetOf(route.destination)}"]`);
  if(!part) return;
  const target=part.getBoundingClientRect();
  const bounds=stage.getBoundingClientRect();
  if(target.left<bounds.left || target.right>bounds.right) {
    stage.scrollLeft+=(target.left+target.right-bounds.left-bounds.right)/2;
  }
  if(target.top<bounds.top || target.bottom>bounds.bottom) {
    stage.scrollTop+=(target.top+target.bottom-bounds.top-bounds.bottom)/2;
  }
}

function render(repeating=false, restoring=false) {
  if(toolbar.inert) return;
  const p = current();
  const device = tab === 'device';
  const entry=model.current;
  const showImports=!p || !!entry?.diagram || (!!entry?.init && !p.amounts.length);
  renderRoutes(showImports ? undefined : p);
  $('#imports').hidden=!showImports;
  $('#main').classList.toggle('workbench',device);
  $('#title').textContent = entry ? titleOf(entry) : 'INIT Setup';
  $('#source').textContent = entry ? sourceOf(entry) : 'Super 6 · Desktop';
  $('#browse').setAttribute('aria-label','Browse patches · '+$('#title').textContent);
  $('#list').setAttribute('aria-pressed', String(!device));
  $('#values').setAttribute('aria-pressed',String(panel.values));
  $<HTMLButtonElement>('#values').disabled = !device;
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
    b.setAttribute('aria-pressed', String(device && panel.mode===b.dataset.mode));
    b.disabled = !p && b.dataset.mode==='mod';
  }
  $<HTMLButtonElement>('#list').disabled=!p;
  if (device) {
    const main=$('#main');
    if(restoring) {
      // A user selection during the crossfade takes precedence over startup.
      window.setTimeout(()=>{
        if(main.dataset.initial && tab==='device') render();
      },80);
      return;
    }
    const focused=main.querySelector(':focus')?.getAttribute('data-action');
    const controls=main.querySelector('.instrument .controls');
    if (!controls) {
      main.innerHTML=stage(p??setup,panel);
      syncOverview();
    }
    else controls.innerHTML=panelControls(p??setup,panel);
    if(main.dataset.initial) controls?.firstElementChild?.classList.add('startup');
    delete main.dataset.initial;
    motion.update(main,repeating);
    revealRoute(panel.mode==='mod' ? p?.amounts[panel.route] : undefined);
    if(focused) $('#main').querySelector<HTMLElement>(`[data-action="${focused}"]`)?.focus({preventScroll:true});
    return;
  }
  if(!p) return;
  lastRoute=undefined;
  const tabs=[['parameters','Parameters'],['panel','Overview'],['mod','Mod'],['compare','Compare'],['bytes','Bytes']];
  $('#main').innerHTML=entry?.diagram ? setupView() : `<nav class="tabs" aria-label="Patch views">
    ${tabs.map(([id,label])=>`<button data-tab="${id}" ${tab===id?'class="active" aria-current="page"':''}>${label}</button>`).join('')}
    <button id="mapping-info">Mapping</button>
    <select id="export" aria-label="Export patch"><option value="">Export…</option><option value="md">Markdown</option><option value="json">JSON</option><option value="s6">Original .s6</option></select>
  </nav>
  ${p.warnings.length ? `<p class="warning">${esc(p.warnings.join(' '))}</p>` : ''}
  <div id="view">${tab==='panel'?panelView(p):tab==='parameters'?tableView(p):tab==='mod'?modulationView(p):tab==='compare'?comparisonView(p):bytesView(p)}</div>`;
  const figure = document.querySelector('.reference figure');
  if (figure && diagram) {
    figure.append(diagram.content.cloneNode(true));
    $<HTMLAnchorElement>('#save-diagram').href = $<HTMLImageElement>('.reference img').src;
  }
}
function showDialog(html: string) { $('#detail-content').innerHTML = html; $<HTMLDialogElement>('#detail').showModal(); }
function details(id: string) {
  const p = current(); if (!p) return;
  if(panel.manual) return view('list',false,'panel');
  const html=reading(value(p,id));
  if(tab==='parameters') {
    selectedParameter=id;
    for(const row of document.querySelectorAll<HTMLElement>('[data-parameter]')) {
      const active=row.dataset.parameter===id;
      row.classList.toggle('selected',active);
      row.querySelector('button')!.setAttribute('aria-pressed',String(active));
    }
    $('#reading').innerHTML=html;
    if(!matchMedia('(max-width: 800px)').matches) return;
  }
  showDialog(html);
}
function download(format: string) {
  const p = current(); if (!p || !format) return;
  const data = format === 's6' ? p.bytes.slice().buffer : format === 'md' ? markdownReport(p) : JSON.stringify(jsonReport(p),null,2);
  const type = format === 's6' ? 'application/octet-stream' : format === 'md' ? 'text/markdown' : 'application/json';
  const url = URL.createObjectURL(new Blob([data],{type}));
  const a = document.createElement('a'); a.href=url; a.download = format === 's6' ? p.filename.split(/[\\/]/).at(-1)! : `${p.name.replace(/[^a-z0-9_-]/gi,'_')}.${format}`; a.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}
$('#files').addEventListener('change', e => {const input=e.target as HTMLInputElement; importFiles([...input.files ?? []]); input.value='';});
$('#folders').addEventListener('change', e => {const input=e.target as HTMLInputElement; importFiles([...input.files ?? []]); input.value='';});
search.addEventListener('input',library);
banks.addEventListener('change',()=>{commandsFirst=false; library(); search.focus();});
packs.addEventListener('change',()=>{commandsFirst=false; filters(packs.value); library(); search.focus();});
$('#clear').addEventListener('click',()=>{filters(); search.value=''; commandsFirst=false; library(); search.focus();});
results.addEventListener('pointermove',e=>{
  if(!e.movementX && !e.movementY) return;
  const item=(e.target as Element).closest<HTMLElement>('[role=option]');
  if(item && item.getAttribute('aria-selected')!=='true') highlight(item,false);
});
picker.addEventListener('keydown',e=>{
  if(e.isComposing || e.metaKey || e.ctrlKey || e.altKey || e.target!==search) return;
  const options=Array.from(results.querySelectorAll<HTMLElement>('[role=option]'));
  const index=options.findIndex(el=>el.getAttribute('aria-selected')==='true');
  if(e.key==='Enter') {e.preventDefault();options[index]?.click();}
  if(options.length && (e.key==='ArrowDown'||e.key==='ArrowUp')) {
    e.preventDefault();
    highlight(options[(index+(e.key==='ArrowDown'?1:-1)+options.length)%options.length]!);
  }
});
function browse(mode:'patch'|'commands'|'compare'='patch') {
  commandsFirst=mode==='commands';
  comparing=mode==='compare';
  $('#command-hint').hidden=comparing;
  const prompt=comparing?'Search patches to compare':'Search patches and commands';
  search.placeholder=prompt+'…';
  search.setAttribute('aria-label',prompt);
  picker.setAttribute('aria-label',prompt);
  if(comparing) filters();
  else filters(model.pack,model.bank);
  search.value='';
  picker.showModal();
  library();
  search.focus();
}
let previousView:{mode:Mode;tab:string;scroll:number}|undefined;
function view(destination:Mode|'list',toggle=false,listTab='parameters') {
  releaseShift();
  const active=tab==='device'?panel.mode:'list';
  const from={mode:panel.mode,tab,scroll:window.scrollY};
  if(active===destination) {
    if(!toggle || !previousView) return;
    const back=previousView;
    previousView=from;
    panel.mode=back.mode;
    tab=back.tab;
    render();
    window.scrollTo(0,back.scroll);
    return;
  }
  previousView=from;
  if(destination==='list') tab=listTab;
  else {panel.mode=destination;tab='device';}
  render();
}
function compareInit() {
  if(!model.toggleInit()) return;
  if(!model.current) {
    previousView=undefined;
    if(panel.mode==='mod') panel.mode='panel';
  }
  tab='device';
  selectionChanged();
}
function recallInit() {
  model.select(model.diagram,true);
  Object.assign(panel,startPanel());
  previousView=undefined;
  tab='device';
  selectionChanged();
}
function handleAction(action:string) {
  const [kind,id='']=action.split(':');
  if(kind==='global' || kind==='shift') {
    const info=kind==='global'?globalFunctions[Number(id)-8]:shiftFunctions[id];
    if(!info) return;
    const [label,page,description]=info;
    showDialog(`<h2>${label}</h2><p>${description}</p><a href="${desktopInit.source.split('#')[0]}#page=${page}" target="_blank" rel="noreferrer">UDO owner’s manual · p. ${page} ↗</a>`);
    return;
  }
  const p=current();
  if(!p) return action==='mode:shift'?view('shift',true):browse();
  switch(kind) {
    case 'detail': details(id); return;
    case 'manual': recallInit(); return;
    case 'init': compareInit(); return;
    case 'library': browse(); return;
    case 'waves': view('list',false,'panel'); return;
    case 'mode': view(id as Mode,true); return;
    case 'preset': {
      const entry=model.preset(keys[Number(id)]!);
      if(!entry) {browse(); return;}
      model.select(entry,true); selectionChanged(); return;
    }
    case 'pad': {
      const i=Number(id);
      panel.route=i<8 ? selectRoute(p,panel.route,'source',i) : selectRoute(p,panel.route,'destination',destinations[i-8]!);
      break;
    }
    case 'target': {
      panel.route=selectRoute(p,panel.route,'target',id);
      break;
    }
    case 'show-route': panel.route=Number(id); view('mod'); return;
    case 'amount': panel.showAmount=panel.showAmount===false; break;
    case 'route':
      if(p.amounts.length<2) return;
      panel.route=moveRoute(p,panel.route,id==='next'?1:-1);
      if(tab!=='mod') break;
      renderRoutes(p);
      if(!panel.manual) {
        $('.mod-list .selected').classList.remove('selected');
        const row=$(`[data-route="${panel.route}"]`);
        row.classList.add('selected');
        row.scrollIntoView({block:'nearest'});
      }
      return;
  }
  render();
}
function toggleValues() {
  if(tab!=='device') return;
  panel.values=!panel.values;
  render();
}
for(const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('click',e=>{
  if(e.target!==dialog) return;
  const r=dialog.getBoundingClientRect();
  if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) dialog.close();
});
document.addEventListener('click', e => {
  const element = e.target as Element;
  const action=element.closest('[data-action]')?.getAttribute('data-action');
  if(action) {handleAction(action);return;}
  const row=element.closest<HTMLElement>('[data-route]');
  if(row) {handleAction('show-route:'+row.dataset.route); return;}
  const parameter=element.closest<HTMLElement>('[data-parameter]')?.dataset.parameter;
  if(parameter) { details(parameter); return; }
  const button = element.closest<HTMLElement>('button');
  if (element.matches('.reference img') || button?.id === 'zoom') {
    $('#zoom').textContent = $('.reference figure').classList.toggle('zoom') ? 'Fit panel' : 'Zoom in';
    return;
  }
  if (!button) return;
  const command=button.dataset.command;
  if(command) picker.close();
  if (button.id==='browse') browse();
  else if (button.id==='compare-with') browse('compare');
  else if (button.id==='route-toggle') view('mod',true);
  else if (button.id==='values'||command==='values') toggleValues();
  else if (button.id==='list'||command==='list') view('list',true);
  else if (command==='init') compareInit();
  else if (command==='panel'||command==='mod'||command==='shift') view(command);
  else if (button.dataset.mode) view(button.dataset.mode as Mode);
  else if (button.dataset.patch) {
    if(comparing) {
      model.target=entries.find(e=>e.id===button.dataset.patch);
      picker.close();
      render();
      $('#compare-with').focus({preventScroll:true});
      return;
    }
    model.pack=packs.value;
    model.bank=banks.value;
    model.select(model.choices.find(e => e.id === button.dataset.patch)!);
    selectionChanged();
  }
  else if (button.dataset.tab) {tab=button.dataset.tab;render();}
  else if (button.dataset.region) {bytePage=Math.floor(Number(button.dataset.region)/256);render();}
  else if (command==='open'||button.id==='empty-open') $('#files').click();
  else if (button.id==='pack-info') showDialog(`<h2>Why no factory patches?</h2>
    <p>We don’t have permission to redistribute UDO’s factory or add-on packs.</p>
    <p>Download a pack from UDO, unzip it and choose <strong>Open folder</strong>. Your patches reopen automatically in this browser.</p>
    <p>Files will only be stored in your browser storage. They are never uploaded to the app server.</p>
    <a href="${$<HTMLAnchorElement>('#imports a').href}" target="_blank" rel="noreferrer">UDO downloads ↗</a>`);
  else if (command==='forget') pending=pending.then(forget);
  else if (command==='folder') $('#folders').click();
  else if (button.id==='prev-bytes') {bytePage--;render();}
  else if (button.id==='next-bytes') {bytePage++;render();}
  else if (button.classList.contains('close')) button.closest('dialog')?.close();
  else if (command==='help'||button.id==='help') shortcuts();
  else if (button.id==='mapping-info') showDialog(`<h2>What is decoded?</h2><p>The decoder supports header revisions 2–8. Parameter mappings come from published readouts, the manual and patch comparisons. The newer layouts have fewer cross-checks. No hardware verification.</p><p>Unknown controls stay unknown. Active modulation routing, exact time/frequency curves and some switches still need mapping. Stored waves do not establish the active oscillator or LFO selection.</p><p>Imported patches stay in this browser. Use “Forget saved patches” in Commands to remove local copies. Clearing site data also removes them. The inspector never uploads files or connects to MIDI.</p><a href="${referenceURL}" target="_blank" rel="noreferrer">Read the community decoding thread ↗</a>`);
  else if (command==='theme') {
    const theme = document.documentElement.dataset.theme==='dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme=theme; try {localStorage.setItem('s6-theme',theme);} catch { /* Theme still works without persistence. */ }
  }
});
document.addEventListener('change', e => {
  const input = e.target as HTMLInputElement;
  if (input.id==='export') {download(input.value);input.value='';}
  if (input.id==='byte-offset') {
    const n = /^(0x[\da-f]+|\d+)$/i.test(input.value.trim()) ? Number(input.value) : NaN;
    if (!Number.isInteger(n) || n<0 || n>=current()!.bytes.length) {notice(`Enter a byte offset from 0 to ${current()!.bytes.length-1} (decimal or 0x hex).`,true);input.value=hex(bytePage*256);}
    else {bytePage=Math.floor(n/256);render();}
  }
});
function shortcuts() {
  const groups = [
    [['Find a patch','/'], ['Commands',modifier+'K'], ['Open files',modifier+'O'], ['Compare with INIT / return','I']],
    [['Previous / next patch','←','→','or','K','J'], ['Previous / next route in Mod','↑','↓'], ['Select a result','Enter']],
    [['Panel','P'], ['Shift','S'], ['Momentary Shift','Hold Shift'], ['Mod Assign','M'], ['Values','V'], ['List','L']],
    [['Keyboard shortcuts','?'], ['Close / return to panel','Esc']],
  ];
  const rows=groups.map(group=>`<dl>${group.map(([label,...keys])=>
    `<dt>${label}</dt><dd>${keys.map(key=>key==='or'?' or ':`<kbd>${key}</kbd>`).join('')}</dd>`
  ).join('')}</dl>`);
  showDialog(`<section class="shortcuts"><h2>Keyboard shortcuts</h2><p class="muted">Press a view key again to go back.</p>${rows.join('')}</section>`);
}
let held:Mode|undefined;
function releaseShift(){
  if(held===undefined) return;
  const mode=held; held=undefined;
  if(tab==='device' && panel.mode==='shift') {panel.mode=mode;render();}
}
document.addEventListener('keyup',e=>{if(e.key==='Shift') releaseShift();});
window.addEventListener('blur',releaseShift);
const toolbar=$('.toolbar');
let lastStep=-Infinity;
document.addEventListener('pointerdown',()=>toolbar.removeAttribute('data-tab-focus'));
document.addEventListener('keydown', e => {
  toolbar.toggleAttribute('data-tab-focus',e.key==='Tab');
  if(e.isComposing) return;
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k' && (picker.open || !document.querySelector('dialog[open]'))) {
    e.preventDefault();
    if(!e.repeat) picker.open ? picker.close() : browse('commands');
    return;
  }
  if (e.key==='?' && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target instanceof HTMLInputElement)) {
    if(e.repeat) return;
    if(document.querySelector('#detail[open] .shortcuts')) $<HTMLDialogElement>('#detail').close();
    else if(!document.querySelector('dialog[open]')) {releaseShift();shortcuts();}
    return;
  }
  if (document.querySelector('dialog[open]')) return;
  if ((e.key==='Enter'||e.key===' ') && e.target instanceof Element && e.target.matches('g[data-action]')) {
    e.preventDefault(); handleAction(e.target.getAttribute('data-action')!); return;
  }
  if ((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='o') {e.preventDefault();$('#files').click();return;}
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key==='/') {e.preventDefault();browse();return;}
  const key=e.key.toLowerCase();
  const direction=['arrowleft','arrowup','k'].includes(key) ? -1 : ['arrowright','arrowdown','j'].includes(key) ? 1 : 0;
  if(direction && !e.shiftKey && current()) {
    const vertical=key==='arrowup'||key==='arrowdown';
    if(vertical && tab!=='device' && (tab!=='mod' || panel.manual)) return;
    e.preventDefault();
    if(vertical && tab==='device' && panel.mode!=='mod') return;
    // Limit held keys to ten steps per second. Discrete taps always advance.
    if(e.repeat && e.timeStamp-lastStep<100) return;
    lastStep=e.timeStamp;
    if(vertical) handleAction(direction===1?'route:next':'route:previous');
    else if(model.step(direction)) selectionChanged(e.repeat);
    return;
  }
  if (!e.repeat && (current() || ['p','s','shift','v','i','escape'].includes(key))) {
    if (e.key==='Shift' && tab==='device' && panel.mode!=='shift') {held=panel.mode;panel.mode='shift';render();}
    const mode=Array.from(document.querySelectorAll<HTMLButtonElement>('[data-mode]:enabled')).find(button=>button.getAttribute('aria-keyshortcuts')===e.key.toUpperCase())?.dataset.mode;
    if(mode) view(mode as Mode,true);
    if (key==='v' && !$<HTMLButtonElement>('#values').disabled) toggleValues();
    if (key==='l') view('list',true);
    if (key==='i') compareInit();
    if (e.key==='Escape') view('panel');
  }
});
let dragDepth=0;
document.addEventListener('dragenter',e=>{if(e.dataTransfer?.types.includes('Files')){e.preventDefault();dragDepth++;$('#drop').classList.add('visible');}});
document.addEventListener('dragleave',()=>{if(--dragDepth<=0){dragDepth=0;$('#drop').classList.remove('visible');}});
document.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files'))e.preventDefault();});
document.addEventListener('drop',e=>{
  dragDepth=0;
  $('#drop').classList.remove('visible');
  const data=e.dataTransfer;
  if(!data?.types.includes('Files')) return;
  e.preventDefault();
  for(const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) dialog.close();
  importFiles(droppedItems(data));
});
let pending=restoreLibrary().catch(error=>notice(String(error),true)).finally(()=>{
  const restoring=toolbar.inert && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(restoring) {
    toolbar.classList.add('revealing');
    toolbar.addEventListener('animationend',()=>toolbar.classList.remove('revealing'),{once:true});
  }
  toolbar.removeAttribute('aria-busy');
  toolbar.inert=false;
  render(false,restoring);
  if(picker.open) { filters(); library(); }
});
