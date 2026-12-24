# Sugestões para o Runa Rancher

Versão de demonstração, feita sobre a cópia limpa. Nenhuma dependência nova. O código novo fica em `src/components/game/runas/`, um arquivo por ideia, e cada parte é um commit.

| Ideia | Por quê | Onde |
|---|---|---|
| Desenhar a runa ao lançar magia de ataque (×0,8 a ×1,4) | O desenho é a marca do jogo e só aparecia na invocação | `RuneCast.tsx`, `runeGlyphs.ts` |
| Cenário por tipo de rota, sombra no chão e avanço no golpe | A luta parecia parada, com os monstros flutuando | `battleScenery.ts`, `battleMotion.ts` |
| Sem Alfa nem chefe antes da 3ª vitória | Dava para perder o primeiro monstro por azar | `ROOKIE_WINS` em `gameLogic.ts` |
| Runa desenhada rápido também vale | Traços com poucos pontos eram recusados | `analyzeRune` em `gameLogic.ts` |
| Diário com 7 capítulos e prólogo | O sumiço da família era citado e nunca explicado | `story.ts`, `StoryJournal.tsx`, `Prologue.tsx` |
| Próximo passo no rancho | Eram 12 botões iguais, sem dizer o que fazer | `ranchGuide.ts` |
| Runas já descobertas na tela de invocação | Lembra o que já foi achado, sem estragar as outras | `SummonScreen.tsx` |
| Retrato do monstro em imagem | Jogador compartilha, e o jogo se divulga | `monsterCard.ts` |
| Auto começa ao clicar, com opções por nome | Abria pausado e usava as letras A, D e M | `BattleScreen.tsx` |
| Menos brilho, mais contraste, avisos embaixo | Tudo brilhava igual, e os avisos cobriam o inimigo | `globals.css`, `runas.css` |

## Para levar só uma ideia

- **Diário:** copie `story.ts` e `StoryJournal.tsx`, e some `chaptersRead` ao save. Saves antigos continuam abrindo.
- **Desenho na magia:** copie `RuneCast.tsx`, `runeGlyphs.ts` e o começo de `runas.css`. `battleAction` ganha um terceiro parâmetro, `runeMult`.
- Quem não quiser desenhar desliga na caixinha do painel de Magias. PvP e tutorial não usam o desenho.

## Falta conferir

- Login, save online e PvP, que precisam de banco.
- O equilíbrio do ×1,4 em lutas longas e contra chefes.
- Os capítulos 3 a 7 jogando de verdade. Só os dois primeiros foram abertos em jogo.
