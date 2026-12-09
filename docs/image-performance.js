// One image URL policy for the public portfolio. Preserve CMS original URLs.
(function(){
  const STORAGE_ORIGIN='https://ddpctbzxgiilncumkyje.supabase.co';
  const OBJECT_PATH='/storage/v1/object/public/';
  const RENDER_PATH='/storage/v1/render/image/public/';
  window.portfolioImageUrl=function(url,width=1000){
    if(typeof url!=='string'||!url)return url;
    try{
      const u=new URL(url);
      if(u.origin!==STORAGE_ORIGIN||!u.pathname.startsWith(OBJECT_PATH))return url;
      // A square bounding box with contain preserves the full original frame.
      const size=Math.max(1,Math.min(1800,Math.round(Number(width)||1000)));
      u.pathname=u.pathname.replace(OBJECT_PATH,RENDER_PATH);
      u.searchParams.set('width',size);
      u.searchParams.set('height',size);
      u.searchParams.set('resize','contain');
      u.searchParams.set('quality',size>=1200?'82':'76');
      return u.href;
    }catch{return url;}
  };

  // If an individual derivative fails, retry its untouched source exactly once.
  document.addEventListener('error',function(e){
    const img=e.target;
    if(!(img instanceof HTMLImageElement))return;
    try{
      const u=new URL(img.src);
      if(u.origin!==STORAGE_ORIGIN||!u.pathname.startsWith(RENDER_PATH))return;
      u.pathname=u.pathname.replace(RENDER_PATH,OBJECT_PATH);
      ['width','height','resize','quality','format'].forEach(k=>u.searchParams.delete(k));
      img.src=u.href;
    }catch{}
  },true);

  // Build images in an inert template: configure priorities BEFORE insertion,
  // so the browser never starts every image eagerly by accident.
  function roomTemplate(section){
    const t=document.createElement('template');
    t.innerHTML=(section.blocks||[]).map(blockHTML).join('');
    const imgs=Array.from(t.content.querySelectorAll('img'));
    imgs.forEach((img,i)=>{
      const src=img.getAttribute('src');
      if(src)img.setAttribute('src',portfolioImageUrl(src,1000));
      img.setAttribute('decoding','async');
      img.setAttribute('loading',i<3?'eager':'lazy');
      img.setAttribute('fetchpriority',i===0?'high':'auto');
    });
    return t;
  }
  window.portfolioRoomHTML=function(section){return roomTemplate(section).innerHTML;};

  // Hover prefetch uses EXACTLY the same URLs as the eventual room renderer.
  // At most two low-priority requests per intentional hover, never all rooms.
  const warmed=new Set(),warming=new Set();
  function warmUrl(url){
    if(!url||warmed.has(url)||warming.has(url)||warming.size>=2)return;
    warming.add(url);
    const img=new Image();
    img.decoding='async';
    img.fetchPriority='low';
    img.onload=()=>{warming.delete(url);warmed.add(url);};
    img.onerror=()=>{warming.delete(url);};
    img.src=url;
  }
  function prefetchSection(section){
    if(!section||document.hidden||navigator.connection?.saveData||/^(slow-2g|2g)$/.test(navigator.connection?.effectiveType||''))return;
    Array.from(roomTemplate(section).content.querySelectorAll('img')).slice(0,2)
      .forEach(img=>warmUrl(img.getAttribute('src')));
  }
  function bindRoomPrefetch(){
    const cards=Array.from(document.querySelectorAll('#sectionGrid .room-card'));
    const sections=(typeof data!=='undefined'&&Array.isArray(data.sections))?data.sections:[];
    cards.forEach((card,i)=>{
      if(card.dataset.prefetchBound)return;
      card.dataset.prefetchBound='1';
      let timer;
      card.addEventListener('pointerenter',e=>{
        if(e.pointerType==='touch')return;
        clearTimeout(timer);
        timer=setTimeout(()=>prefetchSection(sections[i]),180);
      },{passive:true});
      card.addEventListener('pointerleave',()=>clearTimeout(timer),{passive:true});
      card.addEventListener('focus',()=>{clearTimeout(timer);timer=setTimeout(()=>prefetchSection(sections[i]),250);});
      card.addEventListener('blur',()=>clearTimeout(timer));
    });
  }
  if(typeof renderHub==='function'){
    const oldRenderHub=renderHub;
    renderHub=function(){oldRenderHub();bindRoomPrefetch();};
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bindRoomPrefetch);
  else bindRoomPrefetch();

  // Override future CMS uploads with smaller WebP assets.
  window.compressFile=async function(file,max=1400,q=.74){
    max=Math.min(Number(max)||1400,1400);
    q=Math.min(Number(q)||.74,.76);
    return await new Promise((resolve,reject)=>{
      const img=new Image(),url=URL.createObjectURL(file);
      img.onload=()=>{
        let w=img.width,h=img.height,s=Math.min(1,max/Math.max(w,h));
        w=Math.max(1,Math.round(w*s));h=Math.max(1,Math.round(h*s));
        const c=document.createElement('canvas');c.width=w;c.height=h;
        c.getContext('2d',{alpha:false}).drawImage(img,0,0,w,h);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/webp',q));
      };
      img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('Could not read image'));};
      img.src=url;
    });
  };

  window.uploadFile=async function(file,max=1400,q=.74){
    if(typeof markCloud==='function')markCloud('Optimizing image…');
    const dataUrl=await window.compressFile(file,max,q);
    const base64=dataUrl.split(',')[1];
    const j=await api('upload',{mime:'image/webp',base64},true);
    if(typeof markCloud==='function')markCloud('Image uploaded ✓','good');
    return {url:j.url,preview:dataUrl};
  };
})();
