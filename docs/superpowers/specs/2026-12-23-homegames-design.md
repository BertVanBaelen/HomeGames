# HomeGames: ontwerp

## Bedoeling

Een speelse website met spelletjes voor gezin en vrienden, die als add-on op Home Assistant draait. De beheerder kiest in de add-on-instellingen de poort en de e-mailadressen die erin mogen. Spelers loggen in met een passkey en spelen alleen of met twee, elk op een eigen toestel.

De goedgekeurde mockup (stijl, schermen en animaties) staat in `docs/mockup/` en is het visuele voorbeeld voor de bouw. Waar dit document en de mockup verschillen, geldt dit document.

## Doelen

- Vier spelletjes: OXO, Uno, 4 op een rij en Vlaggen raden.
- Elk spel kan alleen en met twee ingelogde spelers tegelijk.
- Speels en geanimeerd, op telefoon, tablet en pc.
- In de instellingen staan alleen de poort en de e-mailadressen.
- De server bewaakt de regels: een speler kan niet valsspelen en ziet nooit de kaarten van de ander.

## Niet in deze versie

- Meer dan twee spelers, chat, ranglijsten of een geschiedenis.
- Spelen zonder internet of via `http://<ip>:<poort>`.
- Andere talen dan Nederlands.
- E-mails versturen.
- Meer dan één passkey per e-mailadres.
- Spellen bewaren over een herstart van de add-on heen.

## Dit mag niet gebeuren

- Een tik voelt traag of een animatie houdt de volgende zet tegen. Elke knop reageert meteen; de zet zelf verschijnt zodra de server hem bevestigt.
- Een speler ziet het e-mailadres van een andere speler.
- Een onleesbaar instellingenbestand wist passkeys.

## Randvoorwaarden

- Passkeys werken alleen via https op een domeinnaam. De beheerder laat een Cloudflare Tunnel naar de gekozen poort wijzen, zoals bij Kaleido en TravelSteps.
- De repo is publiek: geen e-mailadressen, domeinnamen of geheimen in code, tests of documentatie.
- Op de bouwcomputer staat geen Docker. GitHub Actions bouwt en test de image.
- Uno is een merk van Mattel. De app gebruikt eigen kaartontwerpen, zonder logo of nagemaakte kaarten.

## Aanpakken

| Aanpak | Afweging |
|---|---|
| **React + Motion + daisyUI, eigen kleine spelserver** (gekozen door Bert) | Componenten, thema's en animaties zijn kant-en-klaar, en React zit al in de meeste andere projecten. Minder geschikt voor latere actiespelletjes. |
| Phaser | Sterk in effecten en actiespelletjes, maar menu's, login en kaarten moeten grotendeels zelf getekend worden. |
| boardgame.io | Regelt beurten en samenspelen, maar de laatste versie is van november 2022 en de schermen moeten toch zelf gemaakt worden. |

Voor de eerste aanmelding koos Bert "wie op de lijst staat en als eerste komt, maakt de passkey", in plaats van een eenmalige link of een code per e-mail. Het risico dat iemand anders een adres inpikt, is aanvaard en komt in `DOCS.md` te staan, samen met de oplossing.

## Techniek

- Eén TypeScript-project met één `package.json`: `src/shared` (berichten en types), `src/server` en `src/web`. Node 26 voert de TypeScript van de server rechtstreeks uit; alleen de website wordt gebouwd, met Vite.
- **Server:** Fastify met `@fastify/static`, `@fastify/cookie`, `@fastify/rate-limit` en `@fastify/websocket`, `@simplewebauthn/server`, en `node:sqlite` in `/data`.
- **Website:** React, Tailwind met daisyUI, Motion, `canvas-confetti` en `@simplewebauthn/browser`. De lettertypes Fredoka en Nunito komen uit `@fontsource`; de site haalt niets op bij andere servers.
- **Vlaggen:** `flag-icons`, alleen op de server. Landnamen komen uit `Intl.DisplayNames('nl')`.

## Instellingen in Home Assistant

- **Poort:** het standaard netwerkveld van de add-on. In de container luistert de app op 8080; de voorgestelde poort is 8095.
- **`emails`:** een lijst van e-mailadressen (`email` in het schema), standaard leeg. Hoofdletters en spaties eromheen tellen niet mee.

Wijzigingen gelden na een herstart van de add-on. Bij het starten verwijdert de app de passkey en de sessies van elk adres dat niet meer op de lijst staat. Kan de app `/data/options.json` niet lezen, dan start ze niet en verwijdert ze niets.

Een passkey kwijt of een adres ingepikt: adres weghalen, herstarten, adres terugzetten, herstarten. Het gevolg is dat ook een tikfout in een adres die passkey wist. Dat is aanvaard: de speler maakt een nieuwe passkey en verliest verder niets.

Een passkey hoort bij één domeinnaam. Verandert de domeinnaam van de tunnel, dan moet elke speler opnieuw beginnen: lijst leegmaken, herstarten, lijst terugzetten, herstarten. Dat komt in `DOCS.md` te staan.

De add-on krijgt een `watchdog` op `/healthz` en ondersteunt `amd64` en `aarch64`.

## Inloggen

**Eerste keer.** De speler vult een naam (1 tot 20 tekens) en een e-mailadres in en maakt een passkey. Andere spelers zien alleen die naam. Staat het adres niet op de lijst, of heeft het al een passkey, dan verschijnt in beide gevallen: "Met dit adres kun je geen passkey maken. Vraag de beheerder om je toe te voegen." De database dwingt één passkey per adres af, ook als twee mensen het tegelijk proberen.

**Daarna.** Eén knop, "Inloggen met passkey", zonder e-mailadres (de passkey is een *discoverable credential*). Op een pc zonder die passkey kan de speler de telefoon gebruiken via de QR-code van de browser. Andersom werkt dat niet, dus het aanmaakscherm raadt aan om de passkey op de telefoon te maken.

**Regels**
- Gebruikersverificatie (vinger, gezicht of pincode) is verplicht, bij aanmaken en bij inloggen.
- Het domein komt uit de `Host` van het verzoek, zodat er geen extra instelling nodig is. Alleen `https` wordt aanvaard (de tunnel meldt dat in `X-Forwarded-Proto`), behalve op `localhost` tijdens het ontwikkelen en voor `/healthz`, dat Home Assistant rechtstreeks via http opvraagt.
- Een challenge werkt één keer en vervalt na 5 minuten.
- De sessie duurt 30 dagen: een willekeurig token in een cookie met `HttpOnly`, `Secure` en `SameSite=Lax`. De database bewaart alleen de hash.
- Verzoeken die iets wijzigen en de WebSocket-verbinding worden geweigerd als `Origin` niet bij `Host` past.
- De inlogadressen hebben een limiet van 20 verzoeken per minuut per bezoeker. Het adres van de bezoeker komt uit `CF-Connecting-IP`, met het verbindingsadres als terugval. Wie op het thuisnetwerk zit, kan die limiet omzeilen; dat is aanvaard, want een passkey is niet te raden.
- Alle antwoorden krijgen een strenge Content Security Policy en de gebruikelijke beveiligingsheaders.

## Lobby en samen spelen

- De lobby toont de vier spellen. Tik op een spel en kies: alleen spelen, of samen met iemand die online is. De lijst toont alle andere spelers met een passkey: *Online*, *Speelt* of *Niet online*.
- De ander krijgt een uitnodiging met "Speel mee" en "Nu niet". Bij "Speel mee" start het spel vanzelf, na een korte animatie met beide spelers. Een uitnodiging vervalt na 60 seconden of als een van beiden weggaat.
- Een speler heeft hoogstens één uitnodiging (verstuurd of ontvangen) en één spel tegelijk. Wie bezet is, kan niet uitgenodigd worden.
- Dezelfde speler op twee toestellen ziet op beide hetzelfde spel.
- Valt de verbinding weg, dan verbindt de site vanzelf opnieuw en gaat het spel verder. Een spel met twee wacht 60 seconden op de speler die weg is en stopt dan met een melding; niemand wint. Een spel alleen blijft 30 minuten klaarstaan.
- De server en de site sturen elkaar elke 30 seconden een teken, omdat Cloudflare stille verbindingen sluit.
- Wie op "Lobby" tikt tijdens een spel, stopt het spel. De tegenstander ziet dat.
- Na afloop kunnen beide spelers "Nog een keer" kiezen; het nieuwe spel start als beiden dat doen. Wie begint, wisselt per spel. De stand telt door zolang ze samen blijven.

## Spelregels

Voor elk spel bepaalt de server alles: het begin, de geldige zetten, de uitslag, de zetten van de computer en wat elke speler te zien krijgt. De computer heeft één niveau dat goed speelt maar te verslaan is, en wacht ongeveer een seconde voor elke zet.

**OXO.** 3 bij 3, drie op een rij wint, een vol bord is gelijkspel. De computer wint of blokkeert als dat kan; anders kiest ze in 3 van de 10 gevallen willekeurig en verder de beste zet.

**4 op een rij.** 7 kolommen, 6 rijen, vier op een rij (ook schuin) wint, een vol bord is gelijkspel. De computer wint of blokkeert als dat kan, vermijdt zetten die de speler meteen laten winnen, en kiest verder liefst het midden, met wat toeval.

**Uno.** Het volledige pak van 108 kaarten, 7 kaarten elk.
- Je legt een kaart met dezelfde kleur, hetzelfde cijfer of hetzelfde symbool, of een keuzekaart.
- "Sla een beurt over" en "keer om" betekenen met twee hetzelfde: jij bent opnieuw.
- Bij +2 en +4 pakt de ander kaarten en verliest die beurt. Stapelen kan niet.
- +4 mag alleen als je geen kaart van de huidige kleur hebt. Uitdagen zit er niet in.
- Kun of wil je niet leggen, dan pak je één kaart. Die mag je meteen leggen als ze past; anders is je beurt voorbij.
- De eerste open kaart is altijd een cijfer.
- Is de stapel op, dan wordt de aflegstapel geschud, behalve de bovenste kaart. Zijn er dan nog geen kaarten, dan gaat de beurt gewoon door.
- "Uno!" gaat vanzelf bij de voorlaatste kaart; er is geen straf voor vergeten.
- Wie het eerst geen kaarten meer heeft, wint. Er zijn geen punten.
- Je ziet van de ander alleen het aantal kaarten.

**Vlaggen raden.** Per ronde 10 verschillende vlaggen, elk met vier landen.
- De 193 leden van de Verenigde Naties, plus Vaticaanstad en Palestina (Node noemt dat laatste "Palestijnse gebieden"; de app overschrijft die naam).
- Vlaggen die bijna niet te onderscheiden zijn, staan nooit samen bij de antwoorden: Tsjaad en Roemenië, Indonesië en Monaco, Nederland en Luxemburg.
- Alleen: geen tijdslimiet; aan het eind zie je hoeveel je er juist had.
- Samen: beiden krijgen dezelfde vlag en hebben 20 seconden, met een aflopende balk. De volgende vlag komt als beiden geantwoord hebben of de tijd om is. Wat de ander koos, zie je pas daarna. Wie er de meeste juist heeft, wint; gelijk is gelijkspel.
- Valt een speler weg, dan stopt de klok. Komt die terug, dan begint de tijd voor deze vlag opnieuw.
- Het antwoord is niet in de pagina te vinden: het adres van de vlag bevat geen landcode, en de server vervangt de namen in het SVG-bestand waar de code in staat.

## Uiterlijk

- De stijl van de mockup: per spel een eigen kleur (OXO rood, Uno geel, 4 op een rij blauw, Vlaggen groen), dikke knoppen, Fredoka voor titels en Nunito voor tekst.
- **Telefoon:** zoals de mockup. **Tablet en pc:** dezelfde schermen gecentreerd; de lobby toont de vier spellen naast elkaar en het bord groeit tot ongeveer 480 pixels.
- **Animaties:** vallende schijven, vliegende kaarten, opspringende tekens, een wiebelende winnende rij en confetti bij winst. Een zet verschijnt meteen; de animatie loopt daarna.
- Staat "minder beweging" aan op het toestel, dan vallen de bewegingen en de confetti weg.
- Alles is te bedienen met toetsenbord en schermlezer, tikvlakken zijn minstens 44 pixels, en kleur is nooit het enige verschil: Uno-kaarten tonen ook hun kleurnaam aan de schermlezer. Vlaggen raden is de uitzondering: een beschreven vlag geeft het antwoord weg.
- **Fouten:** bij een verbroken verbinding toont de site "Verbinding kwijt, ik probeer opnieuw", zonder het spel te sluiten. Een ongeldige zet verandert niets.

## Testen

- **Spelregels:** geautomatiseerde tests per spel, ook met honderden willekeurige spellen tot het einde.
- **Inloggen:** adres niet op de lijst, adres al bezet, twee tegelijk, verlopen challenge, verkeerd domein, adres van de lijst gehaald.
- **Geheimen:** een test controleert dat Uno-kaarten van de ander en het juiste vlagantwoord nooit naar de browser gaan voordat dat mag, ook niet in het vlagbestand zelf.
- **Twee spelers:** een browsertest met twee sessies en virtuele passkeys, van uitnodiging tot uitslag, ook met een verbroken verbinding.
- **Image:** GitHub Actions bouwt de image, start ze en controleert `/healthz`.
- **Door Bert:** installeren in Home Assistant, de tunnel instellen, en passkeys op echte telefoons.

## Uitbrengen

`repository.yaml` en de add-on-map `homegames/` met `config.yaml`, `Dockerfile`, `DOCS.md`, `CHANGELOG.md`, icoon en Nederlandse en Engelse vertalingen van de instellingen. Een versietag laat GitHub Actions de image voor beide architecturen naar `ghcr.io/bertvanbaelen/homegames` sturen. Bert zet dat pakket één keer op publiek.

## Vrij voor de bouwer

De indeling van modules en berichten, de databasetabellen, de precieze tijden en curves van animaties, en de teksten die niet in de mockup of hier staan.
