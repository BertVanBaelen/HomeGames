# HomeGames

Een Home Assistant-add-on met een speelse website vol spelletjes: OXO, Uno, 4 op een rij, Zeeslag, Minigolf, Vlaggen raden en Landen raden. Alleen tegen de computer, met twee, of met een hele groep, elk op een eigen toestel. Elk spel heeft een paar versies, van gekke Uno tot verdwijn-OXO. Je kunt de site als app installeren en dan ook zonder internet alleen spelen. Inloggen gaat met een passkey, en alleen voor de e-mailadressen die jij in de instellingen zet. Die spelers kunnen met een QR-code of een spelcode vrienden laten meespelen.

## Installeren

1. Ga in Home Assistant naar **Instellingen → Add-ons → Add-on-winkel → ⋮ → Repositories** en voeg `https://github.com/BertVanBaelen/HomeGames` toe.
2. Installeer **HomeGames** en volg de [documentatie](homegames/DOCS.md).

## Ontwikkelen

Je hebt Node 26 en Chrome nodig.

```sh
npm ci
npm run typecheck
npm test                         # spelregels, inloggen en lobby
npm run build && npm run e2e     # acht spelers in echte browsers
```

De server staat in `src/server`, de website in `src/web`, en de spelregels en de berichten ertussen in `src/shared`. Alleen spelen gebeurt volledig in de browser. Het ontwerp staat in [docs/superpowers/specs](docs/superpowers/specs/2026-12-23-homegames-design.md).

Een nieuwe versie uitbrengen: verhoog `version` in `homegames/config.yaml`, beschrijf ze in `homegames/CHANGELOG.md` en zet dat op `main`. Als alle controles slagen, publiceert GitHub Actions de image.

---

De wereldkaart komt uit [Natural Earth](https://www.naturalearthdata.com). Dit is een hobbyproject. Uno is een merk van Mattel, dat niets met dit project te maken heeft.
