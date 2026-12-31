# HomeGames

Een website met spelletjes: OXO, Uno, 4 op een rij, Zeeslag, Minigolf, Vlaggen raden en Landen raden. Je speelt alleen of met twee. Uno, Minigolf, Vlaggen raden en Landen raden kun je ook met een hele groep spelen, elk op een eigen toestel.

## Wat je nodig hebt

- **Een domeinnaam met https**, bijvoorbeeld via een Cloudflare Tunnel. Passkeys werken niet op `http://<ip-adres>:8095`; dat ligt aan de browser.
- **Een account bij [Resend](https://resend.com)** met een geverifieerd domein, om de codes te versturen.

## Instellen

1. Maak in Resend een sleutel met alleen *Sending access*.
2. Vul op het tabblad **Configuratie** in:
   - **E-mailadressen van de spelers**: wie mag inloggen.
   - **Resend-sleutel** en **Afzender van de mails**, bijvoorbeeld `HomeGames <spelletjes@voorbeeld.be>`.
   - Onder **Netwerk**: de poort van de website, standaard 8095.
3. Laat je tunnel naar `http://<ip-adres van Home Assistant>:8095` wijzen.
4. Start de add-on en open je domeinnaam.

Herstart de add-on na elke wijziging.

## De eerste keer op een toestel

Kies **Eerste keer op dit toestel?**, vul je e-mailadres in en daarna de code uit de mail. Dan maak je een passkey. Vanaf dan log je in met je vingerafdruk, gezicht of pincode. Je kunt op elk toestel een eigen passkey maken.

## Versies en instellingen

Tik in de lobby op een spel en dan op **Instellingen**. Je kiest er twee dingen:

**Welke versie?** Klassiek, of een van deze:

| Spel | Versies |
|---|---|
| OXO | **Groot bord:** 5 op 5, vier op een rij wint. **Omgekeerd:** wie drie op een rij maakt, verliest. **Verdwijnen:** bij je vierde teken verdwijnt je oudste. |
| Uno | **Gek:** vier keer zoveel +2 en +4. **Drie kleuren:** zonder geel. **Snel:** beginnen met 4 kaarten. **Rustig:** enkel cijfers en "kies een kleur". |
| 4 op een rij | **Vijf op een rij:** op een groter bord. **Omgekeerd:** wie vier op een rij maakt, verliest. |
| Zeeslag | **Klein:** 7 op 7 met drie schepen. **Doorschieten:** na een treffer mag je nog eens. **Salvo:** per beurt zoveel schoten als je nog schepen hebt. **Sonar:** een misser toont hoeveel vakken eromheen een schip hebben. **Realistisch:** Klassiek op een echte zee met echte oorlogsschepen, die iets langer laadt. |
| Minigolf | **Lang:** vijf holes in plaats van drie. **IJs:** de bal glijdt veel verder door. **Maan:** de bal springt hoger en verder. |
| Vlaggen raden | **Bliksem:** 5 seconden per vlag. **Zwart-wit:** de kleuren komen pas bij het antwoord. **Kies de vlag:** kies uit vier vlaggen. |
| Landen raden | **Bliksem:** 10 seconden per land. **Vlaggenjacht:** zoek het land bij een vlag. **Hoofdsteden:** zoek het land bij een hoofdstad. |

Speel je samen, dan geldt de versie van wie uitnodigt. De anderen zien ze in de uitnodiging.

**Enkel voor jou** gaat over hoe jij speelt, bijvoorbeeld of speelbare Uno-kaarten omhoog springen, of je een tip wilt. Bij een kleine regio is er geen tip over waar het land ligt. Deze keuzes kun je ook tijdens het spel veranderen, met de knop rechts bovenaan. De ander merkt er niets van.

Bij Minigolf kies je of je een richtlijn ziet: een paar stippen voor je pijl, die alleen de richting tonen. Die staat aan. Je kunt ook een rustige camera kiezen, die van bovenaf kijkt. Vraagt je toestel om minder beweging, dan kijkt de camera altijd zo.

Je keuzes blijven bewaard op dat toestel, voor elke speler apart.

## Met een groep

Uno, Minigolf, Vlaggen raden en Landen raden kun je met zoveel spelers spelen als je wilt. In de lobby staat er **Hele groep** bij. De andere spellen zijn voor twee.

1. Tik op het spel. Iedereen die online is, staat al aangevinkt. Tik op een naam om die speler over te slaan.
2. Tik op **Vraag … spelers**. Je ziet dan wie meedoet, wie nog nadenkt en wie nu niet wil.
3. Heeft iedereen geantwoord, dan start het spel vanzelf. Wil je niet wachten, tik dan op **Start met …**. Na een minuut start het in elk geval, met wie ja zei.

Bovenaan staat wie eerste is en welke plaats jij hebt. Tik erop om iedereen te zien.

- **Uno:** bovenaan zie je wie aan de beurt is en wie daarna komt. Zijn er drie uit en hebben er nog minstens twee kaarten, dan kiest wie het spel startte: **Verder spelen**, tot er één overblijft, of **Stoppen**. Kiest die niets, dan stopt het na 30 seconden. Denk je langer dan 30 seconden na, dan pak je een kaart en gaat de beurt voort.
- **Vlaggen en Landen raden:** iedereen krijgt dezelfde vraag. Zodra iedereen geantwoord heeft, zie je het antwoord en hoeveel spelers wat kozen.
- **Minigolf:** iedereen speelt tegelijk op dezelfde hole. Hoe dat gaat, lees je bij [Minigolf](#minigolf).
- **Iemand valt weg:** de rest speelt gewoon verder. Wie binnen een minuut terug is, doet weer mee.
- **Stoppen:** stopt een speler, dan speelt de rest verder. Stopt wie het spel startte, dan is het voor iedereen gedaan. Die start ook een volgend spel, met **Nog een keer**.

## Zeeslag

Je vloot ligt al willekeurig klaar. Sleep een schip om het te verplaatsen, tik erop om het te draaien, of tik op **Door elkaar**. Met **Vaar uit** ligt je vloot vast. Zijn jullie allebei klaar, dan begint het spel.

De grote zee is die van de ander: tik een vak aan om te schieten. De kleine zee is die van jou. Boven de grote zee staat welke schepen je nog moet vinden. Een gezonken schip wordt zichtbaar. Wie de hele vloot van de ander laat zinken, wint. Schepen mogen elkaar raken.

Schiet de ander, dan komt jouw zee even groot in beeld, met een rode rand. Duurt een schot je te lang, tik dan op de zee. Heb je op je toestel ingesteld dat je minder beweging wilt, dan zie je enkel wat het schot deed. Kan je toestel de echte zee niet tonen, dan speel je op de gewone zee.

## Minigolf

Een race in 3D: iedereen speelt tegelijk op dezelfde hole, elk op een eigen toestel. Wie over alle holes samen de minste slagen nodig heeft, wint. Sleep op het veld naar achter en laat los: de bal gaat de andere kant op, en harder naarmate je verder sleept. Sleep je terug naar het begin, dan sla je niet. Met het toetsenbord: links en rechts om te richten, omhoog en omlaag voor de kracht, spatie om te slaan.

Je slaat pas opnieuw als je bal stilligt. Komt je bal in het water of van de baan, dan ligt hij na 2 seconden terug waar je sloeg. Dat kost je enkel die ene slag. Ballen botsen niet.

Je bent klaar met een hole als je bal binnen is, of als je 10 slagen gebruikt hebt. Zodra de eerste klaar is, heeft de rest nog 60 seconden. Niet binnen telt als 10 slagen. Ben je klaar, dan kijk je mee met wie nog speelt.

Een race heeft drie holes, waarvan minstens één lange. Bij **Lang** zijn het er vijf, waarvan minstens drie lange. Ze worden altijd allemaal gespeeld. Bij evenveel slagen wint wie in totaal minder tijd nodig had. Is ook die gelijk, dan winnen ze samen.

Er zijn twaalf banen, en elke race kiest er willekeurig:

- **Korte banen:** Heuvel, Brug, Molen, Schans, Bocht en Vulkaan.
- **Lange banen:** Slang, Terrassen, Eilanden, Dubbele molen, Kloof en Bergpas.

Alleen speel je tegen de computer. Die maakt fouten, zodat je kunt winnen. Kijk je even niet of sluit je de app, dan staat alles stil. Daarna gaat de hole verder na een nieuwe 3-2-1.

Speel je met twee en is de ander even weg, dan staat het spel stil, hoogstens een minuut. Komt de ander op tijd terug, dan gaat de hole verder na een nieuwe 3-2-1, en anders stopt het spel. Een bal die nog rolde en in het gat valt, telt gewoon. Een slag die teruggelegd wordt, telt niet.

## Uitnodigen voor later

Tik in de lobby op een spel, kies bij **Wanneer?** 5, 15, 30 of 60 minuten en tik op **Nodig … uit**. Dat kan ook als de ander nu niet op de site is of zelf aan het spelen is. **Nu** werkt zoals altijd.

De ander ziet de vraag in een melding en in de app, met **Accepteren** en **Afwijzen**. De afspraak staat bij jullie allebei onder **Afspraken**. Zodra jullie allebei online zijn en niet aan het spelen, start je ze met **Start**. Dat mag ook vóór het afgesproken uur. Een kwartier na dat uur verdwijnt ze.

Tussen twee spelers staat er hoogstens één afspraak tegelijk. Met **Annuleren** zeg je ze af. Gasten kunnen niet plannen en niet ingepland worden.

## Meldingen

Tik in de lobby rechtsboven op het belletje (**Meldingen aanzetten**) en sta ze toe. Dat doe je op elk toestel apart. Staan ze aan, dan verdwijnt het belletje.

- **Android, en de pc met Chrome of Edge:** op de melding van een uitnodiging staan de knoppen **Accepteren** en **Afwijzen**.
- **iPhone en iPad:** zet eerst de app op je beginscherm (de pijl rechtsboven, **Download de app**), open ze en zet daar de meldingen aan. Op de melding staan geen knoppen: tik erop en antwoord in de app.

Je krijgt een melding als iemand je uitnodigt, als er op jouw uitnodiging geantwoord is, als er tegen het uur nog geen antwoord is, als de ander afzegt en 5 minuten voor het uur. Die herinnering komt niet als er bij het accepteren al geen 5 minuten meer over waren.

Staat er bij een naam **meldingen uit**, dan kun je die speler toch uitnodigen. Die ziet de vraag pas bij het openen van de site. **Uitloggen** zet de meldingen op dat toestel uit. Wil je ingelogd blijven, weiger ze dan in de instellingen van je browser of toestel.

## Spelen met gasten

Vrienden die niet op de lijst staan, kunnen even meespelen met een spelcode.

1. Tik in de lobby op **Delen met gasten**.
2. Je vrienden scannen de QR-code met hun camera en vullen hun naam in. Zijn ze niet bij jou, tik dan op **Deel link en code** en stuur de link door.
3. Kies een spel en wie er meespeelt.

Lukt de QR-code of de link niet, dan openen je vrienden de site, kiezen ze **Ik heb een spelcode** en vullen ze de code en hun naam in.

**Heb je zelf een account?** Dan werkt de code van een andere speler ook voor jou. Scan de QR-code, of tik in de lobby op **Ik heb een spelcode**. Je blijft ingelogd, houdt je eigen naam en wacht tot die speler een spel kiest. Met **Stoppen** ga je terug naar je eigen lobby.

Wie binnenkomt terwijl je een groep aan het verzamelen bent, doet meteen mee. Loopt het spel al, dan is het wachten op het volgende.

Er is geen maximum aan gasten. De code werkt tot je op **Stoppen met delen** tikt of uitlogt. Ze stopt ook als er een uur geen spel met een gast was en niemand bijkwam. Dan zijn ook je gasten weg. Een gast speelt enkel met jou en je andere gasten, en met de spelers die jij in de groep vraagt. Een gast ziet jouw naam, en de namen van wie in dezelfde groep meespeelt.

## De app, ook zonder internet

Tik in de lobby rechtsboven op de pijl (**Download de app**).

- **Android, Windows en Mac met Chrome of Edge:** bevestig, en de app staat op je toestel.
- **iPhone en iPad:** volg de stappen op het scherm, in Safari. Open de app daarna één keer met internet en log in, want ze staat los van Safari.

Staat er in de app **Klaar om offline te spelen**, dan werken alle spelletjes zonder internet, tegen de computer of alleen. Samen spelen kan zodra je weer verbinding hebt.

Een spel dat je alleen speelt, blijft op dat toestel staan tot je het afmaakt of verlaat. Uitloggen wist het.

## Goed om te weten

- **Elke speler op de lijst** kan gasten binnenlaten. Van een gast wordt niets bewaard.
- **Spelen in 3D:** Minigolf en de versie Realistisch van Zeeslag vragen meer batterij dan de rest. Op een trager toestel wordt hun beeld vanzelf eenvoudiger.
- **Een nieuwe versie** komt vanzelf op elk toestel zodra het verbinding heeft. De pagina laadt dan één keer opnieuw.
- **Meldingen** gaan versleuteld via de dienst van de browser, van Google, Apple, Mozilla of Microsoft. De add-on moet die over https kunnen bereiken.
- **Een adres weghalen** wist bij de volgende start ook de naam, de passkeys, de afspraken en de aangemelde toestellen van die speler. Alleen spelen in de app kan nog tot dat toestel weer verbinding heeft. Zet je het adres terug, dan begint die speler opnieuw.
- **Een andere domeinnaam** betekent dat iedereen een nieuwe passkey moet maken, met een nieuwe code. Een passkey hoort bij één domein.
- **De e-mailadressen** gaan naar Resend om de code te versturen. Andere spelers zien alleen je naam.
- **De add-on stopt even** tijdens een back-up van Home Assistant. Lopende spelletjes met anderen gaan dan verloren, en gasten hebben een nieuwe code nodig. Afspraken voor later blijven staan.

## Als het niet lukt

| Wat je ziet | Wat je kunt doen |
|---|---|
| Geen mail | Kijk bij je spam en in het logboek van de add-on. Staat het adres op de lijst en is de add-on daarna herstart? |
| "Een passkey maken kan nog niet" | De Resend-sleutel of de afzender is nog leeg. |
| Een foutmelding over https | Open de site via je domeinnaam, niet via het ip-adres. |
| "Download de app" installeert niet meteen | Volg de uitleg in het venster, of open de site in Chrome of Edge. |
| Geen meldingen | Zie je in de lobby nog een belletje, tik er dan op. Zie je er geen, kijk dan of je browser of toestel ze toelaat. Op een iPhone werkt het alleen in de app op het beginscherm. Kijk anders in het logboek van de add-on. |
| "3D lukt niet op dit toestel." bij Minigolf | Tik op **Opnieuw proberen**. Helpt dat niet, sluit dan andere tabbladen of apps, of gebruik een recente browser. |
| De add-on start niet | Kijk in het logboek. |
