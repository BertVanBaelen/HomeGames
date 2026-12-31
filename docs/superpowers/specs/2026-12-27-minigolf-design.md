# HomeGames: Minigolf

Aanvulling op [het ontwerp van HomeGames](2026-12-23-homegames-design.md), op [gasten](2026-12-23-gasten-design.md), op [versies en instellingen](2026-12-24-instellingen-design.md) en op [spelen met een groep](2026-12-26-groep-design.md). Wat hier niet staat, blijft zoals daar.

**Herwerkt op 28 december 2026.** De eerste versie van dit document ging uit van een kopie zonder het spelen in een groep. Dat bestond intussen, en Bert vroeg uitdrukkelijk hetzelfde systeem als bij Uno. Minigolf gebruikt het dus zoals het is.

**Aangevuld op 30 december 2026.** Sinds versie 0.11.0 tellen de slagen en zijn er zes lange banen bij. Dat staat in [Minigolf op slagen](2026-12-30-minigolf-slagen-design.md). Waar de twee verschillen, geldt dat document: bij wie wint, **Punten**, **Banen**, de richtlijn, de rustige camera en de computer.

Achter elke keuze staat van wie ze komt: **(Bert)** of **(voorstel)**.

## Waarom

Bert wil zien wat de nieuwste Claude-modellen in 3D kunnen, met een spel dat daarna blijft: een race voor de hele groep. Het is het eerste spel dat altijd in 3D is.

## Doelen

- Iedereen speelt tegelijk op dezelfde hole, elk op een eigen toestel. Wie eerst binnen is, wint de hole. (Bert)
- Een race is voor twee of voor een hele groep, zonder maximum, met en zonder account. (Bert, zoals bij Uno)
- Tegen de computer kan ook, zonder internet.
- Echte hoogte, licht en water, en vlot op een gewone telefoon.

## Dit mag niet gebeuren

- Eén trage of afwezige speler houdt de hele groep op.
- Je bal wacht op de server voor hij rolt.
- Twee toestellen tonen een andere uitslag.
- Een hole is in een van de versies niet uit te spelen.

## Zo gaat het

### Starten vanuit de lobby

Precies zoals Uno, Vlaggen raden en Landen raden. (Bert) In de lobby staat er **Hele groep** bij Minigolf. Wie online is, staat al aangevinkt. Je vraagt ze, ziet wie meedoet, wie nadenkt en wie nu niet wil, en start zodra je wilt. Heeft iedereen geantwoord, dan start het vanzelf. Vraag je er maar één, dan speel je met twee. Wie tijdens een race binnenkomt, wacht. Die speler wordt vanuit de lobby gevraagd voor de volgende race, want "Nog een keer" houdt dezelfde spelers.

### Racen

1. **Klaarzetten.** Elk toestel laadt de hole en meldt dat het klaar is. Intussen zie je de baan van boven. Als iedereen die er is klaar is, of na 10 seconden, begint het aftellen: 3-2-1.
2. **Slaan.** Sleep ergens op het veld naar achter en laat los: de bal gaat de andere kant op, en harder naarmate je verder sleept. Sleep je terug naar het begin, dan sla je niet. Met het toetsenbord: links en rechts om te richten, omhoog en omlaag voor de kracht, spatie om te slaan.
3. **Wachten.** Je slaat pas opnieuw als je bal stilligt. Een bal rolt hoogstens 8 seconden. Slagen tellen sinds 0.11.0 [wel](2026-12-30-minigolf-slagen-design.md#slagen).
4. **Water of van de baan.** Je bal ligt na 2 seconden terug waar je sloeg.
5. **Binnen.** Je ziet je plaats en kijkt mee met wie nog speelt.

De ballen van de anderen rollen doorschijnend mee, met hun eigen kleur en hun naam erboven. Ballen botsen niet.

### Punten

Vervangen door [Slagen](2026-12-30-minigolf-slagen-design.md#slagen).

- Je krijgt een punt voor elke speler die je achter je laat. Met vijf spelers krijgt de eerste er dus 4 en de tweede 3. Met twee krijgt de eerste er 1 en de andere 0. (voorstel)
- Zodra de eerste binnen is, heeft de rest nog 20 seconden. Wie dan niet binnen is, krijgt 0 punten. Is er nog maar één speler onderweg, dan stopt de hole meteen. Met twee is de hole dus voorbij zodra er iemand binnen is.
- Na elke hole zie je 4 seconden de stand.
- Klassiek heeft drie holes. Kan niemand de eerste nog inhalen, dan stopt de race vroeger. Met twee win je dus met twee holes.
- De meeste punten wint. Bij gelijke punten staat wie op de laatste hole eerder binnen was hoger. Waren ze daar allebei niet binnen, dan winnen ze samen, zoals bij de andere groepsspellen.
- Tijdens de race staat bovenaan het klassement dat elk groepsspel heeft: wie voorstaat en waar je zelf staat. Een tik toont iedereen.
- Er is geen tijdslimiet zolang er niemand binnen is, zoals er ook bij OXO, Uno en Zeeslag geen is. (voorstel)

### Na de race

In een groep zie je het podium dat er al is, en wie de race startte kiest "Nog een keer". Met twee staan de stand en de knop er zoals bij de andere spellen.

### Weggaan en wegvallen

- **In een groep** gaat de race door zolang er iemand is. Op wie even weg is, wordt bij het klaarzetten niet gewacht. Wie binnen een minuut terug is, speelt verder waar zijn bal lag. Daarna valt die speler weg.
- **Met twee** staat het spel stil als de ander even weg is, hoogstens een minuut. In die tijd kun je niet slaan. Komt de ander terug, dan gaat de hole verder na een nieuwe 3-2-1. Een bal die al op weg was naar het gat en er op tijd in valt, telt. Is de hole daarmee voorbij, dan komt de stand in plaats van 3-2-1, zodra de bal in het gat ligt. Een bal die mist, ligt terug waar hij geslagen werd of, als hij de tijd had om stil te vallen, waar hij eindigde. (voorstel, na de eindcontrole) Zo gaat het ook als in een groep iedereen even weg was.
- Wie stopt of te lang weg is, verdwijnt uit het klassement. De punten van de anderen veranderen niet.
- Stopt de starter, dan stopt de race voor iedereen, zoals bij de andere groepsspellen.

### Tegen de computer

Je speelt tegen één computerspeler. Die mikt 2 tot 4 seconden per slag, kiest een goede slag uit een aantal pogingen en wijkt dan wat af. Hij kan elke hole in elke versie uitspelen en is te verslaan. Sluit je de app of zet je hem op de achtergrond, dan staat alles stil en gaat de hole later verder na een nieuwe 3-2-1.

## Banen

Aangevuld met [zes lange banen](2026-12-30-minigolf-slagen-design.md#banen).

Zes zelfgemaakte holes. Elke race kiest er willekeurig, zonder dubbels.

| Hole | Wat er bijzonder is |
|---|---|
| Heuvel | recht op het doel af, over een bult waar een zachte slag van terugrolt |
| Brug | een smalle brug over water, of een langere, veilige weg errond |
| Molen | draaiende wieken houden de bal tegen; je moet goed timen |
| Schans | hard slaan en over het water springen |
| Bocht | een schuine wand brengt de bal in één slag rond de hoek |
| Vulkaan | het gat ligt in de krater: te zacht rolt terug, te hard vliegt erover |

- Alles staat op zwevende eilandjes in helder water, in de vrolijke stijl van de site: ronde vormen en volle kleuren.
- Een goede speler heeft per hole 2 tot 4 slagen nodig.
- Alle modellen worden in code gemaakt. Er komen geen gedownloade modellen of afbeeldingen bij.

## Versies

| Versie | Wat er anders is |
|---|---|
| Klassiek | drie holes |
| Lang | vijf holes |
| IJs | drie holes, en de bal glijdt veel verder door |
| Maan | drie holes, met weinig zwaartekracht: de bal springt hoger en verder |

## Voor jou

| Instelling | Standaard |
|---|---|
| Richtlijn: een paar stippen voor je pijl | aan |
| Rustige camera: van bovenaf, zonder mee te draaien | uit |

Staat "minder beweging" aan op het toestel, dan is de camera altijd rustig en vallen confetti en golven weg. De ballen en de molen blijven bewegen, want dat is het spel.

## Aanpakken

**De groep verzamelen**

| Aanpak | Afweging |
|---|---|
| **De bestaande lobby, met het groepssysteem van Uno** (gekozen door Bert) | Werkt zoals bij de andere spellen en er komt geen scherm bij. Een laatkomer moet wachten tot de race gedaan is. |
| Een wachtkamer per race | Spelers kunnen na elkaar binnenkomen, maar het is een tweede soort lobby naast de eerste. |

**De bal berekenen**

| Aanpak | Afweging |
|---|---|
| **Eigen kleine berekening, dezelfde code op de server en op elk toestel** (voorstel) | Een slag is een klein bericht en de bal rolt meteen. De server beslist. Wij schrijven zelf rollen, botsen en springen. |
| Een kant-en-klare physics-engine | Kan veel meer dan één bal nodig heeft. De snelle engines gebruiken WebAssembly, en dat blokkeert de beveiliging van de site. |
| De server stuurt de hele baan van elke bal | Eenvoudig voor het toestel, maar met veel spelers veel verkeer, en je bal wacht op de server. |

**Het beeld:** Three.js. Zelf tekenen met WebGL vraagt veel meer code, en Babylon.js is groter dan nodig.

## Regels voor de bouw

- **De server beslist** wat een geldige slag is, waar de bal eindigt, wie wanneer binnen is en wat de stand is. Een slag is een richting met een kracht. De server weigert een slag die geen gewoon getal is, te zacht of te hard is, te vroeg komt of bij een andere hole hoort.
- **Overal dezelfde bal.** De berekening gaat in vaste tijdstappen en gebruikt alleen plus, min, maal, gedeeld en vierkantswortel. Die geven op elk toestel exact hetzelfde. `Math.sin` en dergelijke doen dat niet. Wijkt er toch iets af, dan geldt de eindplaats van de server.
- **Je eigen bal rolt meteen.** Weigert de server de slag, dan ligt hij terug.
- **Tijd.** Een toestel krijgt van de server hoelang iets al bezig is, nooit een uur van de klok, want klokken verschillen. De molen volgt de tijd sinds de start van de hole. Een slag meldt op welk moment van de hole hij gebeurde. De server neemt dat over tot een halve seconde terug, zodat een trage verbinding weinig nadeel geeft en de molen stond waar jij hem zag.
- **Binnen** telt op het moment dat de bal in het gat valt, niet op het moment van de slag. Wie al binnen gemeld is, zakt niet meer.
- **Eén klok, meerdere spelers.** De app kent per spel één volgende gebeurtenis, en alleen gespeeld herbegint die wachttijd nu bij elke verandering. De race bewaart daarom wanneer iets moet gebeuren. Een slag van jou mag de computer of een andere bal niet vertragen.
- **De uitslag** en de punten verschijnen pas als de bal zichtbaar in het gat ligt.
- **Laden.** De 3D-banen komen pas mee als iemand Minigolf opent, zoals de wereldkaart. Three.js deelt het spel met Zeeslag Realistisch en laadt pas bij een van die twee. Ze staan allemaal ook in de app voor offline. Lukt laden of 3D niet, dan zegt het spel dat, met een knop om opnieuw te proberen.
- **Beveiliging.** De Content Security Policy verandert niet.
- **Vlot.** Het doel is 60 beelden per seconde, en nooit lang onder 30. Haalt een toestel dat niet, dan verlaagt het spel vanzelf de scherpte en daarna de schaduwen. Buiten beeld tekent het niet.
- **Scherm.** Het veld vult op een telefoon de ruimte onder de stand, zonder scrollen, en wordt op een pc zo breed als de wereldkaart. Op het scherm staat evenveel tekst, hoeveel spelers er ook zijn. Het spel krijgt in de lobby een eigen tekening en oranje als kleur.
- **Toegankelijk.** Kleur is nooit het enige verschil: elke bal heeft een naam. De plaats, de stand en wat je kunt doen, staan ook als tekst voor de schermlezer. De baan zelf is niet met een schermlezer te spelen, zoals bij Vlaggen raden en Landen raden.

## Wat er in de rest van de app verandert

- Een spel kan aangeven dat het na een stilstand opnieuw moet beginnen tellen. Zolang zo'n spel stilstaat, neemt de server geen zetten aan. Voor de andere spellen verandert er niets.
- Het klassement kan bij een gelijke stand naar iets tweedes kijken. Alleen Minigolf gebruikt dat.

## Bouwen in twee stappen

1. **Eén speelbare hole:** de Heuvel, zonder tegenstander, met slepen, camera, licht en water. Daarna **stopt de bouw** tot Bert hem op echte telefoons geprobeerd heeft: loopt het vlot en voelt slaan goed aan? Omdat inloggen https vraagt, komt deze proef op een losse ontwikkelpagina die via het thuisnetwerk opengaat en niet in de add-on terechtkomt.
2. **De rest:** de race, de groep, de computer, de andere holes en de versies.

## Testen

- **Bal:** tegen een muur, over een bult, in het water, over het gat als hij te snel gaat, en stil binnen 8 seconden. Dezelfde slag geeft altijd dezelfde baan.
- **Holes:** de computer speelt elke hole uit in elke versie.
- **Race:** punten en volgorde met 2, 3, 8 en 40 spelers, de 20 seconden, vroeger stoppen, gelijke punten, ongeldige en te vroege slagen, en twee ballen die kort na elkaar binnenvallen.
- **Groep:** wegvallen en terugkomen met twee en met meer, stilstaan en opnieuw aftellen, iemand die stopt, de starter die stopt, en nog een keer. Het uitnodigen zelf is al getest.
- **Belasting:** 50 spelers slaan door elkaar; de berichten blijven klein en de server snel genoeg.
- **Alleen:** snel slaan houdt de computer niet tegen, en een bewaard spel gaat verder.
- **Browser:** drie spelers op telefoonformaat, waarvan één gast, spelen een race van uitnodiging tot rangschikking. Ook zonder internet tegen de computer.
- **Bestaande spellen:** alle huidige tests slagen zonder dat ze aangepast worden, behalve waar een lijst van spellen er een spel bij krijgt.
- **Door Bert:** stap 1 op echte telefoons, en daarna een race met de groep via de tunnel.

## Uitbrengen

De eerstvolgende vrije versie (0.10.0), met uitleg in `DOCS.md`, `README.md` en `CHANGELOG.md`.

## Niet

Botsende ballen, slagen tellen (sinds 0.11.0 [wel](2026-12-30-minigolf-slagen-design.md)), samen op één scherm, meerdere computerspelers, computerspelers in een groep, aansluiten tijdens een race, een baaneditor en geluid.

## Vrij voor de bouwer

De indeling van de code en de berichten, de juiste maten, snelheden en wrijving, de vorm van elke hole binnen de beschrijving, de balkleuren, de camerabewegingen, en de teksten die hier niet staan.
