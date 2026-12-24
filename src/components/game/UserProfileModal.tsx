'use client';

import { useState } from 'react';
import { useAuth } from '@/lib/auth-context';

interface UserProfileModalProps {
  createdAt?: string; // ISO date da criação da conta
  gameDay: number; // dia atual no jogo (proxy de "tempo de jogo")
  onOpenAchievements: () => void; // atalho para a janela de conquistas
  onClose: () => void;
}

export default function UserProfileModal({
  createdAt,
  gameDay,
  onOpenAchievements,
  onClose,
}: UserProfileModalProps) {
  const { user, logout, deleteAccount } = useAuth();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!user) return null;

  // Formata data de registro em pt-BR
  const formatDate = (iso?: string) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });
    } catch {
      return '—';
    }
  };

  const handleDelete = async () => {
    setErr(null);
    setBusy(true);
    try {
      const r = await deleteAccount();
      if (!r.ok) {
        setErr(r.error || 'Falha ao excluir conta.');
        return;
      }
      // Conta deletada — fecha tudo (AuthContext já limpou o user)
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose}>
      <div
        className="rr-card anim-slide"
        style={{ maxWidth: 420, width: '90%' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="flex justify-between items-center mb-4">
          <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
            <i className="fas fa-user mr-2" style={{ color: '#2ecc71' }}></i>
            Perfil
          </h3>
          <button
            className="rr-btn rr-btn-sm"
            style={{ padding: '5px 10px' }}
            onClick={onClose}
            aria-label="Fechar"
          >
            <i className="fas fa-xmark"></i>
          </button>
        </div>

        {/* Avatar + username */}
        <div className="flex items-center gap-3 mb-4">
          <div
            className="flex items-center justify-center"
            style={{
              width: 64,
              height: 64,
              borderRadius: '50%',
              background: 'rgba(46,204,113,.12)',
              border: '2px solid #2ecc71',
              flexShrink: 0,
            }}
          >
            <i className="fas fa-user" style={{ color: '#2ecc71', fontSize: 26 }}></i>
          </div>
          <div className="flex-1 min-w-0">
            <p className="rr-font-cinzel text-lg font-bold" style={{ color: '#2ecc71' }}>
              {user.username}
            </p>
            <p className="text-xs" style={{ color: 'var(--rr-m)' }}>
              Conta online ativa
            </p>
          </div>
        </div>

        {/* Infos: registro + tempo de jogo */}
        <div className="flex flex-col gap-2 mb-4">
          <div
            className="flex items-center justify-between p-2 rounded"
            style={{ background: 'rgba(0,0,0,.25)' }}
          >
            <span className="text-xs" style={{ color: 'var(--rr-m)' }}>
              <i className="fas fa-calendar-day mr-1"></i>Registrado em
            </span>
            <span className="text-xs font-bold" style={{ color: 'var(--rr-t)' }}>
              {formatDate(createdAt || user.createdAt)}
            </span>
          </div>
          <div
            className="flex items-center justify-between p-2 rounded"
            style={{ background: 'rgba(0,0,0,.25)' }}
          >
            <span className="text-xs" style={{ color: 'var(--rr-m)' }}>
              <i className="fas fa-hourglass-half mr-1"></i>Tempo de jogo
            </span>
            <span className="text-xs font-bold" style={{ color: 'var(--rr-t)' }}>
              Dia {gameDay}
            </span>
          </div>
        </div>

        {/* Atalho para conquistas */}
        <button
          className="rr-btn w-full mb-2"
          onClick={() => {
            onClose();
            onOpenAchievements();
          }}
        >
          <i className="fas fa-trophy mr-2" style={{ color: '#d4a017' }}></i>Ver Conquistas
        </button>

        {/* Erro */}
        {err && (
          <p
            className="text-xs mb-2"
            style={{
              color: '#e74c3c',
              background: 'rgba(231,76,60,.1)',
              padding: '6px 8px',
              borderRadius: 4,
            }}
          >
            <i className="fas fa-triangle-exclamation mr-1"></i>
            {err}
          </p>
        )}

        {/* Confirmação de exclusão (LGPD) */}
        {confirmDelete ? (
          <div
            className="p-3 rounded mb-2"
            style={{ background: 'rgba(231,76,60,.08)', border: '1px solid #6b2020' }}
          >
            <p className="text-xs mb-3" style={{ color: '#e74c3c' }}>
              <i className="fas fa-triangle-exclamation mr-1"></i>
              Esta ação é <b>irreversível</b>. Sua conta, saves online e dados serão
              permanentemente apagados (LGPD — direito de exclusão). Os saves locais no
              navegador não serão afetados.
            </p>
            <div className="flex gap-2">
              <button
                className="rr-btn rr-btn-danger rr-btn-sm flex-1"
                disabled={busy}
                onClick={handleDelete}
              >
                <i className={`fas ${busy ? 'fa-spinner fa-spin' : 'fa-trash'} mr-1`}></i>
                {busy ? 'Excluindo...' : 'Confirmar Exclusão'}
              </button>
              <button
                className="rr-btn rr-btn-sm"
                onClick={() => {
                  setConfirmDelete(false);
                  setErr(null);
                }}
                disabled={busy}
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <button
            className="rr-btn rr-btn-danger w-full mb-2"
            onClick={() => setConfirmDelete(true)}
          >
            <i className="fas fa-trash mr-2"></i>Apagar meus dados (LGPD)
          </button>
        )}

        {/* Desconectar */}
        <button
          className="rr-btn w-full"
          onClick={() => {
            logout();
            onClose();
          }}
        >
          <i className="fas fa-right-from-bracket mr-2"></i>Desconectar
        </button>

        {/* Aviso LGPD */}
        <p
          className="text-xs mt-3 text-center"
          style={{ color: 'var(--rr-br)', lineHeight: 1.4 }}
        >
          Em conformidade com a LGPD, você pode solicitar a exclusão dos seus dados a
          qualquer momento. Seus saves locais permanecem no seu navegador.
        </p>
      </div>
    </div>
  );
}
