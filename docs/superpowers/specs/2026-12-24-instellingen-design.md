# HomeGames: instellingen en versies per spel

Aanvulling op [het ontwerp van HomeGames](2026-12-23-homegames-design.md).

## Waarom

Elke speler wil het spel naar eigen smaak: de ene wil dat speelbare Uno-kaarten omhoog springen, de andere zoekt liever zelf. En na een paar avonden is een andere versie van hetzelfde spel leuk, zoals een gekke Uno vol +2 en +4.

## Twee soorten instellingen

| | Geldt voor | Wie kiest | Waar bewaard |
|---|---|---|---|
| **Versie** | het hele spel, voor beide spelers | wie het spel start of uitnodigt | je laatste keuze per spel, op je toestel |
| **Voor jou** | enkel wat jij ziet en hoe jij tikt | elke speler zelf, ook tijdens het spel | per speler, op je toestel |

- Tik in de lobby op een spel: onder de naam staat de knop “Instellingen” met de gekozen versie. Die opent de instellingen van dat spel.
- In het spel zelf staat rechts bovenaan een knop met schuifjes. Daar staat ook wat deze versie inhoudt. De versie van een lopend spel verandert niet.
- De uitnodiging noemt de versie en legt ze in één zin uit. "Nog een keer" speelt dezelfde versie.
- Een gast kiest geen versie, want een gast start geen spel. "Voor jou" kan een gast wel instellen.
- Alles werkt ook zonder internet.

## Versies

| Spel | Versie | Wat er anders is |
|---|---|---|
| Uno | Gek | vier keer zoveel +2 en +4, en +4 mag altijd |
| | Drie kleuren | zonder geel |
| | Snel | je begint met 4 kaarten |
| | Rustig | enkel cijfers en "kies een kleur", zonder +2, +4 of beurten overslaan |
| OXO | Groot bord | 5 op 5, vier op een rij wint |
| | Omgekeerd | wie drie op een rij maakt, verliest |
| | Verdwijnen | je hebt er hoogstens drie; bij je vierde verdwijnt je oudste |
| 4 op een rij | Vijf op een rij | bord van 9 op 7 |
| | Omgekeerd | wie vier op een rij maakt, verliest |
| Vlaggen raden | Bliksem | 5 seconden per vlag, ook alleen |
| | Zwart-wit | de kleuren komen pas bij het antwoord |
| | Kies de vlag | je krijgt een land en kiest uit vier vlaggen |
| Landen raden | Bliksem | 10 seconden per land, ook alleen |
| | Vlaggenjacht | je ziet een vlag en tikt het land aan |
| | Hoofdsteden | je krijgt een hoofdstad en tikt het land aan |

Elk spel heeft ook **Klassiek**: precies zoals nu.

## Voor jou

| Spel | Instelling | Standaard |
|---|---|---|
| Uno | Speelbare kaarten springen omhoog | aan |
| | Kaarten sorteren op kleur | uit |
| OXO, 4 op een rij | Vakken die het spel kunnen beslissen lichten op | uit |
| Vlaggen raden, Landen raden | Tip: in welk deel van de wereld het land ligt | uit |
| Vlaggen raden | Twee keer tikken om te antwoorden | uit |
| Landen raden | Eerst bevestigen met "Dit is het" | aan |

De standaard is overal hoe het nu al werkt. Tips mogen ook in een spel met twee: iedereen kan ze aanzetten.

## Regels voor de bouw

- `types` staat bij de regels van elk spel: naam, uitleg en wat er anders is. De sleutel `klassiek` bestaat altijd.
- `type` reist mee met `region`: uitnodiging, spel, "Nog een keer" en het spel alleen. Onbekend of afwezig is `klassiek`, zodat een pagina of een bewaard spel van 0.4.0 blijft werken.
- De server vertelt niets extra's: bij "Kies de vlag" komen de namen en bij Vlaggenjacht het land pas met het antwoord. Een vlag heeft een willekeurige naam.
- De computer kan elke versie. Eén zoekfunctie kijkt enkele zetten vooruit, voor alle borden. Klassiek blijft even sterk.
- Hoofdsteden zijn een vaste lijst. Israël, Palestina en Equatoriaal-Guinea worden niet gevraagd: hun hoofdstad is betwist of verandert.
- Bij Vlaggenjacht worden landen met bijna dezelfde vlag (Nederland en Luxemburg) niet gevraagd als ze allebei op de kaart meedoen. Zo'n ronde kan korter zijn dan 10.

## Overwogen

1. **Instellingen op het toestel, per speler** (gekozen): werkt meteen offline en zonder wijziging aan de database. Op een tweede toestel stel je het opnieuw in.
2. Instellingen op de server: volgen je naar elk toestel, maar vragen een tabel, een bericht en een regel voor wat er gebeurt als je ze offline wijzigt.
3. Elke versie als apart spel in de lobby: eenvoudig, maar 20 tegels in plaats van 5.

## Niet

Eigen regels samenstellen, een sterkte voor de computer, en Uno met +2 op +2 stapelen.
