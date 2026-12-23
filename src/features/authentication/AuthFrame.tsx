import type { ReactNode } from 'react';
import './login.css';

const steps = [
  'Capture a thought while it’s fresh.',
  'Follow the links between your notes.',
  'Return to the thread where you left off.',
];

export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <main className="login-page">
      <aside>
        <a className="login-brand" href="/"><i aria-hidden="true" />QUIVRA</a>
        <div className="login-intro">
          <div>
            <strong>QUIVRA · Paper Atlas</strong>
            <h2>Your knowledge, beautifully connected.</h2>
            <p>Bring your notes, links and ideas together in a private workspace you can take anywhere.</p>
          </div>
          {steps.map((text, index) => (
            <p key={text}><b>{index + 1}</b>{text}</p>
          ))}
        </div>
        <footer>Crafted by RHLIVERSE</footer>
      </aside>
      <section>
        <div>
          {children}
          <small>Crafted by RHLIVERSE</small>
        </div>
      </section>
    </main>
  );
}
