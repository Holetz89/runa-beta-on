# HANDOFF — Runa Rancher

Documento de transferência de contexto do projeto. Cobertura: regras de jogo, arquitetura, decisões tomadas, bugs conhecidos e pendências. Escrito em 24/12/2026, refletindo o estado do branch `main` até o commit `7411614` (FIX 0.3 — Fase 0 da música adaptativa).

- **Jogo**: Runa Rancher — RPG de criação de monstros, oldschool/hardcore, pixel-art em Canvas 2D, UI 100% em português (sem emojis; ícones Font Awesome).
- **Stack**: Next.js 16 (App Router, Turbopack) · React 19 · TypeScript 5 · Tailwind CSS 4 + shadcn/ui · Canvas 2D · Prisma 6 + PostgreSQL (Neon, banco `runaranch`) · Tone.js + Web Audio API · bun.
- **Publicação**: Vercel (`runa-rancher.vercel.app`). Guia completo em `DEPLOY.md`.
- **Versões**: `SAVE_VERSION = 2` (`data.ts:3`); `GAME_VERSION = 'v0.46.0'` (`data.ts:230`). Atenção: o release v0.46.1 não bumpou a constante — ver Pendências 7.4.

---

## 1. Como rodar (AMBIENTE — LEIA ANTES DE QUALQUER COISA)

O desenvolvimento acontece num sandbox com regras próprias. Ignorar esta seção custa horas.

1. **NUNCA `bun run dev` direto.** O sandbox reseta o `.env` diariamente para SQLite (o banco real é Neon Postgres). Se o banco falhar (erros de Prisma/datasource no `dev.log`):
   ```
   pkill -f "next dev"
   python3 start_dev.py     # injeta a DATABASE_URL do Neon e sobe o dev server
   ```
   Aguardar ~25 s antes de qualquer QA/E2E.
2. **`bun run build` é PROIBIDO neste sandbox.** O dev server precisa ficar de pé; o build derruba/mata a sessão. Verificação de tipo/regressão = `bun run lint` + scripts QA + `bun test` + browser.
3. **Cache do Turbopack pode corromper** se o `pkill` pegar o `.next` em plena escrita (sintoma: erro de `next/font/google` "queries have exactly one entry"). Remédio: `rm -rf .next` e subir de novo com `start_dev.py`.
4. Porta única exposta: **3000** (via gateway Caddy). Serviços auxiliares, se algum dia necessários, vão em `mini-services/` com porta própria e a query `?XTransformPort={porta}` nas URLs — o jogo hoje não usa nenhum (PvP é HTTP com polling).
5. `dev.log` na raiz é o log do dev server — ler o **tail** (o arquivo cresce). É a primeira fonte ao diagnosticar 500/hydration/erro runtime.
6. QA no browser usa o **agent-browser** (open/click/snapshot/eval/console/errors). O usuário vê o jogo pelo painel de preview; a única rota visível é `/` (`src/app/page.tsx`).

---

## 2. Arquitetura

### 2.1 Mapa do código

Tudo do jogo vive em `src/components/game/`. A UI shadcn (`src/components/ui/`) existe, mas o jogo usa componentes próprios pixel-art; shadcn aparece pouco (toasts etc.).

| Camada | Arquivos | Papel |
|---|---|---|
| Orquestrador | `RunaRancher.tsx` (~6k linhas) | Estado `GameState`, ciclo de dias, screens, modais, settings, console debug, música ambiente, tutorial |
| Telas | `screens/` — `TitleScreen`, `RanchScreen`, `MapScreen`, `CityScreen`, `SummonScreen`, `ColiseumScreen`, `DungeonScreen`, `BattleScreen`, `FusionScreen` | Uma por tela do jogo; recebem `gs` + callbacks |
| Hooks | `hooks/` — `useSaveSystem`, `useRuneSystem`, `useMonsterActions`, `useBattle`, `useFusion`, `usePvpBattle` | Ações complexas extraídas do orquestrador |
| Regra (lógica) | `gameLogic.ts` (treino, idade, stats, caps, buffs), `coliseumLogic.ts` (inscrições, chaves, partidas, resgates), `guildLogic.ts`, `dungeonLogic.ts` | Funções puras sobre `GameState` |
| Dados | `data.ts` (constantes, elementos, comidas), `musicData.ts` (tracks), `itemsData.ts`, `skills.ts`, `pvpSkillDefs.ts`, `fusionConfig.ts`, `guild.ts`, `quests.ts`, `achievements.ts`, `seasonalEvents.ts`, `events.ts`, `calendar.ts`, `battleRoutes.ts`, `combatBiomes.ts`, `shop.ts`, `dungeonConfig.ts`, `names.ts`, `rarity.ts`, `elementTypes.ts`, `coliseum.ts` (defs + tiers + oponentes) | Constantes + tabelas; **módulos de dados puros não importam Tone.js** (requisito p/ `bun test`) |
| Persistência | `saveManager.ts` (slots + XOR), `settings.ts` (localStorage `runa_rancher_settings`), `csvExport.ts`, `playtestLog.ts` | Save local e settings |
| Música/SFX | `music.ts` (gatekeeper), `musicEngineA.ts` (Tone.js), `musicEngineC.ts` (Web Audio puro), `sound.ts`, `VolumePanel.tsx` | Ver 2.4 |
| Render | `monsterDraw.ts`, `monsterSize.ts`, `renderScale.ts`, `dungeonArt.ts`, `pixelEffects/`, `effects/` (EffectManager de batalha) | Canvas |
| Modais | `GuildModal`, `InventoryModal`, `EquipmentModal`, `ColiseumModal`, `LoginModal`, `UserProfileModal` | |
| Server | `src/lib/` — `auth.ts` (scrypt+JWT), `db.ts` (Prisma), `pvpBattleResolver.ts` (resolução autoritativa de turnos PvP), `pvpGc.ts` (GC de sessões) | |
| API | `src/app/api/` — `auth/{register,login,logout,me,recover,account}`, `save/sync`, `pvp/{create,join,lobby,preview,active,state,action,cancel}`, `export` | API Routes Node runtime |

### 2.2 Prisma (PostgreSQL Neon)

`prisma/schema.prisma` — `bun run db:push` (via `scripts/with-neon.sh`) aplica:

- `RancherUser`: username único, passwordHash (scrypt+salt), birthday (usada na recuperação de senha).
- `RancherSave`: 1 save por usuário (`@@unique([userId])`), `data` JSON + `version` (migração).
- `PvpBattle`: código 6 chars único, status waiting/active/finished, snapshots JSON (monstro A/B, skillDefs, battleState), winner/endReason. **Coluna `wager` removida na v0.46** (fim das apostas).

### 2.3 Save

- Local: slots 1-3 + `AUTO_SLOT 99` (auto-save) + `ONLINE_AUTO_SLOT 98` (cache online) em localStorage, ofuscado por XOR (`SAVE_MAGIC 'RR2:'`). Export/import JSON na TitleScreen.
- Online: `POST /api/save/sync` (upsert autenticado, fire-and-forget no auto-save diário). Auth: token JWT 30 dias no localStorage, header `Authorization: Bearer`.
- Migração: `migrateMonster`/`getIncompatIssues` + `SAVE_VERSION` para compatibilidade retroativa.

### 2.4 Música (contexto da pendência ativa)

- `music.ts` é o **gatekeeper**: `Music.play/stop/...` delegam ao engine ativo. `getActive()` re-sincroniza com o localStorage a **cada chamada** (sobrevive a HMR). Engine trocado em runtime via settings (`setMusicEngine`).
- `MusicEngineA` (Tone.js, default `'tonejs'`): sintetizadores com reverb/eco; requer `Tone.start()` no primeiro gesto (`unlockMobileAudio`). Desde o FIX 0.1: comprimento único `L` = duração da melodia; `tileEvents` repete/corta as camadas até `L` e **todas** as `Tone.Part` usam `loopEnd = L`.
- `MusicEngineC` (`'classic'`): Web Audio puro. Desde o FIX 0.3: `buildLane` trata `overlap: true` como nota simultânea (não avança o relógio); `tileLane` repete as camadas de apoio até a duração real da melodia.
- FIX 0.2: `setMusicEngine` captura a track de `MusicEngineA.currentTrack() ?? MusicEngineC.currentTrack()` antes da troca (o handler de settings persiste o engine novo no storage antes de chamar a troca).
- `playFanfare` é no-op (crashava áudio no mobile — decisão registrada).

### 2.5 Console de debug

`window.rr` exposto em dev. Funções de **leitura** (`gs`, `gold`, `day`, `monster`, `pity`, `help`...) sempre livres; funções que **modificam** estado ficam trancadas até `rr.pass('IDDQD')`. Destrava em memória (reset no reload). A senha está no bundle — aceitável para single-player (item S12 do relatório externo).

---

## 3. Regras do jogo (resumo de referência)

Números-chave; o código-fonte é a fonte da verdade.

### 3.1 Loop e telas

Title (slots/login) → Rancho (cuidar/treinar do monstro; ações de dia avançam `gs.day`) → Mapa (rotas de combate + masmorra) → Cidade (Loja, Guilda) → Summon (invocação) → Coliseu (torneios + amistoso PvP) → Batalha/Fusão/Masmorra. Tutorial em 8 passos (`TUTORIAL_STEPS`).

### 3.2 Elementos, invocação e monstros

- 6 elementos: ignis, terra, aqua, ventus, umbra, lux. Ciclo de força + 2 forças/2 fraquezas por elemento. Multiplicadores: ataque normal forte 1.3x/fraco 0.8x; **skills 1.8x/0.5x**.
- 4 formas por elemento (Chama → Fênix → Inferno → Fênix Imperial; forma 3 = lendária); galeria tem 32 formas. Variante visual a/b nas formas 0-1.
- Raridades: Comum 60%, Raro 28%, Épico 10%, Lendário 2% (mult 1.0/1.15/1.35/1.6). Pity: 50 invocações sem lendário → chance sobe p/ 20%. **Shiny (Cromático): 1%**.
- Invocação: desenhar runa no canvas (>=15 pontos); `analyzeRune` deriva elemento/forma/stats da geometria (fechamento, área, cantos, entropia, complexidade). Sem custo de ouro.
- Monstro nasce: fome 80, felicidade 70, energia 90, level 1. Comida favorita por seed (~30% têm 2ª favorita).

### 3.3 Atributos, treino e envelhecimento

- Stats: maxHp/attack/defense/speed/magic. **Caps** por monstro: stat inicial + maxLevel x (2.3-2.5) + variação de seed.
- XP: `expNext = level^2 x 8 + 25`; ganho por level-up comprimido em multi-level; 10% de chance de crítico no level-up. Level máximo por raridade (comum ~15+ até lendário ~30+seed).
- Treinos (4: Força/Resistência/Agilidade/Arcano): ganho base 3, custo de ouro dinâmico `10 + floor(stat/10) x 15`, 20 energia; **ápice (30-50% da vida) treina x2**. Passam o dia.
- **Idade** (dias ativos; CRYO não envelhece): `maxAge = maxLevel x 4`; `halfLife = floor(maxAge x 0.75)`; após a meia-vida o HP curável decai linearmente até 0 em maxAge (morte por velhice).
- Diário: fome -10, felicidade -3, energia +15; fome 0 causa -10% maxHp; 2 dias seguidos em jejum com HP baixo = morte por inanição. Máx **2 comidas/dia** (bônus só na 1ª). Carinho 1x/dia grátis; brincar 5 ouro; tratar 20 ouro.
- Permanentes/temporários: elixir +5 stat (2/semana/monstro), Cristal Vital +20 maxHp, tônico +8 por 7 dias (3/semana, soma pós-cap), Banquete 1/semana, Cristal de EXP com preço escalonado. Congelar/descongelar não deve zerar contadores semanais (ver bug F1).

### 3.4 Combate

- Iniciar batalha: 14 energia; cada ação 2; exaustão -2% maxHp/turno. Ações: Atacar, Magia, Defender (dano x0.6/0.4; counter-stun 10%), Carregar (+50% próximo dano), Fugir (66% base, escala com speed), Skills, Itens.
- Dano: `atk - def x 0.6 + rand`, magia `mag - def x 0.4`; skills usam fórmulas mistas por stat. Crítico 5%+equip (x1.5); esquiva 5%+speed, cap 20%.
- Debuffs: burn, stun, petrify, blind, defReduce, slow; magia básica aplica com chance 40%+delta, cap 80%.
- ~97 skills: elementais (10/elemento), 5 gerais, 20 exclusivas de fusão (par: básica L1 + super L15), 6 Mestre (L25), 6 Ultimate Instável (L20, ensinada por Fragmento Elemental de boss RAID, recoil, exige HP>=15%). Máx 5 slots.
- Rotas no mapa: normal (grátis) → hard (1.5x, lvl 10+) → extreme (100 ouro, lvl 20+) → Reino Esquecido (250 ouro, lvl 30+, requer 5 alfas, boss 5%); 6 rotas elementais (50 ouro, boss elemental na 6ª vitória) desbloqueiam as 6 **RAIDs** (300 ouro, 10 inimigos, 10º = boss; drop de Fragmento 5%+2%/kill, cap 15%).
- Bosses fixos lvl 99 (Ifrit, Golem, Leviatã, Zéfiro, Pesadelo Rei, Serafim); ALFAs = forma 2 (scale 1.55). Recompensas: ouro `5 + nivel x 3 + rand`, EXP `10 + nivel x 5 + rand`, multiplicadores de streak (cap x3) e anti-farm.

### 3.5 Coliseu (estado pós-v0.46.1)

- **Tiers de monstro** (pontos = atk+def+spd+mag+floor(maxHp/10)): Bronze 0-150 · Prata 151-200 · Ouro 201-300 · Platina 301-400 · Diamante 401-500. Acima de 500 **continua Diamante** (clamp — o teto limita matchmaking, nunca rebaixa rótulo).
- **Categorias** (cap = teto efetivo): Regional cap Prata 200 · Grande cap Ouro 300 · Ascensão cap Platina 400 · Campeões cap Diamante 500 · **Festivais escalam com o rank ATUAL na guilda** (Recruta→Bronze, Aprendiz→Prata, Caçador→Ouro, Veterano→Platina, Elite/Lenda→Diamante; teto nunca passa de 500).
- Chaves: 8 participantes (quartas→semi→final + **disputa de 3º lugar** com HP pré-semi) ou 16 (oitavas). Sem byes, sem torneios de 6 (removidos na revisão externa).
- Inscrição: até 14 dias antes do evento. Calendário semanal determinístico: Grande 20%, senão Regional 50%; Ascensão 12%; Campeões 5%; 4 festivais fixos no ano de 300 dias (Flores 226-232, Noite Eterna 188-194, Abóboras 144-150, Estrela 298-300+1-2).
- **Premiação só pódio** (1º/2º/3º; participação removida). Ex.: Regional 500/300/150 ouro + 5/3/2 tokens; Campeões 3000/1500/700 + convite ao campeão. Recompensas pendentes resgatáveis por 1 semana. Bebida energética 1x/torneio (+40 energia).
- Oponentes: 16 nomes fixos, arquétipos ponderados, **banda relativa ao monstro inscrito** (0.75-1.3x conforme categoria) e cap aplicado por último — matchmaking justo (v0.44.7).

### 3.6 Fusão

- 2 monstros nivel >=5; **2 fusões/dia**; custo por raridade dos pais + 50 ouro a cada 10 níveis do mais forte.
- Filho: maior raridade dos pais + 25% chance de upgrade; herança 45% da média, diluição por geração (G3 90%... floor 30%); formas: par exclusivo→2, mesma forma avança (F3+F3→F4 lendária), senão a maior. Filho nasce level 1.
- **8 pares exclusivos** sorteados (Chama Sombria, Lama Viva, Inferno, Eclipse, Tempestade, Cripta, Aurora, Prisma) com **12% base**; Amuleto da Sorte num pai: +10% absolutos (oculto, 22%); **catalisador garante 100%** e é consumido; 2 pares **catalyst-only** (Chama Celeste: ignis+lux; Miragem: terra+ventus). 9 catalisadores (drops de boss/RAID/guilda/tesouro). Shiny 1%.

### 3.7 Guilda

- Moedas/rank: **PR (Pontos de Rank)** via reputação — NÃO é moeda de inventário. Ranks: Recruta 0 · Aprendiz 10 · Caçador 30 · Veterano 100 · Elite 300 · Lenda 400. Bônus passivos (+5% a +15% ouro/EXP) + tokens semanais reivindicáveis. PR total nunca decai.
- Missões (1 ativa, validade 15 dias): Eliminação Elemental (semanal), Abates de Ameaças (5 ALFAs, quinzenal), Caça de Presa (mensal, 8 feras fixas do catálogo). Dropam **Essência de Presa (EP)**.
- Balcão quinzenal: 2 amuletos sorteados do pool do rank. Receitas por tokens (3/8/15) exigem EP. Relíquias da masmorra entregues na guilda (PR + tokens). Fragmentos elementais: 2 tokens.
- Helper canônico: `getPlayerRankIdx(gs)` no fim de `coliseumLogic.ts`, usa `gs.guild.reputation` — o jogo inteiro deriva rank da reputação. **Não criar duplicatas** (ver lição 5.6).

### 3.8 Economia

- **Ouro** (moeda corrente) · **Tokens da Guilda (TK)** (material roxo, ganho por rank/torneios/relíquias) · **EP** (Essência de Presa, material de receitas). PR mora só na insígnia da guilda.
- Loja: poções, elixires, tônicos, Semente de Ouro (colheita 150-400 ouro conforme kills), Cristal Vital, Cristal de EXP, Banquete. Crafting: 26 receitas. Drops pós-batalha: fragmentos 5% (cap 15%); tesouros de masmorra: 40% ouro / 30% item / 20% equipamento / 2% catalisador.

### 3.9 Quests, conquistas, eventos

- Quests: **sem diárias**; semanais (pool 14, sorteadas 3) e mensais (pool 12, sorteadas 3), 3 tiers de recompensa; tracking corrigido (`shop_buys`, `gold_seed_max`, `level_up`, `streak_max`, `alpha_kills` via `setMonthlyQuestProgress`). Proposta original em `QUESTS_PROPOSAL.txt` — implementada.
- ~74 conquistas (várias ocultas). Eventos aleatórios do rancho (12 tipos, ~20%/dia, configurável; eventos ruins desligáveis). Clima: chuva 18% (1-3 dias, ajustada pela estação), arco-íris abençoa stats de treino.
- Ano de **300 dias**, 4 estações de 75 (hemisfério sul: verão 1-75, outono 76-150, inverno 151-225, primavera 226-300). 4 festivais sazonais com itens exclusivos + torneio próprio. Trilhas do rancho por estação (`ranch_summer/autumn/winter/spring`).
- Energia Cósmica: +1/dia (máx 5) → 1 carga para retroceder tempo/reviver.
- Masmorra: 12-18 salas, expira em 30 dias; tesouros, armadilhas, pedestal (favor cap 10), relíquias (4 tipos), boss.

### 3.10 PvP (amistoso)

- Criar sessão gera **código de 6 chars**; oponente entra com o código. Turnos resolvidos **no servidor** (`pvpBattleResolver`); cliente faz polling de estado a cada 2,5 s fora do próprio turno; lock contra ações duplicadas.
- **Sem aposta** (wager removido na v0.46); recorde de vitórias/derrotas **por monstro** (`pvpWins/pvpLosses`); sem recompensas de ouro/EXP. Requer conta autenticada. Skills serializadas incluem Ultimate Instável (v0.45).

### 3.11 Settings

`localStorage runa_rancher_settings`: som, eventos aleatórios, eventos ruins, animações, tooltips, efeitos pixel, **engine de música** (`tonejs` default | `classic`), volume música/SFX.

---

## 4. Fluxo de trabalho estabelecido

- **Trabalho em blocos aprovados**: o dono aprova um bloco (ex.: lista de fixes, plano por fases) antes da execução. Nada de escopo por conta própria.
- **1 commit por unidade de trabalho**, cada um com **QA próprio antes do commit** (script novo quando cabível) + `bun run lint`. Mensagens de commit longas em português, explicando bug, correção e QA (ver `git log` — é o padrão da casa).
- QA na prática: scripts `qa-*.ts`/`qa-*.test.ts` na raiz rodados com `bun` (ex.: `bun qa-tiercaps.ts`, `bun test qa-musica-02.test.ts`); `bun run lint`; tail do `dev.log`; E2E com agent-browser (criar jogo do zero, desenhar runa com PointerEvents, navegar telas, checar console/errors).
- Módulos testáveis sem browser: manter **dados puros** (sem import de Tone.js) para `bun test`.

---

## 5. Decisões tomadas (registro)

1. **Design**: hardcore/oldschool (morte permanente por velhice/inanição, caps de stat, sem hand-holding), **sem hints** no jogo, UI PT-BR, **sem emojis** (Font Awesome), pixel-art Canvas (não DOM), mobile-first.
2. **Música em 2 engines** com gatekeeper; Tone.js default; fanfarra de vitória removida (crash no mobile); unlock de áudio iOS no primeiro gesto.
3. **v0.44.5-6 — Fusão**: sorte 12% vale para todos os 8 pares (era só com catalisador); Amuleto da Sorte +10% oculto; catalisador = 100%; 2 pares catalyst-only criados; flag `isExclusiveFusion` persistida.
4. **v0.44.7 — Coliseu justo**: matchmaking por banda relativa (fim dos oponentes absurdos), premiação só pódio (fim da participação), disputa de 3º lugar, fim dos byes/torneios de 6, padronização de moedas e ícones (PR estrela branca, TK gema roxa, EP pata verde).
5. **v0.45.0 — PvP**: 3 fixes (incl. deadlock do guard de sessão e Ultimate Instável no snapshot).
6. **v0.46 — Revisão externa (1ª leva)**: aposta removida (C1 — criava ouro do nada), torneios de 6 removidos (C6), recorde PvP por monstro.
7. **v0.46.1 — Recalibragem do coliseu**: faixas de tier comprimidas, tetos 200/300/400/500 por categoria, festivais escalam com o rank atual, clamp Diamante acima de 500.
8. **Fase 0 da música adaptativa (commits e79f07b / 75cc22f / 7411614)**: loopEnd unificado `L` + tiling no engine A; captura de track nos dois engines na troca; `overlap` respeitado no engine C. QA: qa-musica-01 (27 checks), qa-musica-02 (bun test, 4 checks), qa-musica-03 (16 checks).
9. **ARQUIVADO pelo dono**: "tabelas de chances editáveis (não code-based)" — não reabrir sem pedido explícito.
10. **Publicação**: Vercel + Neon (SQLite não funciona em serverless); `postinstall: prisma generate`; ver `DEPLOY.md`.
11. **Lição registrada** (v0.46.1): antes de criar qualquer helper, **procurar por função de mesmo nome** — uma `getPlayerRankIdx` duplicata (usando `totalPR` em vez de `reputation`) causou 500 em dev e chamadas com assinatura errada.
12. E2E de torneio no browser **não é exercitável** (inscrição abre 14 dias antes do evento; `rr.` exige senha) — cobertura desse fluxo é o `qa-bracket.ts` de ponta a ponta. Browser E2E cobre: criar jogo, desenhar runa, coliseu/calendário/detalhe renderizando limpos.

---

## 6. Bugs conhecidos

### 6.1 Estado geral

Nenhum bug aberto **confirmado** nos módulos recentemente trabalhados (coliseu v0.46.1 e música Fase 0 saíram verificados: lint limpo, QAs verdes, E2E limpo, `dev.log` sem erro).

### 6.2 Abertos conhecidos

| ID | Severidade | Descrição | Status |
|---|---|---|---|
| 0809-21 | Alta | **Race condition do autosave ao começar jogo novo** — ocasionalmente puxa dados do autosave antigo em vez de estado fresco | Aberto, não investigado |
| VER-01 | Baixa | `GAME_VERSION` still `v0.46.0` após o release v0.46.1 | Pendente bump |
| AMB-01 | Ambiente | Reset diário do `.env` p/ SQLite (workaround: `start_dev.py`, seção 1) | Crônico do sandbox |
| AMB-02 | Ambiente | Corrupção do cache `.next` se o dev server morre durante escrita (workaround: `rm -rf .next`) | Crônico do sandbox |

### 6.3 Relatório externo — itens a re-verificar

`upload/Relatorio-Runa-Rancher.txt` é uma **revisão estática** feita na v0.44. Vários itens já foram resolvidos (C1 aposta, C6 byes/torneios-6, C5 tornou-se obsoleto com o fim da participação, PvP por monstro). O restante **não foi re-auditado** desde então — re-verificar item a item no código antes de corrigir (especialmente os marcados `[A]`, que não foram conferidos linha a linha nem pelo autor do relatório):

- **Segurança/conta**: S4 (save online sobrescrito sem checar versão), S5 (import sobrescreve slot sem avisar), S6 (PvP confia no snapshot do cliente + ações simultâneas), S7 (XOR fixo — ok p/ single-player), S8 (`/api/export` público), S9 (`typescript.ignoreBuildErrors`), S10 (token sem revogação), S11 (cadastro revela usuário existente), S12 (senha do `rr` no bundle — aceito).
- **Coliseu**: C2 (itens de festival não cadastrados em `itemsData` → prêmio se perde no resgate), C3 (Fugir não desabilitado no torneio → luta grátis), C4 (torneio ativo não expira com o dia → curar entre rodadas), C7 (espectador muda conforme o monstro), C8 (Ascensão não promove rank de fato — `promotesRank` nunca usado), C9 (dados que só crescem), C10 (itens 'special' divergem entre claim e inventário), C11 (item sem definição descartado em silêncio).
- **Masmorra**: D1 (pedestal ignora o ouro oferecido + bônus sem cap), D2 (masmorra "com relíquia" pode nascer sem relíquia/boss bloqueado), D3 (vitória na masmorra não dispara level-up), D4-D8 (menores: sala oculta revelada por clique, armadilha, dois modais, sala do boss, layout fallback).
- **Fusão/batalha `[A]`**: F1 (congelar zera limites semanais), F2 (monstro fundido só existe 1,8 s depois — janela de perda no autosave), F3 (debuffs do jogador não expiram/não fazem efeito), F4 (burnStacks sem limite — exploit), F5 (morte por reflexo/queimadura não detectada na hora), F6 (stun ao defender não faz efeito), F8 (poções ignoram teto de HP curável), F9 (raid não checa energia/HP antes de cobrar), F10 (evento de batalha altera `m.hp` e não `b.player.hp`), F11 (idem D3 p/ conclusão de rota), F12-F15 (menores).
- **UI**: U1 (acentos faltando — "Fusao", "Vulcao"...; re-verificar, várias strings foram reescritas desde então), U2 (linha HUD "D1.S1... Nv.-"), U3 (empty states sem direção), U4 (acessibilidade do canvas/ícones), U5 (botão "Conectar" sem contexto), U6 (renomear "Admin" do coliseu para "Federação").

Ordem sugerida pelo próprio relatório: C2, D1, C3, C4, S4, S5, F2, F1, F3-F5, D2, D3/F11, depois textos/acessibilidade.

---

## 7. Pendências (backlog priorizado)

### 7.1 Plano de música adaptativa — ATIVO, aprovado (`upload/plano-musica-adaptativa.md`)

Estilo "Hyrule Field": blocos curtos sorteados + camada de tensão, apenas para `ranch_summer` (dia, sem chuva). Fora do escopo: noite, chuva, outras estações, batalha, jingles, engine clássico.

- **Fase 0 — CONCLUÍDA** (commits e79f07b, 75cc22f, 7411614 — fixes 0.1/0.2/0.3 descritos em 2.4).
- **Nota de expectativa (por que "não se ouve nada" após a Fase 0)**: os fixes são de motor, sem mudança audível clara por design. Efeitos medidos: no `ranch_summer` o acompanhamento (24 s) agora trava na melodia (36 s — antes realinhavam só a cada 72 s; sutil, pois é um vamp repetitivo); contramelodias longas de `boss` (96 s) e `tunnel` (80,6 s) passaram a ser cortadas em L conforme o plano e repetem só o primeiro trecho (sincronia custou variedade nesses 2 temas); FIX 0.2 só aparece trocando de engine com música tocando; FIX 0.3 só no engine Clássico. **A primeira mudança audível de verdade chega com as Fases 2-3** (diretor substituindo o loop fixo do `ranch_summer`).
- **Fase 1 — dados** (1 commit): `adaptive/types.ts` (Ev/Compasso/Bloco), `adaptive/ranchSummer.ts` (BPM 96, 4/4, Dó maior, 8 compassos = 20 s; blocos N1-N6 + calmos L1-L3; **todas as 18 metades terminam em G** — qualquer metade encaixa após qualquer outra), `adaptive/ranchSummer.test.ts` (`bun test`: 8 compassos/bloco, `tempo+duracao <= 4`, compassos 4 e 8 são G, bateria com 8 posições). **Módulo de dados puro, sem import de Tone.js.**
- **Fase 2 — diretor** (1 commit): `adaptive/director.ts` com `start()/stop()/setMood({calmo,tensao})`; **um único** `Tone.Transport.scheduleRepeat(cb,'1m',0)` agendando só o compasso atual via `triggerAttackRelease(..., time+offset)` (não passar esse `time` para `Part.start()`); sorteio da metade nos compassos 1 e 5, sem repetir a última (humor responde em <=10 s); sintetizadores criados uma vez (melodia triangle, pad sine, baixo MonoSynth, bumbo MembraneSynth, caixa/chimbal NoiseSynth) através de Gain do diretor ligado ao `masterVol` (exportar acessor mínimo — `masterVol` é privado); camada de tensão em Gain separado (0; rampa 1 em 1,5 s ao ligar, 0 em 3 s ao desligar) = baixo em colcheias na fundamental + chimbal; `stop()` faz fade 0,3 s, limpa o schedule, para o Transport e **devolve o BPM anterior** (faixas antigas são escritas em segundos — definir BPM antes de agendar).
- **Fase 3 — integração** (1 commit): flag `ADAPTIVE_RANCH` fácil de desligar; no `MusicEngineA.play`, se faixa = `ranch_summer` e flag ligada, diretor no lugar dos Parts (`currentTrack` continua `'ranch_summer'` para o `refreshRanchMusic` não reiniciar); `stop()`/troca de faixa/mudo/troca de engine também chamam `director.stop()`; humor calmo = 10 s sem `pointerdown`/`keydown` na tela do rancho sem `miniPanel` aberto; tensão = HP < 30% maxHp **ou** `monsterAge >= monsterHalfLife` **ou** `getActiveTournamentForToday(gs)` com torneio não iniciado; atualizar humor sem reiniciar a faixa; limpar timers/listeners no cleanup.
- **Fase 4 — verificação**: adaptada ao sandbox (`bun run build` proibido) → `bun test` + `bun run lint` + `dev.log` + agent-browser com logs de bloco/compasso/humor/tensão no console em modo dev; checklist de ouvido do plano (5 min sem buracos, acalma em 10 s, tensão com fade, 5 idas a batalha sem sobreposição, mudo/volume/aba ociosa/troca de engine) e **iOS em celular real ficam com o dono**.
- "Pronto quando": tudo passar **e o dono aprovar de ouvido**. Só então levar o formato para noite/chuva/estações.

### 7.2 Relatório externo — 2ª leva

Executar a re-verificação da seção 6.3 e corrigir o que persistir (blocos aprovados pelo dono; ordem sugerida em 6.3).

### 7.3 Lista 0809 (`TODO-0809.txt`) — STALE, re-verificar antes de executar

Lista de 15 limpezas + 10 features levantada em 09/08. **Parte já foi feita** pelas versões seguintes (ex.: ano/estações de 300 dias e trilhas sazonais existem; quests foram reescritas). Re-verificar item a item. Provavelmente ainda válidos: 0809-21 (autosave race — bug aberto), 0809-25 (rework do burn: dano % do maxHp do alvo com cap por MAG, stacks amplificam o pct), limpezas de código morto (0809-2/4/5/6/9/11/13 — `detailedStats.ts` ainda existe), 0809-24 (alinhamento do botão Tabela Elemental no mobile).

### 7.4 Menores

- Bump `GAME_VERSION` para refletir o release atual (v0.46.1+) na próxima alteração de `data.ts`.
- Arquivado: **tabelas de chances editáveis** — não reabrir sem pedido do dono.

---

## 8. Scripts QA existentes (raiz do repo)

| Script | Cobre |
|---|---|
| `qa-bracket.ts` | Chaves de torneio ponta a ponta (simulação completa; única cobertura E2E da luta de torneio) |
| `qa-tiercaps.ts` | Faixas de tier, clamp Diamante, tetos 200/300/400/500, festival x rank (28 checks) |
| `qa-pvp-sim.ts` | Simulação de batalha PvP |
| `qa-pvp-e2e.ts` | Fluxo PvP via API |
| `qa-migration.ts` | Migração de save entre versões |
| `qa-musica-01.ts` | FIX 0.1 — tiling/loopEnd unificado (27 checks) |
| `qa-musica-02.test.ts` | FIX 0.2 — troca de engine retoma a track (`bun test`, 4 checks) |
| `qa-musica-03.ts` | FIX 0.3 — overlap no engine clássico (16 checks) |
| `qa-try-login.ts`, `qa-db-peek.ts`, `qa-clone-save.ts` | Auth/banco/save |

Além disso: `bun run lint`; tail de `dev.log`; agent-browser (screenshots históricos em `qa-shots/`).

## 9. Documentos de referência no repo

- `DEPLOY.md` — Vercel + Neon (variáveis `DATABASE_URL` sem `channel_binding` + `JWT_SECRET`; `db:push`).
- `GUILDA_DESIGN.md` — design da guilda.
- `upload/plano-musica-adaptativa.md` — plano ativo (7.1).
- `upload/Relatorio-Runa-Rancher.txt` — revisão externa (6.3).
- `QUESTS_PROPOSAL.txt` (implementado), `TODO-0809.txt` (stale, 7.3), `export/*.csv` (dump de dados).
- `examples/websocket/` — demo de socket.io (padrão mini-service, se algum dia necessário).

---

*Fim do HANDOFF. Atualizar este documento ao fechar cada bloco de trabalho.*
