'use client';

import { PROLOGUE } from './story';

export default function Prologue({ onDone }: { onDone: () => void }) {
  return (
    <div className="rr-prologue" role="dialog" aria-modal="true" aria-label="Prólogo">
      <div>
        {PROLOGUE.map((line, i) => <p key={line} style={{ animationDelay: `${i * 1.1}s` }}>{line}</p>)}
        <button className="rr-btn" autoFocus onClick={onDone}>Começar</button>
      </div>
    </div>
  );
}
