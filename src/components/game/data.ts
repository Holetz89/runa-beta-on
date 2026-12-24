import type { ElementKey, ElementInfo } from './types';

export const SAVE_VERSION = 2;
// ===== Versão do jogo (exibida na tela inicial) =====
// Formato: v{MAIN}.{FEATURE}.{MAJOR_FIX}.{MINOR_FIX}
// MAIN: 0 (beta), 1 (release oficial)
// FEATURE: novos recursos/mudanças grandes (0.x)
// MAJOR_FIX: reparos de bugs grandes, pequenas mudanças (0.0.x)
// MINOR_FIX: reparos pequenos, correções simples de UI (0.0.0.x)
//
// v0.12.4.2 — BUG FIX: elixirPerMonster e contadores de tônico/poção não eram zerados
//   ao congelar (cryoStore) nem ao descongelar (thawMonster) — o novo monstro ativo
//   herdava os contadores do monstro anterior. Fix: resetar todos os contadores em ambos.
// v0.12.4.0 — 3 fixes:
//   1. BUG FIX crítico: debuffs do monstro persistiam entre batalhas do streak (3+ streaks).
//      Causa: startPendingBattle não limpava debuffs do monstro (só endBattle limpava, mas
//      não é chamado entre batalhas do streak). Fix: limpar stunned/atkReduced/defReduced/
//      slowed/burn/blinded/petrified + restaurar origXxx em startPendingBattle.
//   2. Boss balance: nível do boss = minLevel da rota + 10-15 (era maxLevel + 10-15).
//      Aparece se playerLevel >= minLevel + 5 (avaliação de risco pelo jogador).
//   3. Música: melodias de combate (battle/boss/tunnel/elemental_boss) revertidas para
//      rep() — preserva a identidade da melodia original. Bass/chords/perc mantêm
//      composição nova (progressões harmônicas que loopam bem sem perder identidade).
//      Elemental boss music refeita do zero: intervalos harmônicos (terças/quintas/oitavas),
//      acordes polifônicos via overlap (Engine A/Tone.js). Boss level = minLevel + 10-15.
// v0.12.3.4 — Loja: Banquete Real não é mais bloqueado por "vida cheia" (também cura
//   fome/felicidade/energia, não só HP). Erva agora cura 5% do HP máximo (era 5 HP flat —
//   irrelevante em endgame). Novo campo hpPct na interface FoodDef.
// v0.12.3.3 — Loja: itens de cura (HP) não podem ser comprados com vida cheia (máx curável).
//   Botão mostra "Vida cheia" no lugar do preço, em cinza (mesmo estilo dos indisponíveis).
//   Itens afetados: Poção de Cura, Elixir Maior, Banquete Real (todos com effect.hp).
// v0.12.3.2 — BUG FIX: stealStat durante combate com debuff ativo perdia o stat roubado.
//   + applyStatCap em level up com debuff ativo podia bypassar o cap via origAttack.
//   Fix 1: stealStat soma também a origXxx (preserva steal quando endBattle restaura).
//   Fix 2: origXxx truncado ao maxXxx após level up (evita exploit de cap bypass).
// v0.12.3.1 — BUG FIX: level up durante combate com debuff ativo perdia o ganho de stats.
//   Se o monstro estava stunado (ATK×0.5) e dava level up, checkLevelUp somava ganhos ao
//   ATK reduzido, mas origAttack não era atualizado. endBattle restaurava origAttack (valor
//   antigo) — o ganho do level up era perdido. Fix: somar ganhos também a origXxx.
// v0.12.3.0 — BUG FIX: debuffs de stats (stun/atkReduced/defReduced/slow) sobrescreviam
//   origAttack/origDefense/origSpeed quando aplicados simultaneamente, fazendo endBattle
//   restaurar para o valor errado (ex: ATK ficava 50% do original permanentemente).
//   Fix: só salva origXxx se ainda não foi salvo (if == null). 6 locais corrigidos.
//   (Regressão do bug corrigido anteriormente — mesma causa raiz, novos locais não cobertos.)
// v0.12.2.5 — favicon.svg: pixels exatos do .ico extraídos e embedados como PNG base64.
//   Agora o SVG é visualmente idêntico ao ICO (mesma chama, mesmas cores, mesmo fundo).
// v0.12.2.4 — favicon.svg recriado para corresponder ao .ico reestilizado (chama detalhada
//   com núcleo branco, gradiente vermelho→amarelo→branco, fundo escuro, borda dourada).
// v0.12.2.3 — Favicon: adicionado favicon.svg e apple-touch-icon para mobile.
//   Antes só tinha favicon.ico (68×66, resolução não padrão) — não aparecia em mobile.
//   Agora: icon array com .ico (fallback) + .svg (navegadores modernos), apple-touch-icon.
// v0.12.2.2 — Ajuste: difficultyMult aplicado como METADE do bônus nas recompensas.
//   Formula: rewardMult = 1.0 + (diffMult - 1.0) / 2.
//   Rotas: normal ×1.0→×1.0, elemental ×1.2→×1.1, intermediária ×1.5→×1.25,
//   hard ×2.0→×1.5, lendária ×2.5→×1.75. Risco proporcional mas não exponencial.
// v0.12.2.1 — BUG FIX: difficultyMult da rota agora também aumenta recompensas (ouro/XP).
//   Antes, rotas lendárias (×2.5 stats) davam a MESMA recompensa que rotas normais —
//   o risco não era proporcional à recompensa. Agora: goldReward e expReward são multiplicados
//   por difficultyMult, então uma rota lendária dá 2.5× mais ouro/XP que uma normal.
//   (Complementa o fix 0809-48 que aplicou difficultyMult aos inimigos do streak.)
// v0.12.2.0 — BUG FIX crítico: inimigos do streak não recebiam difficultyMult da rota.
//   Antes, apenas o primeiro inimigo tinha stats multiplicados (HP×2.5 para lendária, etc.).
//   Inimigos subsequentes do streak tinham stats base (HP×1.0) — metade do esperado.
//   Fix: difficultyMult agora é armazenado no BattleState e aplicado a TODOS os inimigos.
//   Sintoma: primeiro inimigo da rota lendária com ~1000 HP, segundo com ~500 HP.
// v0.12.1.0 — Extensão de melodias com composição nova (sem repetição):
//   - REMASTER_TRACKS: TODAS as melodias/bass/chords/counter/perc estendidos com frases novas
//     (Seções E, F, G, H, I) em vez de rep(). 18 tracks compostas do zero.
//   - TRACKS (Web Audio): BOSS_MELODY, ELEMENTAL_BOSS_MELODY/BASS/COUNTER estendidos com
//     novas seções. Bass/chords/counter do boss/tunnel ainda usam rep() (camadas de apoio).
//   - ranch_summer (RM): +Frase D (terças ascendentes) +Frase E (reexposição).
//   - ranch_summer_night (RM): +Frase C (desenvolvimento agudo) +Frase D (descida) +Frase E (resolução).
//   - battle (RM): +Frase G (coda de tensão). Bass estendido com 4 ostinatos diferentes.
//   - boss (RM): +Seções E-I (desenvolvimento modal, variação Fs, descida, arpejo, coda).
//     Bass com 5 seções (ostinato A, variação F, pedais, walk cromático, resolução).
//     Counter com 4 frases. Perc com 6 padrões (crash, fill, blast, half-time, coda).
//   - tunnel (RM): +Frase G (modal ascendente) +Frase H (coda). Bass com 6 seções.
//     Counter com 4 frases. Perc com 6 padrões.
//   - title (RM): Bass estendido com 3 seções (progressão, variação Dm, resolução Am-Em).
//   - death (RM): Bass com 4 seções (E-A, F-E, D-C, A-E-A). Counter com 2 frases.
//   - elemental_boss: +Seções E-H (F arpejo, E arpejo, clímax, coda). Bass com 5 seções.
//     Counter com 3 frases (tema, variação aguda, resolução épica).
//   Resultado: nenhuma track usa rep() na melodia principal. A repetição notável foi eliminada.
// v0.12.0.0 — Padronização das trilhas sonoras:
//   - Rename: 'ranch' → 'ranch_summer' (TrackName, TRACKS, REMASTER_TRACKS, ranchTrackFor).
//     Verão agora segue o mesmo padrão das demais estações (autumn/winter/spring).
//   - Durações padronizadas: ranch=24s, boss=24s, title=24s, battle/tunnel/death=16s.
//     Helper `rep()` (repetir array N vezes) para estender melodias curtas; `.slice()` para
//     cortar arrays longos (elemental_boss chords 36→24s, death chords 24→16s).
//   - 4+ camadas em TODAS as tracks: criados chords + counterMelody para ranch sazonais que
//     tinham só 2 (melody + bass). Criados TITLE_COUNTER e DEATH_COUNTER (versões não-RM).
//   - 12 ranch tracks: 24s, 4 camadas ✅. 18 tracks total, todas padronizadas.
// v0.11.5.1 — super (lvl 15) agora tem cooldown compartilhado entre batalhas do mesmo
//   streak (igual skills Mestre lvl 25). Antes apenas Mestre persistia o cooldown — super
//   resetava a cada batalha, permitindo spam. Fix: condition estendida para levelReq === 25 || 15.
// v0.11.5.0 — BUG FIX: cooldown de skills Mestre (lvl 25) não era decrementado ao atacar.
//   Causa: decrementSkillCooldowns só decrementava skillCooldowns, não masterSkillCooldowns.
//   Ao iniciar nova batalha, masterSkillCooldowns restaurava o valor original (sem decremento),
//   ignorando os turnos passados com ataques básicos. Sintoma: atacar para matar o monstro não
//   reduzia o cooldown da skill Mestre na próxima batalha.
//   Fix: sincroniza masterSkillCooldowns com skillCooldowns a cada turno.
// v0.11.4.0 — BUG FIX crítico: arco-íris não era aplicado ao treinar se a chuva terminasse
//   no mesmo dia. Causa: applyDailyEffects (chamado após gs.day++) limpa rainbowBlessedStats
//   quando a chuva termina, ANTES do cálculo do bônus. Sintoma: jogador via +3 em vez de +5.
//   Fix: captura rainbowWasActive ANTES do dia passar, usa esse valor no cálculo do ganho.
// v0.11.3.3 — Loja: descrições limpas (removidas informações desnecessárias cortadas) +
//   ajustes de preço. Elixir Maior: "Restaura todo o HP" (era "...(custo proporcional ao HP
//   maximo)"). Banquete Real: "Alimento premium muito nutritivo" (era "...(20)...(1 por semana)"),
//   custo 100→250. Energia Instantanea: "Recupera 40 de energia" (era "...(1 por semana)"),
//   custo 60→100.
// v0.11.3.2 — Ajuste visual do cooldown de skills em combate: removida a escrita "turnos",
//   ícone fa-clock-rotate-left agora AO LADO do número (era acima), amarelo mais forte #ffc107
//   (era #f0c040), número maior 32px (era 28px), ícone 22px (era 16px).
// v0.11.3.1 — Cooldown de skills em combate reworkado: em vez da tag pequena [4t] ao lado
//   do nome, agora mostra número grande centralizado sobre o card (fontSize 28, fonte Cinzel,
//   amarelo #f0c040 com glow) + ícone fa-clock-rotate-left + label "turnos" (mesmo estilo do
//   menu de magias fora do combate). Overlay escurece o card (rgba 0.55) para destacar o número.
// v0.11.3.0 — Sol visível na chuva quando há arco-íris: física correta (arco-íris requer
//   sol atrás do observador + chuva à frente). Antes o sol sumia totalmente na chuva, deixando
//   o arco-íris sem fonte de luz visível. Agora: sol pálido (alpha 0.75, glow 12px) no canto
//   esquerdo (oposto ao arco-íris à direita), visível APENAS quando há arco-íris ativo. Sem
//   arco-íris: comportamento original (sol escondido pelas nuvens).
// v0.11.2.3 — Correções visuais do Arco-Íris (round 2):
//   - Arco-íris no céu: MOVIDO para após as colinas distantes (antes das árvores/grama/celeiro).
//     Antes estava no bloco de chuva (overlay final) — aparecia na frente de TUDO. Agora fica
//     ATRÁS de tudo no rancho, só visível acima da linha das colinas (natural).
//   - Tags do título (CHUVA/ARCO-ÍRIS): borda colorida (roxa #b388ff) em vez de branca
//     translúcida. Padding vertical aumentado (2px vs 0) e line-height 1.2 (vs 1) — texto não
//     mais espremido.
//   - Range "+5~6" do stat abençoado: SEM borda. Antes herdava rr-tag-rainbow (que tinha borda
//     branca). Criada classe rr-text-rainbow separada (apenas gradiente, sem borda) para o range.
//   - Separadas responsabilidades: rr-tag-rainbow (TAG, com borda roxa) vs rr-text-rainbow
//     (TEXTO do range, sem borda).
// v0.11.2.2 — Correções visuais do Arco-Íris:
//   - Arco-íris no céu: reposicionado/escalonado para extremidades tocarem o horizonte (antes
//     terminava "no meio do ar" sobre a fazenda). Centro deslocado para baixo do horizonte,
//     raio maior (0.42w vs 0.22w), deslocado para a direita (0.95w vs 0.72w).
//   - Tags do mini-painel de treino padronizadas: CHUVA/ARCO-ÍRIS/CAP agora seguem o MESMO
//     padrão da rr-cap-tag (9px, borda sempre presente, border-radius 3px, padding 0 4px).
//     Nova classe rr-tag-rainbow reaproveita rr-cap-tag + gradiente animado com borda branca.
//   - Status abençoado brilha arco-íris: o range "+5~6" do stat abençoado agora usa gradiente
//     arco-íris animado (igual à tag do título), em vez de cor roxa sólida.
//   - Removido emoji 🌈 ao lado da tag CAP do treino (redundante com o brilho do range).
// v0.11.0.0 — Rework do Arco-Íris: bônus agora é pre-rolado ao iniciar chuva (10% chance)
//   e seleciona 1-4 stats abençoados (OPÇÕES de qual stat treinar). O bônus (+2 base, era +1)
//   é VISÍVEL antes de treinar: tag [ARCO-ÍRIS] colorida no menu, range +5~6 nos stats abençoados,
//   emoji 🌈, cor roxa. CONSUMO: treinar QUALQUER stat abençoado aplica +2 e DESFAZ o arco-íris
//   inteiro (1x por chuva — os demais stats abençoados perdem o bônus). Arco-íris desenhado no
//   céu do rancho (arco duplo: primário 7 cores + secundário invertido sutil). Crítico reworkado:
//   bump vermelho (era dourado), 50% mais duradouro (1.425s vs 0.9s), fonte 22px (era 15px),
//   animação com pulso de scale. rr.rainbow reworked: aceita 'all'/'clear'/stat específico.
//   Migration: campo legacy rainbowUsed (boolean) → rainbowBlessedStats (string[]).
// v0.10.3.1 — Console: rr.rainbow() para testar a mecânica de arco-íris (bônus de +1 stat
//   em dias de chuva). Força o trigger ignorando a chance de 10% e o limite de 1x por ciclo.
//   Aceita stat opcional: rr.rainbow('attack'). Adicionados imports applyStatCap, isInApex,
//   TRAINS ao RunaRancher.tsx.
// v0.10.3.0 — Anti-dessincronização de save: criados helpers centralizados
//   `preloadSaveFields` (restauração) e `serializeSaveData` (serialização) em saveManager.ts.
//   Agora TODOS os 4 caminhos de save (doSave, autoSave, exportSave, onSaveOnline) usam o
//   MESMO helper — nenhum campo pode mais ser esquecido. Fix crítico: onSaveOnline (botão
//   "Salvar Online" manual) estava omitindo ~12 campos (goldSeedPlantDay, weather,
//   elixirPerMonster, completedElementalRoutes, seenAchievements, etc.) — ao salvar online
//   manualmente, esses dados eram PERDIDOS da nuvem. downloadOnlineSave (pré-carga após
//   login) também omitia os mesmos campos, causando estado parcial ao recarregar.
// v0.10.2.0 — Anti-abuso da Loja: persistência completa de elixirPerMonster/tonicWeek/
//   lastFeastWeek/seenAchievements no autoSave + exportSave + downloadOnlineSave (fix crítico:
//   elixirs permanentes podiam ser re-comprados após load). Banquete Real semanal (1/sem) +
//   energia 30→20. Elixir Maior custo dinâmico (50 + maxHp*0.5). Energia Instantânea 25→60
//   (recurso raro). seenAchievements agora persiste em TODOS os caminhos de save.
// v0.10.1.1 — Estrelas per-player (constelações únicas por conta, task 0809-22) +
//   rework de árvores (stale closure fix, treeCount 5-9, yPct 0.60-0.80, task 0809-21) +
//   fix dupla scrollbar no modal de Conquistas (task 0809-24, MAJOR_FIX) +
//   fix comment JSDoc quebrado (task 0809-23, MINOR_FIX).
//   Cronologia: 21→MAJOR_FIX, 22→FEATURE(reset), 23→MINOR_FIX, 24→MAJOR_FIX.
// v0.9.6.0 — Reforestation (árvores rework, boss music, elemental boss track fix)
// v0.20.0 — Restore do backup (sistema completo de inventário/equipamento/catalyst/crit/dodge/autobattle)
// v0.21.0 — Mapa-Mundi: ilha, 10 biomas, estradas curvas, árvores miniatura, portais elementais
// v0.22.0 — Cidade: prédios 3D (L-shape), calçamento unificado, decoração sazonal
// v0.23.0 — Zoom/drag do mapa (clamp assimétrico, reset que centraliza, hit-test pós-zoom)
// v0.24.0 — Eventos sazonais + festas, biomas com features próprias (vulcões, geleiras, trigo)
// v0.25.0 — Rotas básicas semanais (2-3 por tier, mesma dificuldade), viés de elemento por bioma
// v0.26.0 — Marcadores de rota diferenciados (bola clara + triângulos rotativos por dificuldade)
// v0.27.0 — Restauração: botão Itens na batalha, drops de materiais/itens/catalyst, useBattleItem
// v0.28.0 — Auto-battle: painel via portal (pausa fora da batalha, não fecha), pinch-to-zoom mobile
// v0.29.0 — Touch handlers nativos (drag + pinch + tap), clampPan mobile corrigido
// v0.30.0 — Revisão de textos da loja, auditoria de erros TS (34 corrigidos), cleanup de artefatos
// v0.33.0 — Modal tutorial do mapa (primeira vez), bump de versão após restore v0.20
// v0.33.1 — Botão resetar zoom movido para lado do "−" (evita oscilação ao clicar rápido)
// v0.33.2 — Fix: rotas no oceano (clamp conservador 0.78*baseR), fix oscilação (Fisher-Yates shuffle)
// v0.33.3 — Fix: seed estável (não flipa entre frames se gs.monster oscila)
// v0.33.4 — Fix: modais com desfoque + escurecimento suave (backdrop-filter blur, glassmorphism)
// v0.33.5 — Fix: biomas 100% dentro da ilha (grade compactada 0.225-0.775, patchR 0.06, variação 0.75-1.10)
// v0.33.6 — Fix: ilha maior (0.32→0.40) + patchR maior (0.06→0.075) = biomas mais visíveis, 7.7% margem
// v0.33.7 — Fix: canvas retangular (840×520), ilha 90% visível, mini-ilhas elípticas, biomas radiais
// v0.33.8 — Fix: montanhas excluem locais (zonas de 50px), bordas auto visíveis, zoom 400%, rotas 1-3 por tier
// v0.34.0 — Sistema da Guilda (ranks, missões, tokens, receitas, balcão)
// v0.35.0 — Sistema do Coliseu (torneios, bracket, calendário, amistosos)
// v0.36.0 — Custo de inscrição + Torneio dos Campeões + Convite de Campeão
// v0.37.0 — Módulo pixelEffects (engine + 8 efeitos + API global + toggle nas configs)
// v0.38.0 — Refino do coliseu: tiers, custos, matchmaking, arquetipos, ranks, formas exclusivas
// v0.38.1 — Formas exclusivas raras + celeiro 3D + arvores em camadas + mapa (montanhas 2x, arvores 1.5x)
// v0.38.2 — Fix balanceamento coliseu: formula de stats respeita orçamento de statPoints
// v0.38.3 — Arquétipos ponderados (balanced 50%, extremos 7%)
// v0.39.0 — Coliseu v0.39: oponentes limitados por categoria, arena dedicada, energia, bebida energetica, recompensas pendentes, tag pulsante centralizada, calendario 25 dias, conquistas PvP, tutorial do coliseu
// v0.40.0 — PvP multiplayer (amistosos online via API + Prisma, batalha por turnos intercalados, polling 2.5s, timeout 5min)
// v0.40.1 — Rancho: arvores 60% maiores, celeiro 40% maior, semente dourada movida para esquerda + 50% maior
// v0.40.2 — Copa das arvores estilo carvalho (path organico com bumps)
// v0.40.3 — Copa das arvores estilo puff balls (tufos sobrepostos, 2D game art)
// v0.40.4 — Tronco natural: bordas irregulares, raizes, gradiente, sulcos, galhos
// v0.40.5 — Fix tronco: raizes como flare triangular (sem bolas), sulcos clampados, galhos curtos
// v0.40.6 — PvP: fix polling em waiting, lobby de sessões abertas, nome do rancheiro na batalha, UI simplificada
// v0.40.7 — Mapa: montanhas 1.5x (meio termo), biomas peso 5x, arvores em camadas horizontais, itens com nome no coliseu, fix calendario emoji, amistoso mostra rank/pontos/nivel
// v0.40.8 — Arvores: 2-5 camadas com offset horizontal + galhos expostos; Calendario: ano, fix inscricao >14 dias, borda verde; Amistoso: modal confirmacao com dados inimigo + aviso rank; Tabela classificacao V/X; Torneios de festivais; Export CSVs
// v0.41.10 — Masmorra: chance de descoberta 10% (era 5%) + evento independente (pode achar rastro E outro evento); Fix geracao falhada (boss morto/1 sala) com validacao min 5 salas + entrance!=boss; Fix exception InventoryModal (inventory undefined); rr.heal/fullheal funcionam em combate; Efeitos pixel so durante battle/coliseu; Colapso da masmorra ao derrotar boss; Armadilhas (dano/energia/debuff); Pedestal com favor do deus esquecido (60%→30% nada); Buscas nao-inifinitas
// v0.41 — Masmorras/Derrelitos/Cavernas: nova mecanica roguelike no mapa. Descoberta via evento de streak de combate (5%, min 3 vitorias). Labirinto BSP de 10-20 salas interconectadas por corredores. Salas: monstro/tesouro/vazio/boss/oculta. Nivel ?? ate primeiro combate (playerLevel ±2). Validade 30 dias. Buscar (energia) revela salas ocultas + loot. Sair repovoa salas. Reliquias da guilda em salas ocultas → entregam PR + tickets na guilda.
// v0.42 — Masmorra: armadilhas OCULTAS (sala parece vazia; tipo nunca revelado) — Busca identifica armadilha adjacente (marcador laranja, +15% preparado); disparo abre modal por stats: Escapar (VEL) / Defender (DEF, amortece 30%) / Desarmar (MAG, desativa + componentes, erro ×1.2); salas VISTAS mas nao visitadas permanecem no mapa (tom escuro); UI da masmorra 100% pixel art (dungeonArt.ts — estilo rancho/cidade, tochas, baús, caveiras, marcador do jogador). PvP: sessao unificada no RunaRancher (retomada pos-refresh via /api/pvp/active, lobby so <30min, aposta aplicada 1x SEMPRE — bug da aposta nunca aplicada corrigido, polling 2.5s)
// v0.43 — Masmorra (lapidacao da interface): kit pixel art no globals.css (.rr-pix — paineis de pedra com cantos em escadinha, borda via inset shadow); header em painel pixel; card do monstro NOME/HP/ENERGIA com retrato pixel animado + condicoes ativas (maldicao de armadilha aparece no card, some ao sair); log de exploracao em pergaminho (ultimas 4 buscas); botoes pixel; modais unificados DgModal; vagalumes/brasas + estalactites/pedras no vazio; hint de Defender corrigido (sucesso evita maldicao); FIX PvP: botao "Entrar por ID" quebrado (onClick passava o MouseEvent como codigo — preview explodia em toUpperCase); Enter no campo ID tambem conecta; log de erro real no catch do preview; NeonDB restaurado no .env + daemon start_dev.py recriado (exporta DATABASE_URL Neon no ambiente do dev server)
// v0.44 — Armadilhas hardcore: DEFENDER deixa de ser rolagem — sempre ocorre, reduz à METADE (50%) o dano à vida e à energia, e NUNCA nega maldições (efeitos nocivos entram integralmente). Removidos TODOS os hints da dungeon (tooltip de botões, % de chance, stats VEL/DEF/MAG, "+15% preparado", textos explicativos de sala/armadilha/bloqueio) — espírito oldschool: o jogador aprende testando. Escapar/Desarmar continuam rolagens ocultas.
// v0.44.1 — Masmorra: molduras CONTÍNUAS e sólidas com cantos arredondados suaves (padrão dos demais modais — loja/coliseu), sem clip-path: fim dos cantos vazados/recortes/pontinhos nas bordas; painel EXPLORAÇÃO sempre presente com altura fixa (primeira busca não empurra a janela para baixo; log com max-height + scroll).
// v0.44.2 — Coliseu com portões: botão "Coliseu" do mapa só habilitado com evento/combate/torneio/inscrição aberta/recompensa pendente (isColiseumOpen); botão LUTAR do bracket com fundo vermelho-escuro + texto branco (legibilidade — era gradiente laranja/vermelho com texto dourado). Dungeon: retrato do monstro maior (88px, escala 0.62) e melhor enquadrado; barras HP/ENERGIA/FELICIDADE abaixo do nome, rótulo de largura fixa — todas com o MESMO comprimento; barras levemente mais curtas que o painel (92%).
// v0.44.3 — Dungeon: barras do card do monstro agora usam o MESMO padrão do rancho (classes rr-stat-bar/rr-stat-fill reaproveitadas — zero retrabalho); chance de descoberta da masmorra 15% (era 10%); CRIADO dungeonConfig.ts — TODAS as probabilidades/custos/ajustes da masmorra num único arquivo editável (descoberta, busca, armadilhas, loops, relíquia, pedestal, repovoamento), sem precisar tocar na lógica.
// v0.44.4 — Dungeon UI: log de EXPLORAÇÃO movido para BAIXO da janela do mapa; mapa JUSTIFICADO PARA CIMA (não centralizado). Mapa: botão Coliseu SEMPRE disponível. Coliseu: "Entrar no Torneio" só em dias com torneio; NÃO inscrito pode ACOMPANHAR o torneio do dia (SpectateTournamentModal — chave completa + classificação V/X, gerada entre NPCs, determinística, nada gravado no save). PvP (Bloco A — overhaul do lifecycle): GC de sessões em create/join/active/lobby (src/lib/pvpGc.ts — waiting>30min deletada, active>2h abandonada, duplicatas removidas: cada jogador no máx UMA sessão viva) — fim do lixo que quebrava a localização de sessão; polling de UMA chain (pollState autoagenda; fim das chains concorrentes que faziam o estado OSCILAR entre a batalha atual e a anterior); PvpBattleSync com callbacks em refs (fim do remount-por-render); startPvpBattle 1x/sessão (guard compartilhado); fim da batalha = endBattle COMPLETO (limpa gs.battle/heartbeat/vignette) e o coliseu agora toca a trilha calma (MÚSICA DE COMBATE NÃO CONTINUA MAIS após o duelo). Dungeon FIX CRÍTICO (reproduzido com os dados do Holetz89, dia 1680): MST de Prim com grafo nearest-neighbor desconexo deixava até 13,6% das dungeons com a ENTRADA ISOLADA — jogador via 'só uma sala' e o boss ficava inalcançável; agora o Prim usa fallback de grafo completo (0 casos em 20.000 gerações).
// v0.44.5 — Fusão: CATALISADORES ATIVADOS (v0.16.5 estava implementado mas NUNCA ligado — fuseMonsters nunca recebia o item): o catalisador vinculado a um dos pais agora FORÇA a forma exclusiva do par e é CONSUMIDO ao catalizar (fusionConfig.ts — FUSION_CATALYST_CONSUMED); amuleto dos pais volta ao inventário (antes se PERDIA na fusão). PARES CATALYST-ONLY (design original restaurado): os 7 pares com catalisador (Inferno, Tempestade, Eclipse, Prisma, Cripta, Lama Viva, Chama Sombria) NÃO saem mais por sorte — apenas via item; só lux+ventus (Aurora) continua sorteável (12%). AMULETO DA SORTE ligado à fusão: +10% absolutos na chance por sorte (12→22%), interação OCULTA sem hints, não consumido. FURO DA PROGRESSÃO FECHADO p/ todas as formas: nova flag isExclusiveFusion persistida — arte/nome/skills exclusivos só em fusões exclusivas REAIS; F3+F3 de par exclusivo gera híbrido comum (antes TODO form=2 de par exclusivo "parecia" exclusivo — por isso 20 loads seguidos davam exclusiva); saves antigos (flag indefinida) preservam a aparência. POPUP COMEMORATIVO DE LENDÁRIO: toda invocação/fusão lendária dispara "UMA LENDA DESPERTA!" (mesma fila/visual do popup do Cromático, coroa dourada + partículas, não é conquista — dispara sempre). FIX MOBILE: botão de nome aleatório saía FORA do modal de fusão em telas estreitas (flex min-width:auto — agora min-w-0 + flex-wrap). Debug: rr.fusionkit() monta kit de teste de fusão no CRYO.
// v0.44.6 — Fusão (regras CORRIGIDAS conforme design original): a chance de exclusiva por SORTE (12%/22% com Amuleto da Sorte) vale para TODOS os 8 pares conhecidos MESMO SEM catalisador (v0.44.5 havia desligado a sorte dos 7 pares com catalisador — só Aurora era sorteável); o CATALISADOR GARANTE 100% a exclusiva do par dele (deixa de ser gate vira garantia). NOVOS PARES CATALYST-ONLY (as "formas que não existiam"): CHAMA CELESTE (ignis+lux — nome distinto: 'Fenix' já é a forma 1 pura de ignis) e MIRAGEM (terra+ventus) — combinações inéditas IMPOSSÍVEIS por sorte (0%), só nascem com os novos catalisadores PENA CELESTE e OLHO DO DESERTO (drops: boss de masmorra 15%, RAID elemental 10% — cada elemento sorteia entre os catalisadores que o envolvem, tesouro 2%, PREY Veterano+). Arte canvas original p/ as duas formas (ave radiante de asas flamejantes + halo de luz; espectro de dunas com imagem dupla tremida) + skills exclusivas próprias. FIX MOBILE: header do Coliseu, do detalhe de torneio e do modo espectador empurravam o botão FECHAR/X para fora da tela em celulares (flex sem min-w-0 — texto longo empurrava; agora truncado + botão shrink-0 sempre visível).
// v0.44.7 — PVP (fix deadlock da v0.44.4): o guard pvpBattleStartedRef era setado pelo efeito [pvp.session] ANTES do efeito [pvpSessionCode] rodar — startPvpBattle NUNCA era chamado (o "caminho legado" onStartPvpBattle era código morto) → o combate não iniciava para host nem entrante, a interface do amistoso SUMIA (painel retornava null quando active), não dava para cancelar/juntar e só restava esperar o timeout; agora o efeito [pvpSessionCode] é o ÚNICO dono do guard, o FriendlyPanel NUNCA mais some (card "batalha em andamento" + Desistir), o botão Fechar do resultado FUNCIONA após timeout (cancelSession limpa a UI quando a sessão já morreu), PvpBattleSync re-tenta quando nasce antes do gs.battle (efeito de filho roda antes do do pai) e o polling tem chain única (kickPolling). COLISEU (balanceamento): oponentes escalam pelo MONSTRO DO JOGADOR — antes statPoints era sorteado no range INTEIRO do tier cap (diamante = 501..99999!), um Nv.15 (~120 pts) encarava GARRICK Nv.30 com 149k de HP e dano 18.956; agora o orçamento-alvo é banda relativa ao jogador (regional 75-100%, festival 85-110%, grand 90-120%, ascensão 95-125%, campeão 100-130% × pontos do monstro inscrito), nível ±2 do jogador, teto de categoria mantido (diamante domina regional como antes). PREMIAÇÃO SÓ PÓDIO: prêmios apenas 1º/2º/3º; "prêmio de participação" REMOVIDO; fix das tabelas mortas de Ascensão/Campeão (o else cobria os 3 tipos e retornava sempre a tabela do Grand). DISPUTA DE 3º LUGAR: round 3 da chave com os DOIS perdedores das semis — quem perde a semi joga a bronze (HP = valor ANTES da semi; oponente AI entra com HP remanescente pós-quartas), vencedor 3º (pódio), perdedor 4º (nada); chave/classificação/árvore mostram a coluna 3º. INVENTÁRIO: botão Equipar/Trocar abre já FILTRADO em equipáveis (equipamentos ou catalisadores — nunca mais consumíveis listados); moedas da guilda visíveis no inventário com descrição (TK diamante roxo, PR estrela branca, EP pata verde). BOTÕES DE COMPRA PADRONIZADOS (ref: loja da cidade): moeda != ouro muda a COR BASE respeitando luminância — guilda (ouro/tokens/receitas/fragmentos) e inscrições do coliseu (ouro/tokens/convite). GUILDA: "Faltam XX Pontos de Rank para o próximo rank" (por extenso); moedas unificadas em todo o código (PR estrela branca, TK diamante roxo, EP pata verde — header usava fa-coins dourado p/ tokens!); "tickets"→"tokens"; descritivo confuso de EP removido da guilda (agora vive no inventário); quadro de missões no celular com botões DENTRO da área da missão (min-w-0 + flexShrink-0 + padding compacto).
// v0.44.8 — Feedback do jogador (1ª leva): INVENTÁRIO — fim dos chips de moedas no header; PR (Pontos de Rank) NÃO é moeda e sai do inventário (só na Insígnia da guilda); TK vira MATERIAL consultável ("Tokens da Guilda", gem roxa, invendável) e EP redescrita ("Essência de Presa (EP): ..."). GUILDA — ícones de recompensa padronizados (EXP = raio azul fa-bolt #5dade2, PR = estrela branca fa-star, TK = gem roxa — fa-star-of-life abolido); card de missão reestruturado: título em cima, descrição/recompensas na LARGURA TOTAL e botão Aceitar como linha inteira embaixo (fim da coluna direita); cooldown mostra "Disponível em Xd"; header de Fragmentos Elementais com gem ROXA (era azul). COLISEU — barra "Seu monstro" fixa ACIMA das abas (sempre visível; sem monstro avisa); aba Torneios Inscritos com empty-state em card; TODOS os displays de recompensa com ícones das moedas (moedas/TK/PR + PR incluído onde faltava); legenda "PR = Pontos de Rank"; FIX crash pré-existente: monsterName indefinido no VictoryOverlay do torneio. MAPA — quadro da MASMORRA quando ativa (nome/nível/salas/colapso) na tela do mapa E na listagem "Escolha sua Rota" (seção Masmorra Descoberta; clica e entra). 
// v0.44.9 — Coliseu (feedback): FIM do formato de 6 participantes — Regional e os 3 festivais (Flores, Noite Eterna, Abóboras) passam a 8 participantes REAIS; todos os torneios agora têm chave limpa quartas(4)→semis(2)→final + disputa de 3º, SEM byes fantasma (o mecanismo de bye permanece apenas como legado para saves antigos com bracket de 6 em andamento); modo espectador gera N = def.participants NPCs (antes hardcoded 8, inconsistente com defs de 6); descrições atualizadas (fim de "4-6"/"6-8 participantes").
// v0.45.0 — Coliseu (feedback): TORNEIO DE ASCENSÃO COM 16 PARTICIPANTES — o torneio de subida de categoria ganha a chave grande: oitavas(8)→quartas(4)→semis(2)→final + disputa de 3º (16 = 2^4 encaixa perfeito na eliminação direta, sem byes; o campeão luta 4 partidas, 1 a mais que a chave de 8). TODA a lógica de rodadas virou DINÂMICA (helpers getTitleRoundCount/getBracketSize/getRoundName/getRoundFullName/getRoundLetter em coliseum.ts): buildBracket/advanceWinners/setupBronzeMatch/resolvePlayerMatch/simulateRestOfTournament/espectador derivam semi/final/bronze do tamanho da chave (saves legados de 6/8 continuam idênticos); UI da chave (colunas Oitavas→3º, gaps de árvore, classificação com colunas O/Q/S/F/3º, campeão, placar) 100% dinâmica. Colocações corretas por tamanho: eliminado nas oitavas = 9º-16º (9), quartas = 5º-8º (5). FUGIR É W.O.: fugir da arena no meio de uma partida de torneio resolve o match como DERROTA por walkover (sem retry — antes a fuga não resolvia nada e o jogador podia refazer a partida!); mesmas regras de derrota (semi → cai para a bronze; final → vice; rodada inicial → eliminado), monstro volta com metade do HP restante; Desistir do torneio = W.O. geral (colocação = último da chave). Debug: rr.tournament('ascension') força a chave de 16.
// v0.46.0 — Revisão de código (3 mudanças aprovadas): (1) FIM DO FORMATO DE 6 PARTICIPANTES — o legado foi REMOVIDO do código: makeByeParticipant/isBye/bye-padding do buildBracket/tratamento de bye na simulação e na bronze/fallback de buildParticipantsList deletados; brackets agora são SEMPRE potência de 2 (8/16) com participantes reais; MIGRAÇÃO de save anula activeTournament legado (count nao-potência-de-2, sem lista de participantes pre-v0.35.5 ou qualquer isBye — console.warn avisa; sem reembolso, hardcore). (2) FIM DA APOSTA nos amistosos: coluna `wager` dropada do PvpBattle (Prisma/Neon), campos removidos de TODAS as rotas (create/lobby/join/preview/state/active) e do resolveWager (era no-op morto); UI: stepper de aposta, exibicao no lobby/preview/resultado e checks de ouro removidos; nenhuma transferencia de ouro em vitoria/derrota. (3) RECORDE PvP POR MONSTRO: novo campos Monster.pvpWins/pvpLosses (migrateMonster default 0) — quem LUTA carrega o proprio recorde; painel do amistoso mostra "Recorde de {monstro}" (Vitorias/Derrotas); friendlyStats GLOBAL do coliseu removido (type/initial state/getColiseumStats); CONQUISTAS PvP LIGADAS: pvp_first_win/pvp_10_wins/pvp_50_wins eram dead code (declaradas, nunca verificadas — travava "Dominando o Jogo") e agora leem o recorde do monstro ativo.
export const GAME_VERSION = 'v0.46.0';

export const EL: Record<ElementKey, ElementInfo> = {
  ignis: { name: 'Ignis', icon: 'fa-fire', color: '#FF4500', color2: '#FF8C00', color3: '#FFA500' },
  terra: { name: 'Terra', icon: 'fa-mountain', color: '#8B6914', color2: '#6B8E23', color3: '#556B2F' },
  aqua: { name: 'Aqua', icon: 'fa-water', color: '#008B8B', color2: '#20B2AA', color3: '#48D1CC' },
  ventus: { name: 'Ventus', icon: 'fa-wind', color: '#8899AA', color2: '#AABBCC', color3: '#DDEEFF' },
  umbra: { name: 'Umbra', icon: 'fa-moon', color: '#6B3A7D', color2: '#8B4DA0', color3: '#4A2060' },
  lux: { name: 'Lux', icon: 'fa-sun', color: '#DAA520', color2: '#FFD700', color3: '#FFF8DC' },
};

// Nomes de formas — 4 formas por elemento base (3ª = lendária exclusiva)
export const FN: Record<ElementKey, [string, string, string, string]> = {
  ignis: ['Chama', 'Fenix', 'Inferno', 'Fenix Imperial'],
  terra: ['Cristal', 'Golem', 'Monolito', 'Colosso de Cristal'],
  aqua: ['Blob', 'Serpente', 'Abismo', 'Kraken Abissal'],
  ventus: ['Brisa', 'Vortice', 'Furacao', 'Tufao Celestial'],
  umbra: ['Espinho', 'Espectro', 'Pesadelo', 'Devorador de Almas'],
  lux: ['Orbe', 'Estrela', 'Constelacao', 'Seraph Solar'],
};

// Pares exclusivos (fusão de opostos gera forma exclusiva form=2)
// Cada elemento "oposto principal" (Umbra e Lux) tem 3 pares exclusivos
// v0.44.6: Chama Celeste (ignis+lux) e Miragem (terra+ventus) são CATALYST-ONLY —
// novos pares que NÃO saem por sorte, apenas com o catalisador deles.
export const EXCL_PAIRS: Record<string, boolean> = {
  'ignis+umbra': true,
  'terra+aqua': true,
  'ignis+ventus': true,
  'lux+umbra': true,
  'aqua+ventus': true,
  'terra+umbra': true,
  'lux+ventus': true,
  'aqua+lux': true, // Luz + Água = refração (Prisma)
  'ignis+lux': true, // v0.44.6 CATALYST-ONLY: Chama Celeste (só com Pena Celeste)
  'terra+ventus': true, // v0.44.6 CATALYST-ONLY: Miragem (só com Olho do Deserto)
};

export const EXCL_NAMES: Record<string, string> = {
  ignis_umbra: 'Chama Sombria',
  terra_aqua: 'Lama Viva',
  ignis_ventus: 'Inferno',
  lux_umbra: 'Eclipse',
  aqua_ventus: 'Tempestade',
  terra_umbra: 'Cripta',
  lux_ventus: 'Aurora',
  aqua_lux: 'Prisma', // Luz refratada na água
  ignis_lux: 'Chama Celeste', // v0.44.6 CATALYST-ONLY (ave radiante — não usa 'Fenix': nome já existe na forma 1 pura de ignis)
  terra_ventus: 'Miragem', // v0.44.6 CATALYST-ONLY (dunas fantasma no vento)
};

export interface FoodPref {
  hp?: number;
  stat?: 'attack' | 'defense' | 'speed' | 'magic';
  bonus?: number;
  happy?: number;
}

// FOOD_PREFS: índices alinhados com FOODS (0=Maca, 1=Carne, 2=Peixe, 3=Erva, 4=Cogumelo, 5=Bolo)
// Comida favorita dá: 2x o stat base da comida + 5 felicidade extra (implementado em feedMonster).
export const FOOD_PREFS: Record<ElementKey, Record<number, FoodPref>> = {
  ignis: { 0: { hp: 8 }, 1: { stat: 'attack', bonus: 2 }, 5: { happy: 10 } },
  terra: { 0: { hp: 10 }, 1: { stat: 'defense', bonus: 2 }, 3: { hp: 8 }, 4: { stat: 'defense', bonus: 2 } },
  aqua: { 2: { stat: 'speed', bonus: 2 }, 3: { stat: 'magic', bonus: 2 } },
  ventus: { 2: { stat: 'speed', bonus: 2 }, 5: { happy: 10 } },
  umbra: { 3: { stat: 'magic', bonus: 2 }, 5: { happy: 15 }, 4: { stat: 'defense', bonus: 2 } },
  lux: { 0: { hp: 12 }, 3: { stat: 'magic', bonus: 2 }, 5: { happy: 8 } },
};

export interface FoodDef {
  name: string;
  icon: string;
  cost: number;
  hunger: number;
  hp: number;
  hpPct?: number; // porcentagem do HP máximo (ex: 0.05 = 5%) — usado por Erva
  stat: 'attack' | 'defense' | 'speed' | 'magic' | null;
  sv: number;
  happy: number;
}

export const FOODS: FoodDef[] = [
  // 8 alimentos conforme spec (seção 2). Comida sem stat (Ração, Maçã, Bolo, Suplemento)
  // NÃO conta no limite de 2 feeds com stat por dia.
  { name: 'Racao', icon: 'fa-bowl-food', cost: 3, hunger: 25, hp: 0, stat: null, sv: 0, happy: 0 },
  { name: 'Maca', icon: 'fa-apple-whole', cost: 5, hunger: 20, hp: 5, stat: null, sv: 0, happy: 1 },
  { name: 'Carne', icon: 'fa-drumstick-bite', cost: 12, hunger: 30, hp: 0, stat: 'attack', sv: 1, happy: 2 },
  { name: 'Peixe', icon: 'fa-fish', cost: 10, hunger: 25, hp: 0, stat: 'speed', sv: 1, happy: 2 },
  { name: 'Erva', icon: 'fa-leaf', cost: 8, hunger: 15, hp: 0, hpPct: 0.05, stat: 'magic', sv: 1, happy: 0 },
  { name: 'Cogumelo', icon: 'fa-cookie', cost: 9, hunger: 20, hp: 0, stat: 'defense', sv: 1, happy: 1 },
  { name: 'Bolo', icon: 'fa-cake-candles', cost: 15, hunger: 10, hp: 0, stat: null, sv: 0, happy: 25 },
  { name: 'Suplemento', icon: 'fa-flask', cost: 7, hunger: 5, hp: 0, stat: null, sv: 0, happy: 0 },
];
// OBS: Suplemento restaura +10 energia — aplicado em feedMonster via nome (sem campo na interface).
export const SUPPLEMENT_ENERGY = 10;

export interface TrainDef {
  name: string;
  icon: string;
  stat: 'attack' | 'defense' | 'speed' | 'magic';
  gain: number;
  cost: number;
  enCost: number;
}

export const TRAINS: TrainDef[] = [
  { name: 'Forca', icon: 'fa-hand-fist', stat: 'attack', gain: 3, cost: 10, enCost: 20 },
  { name: 'Resistencia', icon: 'fa-shield-halved', stat: 'defense', gain: 3, cost: 10, enCost: 20 },
  { name: 'Agilidade', icon: 'fa-bolt', stat: 'speed', gain: 3, cost: 10, enCost: 20 },
  { name: 'Arcano', icon: 'fa-wand-sparkles', stat: 'magic', gain: 3, cost: 10, enCost: 20 },
];

export const EM: Record<ElementKey, string> = {
  ignis: 'volcanic',
  terra: 'desert',
  aqua: 'ocean',
  ventus: 'sky',
  umbra: 'dark',
  lux: 'meadow',
};

export const FUS_NAMES: Record<string, string> = {
  'aqua+ignis': 'Vapor',
  'aqua+lux': 'Arco-Iris',
  'aqua+terra': 'Lama',
  'aqua+umbra': 'Abismo',
  // v0.44.5: pares exclusivos têm nome PRÓPRIO de híbrido comum (parente menor).
  // Antes espelhavam EXCL_NAMES — um híbrido comum de forma 2 (progressão)
  // exibia o MESMO nome da exclusiva, confundindo o jogador. A exclusiva de
  // verdade continua com EXCL_NAMES (Chama Sombria, Inferno, Eclipse,
  // Tempestade, Cripta, Aurora, Prisma, Lama Viva).
  'aqua+ventus': 'Neblina',
  'ignis+lux': 'Solar',
  'ignis+terra': 'Magma',
  'ignis+umbra': 'Bruma',
  'ignis+ventus': 'Fumaca',
  'lux+terra': 'Cristal',
  'lux+umbra': 'Crepusculo',
  'lux+ventus': 'Zefiro',
  'terra+umbra': 'Barro Negro',
  'terra+ventus': 'Areia',
  'umbra+ventus': 'Vazio',
};

export const STAT_LABELS: Record<string, string> = {
  maxHp: 'HP',
  attack: 'ATK',
  defense: 'DEF',
  speed: 'SPD',
  magic: 'MAG',
};

export const ELEMENT_LIST: ElementKey[] = ['ignis', 'terra', 'aqua', 'ventus', 'umbra', 'lux'];

export function formatGold(n: number): string {
  return Math.floor(n).toLocaleString('pt-BR');
}
