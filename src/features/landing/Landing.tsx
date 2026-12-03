import { useEffect, useState } from 'react';
import { ArrowUpRight, Cloud, Layers, Menu, Sparkles, X } from 'lucide-react';
import './landing.css';

const film =
  'https://assets.science.nasa.gov/content/dam/science/cds/svs/a010000/a013300/a013326/BH_AccretionDisk_Sim_360_wide_16x9_1080.mp4';
const capabilities = [
  ['<', 'AI', 'Contextual Intelligence', '/lens'],
  ['%', 'Local', 'Offline-First Workspace', '/today'],
  ['*', '7', 'Intelligence Modes', '/lens'],
  ['#', 'Linked', 'Connected Knowledge', '/atlas'],
];
export default function Landing() {
  const [menu, setMenu] = useState(false),
    [motion, setMotion] = useState(
      () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    );
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setMotion(!media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  return (
    <main className="cinema">
      {motion && (
        <video
          aria-hidden="true"
          src={film}
          muted
          autoPlay
          loop
          playsInline
          preload="metadata"
          onError={() => setMotion(false)}
        />
      )}
      <header>
        <a className="cinema-logo" href="/" aria-label="QUIVRA home">
          <img src="/assets/brand/quivra-mark.svg" alt="" />
        </a>
        <button
          className="cinema-menu"
          aria-label={menu ? 'Close navigation' : 'Open navigation'}
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        >
          {menu ? <X /> : <Menu />}
        </button>
        <nav className={menu ? 'visible' : ''} aria-label="Main navigation">
          {[
            ['Home', '/'],
            ['Product', '/today'],
            ['Features', '/atlas'],
            ['Relay', '/relay'],
            ['Contact', 'https://github.com/invalid-52'],
            ['Account', '/account'],
          ].map(([label, url]) => (
            <a key={label} href={url}>
              {label}
            </a>
          ))}
        </nav>
        <a className="cinema-sign" href="/account">
          Sign in <ArrowUpRight size={15} />
        </a>
      </header>
      <section className="cinema-hero">
        <div className="cinema-badge">
          {[Layers, Sparkles, Cloud].map((I, i) => (
            <i key={i}>
              <I size={17} />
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
          Get Started <ArrowUpRight size={16} />
        </a>
      </section>
      <footer>
        <div className="cinema-strip">
          {capabilities.map(([glyph, value, label, url]) => (
            <a href={url} key={value}>
              <b>{glyph}</b>
              <span>
                <strong>{value}</strong>
                <small>{label}</small>
              </span>
            </a>
          ))}
        </div>
        <div className="cinema-credit">
          Crafted by RHLIVERSE{' '}
          {motion && (
            <button onClick={() => setMotion(false)}>Pause background</button>
          )}
        </div>
      </footer>
    </main>
  );
}
