# HomeGames: als app, ook zonder internet

Aanvulling op [het ontwerp van HomeGames](2026-12-23-homegames-design.md). Wat hier niet staat, blijft zoals daar.

## Bedoeling

HomeGames als app op je telefoon, tablet of pc zetten, en ook zonder internet kunnen spelen: in de trein, in het vliegtuig of op een plek met slecht bereik.

## Doelen

- Alle vijf de spelletjes werken zonder internet, tegen de computer of alleen.
- Een duidelijke knop om de app te downloaden, met uitleg waar het toestel geen knop toelaat.
- Je ziet of de app klaar is om offline te gaan.
- Een spel alleen loopt door als de verbinding wegvalt, en staat er nog als je de app sluit.
- Een nieuwe versie komt vanzelf op het toestel.

## Niet in deze versie

- Offline met twee op één toestel.
- Een spel alleen verderzetten op een ander toestel.
- De App Store, de Play Store of meldingen op je telefoon.
- Offline spelen voor gasten, of voor wie op dit toestel nog nooit inlogde.

## Aanpakken

| Aanpak | Afweging |
|---|---|
| **Alleen spelen loopt altijd op het toestel** (gekozen door Bert) | Valt de verbinding weg, dan merk je niets. Er blijft één manier van alleen spelen over, dus de server verliest dat deel. |
| Een aparte offlinestand naast het spelen via de server | Minder te veranderen, maar een lopend spel stopt als de verbinding wegvalt, en er zijn twee manieren om alleen te spelen. |

Bert koos ook "tegen de computer" boven "ook met twee op één toestel". Dat laatste kan later nog.

De kant-en-klare `vite-plugin-pwa` maakt het manifest en de service worker.

## Downloaden

- In de lobby staat rechtsboven een klein knopje met een pijl, "Download de app". In de app zelf staat dat er niet.
- **Chrome, Edge en andere browsers die het toelaten:** de knop opent meteen het installatievenster van de browser.
- **iPhone en iPad:** de knop opent een venster met de stappen: Deel, "Zet op beginscherm", Voeg toe. Daarna de app één keer openen met internet en inloggen, want de app staat daar los van Safari.
- **Andere browsers:** een venster dat zegt waar je het in het menu vindt, of dat je de site in Chrome of Edge opent.
- In de app staat in de lobby "Klaar om offline te spelen", of dat de spelletjes nog gedownload worden.

## Zonder internet

- De app opent de lobby met de naam van wie laatst inlogde op dit toestel. Antwoordt de server niet binnen 4 seconden, dan geldt dat ook als geen internet.
- Alle spelletjes starten met "Tegen de computer" of "Alleen spelen". Op de plaats van "Delen met gasten" en de andere spelers staat dat je daar internet voor nodig hebt.
- Komt het internet terug, dan verschijnen de andere spelers vanzelf, zonder je spel te storen.
- Valt de verbinding weg in een spel met twee, dan blijft alles zoals het was. Wie dan op "Lobby" tikt, kan alleen spelen.
- Uitloggen wist de naam en het lopende spel van het toestel.

## Alleen spelen

- De regels, het gedrag van de computer en de schermen veranderen niet. Alleen staat het spel nu in de browser. Valsspelen tegen de computer kan daardoor, en dat is geen probleem.
- Andere spelers zien nog altijd dat je speelt, en kunnen je dan niet uitdagen. Ben je al uitgedaagd, dan antwoord je eerst.
- Past een bewaard spel niet meer bij een nieuwe versie, dan opent de lobby.
- Een lopend spel blijft bewaard tot je het afmaakt of verlaat, op dat toestel.
- De vlaggen zitten samen in één bestand dat pas geladen wordt als je het nodig hebt. Voor spellen met twee blijft de server de vlaggen leveren zonder het antwoord te verklappen.
- De landnamen staan als vaste lijst in de code, zodat elk toestel dezelfde namen toont.

## Bijwerken

- Een nieuwe versie wordt opgehaald zodra de site verbinding heeft, ook als de pagina nog openstond toen de add-on herstartte. Daarna laadt de pagina één keer opnieuw. Een spel alleen gaat dan gewoon verder. Wie aan het inloggen is, wordt niet gestoord: de pagina laadt dan pas opnieuw na het inloggen.
- De browser vraagt `sw.js` en `index.html` telkens opnieuw aan de server, zodat een update altijd aankomt.

## Testen

- **Alleen spelen:** elk spel tot het einde, de computer antwoordt na een seconde, "Nog een keer" wisselt wie begint, gebieden, en een bewaard spel komt terug, ook als het bestand onleesbaar is.
- **Server:** wie alleen speelt, telt als bezet, ook met twee toestellen en na een nieuwe verbinding.
- **Browser:** installeren kan, de app opent zonder internet na een herlaadbeurt, alle vijf de spelletjes starten offline, een spel gaat verder na het sluiten, en de andere spelers komen terug met de verbinding.
- **Door Bert:** installeren op een echte iPhone en een Android-toestel, vliegtuigstand aan, en een update van de add-on.

## Uitbrengen

Versie 0.4.0, met uitleg in `DOCS.md`, `README.md` en `CHANGELOG.md`.

## Vrij voor de bouwer

De indeling van de code, de tekeningen bij de stappen, en de teksten die hier niet staan.
