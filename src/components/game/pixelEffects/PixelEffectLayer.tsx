'use client';

// =============================================================================
// PixelEffectLayer.tsx — Canvas overlay para renderizar efeitos pixel art
// =============================================================================
// Componente React que renderiza um canvas transparente por cima de toda a tela.
// O loop de animação (requestAnimationFrame) chama effect.draw() para cada
// efeito ativo no registry, e remove efeitos expirados.
//
// Posicionamento: position:fixed, inset:0, pointerEvents:none — não bloqueia
// cliques, apenas desenha por cima.
//
// Para usar: basta renderizar este componente uma vez (no RunaRancher.tsx).
// Os efeitos são disparados via pixelEffects.spawn() de qualquer lugar.
// =============================================================================

import { useEffect, useRef, useState } from 'react';
import { pixelEffects, type ActiveEffect } from './registry';
import { Easing } from './engine';

export function PixelEffectLayer({ enabled, screen }: { enabled: boolean; screen: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number>(0);
  const screenRef = useRef(screen);
  const [, setActiveCount] = useState(0);

  // Mantém o screenRef atualizado quando a prop muda
  useEffect(() => { screenRef.current = screen; }, [screen]);

  useEffect(() => {
    pixelEffects.setEnabled(enabled);
  }, [enabled]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Resize canvas para cobrir a janela
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    // Assina mudanças para atualizar o contador (force re-render se necessário)
    const unsub = pixelEffects.subscribe((_active: ActiveEffect[]) => {
      setActiveCount(_active.length);
    });

    // Loop de animação
    const loop = (now: number) => {
      // Limpa o canvas
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // v0.41.9: Só renderiza efeitos durante combate ou coliseu (fogos de torneio).
      //   Fora dessas telas, limpa todos os efeitos ativos para evitar que apareçam
      //   sobrepostos a outras telas (rancho, mapa, cidade, etc.).
      const curScreen = screenRef.current;
      if (curScreen !== 'battle' && curScreen !== 'coliseum') {
        pixelEffects.clear();
        rafRef.current = requestAnimationFrame(loop);
        return;
      }

      if (enabled) {
        // Remove efeitos expirados
        pixelEffects.prune(now);

        // Renderiza cada efeito ativo
        const active = pixelEffects.getActive();
        for (const a of active) {
          // v0.41.2: Math.max(0, ...) previne elapsed negativo quando now < startTime
          //   (timing entre frames) — evita t < 0 que crashava createRadialGradient.
          const elapsed = Math.max(0, (now - a.startTime) / 1000);
          const t = a.effect.loop
            ? (elapsed % a.effect.duration) / a.effect.duration
            : Math.min(1, elapsed / a.effect.duration);

          // Aplica screen shake se o efeito for screenShake
          if (a.effect.name === 'screenShake') {
            a.effect.draw(ctx, a.options, t, a.rng);
            // Screen shake não desenha pixels — apenas seta offset
            // O offset pode ser lido via a.options.offsetX/Y por quem chamou
            continue;
          }

          ctx.save();
          a.effect.draw(ctx, a.options, t, a.rng);
          ctx.restore();
        }
      }

      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('resize', resize);
      unsub();
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 9999,
      }}
    />
  );
}
