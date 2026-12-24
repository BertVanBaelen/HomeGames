# HomeGames: ontwerp

## Bedoeling

Een speelse website met spelletjes voor gezin en vrienden, die als add-on op Home Assistant draait. De beheerder kiest in de add-on-instellingen de poort en de e-mailadressen die erin mogen. Spelers bevestigen hun adres één keer met een code per e-mail, loggen daarna in met een passkey en spelen alleen of met twee, elk op een eigen toestel.

De goedgekeurde mockup (stijl, schermen en animaties) staat in `docs/mockup/` en is het visuele voorbeeld voor de bouw. Waar dit document en de mockup verschillen, geldt dit document.

## Doelen

- Vijf spelletjes: OXO, Uno, 4 op een rij, Vlaggen raden en Landen raden.
- Elk spel kan alleen en met twee ingelogde spelers tegelijk.
- Speels en geanimeerd, op telefoon, tablet en pc.
- In de instellingen staan alleen de poort, de e-mailadressen en de gegevens om mail te versturen.
- Alleen wie de mailbox van een adres op de lijst kan lezen, kan er een passkey voor maken.
- De server bewaakt de regels: een speler kan niet valsspelen en ziet nooit de kaarten van de ander.

## Niet in deze versie

- Meer dan twee spelers, chat, ranglijsten of een geschiedenis.
- Spelen via `http://<ip>:<poort>`.
- Andere talen dan Nederlands.
- Andere e-mails dan de code, en andere mailproviders dan Resend.
- Een scherm om passkeys te beheren.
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

Voor de eerste aanmelding koos Bert een code per e-mail via zijn Resend-account, gevolgd door een passkey. Afgevallen: "wie als eerste komt, maakt de passkey" (iemand anders kan een adres inpikken) en een eenmalige link die de beheerder zelf doorstuurt (meer werk voor de beheerder).

## Techniek

- Eén TypeScript-project met één `package.json`: `src/shared` (berichten en types), `src/server` en `src/web`. Node 26 voert de TypeScript van de server rechtstreeks uit; alleen de website wordt gebouwd, met Vite.
- **Server:** Fastify met `@fastify/static`, `@fastify/cookie`, `@fastify/rate-limit` en `@fastify/websocket`, `@simplewebauthn/server`, en `node:sqlite` in `/data`.
- **Website:** React, Tailwind met daisyUI, Motion, `canvas-confetti` en `@simplewebauthn/browser`. De lettertypes Fredoka en Nunito komen uit `@fontsource`; de site haalt niets op bij andere servers.
- **Mail:** één `fetch` naar `https://api.resend.com/emails`, zonder extra bibliotheek. Resend weigert verzoeken zonder `User-Agent`, dus de app stuurt die mee. De mail heeft de kleuren van de site en een getekend spelbord, zonder afbeeldingen of links, en ook een versie met alleen tekst.
- **Vlaggen:** `flag-icons`, alleen op de server. Landnamen komen uit `Intl.DisplayNames('nl')`.

## Instellingen in Home Assistant

- **Poort:** het standaard netwerkveld van de add-on. In de container luistert de app op 8080; de voorgestelde poort is 8095.
- **`emails`:** een lijst van e-mailadressen (`email` in het schema), standaard leeg. Hoofdletters en spaties eromheen tellen niet mee.

- **`resend_api_key`:** de sleutel van Resend, als wachtwoordveld. De app schrijft die nooit in het log. `DOCS.md` raadt een sleutel aan die alleen mag versturen, en vermeldt dat de e-mailadressen van spelers langs Resend gaan.
- **`mail_from`:** het afzenderadres, op een domein dat in Resend geverifieerd is.

De beheerder vult de sleutel zelf in Home Assistant in. Ontbreekt een van beide mailvelden, dan start de app wel en blijven bestaande passkeys werken, maar het aanmaakscherm zegt dat aanmelden nog niet kan en het log zegt waarom.

Wijzigingen gelden na een herstart van de add-on. Bij het starten verwijdert de app de passkeys en de sessies van elk adres dat niet meer op de lijst staat. Zo sluit je iemand buiten, of trek je de passkeys van een gestolen toestel in. Kan de app `/data/options.json` niet lezen, dan start ze niet en verwijdert ze niets. Na een tikfout in de lijst vraagt de speler gewoon een nieuwe code.

De add-on krijgt een `watchdog` op `/healthz` en ondersteunt `amd64` en `aarch64`.

## Inloggen

**Eerste keer op een toestel.**
1. De speler vult een e-mailadres in en tikt op "Stuur mij een code".
2. Het volgende scherm is altijd hetzelfde, of het adres nu op de lijst staat of niet: "Staat dit adres op de lijst, dan krijg je een mail met een code." De app antwoordt voordat ze de mail verstuurt, zodat ook de snelheid niets verraadt.
3. De speler vult de code van 6 cijfers in. Wie hier voor het eerst komt, kiest een naam (1 tot 20 tekens). Andere spelers zien alleen die naam.
4. Het toestel maakt de passkey en de speler is ingelogd.

**Daarna.** Eén knop, "Inloggen met passkey", zonder e-mailadres of code (de passkey is een *discoverable credential*).

**Nieuw toestel of passkey kwijt.** Dezelfde stappen als de eerste keer. Een adres kan dus meerdere passkeys hebben, en de naam blijft bewaard. Dit geldt ook als de domeinnaam van de tunnel verandert: een passkey hoort bij één domeinnaam, dus de app bewaart die erbij.

**Regels**
- Een code geldt 10 minuten, werkt één keer en vervalt na 5 foute pogingen. Een nieuwe code maakt de vorige in dezelfde browser ongeldig. De mail bevat alleen de code, geen link. De server houdt alleen de hash bij, in het geheugen: na een herstart vraag je een nieuwe code.
- Een code werkt alleen in de browser die ze aanvroeg (via een tijdelijke cookie), en geeft enkel recht op het maken van een passkey, niet op inloggen.
- Per adres verstuurt de app hoogstens één code per minuut en vijf per uur.
- Mislukt het versturen, dan komt dat in het log, zonder het volledige e-mailadres. Het scherm raadt aan de spammap te bekijken of de beheerder te vragen.
- Gebruikersverificatie (vinger, gezicht of pincode) is verplicht, bij aanmaken en bij inloggen.
- Het domein komt uit de `Host` van het verzoek, zodat er geen extra instelling nodig is. Alleen `https` wordt aanvaard (de tunnel meldt dat in `X-Forwarded-Proto`), behalve op `localhost` tijdens het ontwikkelen en voor `/healthz`, dat Home Assistant rechtstreeks via http opvraagt.
- Een challenge werkt één keer en vervalt na 5 minuten.
- De sessie duurt 30 dagen: een willekeurig token in een cookie met `HttpOnly`, `Secure` en `SameSite=Lax`. De database bewaart alleen de hash.
- Verzoeken die iets wijzigen en de WebSocket-verbinding worden geweigerd als `Origin` niet bij `Host` past.
- De inlogadressen hebben een limiet van 60 verzoeken per minuut per internetadres, want een heel gezin deelt er één. Het adres van de bezoeker komt uit `CF-Connecting-IP`, met het verbindingsadres als terugval. Wie op het thuisnetwerk zit, kan die limiet omzeilen; dat is aanvaard, want een passkey is niet te raden en de codes hebben een eigen limiet per adres.
- Alle antwoorden krijgen een strenge Content Security Policy en de gebruikelijke beveiligingsheaders.

## Lobby en samen spelen

- De lobby toont de vijf spellen. Tik op een spel en kies: alleen spelen, of samen met iemand die online is. De lijst toont alle andere spelers met een passkey: *Online*, *Speelt* of *Niet online*.
- De ander krijgt een uitnodiging met "Speel mee" en "Nu niet". Bij "Speel mee" start het spel vanzelf, na een korte animatie met beide spelers. Een uitnodiging vervalt na 60 seconden of als een van beiden weggaat.
- Een speler heeft hoogstens één uitnodiging (verstuurd of ontvangen) en één spel tegelijk. Wie bezet is, kan niet uitgenodigd worden.
- Dezelfde speler op twee toestellen ziet op beide hetzelfde spel.
- Iemand zonder account kan als gast meespelen met een spelcode: zie [het ontwerp voor gasten](2026-12-23-gasten-design.md).
- Valt de verbinding weg, dan verbindt de site vanzelf opnieuw en gaat het spel verder. Een spel met twee wacht 60 seconden op de speler die weg is en stopt dan met een melding; niemand wint. Een spel alleen loopt op het toestel zelf: zie [het ontwerp van de app](2026-12-24-app-design.md).
- De server en de site sturen elkaar elke 5 seconden een teken. Blijft een toestel 12 seconden stil, dan geldt het als weg en wacht het spel.
- Wie op "Lobby" tikt tijdens een spel, stopt het spel. De tegenstander ziet dat.
- Na afloop kunnen beide spelers "Nog een keer" kiezen; het nieuwe spel start als beiden dat doen. Wie begint, wisselt per spel. De stand telt door zolang ze samen blijven.

## Spelregels

Voor elk spel met twee bepaalt de server alles; een spel alleen loopt met dezelfde regels op het toestel. Dat gaat over alles: het begin, de geldige zetten, de uitslag, de zetten van de computer en wat elke speler te zien krijgt. De computer heeft één niveau dat goed speelt maar te verslaan is, en wacht ongeveer een seconde voor elke zet.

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
- Je kiest vooraf een gebied (zie hieronder). Ook de foute antwoorden komen dan uit dat gebied.
- Het antwoord is niet in de pagina te vinden: het adres van de vlag bevat geen landcode, en de server vervangt de namen in het SVG-bestand waar de code in staat.

**Landen raden.** Toegevoegd op 23 december 2026 op vraag van Bert. Per ronde 10 landen die je op een wereldkaart aanduidt.

- Je tikt een land aan en bevestigt met "Dit is het". Tot dan kun je van gedacht veranderen, in- en uitzoomen en slepen.
- Een land is juist of fout; in de buurt telt niet. Daarna kleurt het juiste land groen, zoomt de kaart ernaartoe en zie je welk land jij en de ander kozen.
- Kleine landen hebben een stip die even groot blijft, tot je ver genoeg ingezoomd bent. In zee vlak naast een stip of eiland tikken telt ook.
- Samen heb je 30 seconden per land; verder gelden de regels van Vlaggen raden.
- De kaart komt uit Natural Earth (publiek domein), in de projectie van Google Maps. `scripts/world.ts` maakt er één klein bestand van. Gebieden die niet bij de 195 landen horen, zijn grijs en niet te kiezen. De grenzen volgen de Verenigde Naties: de Krim hoort bij Oekraïne en de Westelijke Sahara niet bij Marokko.
- Komt het bestand met de kaart niet aan, dan zegt het spel dat en kun je opnieuw proberen.

**Gebied kiezen.** Bij Vlaggen raden en Landen raden kies je de hele wereld, een van de zes continenten of een van de elf regio's. De uitnodiging en het spel tonen het gebied, en "Nog een keer" houdt het. Elk gebied heeft minstens 10 landen. Elk land hoort bij één continent: Rusland bij Europa, Turkije en de Kaukasus bij Azië, Cyprus bij Europa.

## Uiterlijk

- De stijl van de mockup: per spel een eigen kleur (OXO rood, Uno geel, 4 op een rij blauw, Vlaggen groen, Landen paars), dikke knoppen, Fredoka voor titels en Nunito voor tekst.
- **Telefoon:** zoals de mockup. **Tablet en pc:** dezelfde schermen gecentreerd; de lobby toont de vijf spellen naast elkaar en het bord groeit tot ongeveer 480 pixels. De wereldkaart wordt ongeveer 1000 pixels breed.
- **Animaties:** vallende schijven, vliegende kaarten, opspringende tekens, een wiebelende winnende rij en confetti bij winst. Een zet verschijnt meteen; de animatie loopt daarna.
- Staat "minder beweging" aan op het toestel, dan vallen de bewegingen en de confetti weg.
- Alles is te bedienen met toetsenbord en schermlezer, tikvlakken zijn minstens 44 pixels, en kleur is nooit het enige verschil: Uno-kaarten tonen ook hun kleurnaam aan de schermlezer. Vlaggen raden en Landen raden zijn de uitzondering voor de schermlezer: een beschreven vlag of kaart geeft het antwoord weg. De kaart is wel met het toetsenbord te bedienen.
- **Fouten:** bij een verbroken verbinding toont de site "Verbinding kwijt, ik probeer opnieuw", zonder het spel te sluiten. Een ongeldige zet verandert niets.

## Testen

- **Spelregels:** geautomatiseerde tests per spel, ook met honderden willekeurige spellen tot het einde.
- **Inloggen:** adres niet op de lijst (zelfde antwoord, geen mail), verkeerde, verlopen en al gebruikte code, te veel pogingen, code in een andere browser, limiet per adres, verlopen challenge, verkeerd domein, adres van de lijst gehaald, Resend geeft een fout. De tests gebruiken een nagebootste Resend en versturen nooit echte mail.
- **Geheimen:** een test controleert dat Uno-kaarten van de ander en het juiste vlagantwoord nooit naar de browser gaan voordat dat mag, ook niet in het vlagbestand zelf.
- **Twee spelers:** een browsertest met twee sessies en virtuele passkeys, van uitnodiging tot uitslag, ook met een verbroken verbinding.
- **Image:** GitHub Actions bouwt de image, start ze en controleert `/healthz`.
- **Door Bert:** installeren in Home Assistant, de tunnel en de Resend-sleutel instellen, een echte code ontvangen, en passkeys op echte telefoons.

## Uitbrengen

`repository.yaml` en de add-on-map `homegames/` met `config.yaml`, `Dockerfile`, `DOCS.md`, `CHANGELOG.md`, icoon en Nederlandse en Engelse vertalingen van de instellingen. Staat er op `main` een nieuwe versie in `config.yaml` en slagen alle controles, dan stuurt GitHub Actions de image voor beide architecturen naar `ghcr.io/bertvanbaelen/homegames` en maakt het de versietag, zoals bij Home AI. Bert zet dat pakket één keer op publiek.

## Vrij voor de bouwer

De indeling van modules en berichten, de databasetabellen, de precieze tijden en curves van animaties, en de teksten die niet in de mockup of hier staan.
