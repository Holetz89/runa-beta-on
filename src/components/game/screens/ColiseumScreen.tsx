'use client';
/* eslint-disable react-hooks/refs -- Arquitetura do jogo: estado mutável em useRef + forceUpdate()
   no parent (RunaRancher.tsx); leitura de refs durante o render é intencional. */

import type { GS } from '../ui';
import type { ToastType } from '../types';
import { formatGold } from '../data';
import { getWeekNumber } from '../quests';
import { SFX, stopHeartbeatLoop } from '../sound';
import { getTodayScheduledTournament, isRegistered } from '../coliseumLogic';

// ===== Hotspots clicáveis no coliseu =====
export interface ColiseumHotspot {
  id: 'gate' | 'admin' | 'calendar';
  x: number; y: number; r: number;
}

export function getColiseumHotspots(w: number, h: number): ColiseumHotspot[] {
  const groundY = h * 0.68;
  return [
    // Portão: centro do coliseu, na base (onde fica a entrada)
    { id: 'gate',     x: w * 0.50, y: groundY - h * 0.06, r: 50 },
    // Admin: esquerda, na altura da porta da casa
    { id: 'admin',    x: w * 0.20, y: groundY - h * 0.08, r: 40 },
    // Calendar: direita, no painel de madeira
    { id: 'calendar', x: w * 0.80, y: groundY - h * 0.10, r: 38 },
  ];
}

// ===== RNG determinística =====
function mulberry32(seed: number): () => number {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ColiseumScreenProps {
  screen: string;
  gsRef: React.MutableRefObject<GS>;
  coliseumCanvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
  coliseumCanvasW: number;
  coliseumCanvasH: number;
  showScreen: (id: string) => void;
  setColiseumModal: (open: boolean) => void;
  setColiseumGateModal: (open: boolean) => void;
  setTournamentLiveModal: (open: boolean) => void;
  setSpectateTournamentModal: (open: boolean) => void;
  setCalendarModal: (open: boolean) => void;
  addToast: (msg: string, type?: ToastType) => void;
  currentSeason: { id: string; name: string; icon: string; color: string; emoji: string };
}

export default function ColiseumScreen({
  screen,
  gsRef,
  coliseumCanvasRef,
  coliseumCanvasW,
  coliseumCanvasH,
  showScreen,
  setColiseumModal,
  setColiseumGateModal,
  setTournamentLiveModal,
  setSpectateTournamentModal,
  setCalendarModal,
  addToast,
  currentSeason,
}: ColiseumScreenProps) {
  const gs = gsRef.current;

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = coliseumCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    const spots = getColiseumHotspots(canvas.width, canvas.height);
    for (const s of spots) {
      const dx = x - s.x;
      const dy = y - s.y;
      if (Math.sqrt(dx * dx + dy * dy) <= s.r) {
        SFX.click();
        if (s.id === 'gate') {
          // v0.39: Portão direciona baseado no estado do torneio:
          //   - Torneio ativo (em andamento) → TournamentLiveModal (arena)
          //   - Torneio finalizado hoje com recompensas pendentes → TournamentLiveModal (resultado)
          //   - Torneio hoje mas não iniciado → ColiseumModal (gate/inscrição)
          //   - v0.44.4: Torneio hoje mas NÃO inscrito → SpectateTournamentModal (arquibancada)
          //   - Sem torneio → aviso
          const col = gs.coliseum;
          if (col?.activeTournament) {
            // Torneio em andamento — vai direto para a arena (placar ao vivo)
            setTournamentLiveModal(true);
          } else if (col?.pendingRewards?.some((r: any) => !r.claimed && gs.day - r.eventDay <= 7)) {
            // Há recompensas pendentes — mostra o resultado (TournamentLiveModal em modo resultado)
            setTournamentLiveModal(true);
          } else {
            const today = getTodayScheduledTournament(gs);
            if (today) {
              // v0.44.4: INSCRITO → portão normal; NÃO inscrito → arquibancada (espectador)
              if (isRegistered(gs, today.type, today.eventDay)) {
                setColiseumGateModal(true);
              } else {
                setSpectateTournamentModal(true);
              }
            } else {
              addToast('Não há torneio acontecendo hoje. Consulte o calendário.', 'info');
            }
          }
        } else if (s.id === 'admin') {
          setColiseumModal(true);
        } else if (s.id === 'calendar') {
          setCalendarModal(true);
        }
        return;
      }
    }
  };

  const handleCanvasMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = coliseumCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    const spots = getColiseumHotspots(canvas.width, canvas.height);
    let hover = false;
    for (const s of spots) {
      const dx = x - s.x;
      const dy = y - s.y;
      if (Math.sqrt(dx * dx + dy * dy) <= s.r) { hover = true; break; }
    }
    canvas.style.cursor = hover ? 'pointer' : 'default';
  };

  // ===== Desenho do coliseu (canvas) =====
  const drawColiseum = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
    const isNight = gs.day % 8 < 2 || gs.day % 8 > 6;
    const groundY = h * 0.68; // linha do chão — TODOS os edifícios têm a base aqui

    // ===== Céu =====
    const skyGrad = ctx.createLinearGradient(0, 0, 0, groundY);
    if (isNight) {
      skyGrad.addColorStop(0, '#0d1117');
      skyGrad.addColorStop(1, '#1a2030');
    } else {
      skyGrad.addColorStop(0, '#3a5a7a');
      skyGrad.addColorStop(1, '#7a9aba');
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, groundY);
    // Sol/Lua
    ctx.save();
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = isNight ? '#c0c0dd' : '#fff8dc';
    ctx.beginPath();
    ctx.arc(w * 0.85, h * 0.12, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Estrelas (noite)
    if (isNight) {
      const starRng = mulberry32(12345);
      ctx.fillStyle = '#fff';
      for (let i = 0; i < 40; i++) {
        const sx = starRng() * w;
        const sy = starRng() * h * 0.5;
        ctx.globalAlpha = 0.3 + starRng() * 0.5;
        ctx.fillRect(sx, sy, 1, 1);
      }
      ctx.globalAlpha = 1;
    }

    // ===== Montanhas distantes (background) =====
    ctx.fillStyle = isNight ? '#1a2230' : '#5a6a7a';
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(w * 0.15, groundY - h * 0.18);
    ctx.lineTo(w * 0.25, groundY - h * 0.10);
    ctx.lineTo(w * 0.40, groundY - h * 0.22);
    ctx.lineTo(w * 0.55, groundY - h * 0.12);
    ctx.lineTo(w * 0.70, groundY - h * 0.20);
    ctx.lineTo(w * 0.85, groundY - h * 0.08);
    ctx.lineTo(w, groundY - h * 0.15);
    ctx.lineTo(w, groundY);
    ctx.closePath();
    ctx.fill();

    // ===== Chão (arena de terra) =====
    const groundGrad = ctx.createLinearGradient(0, groundY, 0, h);
    groundGrad.addColorStop(0, '#8a7a5a');
    groundGrad.addColorStop(0.4, '#6a5a3a');
    groundGrad.addColorStop(1, '#4a3a2a');
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, groundY, w, h - groundY);
    // Textura de terra
    const dirtRng = mulberry32(999);
    ctx.fillStyle = 'rgba(60, 40, 20, 0.3)';
    for (let i = 0; i < 60; i++) {
      const dx = dirtRng() * w;
      const dy = groundY + dirtRng() * (h - groundY);
      const ds = 1 + dirtRng() * 2;
      ctx.fillRect(dx, dy, ds, ds);
    }

    // ===== Coliseu (edifício principal — anfiteatro com colunas e arcos) =====
    drawColiseumBuilding(ctx, w * 0.50, groundY, w * 0.36, h * 0.48, isNight, t);

    // ===== Casa administrativa (esquerda, menor — base no chão) =====
    drawAdminBuilding(ctx, w * 0.20, groundY, w * 0.13, h * 0.20, isNight);

    // ===== Painel de madeira (direita — calendário, SEM texto legível) =====
    drawCalendarPanel(ctx, w * 0.80, groundY, w * 0.10, h * 0.22, isNight, t);

    // ===== Decoração sazonal =====
    drawSeasonalDecor(ctx, w, h, t, currentSeason.id, isNight);
  };

  // ===== Coliseu: anfiteatro com 3 níveis de arcos + colunas + cornices =====
  function drawColiseumBuilding(
    ctx: CanvasRenderingContext2D,
    cx: number, baseY: number, // baseY = linha do chão
    bw: number, bh: number,
    isNight: boolean, t: number,
  ) {
    ctx.save();
    // Sombra no chão
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 2, bw * 0.55, bh * 0.04, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Cores
    const stoneLight = isNight ? '#6a5a4a' : '#9a8a7a';
    const stoneMid = isNight ? '#4a3a2a' : '#7a6a5a';
    const stoneDark = isNight ? '#2a1a0a' : '#5a4a3a';
    const archDark = isNight ? '#1a0a00' : '#3a2a1a';

    // ===== Estrutura: trapezio (mais largo embaixo, levemente mais estreito em cima) =====
    // Representa a parede externa do anfiteatro vista de frente.
    const bottomW = bw;
    const topW = bw * 0.92;
    const topY = baseY - bh;
    const bottomY = baseY;

    // Gradiente da parede (luz vem de cima-esquerda)
    const wallGrad = ctx.createLinearGradient(cx - bw / 2, topY, cx + bw / 2, bottomY);
    wallGrad.addColorStop(0, stoneLight);
    wallGrad.addColorStop(0.5, stoneMid);
    wallGrad.addColorStop(1, stoneDark);
    ctx.fillStyle = wallGrad;
    ctx.beginPath();
    ctx.moveTo(cx - bottomW / 2, bottomY);
    ctx.lineTo(cx - topW / 2, topY);
    ctx.lineTo(cx + topW / 2, topY);
    ctx.lineTo(cx + bottomW / 2, bottomY);
    ctx.closePath();
    ctx.fill();

    // ===== 3 níveis de arcos (fileiras horizontais) =====
    const levels = 3;
    const levelHeight = bh / levels;
    for (let lv = 0; lv < levels; lv++) {
      const lvTop = topY + lv * levelHeight;
      const lvBottom = lvTop + levelHeight;
      const lvW = bottomW - (bottomW - topW) * (lv / levels) - bw * 0.04;
      const lvCx = cx;
      // Cornice (linha horizontal) no topo de cada nível (exceto o primeiro)
      if (lv > 0) {
        ctx.fillStyle = stoneDark;
        ctx.fillRect(lvCx - lvW / 2 - 3, lvTop - 3, lvW + 6, 5);
      }
      // Arcos do nível
      const numArches = 7; // 7 arcos por nível
      const archSpacing = lvW / numArches;
      const archW = archSpacing * 0.65;
      const archH = levelHeight * 0.65;
      for (let a = 0; a < numArches; a++) {
        const ax = lvCx - lvW / 2 + archSpacing * (a + 0.5);
        const ay = lvBottom - levelHeight * 0.15; // base do arco
        // Pilar entre arcos (coluna)
        if (a > 0) {
          ctx.fillStyle = stoneLight;
          ctx.fillRect(ax - archSpacing * 0.5 - 2, lvTop + levelHeight * 0.1, 4, levelHeight * 0.8);
        }
        // Arco (forma de arco: retângulo com topo curvo)
        ctx.fillStyle = archDark;
        ctx.beginPath();
        ctx.moveTo(ax - archW / 2, ay);
        ctx.lineTo(ax - archW / 2, ay - archH * 0.6);
        ctx.arc(ax, ay - archH * 0.6, archW / 2, Math.PI, 0, false);
        ctx.lineTo(ax + archW / 2, ay);
        ctx.closePath();
        ctx.fill();
        // Brilho do arco (tochas à noite)
        if (isNight && (a === 2 || a === 4)) {
          const flicker = 0.5 + Math.sin(t * 0.008 + a) * 0.15;
          ctx.save();
          ctx.globalAlpha = flicker;
          const torchGrad = ctx.createRadialGradient(ax, ay - archH * 0.3, 1, ax, ay - archH * 0.3, archW * 0.8);
          torchGrad.addColorStop(0, 'rgba(255, 180, 80, 0.9)');
          torchGrad.addColorStop(1, 'rgba(255, 180, 80, 0)');
          ctx.fillStyle = torchGrad;
          ctx.fillRect(ax - archW, ay - archH, archW * 2, archH);
          ctx.restore();
        }
      }
    }

    // ===== Cornice superior (topo do coliseu) =====
    ctx.fillStyle = stoneDark;
    ctx.fillRect(cx - topW / 2 - 4, topY - 5, topW + 8, 6);

    // ===== Portão central (grande arco de entrada — maior que os demais) =====
    const gateW = bw * 0.14;
    const gateH = bh * 0.30;
    const gateX = cx - gateW / 2;
    const gateY = baseY - gateH;
    ctx.fillStyle = '#0a0500';
    ctx.beginPath();
    ctx.moveTo(gateX, baseY);
    ctx.lineTo(gateX, gateY + gateW * 0.4);
    ctx.arc(cx, gateY + gateW * 0.4, gateW * 0.5, Math.PI, 0, false);
    ctx.lineTo(gateX + gateW, baseY);
    ctx.closePath();
    ctx.fill();
    // Brilho do portão (tochas laterais)
    ctx.save();
    ctx.globalAlpha = 0.4 + Math.sin(t * 0.004) * 0.1;
    for (const side of [-1, 1]) {
      const tx = cx + side * gateW * 0.7;
      const ty = baseY - gateH * 0.3;
      const torchGrad = ctx.createRadialGradient(tx, ty, 1, tx, ty, 18);
      torchGrad.addColorStop(0, 'rgba(255, 160, 60, 0.8)');
      torchGrad.addColorStop(1, 'rgba(255, 160, 60, 0)');
      ctx.fillStyle = torchGrad;
      ctx.fillRect(tx - 18, ty - 18, 36, 36);
    }
    ctx.restore();

    // ===== Banner do coliseu (bandeira vermelha no topo) =====
    ctx.save();
    const flagWave = Math.sin(t * 0.003) * 3;
    ctx.fillStyle = '#8b0000';
    ctx.beginPath();
    ctx.moveTo(cx, topY - 8);
    ctx.lineTo(cx + 18 + flagWave, topY - 5);
    ctx.lineTo(cx + 18 + flagWave, topY + 3);
    ctx.lineTo(cx, topY);
    ctx.closePath();
    ctx.fill();
    // Mastro
    ctx.fillStyle = '#3a2a1a';
    ctx.fillRect(cx - 1, topY - 18, 2, 14);
    ctx.restore();

    ctx.restore();
  }

  // ===== Casa administrativa (base firme no chão) =====
  function drawAdminBuilding(
    ctx: CanvasRenderingContext2D,
    cx: number, baseY: number, // baseY = linha do chão
    bw: number, bh: number,
    isNight: boolean,
  ) {
    ctx.save();
    // Sombra no chão
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 2, bw * 0.6, bh * 0.05, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Corpo (casa de pedra — base alinhada com o chão)
    const wallColor = isNight ? '#4a3a2a' : '#7a6a5a';
    const wallDark = isNight ? '#2a1a0a' : '#5a4a3a';
    const grad = ctx.createLinearGradient(cx, baseY - bh, cx, baseY);
    grad.addColorStop(0, wallColor);
    grad.addColorStop(1, wallDark);
    ctx.fillStyle = grad;
    ctx.fillRect(cx - bw / 2, baseY - bh, bw, bh);

    // Telhado (triangular)
    ctx.fillStyle = isNight ? '#2a1a0a' : '#5a3a1a';
    ctx.beginPath();
    ctx.moveTo(cx - bw / 2 - 5, baseY - bh);
    ctx.lineTo(cx, baseY - bh - bh * 0.4);
    ctx.lineTo(cx + bw / 2 + 5, baseY - bh);
    ctx.closePath();
    ctx.fill();

    // Porta
    ctx.fillStyle = '#1a0a00';
    ctx.fillRect(cx - bw * 0.12, baseY - bh * 0.5, bw * 0.24, bh * 0.5);
    // Maçaneta
    ctx.fillStyle = '#daa520';
    ctx.fillRect(cx + bw * 0.05, baseY - bh * 0.25, 2, 2);

    // Janela iluminada à noite
    if (isNight) {
      ctx.fillStyle = 'rgba(255, 200, 100, 0.7)';
    } else {
      ctx.fillStyle = '#2a2a3a';
    }
    ctx.fillRect(cx - bw * 0.35, baseY - bh * 0.75, bw * 0.18, bh * 0.18);

    // Placa "Administração" (pequena, acima da porta)
    ctx.fillStyle = '#daa520';
    ctx.font = 'bold 7px Cinzel, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ADMIN', cx, baseY - bh * 0.85);

    ctx.restore();
  }

  // ===== Painel de madeira (mural — SEM texto legível, só placas/linhas vagas) =====
  // Clicável para abrir o modal de calendário (hotspot 'calendar').
  function drawCalendarPanel(
    ctx: CanvasRenderingContext2D,
    cx: number, baseY: number, // baseY = linha do chão
    bw: number, bh: number,
    isNight: boolean, t: number,
  ) {
    ctx.save();
    // Sombra no chão
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 2, bw * 0.6, bh * 0.04, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // 2 postes de madeira de suporte
    ctx.fillStyle = isNight ? '#1a0a00' : '#3a2a1a';
    ctx.fillRect(cx - bw * 0.35, baseY - bh, 4, bh);
    ctx.fillRect(cx + bw * 0.35 - 4, baseY - bh, 4, bh);

    // Painel de madeira (placa retangular)
    const woodGrad = ctx.createLinearGradient(cx, baseY - bh, cx, baseY);
    woodGrad.addColorStop(0, isNight ? '#3a2a1a' : '#6a4a2a');
    woodGrad.addColorStop(1, isNight ? '#2a1a0a' : '#4a2a1a');
    ctx.fillStyle = woodGrad;
    ctx.fillRect(cx - bw * 0.40, baseY - bh, bw * 0.80, bh * 0.85);

    // Borda de madeira
    ctx.strokeStyle = '#2a1a0a';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - bw * 0.40, baseY - bh, bw * 0.80, bh * 0.85);

    // "Pregos" nos cantos
    ctx.fillStyle = '#daa520';
    for (const [px, py] of [
      [cx - bw * 0.36, baseY - bh + 4],
      [cx + bw * 0.36, baseY - bh + 4],
      [cx - bw * 0.36, baseY - bh * 0.15 - 4],
      [cx + bw * 0.36, baseY - bh * 0.15 - 4],
    ]) {
      ctx.beginPath();
      ctx.arc(px, py, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Linhas vagas (representam texto não legível — apenas marcações)
    ctx.fillStyle = isNight ? 'rgba(200, 180, 140, 0.25)' : 'rgba(60, 40, 20, 0.4)';
    const lineCount = 6;
    for (let i = 0; i < lineCount; i++) {
      const ly = baseY - bh + 8 + i * (bh * 0.80 / lineCount);
      const lineLen = bw * (0.30 + Math.sin(i * 1.7) * 0.15);
      ctx.fillRect(cx - bw * 0.32, ly, lineLen, 2);
    }

    // Pequena placa no topo (ícone de calendário — sem texto)
    ctx.fillStyle = '#daa520';
    ctx.font = 'bold 10px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('📋', cx, baseY - bh - 2);

    // Brilho de hover (pulsante) para indicar que é clicável
    const pulse = 0.3 + Math.sin(t * 0.004) * 0.15;
    ctx.globalAlpha = pulse;
    ctx.strokeStyle = '#daa520';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - bw * 0.42, baseY - bh - 2, bw * 0.84, bh * 0.89);
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  function drawSeasonalDecor(
    ctx: CanvasRenderingContext2D,
    w: number, h: number, t: number,
    seasonId: string, isNight: boolean,
  ) {
    // Partículas sazonais sutis
    ctx.save();
    const rng = mulberry32(777);
    if (seasonId === 'inverno') {
      // Flocos de neve
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      for (let i = 0; i < 20; i++) {
        const sx = (rng() * w + t * 0.02) % w;
        const sy = (rng() * h + t * 0.03) % h;
        ctx.fillRect(sx, sy, 2, 2);
      }
    } else if (seasonId === 'outono') {
      // Folhas caindo
      for (let i = 0; i < 10; i++) {
        const sx = (rng() * w + Math.sin(t * 0.001 + i) * 20) % w;
        const sy = (rng() * h + t * 0.02) % h;
        ctx.fillStyle = ['#c75a1a', '#e07a2a', '#daa520'][i % 3];
        ctx.globalAlpha = 0.6;
        ctx.fillRect(sx, sy, 3, 2);
      }
    }
    ctx.restore();
  }

  // v0.35.1: Banner de notificação — torneio acontecendo HOJE se o jogador está inscrito
  const todayTournament = getTodayScheduledTournament(gs);
  const hasActiveTournament = !!gs.coliseum?.activeTournament;

  return (
    <div id="screen-coliseum" className={`rr-screen ${screen === 'coliseum' ? 'active' : ''}`} style={{ paddingTop: 10 }}>

      {/* Top bar */}
      <div className="rr-ranch-header w-full flex justify-between items-center mb-2 px-1 flex-wrap gap-2">
        <div className="rr-ranch-header-info flex items-center gap-2 flex-wrap">
          <span
            className="rr-time-of-day-compact"
            style={{ cursor: 'pointer', userSelect: 'none' }}
            onClick={() => showScreen('map')}
            title={`Dia ${gs.day} — ${currentSeason.emoji} ${currentSeason.name}`}
          >
            <i className={`fas ${gs.day % 8 < 2 || gs.day % 8 > 6 ? 'fa-moon' : 'fa-sun'}`} style={{ color: 'var(--rr-a)' }}></i>
            <span className="rr-tod-compact-day">D<span>{gs.day}</span></span>
            <span className="rr-tod-compact-sep">·</span>
            <span className="rr-tod-compact-week" style={{ color: currentSeason.color }} title={currentSeason.name}>
              {currentSeason.emoji} {currentSeason.id === 'verao' ? 'VER' : currentSeason.id === 'outono' ? 'OUT' : currentSeason.id === 'inverno' ? 'INV' : 'PRI'}
            </span>
          </span>
          <span className="rr-gold-display rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-al)' }} title="Ouro">
            <i className="fas fa-coins mr-1" style={{ color: 'var(--rr-a)' }}></i>
            <span>{formatGold(gs.gold)}</span>
          </span>
          <span className="rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-al)' }} title="Coliseu">
            <i className="fas fa-landmark mr-1" style={{ color: 'var(--rr-a)' }}></i>
            Coliseu
          </span>
        </div>
        <div className="rr-ranch-header-btns flex items-center gap-2 flex-wrap">
          <button
            className="rr-top-btn"
            onClick={() => { SFX.click(); showScreen('map'); }}
            title="Abrir Mapa"
            aria-label="Abrir Mapa"
          >
            <i className="fas fa-map"></i>
          </button>
          <button
            className="rr-top-btn"
            onClick={() => { SFX.click(); showScreen('ranch'); }}
            title="Voltar ao Rancho"
            aria-label="Voltar ao Rancho"
          >
            <i className="fas fa-house-chimney"></i>
          </button>
          <button
            className="rr-top-btn rr-top-btn-danger"
            onClick={() => {
              stopHeartbeatLoop();
              document.body.classList.remove('rr-vignette-red', 'rr-vignette-dark');
              showScreen('title');
            }}
            title="Sair para o menu principal"
            aria-label="Sair"
          >
            <i className="fas fa-arrow-right-from-bracket"></i>
          </button>
        </div>
      </div>

      {/* Canvas do coliseu */}
      <div style={{ position: 'relative', width: '100%' }}>
        <canvas
          ref={(c) => {
            coliseumCanvasRef.current = c;
            if (c) {
              const ctx = c.getContext('2d');
              if (ctx) drawColiseum(ctx, coliseumCanvasW, coliseumCanvasH, performance.now());
            }
          }}
          className="rr-env-canvas"
          width={coliseumCanvasW}
          height={coliseumCanvasH}
          onClick={handleCanvasClick}
          onMouseMove={handleCanvasMove}
          style={{ cursor: 'pointer' }}
        />
        {/* v0.39: Tag pulsante de torneio HOJE — centralizada no topo do canvas (sobre a arena) */}
        {todayTournament && !hasActiveTournament && (
          <div
            style={{
              position: 'absolute', top: 8, left: '50%', transform: 'translateX(-50%)',
              zIndex: 10, pointerEvents: 'auto',
            }}
          >
            <div
              className="rr-card flex items-center gap-2 px-3 py-1.5"
              style={{
                borderColor: todayTournament.def.color,
                background: `linear-gradient(90deg, ${todayTournament.def.color}30, ${todayTournament.def.color}10)`,
                animation: 'pulse 2s ease-in-out infinite',
                boxShadow: `0 0 12px ${todayTournament.def.color}40`,
              }}
              onClick={() => { SFX.click(); if (isRegistered(gs, todayTournament.type, todayTournament.eventDay)) { setColiseumGateModal(true); } else { setSpectateTournamentModal(true); } }}
            >
              <i className={`fas ${todayTournament.def.icon}`} style={{ color: todayTournament.def.color }}></i>
              <span className="text-sm font-bold" style={{ color: '#fff' }}>
                {todayTournament.def.emoji} {todayTournament.def.name} — HOJE!
              </span>
              <i className="fas fa-chevron-right text-xs" style={{ color: todayTournament.def.color }}></i>
            </div>
          </div>
        )}
        {/* v0.39: Tag de torneio em andamento — também centralizada */}
        {hasActiveTournament && (
          <div
            style={{
              position: 'absolute', top: 8, left: '50%', transform: 'translateX(-50%)',
              zIndex: 10, pointerEvents: 'auto',
            }}
          >
            <div
              className="rr-card flex items-center gap-2 px-3 py-1.5"
              style={{
                borderColor: '#ff6b35',
                background: 'linear-gradient(90deg, rgba(255,107,53,0.25), rgba(255,107,53,0.08))',
                animation: 'pulse 1.5s ease-in-out infinite',
                boxShadow: '0 0 12px rgba(255,107,53,0.4)',
              }}
              onClick={() => { SFX.click(); setTournamentLiveModal(true); }}
            >
              <i className="fas fa-trophy" style={{ color: '#ff6b35' }}></i>
              <span className="text-sm font-bold" style={{ color: '#fff' }}>Torneio em andamento!</span>
              <i className="fas fa-chevron-right text-xs" style={{ color: '#ff6b35' }}></i>
            </div>
          </div>
        )}
      </div>

      {/* Barra de botões de ação rápida */}
      <div className="rr-city-btn-bar flex flex-wrap gap-2 mt-2 justify-center">
        <button
          className="rr-btn"
          // v0.44.4: disponível APENAS em dias com torneio. Inscrito → portão;
          //   não inscrito → arquibancada (acompanha a chave e as vitórias).
          disabled={!todayTournament}
          onClick={() => {
            if (!todayTournament) return;
            SFX.click();
            if (isRegistered(gs, todayTournament.type, todayTournament.eventDay)) {
              setColiseumGateModal(true);
            } else {
              setSpectateTournamentModal(true);
            }
          }}
          title="Entrar no torneio do dia"
          style={{ minWidth: 120 }}
        >
          <i className="fas fa-door-open mr-1"></i>Entrar no Torneio
        </button>
        <button
          className="rr-btn"
          onClick={() => { SFX.click(); setColiseumModal(true); }}
          title="Administração — Inscrições e Amistosos"
          style={{ minWidth: 110 }}
        >
          <i className="fas fa-clipboard-list mr-1"></i>Admin
        </button>
        <button
          className="rr-btn"
          onClick={() => { SFX.click(); setCalendarModal(true); }}
          title="Calendário de Torneios"
          style={{ minWidth: 110 }}
        >
          <i className="fas fa-calendar-days mr-1"></i>Calendário
        </button>
        <button
          className="rr-btn rr-btn-map"
          onClick={() => { SFX.click(); showScreen('map'); }}
          title="Abrir Mapa-Mundi"
        >
          <i className="fas fa-map mr-1"></i>Mapa
        </button>
      </div>

      {/* Info discreta: semana atual */}
      <p className="text-xs mt-2 text-center" style={{ color: 'var(--rr-m)', fontSize: 10 }}>
        <i className="fas fa-calendar-week mr-1"></i>
        Semana {getWeekNumber(gs.day) + 1} · {currentSeason.emoji} {currentSeason.name}
      </p>
    </div>
  );
}
