# HomeGames

Een website met spelletjes: OXO, Uno, 4 op een rij, Zeeslag, Vlaggen raden en Landen raden. Je speelt alleen, of met twee op twee toestellen.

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
| Zeeslag | **Klein:** 7 op 7 met drie schepen. **Doorschieten:** na een treffer mag je nog eens. **Salvo:** per beurt zoveel schoten als je nog schepen hebt. **Sonar:** een misser toont hoeveel vakken eromheen een schip hebben. |
| Vlaggen raden | **Bliksem:** 5 seconden per vlag. **Zwart-wit:** de kleuren komen pas bij het antwoord. **Kies de vlag:** kies uit vier vlaggen. |
| Landen raden | **Bliksem:** 10 seconden per land. **Vlaggenjacht:** zoek het land bij een vlag. **Hoofdsteden:** zoek het land bij een hoofdstad. |

Speel je samen, dan geldt de versie van wie uitnodigt. De ander ziet ze in de uitnodiging.

**Enkel voor jou** gaat over hoe jij speelt, bijvoorbeeld of speelbare Uno-kaarten omhoog springen, of je een tip wilt. Bij een kleine regio is er geen tip over waar het land ligt. Deze keuzes kun je ook tijdens het spel veranderen, met de knop rechts bovenaan. De ander merkt er niets van.

Je keuzes blijven bewaard op dat toestel, voor elke speler apart.

## Zeeslag

Je vloot ligt al willekeurig klaar. Sleep een schip om het te verplaatsen, tik erop om het te draaien, of tik op **Door elkaar**. Met **Vaar uit** ligt je vloot vast. Zijn jullie allebei klaar, dan begint het spel.

De grote zee is die van de ander: tik een vak aan om te schieten. De kleine zee is die van jou. Boven de grote zee staat welke schepen je nog moet vinden. Een gezonken schip wordt zichtbaar. Wie de hele vloot van de ander laat zinken, wint. Schepen mogen elkaar raken.

## Spelen met gasten

Vrienden die niet op de lijst staan, kunnen even meespelen met een spelcode.

1. Tik in de lobby op **Delen met gasten** en stuur de link en de code door.
2. Je vrienden openen de site, kiezen **Ik heb een spelcode** en vullen de code en hun naam in.
3. Kies een spel en daarna **Samen met … (gast)**. Elk spel is voor twee; met meer gasten speel je om de beurt.

De code werkt voor hoogstens 10 gasten tegelijk, tot je op **Stoppen met delen** tikt of uitlogt. Ze stopt ook als er een uur geen spel met een gast was en niemand bijkwam. Dan zijn ook je gasten weg. Een gast speelt enkel met jou en ziet alleen jouw naam.

## De app, ook zonder internet

Tik in de lobby op **Download de app**.

- **Android, Windows en Mac met Chrome of Edge:** bevestig, en de app staat op je toestel.
- **iPhone en iPad:** volg de stappen op het scherm, in Safari. Open de app daarna één keer met internet en log in, want ze staat los van Safari.

Staat er in de app **Klaar om offline te spelen**, dan werken alle spelletjes zonder internet, tegen de computer of alleen. Samen spelen kan zodra je weer verbinding hebt.

Een spel dat je alleen speelt, blijft op dat toestel staan tot je het afmaakt of verlaat. Uitloggen wist het.

## Goed om te weten

- **Elke speler op de lijst** kan gasten binnenlaten. Van een gast wordt niets bewaard.
- **Een nieuwe versie** komt vanzelf op elk toestel zodra het verbinding heeft. De pagina laadt dan één keer opnieuw.
- **Een adres weghalen** wist bij de volgende start ook de naam en de passkeys van die speler. Alleen spelen in de app kan nog tot dat toestel weer verbinding heeft. Zet je het adres terug, dan begint die speler opnieuw.
- **Een andere domeinnaam** betekent dat iedereen een nieuwe passkey moet maken, met een nieuwe code. Een passkey hoort bij één domein.
- **De e-mailadressen** gaan naar Resend om de code te versturen. Andere spelers zien alleen je naam.
- **De add-on stopt even** tijdens een back-up van Home Assistant. Lopende spelletjes met twee gaan dan verloren, en gasten hebben een nieuwe code nodig.

## Als het niet lukt

| Wat je ziet | Wat je kunt doen |
|---|---|
| Geen mail | Kijk bij je spam en in het logboek van de add-on. Staat het adres op de lijst en is de add-on daarna herstart? |
| "Een passkey maken kan nog niet" | De Resend-sleutel of de afzender is nog leeg. |
| Een foutmelding over https | Open de site via je domeinnaam, niet via het ip-adres. |
| "Download de app" installeert niet meteen | Volg de uitleg in het venster, of open de site in Chrome of Edge. |
| De add-on start niet | Kijk in het logboek. |
