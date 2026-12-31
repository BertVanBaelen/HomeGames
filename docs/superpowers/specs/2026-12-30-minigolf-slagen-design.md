# HomeGames: Minigolf op slagen, met langere banen

Aanvulling op [het ontwerp van Minigolf](2026-12-27-minigolf-design.md). Dit document vervangt daar het deel **Punten**, en vult **Banen** en **Versies** aan. Wat hier niet staat, blijft zoals daar.

Achter elke keuze staat van wie ze komt: **(Bert)** of **(voorstel)**. Bert kreeg de voorstellen op 30 december 2026 te zien en koos daarbij "Minste slagen". Wat er daarna bijkwam, staat als **(nieuw)**.

## Waarom

Nu wint wie eerst binnen is, en tellen slagen nergens. Bert wil een totaal van de slagen over alle holes, en meer en langere banen. Goed mikken wordt zo belangrijker dan snel zijn.

De twee horen samen. De computer heeft nu op elke baan gemiddeld ongeveer 2 slagen nodig. Met alleen korte banen zou bijna iedereen gelijk eindigen.

## Slagen

- Wie over alle holes samen de minste slagen nodig heeft, wint. (Bert) Bij evenveel slagen wint wie in totaal minder tijd nodig had. (Bert) Is ook die gelijk, dan winnen ze samen.
- Iedereen start nog altijd tegelijk en mag de hole uitspelen. Zodra de eerste klaar is, heeft de rest nog 60 seconden. (voorstel) De hole stopt zodra iedereen klaar is.
- Je bent klaar als je bal binnen is of als je 10 slagen gebruikt hebt. (voorstel)
- Niet binnen betekent 10 slagen voor die hole, en als tijd het einde van de hole. (voorstel)
- Een slag in het water telt als één slag. Er komt geen strafslag bij. (voorstel)
- Alle holes worden gespeeld. De race stopt niet meer vroeger, want met slagen is een achterstand bijna altijd nog in te halen. (nieuw)
- De tijd telt vanaf het einde van 3-2-1. Staat het spel stil, dan loopt ze niet door. (nieuw)
- Een slag die door een onderbreking wordt teruggelegd, telt niet. (nieuw)
- Wie stopt of te lang weg is, verdwijnt uit het klassement, zoals nu.

## Wat je ziet

```
 Hole 2 van 3
 Slag 3 van 10                      terwijl je mag slaan
 Binnen in 4 slagen                 als je bal in het gat ligt
 Je 10 slagen zijn op               als je niet meer mag

 1. Noor     11 slagen
 2. Sam      12 slagen
 3. Tim      12 slagen              trager dan Sam
```

- De stand toont de slagen van de holes die gedaan zijn. Ze verandert pas na de hole, als de ballen zichtbaar stilliggen. (nieuw)
- Na elke hole staat bovenaan wie op die hole de minste slagen had. (nieuw)
- Ben je klaar, dan kijk je mee met wie nog speelt. Dat geldt nu ook met twee en tegen de computer. (nieuw)
- Met twee toont de kaart van elke speler het totaal, en de kroon staat bij wie de minste slagen heeft.
- De richtlijn toont alleen nog de richting, met vijf stippen voor je pijl. Ze verraadt niet meer waar je bal eindigt. (Bert)

## Banen

Er komen zes lange banen bij, dus er zijn er twaalf. (voorstel) Een lange baan is 25 tot 40 meter, tegenover 9 tot 20 nu. Een goede speler heeft er 3 tot 6 slagen nodig.

| Hole | Wat er bijzonder is |
|---|---|
| Slang | drie rechte stukken met twee schuine bochten ertussen |
| Terrassen | drie niveaus naar beneden, met de doorgang telkens aan de andere kant |
| Eilanden | twee sprongen over water, van eiland naar eiland |
| Dubbele molen | twee molens na elkaar, elk met een eigen tempo |
| Kloof | een smalle weg zonder wanden, met water aan beide kanten en twee rustplekken |
| Bergpas | in twee trappen omhoog, boven een bocht, en dan naar beneden |

- **Welke holes je krijgt:** Klassiek, IJs en Maan hebben er drie, waarvan minstens één lange. Lang heeft er vijf, waarvan minstens drie lange. De rest is willekeurig, zonder dubbels, en de volgorde ook. (voorstel)
- **Camera:** tijdens het klaarzetten en aftellen zie je de hele baan. De rustige camera volgt op een lange baan je bal van bovenaf, want de hele baan zou op een telefoon te klein zijn. (voorstel)

## Tegen de computer

De computer moet te verslaan blijven, nu slagen beslissen. Hij wijkt daarom meer af dan nu: gemiddeld ongeveer 3 slagen op een korte en 5 op een lange baan. (nieuw) Hij speelt elke baan in elke versie binnen de 10 slagen uit, op een zeldzame keer na.

## Aanpakken

| Aanpak | Afweging |
|---|---|
| **Slagen beslissen, tijd bij gelijke stand** (gekozen door Bert) | Goed mikken loont, en snel zijn blijft nut hebben. Wie snel klaar is, moet soms wachten. |
| Punten zoals nu, slagen bij gelijke punten | Blijft een echte race, maar slagen beslissen bijna nooit iets. |
| Het totaal alleen tonen | Het minste werk, maar het totaal betekent dan niets. |

## Regels voor de bouw

- **Oude toestand:** een race tegen de computer die nog van versie 0.10.0 bewaard is, wordt vergeten. Ze heeft geen slagen.
- **Zelfde beeld overal:** de server telt de slagen. Je eigen slag telt op je scherm meteen mee, en gaat terug als de server hem weigert.
- **Vlot:** ook een lange baan haalt 60 beelden per seconde waar een korte dat doet, met schaduwen zonder zichtbare blokjes.
- **De controle op GitHub** duurt nu bijna 10 van de 15 minuten. Ze wordt gesplitst in delen die tegelijk lopen.

## Niet in deze versie

Zelf banen kiezen, moeilijkheidsniveaus, een baaneditor, een kaart met het resultaat per hole, en de computer sneller laten spelen terwijl jij wacht.
