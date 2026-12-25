# HomeGames: Zeeslag

Aanvulling op [het ontwerp van HomeGames](2026-12-23-homegames-design.md) en op [versies en instellingen](2026-12-24-instellingen-design.md).

## Waarom

Een zesde spel, dat zowel tegen de computer als met twee leuk is: je verstopt je vloot en zoekt die van de ander.

## Zo gaat het

1. **Klaarzetten.** Je vloot ligt al willekeurig klaar. Sleep een schip om het te verplaatsen, tik erop om het te draaien, of tik op "Door elkaar". Een schip dat je op een ander of buiten de zee loslaat, gaat naar de dichtste vrije plaats. Met "Vaar uit" ligt je vloot vast. Beide spelers doen dit tegelijk.
2. **Schieten.** Groot zie je de zee van de ander, klein die van jou. Je tikt een vak aan: raak, mis of gezonken. Een gezonken schip wordt zichtbaar. Boven de zee staat welke schepen je nog moet vinden.
3. **Einde.** Wie de hele vloot van de ander laat zinken, wint. Dan zie je ook waar de rest lag.

Schepen mogen elkaar raken, maar niet overlappen. Er is geen tijdslimiet, zoals bij OXO en Uno.

## Versies

| Versie | Wat er anders is |
|---|---|
| Klassiek | zee van 10 op 10, schepen van 5, 4, 3, 3 en 2 vakken, om de beurt één schot |
| Klein | zee van 7 op 7, schepen van 4, 3 en 2 vakken |
| Doorschieten | na een treffer mag je nog eens |
| Salvo | per beurt zoveel schoten als je nog schepen hebt |
| Sonar | een misser toont hoeveel van de vakken eromheen een schip hebben |

## Voor jou

| Instelling | Standaard |
|---|---|
| Vakken waar geen schip meer past, worden donker | uit |
| Twee keer tikken om te schieten | uit |

## Regels voor de bouw

- De server stuurt van de vloot van de ander enkel de gezonken schepen en per schot raak of mis. De rest komt pas als het spel gedaan is.
- De server aanvaardt een vloot enkel als elk schip recht en binnen de zee ligt en niets overlapt.
- De computer weet niet meer dan een speler. Hij telt voor elk vak op hoeveel manieren er nog een schip kan liggen, en kiest soms zomaar een vak, zodat hij te verslaan is. Dezelfde telling maakt de vakken donker bij de instelling.
- Alles werkt met het toetsenbord en zonder internet, en past op een telefoon zonder scrollen.

## Overwogen

1. **Vloot willekeurig klaar, daarna zelf schikken** (gekozen): wie haast heeft, tikt één keer.
2. Schepen één voor één plaatsen: vertrouwd van het bordspel, maar vijf keer kiezen en draaien voor elk spel.
3. Beide zeeën even groot: op een telefoon worden de vakken dan te klein om op te tikken.

## Niet

Meer dan twee spelers, mijnen of andere wapens, en een tijdslimiet bij het klaarzetten.
