'use client';

import { readSlot,writeSlot,AUTO_SLOT,ONLINE_AUTO_SLOT } from '../saveManager';
import { authFetch } from '@/lib/auth-context';
import { useState } from 'react';
import { ELEMENT_LIST,GAME_VERSION } from '../data';
import RuneGlyphIcon from '../runas/RuneGlyphIcon';
import type { SaveSlotData,ToastType } from '../types';
import type { GS } from '../ui';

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
  const canContinue = hasAutoSave || !!user;
  const [skipTutorial, setSkipTutorial] = useState(false);
  return (
    <div id="screen-title" className={`rr-screen ${screen === 'title' ? 'active' : ''}`} style={{ justifyContent: 'center', position: 'relative' }}>
      <button
        className={`rr-sound-btn rr-title-sound-btn ${soundOn ? '' : 'muted'}`}
        onClick={toggleSoundState}
        title={soundOn ? 'Som ligado' : 'Som desligado'}
        aria-label={soundOn ? 'Desligar som' : 'Ligar som'}
      >
        <i className={`fas ${soundOn ? 'fa-volume-high' : 'fa-volume-xmark'}`}></i>
      </button>
      <div className="text-center">
        <div className="rr-title-runes">
          {ELEMENT_LIST.map((el) => <RuneGlyphIcon key={el} element={el} size={44} />)}
        </div>
        <h1 className="rr-font-cinzel text-5xl md:text-7xl font-black rr-glow-text tracking-wider mb-2" style={{ color: 'var(--rr-al)' }}>
          RUNA RANCHER
        </h1>
        <p className="rr-font-cinzel text-base md:text-lg mb-1" style={{ color: 'var(--rr-m)' }}>
          Desenhe sua runa. Invoque seu monstro.
        </p>
        {/* Versão do jogo */}
        <p className="text-[10px] mb-6" style={{ color: 'var(--rr-m)', fontFamily: 'Cinzel, serif', letterSpacing: 1 }}>
          {GAME_VERSION}
        </p>
        <div className="rr-title-buttons flex flex-col gap-3 items-center">
          {hasAutoSave && !user && (
            <button
              className="rr-btn rr-btn-main rr-title-btn"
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
              className="rr-btn rr-btn-main rr-title-btn"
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
          <button className={`rr-btn rr-title-btn ${canContinue ? '' : 'rr-btn-main'}`} onClick={() => startNewGameWithTutorial(skipTutorial)}>
            <i className="fas fa-scroll mr-2"></i>{canContinue ? 'Novo jogo' : 'Começar'}
          </button>
          <label className="rr-cast-toggle rr-title-skip">
            <input type="checkbox" id="skip-tutorial-checkbox" checked={skipTutorial} onChange={(e) => setSkipTutorial(e.target.checked)} />
            Já sei jogar, pular o tutorial
          </label>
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
