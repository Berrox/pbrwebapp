# Sample schneiden mit Zoom

Pad-Dialog > „Wellenform / Schnitt …“.

## Bedienung
- **Linien ziehen:** Start- und Endlinie mit Maus oder Finger. Gegriffen wird die nähere Linie. Die zuletzt gegriffene Linie ist orange (gewählt).
- **Zoomen:** Knöpfe **+** und **−**, **Alles** (ganze Datei), **Auswahl** (zeigt den geschnittenen Bereich), **zwei Finger** auseinander oder zusammen (iPad), **Strg/Cmd + Mausrad** oder Trackpad-Pinch. Kleinster Ausschnitt: 50 ms.
- **Verschieben:** Schieber unter der Wellenform (aktiv, sobald man hineingezoomt hat), bei Trackpad waagerechtes Wischen.
- **Zeitraster:** Zeitmarken in der Wellenform passen sich dem Zoom an (bis auf Millisekunden).
- **Feinabstimmung:** „Start“ oder „Ende“ wählen (der Ausschnitt springt auf die Linie, höchstens 2 s breit), dann **←** und **→**. Schrittweite: 0,5 % des sichtbaren Ausschnitts, mindestens 1 ms, mit stärkerem Zoom also feiner. Tastatur (Wellenform hat den Fokus): Pfeile links/rechts (Umschalt: 10-fach), + und − zum Zoomen.
- **Vorhören, Übernehmen, Verwerfen** wie bisher. Die Originaldatei bleibt unverändert (nicht-destruktiver Schnitt).

## Technik
Die Zoom-Bedienung wird beim ersten Öffnen des Editors von `SampleEditor.ts` unter die Wellenform gesetzt (feste Texte). `index.html` und `theme.css` ändern sich dafür nicht. Die Wellenform wird nur für den sichtbaren Ausschnitt berechnet und nur bei Zoom oder Verschieben neu, nicht beim Ziehen einer Linie.

## Grenzen
- Zoom und Verschieben ändern nichts am Schnitt, nur die Ansicht. Ohne „Übernehmen“ wird nichts gespeichert.
- Kein Abspielcursor in der Wellenform. Kein Einrasten auf Nulldurchgänge (gegen Knacken an der Schnittstelle).
- Bei sehr langen Dateien kann das Neuzeichnen beim Herauszoomen einen Moment dauern.

## Manuelle Tests
| Nr. | Schritte | Erwartung | Win | Mac | iPad |
|---|---|---|---|---|---|
| T1 | Editor öffnen, „+“ mehrmals | Wellenform wird breiter, Zeitraster feiner, Anzeige „x-fach“ | ⬜ | ⬜ | ⬜ |
| T2 | Hineingezoomt den Schieber bewegen | Ausschnitt wandert, Wellenform stimmt | ⬜ | ⬜ | ⬜ |
| T3 | Linie im Zoom ziehen | Linie folgt dem Finger/der Maus genau | ⬜ | ⬜ | ⬜ |
| T4 | „Start“ wählen, mit ← → feinjustieren, „Ausschnitt hören“ | Schnittpunkt wandert in kleinen Schritten, Hörprobe passt | ⬜ | ⬜ | ⬜ |
| T5 | Zwei Finger zusammen und auseinander | Zoom um die Mitte der Finger | – | – | ⬜ |
| T6 | Strg + Mausrad | Zoom um die Mausposition | ⬜ | ⬜ | – |
| T7 | „Auswahl“ und „Alles“ | Ansicht springt auf den Schnitt beziehungsweise die ganze Datei | ⬜ | ⬜ | ⬜ |
| T8 | Gezoomt „Übernehmen“, Pad im Live-Modus starten | Es spielt genau der eingestellte Ausschnitt | ⬜ | ⬜ | ⬜ |
| T9 | Linien bis an den Rand und übereinander schieben | Linien können sich nicht kreuzen oder die Datei verlassen | ⬜ | ⬜ | ⬜ |
