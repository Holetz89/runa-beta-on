'use client';

import { useEffect, useState, type CSSProperties } from 'react';

const DURATION = 3600;

/** Posições fixas (em % da tela), para o efeito não mudar a cada renderização. */
const spots = Array.from({ length: 26 }, (_, i) => ({
  left: (i * 37 + 11) % 100,
  top: (i * 53 + 7) % 100,
  size: 10 + ((i * 7) % 18),
  delay: ((i * 13) % 20) / 14,
}));

/** Animação de revelação: raios dourados (lendário), brilho arco-íris (cromático) ou os dois. */
export default function RevealFx({ legendary, shiny }: { legendary: boolean; shiny: boolean }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setDone(true), DURATION);
    return () => clearTimeout(timer);
  }, []);
  if (done || (!legendary && !shiny)) return null;

  return (
    <div className="rr-fx" aria-hidden="true">
      <div className={`rr-fx-flash ${legendary ? 'gold' : ''} ${shiny ? 'prism' : ''}`}></div>
      {legendary && <div className="rr-fx-rays"></div>}
      {legendary && <i className="fas fa-crown rr-fx-crown"></i>}
      {shiny && [0, 0.35, 0.7].map((delay) => <div key={delay} className="rr-fx-ring" style={{ animationDelay: `${delay}s` }}></div>)}
      {spots.map((s, i) => {
        // Com os dois efeitos, as partículas se alternam.
        const prism = shiny && (!legendary || i % 2 === 0);
        const style: CSSProperties = { left: `${s.left}%`, top: `${s.top}%`, fontSize: s.size, animationDelay: `${s.delay}s` };
        return prism ? (
          <i key={i} className="fas fa-star rr-fx-spark" style={{ ...style, color: `hsl(${(i * 47) % 360} 95% 68%)` }}></i>
        ) : (
          <i key={i} className="fas fa-diamond rr-fx-ember" style={style}></i>
        );
      })}
    </div>
  );
}
