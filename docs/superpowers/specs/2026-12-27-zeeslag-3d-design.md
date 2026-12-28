# HomeGames: Zeeslag in 3D

Aanvulling op [het ontwerp van Zeeslag](2026-12-25-zeeslag-design.md).

## Waarom

Je zag te weinig of je raakte, en of je zelf geraakt werd: een klein teken en een klein woord. De computer schoot al na een seconde terug, dus alles liep door elkaar. Elk schot moet duidelijk en spannend zijn.

## Een schot, in elke versie

1. **Mikken:** de zee ligt plat, zodat je juist kunt tikken.
2. **Onderweg:** de zee kantelt en een raket valt naar het vak. Tot de inslag verraadt niets de uitslag, ook niet de tekst onderaan of het einde van het spel.
3. **Inslag:** een waterzuil of een explosie, en een groot woord. Een gezonken schip gaat onder.
4. **De ander schiet:** jouw zee komt groot in beeld, met een rode rand.

Schoten wachten op elkaar. Tikken slaat er een over. In Salvo gaat het sneller. Wie op zijn toestel minder beweging instelt, ziet enkel het teken en het woord.

## Versie "Realistisch"

De regels van Klassiek, op een echte zee: deining, weerspiegeling, wolken, schaduw, vuur en rook, en een camera die het schot volgt. Deze versie kwam in de plaats van een eerste, speelse 3D-wereld.

| Vakken | Schip |
|---|---|
| 5 | vliegdekschip met vliegtuigen |
| 4 | slagschip met drie geschuttorens |
| 3 | torpedobootjager met helikopterdek |
| 2 | onderzeeër |

De schepen zijn met code gebouwd, dus er zijn geen modellen van iemand anders nodig. Van dezelfde schepen worden beelden van bovenaf gemaakt voor het klaarzetten en de kleine zee.

Three.js laadt enkel in deze versie, al tijdens het klaarzetten. Een traag toestel krijgt vanzelf een eenvoudiger beeld. Kan een toestel geen 3D tonen, of kwam het bestand niet binnen, dan speel je verder op de gewone zee.

Een schot is een korte film: het deksel van de lanceertube op een schip gaat open, de raket klimt uit zijn rook, en van dichtbij zie je hem inslaan. Dat duurt drie en een halve seconde. Tikken slaat het over.

De plaats van een schip van de ander blijft geheim. Zijn raketten vertrekken van een schip achter de horizon, dat niet op zijn zee ligt. Raak je een verborgen schip, dan steekt er enkel een brandende toren uit de rook. Die is langs elke kant gelijk, dus hij verraadt niet hoe het schip ligt.

## Overwogen

1. **Lichte 3D van de browser overal, Three.js in een eigen versie** (gekozen): enkel wie Realistisch kiest, wacht op het laden.
2. Three.js in elke versie: te zwaar voor oudere telefoons.
3. De echte zee als instelling "enkel voor jou": dan kon ze bij elke versie, maar de vraag was een aparte spelmodus.

## Niet

Geluid, trillen, een camera die je zelf draait, en schepen klaarzetten in 3D.
