'use client';

import { useState } from 'react';
import { useAuth } from '@/lib/auth-context';

type Mode = 'login' | 'register' | 'recover';

export default function LoginModal({ onClose }: { onClose: () => void }) {
  const { login, register, recover } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [birthday, setBirthday] = useState('');
  const [newPassword, setNewPassword] = useState('');
  // Consentimento LGPD — obrigatório apenas no registro.
  const [lgpdConsent, setLgpdConsent] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const switchMode = (m: Mode) => {
    setMode(m);
    setUsername('');
    setPassword('');
    setConfirmPassword('');
    setBirthday('');
    setNewPassword('');
    setLgpdConsent(false);
    setErr(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        const r = await login(username, password);
        if (!r.ok) {
          setErr(r.error || 'Falha ao entrar.');
          return;
        }
        onClose();
      } else if (mode === 'register') {
        if (password !== confirmPassword) {
          setErr('As senhas não coincidem.');
          return;
        }
        if (!lgpdConsent) {
          setErr('Você deve concordar com o tratamento dos seus dados (LGPD).');
          return;
        }
        const r = await register(username, password, birthday);
        if (!r.ok) {
          setErr(r.error || 'Falha ao registrar.');
          return;
        }
        onClose();
      } else {
        // recover
        if (newPassword !== confirmPassword) {
          setErr('As senhas não coincidem.');
          return;
        }
        const r = await recover(username, birthday, newPassword);
        if (!r.ok) {
          setErr(r.error || 'Falha na recuperação.');
          return;
        }
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  const titles: Record<Mode, string> = {
    login: 'Entrar',
    register: 'Criar Conta',
    recover: 'Recuperar Senha',
  };

  const icons: Record<Mode, string> = {
    login: 'fa-right-to-bracket',
    register: 'fa-user-plus',
    recover: 'fa-key',
  };

  const submitLabel: Record<Mode, string> = {
    login: 'Entrar',
    register: 'Registrar',
    recover: 'Redefinir Senha',
  };

  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose}>
      <div
        className="rr-card anim-slide"
        style={{ maxWidth: 420, width: '90%' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho — título do modo atual + botão fechar */}
        <div className="flex justify-between items-center mb-4">
          <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
            <i className={`fas ${icons[mode]} mr-2`} style={{ color: mode === 'login' ? '#2ecc71' : 'var(--rr-a)' }}></i>
            {titles[mode]}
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

        {/* Formulário do modo atual */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          {/* Usuário — presente em todos os modos */}
          <div>
            <label className="text-xs block mb-1" style={{ color: 'var(--rr-m)' }}>
              Usuário
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              maxLength={20}
              required
              className="rr-input"
              placeholder="3-20 caracteres, letras/números/_-"
            />
          </div>

          {/* Aniversário — registro e recuperação */}
          {mode === 'register' && (
            <div>
              <label className="text-xs block mb-1" style={{ color: 'var(--rr-m)' }}>
                <i className="fas fa-cake-candles mr-1"></i>
                Data de Aniversário
                <span style={{ color: 'var(--rr-br)', marginLeft: 4 }}>(recuperação de senha)</span>
              </label>
              <input
                type="date"
                value={birthday}
                onChange={(e) => setBirthday(e.target.value)}
                required
                className="rr-input"
                style={{ colorScheme: 'dark' }}
              />
            </div>
          )}

          {/* Login: senha */}
          {mode === 'login' && (
            <div>
              <label className="text-xs block mb-1" style={{ color: 'var(--rr-m)' }}>
                Senha
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
                className="rr-input"
                placeholder="mínimo 6 caracteres"
              />
            </div>
          )}

          {/* Registro: senha + confirmar */}
          {mode === 'register' && (
            <>
              <div>
                <label className="text-xs block mb-1" style={{ color: 'var(--rr-m)' }}>
                  Senha
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                  className="rr-input"
                  placeholder="mínimo 6 caracteres"
                />
              </div>
              <div>
                <label className="text-xs block mb-1" style={{ color: 'var(--rr-m)' }}>
                  Confirmar Senha
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                  className="rr-input"
                />
              </div>
              {/* Consentimento LGPD — obrigatório no registro */}
              <label
                className="flex items-start gap-2 text-xs cursor-pointer"
                style={{ color: 'var(--rr-t)', lineHeight: 1.4 }}
              >
                <input
                  type="checkbox"
                  checked={lgpdConsent}
                  onChange={(e) => setLgpdConsent(e.target.checked)}
                  required
                  style={{ marginTop: 2, accentColor: '#2ecc71', width: 16, height: 16 }}
                />
                <span>
                  Concordo com o tratamento dos meus dados (usuário, senha criptografada,
                  aniversário para recuperação de conta) conforme a{' '}
                  <button
                    type="button"
                    onClick={() => setShowPrivacy(true)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#2ecc71',
                      cursor: 'pointer',
                      textDecoration: 'underline',
                      padding: 0,
                      font: 'inherit',
                    }}
                  >
                    Política de Privacidade (LGPD)
                  </button>
                  . Posso solicitar a exclusão a qualquer momento.
                </span>
              </label>
            </>
          )}

          {/* Recuperação: aniversário + nova senha + confirmar */}
          {mode === 'recover' && (
            <>
              <div>
                <label className="text-xs block mb-1" style={{ color: 'var(--rr-m)' }}>
                  <i className="fas fa-cake-candles mr-1"></i>
                  Data de Aniversário (cadastro)
                </label>
                <input
                  type="date"
                  value={birthday}
                  onChange={(e) => setBirthday(e.target.value)}
                  required
                  className="rr-input"
                  style={{ colorScheme: 'dark' }}
                />
              </div>
              <div>
                <label className="text-xs block mb-1" style={{ color: 'var(--rr-m)' }}>
                  Nova Senha
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                  className="rr-input"
                  placeholder="mínimo 6 caracteres"
                />
              </div>
              <div>
                <label className="text-xs block mb-1" style={{ color: 'var(--rr-m)' }}>
                  Confirmar Nova Senha
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                  className="rr-input"
                />
              </div>
              <p className="text-xs" style={{ color: 'var(--rr-br)' }}>
                <i className="fas fa-circle-info mr-1"></i>
                Use a data de aniversário informada no cadastro para redefinir sua senha.
              </p>
            </>
          )}

          {err && (
            <p
              className="text-xs"
              style={{ color: '#e74c3c', background: 'rgba(231,76,60,.1)', padding: '6px 8px', borderRadius: 4 }}
            >
              <i className="fas fa-triangle-exclamation mr-1"></i>
              {err}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="rr-btn mt-1"
            style={mode === 'login' ? { borderColor: '#2ecc71', color: '#2ecc71' } : undefined}
          >
            <i className={`fas ${busy ? 'fa-spinner fa-spin' : icons[mode]} mr-2`}></i>
            {busy ? 'Aguarde...' : submitLabel[mode]}
          </button>
        </form>

        {/* Atalhos na parte de baixo — trocam de modo sem abas no topo */}
        <div className="text-center mt-3" style={{ fontSize: 11, color: 'var(--rr-m)' }}>
          {mode === 'login' && (
            <>
              <button
                type="button"
                onClick={() => switchMode('register')}
                style={{ background: 'none', border: 'none', color: '#2ecc71', cursor: 'pointer', textDecoration: 'underline' }}
              >
                Criar conta
              </button>
              {' · '}
              <button
                type="button"
                onClick={() => switchMode('recover')}
                style={{ background: 'none', border: 'none', color: 'var(--rr-a)', cursor: 'pointer', textDecoration: 'underline' }}
              >
                Esqueci a senha
              </button>
            </>
          )}
          {mode === 'register' && (
            <button
              type="button"
              onClick={() => switchMode('login')}
              style={{ background: 'none', border: 'none', color: '#2ecc71', cursor: 'pointer', textDecoration: 'underline' }}
            >
              Já tenho conta
            </button>
          )}
          {mode === 'recover' && (
            <button
              type="button"
              onClick={() => switchMode('login')}
              style={{ background: 'none', border: 'none', color: '#2ecc71', cursor: 'pointer', textDecoration: 'underline' }}
            >
              Voltar para login
            </button>
          )}
        </div>
      </div>

      {/* Modal de Política de Privacidade (LGPD) */}
      {showPrivacy && (
        <div
          className="rr-overlay rr-overlay-backdrop active"
          onClick={() => setShowPrivacy(false)}
          style={{ zIndex: 1001 }}
        >
          <div
            className="rr-card anim-slide"
            style={{ maxWidth: 480, width: '90%', maxHeight: '80vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center mb-3">
              <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
                <i className="fas fa-shield-halved mr-2" style={{ color: '#2ecc71' }}></i>
                Política de Privacidade (LGPD)
              </h3>
              <button
                className="rr-btn rr-btn-sm"
                style={{ padding: '5px 10px' }}
                onClick={() => setShowPrivacy(false)}
                aria-label="Fechar"
              >
                <i className="fas fa-xmark"></i>
              </button>
            </div>
            <div className="text-xs" style={{ color: 'var(--rr-t)', lineHeight: 1.6 }}>
              <p className="mb-2">
                <b style={{ color: 'var(--rr-al)' }}>Dados coletados:</b>
              </p>
              <ul className="list-disc pl-4 mb-3 space-y-1">
                <li><b>Usuário</b> — identificador público da sua conta.</li>
                <li><b>Senha</b> — armazenada apenas como hash (scrypt), nunca em texto plano.</li>
                <li><b>Data de aniversário</b> — usada exclusivamente para recuperação de senha.</li>
                <li><b>Saves de jogo</b> — progresso sincronizado (dia, ouro, monstro, conquistas).</li>
              </ul>
              <p className="mb-2">
                <b style={{ color: 'var(--rr-al)' }}>Finalidade:</b> fornecer autenticação,
                sincronização de saves na nuvem e recuperação de conta.
              </p>
              <p className="mb-2">
                <b style={{ color: 'var(--rr-al)' }}>Base legal:</b> Art. 7º, I da LGPD
                (execução de contrato) e Art. 7º, IX (legítimo interesse para segurança).
              </p>
              <p className="mb-2">
                <b style={{ color: 'var(--rr-al)' }}>Seus direitos (LGPD Art. 18):</b>
              </p>
              <ul className="list-disc pl-4 mb-3 space-y-1">
                <li><b>Acesso</b> — você pode ver seus dados no perfil.</li>
                <li><b>Exclusão</b> — botão "Apagar meus dados" no perfil remove conta e saves.</li>
                <li><b>Portabilidade</b> — saves podem ser exportados via menu de save local.</li>
              </ul>
              <p className="mb-2">
                <b style={{ color: 'var(--rr-al)' }}>Retenção:</b> os dados permanecem enquanto
                a conta existir. Ao excluir, todos os dados são permanentemente removidos.
              </p>
              <p>
                <b style={{ color: 'var(--rr-al)' }}>Saves locais:</b> o progresso no
                <code style={{ color: '#2ecc71' }}> localStorage</code> do navegador não é
                afetado pela exclusão da conta — apenas você controla esses dados.
              </p>
            </div>
            <button
              className="rr-btn mt-3"
              style={{ borderColor: '#2ecc71', color: '#2ecc71' }}
              onClick={() => setShowPrivacy(false)}
            >
              <i className="fas fa-check mr-2"></i>Entendi
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
