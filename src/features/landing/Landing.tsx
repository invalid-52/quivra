import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Cloud, Layers, Pause, Play, Sparkles } from 'lucide-react';
import './landing.css';

const film =
  'https://assets.science.nasa.gov/content/dam/science/cds/svs/a010000/a013300/a013326/BH_AccretionDisk_Sim_360_wide_16x9_1080';
const links = [
  ['Home', '/'],
  ['Product', '/today'],
  ['Features', '/atlas'],
  ['Relay', '/relay'],
  ['Contact', 'https://github.com/invalid-52'],
];
const capabilities = [
  ['<', 'AI', 'Contextual Intelligence', '/lens'],
  ['%', 'Local', 'Offline-First Workspace', '/today'],
  ['*', '7', 'Intelligence Modes', '/lens'],
  ['#', 'Linked', 'Connected Knowledge', '/atlas'],
];

function ModeCount({ animate }: { animate: boolean }) {
  const label = useRef<HTMLSpanElement>(null);
  const [count, setCount] = useState(7);
  useEffect(() => {
    const element = label.current;
    if (!animate || !element || !('IntersectionObserver' in window)) return;
    let frame: number;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio < 0.25) return;
      observer.disconnect();
      const start = performance.now() + 660;
      const update = (time: number) => {
        const progress = Math.max(0, Math.min(1, (time - start) / 1660));
        setCount(Math.round(7 * (1 - Math.pow(1 - progress, 3))));
        if (progress < 1) frame = requestAnimationFrame(update);
      };
      frame = requestAnimationFrame(update);
    }, { threshold: 0.25 });
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [animate]);
  return <span ref={label} aria-hidden="true">{animate ? count : 7}</span>;
}

function Navigation() {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const mobile = window.matchMedia('(max-width: 720px)');
    const closeOnDesktop = () => {
      if (!mobile.matches) setOpen(false);
    };
    document.body.classList.add('menu-open');
    nav.current?.querySelector('a')?.focus({ preventScroll: true });
    mobile.addEventListener('change', closeOnDesktop);
    return () => {
      document.body.classList.remove('menu-open');
      mobile.removeEventListener('change', closeOnDesktop);
      if (mobile.matches) toggle.current?.focus({ preventScroll: true });
    };
  }, [open]);

  return (
    <header
      className={open ? 'menu-visible' : ''}
      onKeyDown={event => {
        if (!open) return;
        if (event.key === 'Escape') setOpen(false);
        if (event.key !== 'Tab') return;
        const last = nav.current?.querySelector<HTMLAnchorElement>('a:last-child');
        if (event.shiftKey && event.target === toggle.current) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && event.target === last) {
          event.preventDefault();
          toggle.current?.focus();
        }
      }}
    >
      {open && <div className="cinema-backdrop" aria-hidden="true" onClick={() => setOpen(false)} />}
      <a className="cinema-logo" href="/" aria-label="QUIVRA home" tabIndex={open ? -1 : 0}>
        <img src="/assets/brand/quivra-mark-monochrome.svg" alt="" />
      </a>
      <button
        ref={toggle}
        className="cinema-menu"
        aria-label={open ? 'Close navigation' : 'Open navigation'}
        aria-controls="cinema-nav"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span /><span /><span />
      </button>
      <nav
        ref={nav}
        id="cinema-nav"
        aria-label="Main navigation"
        onClick={() => setOpen(false)}
      >
        {links.map(([label, href]) => (
          <a key={label} href={href} aria-current={href === '/' ? 'page' : undefined}>
            {label}
          </a>
        ))}
        <a href="/account" className="cinema-mobile-account">Sign in</a>
      </nav>
      <a className="cinema-sign" href="/account">
        Sign in <ArrowUpRight size={15} aria-hidden="true" />
      </a>
    </header>
  );
}

export default function Landing() {
  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(true);
  const player = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const title = document.title;
    document.title = 'Intelligence Designed To Evolve | QUIVRA';
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => {
      setReducedMotion(media.matches);
      setReady(false);
    };
    media.addEventListener('change', change);
    return () => {
      document.title = title;
      media.removeEventListener('change', change);
    };
  }, []);

  const showFilm = !reducedMotion && !failed;
  return (
    <main className="cinema">
      <div className="cinema-sky" aria-hidden="true">
        {showFilm && (
          <video
            ref={player}
            className={ready ? 'ready' : ''}
            muted
            autoPlay
            loop
            playsInline
            preload="metadata"
            onLoadedData={() => setReady(true)}
            onPlaying={() => setPaused(false)}
            onPause={() => setPaused(true)}
            onError={event => {
              if (event.target === event.currentTarget) setFailed(true);
            }}
          >
            <source src={film + '.webm'} type="video/webm" />
            <source src={film + '.mp4'} type="video/mp4" onError={() => setFailed(true)} />
          </video>
        )}
      </div>
      <Navigation />
      <section className="cinema-hero">
        <div className="cinema-badge">
          {[Layers, Sparkles, Cloud].map((Icon, index) => (
            <i key={index} aria-hidden="true">
              <Icon size={17} />
            </i>
          ))}
          <span>Your knowledge. Connected.</span>
        </div>
        <h1>
          <span>Intelligence</span>
          <span>Designed To Evolve</span>
        </h1>
        <p>
          Capture what matters, connect your ideas and rediscover your knowledge
          through an intelligent personal workspace.
        </p>
        <a className="cinema-start" href="/today">
          Get Started <ArrowUpRight size={16} aria-hidden="true" />
        </a>
      </section>
      <footer>
        <div className="cinema-strip">
          {capabilities.map(([glyph, value, label, url]) => (
            <a href={url} key={value} aria-label={value + ' ' + label}>
              <b aria-hidden="true">{glyph}</b>
              <span>
                <strong>{value === '7' ? <ModeCount animate={!reducedMotion} /> : value}</strong>
                <small>{label}</small>
              </span>
            </a>
          ))}
        </div>
        <div className="cinema-credit">
          Crafted by RHLIVERSE
          {showFilm && ready && (
            <button
              aria-label={paused ? 'Resume background' : 'Pause background'}
              title={paused ? 'Resume background' : 'Pause background'}
              onClick={() => {
                const video = player.current;
                if (!video) return;
                if (video.paused) void video.play().catch(() => setFailed(true));
                else video.pause();
              }}
            >
              {paused ? <Play size={13} /> : <Pause size={13} />}
            </button>
          )}
        </div>
      </footer>
    </main>
  );
}
