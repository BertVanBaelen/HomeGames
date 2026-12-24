# Bouwplan: instellingen en versies per spel (0.5.0)

Ontwerp: [2026-12-24-instellingen-design.md](../specs/2026-12-24-instellingen-design.md). Elke stap begint met een test die eerst faalt.

- [x] **1. Regels.** `Game.types`, `start(first, solo, countries?, type?)`, `flag?(state, id)`. `typeOf(types, type)` valt terug op `klassiek`.
  - `grid.ts`: `gridGame(types)` met per versie `{ w, h, n, look, fall?, lose?, keep? }`, één `bot`; de view heeft `type`, `width`, `order` en `fading`; `decisive(game, view, seat)` voor de tips.
  - `uno.ts`: per versie `{ deck, hand, colours, free4? }`; de view heeft `colours`.
  - `quiz.ts`: per versie `{ askMs, always? }`, `area` per vraag; `vlaggen.ts` met `flags` bij Kies de vlag; `landen.ts` met `flag` en `capital`; `capitals.ts`.
  - Tests: elke versie eindigt in 300 willekeurige spelletjes met geldige zetten van de computer; per versie de afwijkende regel; geheimen blijven geheim; een bewaard spel zonder `type` gaat verder.
- [x] **2. Meereizen.** `Choice { game, region, type }` in `protocol.ts`, `lobby.ts` en `solo.ts`. Tests: uitnodiging, spel, nog een keer, onzin wordt `klassiek`.
- [x] **3. Schermen.** `settings.tsx`: `useSettings(who)`, `<Versions>`, `<Personal>`; knop in de lobby en tandwiel in het spel; de borden lezen `settings`.
- [x] **4. Uitleg en versie.** `DOCS.md`, `README.md`, `CHANGELOG.md`, 0.5.0.
- [x] **5. Controle.** Chrome-tests met beelden op telefoonformaat, ook offline; onafhankelijke nalezing.
