# STEP Viewer 3D für Orca

[English](README.md) · Deutsch

<img src="assets/icon.png" width="96" height="96" alt="Logo von STEP Viewer 3D: ein weißer Block mit einer runden Bohrung auf orangefarbenem Grund">

Öffne eine STEP-CAD-Datei (`.step`, `.stp`) im Editor-Tab von Orca und betrachte sie: Baugruppen und Teile als Liste mit Farbe und
Sichtbarkeit, Flächen- oder Netzdarstellung, Netzqualität sowie die aus der Datei gelesenen Abmessungen und Einheiten. Der CAD-Kern läuft
**in einem Hintergrund-Worker, offline und ohne Berechtigungen**.

![STEP Viewer 3D mit gefrästem Gehäuse, vier Schrauben und orange markiertem Deckel mit der Beschriftung „Enclosure lid – Selected“](docs/images/cover.png)

![Vier farblich markierte Baugruppenteile mit passenden Farbfeldern im Teilebaum](docs/images/part-colors.png)

STEP-Dateien enthalten exakte Flächen (B-rep), keine Dreiecke. Das Plugin wandelt sie mit
[occt-import-js](https://github.com/kovacsv/occt-import-js), einer WebAssembly-Version von OpenCascade, in Dreiecke um und zeichnet sie mit
three.js. Verwende für STL-, 3MF-, GLB-, PLY- und OBJ-Dateien das ergänzende Plugin [**3D Model Viewer**](https://github.com/LifeGood-acc/model-viewer-3d).

## Schnellstart

1. Öffne in Orca **Einstellungen → Plugins**, installiere und aktiviere **STEP Viewer 3D**.
2. Öffne eine `.step`- oder `.stp`-Datei oder ziehe sie in das STEP-Viewer-Panel.
3. Wähle Teile aus, untersuche Abmessungen und Schnitte oder exportiere eine Netzkopie. Das STEP-Original bleibt unverändert.

Verwende [3D Modeler Precise](https://github.com/LifeGood-acc/3d-modeler-precise), wenn du parametrische CAD-Teile erstellen und exportieren möchtest, statt eine bestehende STEP-Datei zu betrachten.

[Funktionen](#funktionen) · [Export](#export) · [Grenzen](#wichtige-grenzen) · [Installation](#installation)

![STEP-Datei öffnen, Baugruppe untersuchen, messen und Stückliste exportieren.](docs/images/workflow.svg)

## Funktionen

![Eine kleine Baugruppe: links der Teilebaum, rechts die Karten zum ausgewählten Teil](docs/images/parts-light.png)

- **Ansicht bewegen**: Ziehen zum Drehen, mit rechter Maustaste oder Umschalttaste ziehen zum Verschieben, scrollen zum Zoomen (in Richtung Mauszeiger). Das Menü *Blick* (oder `R`)
  zeigt wieder alles. *Fläche oder Mesh* (`W`), Raster (`G`), Achsen, Begrenzungsbox, *Mesh über der Fläche* (*Darstellung* > *Erweitert*), Rückseiten.
- **Teile**: Baugruppen und Teile als eingerückte Liste mit Kontrollkästchen, Farbfeld und Dreieckszahl. Klick auf ein Teil in der Ansicht wählt es aus,
  Doppelklick auf eine Zeile zeigt nur dieses Teil, *Alle / Keine / Umkehren* ändert alles, *Farbe je Teil* gibt jedem Teil eine eigene Farbe.
  In der STEP-Datei gespeicherte Farben (pro Teil und pro Fläche) werden angezeigt.
- **Stückliste**: *Stückliste speichern (CSV)* in der Karte *Modell* speichert Baugruppenpfad, Teilname und Anzahl der Teile als CSV-Datei für eine Tabellenkalkulation (siehe *Stückliste (CSV)* weiter unten).
- **Stückliste und kleine Teile**: Im Tab *Teile* klappt *Stückliste* dieselbe Liste als Tabelle auf (Baugruppe, Teil, Anzahl, Größe: längste Kante des Teils), mit Suche, Sortierung und *Treffer wählen*; ein Klick auf eine Zeile wählt alle zugehörigen Teile aus. *Kleine Teile ausblenden* blendet Teile, die kleiner als ein Anteil der Modelldiagonale sind, nur in der Ansicht aus: Die Teileliste, die CSV-Datei und jeder Export behalten alle Teile. Gleiche Teile werden näherungsweise zusammengefasst (Name, Flächen, Dreiecke und Größe), da der Konverter keine Teil-ID liefert.
- **Auseinander** (im Tab *Teile*) zieht die Teile einer Baugruppe nur in der Ansicht auseinander: Exportierte Modelle, Abstände, Positionen und Stückliste behalten die Teile an ihrem Platz (ein Bild oder Video zeigt sie wie die Ansicht), Messungen sind ausgeblendet, bis der Regler wieder auf 0 steht.
- **Passung** (im Tab *Teile*): *Überschneidungen suchen* prüft jedes Paar sichtbarer Teile und listet die Paare auf, die ineinanderstecken, die größten zuerst, mit gemeinsamem Volumen und ungefährer Tiefe; ein Klick auf ein Paar wählt beide Teile aus und zeigt den gemeinsamen Körper rot. Die Prüfung läuft nur auf Wunsch, im Hintergrund, und lässt sich abbrechen. Sie weiß nicht, was gewollt ist (eine Schraube im Gewinde steht auch in der Liste), sie braucht geschlossene Netze (nicht prüfbare Teile werden genannt), und Überschneidungen, die nicht tiefer sind als die Netzgenauigkeit einer runden Fläche, stehen getrennt als zu klein für eine Aussage. Gemessen wird das Netz, nicht die exakte Fläche.

  ![Die Karte Passung nennt ein Paar, Wanne und Deckel, mit 84,5 mm³ gemeinsamem Volumen; der Rand des Deckels, der in der Wanne steckt, ist in der Ansicht rot](docs/images/fit.png)

- **Kanten**: *Kanten zeigen* (Menü *Darstellung*, standardmäßig eingeschaltet) zeichnet die CAD-Kanten, also die Linien, an denen sich zwei Flächen eines Teils treffen (beim ersten Einschalten aus den Flächenbereichen des Konverters erzeugt; eine glatte Rundung zeigt ihre Nähte, eine ebene Fläche keine Triangulierungslinien). Die Kanten folgen der Schnittebene. Werkzeuge, die das Modell nur verschieben, skalieren oder umrechnen, behalten sie bei (sie sind den Teilen untergeordnet); ein Werkzeug, das Dreiecke ersetzt (*Vereinfachen*), erzeugt die Kanten der betreffenden Teile erneut als scharfe Kanten (über 30 Grad), weil ihre Flächen nicht mehr bekannt sind, und weist darauf hin. Ein Teil mit mehr als 6 Millionen Dreiecken erhält keine Kanten.
- **Baugruppenbaum**: Eine Gruppenzeile hat eine Klappschaltfläche (▾ / ▸, per Tastatur erreichbar), die ihre Zeilen ausblendet; ein Filter ignoriert die eingeklappten Bereiche, und die Auswahl eines Teils in der Ansicht klappt die Gruppen oberhalb seiner Zeile auf. Das Kontrollkästchen der Gruppe blendet den ganzen Teilbaum ein oder aus.
- **Blickmenü** (Auswahl oder Tasten `1` bis `8`, jede Ansicht zeigt das gesamte Modell), **Schnittebene** entlang X, Y oder Z der Datei mit Schieberegler, **Messen**
  des Abstands zwischen zwei Oberflächenpunkten (`M`), *Schattierung* (*Original*, *Einfarbig grau*, *Normalen*), *Deckkraft*, ein **Filterfeld** für lange Teilelisten
  sowie *Bild speichern…* (im Menü *Studio*; PNG über den Speicherdialog von Orca) und *Export…* (Kopie als GLB, STL, OBJ, PLY oder 3MF, siehe unten).
![In einem schmalen Tab bleiben die Symbole in der Werkzeugleiste erhalten und das Seitenpanel erscheint unter der Ansicht](docs/images/narrow.png)

- [Siehe die Darstellungsoptionen für Farben, Bodenraster und Achsen](docs/images/look-menu.png).

- **Layout**: Eine Werkzeugleiste oben mit einem Symbol vor jedem Wort (*Blick*, *Fläche oder Mesh* mit *Darstellung*, *Messen*, *Schnitt*, *Studio*, *Export…* und *Mehr*; ab 1300 px auch *Öffnen*, *Diagonal*, *Vorne*; bei schmalem Fenster bleiben statt der Wörter die Symbole) und eine Statusleiste unten mit der Schaltfläche für das Seitenpanel und den Zahlen der Ansicht (Dreiecke, Teile, Rasterweite, Zoom), ein Orientierungswürfel und ein Maßstabsbalken in der Ansicht; ab 1200 px besteht das Seitenpanel aus zwei Kartenspalten um die Ansicht (*Dateien* und der *Bauteilbaum* links; *Schnitt* bei aktiver Ebene, *Messungen*, die Teilekarten *Bauteilinformationen*, *Maße*, *Volumen*, *Gewicht schätzen* (auf Wunsch, nur wenn die Datei ihre Einheit angibt), *Modell* und ein eingeklapptes *Bearbeiten* rechts); unter 1200 px ist es eine Spalte mit den Tabs *Teile*, *Schnitt*, *Info* und *Bearbeiten* (sowie *Messungen n* ab der ersten Messung; eine Datei startet in *Teile* oder *Info*, nie auf einem leeren Tab). Ziehe den Rand des Panels zum Ändern der Größe (auch mit Pfeiltasten, Doppelklick setzt zurück), klappe Abschnitte einzeln ein, schließe es per Schaltfläche oder `P`; alles wird gespeichert. In einem schmalen Tab oder im Seitenpanel (unter 520 px) erscheint das Panel unter der Ansicht und was selbst als Symbol nicht auf die Werkzeugleiste passt (*Studio*, *Export…*, *Schnitt*), liegt im Menü *Mehr* mit drei Gruppen: Dateien · Tastenkürzel · Zurücksetzen.
- **Netzqualität**: *Grob (schnell)*, *Normal* oder *Fein (langsam, groß)*. Beim Ändern wird die Datei neu gelesen.
- **Große Importe**: Über 15 MB fragt der Viewer vor der Konvertierung. Für die Erstansicht ist *Grob* vorausgewählt und die CAD-Kanten bleiben aus. Beim Öffnen einer kleineren Datei gilt wieder deine Kanteneinstellung. Die Warnung schätzt den Konverterspeicher bei *Normal* anhand der Dateigröße. Der tatsächliche Bedarf hängt von der Geometrie ab. Bei Abbruch oder Fehler bleibt das angezeigte Modell erhalten.
- **Details**: Anzahl der Teile, B-rep-Flächen, Dreiecke, Größe entlang X, Y und Z, Höhenbereich, Rasterweite, Einheit, Lesezeit und Speicherverbrauch des Konverters.
- **Einheit**: aus der Datei gelesen (Millimeter, Zentimeter, Meter, Zoll, Fuß). Andere Einheiten (etwa Mikrometer) werden in Millimeter umgerechnet und in den Details angegeben. Wenn die Datei keine Längeneinheit nennt, werden Millimeter angenommen und die Details weisen darauf hin.
- **Ausrichtung**: CAD-Dateien haben Z oben (Standard); auf +Y oben umschalten, wenn es bei einer Datei anders ist. Die Auswahl wird gespeichert.
- **Sicher abbrechen**: Das Lesen läuft in einem Worker. *Abbrechen* stoppt ihn sofort und gibt seinen Speicher frei.
- **Live**: Ändert sich die Datei auf dem Datenträger, wird die Ansicht aktualisiert; die Kamera bleibt an ihrer Position.
- Englische und deutsche Oberfläche (folgt der Sprache von Orca).

## Ohne Datei öffnen: Startseite, Ziehen, Dateiauswahl

Du brauchst keine Datei im Arbeitsbereich. Drei Wege zu einem leeren Viewer, der eine STEP-Datei annimmt:

- **Seitenpanel „STEP Viewer“** (rechte Seitenleiste): immer verfügbar, zeigt die Startseite.
- **Neue Datei → „STEP Viewer (drop a model)“** (Plus-Menü der Tab-Leiste oder Befehlspalette): öffnet einen Tab mit der Startseite.
- In jedem geöffneten Viewer-Tab: *Öffnen* in der Werkzeugleiste (ab 1300 px) oder in der Karte *Dateien*, oder eine Datei direkt auf die Ansicht ziehen.

Ziehe auf der Startseite ein Modell aus dem Finder oder einem beliebigen Ordner hinein oder klicke auf *Datei wählen …*. Nacheinander geöffnete Dateien ersetzen die Ansicht.
Abgelegte Dateien liest die File API des Browsers, daher gilt die 50-MB-Grenze von Orca für an einen Editor übergebene Dateien **nicht**. Bei STEP beschränkt der Konverter
die Größe: Er benötigt ungefähr das 43-Fache der Dateigröße an Speicher (1,5 GB für 34,6 MB), und WebAssembly endet bei 4 GB, daher werden Dateien über etwa
90 MB mit einer Meldung abgelehnt. Die Speicherwarnung ab 15 MB fragt weiterhin vorher. (Gemessen: Eine abgelegte 35-MB-Baugruppe zeigt die Speicherabfrage; eine
199-MB-Datei zeigt die Meldung über die zu große Datei.)
Mehrere Dateien gleichzeitig: Die erste unterstützte wird geöffnet, die übrigen werden als ignoriert gemeldet. Bei einem nicht unterstützten Format erscheint eine klare Meldung
(bei anderen 3D-Formaten wird auf das ergänzende Plugin verwiesen).

**Für einen Agenten:** Jedes Mal, wenn ein Modell angezeigt wird, protokolliert der Viewer eine Zeile `step-viewer-3d-state {...json...}` (Dateiname beim
Ablegen oder Auswählen, Byte, Teile, Flächen, Dreiecke, Größe entlang der dateieigenen Achsen, Einheit, Qualität, Lesezeit, Zeit bis zum ersten abgeschlossenen Renderaufruf, Konverterspeicher). `firstViewMs` umfasst das Einlesen abgelegter oder ausgewählter Dateien und endet, wenn der Renderaufruf bei verfügbarem Grafikkontext zurückkehrt. Die Bestätigungswartezeit bleibt außen vor. Lies sie mit
`orca plugin logs local.step-viewer-3d --json` (bei einem installierten Plugin lautet der Schlüssel `<publisher>.step-viewer-3d`). Ein Bild des
Panels ist über `orca plugin shot <key> --panel viewer` verfügbar. Grenzen: Das Plugin hat keine Berechtigungen, kann also weder eine Datei schreiben noch
einen Pfad erfahren (Orca gibt Frames nur den Dateinamen einer abgelegten Datei, nie ihren Speicherort); Warnungen und Fehler sind die einzigen Konsolenstufen,
die `orca plugin logs` behält, daher ist die Statuszeile ein `console.warn`.

- **Die letzte Datei kommt wieder.** Orca erstellt den Frame eines Panels beim erneuten Anzeigen neu (die rechte Seitenleiste wurde geschlossen und geöffnet oder ein anderes Panel war im Vordergrund), ebenso einen Editor-Tab beim erneuten Anzeigen. Der bisherige Seiteninhalt würde dadurch verloren gehen. Die zuletzt **abgelegte, ausgewählte oder eingefügte** Datei wird daher im Browserspeicher des Plugins aufbewahrt (IndexedDB seines Frames, nur auf diesem Computer, bis 200 MiB) und beim Start des Panels (oder der Startdatei) ohne Dokument wieder geöffnet, mit Kamera und Darstellungsoptionen. Die nächste Datei ersetzt sie; *Datei schließen…* (fragt vorher) löscht sie; eine Datei über 200 MiB wird nicht aufbewahrt (das Panel weist darauf hin). Eine von Orca in einem Editor-Tab geöffnete Datei wird dadurch nie ersetzt. Ein Agent sieht Frame-Starts als Zeilen `step-viewer-3d-boot` in `orca plugin logs`.

## Export

*Export…* in der Werkzeugleiste (oder `E`) öffnet den Dialog *Exportieren*: Wähle *Bild*, *Film* oder *3D-Datei* (und das Format), klicke auf *Kopie erstellen*,
dann auf *Speichern unter …*: Orcas Speicherdialog fragt nach dem Ziel. **Die Originaldatei wird nie geändert**, und ohne diesen Klick wird nichts geschrieben.
(Es sind zwei Schritte, da der Speicherdialog einen frischen Klick benötigt und eine große Datei länger zum Erstellen brauchen kann, als der Klick gültig bleibt; außerdem kann das Panel so vorab die Größe anzeigen.)

| Format | Was die Kopie enthält | Was nicht erhalten bleibt |
| --- | --- | --- |
| **GLB** | alle Teile mit Farben und Normalen (ohne Kompression); Y oben | der Baugruppenbaum (Teile werden zu flachen Knoten) |
| **GLB, komprimiert** | wie GLB, auf eine Zielgröße verkleinert (siehe Bearbeiten) | exakte Genauigkeit (Positionen und Normalen behalten weniger Bits) |
| **STL** | alle Dreiecke als ein binärer Körper; Z oben | Farben, Teilenamen, Einheiten |
| **OBJ** | ein Objekt pro Teil; Farben als Vertexfarben (`v x y z r g b`) | eine Materialdatei |
| **PLY** | alle Teile mit Vertexfarben (binär) | Teilenamen |
| **3MF** | Geometrie, Teilenamen, **eine Farbe pro Teil**, die Einheit (Kernspezifikation) | Farben pro Fläche, Baugruppenbaum |
| **PNG** | die aktuelle Ansicht; lange Kante von 1920 oder 3840 px; bei transparentem Hintergrund wird nur das Modell gezeichnet (kein Raster, keine Achsen oder Box) | |
| **WebM** | eine Umdrehung um das Modell (4, 8 oder 15 s), aus der aktuellen Ansicht aufgenommen | |

Optionen: *Nur sichtbare Teile* lässt aus, was du in der Baugruppenliste ausgeblendet hast; *Oben in der Kopie* dreht das Modell so, dass +Y (glTF), +Z
(CAD, Druck) oder die dateieigene Achse nach oben zeigt (standardmäßig die Konvention des Formats: Y für GLB, Z für STL und 3MF, unverändert
für OBJ und PLY). Das Panel nennt vor dem Speichern die Verluste jedes Formats und zeigt **die Größe der Kopie im Verhältnis zu Orcas Grenzen**:
Bis 50 MiB kann Orca eine Kopie unabhängig vom Format (GLB, STL, 3MF, PLY, OBJ) in einem Tab öffnen (im Orca-Fenster gemessen: eine binäre STL mit 45 MB öffnet sich, eine mit 54,9 MB wird abgelehnt); eine Kopie zwischen 50 und 64 MiB lässt sich speichern, aber nicht in einem Tab öffnen (stattdessen in den Viewer ziehen oder *Andere Datei öffnen …* wählen); über 64 MiB lehnt der Speicherdialog sie ab, verkleinere daher zuerst das Modell (z. B. mit gröberer Qualität).
Die Dreiecke entsprechen dem Netz des Konverters in der gewählten Qualität; eine feinere Qualität ergibt eine feinere Kopie. Die STEP-Datei selbst wird nie neu geschrieben.

## Bearbeiten: Arbeitskopie ändern

Die Karte *Bearbeiten* im Seitenpanel (unter 1200 px der Tab *Bearbeiten*) ändert das Modell auf dem Bildschirm, die *Arbeitskopie*; die Datei auf dem Datenträger wird nie angefasst,
und kein Werkzeug speichert etwas. *Export* schreibt dann die Arbeitskopie, sodass Bearbeitung und Export zusammenarbeiten. *Zurück zur Datei*
macht alles rückgängig. Nach einem Werkzeug zeigt das Panel Größe und Dreieckszahlen vorher und nachher (bei Formänderungen auch zwei kleine Bilder). Eine neu geschriebene 3MF enthält keine Slicer-Daten (aufgemalte Farben, Profile, Druckplatten); eine Kopie als 3MF wird aus den Dreiecken neu geschrieben (die Formate werden hier geschrieben, nicht gelesen).

- **Auf eine Größe komprimieren** (Format *GLB, komprimiert (unter einer Größe)* im Exportdialog): der wichtigste Weg, eine Datei so zu verkleinern, dass Orca sie in einem Tab öffnen kann. Wähle die Zielgröße (Vorgabe 45 MiB) und die *Genauigkeit*. Vertices werden zusammengefasst und umsortiert, Positionen, Normalen und Farben mit weniger Bits gespeichert und die Daten mit meshopt gepackt (`EXT_meshopt_compression`, das 3D Model Viewer und Orca öffnen). Ein konvertiertes STEP-Modell hat keine Texturen. Das Panel meldet, ob das Ziel erreicht oder nicht erreichbar ist, und macht Vorschläge. Der Vorgang läuft in einem Worker mit Fortschrittsanzeige und Abbrechen-Schaltfläche, damit die Seite bedienbar bleibt.
- **Lage und Größe**: *Einheit* (*Umrechnen* erhält die reale Größe, *Festlegen* sagt nur, was die Zahlen einer Datei ohne Einheit bedeuten), *Ursprung* (*Mitte auf 0*, *Mitte auf den Boden*, *Auf den Boden*, *Ecke auf 0*), *Skalieren ×*, *Drehen um 90°* um X, Y oder Z, *Spiegeln* und *„Oben ist“ ins Modell übernehmen*.
- **Teile**: hier nicht vorhanden: Die Teile sind die Blätter des Baugruppenbaums; blende daher aus, was du nicht benötigst, und exportiere nur die sichtbaren Teile.
- **Netz vereinfachen**: *Vereinfachen* auf einen Anteil der Dreiecke (*Genauigkeit*: *Vorsichtig*, *Normal*, *Ziel erreichen*; optional *Ränder behalten*) mit Vorher-/Nachher-Bildern und *Netz prüfen* (Löcher, Non-Manifold-Kanten, inkonsistente Orientierung, entartete Dreiecke, getrennte Stücke, Volumen eines geschlossenen Netzes). Die Prüfung zählt nur; sie repariert nichts.

Der Kompressor, die Netzwerkzeuge und das Messen verwenden denselben Code wie im ergänzenden Plugin [**3D Model Viewer**](https://github.com/LifeGood-acc/model-viewer-3d); dessen README enthält Messwerte für große Dateien (ermittelt mit eigenen Testskripten, die dieses Repository nicht enthält). Für STEP-Modelle wurde keine solche Messung vorgenommen.

## Genauer hinschauen (0.7.0)

![Eine vierteilige CAD-Baugruppe im Schnitt entlang X, mit STEP-Teilebaum, Maßen und Schnittsteuerung](docs/images/section-inspection.png)

Öffne *Schnitt*, wähle *X*, *Y* oder *Z* und verschiebe *Lage*, um das Modell in verschiedenen Tiefen zu untersuchen. *Seite wechseln* zeigt die gegenüberliegende Hälfte.

- **Schattierung**: *Original*, *Einfarbig grau*, *Normalen*, *Röntgen*, *Matcap*, *Facettiert* und *Vertexfarben* (Farben pro Fläche der STEP-Datei).
- **Messen** bietet vier Möglichkeiten (Schaltfläche *Messen* oder `M`): Abstand, **Winkel** (drei Punkte), **Kreisdurchmesser** (drei Punkte am Rand eines Lochs) und **Kantenlänge**: Eine CAD-Kante (wo sich zwei Flächen eines Teils treffen), eine gerade Kante von Ende zu Ende; eine gekrümmte Kante ergibt das Stück zwischen zwei Netzpunkten, eine Sehne. Ergebnisse stehen in der Modelleinheit.
- **Measure+** (0.22.0): Messungen bleiben bestehen. Jede hat ein Etikett an ihrer Linie (Wert, Name), der Tab *Messungen* (erscheint mit der ersten Messung) listet sie auf (umbenennen, einfärben, ausblenden, löschen, einen Punkt durch Ziehen seines Markers oder *Neu setzen* ändern), *Kette* misst mehrere Punkte hintereinander (Teilstrecken, Summe, bei geschlossener Kette auch Fläche), zwei angekreuzte Messungen werden verglichen (Differenz, Verhältnis), *Als Text kopieren* / *Als CSV kopieren*, die Etiketten werden in gespeicherte PNG-Bilder gezeichnet, außer wenn für den Export *Transparent (nur das Modell)* gewählt ist; diese Option lässt alle Messungen weg, und *Datei schließen* nennt sie. Tests: `shared-measure-store.test.mjs` (bekannter Würfel, 3-4-5-Dreieck, 3 × 4-Rechteck) und `dev/e2e-measure.mjs`.
- **Details**: *Wasserdicht*, *Volumen* und *Oberfläche* erscheinen kurz nachdem das Modell geladen wurde; *Kennzahlen kopieren* legt die Zeilen als Text in die Zwischenablage.

## Studio-Look (0.9.0)

Das Menü *Studio* (Taste `L` schaltet es ein und aus) macht aus der Ansicht ein kleines Fotostudio für Produktbilder und Drehtellerfilme. *Original (wie bisher)* ist die Vorgabe und lässt alles wie bisher. Voreinstellungen: *Produkt auf Weiß*, *Dunkles Studio*, *Grauer Verlauf*, *Weiches Tageslicht*; jeder Wert ist änderbar (dann lautet der Look *Eigene Einstellung*) und wird gespeichert; *Look zurücksetzen* (oder *Alles zurücksetzen*) führt zum Original zurück.
- **Hintergrund** (oben im Menü *Studio*, immer nutzbar, Taste `B` schaltet weiter): Orcas eigener, weiß, ein Verlauf, transparent (als Schachbrett dargestellt; PNG behält den Alphakanal) oder eine eigene Farbe.
- **Boden mit weichem Schatten**: ein unsichtbarer Boden am tiefsten Punkt des Modells, der nur Schatten auffängt (Schatten des Hauptlichts plus ein breiter weicher von direkt oben), Stärke einstellbar. In einem transparenten PNG bleibt der Schatten als Teiltransparenz erhalten.
- **Lichter**: *Hauptlicht*, *Aufhelllicht* und *Kantenlicht* mit Stärke, Seitenwinkel und Höhe; **Reflexionen** aus einem prozeduralen Fotostudio-Raum (kein Bild wird geladen, nichts aus dem Netz), damit Metall und glänzende Materialien richtig aussehen; **Belichtung** und **Tonwertabbildung** (Neutral, ACES, AgX).
- **Kamera**-Voreinstellungen für Produktaufnahmen (3/4-Ansicht, vorne, oben, Hero) und ein **Drehteller** (das Modell dreht sich unter festen Lichtern; Start und Stopp, Geschwindigkeit in Grad pro Sekunde).
- **Export**: PNG wie angezeigt, 2× oder 4× die Ansicht (oder 1920 / 3840 px) und der WebM-Drehtellerfilm (Länge 4/8/15 s, Größe wie angezeigt, 1280 oder 1920 px) verwenden den Studio-Look.
- **Geschwindigkeit**: Schatten und Reflexionen gibt es nur bei eingeschaltetem Look. Netze bis 1 Million Dreiecke zeichnen ihren Schatten in jedem Frame neu, bis 3 Millionen nur bei Änderungen (ein Hinweis sagt das), darüber und bei Punktwolken und Splats gibt es keinen Schatten (ein Hinweis sagt das). *Qualität* (*Niedrig (schnell)* / *Hoch (weiche Schatten)*) setzt die Größe und Weichheit der Schattenkarte. Gemessen mit demselben Test wie im 3D Model Viewer (eine UV-Kugel, bis 2,25 Millionen Dreiecke): Der Studio-Look verlangsamte das Zeichnen nicht (`dev/e2e-studio.mjs --perf`).

**Teilinformationen.** Wähle eine Baumzeile per Klick oder Eingabetaste. Im Baum steht der Baugruppenpfad und in der 3D-Ansicht erscheint ein Rahmen um die Auswahl. **Isolieren** (`I`) zeigt die Auswahl, **Alle anzeigen** (`Umschalt+I`) setzt auch den Größenfilter zurück. **3D-Ansicht fokussieren** bringt den Tastaturfokus zur Ansicht. Die Eingabetaste in der Ansicht klappt den Pfad auf und fokussiert die gewählte Baumzeile. Strg-/Cmd-Klick schaltet einzelne Teile um, Umschalt-Klick wählt einen Bereich im Baum und Esc hebt die Auswahl auf. Die Teilekarten und die Anzeige in der Ansicht geben Größe, Dreiecke und Modellanteil an. *Mehr zum Teil* ergänzt Oberfläche, Volumen, Netzprüfung, Material, Position und Instanz. *Messen > Teile* misst den Abstand zweier Teile.

**Schließen.** Das ✕ an der Datei in der Karte *Dateien* (*Datei schließen*) leert die Ansicht und kehrt zur Startseite zurück; es fragt vorher und vergisst die aufbewahrte letzte Datei.

## Tastatur

| Taste | Aktion |
| --- | --- |
| `R` | alles zeigen (Ansicht zurücksetzen) |
| `1` bis `8` | Ansichten: isometrisch, vorne, hinten, links, rechts, oben, unten, Hero (jede zeigt das ganze Modell) |
| `W` / `G` / `B` | Fläche oder Mesh / Raster / Hintergrund |
| `M`, `Esc` | messen, Messmodus verlassen |
| `L` | Studio-Look ein- oder ausschalten |
| `E` | Exportdialog öffnen |
| `P` | Panel ein- oder ausblenden |
| `Esc` | schließt auch die Ablageseite, wenn ein Modell angezeigt wird |
| `+` / `-`, Pfeiltasten | zoomen, verschieben (bei fokussierter Ansicht) |

Tastenkürzel werden beim Tippen im Teilefilter ignoriert. Die Schnittebene und die Messungen verwenden die dateieigenen Achsen.

## Stückliste (CSV)

![Die Schaltfläche Stückliste speichern (CSV) in der Modellkarte mit der Bestätigung über vier gespeicherte Zeilen in der Ansicht](docs/images/parts-list.png)

*Stückliste speichern (CSV)* (in der Karte *Modell*; unter 1200 px im Tab *Info*) schreibt die Teile über Orcas Speicherdialog als CSV-Datei: Die Spalten sind
**Baugruppenpfad**, **Teilname** und **Anzahl**. Der Pfad setzt die Namen der Baugruppen oberhalb eines Teils mit ` / ` zusammen (leer bei einem Teil auf oberster Ebene).
Ohne deinen Klick wird nichts geschrieben, die STEP-Datei wird nie verändert, und es gibt keine neuen Berechtigungen.

- **Was als gleiches Teil gilt.** Der Konverter gibt keine STEP-Produkt- oder Instanz-ID aus; jedes platzierte Teil kommt als eigenes, bereits an seine Stelle verschobenes Netz an. Gleiche Teile werden daher anhand des eigenen Teilnamens, der Anzahl von B-rep-Flächen, Dreiecken und Vertices, der Oberfläche und der Summe der quadrierten Kantenlängen des Netzes erkannt (sie ändern sich beim Verschieben, Drehen oder Spiegeln eines Teils innerhalb einer Toleranz von 0,01 % nicht), **und** anhand des Baugruppenpfads. Der Anzeigename allein entscheidet nie: Zwei verschiedene Teile mit gleichem Namen bleiben zwei Zeilen, und ein in zwei verschiedenen Baugruppen platziertes Teil ergibt zwei Zeilen. Instanzen einer Unterbaugruppe mit unterschiedlichen Namen (`Sub:1`, `Sub:2`) haben verschiedene Pfade und werden getrennt aufgeführt.
- **Dateiformat.** UTF-8 mit Byte Order Mark (damit Excel Umlaute korrekt liest), Kopfzeile in der Oberflächensprache, Zeilenende CRLF (RFC 4180). Trennzeichen ist **Semikolon in der deutschen Oberfläche** (deutsches Excel öffnet sie per Doppelklick) und **Komma in Englisch**; der Code akzeptiert Komma, Semikolon und Tabulator (`bomCsv` in `editor/lib.js`), es gibt dafür kein Menü. Ein Feld mit Trennzeichen, Komma, Semikolon, Tabulator, Anführungszeichen oder Zeilenumbruch wird in Anführungszeichen eingeschlossen, ein Anführungszeichen darin wird verdoppelt.
- **Formelsicherheit.** Jedes Textfeld (Pfad und Name), das nach Leerzeichen mit `=`, `+`, `-` oder `@` oder mit einem Tabulator oder Zeilenumbruch beginnt, erhält einen führenden Apostroph (`'=1+1`), sodass Excel, LibreOffice und Google Sheets es als Text anzeigen und nicht ausführen. Ein Name, der tatsächlich mit Minus beginnt (`-5 mm`), erscheint deshalb als `'-5 mm`. Die Anzahl ist eine Zahl, die das Plugin selbst schreibt.
- **Zusätzliche Spalten (optional).** Das Menü neben der Schaltfläche ergänzt Spalten **nach** der Anzahl; standardmäßig wird nichts ergänzt, also entspricht die Datei der Beschreibung oben.
  *Größe und Volumen ergänzen* schreibt **Länge, Breite, Höhe** (die drei Kanten des kleinsten Quaders um das Teil, längste zuerst; aus den teileigenen Achsen und ebenen Flächen ermittelt, daher ergibt eine verschobene, gedrehte oder gespiegelte Kopie dieselben Zahlen; für ein Freiformteil ist der Quader eine Annäherung, nicht garantiert der kleinste) und das **Volumen** (aus dem Dreiecksnetz: eine Näherung, leer bei einem Teil, dessen Netz nicht geschlossen ist oder mehr als 3 Millionen Dreiecke hat). *Größe, Volumen und Masse ergänzen* schreibt zusätzlich die **Masse in Gramm** = Volumen × der gewählten Richtdichte (dieselbe Liste wie bei *Gewicht schätzen*; ohne Auswahl wird nichts angenommen) und nur, wenn die Einheit aus der Datei gelesen wurde. Bei angenommener Einheit weisen die Überschriften für Größe und Volumen darauf hin und das Massefeld ist leer. Ein leeres Feld bedeutet „nicht verfügbar“, nie 0. Zahlen haben höchstens 6 signifikante Stellen, mit Dezimalkomma in der deutschen Datei und Dezimalpunkt in Englisch; eine Zeile zeigt Größe und Volumen der ersten platzierten Kopie eines Teils (gleiche Teile innerhalb von 0,01 % haben gleiche Zahlen).
- **Filter für kleine Teile.** Ein nach Größe ausgeblendetes Teil ist für den Export nicht ausgeblendet: Auch *Nur sichtbare Teile* exportiert es, und die CSV-Datei führt es auf. Mit * markierte Größe = die Einheit wurde angenommen, nicht aus der Datei gelesen.
- **Werkzeuge.** Die Liste einschließlich der zusätzlichen CSV-Spalten sowie Größen und Schwellenwert des Kleinteilefilters beschreibt das Modell, wie der Konverter es gelesen hat. Eine Arbeitskopie aus dem Tab *Bearbeiten* (vereinfachen, verschieben, Einheiten umrechnen) ändert weder diese ursprünglichen Zahlen noch ihre Einheit.

## Wichtige Grenzen

- **Dateigrößenlimit von Orca.** Orca übergibt einem benutzerdefinierten Editor nur Dateien bis **50 MB**. Eine größere Datei wird keinem Plugin übergeben:
  Orca zeigt seine eigene Meldung „File too large … exceeds 50MB limit“, und dieses Plugin läuft nie, kann daher keine bessere Meldung anzeigen. Viele reale STEP-Dateien
  (Baugruppen von mehreren zehn bis hundert MB) liegen über der Grenze. Für ein Plugin ohne den breiten Dateizugriff eines vertrauenswürdigen Workers, den dieses Plugin bewusst nicht anfordert, gibt es keinen Weg daran vorbei.
  Exportiere eine kleinere STEP-Datei (weniger Teile, keine ausgeblendeten Körper) oder betrachte das Modell im CAD-Programm. **Abgelegte oder ausgewählte Dateien** (siehe „Ohne Datei öffnen“) unterliegen nicht Orcas Grenze, sondern nur der des Konverters (etwa 90 MB).
- **Zeit und Speicher.** Der Konverter liest die ganze Datei auf einmal und kann keinen Fortschritt melden, daher zeigt das Panel die verstrichene Zeit mit einer Schaltfläche *Abbrechen*. Gemessen (Chrome auf Apple Silicon, Worker, jeweils ein Durchlauf):

  | Datei | Qualität | Lesezeit | Dreiecke | Konverterspeicher |
  | --- | --- | --- | --- | --- |
  | Baugruppe, 31 KB (4 Teile) | Normal | 0,1 s | 488 | 30 MB |
  | Lochplatte, 4,3 MB (1.206 Flächen) | Grob | 9,1 s | 81.612 | 322 MB |
  | | Normal | 12,8 s | 129.612 | 463 MB |
  | | Fein | 29,2 s | 249.612 | 1.061 MB |
  | CAD-Baugruppe, 34,6 MB (262 Teile) | Grob | 24,9 s | 196.659 | 1.524 MB |
  | | Normal | 26,2 s | 351.701 | 1.524 MB |

  Zeit und Speicher hängen vom Inhalt ab (viele kleine Flächen sind langsam), nicht nur von der Dateigröße. Bei großen Dateien entfallen der größte Teil der Zeit und der gesamte Speicher auf das Parsen, deshalb hilft gröbere Qualität dort weniger. Ab ungefähr 15 MB (oder 4 MB bei Fein) warnt das Panel mit einer groben Speicherangabe und fragt vor dem Lesen nach.
- Nur Körper und Flächen werden gezeichnet: keine PMI/Anmerkungen, keine Produktstruktur über die Namen hinaus, keine Kurven oder Punkte.
- IGES- und BREP-Dateien öffnet dieses Plugin nicht (nur `.step` / `.stp`).
- Bearbeiten ändert eine Arbeitskopie; der Viewer schreibt nie in die STEP-Datei. Er bietet nur Kopien (GLB, STL, OBJ, PLY, 3MF, PNG, WebM) über Orcas Speicherdialog nach einem Klick an. Es gibt keinen Rückexport nach STEP.
- Nur Desktop-App (`frame: isolated`); im Browser-Client öffnet sich die Datei im normalen Editor.

## Installation

Veröffentlichte Versionen sind die Git-Tags `v<version>` von [https://github.com/LifeGood-acc/step-viewer-3d](https://github.com/LifeGood-acc/step-viewer-3d). Orcas Community-Plugin-Verzeichnis listet öffentliche Repositories mit dem Thema `orca-plugin` (Community-Plugins werden nicht vom Orca-Team geprüft). Einen Checkout direkt ausprobieren: `orca plugin dev load <folder>`.

Öffne in Orca **Einstellungen → Plugins**, suche **STEP Viewer 3D**, prüfe, worauf es Zugriff hat (nichts), installiere und aktiviere es.
Klicke dann im Dateibaum auf eine `.step`- oder `.stp`-Datei. STEP ist ein Textformat, und Orca öffnet solche Dateien standardmäßig in diesem Viewer;
der Ansichtsumschalter im Editor-Tab (**STEP Viewer** / **Source**) wechselt zum Rohtext.

## Datenschutz und Sicherheit

- **Eine Datei bleibt auf diesem Computer.** Die zuletzt abgelegte Datei (bis 200 MiB) bleibt in der plugin-eigenen IndexedDB, damit sie beim erneuten Anzeigen des Panels zurückkommen kann; nichts wird irgendwohin gesendet. *Datei schließen…* (fragt vorher) löscht sie, und Entfernen des Plugins entfernt seinen Speicher.
- **Kein Netzwerk, kein eval.** Der Code stellt keine Netzwerkanfragen und wertet keine Zeichenketten aus; der Konverter und der Rechenkern der Überschneidungsprüfung (WebAssembly-Dateien) sowie three.js sind im Plugin gebündelt und werden aus dessen eigenem Ordner geladen. Auch Orcas Frame-Richtlinie erlaubt nur eigene Dateien des Plugins. Ein Test
  (`orca plugin test`) schlägt fehl, wenn der Plugin-Code `fetch` (außer zum Laden dieser zwei eigenen Dateien), `XMLHttpRequest`, `WebSocket` oder `eval` verwendet oder eine externe URL nennt.
- **Keine Berechtigungen.** Das Plugin fordert keine Fähigkeiten an. Orca übergibt einem Editor nur die Inhalte der von ihm geöffneten Datei.
- Dateien sind nicht vertrauenswürdige Eingaben: Leere, abgeschnittene, Nicht-STEP- und Speichermangelfälle zeigen eine Meldung statt einer leeren oder abgestürzten Ansicht.
  Der Konverter läuft in einem Worker; ein dortiger Fehler kann die Seite deshalb nicht einfrieren.

## Lizenzen

Der eigene Code des Plugins steht unter MIT ([LICENSE](LICENSE)). Es bündelt **occt-import-js 0.0.23 (LGPL-2.1)**, das **Open CASCADE Technology 7.6.1 (LGPL-2.1 mit der Open CASCADE exception 1.0)** enthält, three.js und meshoptimizer (MIT) sowie **Manifold (Apache-2.0)** für die Überschneidungsprüfung.
Diese Software nutzt oder basiert auf Funktionen der Software Open CASCADE Technology.

Der Konverter wird als zwei **austauschbare Dateien** ausgeliefert (`editor/vendor/occt/occt-import-js.js` und `occt-import-js.wasm`).
Die WebAssembly-Datei (7,6 MB) ist Byte für Byte die unveränderte Datei aus dem npm-Paket; der JavaScript-Verbindungscode enthält einen dokumentierten Patch (er entfernt Aufrufe des Function-Konstruktors, den Orcas Plugin-Frames verbieten), reproduzierbar mit `dev/patch-occt.mjs` aus dem Original in `licenses/original/`. Prüfsummen stehen in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Für eine eigene Version baue occt-import-js aus dem Quellcode und überschreibe diese zwei Dateien. Quellcode-Orte, Versionen, Lizenztexte und die genauen Schritte stehen in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) und [licenses/](licenses/).

**Quellcode der LGPL-Teile:** Die genauen Upstream-Versionen (occt-import-js-Tag 0.0.23, OCCT-Commit `d2abb6d844231cb8f29be6894440874a4700e4a5`) sind in THIRD_PARTY_NOTICES.md festgelegt; `sh dev/fetch-lgpl-source.sh` baut das entsprechende Quellcodearchiv, das auch jeder Veröffentlichung dieses Repositories beigefügt ist (SHA-256 des den Veröffentlichungen beigefügten Archivs, für 0.25.1 gebaut und seither unverändert: `ea1d1620984ec60bf36f9e38aaaf7f57713eca7628f2e7aaafeb75331e99d18b`), und ein schriftliches Angebot dafür (über die Issues dieses Repositories, keine E-Mail erforderlich) findet sich in THIRD_PARTY_NOTICES.md.

## Entwicklung

Führe die vorhandenen Node-Tests ohne Orca mit Node.js 20 oder neuer und Python 3 (für Testdaten, wo erforderlich) aus:

```sh
npm ci
npm test
```

Installiere für Browser-Tests die Playwright-Headless-Shell mit `npx playwright install chromium-headless-shell`. Orca-spezifische Validierung und Smoke-Tests in der App erfordern die Orca-Desktop-CLI.

```sh
orca plugin validate . --json && orca plugin check . --json && orca plugin test . --json
node dev/e2e-export.mjs                      # export every format in Chrome and open the copies in ../model-viewer-3d (needs the Playwright Chromium headless shell)
npm ci && npm run build                      # rebuild editor/vendor from the locked npm packages (package-lock.json); the result must equal the committed files
npm run verify-build                         # the same, into a temporary folder, compared with editor/vendor (also: node dev/vendor.mjs --check, offline)
sh dev/privacy-check.sh                      # no private data in any file or in the whole Git history (0 findings expected)
dev/orca-smoke.sh                            # open every sample in the real Orca (plugin must be loaded); fails if an editor does not mount
python3 dev/harness_server.py &    # try the editor in a normal browser, without Orca
# http://127.0.0.1:8765/h/index.html?file=<absolute path to a .step>&lang=de&theme=dark&q=coarse&act=l-color
```

`editor/step-worker.js` führt den Konverter aus; `editor/lib.js` enthält die reine Logik (Texte, Einheitenerkennung, Qualitätsvorgaben,
Baugruppenzeilen) und ist durch Unit-Tests geprüft; `editor/viewer.js` ist die three.js-Ansicht. `samples/assembly.step` ist ein kleines synthetisches Modell,
das für dieses Plugin aus einem CAD-Programm exportiert wurde.

## Unterstützung

Fehler und Wünsche: [GitHub-Issues](https://github.com/LifeGood-acc/step-viewer-3d/issues). Bitte hänge keine privaten Modelle an; eine Beschreibung oder ein generiertes Beispiel genügt.
