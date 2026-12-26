# HomeGames: gasten met een spelcode

Aanvulling op [het ontwerp van HomeGames](2026-12-23-homegames-design.md). Wat hier niet staat, blijft zoals daar.

## Bedoeling

Bezoek of vrienden even laten meespelen, zonder e-mailadres op de lijst, passkey of herstart van de add-on. Een speler deelt vanuit de lobby één code, laat daarmee een of meer vrienden binnen, en wisselt daarna vrij tussen spelletjes en vrienden.

## Doelen

- Een gast is binnen een minuut binnen, op een eigen toestel.
- Eén code voor alle vrienden van die speler, en voor alle spelletjes.
- Een gast speelt enkel met de speler die de code deelde: de gastheer.
- Een gast ziet van niemand anders de naam, ook niet van andere gasten. Andere spelers zien de gasten niet.
- Van een gast wordt niets op schijf bewaard.

## Niet in deze versie

- Spellen met meer dan twee, of gasten tegen elkaar.
- Een gast die alleen speelt, iemand uitdaagt of zelf een code deelt.
- Eén gast verwijderen; stoppen met delen geldt voor alle gasten.
- Een QR-code, of een link waar de code al in zit.
- Een melding op je telefoon als een gast er is terwijl de site dicht is.
- Een instelling in Home Assistant om gasten uit te zetten.

## Aanpakken

| Aanpak | Afweging |
|---|---|
| **Eén code per gastheer, gedeeld vanuit de lobby** (gekozen door Bert) | Je kiest het spel pas als je vrienden er zijn en wisselt vrij. De code werkt voor meer mensen en langer, dus de gastheer moet kunnen stoppen met delen. |
| Een code per spel en per gast | Een code is na één gebruik weg, maar elke vriend heeft een eigen code nodig en je moet vooraf een spel kiezen. |
| Eén code voor de hele lobby | Gasten kunnen met iedereen spelen, maar zien dan ook alle namen. |

Gasten en codes staan alleen in het geheugen, niet in de database. Na een herstart zijn ze weg, net als de spellen zelf.

## De gastheer

Elke ingelogde speler kan gastheer zijn, met een knop in de lobby.

```
 Hoi Bert              Uitloggen     Je gasten
 Wat spelen we?                      Laat ze naar games.voorbeeld.be gaan
 [ Delen met gasten            ]     en deze code invullen:
 [ OXO ] [ Uno ] [ 4 op een rij ]              482 913
 [ Vlaggen ] [ Landen ]              [ Deel link en code ]

 Tijdens het delen:                  Lotte          Online
 [ Gasten: 2 · code 482 913    ]     Jan            Niet online
                                     [ Stoppen met delen ]
```

- "Delen met gasten" maakt een code en opent het venster. Tijdens het delen toont de knop het aantal gasten en de code, en opent hij hetzelfde venster.
- "Deel link en code" opent het deelvenster van het toestel. Kan het toestel dat niet, dan kopieert de knop de tekst.
- Komt er een gast binnen, dan ziet de gastheer "Lotte is er", ook tijdens een spel.
- Tikt de gastheer op een spel, dan staan de gasten bij de andere spelers: "Samen met Lotte (gast)". De gast krijgt de gewone uitnodiging, met "Speel mee" en "Nu niet".
- Delen houdt niets anders tegen: de gastheer kan intussen ook alleen of met andere spelers spelen, en de site verlaten om de code door te sturen.

## De gast

```
 Klaar om te spelen?              Speel mee als gast
 [ Inloggen met passkey      ]    Spelcode van 6 cijfers  [ 482913 ]
 [ Ik heb een spelcode       ]    Je naam                 [ Lotte  ]
 [ Eerste keer op dit toestel? ]  [ Speel mee ]
```

- De gast hoeft geen e-mailadres, mail of passkey te gebruiken. Dit werkt ook als de mail niet ingesteld is.
- Daarna wacht de gast op een scherm met "Bert kiest een spel" en een knop "Stoppen". Speelt de gastheer of is die weg, dan staat dat er, zonder te zeggen met wie.
- "Nog een keer" en de stand werken zoals bij twee spelers. Gaat een van beiden uit het spel, dan komt de gast terug op het wachtscherm en de gastheer in de lobby. Bij de gast heet de knop in het spel "← Terug", niet "← Lobby".
- Een gast die de pagina sluit of wiens scherm uitgaat, kan gewoon terugkomen zolang het delen loopt. Een lopend spel wacht ook met een gast 60 seconden.

## Einde

Het delen stopt, met de code en voor alle gasten tegelijk, als
- de gastheer op "Stoppen met delen" tikt of uitlogt;
- er een uur geen spel met een gast was en er ook niemand bijkwam. De gastheer krijgt dan een melding;
- de add-on herstart.

Een gast kan ook zelf stoppen. Stopt het delen, dan stopt ook het spel met een gast. De gasten komen op het beginscherm, met "Je bezoek is voorbij. Vraag een nieuwe code om verder te spelen."

## Veiligheid

- Een spelcode is 6 willekeurige cijfers en geldt zolang het delen loopt. Een gastheer heeft één code tegelijk en zoveel gasten als hij wil (tot 0.8.0 hoogstens 10; zie [samen spelen met een groep](2026-12-26-groep-design.md)).
- Een foute code, een code die niet meer geldt en een vol bezoek geven hetzelfde antwoord.
- Per internetadres kun je hoogstens 10 keer per minuut een code proberen: 600 pogingen per uur op een miljoen codes. Bij IPv6 telt een hele aansluiting (/64) als één adres. Wie toch juist raadt, ziet alleen de naam van de gastheer en kan pas spelen als die hem uitnodigt.
- De server beslist wat een gast mag: antwoorden op een uitnodiging, zetten doen, "Nog een keer" en stoppen. Al het andere wordt genegeerd, ook als iemand de berichten zelf maakt.
- De server stuurt een gast alleen de naam van de gastheer. De spelerslijst gaat niet mee. Andere spelers en andere gasten krijgen de gast niet te zien, en kunnen die niet uitnodigen.
- De gast krijgt dezelfde soort sessiecookie als een speler. De server houdt alleen de hash bij, in het geheugen.
- De naam is 1 tot 20 tekens, zoals bij spelers.

## Testen

- **Code:** juist, fout, gestopt, verlopen na een uur, vol, twee gasten met dezelfde code, en de limiet per internetadres.
- **Afscherming:** een gast krijgt nooit een andere naam dan die van de gastheer, andere spelers en gasten krijgen de gast nooit te zien, en een gast kan niet alleen spelen, uitnodigen of delen.
- **Weggaan:** gast of gastheer valt even weg, en elke manier waarop het delen stopt, ook midden in een spel.
- **Browser:** een gastheer speelt op telefoonformaat een spel met een eerste gast, een ander spel met diezelfde gast en daarna een spel met een tweede gast, zonder passkey bij de gasten.
- **Door Bert:** een code doorsturen vanaf een echte telefoon en echte vrienden laten meespelen via de tunnel.

## Uitbrengen

Versie 0.3.0, met uitleg in `DOCS.md`, `README.md` en `CHANGELOG.md`.

## Vrij voor de bouwer

De indeling van de code en de berichten, de animaties op de nieuwe schermen, en de teksten die hier niet staan.
