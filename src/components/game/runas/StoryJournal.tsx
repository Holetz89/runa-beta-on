'use client';

import { useState } from 'react';
import type { GS } from '../ui';
import { EL } from '../data';
import { CHAPTERS, PROLOGUE, chapterGoal, openChapters } from './story';

export default function StoryJournal({ gs, onClose }: { gs: GS; onClose: () => void }) {
  const open = openChapters(gs);
  const [page, setPage] = useState(() => Math.min(gs.chaptersRead, open - 1));
  const chapter = CHAPTERS[page];

  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose}>
      <section className="rr-card rr-journal" role="dialog" aria-modal="true" aria-label="Diário" onClick={(e) => e.stopPropagation()}>
        <header>
          <h3 className="rr-font-cinzel">Diário</h3>
          <button className="rr-btn rr-btn-sm" onClick={onClose} aria-label="Fechar diário"><i className="fas fa-xmark"></i></button>
        </header>
        <div className="rr-journal-body">
          <ol>
            {CHAPTERS.map((c, i) => (
              <li key={c.title}>
                <button disabled={i >= open} aria-current={i === page} onClick={() => setPage(i)}>
                  {i < open ? c.title : 'Página em branco'}
                </button>
              </li>
            ))}
          </ol>
          <article>
            {chapter ? (
              <>
                <h4 className="rr-font-cinzel">{chapter.title}</h4>
                {page === 0 && PROLOGUE.map((p) => <p key={p}><em>{p}</em></p>)}
                {chapter.text.map((p) => <p key={p}>{p}</p>)}
              </>
            ) : (
              <p>As páginas ainda estão em branco.</p>
            )}
            {open < CHAPTERS.length && <p className="rr-journal-goal">Próxima página: {chapterGoal(CHAPTERS[open], gs)}</p>}
            {open < CHAPTERS.length && CHAPTERS[open].checklist && (
              <p className="rr-journal-goal">
                {CHAPTERS[open].checklist!(gs).map(({ el, done }) => (
                  <span key={el} style={{ display: 'inline-block', marginRight: 10, color: done ? undefined : EL[el].color, opacity: done ? 0.45 : 1, textDecoration: done ? 'line-through' : 'none' }}>
                    <i className={`fas ${EL[el].icon} mr-1`}></i>{EL[el].name}
                  </span>
                ))}
              </p>
            )}
            {chapter?.ongoing && <p className="rr-journal-goal">Objetivo: {chapter.ongoing}</p>}
            {CHAPTERS[open]?.hint && <p className="rr-journal-goal">{CHAPTERS[open].hint}</p>}
          </article>
        </div>
      </section>
    </div>
  );
}
