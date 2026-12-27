'use strict';
(async()=>{
 const {$,status,clamp,idx,prod,world,invWorld,fetchNifti,sameGrid,saveMask,csv,download,readCSV,slice,pickSlice,esc}=NP, root='neuropsis-workbench/data/';
 let template,atlases={},labels,entries=[],selection=-1,point=[48,57,48],maskCombined=null,results=null,ready=false;
 const panes=[...document.querySelectorAll('.roi-slice')],colors=['#59c6bb','#e4a050','#af9be9','#c3c95e','#ee8d99','#7fb6eb'];
 let coordCache;
 function guard(){if(!ready)throw Error('Atlas data are still loading.');}
 function error(e){status('roi-status',e.message,true)}
 function setPoint(xyz){let p=invWorld(template.A,xyz);if(p.some((x,i)=>x<-.5||x>=template.d[i]-.5))throw Error('Coordinate is outside the reference grid.');point=p.map(Math.round);['rx','ry','rz'].forEach((k,i)=>$(k).value=xyz[i]);}
 function pointWorld(){return world(template.A,point)}
 function nameFor(atlas,n){return labels[atlas][n]||'Unlabelled'}
 function centreOf(mask){let n=0,p=[0,0,0];for(let z=0;z<template.d[2];z++)for(let y=0;y<template.d[1];y++)for(let x=0;x<template.d[0];x++)if(mask[idx(template.d,x,y,z)]){p[0]+=x;p[1]+=y;p[2]+=z;n++}return n?p.map(v=>Math.round(v/n)):null;}
 function sphere(xyz,r){const d=template.d,n=prod(d),mask=new Uint8Array(n);let v=invWorld(template.A,xyz);if(v.some((x,i)=>x<-.5||x>=d[i]-.5))throw Error('Sphere centre is outside the reference image.');const lo=v.map((x,i)=>Math.max(0,Math.floor(x-r/2))),hi=v.map((x,i)=>Math.min(d[i]-1,Math.ceil(x+r/2)));let count=0;
  for(let z=lo[2];z<=hi[2];z++)for(let y=lo[1];y<=hi[1];y++)for(let x=lo[0];x<=hi[0];x++){const w=world(template.A,[x,y,z]);if(w.reduce((s,q,j)=>s+(q-xyz[j])**2,0)<=r*r+1e-8){mask[idx(d,x,y,z)]=1;count++;}}
  if(!count)throw Error('The sphere contains no voxel centres on this grid. Choose a larger radius.');
  return {mask,count,warning:v.some((x,i)=>x-r/2<-.5||x+r/2>d[i]-.5)?'Sphere extends beyond reference grid.':''};
 }
 function coordInputs(){const a=['rx','ry','rz'].map(id=>$(id).value.trim());if(a.some(x=>x===''))throw Error('Enter all three MNI coordinates.');const x=a.map(Number);if(x.some(v=>!Number.isFinite(v)))throw Error('Invalid coordinate.');return x}
 function radius(val){let r=+val;if(!Number.isFinite(r)||r<1||r>50)throw Error('Use a radius between 1 and 50 mm.');return r}
 function uniqueName(name){return String(name||'ROI '+(entries.length+1)).slice(0,80)}
 function addSphere(name,xyz,r){const s=sphere(xyz,r);return {name:uniqueName(name),kind:'sphere',xyz,r,...s,centre:invWorld(template.A,xyz).map(Math.round)}}
 function setAtlasOptions(){const a=$('atlas-choice').value,v=$('atlas-region');v.replaceChildren();Object.entries(labels[a]).forEach(([id,name])=>v.add(new Option(name,id)))}
 function addAtlas(){guard();if(entries.length>=40)throw Error('Maximum 40 ROIs.');const a=$('atlas-choice').value,l=+$('atlas-region').value,t=atlases[a];let mask=Uint8Array.from(t.data,v=>v===l?1:0),count=mask.reduce((s,v)=>s+v,0);if(!count)throw Error('Atlas region has no labelled voxels.');entries.push({name:nameFor(a,l),kind:'atlas',atlas:a,label:l,mask,count,centre:centreOf(mask),warning:''});choose(entries.length-1);}
 function combined(){if(!entries.length)return null;const op=$('mask-op').value,m=new Uint8Array(entries[0].mask),n=m.length;for(let j=1;j<entries.length;j++){const o=entries[j].mask;for(let i=0;i<n;i++)m[i]=op==='union'?(m[i]|o[i]):op==='intersection'?(m[i]&o[i]):(m[i]&!o[i]);}return m}
 function countMask(m){return m?m.reduce((s,v)=>s+v,0):0}
 function choose(j){selection=j;if(entries[j]){point=entries[j].centre.slice();const xyz=entries[j].xyz||pointWorld();['rx','ry','rz'].forEach((k,i)=>$(k).value=Number(xyz[i].toFixed(2)));}refresh()}
 function list(){
  $('roi-list').innerHTML=entries.length?entries.map((e,i)=>'<tr class="clickable '+(i===selection?'selected':'')+'" data-id="'+i+'"><td><span style="color:'+colors[i%colors.length]+'">●</span> '+esc(e.name)+'</td><td>'+esc(e.kind==='sphere'?e.xyz.join(', ')+' · '+e.r+' mm':e.atlas)+'</td><td class="num">'+e.count.toLocaleString()+'</td><td><button type="button" data-remove="'+i+'" aria-label="Remove '+esc(e.name)+'">×</button></td></tr>').join(''):'<tr><td colspan="4">No masks yet. Add a sphere or atlas region.</td></tr>';
  $('roi-list').querySelectorAll('tr[data-id]').forEach(r=>r.onclick=()=>choose(+r.dataset.id));$('roi-list').querySelectorAll('button').forEach(b=>b.onclick=e=>{e.stopPropagation();entries.splice(+b.dataset.remove,1);selection=Math.min(selection,entries.length-1);refresh()});
 }
 function overlap(){
  const sel=$('overlap-mask').value==='selected'?entries[selection]?.mask:maskCombined,at=$('overlap-atlas').value;
  let cnt=countMask(sel);const map=new Map(),t=atlases[at];if(cnt)for(let i=0;i<sel.length;i++)if(sel[i]){const l=t.data[i];map.set(l,(map.get(l)||0)+1)}
  const rows=[...map].sort((a,b)=>b[1]-a[1]);$('overlap-body').innerHTML=rows.length?rows.map(([l,n])=>'<tr><td>'+esc(nameFor(at,l))+'</td><td class="num">'+n+'</td><td class="num">'+(100*n/cnt).toFixed(1)+'%</td></tr>').join(''):'<tr><td colspan="3">No voxels in the selected mask.</td></tr>';
  $('overlap-csv').disabled=!cnt;return {rows,cnt,at};
 }
 function render(){
  const o=$('overlay-mode').value,t=atlases[$('overlap-atlas').value],m=o==='selected'?entries[selection]?.mask:maskCombined;
  const palette=[92,195,185];const atColor=[220,163,82];const ai=idx(template.d,...point);const w=pointWorld();
  $('roi-world').textContent=w.map(x=>x.toFixed(1)).join(', ')+' mm';
  $('roi-cortical').textContent=nameFor('cortical',atlases.cortical.data[ai]);$('roi-subcortical').textContent=nameFor('subcortical',atlases.subcortical.data[ai]);
  panes.forEach((p,i)=>{slice(p.querySelector('canvas'),template,i,point,{overlay:j=>m&&m[j]?[...palette,1]:$('show-atlas').checked&&t.data[j]?[...atColor,.42]:null,markers:entries.filter(e=>e.kind==='sphere').map((e,i)=>({ijk:e.centre,col:colors[i%colors.length]}))});const d=NP.axes[i][2];p.querySelector('input').max=template.d[d]-1;p.querySelector('input').value=point[d];p.querySelector('output').textContent=point[d]+1;});
 }
 function refresh(){if(!ready)return;maskCombined=combined();const n=countMask(maskCombined);
  $('mask-voxels').textContent=n.toLocaleString();$('mask-volume').textContent=(n*NP.voxVol(template.A)).toLocaleString(undefined,{maximumFractionDigits:1})+' mm³';
  $('save-mask').disabled=!n;$('save-selected').disabled=selection<0||!entries[selection];$('extract').disabled=!entries.length;
  $('save-recipe').disabled=!entries.length;$('save-python').disabled=!entries.length;
  list();render();overlap();results=null;$('extraction-body').innerHTML='';$('extraction-csv').disabled=true;
 }
 function recipe(){return {space:'MNI152NLin2009cAsym',resolution_mm:2,template:'mni-reference.nii.gz',centre_criterion:'voxel centre distance <= radius in mm',atlas_threshold_percent:25,atlas_license:'Harvard-Oxford, FSL/TemplateFlow, CC BY-SA 4.0',atlas_files:{cortical:'ho-cortical.nii.gz',subcortical:'ho-subcortical.nii.gz'},operation:$('mask-op').value,entries:entries.map(({name,kind,xyz,r,atlas,label,count,warning})=>({name,kind,xyz,r,atlas,label,count,warning}))}}
 function Python(){const spec=JSON.stringify(recipe());return '# Generated by Neuropsis ROI Workbench\n# Run beside the downloaded reference and atlas files. pip install nibabel numpy\nimport json, numpy as np, nibabel as nib\nfrom pathlib import Path\nrecipe=json.loads('+JSON.stringify(spec)+')\nref=nib.load(recipe["template"])\nshape=ref.shape[:3]\nijk=np.indices(shape,dtype=float).reshape(3,-1).T\nxyz=nib.affines.apply_affine(ref.affine,ijk)\nmasks=[]\nfor e in recipe["entries"]:\n    if e["kind"]=="sphere":\n        m=(((xyz-np.asarray(e["xyz"]))**2).sum(1)<=e["r"]**2+1e-8).reshape(shape)\n    else:\n        atlas=nib.load(recipe["atlas_files"][e["atlas"]])\n        assert atlas.shape==shape and np.allclose(atlas.affine,ref.affine,atol=.01,rtol=0)\n        m=atlas.get_fdata()==e["label"]\n    masks.append(m)\n    assert int(m.sum())==e["count"]\n    nib.save(nib.Nifti1Image(m.astype(np.uint8),ref.affine),"roi_%02d.nii.gz"%len(masks))\nresult=masks[0].copy()\nfor m in masks[1:]:\n    if recipe["operation"]=="union": result |= m\n    elif recipe["operation"]=="intersection": result &= m\n    else: result &= ~m\nnib.save(nib.Nifti1Image(result.astype(np.uint8),ref.affine),"combined.nii.gz")\n';}
 async function extract(){guard();if(!$('aligned').checked)throw Error('Confirm the input images have already been registered and resampled to this exact reference grid.');const files=[...$('images-in').files];if(!files.length)throw Error('Choose one or more NIfTI images.');if(!entries.length)throw Error('Create at least one ROI.');$('extract').disabled=true;status('extract-status','Reading images locally…');const rows=[], masks=entries.map(e=>({name:e.name,ix:Int32Array.from(e.mask.reduce((a,v,i)=>(v&&a.push(i),a),[]))}));if(maskCombined) masks.push({name:'Combined ('+$('mask-op').value+')',ix:Int32Array.from(maskCombined.reduce((a,v,i)=>(v&&a.push(i),a),[]))});
  try{for(const f of files){if(f.size>250e6)throw Error(f.name+': compressed file exceeds 250 MB.');const a=await NP.readNifti(f);if(a.units!==2||a.conflict||!sameGrid(template,a))throw Error(f.name+': grid, affine, millimetre units or qform/sform are incompatible. No resampling is performed.');if(a.nt>1000)throw Error(f.name+': maximum 1000 volumes per file.');const n=prod(a.d);for(let t=0;t<a.nt;t++){for(const m of masks){let c=0,sum=0,ss=0;for(const i of m.ix){const v=a.data[t*n+i];if(Number.isFinite(v)){c++;sum+=v;ss+=v*v}}rows.push([f.name,t+1,m.name,c,c?sum/c:null,c>1?Math.sqrt(Math.max(0,(ss-sum*sum/c)/(c-1))):null]);}}status('extract-status','Processed '+f.name+'.');}
   results=rows;$('extraction-body').innerHTML=rows.slice(0,100).map(r=>'<tr>'+r.map((x,j)=>'<td>'+esc(x==null?'—':j>3?x.toPrecision(6):x)+'</td>').join('')+'</tr>').join('');$('extraction-csv').disabled=false;status('extract-status',rows.length+' rows calculated; '+Math.min(100,rows.length)+' shown. Download CSV for all rows.');
  }catch(e){results=null;$('extraction-body').innerHTML='';$('extraction-csv').disabled=true;status('extract-status',e.message,true);}finally{$('extract').disabled=false}
 }
 $('add-sphere').onclick=()=>{try{guard();if(entries.length>=40)throw Error('Maximum 40 ROIs.');let e=addSphere($('roi-name').value,coordInputs(),radius($('roi-radius').value));entries.push(e);choose(entries.length-1);status('roi-status',e.warning||'Sphere added.');}catch(e){error(e)}};
 $('goto').onclick=()=>{try{guard();setPoint(coordInputs());render();status('roi-status','Nearest template voxel selected.');}catch(e){error(e)}};
 $('batch-add').onclick=()=>{try{guard();let txt=$('coords').value.trim();if(!txt)throw Error('Paste at least one coordinate row.');let rows=txt.includes('\t')?txt.split(/\r?\n/).map(l=>l.split('\t')):readCSV(txt);if(rows[0][0].trim().toLowerCase()==='name')rows.shift();if(entries.length+rows.length>40)throw Error('Maximum 40 ROIs.');const made=rows.map((r,i)=>{if(r.length!==5||r.slice(1).some(v=>!String(v).trim()||!Number.isFinite(+v)))throw Error('Row '+(i+1)+': expected name,x,y,z,radius.');return addSphere(r[0],r.slice(1,4).map(Number),radius(r[4]));});entries.push(...made);choose(entries.length-1);status('roi-status',made.length+' spheres added. '+made.filter(e=>e.warning).length+' extend beyond the grid.');}catch(e){error(e)}};
 $('atlas-choice').onchange=setAtlasOptions;$('add-atlas').onclick=()=>{try{addAtlas();status('roi-status','Anatomical atlas mask added.')}catch(e){error(e)}};
 $('mask-op').onchange=refresh;$('overlay-mode').onchange=render;$('show-atlas').onchange=render;$('overlap-atlas').onchange=()=>{render();overlap()};$('overlap-mask').onchange=overlap;
 $('clear-rois').onclick=()=>{entries=[];selection=-1;refresh();status('roi-status','Masks cleared.');}
 $('save-mask').onclick=async()=>{try{await saveMask(template,maskCombined,'neuropsis_'+$('mask-op').value,entries.some(e=>e.kind==='atlas')?'Neuropsis; Harvard-Oxford (FSL/TemplateFlow), CC BY-SA 4.0':undefined)}catch(e){error(e)}};
 $('save-selected').onclick=async()=>{try{await saveMask(template,entries[selection].mask,'neuropsis_roi_'+(selection+1),entries[selection].kind==='atlas'?'Neuropsis; Harvard-Oxford (FSL/TemplateFlow), CC BY-SA 4.0':undefined)}catch(e){error(e)}};
 $('save-recipe').onclick=()=>download(JSON.stringify(recipe(),null,2),'neuropsis_roi_recipe.json','application/json');
 $('save-python').onclick=()=>download(Python(),'neuropsis_roi_reproduce.py','text/plain');
 $('overlap-csv').onclick=()=>{let {rows,cnt,at}=overlap();download('atlas,label,voxels,percent_of_mask\n'+rows.map(([l,n])=>[csv(at),csv(nameFor(at,l)),n,(n/cnt*100).toFixed(5)].join(',')).join('\n'),'neuropsis_overlap.csv','text/csv')};
 $('extract').onclick=()=>extract().catch(e=>status('extract-status',e.message,true));$('extraction-csv').onclick=()=>{if(results)download('file,volume,roi,finite_voxels,mean,sample_sd\n'+results.map(r=>r.map(csv).join(',')).join('\n'),'neuropsis_roi_extraction.csv','text/csv')};
 panes.forEach((p,i)=>{const c=p.querySelector('canvas'),r=p.querySelector('input');r.oninput=()=>{point[NP.axes[i][2]]=+r.value;render()};c.onclick=e=>{if(!ready)return;let q=pickSlice(c,e,point);if(q){point=q;pointWorld().forEach((x,i)=>$(['rx','ry','rz'][i]).value=x.toFixed(1));render()}};c.onkeydown=e=>{if(ready&&e.key.startsWith('Arrow')){e.preventDefault();const d=NP.axes[i][2];point[d]=clamp(point[d]+(['ArrowUp','ArrowRight'].includes(e.key)?1:-1),0,template.d[d]-1);render()}}});
 try{status('roi-status','Loading the MNI template and Harvard–Oxford atlases…');const [t,c,s,l]=await Promise.all([fetchNifti(root+'mni-reference.nii.gz'),fetchNifti(root+'ho-cortical.nii.gz'),fetchNifti(root+'ho-subcortical.nii.gz'),fetch(root+'roi-labels.json').then(r=>{if(!r.ok)throw Error('Atlas labels missing.');return r.json()})]);if(!sameGrid(t,c)||!sameGrid(t,s)||t.units!==2)throw Error('Reference and label grids disagree.');template=t;template.max=NP.percentile(t.data);atlases={cortical:c,subcortical:s};labels=l;ready=true;setAtlasOptions();setPoint([-42,-22,54]);entries.push(addSphere('Example · motor-region coordinate',[-42,-22,54],6));selection=0;refresh();status('roi-status','Ready. The example coordinate is illustrative, not a prescribed target.');}
 catch(e){error(e)}
})();
