# HomeGames: gasten met een spelcode

Aanvulling op [het ontwerp van HomeGames](2026-12-23-homegames-design.md). Wat hier niet staat, blijft zoals daar.

## Bedoeling

Bezoek of een vriend even laten meespelen, zonder e-mailadres op de lijst, passkey of herstart van de add-on. Een speler geeft de link en een spelcode; de gast vult de code en een naam in en het spel begint.

## Doelen

- Een gast speelt binnen een minuut mee, op een eigen toestel.
- Een gast speelt enkel met de speler die de code gaf: de gastheer.
- Een gast ziet van niemand anders de naam, en niemand anders ziet de gast.
- Van een gast wordt niets op schijf bewaard.

## Niet in deze versie

- Spellen met meer dan twee, of gasten tegen elkaar.
- Een gast die alleen speelt, iemand uitdaagt of zelf een code maakt.
- Een QR-code, of een link waar de code al in zit.
- Een melding op je telefoon als je gast er is.
- Een instelling in Home Assistant om gasten uit te zetten.

## Aanpakken

| Aanpak | Afweging |
|---|---|
| **De gast hoort bij één gastheer** (gekozen door Bert) | De namen van de andere spelers blijven privé en er is niets te beheren. Elke gast heeft een eigen code nodig. |
| Eén code voor de hele lobby | Handiger voor een feestje, maar gasten zien alle namen en wie de code doorkrijgt, kan ook binnen. Vraagt een einduur en een knop om iemand te verwijderen. |

Gasten en codes staan alleen in het geheugen, niet in de database. Na een herstart zijn ze weg, net als de spellen zelf.

## De gastheer

Elke ingelogde speler kan gastheer zijn. Onder "Tegen de computer" (of "Alleen spelen") komt een knop bij:

```
 OXO                              OXO
 [ Tegen de computer        → ]   Laat je gast naar games.voorbeeld.be gaan
 [ Met een gast             → ]   en deze code invullen:
 [ Samen met Sam       Online ]
                                          482 913
                                       nog 9 minuten
                                  [ Deel link en code ]
                                  [ Annuleren         ]
```

- Bij Vlaggen raden en Landen raden kiest de gastheer eerst het gebied, zoals nu.
- "Deel link en code" opent het deelvenster van het toestel. Kan het toestel dat niet, dan kopieert de knop de tekst.
- De gastheer mag de site verlaten om de code door te sturen: de code blijft gelden, en bij terugkomst staat hetzelfde scherm er nog. Bij een gewone uitnodiging blijft de regel dat die vervalt als iemand weggaat.
- Zolang de code openstaat, is de gastheer bezet voor andere spelers. "Annuleren" maakt de code meteen ongeldig.

## De gast

```
 Klaar om te spelen?              Speel mee als gast
 [ Inloggen met passkey      ]    Spelcode van 6 cijfers  [ 482913 ]
 [ Ik heb een spelcode       ]    Je naam                 [ Lotte  ]
 [ Eerste keer op dit toestel? ]  [ Speel mee ]
```

- De gast hoeft geen e-mailadres, mail of passkey te gebruiken. Dit werkt ook als de mail niet ingesteld is.
- Klopt de code, dan start het gekozen spel meteen, met dezelfde animatie als bij twee spelers.
- Is de gastheer net even weg, dan wacht de gast op "Bert is even weg. Het spel begint zodra Bert terug is."

## Na het spel

- "Nog een keer" werkt zoals altijd, en de stand telt door.
- Gaat de gastheer naar de lobby, dan ziet de gast "Bert kiest een spel" met een knop "Stoppen". De gastheer ziet "Samen met Lotte (gast)" tussen de spelers en kan een ander spel kiezen. De gast krijgt dan de gewone uitnodiging, met "Speel mee" en "Nu niet".
- Een gastheer kan meerdere gasten na elkaar binnenlaten en om de beurt met hen spelen.

**De toegang stopt als**
- de gast op "Stoppen" tikt. In het spel staat die knop op de plaats van "← Lobby";
- de gastheer uitlogt;
- gast en gastheer 30 minuten niet samen gespeeld hebben;
- de add-on herstart.

De gast komt dan op het beginscherm. Stopte de gast niet zelf, dan staat daar: "Je bezoek is voorbij. Vraag een nieuwe code om verder te spelen." Een gast die de pagina sluit of wiens scherm uitgaat, kan binnen die 30 minuten gewoon terugkomen. Een lopend spel wacht ook met een gast 60 seconden.

## Veiligheid

- Een spelcode is 6 willekeurige cijfers, geldt 10 minuten en werkt één keer. Een gastheer heeft hoogstens één open code; een nieuwe vervangt de vorige.
- Een foute, verlopen of al gebruikte code geeft altijd hetzelfde antwoord.
- Per internetadres kun je hoogstens 10 keer per minuut een code proberen. Dat zijn 100 pogingen op een miljoen codes zolang een code geldt. Wie toch juist raadt, kan alleen met die gastheer spelen, ziet alleen diens naam, en neemt de plaats van de echte gast in. De gastheer ziet dan een onbekende naam, stopt en geeft een nieuwe code.
- De server beslist wat een gast mag: zetten doen, "Nog een keer", antwoorden op een uitnodiging van de gastheer en stoppen. Al het andere wordt genegeerd, ook als iemand de berichten zelf maakt.
- De server stuurt een gast alleen de naam van de gastheer. De spelerslijst gaat niet mee. Andere spelers krijgen de gast niet te zien.
- De gast krijgt dezelfde soort sessiecookie als een speler. De server houdt alleen de hash bij, in het geheugen.
- De naam is 1 tot 20 tekens, zoals bij spelers.

## Testen

- **Code:** juist, fout, verlopen, al gebruikt, geannuleerd, vervangen, en de limiet per internetadres.
- **Afscherming:** een gast krijgt nooit een andere naam dan die van de gastheer, andere spelers krijgen de gast nooit te zien, en een gast kan niet alleen spelen, uitnodigen of een code maken.
- **Weggaan:** de gastheer is weg als de gast de code invult, de gast valt even weg, en elke manier waarop de toegang stopt.
- **Browser:** een gastheer en een gast spelen een spel uit en daarna een ander spel, op telefoonformaat, zonder passkey bij de gast.
- **Door Bert:** een code doorsturen vanaf een echte telefoon en een echte gast laten meespelen via de tunnel.

## Uitbrengen

Versie 0.3.0, met uitleg in `DOCS.md`, `README.md` en `CHANGELOG.md`.

## Vrij voor de bouwer

De indeling van de code en de berichten, de animaties op de nieuwe schermen, en de teksten die hier niet staan.
