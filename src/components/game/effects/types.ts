// ===== Tipos do sistema de efeitos de combate =====
// Sistema modular: cada efeito é um EffectModule (um arquivo) registrado no registry.
// Para adicionar um novo efeito: criar effects/effects/meuEfeito.ts implementando
// EffectModule, registrar em registry.ts, e chamar spawnEffect('meuEfeito', side, ctx).

import type { ElementKey } from '../types';

// Lado do alvo (quem recebe o efeito visual)
export type EffectSide = 'player' | 'enemy';

// Tipos de efeito disponíveis. Adicionar novos aqui ao criar novos efeitos.
export type EffectKind =
  | 'attackHit'    // impacto de ataque físico (slash + partículas)
  | 'magicHit'     // impacto mágico (orbe explosivo)
  | 'heal'         // cura (sparkles verdes ascendentes + glow)
  | 'shieldCast'   // escudo ativo (anel expansivo ao redor do alvo)
  | 'buff'         // buff de stat (aura pulsante colorida)
  | 'debuff'       // debuff (drip para baixo colorido)
  | 'defend'       // defesa (parede de escudo que pisca)
  | 'miss'         // erro/esquiva (poeira cinza)
  | 'defeat'       // derrota (fade + partículas de desintegração)
  | 'itemUse';     // uso de item (ícone burst)

// Contexto passado para o efeito (informações sobre o que aconteceu)
export interface EffectContext {
  // Posição do alvo no canvas (pré-calculada pelo manager)
  targetX: number;
  targetY: number;
  // Posição da fonte (para projéteis como reflect)
  sourceX?: number;
  sourceY?: number;
  // Elemento para colorir partículas
  element?: ElementKey | 'general';
  // Cor do skill (sobrescreve element se definido)
  skillColor?: string;
  // Magnitude (dano causado/curado/escudo) para escalar intensidade
  magnitude?: number;
  // Relação elemental (super-efetivo = mais intenso)
  relation?: 'strong' | 'weak' | 'neutral';
  // Crítico = flash maior/mais brilhante
  isCrit?: boolean;
  // Ataque carregado = efeito maior
  isCharged?: boolean;
}

// Instância de um efeito ativo (criada quando spawnEffect é chamado)
export interface EffectInstance {
  id: number;
  kind: EffectKind;
  side: EffectSide;
  startedAt: number;  // performance.now()/1000
  duration: number;   // segundos
  ctx: EffectContext;
  // Estado mutável por instância (partículas, fase, etc.)
  state: Record<string, any>;
}

// Interface que cada efeito implementa (um arquivo por efeito)
export interface EffectModule {
  kind: EffectKind;
  defaultDuration: number;  // segundos
  // Cria a instância inicial (inicializa state com partículas, etc.)
  create(ctx: EffectContext, side: EffectSide): EffectInstance;
  // Atualiza o estado a cada frame (muta e.state)
  update(e: EffectInstance, now: number, dt: number): void;
  // Desenha no canvas
  draw(e: EffectInstance, g: CanvasRenderingContext2D): void;
  // Verifica se o efeito terminou
  isDone(e: EffectInstance, now: number): boolean;
}

// Helper: resolver cor do efeito a partir de element/skillColor
export function resolveColor(ctx: EffectContext): string {
  if (ctx.skillColor) return ctx.skillColor;
  if (ctx.element && ctx.element !== 'general') {
    // Mapear ElementKey para cor (importado dinamicamente para evitar ciclo)
    const EL_COLORS: Record<string, string> = {
      ignis: '#FF4500', terra: '#8B6914', aqua: '#008B8B',
      ventus: '#8899AA', umbra: '#6B3A7D', lux: '#DAA520',
    };
    return EL_COLORS[ctx.element] || '#f0c040';
  }
  return '#f0c040'; // dourado padrão
}

// Helper: calcular alpha de fade-in/fade-out
export function fadeAlpha(progress: number): number {
  // progress 0→1: fade in rápido (0-0.2), meio estável (0.2-0.7), fade out (0.7-1.0)
  if (progress < 0.2) return progress / 0.2;
  if (progress < 0.7) return 1;
  return Math.max(0, (1 - progress) / 0.3);
}
