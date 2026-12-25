/* HIKARI ./VIEWER: Book mode (page turning) and image properties. Loaded after the main script. */
const TURNS={slide:'Slide',flip:'Flip page',fade:'Fade',none:'No effect'};
const Extras=(()=>{
  let B=null; /* the open book */
  const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
  const calm=matchMedia('(prefers-reduced-motion: reduce)');
  const remember=(d,i)=>{d.bp=i;safe(put('docs',d))};

  /* ---------- page sources ---------- */
  /* flowing text (Markdown, Word, EPUB, slides, code) is split into screen-sized columns */
  function flowSource(d,chapters){
    let tpl=null,n=1,w=0,h=0,GAP=36;
    return{
      chapters,
      async layout(stage){
        const out=chapters?chapters.el():$('#out');
        const page=node('div','bk-page'),clip=page.appendChild(node('div','bk-clip')),flow=clip.appendChild(node('div','bk-flow'));
        stage.textContent='';stage.appendChild(page);
        w=clip.clientWidth;h=clip.clientHeight;
        flow.style.cssText='width:'+w+'px;column-width:'+w+'px;column-gap:'+GAP+'px';flow.style.setProperty('--bkh',h+'px');
        for(const c of out.childNodes)flow.appendChild(c.cloneNode(true));
        flow.querySelectorAll('[id]').forEach(e=>e.removeAttribute('id'));
        flow.querySelectorAll('.rd-foot-nav,.rd-sticky,button').forEach(e=>e.remove());
        flow.querySelectorAll('details').forEach(e=>e.open=true);
        /* lazy or unreachable pictures must not hold the book back */
        const pics=[...flow.querySelectorAll('img')];pics.forEach(i=>i.loading='eager');
        await Promise.race([Promise.all(pics.map(i=>i.decode().catch(()=>{}))),new Promise(r=>setTimeout(r,2500))]);
        n=Math.max(1,Math.round((flow.scrollWidth+GAP)/(w+GAP)));
        tpl=page;tpl.remove();
      },
      count:()=>n,
      async make(i){const p=tpl.cloneNode(true);p.querySelector('.bk-flow').style.transform='translateX('+(-i*(w+GAP))+'px)';return p},
      start:()=>Math.min(d.bp||0,n-1),
      save:i=>remember(d,i),
      label:i=>(chapters?'Part '+(chapters.at()+1)+'/'+chapters.count+' · ':'')+(i+1)+' / '+n,
    };
  }
  const holder=child=>{const p=node('div','bk-page bk-center');p.appendChild(child);return p};
  async function picture(url,alt){const im=node('img');im.alt=alt;im.draggable=false;im.src=url;await im.decode().catch(()=>{});return holder(im)}
  function imageSource(d){
    const items=(lastLs&&lastLs.items||[]).filter(x=>!x.d&&IMG.test(ext(x.n))).sort((a,b)=>a.n.localeCompare(b.n,undefined,{numeric:true}));
    let list=items.map(x=>({name:x.n,url:fileUrl(x.p)}));
    let at=list.findIndex(x=>x.url===d.src);
    if(at<0){list=[{name:d.name,url:d.text}];at=0}
    let last=at;
    return{count:()=>list.length,make:i=>picture(list[i].url,list[i].name),start:()=>at,save:i=>{last=i},
      label:i=>(i+1)+' / '+list.length+' · '+list[i].name,
      done:()=>{if(last!==at)openUrl(list[last].url)}};
  }

  /* ---------- the book ---------- */
  async function open(src,d){
    close();
    const root=node('div');root.id='bk';
    const top=root.appendChild(node('div','bk-bar'));
    const x=top.appendChild(node('button','','✕'));x.type='button';x.title='Close';x.onclick=()=>history.back();
    top.appendChild(node('b','',d.name.split('/').pop()));
    const fx=top.appendChild(node('select'));fx.setAttribute('aria-label','Page turn effect');
    for(const k in TURNS)fx.appendChild(new Option(TURNS[k],k));
    fx.value=S.turn;fx.onchange=()=>{S.turn=fx.value;saveS();fx.blur()};
    const stage=root.appendChild(node('div'));stage.id='bkst';
    const foot=root.appendChild(node('div','bk-bar bk-foot'));
    const prev=foot.appendChild(node('button','','‹')),label=foot.appendChild(node('span')),next=foot.appendChild(node('button','','›'));
    prev.type=next.type='button';prev.title='Previous page';next.title='Next page';
    document.body.appendChild(root);
    document.body.classList.add('booked');
    history.pushState({hvBook:1},'');
    const me=B={src,root,stage,label,i:0,busy:true};
    prev.onclick=()=>turn(-1);next.onclick=()=>turn(1);
    try{
      if(src.layout)await src.layout(stage);
      me.i=src.start();
      const page=await src.make(me.i);
      if(B!==me)return;
      stage.textContent='';stage.appendChild(page);label.textContent=src.label(me.i);
    }catch(e){console.error(e);toast('Could not lay out the pages');}
    me.busy=false;

    let from=null;
    stage.onpointerdown=e=>{from={x:e.clientX,y:e.clientY}};
    stage.onpointercancel=()=>{from=null};
    stage.onpointerup=e=>{
      if(!from)return;const dx=e.clientX-from.x,dy=e.clientY-from.y;from=null;
      const back=me.src.rtl?-1:1;
      if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy))return turn((dx<0?1:-1)*back);
      if(Math.hypot(dx,dy)>10||e.target.closest('a,summary'))return;
      const r=stage.getBoundingClientRect(),at=(e.clientX-r.left)/r.width;
      if(at<.3)turn(-back);else if(at>.7)turn(back);else root.classList.toggle('bare');
    };
    stage.onclick=e=>{if(e.target.closest('a'))return;e.preventDefault();e.stopPropagation()};
  }
  async function turn(dir){
    const me=B;if(!me||me.busy)return;
    me.busy=true;
    try{
      let i=me.i+dir;
      const ch=me.src.chapters;
      if(i<0||i>=me.src.count()){
        if(!ch||ch.at()+dir<0||ch.at()+dir>=ch.count){toast(dir>0?'Last page':'First page');return}
        const keep=me.stage.firstElementChild.cloneNode(true);
        await ch.go(ch.at()+dir);
        if(B!==me)return;
        await me.src.layout(me.stage);
        me.stage.appendChild(keep);
        i=dir>0?0:me.src.count()-1;
      }
      const page=await me.src.make(i);
      if(B!==me)return;
      await animate(me.stage,page,dir,!!me.src.rtl);
      me.i=i;me.src.save(i);me.label.textContent=me.src.label(i);
    }catch(e){toast(e.message||'Could not turn the page')}
    finally{me.busy=false}
  }
  async function animate(stage,page,dir,rtl){
    const old=stage.firstElementChild,kind=calm.matches?'none':S.turn,s=rtl?-1:1;
    if(!old||kind==='none'){stage.textContent='';stage.appendChild(page);return}
    const t={duration:kind==='flip'?520:300,easing:'cubic-bezier(.3,.7,.3,1)',fill:'both'};
    const runs=[];
    if(kind==='flip'){
      /* forward: the old sheet lifts off the new one. back: the previous sheet swings in over the old one */
      const flat={transform:'rotateY(0deg)',filter:'brightness(1)'},up={transform:'rotateY('+(-100*s)+'deg)',filter:'brightness(.55)'};
      const sheet=dir>0?old:page;
      sheet.classList.add('bk-sheet');sheet.style.transformOrigin=(rtl?'right':'left')+' center';
      if(dir>0)stage.insertBefore(page,old);else stage.appendChild(page);
      runs.push(sheet.animate(dir>0?[flat,up]:[up,flat],t));
    }else if(kind==='slide'){
      stage.appendChild(page);
      runs.push(old.animate([{transform:'translateX(0)'},{transform:'translateX('+(-100*dir*s)+'%)'}],t),
                page.animate([{transform:'translateX('+(100*dir*s)+'%)'},{transform:'translateX(0)'}],t));
    }else{
      stage.appendChild(page);
      runs.push(page.animate([{opacity:0},{opacity:1}],t));
    }
    await Promise.all(runs.map(a=>a.finished.catch(()=>{})));
    old.remove();page.classList.remove('bk-sheet');page.getAnimations().forEach(a=>a.cancel());
  }
  function close(){
    const me=B;if(!me)return;
    B=null;me.root.remove();document.body.classList.remove('booked');
    if(me.src.done)me.src.done(me.i);
  }
  addEventListener('popstate',close);
  addEventListener('keydown',e=>{
    if(!B||e.target.matches('select'))return;
    const s=B.src.rtl?-1:1,k=e.key;
    if(k==='ArrowRight')turn(s);else if(k==='ArrowLeft')turn(-s);else if(k==='PageDown'||k===' ')turn(1);else if(k==='PageUp')turn(-1);else if(k==='Escape')history.back();else return;
    e.preventDefault();e.stopImmediatePropagation();
  },true);
  let rt=0,lastW=innerWidth;
  addEventListener('resize',()=>{if(!B||!B.src.layout||innerWidth===lastW)return;lastW=innerWidth;clearTimeout(rt);rt=setTimeout(async()=>{
    const me=B;if(!me||me.busy)return;me.busy=true;const at=me.i/me.src.count();
    await me.src.layout(me.stage);me.i=Math.min(me.src.count()-1,Math.round(at*me.src.count()));
    me.stage.appendChild(await me.src.make(me.i));me.label.textContent=me.src.label(me.i);me.busy=false},250)});

  /* ---------- image properties ---------- */
  const TAGS={0x010f:'make',0x0110:'model',0x0112:'orientation',0x0131:'software',0x0132:'modified',0x013b:'artist',0x8298:'copyright',0x010e:'description',
    0x829a:'exposure',0x829d:'fnumber',0x8827:'iso',0x9003:'taken',0x9004:'digitized',0x9209:'flash',0x920a:'focal',0xa405:'focal35',0xa433:'lensMake',0xa434:'lens',0x9204:'bias',0xa403:'wb'};
  /* EXIF is a small TIFF file; every offset is checked because the input is untrusted */
  function tiff(v){
    const out={},le=v.getUint16(0)===0x4949,u16=o=>v.getUint16(o,le),u32=o=>v.getUint32(o,le);
    const SIZE=[0,1,1,2,4,8,1,1,2,4,8,4,8];
    function value(type,count,at){
      if(type===2){let s='';for(let i=0;i<count&&i<300;i++){const c=v.getUint8(at+i);if(!c)break;s+=String.fromCharCode(c)}try{return decodeURIComponent(escape(s)).trim()}catch(e){return s.trim()}}
      const a=[];for(let i=0;i<count&&i<8;i++){const o=at+i*SIZE[type];
        a.push(type===3?u16(o):type===4?u32(o):type===9?v.getInt32(o,le):type===5?u32(o)/u32(o+4):type===10?v.getInt32(o,le)/v.getInt32(o+4,le):v.getUint8(o))}
      return a.length===1?a[0]:a;
    }
    function ifd(off,gps){
      if(off<8||off+2>v.byteLength)return;
      const n=Math.min(u16(off),200);
      for(let i=0;i<n;i++){
        const e=off+2+i*12;if(e+12>v.byteLength)return;
        const tag=u16(e),type=u16(e+2),count=u32(e+4),len=(SIZE[type]||0)*count;if(!len)continue;
        const at=len>4?u32(e+8):e+8;
        try{
          if(!gps&&tag===0x8769)ifd(u32(e+8));
          else if(!gps&&tag===0x8825){out.gps={};ifd(u32(e+8),true)}
          else if(gps){if(tag<=6&&at+Math.min(len,64)<=v.byteLength)out.gps[tag]=value(type,count,at)}
          else if(TAGS[tag]&&at+Math.min(len,300)<=v.byteLength)out[TAGS[tag]]=value(type,count,at);
        }catch(err){}
      }
    }
    try{ifd(u32(4))}catch(e){}
    return out;
  }
  function metadata(buf){
    const v=new DataView(buf),n=v.byteLength,str=(o,l)=>String.fromCharCode(...new Uint8Array(buf,o,Math.max(0,Math.min(l,n-o))));
    let exif={},text=[],format='';
    const at=(o,l)=>{const s=str(o,6)==='Exif\0\0'?6:0;if(l-s>8&&o+l<=n)exif=tiff(new DataView(buf,o+s,l-s))};
    try{
      if(n>4&&v.getUint16(0)===0xffd8){
        format='JPEG';
        for(let o=2;o+4<=n;){const m=v.getUint16(o),l=v.getUint16(o+2);if((m&0xff00)!==0xff00||m===0xffda||l<2)break;
          if(m===0xffe1&&str(o+4,6)==='Exif\0\0')at(o+4,l-2);
          if(m===0xfffe)text.push(['Comment',str(o+4,Math.min(l-2,500))]);
          o+=2+l}
      }else if(n>8&&str(1,3)==='PNG'){
        format='PNG';
        for(let o=8;o+12<=n;){const l=v.getUint32(o),type=str(o+4,4);
          if(type==='eXIf')at(o+8,l);
          if(type==='tEXt'&&text.length<20){const s=str(o+8,Math.min(l,2000)),z=s.indexOf('\0');if(z>0)text.push([s.slice(0,z),s.slice(z+1,z+600)])}
          if(type==='IEND')break;o+=12+l}
      }else if(n>12&&str(0,4)==='RIFF'&&str(8,4)==='WEBP'){
        format='WebP';
        for(let o=12;o+8<=n;){const l=v.getUint32(o+4,true);if(str(o,4)==='EXIF')at(o+8,l);o+=8+l+(l&1)}
      }else if(str(0,3)==='GIF')format='GIF';
      else if(str(0,2)==='BM')format='BMP';
    }catch(e){}
    let geo=null;const g=exif.gps;
    if(g&&Array.isArray(g[2])&&Array.isArray(g[4])&&[...g[2],...g[4]].every(v=>typeof v==='number')){
      const deg=(a,ref,neg)=>(a[0]+(a[1]||0)/60+(a[2]||0)/3600)*(ref===neg?-1:1);
      const lat=deg(g[2],g[1],'S'),lon=deg(g[4],g[3],'W');
      if(isFinite(lat)&&isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180&&(lat||lon))geo={lat,lon,alt:isFinite(g[6])?g[6]*(g[5]===1?-1:1):null};
    }
    return{format,exif,geo,text};
  }
  const gcd=(a,b)=>b?gcd(b,a%b):a;
  const when=s=>typeof s==='string'?s.replace(/^(\d{4}):(\d\d):(\d\d)/,'$1-$2-$3'):'';
  async function properties(d){
    const out=$('#out'),img=out.querySelector('img');if(!img)return;
    const box=node('div','props');out.appendChild(box);
    await img.decode().catch(()=>{});
    let buf=null,modified=null;
    try{const r=await fetch(d.text);if(r.ok){const m=r.headers.get('last-modified');if(m)modified=new Date(m);const b=await r.blob();if(b.size<60e6)buf=await b.arrayBuffer()}}catch(e){}
    if(!box.isConnected)return;
    const meta=buf?metadata(buf):{format:'',exif:{},geo:null,text:[]},x=meta.exif,all=[];
    function section(title,rows){
      rows=rows.filter(r=>r[1]!==''&&r[1]!=null);if(!rows.length)return null;
      const s=box.appendChild(node('details','psec'));s.open=true;s.appendChild(node('summary','',title));
      const t=s.appendChild(node('dl'));all.push(title);
      for(const [k,v] of rows){t.appendChild(node('dt','',k));t.appendChild(node('dd','',String(v)));all.push(k+': '+v)}
      return s;
    }
    const W=img.naturalWidth,H=img.naturalHeight,g=W&&H?gcd(W,H):0;
    section('File',[['Name',d.name.split('/').pop()],['Folder',d.src&&d.src.includes('/f/')?decodeURIComponent(new URL(d.src).pathname.slice(3)).split('/').slice(0,-1).join('/')||'/':''],
      ['Type',meta.format||ext(d.name).toUpperCase()],['Size',buf?kb(buf.byteLength)+' ('+buf.byteLength.toLocaleString('en-US')+' bytes)':''],
      ['Modified',modified?modified.toLocaleString():'']]);
    section('Image',[['Dimensions',W?W+' × '+H+' px':''],['Megapixels',W?(W*H/1e6).toFixed(W*H<1e5?3:1)+' MP':''],['Aspect ratio',g?(W/g<=50?W/g+':'+H/g:(W/H).toFixed(2)+':1'):''],
      ['Orientation',{1:'Normal',3:'Rotated 180°',6:'Rotated 90° right',8:'Rotated 90° left'}[x.orientation]||'']]);
    /* a tag can hold any type, whatever the standard says */
    const num=v=>Array.isArray(v)?num(v[0]):typeof v==='number'&&isFinite(v)?v:0;
    const ex=num(x.exposure),fnum=num(x.fnumber),focal=num(x.focal);
    section('Camera',[['Maker',x.make],['Model',x.model],['Lens',[x.lensMake,x.lens].filter(Boolean).join(' ')],['Taken',when(x.taken||x.digitized||x.modified)],
      ['Exposure',ex>0?(ex<1?'1/'+Math.round(1/ex):ex.toFixed(1))+' s':''],['Aperture',fnum>0?'f/'+(+fnum.toFixed(1)):''],['ISO',num(x.iso)||''],
      ['Focal length',focal>0?(+focal.toFixed(1))+' mm'+(num(x.focal35)?' ('+num(x.focal35)+' mm equiv.)':''):''],['Flash',x.flash==null?'':x.flash&1?'Fired':'Off'],
      ['Software',x.software],['Artist',x.artist],['Copyright',x.copyright],['Description',x.description]]);
    if(meta.text.length)section('Embedded text',meta.text);
    if(meta.geo){
      const {lat,lon,alt}=meta.geo,ll=lat.toFixed(6)+', '+lon.toFixed(6);
      const s=section('Location (GPS)',[['Coordinates',ll],['Altitude',alt==null?'':alt.toFixed(0)+' m']]);
      const row=s.appendChild(node('div','prow'));
      const link=(t,href)=>{const a=row.appendChild(node('a','btn',t));a.href=href;a.target='_blank';a.rel='noopener noreferrer'};
      link('Open in Maps app','geo:'+lat+','+lon+'?q='+lat+','+lon);
      link('OpenStreetMap ↗','https://www.openstreetmap.org/?mlat='+lat+'&mlon='+lon+'#map=16/'+lat+'/'+lon);
    }else if(buf&&meta.format==='JPEG')box.appendChild(node('p','pnote','No GPS location stored in this picture.'));
    const c=box.appendChild(node('button','','Copy properties'));c.type='button';
    c.onclick=async()=>{try{await navigator.clipboard.writeText(all.join('\n'));toast('Properties copied')}catch(e){toast('Copy failed')}};
  }

  /* ---------- hook into the viewer ---------- */
  function after(d){
    let make=null;
    if(d.type==='img'){properties(d);make=()=>imageSource(d)}
    else if(d.type==='pdf'||d.type==='comic'){if(Reader.book())make=()=>Reader.book()}
    else if(d.type==='epub'){const c=Reader.book();if(c)make=()=>flowSource(d,c)}
    else if(['md','docx','pptx','code'].includes(d.type))make=()=>flowSource(d);
    if(!make)return;
    const b=node('button','','📖 Book');b.type='button';b.title='Read page by page';
    b.onclick=()=>open(make(),d);
    $('#tools').appendChild(b);
  }
  return{after,close,metadata,isOpen:()=>!!B};
})();
