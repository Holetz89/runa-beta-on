'use client';
// ===== VolumePanel — janela flutuante com sliders de SFX e Música =====
// Renderizada via createPortal (acima de tudo, top-down z-index 9999).
// Abre ao clicar no botão de som. Fecha ao clicar fora.

import { useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { getSfxVolume, setSfxVolume, SFX } from './sound';
import { getMusicVolume, setMusicVolume } from './music';

export interface VolumePanelProps {
  open: boolean;
  onClose: () => void;
}

export default function VolumePanel({ open, onClose }: VolumePanelProps) {
  // Inicializar com volumes atuais do sistema
  const [sfxVol, setSfxVol] = useState(() => typeof window !== 'undefined' ? getSfxVolume() : 0.6);
  const [musicVol, setMusicVol] = useState(() => typeof window !== 'undefined' ? getMusicVolume() : 0.5);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const mounted = typeof document !== 'undefined';

  // Fechar ao clicar fora
  const handleBackdropClick = useCallback((e: React.MouseEvent) => {
    if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
      onClose();
    }
  }, [onClose]);

  if (!mounted || !open) return null;

  return createPortal(
    <div
      onClick={handleBackdropClick}
      style={{
        position: 'fixed', inset: 0, zIndex: 9999,
        display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
        paddingTop: '60px',
      }}
    >
      <div
        ref={panelRef}
        style={{
          background: 'rgba(15, 11, 7, 0.97)',
          border: '1px solid #d4a017',
          borderRadius: 10,
          padding: '16px 20px',
          minWidth: 280,
          boxShadow: '0 4px 20px rgba(0,0,0,0.8), 0 0 0 1px rgba(212,160,23,0.3)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <span className="rr-font-cinzel" style={{ color: '#f0c040', fontWeight: 700, fontSize: 14 }}>
            <i className="fas fa-sliders mr-1"></i>Áudio
          </span>
          <button
            className="rr-btn rr-btn-sm"
            style={{ padding: '2px 8px', fontSize: 12 }}
            onClick={() => { onClose(); }}
            title="Fechar"
          >
            <i className="fas fa-xmark"></i>
          </button>
        </div>

        {/* SFX Slider */}
        <div style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <label style={{ color: '#e8dcc8', fontSize: 12, fontWeight: 600 }}>
              <i className="fas fa-volume-high mr-1" style={{ color: '#5bc0de' }}></i>Efeitos
            </label>
            <span style={{ color: '#8a7a60', fontSize: 11 }}>{Math.round(sfxVol * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(sfxVol * 100)}
            onChange={(e) => {
              const v = parseInt(e.target.value) / 100;
              setSfxVol(v);
              setSfxVolume(v);
              if (v > 0) SFX.click();
            }}
            style={{ width: '100%', accentColor: '#5bc0de', cursor: 'pointer' }}
          />
        </div>

        {/* Música Slider */}
        <div style={{ marginBottom: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <label style={{ color: '#e8dcc8', fontSize: 12, fontWeight: 600 }}>
              <i className="fas fa-music mr-1" style={{ color: '#daa520' }}></i>Música
            </label>
            <span style={{ color: '#8a7a60', fontSize: 11 }}>{Math.round(musicVol * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(musicVol * 100)}
            onChange={(e) => {
              const v = parseInt(e.target.value) / 100;
              setMusicVol(v);
              setMusicVolume(v);
            }}
            style={{ width: '100%', accentColor: '#daa520', cursor: 'pointer' }}
          />
        </div>

        {/* Botão mutar tudo */}
        <button
          className="rr-btn w-full"
          style={{ marginTop: 10, fontSize: 11, borderColor: sfxVol === 0 && musicVol === 0 ? '#e74c3c' : '#8a7a60' }}
          onClick={() => {
            if (sfxVol === 0 && musicVol === 0) {
              setSfxVol(0.6); setSfxVolume(0.6);
              setMusicVol(0.5); setMusicVolume(0.5);
            } else {
              setSfxVol(0); setSfxVolume(0);
              setMusicVol(0); setMusicVolume(0);
            }
          }}
        >
          {sfxVol === 0 && musicVol === 0
            ? <><i className="fas fa-volume-xmark mr-1"></i>Restaurar Áudio</>
            : <><i className="fas fa-volume-xmark mr-1"></i>Silenciar Tudo</>}
        </button>
      </div>
    </div>,
    document.body,
  );
}
