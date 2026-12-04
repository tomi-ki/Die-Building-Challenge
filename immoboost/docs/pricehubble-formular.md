# Vermessung des Formulars "Neues Dossier", 03.12.2026, Brave-Profil des Konto-Inhabers

Gelesen auf https://dash.pricehubble.com/dossier/create. Nichts angelegt, nichts gespeichert.
Angular Material. Jedes Feld liegt in einem <label>, das das Feld umschließt.

## Felder (Objektart Haus): Beschriftung -> id (Art)
Titel -> title (text, maxlength 60)
Adresse * -> address (text, Pflicht). Vorschläge erst nach echtem Tastendruck:
  div[role=listbox].ph-address-suggestions > div[role=option].ph-address-suggestions__item (Google)
  Nach der Wahl steht im Feld "Nordhäuser Str. 63, 99089 Erfurt-Andreasvorstadt, Deutschland", kein Fehler.
Objektart: input[type=radio][name=propertyType] mit id propertyType0 (Wohnung), propertyType1 (Haus),
  propertyType2 (Mehrfamilienhaus), geklickt wird label.ph-ds-selection-button__label[for=...]
Subtyp -> propertySubtype (mat-select): Einfamilienhaus, Doppelhaushälfte, Reiheneckhaus, Reihenmittelhaus
Transaktionstyp -> dealType (mat-select), Vorgabe Verkauf
Baujahr * -> buildingYear (number, Pflicht)
Modernisierungsjahr -> renovationYear (number)
Wohnfläche (m²) * -> livingArea (number, Pflicht)
Grundstücksfläche (m²) * -> landArea (text, Pflicht, nur bei Haus)
Erbpacht -> isLeasehold (mat-select)
Volumen -> volume, Geschosshöhe -> floorHeight
Anzahl Etagen -> numberOfFloorsInBuilding (number)
Anzahl Zimmer -> numberOfRooms (number)
Anzahl Badezimmer -> numberOfBathrooms (number)
Balkon / Terrasse (m²) -> balconyArea (number)
Garten (m²) -> gardenArea (number, nur bei Wohnung, bei Haus nicht vorhanden)
Garagenplätze -> numberOfIndoorParkingSpaces (number)
Außenparkplätze -> numberOfOutdoorParkingSpaces (number)
Energie-Label -> energyLabel (mat-select): A+, A, B, C, D, E, F, G, H
Heizungsart -> heatingType (mat-select): Dezentral, Zentral (nicht der Energieträger!)
Jahr der Heizungssanierung -> heatingRenovationYear (number)
Weitere Energie-Felder: hotWaterType, numberOfWindows, glazingType, windowsRenovationYear,
  numberOfExternalFacingWalls, facadeRenovationYear, roofRenovationYear, airflowType, referenceArea,
  renewableHybridSystems
Angebotspreis (EUR) -> askingSalePrice (text)
Beschreibung: kein Label, Quill-Editor div.ql-editor[contenteditable=true] hinter der Überschrift
Fotos: input[type=file][multiple][accept="image/*,image/heic,image/heif"], unsichtbar, in ph-ds-file-upload
  NICHT vermessen: wie das Formular ein übergebenes Foto zeigt. Im Lauf 22 (04.12.2026) kam kein zusätzliches img dazu,
  die Fotos waren danach aber im Dossier. Auch nicht vermessen: ob eine zweite Übergabe anhängt oder ersetzt.
  Das Formular rollt in einem inneren Bereich: Ein Bildschirmfoto „der ganzen Seite“ zeigt nur das Fenster.
Anhänge: zweites input[type=file] (ohne multiple, nimmt auch PDF)
Absenden: genau ein form button[type=submit] "Dossier anlegen" (in ph-ds-button.dib-form__action-button)
  Oben in der Leiste gibt es einen zweiten Knopf "Dossier anlegen" (führt zum Formular).

## Auswahllisten (mat-select)
role=combobox, öffnet ein Overlay mit mat-option[role=option]. Die erste Option ist leer.

## Qualität und Zustand
div.ph-ds-stars-picker mit input[type=radio].ph-ds-star-button__control und label[for].
Qualität hat 4 Stufen: simple, normal, high_quality, luxury
  Namen: kitchenStandard, bathroomStandard, flooringStandard, windowsStandard (ids <name>0 bis <name>3)
Zustand hat 3 Stufen: renovation_needed, well_maintained, new_or_recently_renovated
  Namen: kitchenCondition, bathroomCondition, flooringCondition, windowsCondition (ids <name>0 bis <name>2)

## Nicht vermessen
Die Seite eines angelegten Dossiers und der Export (Teilen, Als PDF, Vorlage, Herunterladen).
Dafür müsste ein Dossier angelegt werden.

## Seite eines Dossiers und Export, vermessen am 03.12.2026

Gelesen am eigenen Dossier "ImmoBoost-Demo Fr_VEa59" (vom Skript angelegt), im Browser des Konto-Inhabers.
Nichts heruntergeladen, nichts geändert.

1. Nach "Dossier anlegen" landet man auf /dossier/<UUID>/overview (nicht /dossier/<UUID>).
   Der Titel steht in <h1 class="ph-ds-heading">. Der Seitentitel lautet nur "Überblick | dash".
2. Knopf "Teilen" (button) öffnet ein Fenster "Bitte wählen Sie eine der Freigabeoptionen:" mit drei
   Auswahlknöpfen: input#dib-share-dialogpdf ("Als PDF teilen", vorgewählt), "Web Report",
   "Vollständiges Dossier". Knöpfe "Abbrechen" und "Weiter".
3. "Weiter" zeigt das Fenster "PDF Report exportieren": Auswahl "Neue Vorlage" (vorgewählt) oder
   "Alte Vorlage", Liste Sprache ("Deutsch - Deutschland"), Liste "Vorlage auswählen"
   (vorgewählt "Hochformat - Wohnung/Haus - Marktwert"). Knöpfe "Zurück" und "Weiter".
4. "Weiter" wechselt die Seite: /page-builder/<andere UUID>/preview?context=...
   Seitentitel "Vorschau | Hochformat - Wohnung/Haus - Marktwert | PDF | dash".
   Oben rechts button.btn-primary "Herunterladen", links "Zurück". Die Vorschau zeigt das Deckblatt
   mit dem Kontaktblock des Konto-Inhabers (Personendaten: nicht fotografieren, nicht ins Repo).
5. Nicht gemessen: ob "Herunterladen" eine Datei liefert oder ein neues Fenster öffnet, und wie lange
   der Knopf gesperrt ist.

Die Liste der Vorschläge im Adressfeld, die Auswahllisten und die Sternreihen stehen weiter oben.
Die Bewertung dieses Dossiers ist echt: PriceHubble hat einen Marktwert mit Spanne gerechnet.
