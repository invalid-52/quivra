import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, Menu, Pause, Play, SlidersHorizontal, X } from 'lucide-react';
import './landing.css';

const prints = [
  ['tide', 'Paper tide', 'Capture', 'Keep a thought', 'Write a line and add a tag like #motion. You can find it again in your Library, even offline.', '/today', 'Open workspace'],
  ['ridge', 'The ascent', 'Connect', 'Trace a connection', 'Pick two notes in Atlas. Follow the links between them and see what each step means.', '/atlas', 'Explore Atlas'],
  ['bloom', 'In bloom', 'Rediscover', 'Ask a better question', 'Search locally, or choose exactly which notes Cognitive Lens may read before asking a question.', '/lens', 'Explore Lens'],
];
const destinations = [['Workspace','/today'],['Atlas','/atlas'],['Cognitive Lens','/lens'],['Relay','/relay']];
function read(key:string) { try {return localStorage.getItem(key)} catch {return null} }
function remember(key:string,value:string) { try {localStorage.setItem(key,value)} catch { /* Optional device preference. */ } }
function art(i:number, variant='') { return '/assets/art/'+prints[i][0]+variant+'.webp' }
function Flight({scene,paused}:{scene:number;paused:boolean}) {
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const canvas=ref.current!;
    const ctx=canvas.getContext('2d');
    if (!ctx) return;
    const media=matchMedia('(prefers-reduced-motion:reduce), (max-width:900px)');
    let frame=0;
    function resize(){
      cancelAnimationFrame(frame);
      const W=canvas.offsetWidth,H=canvas.offsetHeight,scale=Math.min(2,devicePixelRatio||1);
      canvas.width=Math.round(W*scale);canvas.height=Math.round(H*scale);
      if (!W||!H||document.hidden||paused||media.matches||!ctx) return;
      const c=ctx;
      c.scale(scale,scale);
      const start=performance.now();
      const point=(t:number):[number,number]=>[(.408+t*.235-.038*Math.sin(2*Math.PI*t))*W,(.38-.16*t-.076*Math.sin(2*Math.PI*t)-.05*scene)*H];
      function wing(fill:string,...coords:number[]){
        c.fillStyle=fill;c.beginPath();
        for(let i=0;i<coords.length;i+=2)c.lineTo(coords[i],coords[i+1]);
        c.fill();
      }
      let last=-100;
      function paint(now:number){
        frame=requestAnimationFrame(paint);
        if(now-last<32)return;
        last=now;c.clearRect(0,0,W,H);
        const t=((now-start)/15500+.426)%1,[x,y]=point(t),[nx,ny]=point(t+.001);
        c.save();c.globalAlpha=Math.min(1,t*10,(1-t)*9);c.strokeStyle='#a5322488';c.lineWidth=1.05;c.setLineDash([2,5]);
        c.beginPath();
        for(let i=Math.max(0,t-.27);i<t;i+=.003)c.lineTo(...point(i));
        c.stroke();c.translate(x,y);c.rotate(Math.atan2(ny-y,nx-x));
        const z=Math.min(1.36,W/1330),bank=4*Math.sin(t*12);c.scale(z,z);
        wing('#ff7246',20,0,-17,-11+bank,-9,0);wing('#a53718',20,0,-9,0,-12,7);
        wing('#e9461b',20,0,-5,3,-9,14+bank);c.restore();
      }
      frame=requestAnimationFrame(paint);
    }
    resize();
    const observation=new ResizeObserver(resize);observation.observe(canvas);
    media.addEventListener('change',resize);document.addEventListener('visibilitychange',resize);
    return ()=>{cancelAnimationFrame(frame);observation.disconnect();media.removeEventListener('change',resize);document.removeEventListener('visibilitychange',resize)};
  },[paused,scene]);
  return <canvas ref={ref} id="flight" aria-hidden="true"/>;
}

export default function Landing(){
  const [scene,setScene]=useState(()=>Math.max(0,prints.findIndex(([id])=>id===read('quivra-print'))));
  const [old,setOld]=useState<number|null>(null);
  const [paused,setPaused]=useState(()=>read('quivra-quiet')==='true');
  const [fault,setFault]=useState(false);
  const [panel,setPanel]=useState<'menu'|'tour'|'preferences'|null>(null);
  const [step,setStep]=useState(0);
  const dialog=useRef<HTMLDialogElement>(null);
  const pending=useRef(scene);
  const version=useRef(0);
  const choose=useCallback(async(i:number)=>{
    const token=++version.current;
    pending.current=i;setFault(false);
    if(i===scene)return;
    const image=new Image();
    image.src=art(i,innerWidth<=520?'-portrait':innerWidth<=960?'-960':'');
    try {await image.decode()} catch {
      if(token===version.current){setFault(true);pending.current=scene}
      return;
    }
    if(token!==version.current)return;
    setOld(paused||matchMedia('(prefers-reduced-motion:reduce)').matches?null:scene);
    setScene(i);remember('quivra-print',prints[i][0]);
  },[scene,paused]);
  const cycle=useCallback((dir:number)=>void choose((pending.current+dir+3)%3),[choose]);
  useEffect(()=>{
    document.title='QUIVRA · Paper Atlas';
    const key=(e:KeyboardEvent)=>{
      if (dialog.current?.open || e.altKey || e.metaKey || e.ctrlKey)return;
      if(e.key==='ArrowRight'||e.key==='ArrowLeft')cycle(e.key==='ArrowRight'?1:-1);
    };
    window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key);
  },[cycle]);
  useEffect(()=>{if(panel)dialog.current?.showModal()},[panel]);
  useEffect(()=>{if(old!==null){const id=setTimeout(()=>setOld(null),810);return ()=>clearTimeout(id)}},[old,scene]);
  const picture=(i:number,next=false)=><picture key={i} className={next?'next':''}>
    <source media="(max-width:520px)" srcSet={art(i,'-portrait')}/>
    <source media="(max-width:960px)" srcSet={art(i,'-960')}/>
    <img fetchPriority={i===scene?'high':'auto'} src={art(i)} alt=""/>
  </picture>;
  const links=destinations.map(([name,href])=><a key={href} href={href}>{name}{name==='Relay'&&<ArrowUpRight size={16}/>}</a>);
  const toggle=()=>{remember('quivra-quiet',String(!paused));setPaused(!paused)};
  const tour=prints[step];
  const motion=paused?'Resume motion':'Pause motion';
  return <main className="pa-public">
    <section data-paused={paused} className={'cover '+prints[scene][0]}>
      <div className="scene">{old!==null&&picture(old)}{picture(scene,old!==null)}</div>
      <Flight scene={scene} paused={paused||!!panel}/>
      <header className="coverTop">
        <a className="brand" href="/"><img alt="" src="/assets/brand/quivra.svg"/>QUIVRA</a>
        <nav aria-label="Main">{links}</nav>
        <div className="flex right">
          <a href="/account" className="sign">Sign in</a>
          <button className="print-btn" onClick={()=>setPanel('preferences')}><SlidersHorizontal size={16}/>Personalize</button>
          <button className="circle mobile" aria-label="Open navigation" onClick={()=>setPanel('menu')}><Menu size={19}/></button>
        </div>
      </header>
      <div className="coverMain"><div className="hero">
        <div className="small">Personal knowledge atlas</div>
        <h1><span>Your ideas,</span> <span><em>in motion</em><i>.</i></span></h1>
        <p>Keep notes, links and code in one place. Follow the connections and find what you need with a question.</p>
        <div className="actions flex">
          <a href="/today" className="print-btn primary">Open workspace <ArrowUpRight size={18}/></a>
          <button className="tour" onClick={()=>{setStep(0);setPanel('tour')}}><span><Play fill="currentColor" size={12}/></span>Take a tour</button>
        </div>
      </div></div>
      <footer className="coverBottom">
        <div className="printIndex">
          <div className="flex">
            <button aria-label="Previous artwork" className="circle" onClick={()=>cycle(-1)}><ArrowLeft size={17}/></button>
            <button aria-label="Next artwork" className="circle" onClick={()=>cycle(1)}><ArrowRight size={17}/></button>
          </div>
          <span className="counter">0{scene+1} / 03</span><span className="sep"/>
          <span className="plateTitle" aria-live="polite">{fault?'Print unavailable':prints[scene][1]}</span>
        </div>
        <div className="flex"><button className="pause" onClick={toggle} title={motion} aria-label={motion}>{paused?<Play size={16}/>:<Pause size={16}/>}</button>
          <div className="credit">Crafted by <b>RHLIVERSE</b></div></div>
      </footer>
      <dialog ref={dialog} aria-labelledby="paper-title" className={panel==='menu'?'drawer':''}
        onClose={()=>setPanel(null)} onClick={e=>{
          const b=e.currentTarget.getBoundingClientRect();
          if(e.target===e.currentTarget&&(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom))dialog.current?.close();
        }}>
        <div className="apart"><h2 id="paper-title" aria-live="polite">{panel==='menu'?'QUIVRA':panel==='tour'?tour[3]:'Make it yours'}</h2>
          <button className="circle" aria-label="Close" onClick={()=>dialog.current?.close()}><X size={20}/></button></div>
        {panel==='menu'?<nav>{links}<a href="/account">Sign in</a><button onClick={()=>setPanel('preferences')}>Personalize</button><button onClick={toggle}>{motion}</button></nav>:
        panel==='tour'?<>
          <img className="tourArt" src={art(step,'-960')} alt=""/>
          <span className="small">0{step+1} / 03 · {tour[2]}</span><p>{tour[4]}</p>
          <div className="apart cluster"><a className="print-btn primary" href={tour[5]}>{tour[6]} <ArrowUpRight size={16}/></a>
            <button onClick={()=>step<2?setStep(step+1):dialog.current?.close()}>{step===2?'Done':'Next'}<ArrowRight size={16}/></button></div>
        </>:panel==='preferences'?<>
          <span className="small">Cover illustration</span>
          {prints.map(([id,title],i)=><button key={id} className="printchoice" aria-pressed={scene===i} onClick={()=>void choose(i)}><img alt="" src={art(i,'-960')}/>{title}{scene===i&&<Check size={16}/>}</button>)}
          <button className="printchoice" onClick={toggle}>{motion}</button>
          <a href="/identity">Personalize workspace <ArrowUpRight size={16}/></a>
        </>:null}
      </dialog>
    </section>
  </main>
}
