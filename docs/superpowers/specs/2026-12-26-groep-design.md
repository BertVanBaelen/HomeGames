# HomeGames: samen spelen met een groep

Aanvulling op [het ontwerp van HomeGames](2026-12-23-homegames-design.md) en [gasten met een spelcode](2026-12-23-gasten-design.md). Wat hier niet staat, blijft zoals daar.

Minigolf gebruikt dit systeem ook, zie [het ontwerp van Minigolf](2026-12-27-minigolf-design.md).

## Bedoeling

Bert heeft bezoek en wil met iedereen tegelijk spelen, niet om de beurt met twee. Het scherm moet ook met veel mensen duidelijk maken wie meedoet, wie aan de beurt is en wie aan het winnen is.

De schermen staan in het [goedgekeurde ontwerp](https://claude.ai/artifact/1L1GwsSVVVGhcp5MUCqyzh) (alleen voor Bert zichtbaar). Voor de beurt in Uno koos Bert **stijl B**: altijd geel, met een wit vlak en een rood label "Jouw beurt" boven je kaarten.

## Doelen

- Zoveel gasten als je wilt, en spelen met meer dan twee tegelijk.
- Een gast scant een QR-code, kiest een naam en is binnen.
- Een overzicht van wie meedoet, wie nog nadenkt en wie niet wil.
- In elk spel een klein klassement: wie voorstaat en waar je zelf staat.
- Iedereen ziet het als iemand in Uno uit is.
- Vlot met veel spelers. Ijkpunt: 50 spelers, hoogstens 0,5 MB per quizvraag voor iedereen samen.

## Niet in deze versie

- Instappen terwijl een spel loopt. Wie later komt, doet mee als de gastheer een nieuw spel start.
- OXO, 4 op een rij en Zeeslag met meer dan twee.
- Een klassement over meerdere spellen, ploegen, chat, en plannen voor later met een groep.

## Aanpakken

| Aanpak | Afweging |
|---|---|
| **Eén beeld van het spel per speler; de server onthoudt wat elk toestel al heeft en stuurt enkel het verschil** (gekozen) | Werkt voor alle spellen en schermen zonder extra regels op het toestel. De server houdt per speler het laatste beeld in het geheugen. |
| Een eigen bericht per gebeurtenis ("Tim antwoordde") | De kleinste berichten, maar elk spel heeft dan ook op het toestel regels nodig die gelijk moeten lopen met de server. |
| Zoals nu: altijd alles | Geen werk, maar met 50 spelers naar schatting 14 MB per quizvraag. |

## Een groep verzamelen

- In de lobby staat bij elk spel **Hele groep** (Uno, Vlaggen raden, Landen raden) of **Met twee**.
- Bij een groepsspel vink je aan wie meespeelt. Iedereen die online is, staat aan. **Iedereen/Niemand** zet alles om. De knop zegt hoeveel spelers je vraagt.
- Vraag je er één, dan gaat het zoals nu met twee. Vraag je er meer, dan zie je wie meedoet, nadenkt of niet wil, met **Start met N**. Wie ja zei, ziet hetzelfde zonder startknop.
- Heeft iedereen geantwoord, dan start het vanzelf. Na een minuut start het met wie ja zei.
- Wie ja zei en wiens scherm uitgaat, blijft ingeschreven.

## Binnenkomen met een QR-code

- Onder **Delen met gasten** staat een QR-code. Scannen opent de site met de spelcode al ingevuld: de gast typt enkel een naam. De gedeelde link werkt net zo.
- Het adres is `https://<site>/#482913`. Bert stelde een pad voor, zoals `/gameid:1234`. Wat achter een `#` staat, stuurt de browser niet mee, dus de spelcode komt niet in de logboeken van de tunnel of de server.
- Na het binnenkomen verdwijnt de code uit het adres. Klopt ze niet meer, dan kan de gast ze aanpassen.
- Wie al ingelogd is, komt als zichzelf bij de gastheer en wacht daar zoals een gast. De code intikken kan ook, met **Ik heb een spelcode** in de lobby. **Stoppen** brengt je terug naar je eigen lobby, en je blijft ingelogd.
- Een spel dat je alleen speelde, blijft intussen op je toestel staan.
- Wie binnenkomt terwijl de gastheer een groep verzamelt, doet meteen mee. Instappen in een spel dat al loopt, kan niet.

## Tijdens het spel met meer dan twee

- **Klassement:** een balk met de kroon, de leider en jouw plaats. Een tik toont iedereen; bij Uno ook de volgorde van de beurten. Gelijk is dezelfde plaats. In Uno telt wie de minste kaarten heeft, in de quizzen wie er het meest juist heeft.
- **Met twee of tegen de computer** krijgt wie voorstaat een kroon, met "Sam staat voor met 2-1".
- **Uno:** per spel komen er pakken kaarten bij zodat ongeveer een derde om te pakken blijft. "Keer om" draait echt de richting; met nog twee spelers is het een beurt overslaan. Zijn er drie uit en hebben nog minstens twee spelers kaarten, dan pauzeert het spel met de tussenstand. De gastheer kiest **Verder spelen** (tot er één overblijft) of **Stoppen**. Zonder keuze stopt het na 30 seconden, en ook als de gastheer weg is.
- **Is uit:** een groot rood scherm bij iedereen, 2,5 seconden. Zolang er gespeeld wordt, laat het tikken door.
- **Quizzen:** je ziet op hoeveel spelers je wacht, daarna hoeveel spelers elk antwoord kozen, en aan het einde een podium.
- **Traag:** wie in Uno 30 seconden niets doet, pakt een kaart en de beurt gaat door. Je ziet de tijd lopen als het jouw beurt is.
- **Even weg:** op die speler wordt niet gewacht. Na een minuut valt die weg en speelt de rest verder. Is iedereen weg, dan wacht het spel.
- **Stoppen:** stopt een speler, dan speelt de rest verder. Stopt de gastheer, dan stopt het spel voor iedereen, na een bevestiging. **Nog een keer** is aan de gastheer.
- Het scherm van een toestel blijft aan zolang je samen speelt of als gast wacht. Anders valt een telefoon tussen twee beurten in slaap.

## Afscherming

- Gasten zien elkaars naam enkel in hetzelfde spel, of in het overzicht nadat ze ja zeiden. Verder ziet een gast nog altijd enkel de gastheer.
- Niemand krijgt de kaarten of het antwoord van een ander te zien voor het mag.
- Er is geen maximum aantal gasten meer. Per internetadres tellen enkel nog foute codes: na 10 per minuut is het even gedaan. Zo raakt een hele groep op dezelfde wifi binnen.
- Heeft een gast dezelfde naam als een andere gast of de gastheer, dan komt er een cijfer achter.

## Vlot met veel spelers

- Een toestel krijgt na het eerste beeld enkel wat verandert. Verandert er niets, dan komt er niets.
- In een groep worden berichten gebundeld tot hoogstens vier per seconde. Wie zelf iets doet, ziet dat meteen.
- De spelerslijst komt niet meer bij elk bericht uit de database.
- Op het spelscherm staat altijd hetzelfde aantal gezichten, hoeveel spelers er ook zijn.

## Testen

- **Regels:** Uno met 3 tot 40 spelers tot het einde zonder kaarten te verliezen, draaien, overslaan, uit zijn, weggaan; quizzen met een groep, ook als iemand weg is.
- **Lobby:** uitnodigen, ja en nee, vroeger starten, een minuut stilte, weggaan, terugkomen, stoppen van gast en gastheer, en de afscherming.
- **Belasting:** 50 spelers onder 0,5 MB per vraag, en een meting met 100 echte verbindingen op een pc. Gemeten: 0,4 MB per vraag voor iedereen samen, je eigen antwoord na 1 ms (traagste 20 ms), de oplossing bij iedereen binnen 0,2 seconden, 170 MB geheugen.
- **QR-code:** de browsertest opent de link en typt meteen een naam. Eenmalig is de getekende code van een schermafbeelding gelezen met een onafhankelijke lezer.
- **Browser:** een gastheer en drie gasten spelen een quiz en Uno op telefoonformaat; schermen met 24 spelers bekeken.
- **Door Bert:** echte telefoons via de tunnel.

## Uitbrengen

Versie 0.8.0, samen met de kleine knopjes, met uitleg in `DOCS.md`, `README.md` en `CHANGELOG.md`.
