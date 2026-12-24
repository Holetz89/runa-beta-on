// ============================================================
// fusionConfig.ts — v0.44.6
// TODOS os ajustes de balanceamento da FUSÃO num único lugar editável.
// Mesma filosofia do dungeonConfig.ts: o designer balanceia aqui sem
// precisar tocar na lógica (gameLogic.ts / useFusion.ts).
//
// REGRAS DA FUSÃO EXCLUSIVA (v0.44.6 — corrigidas conforme design original):
//   1. A chance por SORTE (12%) EXISTE para TODOS os 8 pares exclusivos
//      conhecidos, MESMO SEM catalisador — desde que a combinação de
//      elementos bata com um par exclusivo (Inferno, Tempestade, Eclipse,
//      Prisma, Cripta, Lama Viva, Chama Sombria, Aurora).
//   2. O CATALISADOR GARANTE a forma exclusiva: mesmo par + item certo =
//      exclusiva 100% (não é rolagem). Catalisador é CONSUMIDO ao catalizar
//      (item lendário de efeito garantido). Se não casar com o par,
//      volta ao inventário sem efeito.
//   3. PARES CATALYST-ONLY (v0.44.6): DUAS combinações NOVAS que não
//      existiam — Chama Celeste (ignis+lux) e Miragem (terra+ventus) — são
//      IMPOSSÍVEIS por sorte (0%). Só saem com o catalisador delas
//      (Pena Celeste / Olho do Deserto). O item é o único caminho.
//   4. Amuleto da Sorte equipado em qualquer um dos dois pais: +10%
//      ABSOLUTOS na chance por sorte (0.12 -> 0.22, só nos pares
//      sorteáveis). Interação OCULTA por design (hardcore/sem hints) e
//      o amuleto NÃO é consumido na fusão (volta ao inventário).
//   5. Furo da progressão corrigido (v0.44.5): fundir dois monstros de
//      mesma forma NÃO gera mais a aparência exclusiva "de graça" — apenas
//      fusões exclusivas reais (sorte/catalisador) têm arte, nome e skills
//      exclusivas. Monstros de saves antigos preservam a aparência.
// ============================================================

// Chance base da forma exclusiva por SORTE (todos os pares sorteáveis).
export const EXCL_FUSION_CHANCE = 0.12;

// Bônus ABSOLUTO do Amuleto da Sorte equipado em um dos pais.
// (0.10 = a chance vai de 12% para 22%.)
export const LUCKY_AMULET_FUSION_BONUS = 0.10;

// Catalisador é consumido ao catalisar a fusão exclusiva?
// true = consome (recomendado — efeito garantido de item lendário).
export const FUSION_CATALYST_CONSUMED = true;

// ===== v0.44.6: pares exclusivos CATALYST-ONLY =====
// Apenas estas DUAS combinações NOVAS (Chama Celeste = ignis+lux,
// Miragem = terra+ventus) não saem por sorte — o catalisador delas é o
// único caminho. Todos os demais pares exclusivos continuam
// sorteáveis (12%/22%) E garantidos com catalisador.
// Chaves: elementos ordenados alfabeticamente, separados por '_' (ignis_lux).
export const CATALYST_ONLY_PAIRS: readonly string[] = ['ignis_lux', 'terra_ventus'];
