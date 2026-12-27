'use strict';
(async()=>{
 const {$,status,clamp,fetchNifti,slice,pickSlice}=NP, root='neuropsis-workbench/data/';
 const cache=new Map(), meshCache=new Map();let groups,chosen=[6,12],fraction=[.5,.5,.52],generation=0,vols=[null,null],probs=[null,null],mesh=null,yaw=-.5,pitch=.18,drag=null,loading=false;
 const panels=[...document.querySelectorAll('[data-group]')], names=['Axial','Coronal','Sagittal'];
 function mkViews(panel){const box=panel.querySelector('.views');names.forEach((n,i)=>{const e=document.createElement('div');e.className='slice';e.innerHTML='<h3>'+n+'</h3><canvas width="300" height="300" tabindex="0" aria-label="'+n+' MRI; click to move the crosshair"></canvas><label>'+n+' slice <output></output><input type="range" min="0" max="1000" value="500" aria-label="'+n+' slice position"></label>';box.appendChild(e);});}
 panels.forEach(mkViews);
 function getFile(f){if(!cache.has(f)){const p=fetchNifti(root+f).catch(e=>{cache.delete(f);throw e});cache.set(f,p);if(cache.size>14)cache.delete(cache.keys().next().value)}return cache.get(f)}
 function ijk(v){return fraction.map((f,i)=>Math.round(f*(v.d[i]-1)));}
 function render(){
  panels.forEach((p,g)=>{const v=vols[g],m=groups?.[chosen[g]];if(!v||!m)return;
   p.querySelector('[data-age]').textContent=m.label;p.querySelector('[data-cohort]').textContent=m.source+(m.n?' · n = '+m.n:'');
   const point=ijk(v),t=$('tissue').value,ov=t!=='none'&&probs[g]?probs[g]:null;
   p.querySelectorAll('.slice').forEach((s,i)=>{
    const d=NP.axes[i][2],rgb={GM:[237,158,83],WM:[92,195,185],CSF:[130,157,228]}[t];
    slice(s.querySelector('canvas'),v,i,point,{windowMax:255,overlay:ov?j=>[...rgb,ov.data[j]/100]:null});
    s.querySelector('input').value=Math.round(fraction[d]*1000);s.querySelector('output').textContent=(point[d]+1)+' / '+v.d[d];
   });
   p.querySelector('[data-overlay-status]').textContent=t==='none'?'T1-weighted average MRI':ov?t+' probability • '+ov.data[NP.idx(v.d,...point)].toFixed(0)+'% at crosshair':'Tissue maps unavailable for this cohort';
  });
  plot();drawMesh();
 }
 async function load(){
  if(!groups)return;let token=++generation;loading=true;status('life-status','Loading MRI volumes…');const t=$('tissue').value;try{
   const out=await Promise.all(chosen.map(async i=>{let m=groups[i],v=await getFile(m.files[0]),p=t==='none'||m.kind!=='adult'?null:await getFile(m.files[['GM','WM','CSF'].indexOf(t)+1]);if(p&&!NP.sameGrid(v,p))throw Error('Tissue and anatomical grids do not agree.');return [v,p]}));
   if(token!==generation)return;
   vols=out.map(x=>x[0]);probs=out.map(x=>x[1]);render();status('life-status','Ready. Drag a slice slider or select a point in either image.');
   loadMesh();
  }catch(e){if(token===generation){status('life-status',e.message,true);}}finally{if(token===generation)loading=false;}
 }
 function updateSelection(g,i){chosen[g]=clamp(i,0,groups.length-1);$('age'+g).value=chosen[g];$('age-range'+g).value=chosen[g];$('age-label'+g).textContent=groups[chosen[g]].label;load();}
 function plot(){if(!groups)return;const canvas=$('tissue-chart'),ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;ctx.clearRect(0,0,w,h);ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);const adult=groups.filter(x=>x.kind==='adult'),left=52,right=w-26,top=26,bottom=h-55;
  const X=a=>left+(a-25)/(95-25)*(right-left),Y=v=>bottom-v/65*(bottom-top);ctx.font='13px Inter,Arial';ctx.textAlign='right';ctx.textBaseline='middle';
  for(let y=0;y<=60;y+=15){ctx.strokeStyle='#dedfdc';ctx.beginPath();ctx.moveTo(left,Y(y));ctx.lineTo(right,Y(y));ctx.stroke();ctx.fillStyle='#586b75';ctx.fillText(y+'%',left-8,Y(y));}
  ctx.textAlign='center';ctx.textBaseline='top';for(let a=30;a<=90;a+=10){ctx.fillStyle='#53636e';ctx.fillText(a,X(a),bottom+10)}ctx.fillText('Age-band midpoint (years)',(left+right)/2,h-18);
  const colors=['#b97535','#267f80','#626eb4'];adult.forEach(a=>{if(chosen.some(i=>groups[i]===a)){ctx.fillStyle='#e9e0cd85';ctx.fillRect(X(a.age)-10,top,20,bottom-top);}});
  // Discrete points only: cross-sectional groups, no fitted or interpolated trajectory.
  colors.forEach((color,k)=>{adult.forEach(a=>{ctx.beginPath();ctx.arc(X(a.age),Y(a.fractions[k]),chosen.some(i=>groups[i]===a)?7:4.5,0,7);ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#fff';ctx.stroke()})});
  $('life-table').innerHTML=adult.map(a=>'<tr'+(chosen.some(i=>groups[i]===a)?' class="selected"':'')+'><td>'+a.label+'</td><td class="num">'+a.n+'</td>'+a.fractions.map(v=>'<td class="num">'+v.toFixed(1)+'%</td>').join('')+'</tr>').join('');
 }
 async function loadMesh(){const m=groups[chosen[+$('surface-group').value]];mesh=null;drawMesh();if(!m.surface){$('surface-caption').textContent='Select an adult BRAINS cohort to display its tissue boundary.';return;}try{if(!meshCache.has(m.id)){let r=await fetch(root+m.surface);if(!r.ok)throw Error('Surface data unavailable.');meshCache.set(m.id,await r.json());}if(groups[chosen[+$('surface-group').value]]!==m)return;mesh=meshCache.get(m.id);$('surface-caption').textContent=m.label+' · '+m.source+' · drag to rotate';drawMesh();}catch(e){$('surface-caption').textContent=e.message}}
 function drawMesh(){const c=$('life-mesh'),g=c.getContext('2d'),w=c.width,h=c.height;g.fillStyle='#101b25';g.fillRect(0,0,w,h);if(!mesh)return;let cs=Math.cos(yaw),sn=Math.sin(yaw),ct=Math.cos(pitch),st=Math.sin(pitch),scale=Math.min(w,h)/210;
  const pts=mesh.vertices.map(([a,b,c,nx,ny,nz])=>{let x=a/mesh.scale,y=b/mesh.scale,z=c/mesh.scale,xx=x*cs-y*sn,dep=x*sn+y*cs;let yy=z*ct-dep*st,d=dep*ct+z*st,nnx=nx*cs-ny*sn,nd=nx*sn+ny*cs,nny=nz*ct-nd*st,ndep=nd*ct+nz*st;return [w/2+xx*scale,h/2-yy*scale,d,nnx,nny,ndep]});
  const faces=[];for(const f of mesh.faces){const a=pts[f[0]],b=pts[f[1]],c=pts[f[2]],nz=(a[5]+b[5]+c[5])/3;if(nz< -6)continue;const light=clamp((-(a[3]+b[3]+c[3])*.30+(a[4]+b[4]+c[4])*.48+(a[5]+b[5]+c[5])*.82)/300,0,1);faces.push([a,b,c,(a[2]+b[2]+c[2])/3,light]);}
  faces.sort((a,b)=>a[3]-b[3]);g.lineWidth=.65;g.lineJoin='round';for(const [a,b,c,d,l] of faces){const v=60+Math.round(163*l);g.fillStyle=g.strokeStyle='rgb('+Math.min(255,v+15)+','+Math.min(255,v+11)+','+v+')';g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.lineTo(c[0],c[1]);g.closePath();g.fill();g.stroke();}
  g.fillStyle='#c3d0d7';g.font='12px Inter,Arial';g.fillText('3D atlas tissue boundary',12,20);
 }
 function changeFraction(g,plane,val){fraction[NP.axes[plane][2]]=val;render();}
 panels.forEach((p,g)=>p.querySelectorAll('.slice').forEach((s,i)=>{const c=s.querySelector('canvas'),input=s.querySelector('input');input.oninput=()=>{if(vols[g]&&!loading)changeFraction(g,i,+input.value/1000)};c.onclick=e=>{if(!vols[g]||loading)return;const q=pickSlice(c,e,ijk(vols[g]));if(q){fraction=q.map((x,k)=>x/Math.max(1,vols[g].d[k]-1));render()}};c.onkeydown=e=>{if(!vols[g]||loading||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const d=NP.axes[i][2];fraction[d]=clamp(fraction[d]+(['ArrowUp','ArrowRight'].includes(e.key)?1:-1)/Math.max(1,vols[g].d[d]-1),0,1);render()};}));
 let meshQueued=false;function requestMesh(){if(!meshQueued){meshQueued=true;requestAnimationFrame(()=>{meshQueued=false;drawMesh()})}} const c=$('life-mesh');c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,yaw,pitch]};c.onpointermove=e=>{if(drag){yaw=drag[2]+(e.clientX-drag[0])*.012;pitch=clamp(drag[3]-(e.clientY-drag[1])*.012,-1.5,1.5);requestMesh()}};c.onpointerup=c.onpointercancel=()=>drag=null;
 c.onkeydown=e=>{if(e.key.startsWith('Arrow')){e.preventDefault();yaw+=.12*((e.key==='ArrowRight')-(e.key==='ArrowLeft'));pitch=clamp(pitch+.12*((e.key==='ArrowUp')-(e.key==='ArrowDown')),-1.5,1.5);drawMesh()}};
 $('surface-group').onchange=loadMesh;$('reset-angle').onclick=()=>{yaw=-.5;pitch=.18;drawMesh()};$('tissue').onchange=load;$('life-plane').onchange=()=>{const opt=$('life-plane').value;panels.forEach(p=>{p.querySelector('.views').classList.toggle('single-plane',opt!=='all');p.querySelectorAll('.slice').forEach((el,i)=>el.hidden=opt!=='all'&&+opt!==i)});render()};$('reset-life').onclick=()=>{fraction=[.5,.5,.52];render()};
 try{const r=await fetch(root+'lifespan-manifest.json');if(!r.ok)throw Error('Could not load the cohort manifest.');groups=await r.json();for(let g=0;g<2;g++){const s=$('age'+g);groups.forEach((m,i)=>s.add(new Option(m.label+' · '+m.source,i)));s.value=chosen[g];const a=$('age-range'+g);a.max=groups.length-1;a.value=chosen[g];$('age-label'+g).textContent=groups[chosen[g]].label;s.onchange=()=>updateSelection(g,+s.value);a.oninput=()=>{$('age-label'+g).textContent=groups[+a.value].label};a.onchange=()=>updateSelection(g,+a.value);}load();}
 catch(e){status('life-status',e.message,true)}
})();
