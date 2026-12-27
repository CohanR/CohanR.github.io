/* Neuropsis shared NIfTI-1 and plotting utilities. No external runtime dependencies. */
'use strict';
window.NP=(()=>{
 const $=id=>document.getElementById(id), clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
 const prod=a=>a.reduce((x,y)=>x*y,1);
 const idx=(d,x,y,z)=>x+d[0]*(y+d[1]*z);
 const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const csv=s=>'"'+String(s??'').replaceAll('"','""')+'"';
 const status=(id,msg,err=false)=>{$(id).textContent=msg;$(id).classList.toggle('error',err);};
 const download=(data,name,type='application/octet-stream')=>{const a=document.createElement('a'),u=URL.createObjectURL(new Blob([data],{type}));a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),3000)};
 async function decompress(buf,max=600e6){
   if(buf.byteLength<2)throw Error('File is empty.');
   if(new Uint8Array(buf)[0]!==31||new Uint8Array(buf)[1]!==139)return buf;
   if(!('DecompressionStream' in window))throw Error('This browser cannot decompress .nii.gz. Use an uncompressed .nii file.');
   const reader=new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
   let n=0,parts=[];for(;;){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>max){await reader.cancel();throw Error('Decompressed image is too large for this browser.');}parts.push(value);}
   const out=new Uint8Array(n);let pos=0;for(const v of parts){out.set(v,pos);pos+=v.length;}return out.buffer;
 }
 function parseNifti(buf){
   if(buf.byteLength<352)throw Error('Invalid or incomplete NIfTI-1 file.');
   const v=new DataView(buf),le=v.getInt32(0,true)===348;
   if(v.getInt32(0,le)!==348||String.fromCharCode(...new Uint8Array(buf,344,3))!=='n+1')throw Error('Only single-file NIfTI-1 (.nii or .nii.gz) is supported.');
   const nd=v.getInt16(40,le);if(nd<3||nd>4)throw Error('Only 3D and 4D images are supported.');
   const d=[42,44,46].map(o=>v.getInt16(o,le)),nt=nd===4?v.getInt16(48,le):1;
   if(d.some(x=>x<1)||nt<1||prod(d)*nt>100e6)throw Error('Invalid dimensions or image exceeds 100 million voxels.');
   const dt=v.getInt16(70,le),reads={2:['getUint8',1],4:['getInt16',2],8:['getInt32',4],16:['getFloat32',4],64:['getFloat64',8],256:['getInt8',1],512:['getUint16',2],768:['getUint32',4]};
   if(!reads[dt])throw Error('Unsupported NIfTI datatype: '+dt+'.');
   const [read,bytes]=reads[dt],offset=v.getFloat32(108,le),n=prod(d)*nt;
   if(v.getInt16(72,le)!==bytes*8||!Number.isInteger(offset)||offset<352||offset+n*bytes>buf.byteLength)throw Error('NIfTI data are incomplete or inconsistent.');
   const pix=Array.from({length:8},(_,i)=>v.getFloat32(76+i*4,le));
   const qcode=v.getInt16(252,le),scode=v.getInt16(254,le);
   const units=v.getUint8(123),spatial=units&7;
   let q=null,s=null;
   if(qcode>0){
    let [b,c,e]=[256,260,264].map(o=>v.getFloat32(o,le)),a=Math.sqrt(Math.max(0,1-b*b-c*c-e*e));
    let norm=Math.hypot(b,c,e);if(norm>1){b/=norm;c/=norm;e/=norm;a=0}
    const R=[[a*a+b*b-c*c-e*e,2*b*c-2*a*e,2*b*e+2*a*c],[2*b*c+2*a*e,a*a+c*c-b*b-e*e,2*c*e-2*a*b],[2*b*e-2*a*c,2*c*e+2*a*b,a*a+e*e-c*c-b*b]];
    q=R.map((row,i)=>row.map((x,j)=>x*Math.abs(pix[j+1])*(j===2&&pix[0]<0?-1:1)).concat(v.getFloat32(268+i*4,le)));
   }
   if(scode>0)s=Array.from({length:3},(_,i)=>Array.from({length:4},(_,j)=>v.getFloat32(280+i*16+j*4,le)));
   const A=s||q;if(!A||A.flat().some(x=>!Number.isFinite(x)))throw Error('A valid sform or qform is required.');
   const conflict=!!(s&&q&&s.some((row,i)=>row.some((x,j)=>Math.abs(x-q[i][j])>.02)));
   const factor=spatial===1?1000:spatial===3?.001:1;
   const affine=A.map(row=>row.map(x=>x*factor));
   const slope0=v.getFloat32(112,le),slope=Number.isFinite(slope0)&&slope0!==0?slope0:1;
   const inter=slope0!==0&&Number.isFinite(slope0)&&Number.isFinite(v.getFloat32(116,le))?v.getFloat32(116,le):0;
   const data=new Float32Array(n);for(let i=0;i<n;i++)data[i]=v[read](offset+i*bytes,le)*slope+inter;
   return {d,nt,data,A:affine,conflict,units:spatial,le,header:new Uint8Array(buf.slice(0,348)),qcode,scode,pix};
 }
 const readNifti=async f=>parseNifti(await decompress(f instanceof ArrayBuffer?f:await f.arrayBuffer()));
 async function fetchNifti(path){const res=await fetch(path);if(!res.ok)throw Error('Could not load '+path+' ('+res.status+').');return readNifti(await res.arrayBuffer());}
 const world=(A,p)=>A.map(r=>r[0]*p[0]+r[1]*p[1]+r[2]*p[2]+r[3]);
 function invWorld(A,p){
  const [a,b,c]=A[0], [d,e,f]=A[1],[g,h,i]=A[2], det=a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g);
  if(Math.abs(det)<1e-12)throw Error('Singular spatial affine.');
  const x=p[0]-A[0][3],y=p[1]-A[1][3],z=p[2]-A[2][3];
  return [(x*(e*i-f*h)+y*(c*h-b*i)+z*(b*f-c*e))/det,(x*(f*g-d*i)+y*(a*i-c*g)+z*(c*d-a*f))/det,(x*(d*h-e*g)+y*(b*g-a*h)+z*(a*e-b*d))/det];
 }
 const sameGrid=(a,b)=>a.d.every((x,i)=>x===b.d[i])&&a.A.every((r,i)=>r.every((x,j)=>Math.abs(x-b.A[i][j])<=.01));
 const voxVol=A=>Math.abs(A[0][0]*(A[1][1]*A[2][2]-A[1][2]*A[2][1])-A[0][1]*(A[1][0]*A[2][2]-A[1][2]*A[2][0])+A[0][2]*(A[1][0]*A[2][1]-A[1][1]*A[2][0]));
 function maskNifti(t,data,description="Neuropsis ROI mask; MNI152NLin2009cAsym"){
  if(data.length!==prod(t.d))throw Error('Mask size mismatch.');
  const b=new Uint8Array(352+data.length);b.set(t.header);const v=new DataView(b.buffer),le=t.le;
  v.setInt16(40,3,le);for(let j=4;j<8;j++)v.setInt16(40+2*j,1,le);
  for(let o=56;o<=64;o+=4)v.setFloat32(o,0,le);
  v.setInt16(68,0,le);v.setInt16(70,2,le);v.setInt16(72,8,le);v.setFloat32(108,352,le);v.setFloat32(112,1,le);v.setFloat32(116,0,le);v.setFloat32(124,1,le);v.setFloat32(128,0,le);v.setInt16(252,0,le);v.setInt16(254,4,le);v.setUint8(123,2);
  for(let i=0;i<3;i++)for(let j=0;j<4;j++)v.setFloat32(280+i*16+j*4,t.A[i][j],le);
  b.fill(0,148,252);b.set(new TextEncoder().encode(description).slice(0,79),148);
  b.set(data,352);return b;
 }
 async function saveMask(t,data,name,description){
  const b=maskNifti(t,data,description);if('CompressionStream' in window){const gz=await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();download(gz,name+'.nii.gz');}else download(b,name+'.nii');
 }
 function percentile(data,p=.995){let a=[];const step=Math.max(1,Math.floor(data.length/90000));for(let i=0;i<data.length;i+=step)if(Number.isFinite(data[i])&&data[i]>0)a.push(data[i]);a.sort((a,b)=>a-b);return a[Math.floor((a.length-1)*p)]||1;}
 // RAS-oriented anatomy: all shipped display volumes have diagonal positive axes.
 const axes=[[0,1,2],[0,2,1],[1,2,0]];
 function slice(canvas,v,plane,ijk,{overlay=null,alpha=.55,cross=true,windowMax=v.max||percentile(v.data),markers=[]}={}){
  const [ax,ay,az]=axes[plane],d=v.d,W=d[ax],H=d[ay];
  const C=canvas.getContext('2d'),w=canvas.width,h=canvas.height,pixelX=Math.abs(v.A[ax][ax]),pixelY=Math.abs(v.A[ay][ay]);
  const sc=Math.min((w-18)/(W*pixelX),(h-18)/(H*pixelY)),dw=W*pixelX*sc,dh=H*pixelY*sc,ox=(w-dw)/2,oy=(h-dh)/2;
  const p=document.createElement('canvas');p.width=W;p.height=H;const g=p.getContext('2d'),im=g.createImageData(W,H);let pos=[0,0,0];pos[az]=clamp(Math.round(ijk[az]),0,d[az]-1);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   pos[ax]=x;pos[ay]=H-1-y;const i=idx(d,...pos),o=(y*W+x)*4,z=clamp(v.data[i]/windowMax,0,1)*255;
   let rgb=[z,z,z];if(overlay){const q=overlay(i);if(q&&q[3]>0){let a=alpha*q[3];rgb=rgb.map((r,j)=>r*(1-a)+q[j]*a);}}
   im.data[o]=rgb[0];im.data[o+1]=rgb[1];im.data[o+2]=rgb[2];im.data[o+3]=255;
  }
  g.putImageData(im,0,0);C.fillStyle='#050a10';C.fillRect(0,0,w,h);C.imageSmoothingEnabled=true;C.drawImage(p,ox,oy,dw,dh);
  const tx=x=>ox+(x+.5)*dw/W,ty=y=>oy+(H-y-.5)*dh/H;
  if(cross){C.strokeStyle='#e7ce9bb0';C.lineWidth=1;C.beginPath();C.moveTo(tx(ijk[ax]),oy);C.lineTo(tx(ijk[ax]),oy+dh);C.moveTo(ox,ty(ijk[ay]));C.lineTo(ox+dw,ty(ijk[ay]));C.stroke();}
  for(const m of markers){const pt=m.ijk;if(Math.abs(pt[az]-ijk[az])>1)continue;C.beginPath();C.arc(tx(pt[ax]),ty(pt[ay]),5,0,7);C.strokeStyle=m.col||'#78d9ce';C.lineWidth=2;C.stroke();}
  C.font='12px Inter,Arial';C.fillStyle='#c8d3de';C.textBaseline='top';C.fillText(ax===0?'L':'P',4,4);C.textAlign='right';C.fillText(ax===0?'R':'A',w-4,4);C.textAlign='center';C.fillText(ay===1?'A':'S',w/2,4);C.textBaseline='bottom';C.fillText(ay===1?'P':'I',w/2,h-4);C.textAlign='left';
  canvas._slice={ox,oy,dw,dh,W,H,ax,ay,az};
 }
 function pickSlice(canvas,event,ijk){const r=canvas.getBoundingClientRect(),s=canvas._slice;if(!s)return null;const x=(event.clientX-r.left)*canvas.width/r.width,y=(event.clientY-r.top)*canvas.height/r.height;if(x<s.ox||y<s.oy||x>s.ox+s.dw||y>s.oy+s.dh)return null;let out=ijk.slice();out[s.ax]=clamp(Math.floor((x-s.ox)*s.W/s.dw),0,s.W-1);out[s.ay]=clamp(s.H-1-Math.floor((y-s.oy)*s.H/s.dh),0,s.H-1);return out;}
 function readCSV(text){
   const rows=[];let row=[],s='',q=false;for(let i=0;i<text.length;i++){let c=text[i];if(q){if(c==='"'&&text[i+1]==='"'){s+='"';i++;}else if(c==='"')q=false;else s+=c;}else if(c==='"'){if(s.length)throw Error('Malformed CSV quote.');q=true;}else if(c===','){row.push(s);s='';}else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(s);if(row.some(x=>x.trim()))rows.push(row);row=[];s='';}else s+=c;}if(q)throw Error('Unclosed CSV quote.');row.push(s);if(row.some(x=>x.trim()))rows.push(row);return rows;
 }
 return {$,clamp,prod,idx,esc,csv,status,download,parseNifti,readNifti,fetchNifti,world,invWorld,sameGrid,voxVol,maskNifti,saveMask,percentile,slice,pickSlice,readCSV,axes};
})();
