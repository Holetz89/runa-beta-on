'use client';

import { SFX } from '../sound';
import { RUNE_GLYPHS, glyphPath } from '../runas/runeGlyphs';
import type { ElementKey } from '../types';
import { INITIAL_GS } from '../ui';
import { readSlot, writeSlot, getSlotKey, AUTO_SLOT, ONLINE_AUTO_SLOT } from '../saveManager';
import { authFetch } from '@/lib/auth-context';
import { GAME_VERSION } from '../data';
import type { SaveSlotData, ToastType } from '../types';
import type { GS } from '../ui';

// As seis runas num ladrilho que se repete; o CSS desliza o ladrilho na diagonal.
const RUNE_TILE = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480">${(Object.keys(RUNE_GLYPHS) as ElementKey[])
    .map((el, i) => `<path transform="translate(${(i % 3) * 160 + (i < 3 ? 35 : 75)} ${i < 3 ? 60 + (i % 2) * 40 : 290 + (i % 2) * 40}) scale(.9)" d="${glyphPath(RUNE_GLYPHS[el].strokes)}" fill="none" stroke="${RUNE_GLYPHS[el].ink}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`)
    .join('')}</svg>`,
)}")`;

export interface TitleScreenProps {
  screen: string;
  soundOn: boolean;
  toggleSoundState: () => void;
  hasAutoSave: boolean;
  user: { username: string } | null;
  onlineContinueLoading: boolean;
  gsRef: React.MutableRefObject<GS>;
  showScreen: (id: string) => void;
  rerender: () => void;
  loadGame: () => void;
  applySave: (data: SaveSlotData) => void;
  addToast: (msg: string, type?: ToastType) => void;
  setTutorialOpen: (open: boolean) => void;
  startNewGameWithTutorial: (skip: boolean) => void;
  setOnlineContinueLoading: (loading: boolean) => void;
  setOnlineSaveInfo: (info: { updatedAt: string | null; monsterName: string | null }) => void;
  setLoginModalOpen: (open: boolean) => void;
  setUserProfileOpen: (open: boolean) => void;
}

export default function TitleScreen({
  screen, soundOn, toggleSoundState, hasAutoSave, user, onlineContinueLoading, gsRef,
  showScreen, rerender, loadGame, applySave, addToast, setTutorialOpen, startNewGameWithTutorial,
  setOnlineContinueLoading, setOnlineSaveInfo, setLoginModalOpen, setUserProfileOpen,
}: TitleScreenProps) {
  return (
    <div id="screen-title" className={`rr-screen ${screen === 'title' ? 'active' : ''}`} style={{ justifyContent: 'center', position: 'relative' }}>
      <div className="rr-title-bg" aria-hidden="true"><div style={{ backgroundImage: RUNE_TILE }} /></div>
      <button
        className={`rr-sound-btn rr-title-sound-btn ${soundOn ? '' : 'muted'}`}
        onClick={toggleSoundState}
        title={soundOn ? 'Som ligado' : 'Som desligado'}
        aria-label="Toggle sound"
      >
        <i className={`fas ${soundOn ? 'fa-volume-high' : 'fa-volume-xmark'}`}></i>
      </button>
      <div className="text-center">
        <div className="rr-anim-float mb-4">
          <i className="fas fa-fire text-6xl" style={{ color: 'var(--rr-a)', filter: 'drop-shadow(0 0 20px rgba(212,160,23,.6))' }}></i>
        </div>
        <h1 className="rr-font-cinzel text-5xl md:text-7xl font-black rr-glow-text tracking-wider mb-2" style={{ color: 'var(--rr-al)' }}>
          RUNA RANCHER
        </h1>
        <p className="rr-font-cinzel text-base md:text-lg mb-1" style={{ color: 'var(--rr-m)' }}>
          Desenhe sua runa. Invoque seu monstro.
        </p>
        <p className="text-xs mb-6" style={{ color: 'var(--rr-m)' }}>
          Crie, funda e lute
        </p>
        {/* Versão do jogo */}
        <p className="text-[10px] mb-6" style={{ color: 'var(--rr-br)', fontFamily: 'Cinzel, serif', letterSpacing: 1 }}>
          {GAME_VERSION}
        </p>
        <div className="rr-title-buttons flex flex-col gap-3 items-center">
          <button
            className="rr-btn rr-title-btn"
            onClick={() => {
              const skip = (document.getElementById('skip-tutorial-checkbox') as HTMLInputElement)?.checked;
              startNewGameWithTutorial(!!skip);
            }}
          >
            <i className="fas fa-scroll mr-2"></i>Começar
          </button>
          <label className="flex items-center gap-2 text-sm cursor-pointer select-none" style={{ color: 'var(--rr-t)' }}>
            <span
              style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                width: 18, height: 18, borderRadius: 4,
                border: '2px solid var(--rr-m)',
                background: 'rgba(0,0,0,0.3)',
                cursor: 'pointer', transition: 'all 0.15s ease',
                pointerEvents: 'none',
              }}
              id="skip-tutorial-visual"
            >
              <i className="fas fa-check" style={{ fontSize: 10, opacity: 0, color: '#0f0b07', transition: 'opacity 0.15s ease' }} id="skip-tutorial-check-icon"></i>
            </span>
            <input
              type="checkbox"
              id="skip-tutorial-checkbox"
              className="hidden"
              onChange={(e) => {
                const icon = document.getElementById('skip-tutorial-check-icon');
                const box = document.getElementById('skip-tutorial-visual');
                if (icon && box) {
                  icon.style.opacity = e.target.checked ? '1' : '0';
                  box.style.borderColor = e.target.checked ? '#7fdcf5' : 'var(--rr-m)';
                  box.style.background = e.target.checked ? '#7fdcf5' : 'rgba(0,0,0,0.3)';
                  box.style.boxShadow = e.target.checked ? '0 0 8px rgba(91,192,222,0.5)' : 'none';
                }
                const label = e.target.parentElement;
                if (label) label.style.color = e.target.checked ? '#7fdcf5' : 'var(--rr-t)';
              }}
            />
            Pular Tutorial
          </label>
          {hasAutoSave && !user && (
            <button
              className="rr-btn rr-btn-fuse rr-title-btn rr-anim-pulse"
              onClick={() => {
                const autoData = readSlot(AUTO_SLOT);
                if (autoData) {
                  applySave(autoData);
                  addToast('Jogo continuado (auto-save)!', 'gold');
                }
              }}
            >
              <i className="fas fa-forward mr-2"></i>Continuar
            </button>
          )}
          {user && (
            <button
              className="rr-btn rr-title-btn rr-anim-pulse"
              style={{ borderColor: '#2ecc71', color: '#2ecc71' }}
              disabled={onlineContinueLoading}
              onClick={async () => {
                setOnlineContinueLoading(true);
                try {
                  const res = await authFetch('/api/save/sync', { cache: 'no-store' });
                  if (!res.ok) { addToast('Falha ao baixar save online.', 'danger'); return; }
                  const data = await res.json();
                  if (data.save && data.save.data) {
                    const saveData = JSON.parse(data.save.data);
                    writeSlot(ONLINE_AUTO_SLOT, saveData);
                    applySave(saveData);
                    setOnlineSaveInfo({
                      updatedAt: data.save.updatedAt || null,
                      monsterName: saveData?.monster?.name || null,
                    });
                    addToast('Jogo continuado (online)!', 'gold');
                  } else {
                    addToast('Nenhum save online encontrado.', 'danger');
                  }
                } catch {
                  addToast('Erro ao conectar com o servidor.', 'danger');
                } finally {
                  setOnlineContinueLoading(false);
                }
              }}
            >
              <i className={`fas ${onlineContinueLoading ? 'fa-spinner fa-spin' : 'fa-cloud-arrow-down'} mr-2`}></i>
              {onlineContinueLoading ? 'Carregando...' : 'Continuar Online'}
            </button>
          )}
          <button className="rr-btn rr-title-btn" onClick={loadGame}>
            <i className="fas fa-folder-open mr-2"></i>Carregar Save
          </button>
          <button className="rr-btn rr-title-btn" onClick={() => setTutorialOpen(true)} title="Como Jogar">
            <i className="fas fa-book-open mr-1"></i>Ajuda
          </button>
          {user ? (
            <button
              className="rr-btn rr-title-btn"
              onClick={() => setUserProfileOpen(true)}
              title="Ver perfil"
              style={{ borderColor: '#2ecc71', color: '#2ecc71' }}
            >
              <i className="fas fa-cloud mr-2"></i>{user.username}
            </button>
          ) : (
            <button
              className="rr-btn rr-title-btn"
              onClick={() => setLoginModalOpen(true)}
              title="Entrar / Criar conta"
            >
              <i className="fas fa-cloud-arrow-up mr-2"></i>Conectar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
