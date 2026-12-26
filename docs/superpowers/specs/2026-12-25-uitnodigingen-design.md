# HomeGames: uitnodigen voor later, met meldingen — ontwerp

## Bedoeling

Een speler nodigt een andere uit voor een spel over een paar minuten ("over een kwartier een rondje Uno"), ook als de ander de site niet open heeft. De ander krijgt een melding op het toestel en zegt ja of nee. De uitnodiger hoort het antwoord, en vlak voor het uur krijgen beiden een herinnering.

Dit vervangt "meldingen op je telefoon" onder *Niet in deze versie* in [het ontwerp van de app](2026-12-24-app-design.md).

## Doelen

- Uitnodigen voor over 5, 15, 30 of 60 minuten, voor elk spel.
- Accepteren of afwijzen vanaf de melding zelf waar het toestel dat kan, anders met één tik extra in de app.
- De uitnodiger krijgt een melding met het antwoord.
- Bij een aanvaarde afspraak krijgen beiden 5 minuten vooraf een herinnering.
- Op het uur kom je samen in het spel zonder opnieuw te moeten uitnodigen.

## Niet in deze versie

- Een eigen berichttekst of chat.
- Een vrij gekozen uur of datum, of afspraken die terugkomen.
- Meer dan twee spelers, of één uitnodiging naar meerdere spelers tegelijk.
- Gasten inplannen. Een gast is er alleen nu.
- Meldingen voor iets anders, zoals een uitnodiging voor **Nu** of "jij bent aan zet".
- E-mail als reserve voor wie geen meldingen aan heeft.

## Dit mag niet gebeuren

- Een melding op een toestel waarop die speler op **Uitloggen** tikte.
- Twee herinneringen voor dezelfde afspraak, of een herinnering voor een geannuleerde.
- Een antwoord vanaf een oude melding dat een geannuleerde of verlopen afspraak weer tot leven brengt.
- Een storing bij een meldingsdienst die een lopend spel of de server stoort.
- Een e-mailadres in een melding.

## Randvoorwaarden

- De repo is publiek: geen e-mailadressen, domeinnamen of geheimen in code, tests of documentatie.
- Geen nieuwe verplichte instelling in de add-on, anders blokkeert de update.
- Op iPhone en iPad werken meldingen van een website enkel als de app op het beginscherm staat (iOS 16.4 of nieuwer), en op de melding staan geen knoppen.
- De add-on moet naar buiten kunnen: de meldingen lopen via de diensten van Google, Apple, Mozilla of Microsoft. De inhoud is versleuteld.
- De server blijft beslissen. Wat van een toestel komt, wordt nagekeken.

## Aanpak

| Manier | Voor | Tegen |
|---|---|---|
| **Web push vanuit HomeGames** (gekozen) | Werkt voor iedereen op de spelerslijst, zonder extra app. | Op iPhone geen knoppen op de melding, en de app moet op het beginscherm staan. |
| Via de Home Assistant-app | Knoppen ook op iPhone. | Alleen voor wie die app aan dit Home Assistant gekoppeld heeft, en HomeGames moet weten welk toestel bij welke speler hoort. |
| E-mail via Resend | Niets te installeren. | Te traag voor een snel antwoord. |

Gekozen op 2026-12-25: meldingen vanuit HomeGames zelf.

## Zo werkt het

### Meldingen aanzetten

- In de lobby staat rechtsboven een belletje, **Meldingen aanzetten**. Eén keer per toestel; het toestel vraagt daarna zelf om toestemming.
- Het belletje staat er enkel als het nodig is (gewijzigd op 26 december 2026 op vraag van Bert): niet als de meldingen al aanstaan of geweigerd zijn, en niet waar het toch niet kan. Een korte melding zegt hoe het afliep.
- Op iPhone en iPad buiten de app staat er enkel de knop om de app te downloaden. Het venster daarvan zegt dat meldingen enkel in de app komen.
- **Uitloggen** zet de meldingen op dat toestel uit. Een adres van de lijst halen wist alles van die speler.
- Een login verloopt na 30 dagen; de meldingen blijven dan wel komen. Antwoorden opent eerst het inlogscherm.
- Wie op meerdere toestellen meldingen aan heeft, krijgt ze op allemaal.

### Uitnodigen

In het venster van een spel staat **Wanneer?** met **Nu**, **5**, **15**, **30** en **60 min**.

- **Nu** is de standaard en werkt precies zoals vandaag.
- Bij een later tijdstip kun je elke andere speler kiezen, ook wie niet online is of bezig is. Gasten staan er niet bij.
- Naast een naam zonder meldingen staat **meldingen uit**. Uitnodigen mag; die speler ziet het bij het openen van de site.
- Versie en gebied kies je zoals vandaag en reizen mee.
- Tussen twee spelers staat hoogstens één afspraak tegelijk, ongeacht wie ze voorstelde. Met verschillende spelers kunnen er meerdere zijn.

### Antwoorden

- De genodigde kiest **Accepteren** of **Afwijzen**, op de melding of in de app.
- In de app staat een binnengekomen uitnodiging onderaan elk scherm, ook tijdens een spel. Zo vindt ook wie op een iPhone de melding aantikt meteen de knoppen.
- Lukt antwoorden vanaf de melding niet (niet meer ingelogd, geen verbinding), dan opent de app.
- Is de afspraak intussen weg of al beantwoord, dan zegt de melding dat en verandert er niets.
- Zonder antwoord voor het uur vervalt de uitnodiging.

### De afspraak

In de lobby staat per afspraak een kaart:

```
┌──────────────────────────────────┐
│ Uno met Lotte        om 20:15    │
│ Nog 12 minuten                   │
│ [ Start ]            [ Annuleren]│
└──────────────────────────────────┘
```

- Zolang er geen antwoord is, toont de kaart van de uitnodiger "Wacht op antwoord" in plaats van **Start**.
- **Start** werkt zodra beiden de site open hebben en geen ander spel bezig is. Ook al voor het uur. Eén tik volstaat; het spel opent bij allebei. Anders zegt de kaart waarom niet.
- Elk van beiden kan annuleren. Een genodigde die nog niet antwoordde, wijst af.
- Een kwartier na het uur verdwijnt een afspraak die niet gestart is, zonder melding.
- Komt er een einde aan, dan blijft op de kaart staan waarom: **Lotte doet niet mee**, **Lotte heeft niet geantwoord** (bij de uitnodiger) of **Lotte heeft geannuleerd** (bij de ander). Zo weet ook wie geen meldingen heeft het. De kaart verdwijnt als je ze wegtikt, of een kwartier na het uur, en telt niet mee als afspraak tussen die twee.
- Afspraken overleven een herstart en een back-up van de add-on.

## De meldingen

| Wanneer | Naar wie | Tekst (voorbeeld) | Knoppen |
|---|---|---|---|
| Uitnodiging | genodigde | Lotte wil om 20:15 Uno spelen | Accepteren, Afwijzen |
| Aanvaard | uitnodiger | Lotte doet mee: Uno om 20:15 | |
| Afgewezen | uitnodiger | Lotte doet niet mee om 20:15 | |
| Niet beantwoord | uitnodiger | Lotte heeft niet geantwoord | |
| 5 minuten vooraf | beiden | Over 5 minuten Uno met Lotte | |
| Geannuleerd | de ander | Lotte heeft Uno om 20:15 geannuleerd | |

- Het uur is dat van het toestel dat de melding toont.
- Een versie die niet klassiek is en een gebied staan bij de naam van het spel.
- Tikken op een melding opent de app.
- Een latere melding over dezelfde afspraak vervangt de vorige op dat toestel.
- Wordt een afspraak pas aanvaard als er nog 5 minuten of minder zijn, dan komt er geen herinnering. Bij **5 min** is er dus nooit een.
- Na een herstart gaat een gemiste herinnering nog weg zolang het uur niet voorbij is.

## Techniek

- Web push met VAPID, verstuurd met het pakket `web-push`. De sleutels maakt de server bij de eerste start en bewaart ze in de database. Als contactadres voor de meldingsdiensten geldt het https-adres van de site.
- Twee nieuwe tabellen: de aangemelde toestellen en de afspraken. Beide verdwijnen met de speler.
- De bestaande service worker (vite-plugin-pwa) laadt via `importScripts` een klein script dat meldingen toont en tikken afhandelt. Elke push toont een melding, ook als de site open is, omdat iOS dat eist.
- Antwoorden vanaf een melding gaat met een gewone aanvraag met de sessiecookie. De controle op herkomst blijft gelden.
- Het adres dat een toestel aanmeldt, moet https zijn en bij een bekende meldingsdienst horen, zodat de server niet naar willekeurige adressen te sturen is.
- Een toestel dat de dienst niet meer kent (404 of 410), wordt gewist.
- De eerstvolgende vrije versie, met een regel in het changelog en uitleg in `homegames/DOCS.md`.

## Testen

- De regels van een afspraak (antwoorden, verlopen, herinneren, herstart) met een nagebootste klok en verzender.
- De grenzen: een gast, een vreemd meldingsadres, een antwoord van iemand anders dan de genodigde.
- In de browser: inplannen, aanvaarden in de app en starten, met twee spelers.
- Met de hand op een echte Android en een echte iPhone: een melding, de knoppen en de herinnering. Dat kan niet automatisch.

## Aan de bouwer

De opmaak van knoppen en kaarten, de exacte teksten, de indeling in bestanden en of de site zelf via de websocket of via HTTP antwoordt.

## Keuzes die Claude zelf maakte

Niet door de opdrachtgever gevraagd; na te kijken bij het lezen.

- De melding noemt het uur ("om 20:15") in plaats van "over 15 minuten", omdat ze later gelezen kan worden.
- Een binnengekomen uitnodiging is op elk scherm zichtbaar.
- Hoogstens één afspraak per twee spelers.
- Starten mag ook voor het uur.
- Alleen **Uitloggen** en een adres weghalen zetten meldingen uit, een verlopen login niet.
- Een afgewezen, geannuleerde of onbeantwoorde afspraak blijft zichtbaar tot je ze wegtikt.
- Toestelsleutels en adressen worden vanzelf beheerd; er komt geen instelling bij.
- Enkel de meldingsdiensten van Google, Apple, Mozilla en Microsoft worden aanvaard.
