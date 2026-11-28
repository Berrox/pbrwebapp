# Auslöse-Modi pro Pad

Pad-Dialog > Zeile **Verhalten** > **Auslösen**. Gilt gleich für **Antippen, Tasten und MIDI** (Note an = Druck, Note aus = Loslassen).

| Modus | Druck | Loslassen |
|---|---|---|
| **Toggle** (bisheriges Verhalten, Standard) | startet; läuft es, stoppt es | nichts |
| **Trigger** | startet bei jedem Druck neu | nichts, läuft bis zum Ende |
| **Gate** | startet (neu) | stoppt sofort (kurz ausgeblendet) |
| **One Shot** | startet; läuft es schon, wird der Druck ignoriert | nichts |
| **Hold** | startet (neu) | stoppt mit der **Ausblendzeit des Pads** |

## Festlegungen
- **One Shot ignoriert „Loop“** und spielt immer einmal. Bei **Trigger** mit Loop läuft das Sample, bis es anders gestoppt wird.
- **Gate und Hold unterscheiden sich nur beim Loslassen:** Gate stoppt sofort (30 ms), Hold blendet mit der eingestellten Ausblendzeit aus (ohne Ausblendzeit ebenfalls kurz).
- Halten mehrere Quellen ein Pad gleichzeitig (Finger und Taste), endet Gate/Hold erst, wenn die **letzte** losgelassen hat.
- **Nichts bleibt hängen:** Fenster verliert den Fokus, App im Hintergrund, Wechsel in den Bearbeiten-Modus oder STOP ALL lassen alle gehaltenen Pads los. Lässt man los, bevor der Sound geladen ist, wird das Ende nach dem Start nachgeholt.
- Das Loslassen wird am ganzen Dokument abgefangen, nicht nur am Pad: Das Raster wird bei jedem Start neu gezeichnet, und der Finger kann vom Pad rutschen.
- Die **Wiedergaberegeln** (andere stoppen, Gruppen, Stop-Ziele) greifen weiter beim Start. Ein ignorierter Druck (One Shot) löst keine Regeln aus.
- Bestehende Pads bleiben **Toggle**. Kopieren und Tauschen nehmen den Modus mit.
- **Projektformat Version 11:** Feld `triggerMode` am Pad (`trigger`, `gate`, `oneshot`, `hold`; Toggle wird nicht gespeichert). Ältere Projekte importieren als Toggle.
- **MIDI:** „Note aus“ wird jetzt erkannt (Status 0x80 oder Note an mit Anschlagstärke 0). Das braucht ein Gerät, das Note-Aus sendet.

## Grenzen
- Gate und Hold brauchen ein Loslass-Signal. Fußschalter, die nur kurze Tastendrücke senden, verhalten sich dort wie Trigger.
- Ob die Erkennung des Loslassens auf dem iPad bei jedem Wechsel zwischen Apps zuverlässig ist, ist ungeprüft.

## Manuelle Tests
| Nr. | Schritte | Erwartung | Win | Mac | iPad |
|---|---|---|---|---|---|
| U1 | Pad auf Toggle (Standard) | Wie bisher: Tippen startet, erneutes Tippen stoppt | ⬜ | ⬜ | ⬜ |
| U2 | Trigger, mehrfach schnell tippen | Jeder Tipp startet neu, Loslassen stoppt nicht | ⬜ | ⬜ | ⬜ |
| U3 | Gate, Pad gedrückt halten, loslassen | Spielt nur solange gedrückt, stoppt sofort | ⬜ | ⬜ | ⬜ |
| U4 | Hold mit Ausblendzeit 2 s, halten, loslassen | Blendet nach dem Loslassen aus | ⬜ | ⬜ | ⬜ |
| U5 | One Shot, während des Spielens erneut tippen | Nichts passiert, spielt bis zum Ende | ⬜ | ⬜ | ⬜ |
| U6 | One Shot mit eingeschaltetem Loop | Spielt trotzdem nur einmal | ⬜ | ⬜ | ⬜ |
| U7 | Gate mit Taste halten und loslassen | Wie Antippen | ⬜ | ⬜ | – |
| U8 | Gate mit MIDI-Controller (Note an/aus) | Spielt nur solange die Taste gedrückt ist | ⬜ | – | – |
| U9 | Gate gedrückt halten, Finger vom Pad wegziehen und loslassen | Pad stoppt, bleibt nicht hängen | ⬜ | ⬜ | ⬜ |
| U10 | Gate gedrückt halten, in eine andere App wechseln | Ton stoppt, nichts bleibt hängen | – | – | ⬜ |
| U11 | Gate sehr kurz tippen (Sound noch nicht geladen) | Kurzer Ton oder nichts, kein Dauerton | ⬜ | ⬜ | ⬜ |
| U12 | STOP ALL bei gehaltenem Gate-Pad | Alles still, nach Loslassen nichts Neues | ⬜ | ⬜ | ⬜ |
| U13 | Export, ändern, Import | Auslöse-Modi sind wieder da | ⬜ | ⬜ | ⬜ |
| U14 | Pad kopieren und tauschen | Modus wandert mit | ⬜ | ⬜ | ⬜ |
