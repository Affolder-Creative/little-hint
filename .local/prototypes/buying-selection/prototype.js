// PROTOTYPE: all state is local; no purchases or accounts are changed.
const labels={A:'Quick actions above the list',B:'Bottom action bar',C:'Selection panel'};
let variant=new URLSearchParams(location.search).get('variant')||'A';
let selected=new Set([0,1]);
const gifts=[['Leather journal cover','For Kate','19.50'],['Rechargeable hand warmers','For Kate','12.99'],['Handwriting charm bracelet','For Melissa','23.39']];
const icon=(name)=>`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${({gift:'<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13"/><path d="M12 8H7a3 3 0 1 1 3-3l2 3Zm0 0h5a3 3 0 1 0-3-3l-2 3Z"/>',box:'<path d="m12 3 9 5-9 5-9-5 9-5Z M3 8v10l9 5 9-5V8 M12 13v10"/>',check:'<path d="m5 12 4 4L19 6"/>',down:'<path d="m6 9 6 6 6-6"/>',arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>'})[name]}</svg>`;
const main=document.querySelector('main');
main.querySelector('.buying-batch-select')?.remove();
main.querySelector('.buying-toolbar').innerHTML='<div class="proto-list-meta"><span>3 gifts · In hand</span><button class="text-button" onclick="selected.clear();render()">Cancel selection</button></div>';
const results=main.querySelector('.buying-results');
const selectHead=()=>`<div class="proto-select-head"><label class="check"><input type="checkbox" ${selected.size===3?'checked':''} onchange="selected=this.checked?new Set([0,1,2]):new Set();render()">Select all 3 gifts</label></div>`;
const rows=()=>gifts.map((g,i)=>`<div class="proto-row ${selected.has(i)?'is-selected':''}" onclick="if(!event.target.closest('input,label')){toggle(${i})}"><label class="proto-checkbox"><input type="checkbox" aria-label="Select ${g[0]}" ${selected.has(i)?'checked':''} onchange="toggle(${i})"></label><div class="proto-photo">${icon(i===1?'box':'gift')}</div><div class="proto-gift"><h2>${g[0]}</h2><p>${g[1]}</p><span>$${g[2]}</span><span class="proto-state">${icon('check')}In hand</span></div>${selected.has(i)?'<span class="proto-selected-note">Selected</span>':''}</div>`).join('');
const primary=()=>`<button class="button" ${selected.size?'':'disabled'} onclick="review()">${icon('gift')}Mark as given</button>`;
const other=()=>`<details class="proto-other"><summary class="button secondary">Other statuses ${icon('down')}</summary><div><button onclick="review('Awaiting arrival')">Move back to awaiting arrival</button><button onclick="review('In hand')">Mark as in hand</button></div></details>`;
function toggle(i){selected.has(i)?selected.delete(i):selected.add(i);render()}
function render(){
 document.querySelector('.proto-dock')?.remove();
 results.className='collection-results buying-results proto-'+variant;
 const list=`<div class="proto-list">${selectHead()}${rows()}</div>`;
 if(variant==='A') results.innerHTML=`<div class="proto-action-line"><div><strong>${selected.size} gifts selected</strong></div><div class="proto-actions">${primary()}${other()}</div></div>${list}`;
 if(variant==='B') {results.innerHTML=list;const dock=document.createElement('div');dock.className='proto-dock';dock.innerHTML=`<div><strong>${selected.size} gifts selected</strong><button class="text-button" onclick="selected.clear();render()">Clear</button></div><div class="proto-actions">${primary()}${other()}</div>`;main.append(dock)}
 if(variant==='C') results.innerHTML=`${list}<aside class="proto-panel"><h2>${selected.size} gifts selected</h2><p>Update these gifts together.</p><div class="proto-picked">${[...selected].map(i=>`<div>${icon('gift')}<span>${gifts[i][0]}</span></div>`).join('')||'Select gifts from the list.'}</div><p class="proto-status-label">Change status to</p><label class="proto-choice"><input type="radio" name="next" value="Given" checked>${icon('gift')}<span>Given<small>They have received the gift</small></span></label><label class="proto-choice"><input type="radio" name="next" value="In hand">${icon('box')}<span>In hand<small>You have it, ready to give</small></span></label><label class="proto-choice"><input type="radio" name="next" value="Awaiting arrival">${icon('arrow')}<span>Awaiting arrival<small>Purchased, but not here yet</small></span></label><button class="button" ${selected.size?'':'disabled'} onclick="review(document.querySelector('input[name=next]:checked').value)">Review ${selected.size} gifts ${icon('arrow')}</button></aside>`;
 const master=results.querySelector('.proto-select-head input');if(master)master.indeterminate=selected.size>0&&selected.size<3;
 document.querySelector('.proto-variant-name')?.replaceChildren(document.createTextNode(`${variant} · ${labels[variant]}`));
}
function review(status='Given'){
 document.querySelector('.proto-modal')?.remove();const modal=document.createElement('div');modal.className='proto-modal';modal.innerHTML=`<section role="dialog" aria-modal="true" aria-label="Review status update"><h2>Mark ${selected.size} gifts as ${status.toLowerCase()}?</h2><p>This is a design preview. No gift records will change.</p><div>${[...selected].map(i=>`<p>${gifts[i][0]}</p>`).join('')}</div><footer><button class="button" onclick="this.closest('.proto-modal').remove()">Update ${selected.size} gifts</button><button class="button secondary" onclick="this.closest('.proto-modal').remove()">Cancel</button></footer></section>`;document.body.append(modal);
}
function changeVariant(step){variant=['A','B','C'][(['A','B','C'].indexOf(variant)+step+3)%3];const url=new URL(location.href);url.searchParams.set('variant',variant);history.replaceState(null,'',url);render()}
const switcher=document.createElement('nav');switcher.className='prototype-switcher';switcher.innerHTML='<button aria-label="Previous option" onclick="changeVariant(-1)">←</button><span><small>DESIGN PREVIEW · SAMPLE GIFTS</small><b class="proto-variant-name"></b></span><button aria-label="Next option" onclick="changeVariant(1)">→</button>';document.body.append(switcher);
document.addEventListener('keydown',e=>{if(e.target.closest('input,textarea,select,[contenteditable]'))return;if(e.key==='ArrowRight')changeVariant(1);if(e.key==='ArrowLeft')changeVariant(-1)});
document.querySelectorAll('.buying-results ~ *').forEach(el=>el.remove());
render();
