import type { FotoMotiv, FotoStand } from "./vermarktung.js";

/**
 * Foto-Leitfaden im Hausdossier (AK38, ADR 0010). Je Motiv der Foto-Liste eine feste Aufnahme-Anleitung
 * für den Verkäufer und die Beschreibung des Beispielbilds für die Bildwerkstatt. Nichts davon kommt aus
 * einem KI-Aufruf. Die Kennungen sind die der Foto-Liste (src/dossier/vermarktung.ts).
 */
export interface Anleitung {
  /** Wo man steht und wohin man fotografiert. */
  standpunkt: string;
  /** In welcher Höhe die Kamera ist. */
  hoehe: string;
  tageszeit: string;
  format: string;
  /** Was vor der Aufnahme aus dem Bild muss. */
  wegraeumen: string;
}

export interface MotivAnleitung extends Anleitung {
  /**
   * Beschreibung des Beispielbilds für die Bildwerkstatt: fotoreal, aber neutral und als Beispiel
   * erkennbar. null = Für dieses Motiv gibt es kein Beispielbild (der Grundriss ist kein Foto).
   */
  beispiel: string | null;
}

const QUER = "Querformat, Handy waagerecht halten. Kein Weitwinkel-Zusatz, kein Filter.";
/**
 * Steht in jeder Beschreibung eines Beispielbilds. "Keine Tiere" kam am 03.12.2026 dazu: Das erste
 * Beispielbild für den Garten zeigte einen Hund.
 */
const AUSSEN = "Neutrales Beispielbild für eine Foto-Anleitung: fotoreal, schlicht und allgemein gehalten, keine Menschen, keine Tiere, keine Schrift, keine Markenzeichen. Es zeigt kein bestimmtes Haus.";
const NEUTRAL = AUSSEN.replace("allgemein gehalten,", "allgemein gehalten, helle zurückhaltende Einrichtung ohne auffällige Einzelstücke,");

export const ANLEITUNGEN: Record<string, MotivAnleitung> = {
  aussenansicht: {
    standpunkt: "Schräg vor dem Haus, so dass Vorderseite und eine Seitenwand zu sehen sind. So weit zurück, dass Dach und Sockel ganz im Bild sind.",
    hoehe: "Brusthöhe, das Handy gerade halten. Die Hauskanten sollen senkrecht stehen.",
    tageszeit: "Bei Sonne, wenn die Vorderseite im Licht liegt. Nicht gegen die Sonne.",
    format: QUER,
    wegraeumen: "Auto aus der Einfahrt, Mülltonnen, Gartengeräte, Wäsche und Spielzeug.",
    beispiel: `${AUSSEN} Außenansicht eines schlichten Einfamilienhauses mit Satteldach und heller Putzfassade, schräg von vorn bei Sonne, gepflegter Vorgarten, leere Einfahrt, blauer Himmel mit wenigen Wolken, senkrechte Hauskanten.`,
  },
  wohnzimmer: {
    standpunkt: "Aus einer Ecke oder aus der Tür, schräg durch den Raum zum Fenster hin. Möglichst viel Boden und zwei Wände im Bild.",
    hoehe: "Etwa Hüfthöhe bis Brusthöhe (1,10 bis 1,30 m), das Handy gerade halten.",
    tageszeit: "Tagsüber bei hellem Tageslicht, Vorhänge auf. Deckenlicht und Lampen an.",
    format: QUER,
    wegraeumen: "Fernbedienungen, Zeitschriften, Kabel, Decken, Wäsche, persönliche Fotos.",
    beispiel: `${NEUTRAL} Helles Wohnzimmer, aus der Raumecke in Hüfthöhe fotografiert, Tageslicht durch ein großes Fenster, schlichtes helles Sofa, Holzboden, zwei Wände und viel Boden im Bild, aufgeräumt.`,
  },
  kueche: {
    standpunkt: "Aus der Tür oder der gegenüberliegenden Ecke, so dass die ganze Küchenzeile zu sehen ist.",
    hoehe: "Brusthöhe, knapp über der Arbeitsplatte. Gerade halten.",
    tageszeit: "Tagsüber, Licht an, auch das Licht unter den Hängeschränken.",
    format: QUER,
    wegraeumen: "Geschirr, Spülmittel, Lappen, Kleingeräte, Magnete und Zettel am Kühlschrank.",
    beispiel: `${NEUTRAL} Aufgeräumte Einbauküche mit hellen Fronten, aus der Tür in Brusthöhe fotografiert, freie Arbeitsflächen, Tageslicht vom Fenster, ganze Küchenzeile im Bild.`,
  },
  bad: {
    standpunkt: "Aus der Tür, schräg in den Raum. Nicht in den Spiegel fotografieren.",
    hoehe: "Brusthöhe, gerade halten.",
    tageszeit: "Tagsüber, alle Lampen an.",
    format: QUER,
    wegraeumen: "Handtücher bis auf ein frisches, Pflegemittel, Zahnbürsten, Wäschekorb. WC-Deckel zu.",
    beispiel: `${NEUTRAL} Sauberes Badezimmer mit hellen Fliesen, Waschtisch und Dusche, aus der Tür in Brusthöhe fotografiert, WC-Deckel geschlossen, ein gefaltetes Handtuch, gutes Licht, kein Fotograf im Spiegel.`,
  },
  schlafzimmer: {
    standpunkt: "Aus der Tür oder der Ecke, schräg über das Bett zum Fenster.",
    hoehe: "Hüfthöhe bis Brusthöhe, gerade halten.",
    tageszeit: "Tagsüber bei Tageslicht, Vorhänge auf.",
    format: QUER,
    wegraeumen: "Kleidung, Wäsche, Medikamente, persönliche Fotos. Bett glatt machen.",
    beispiel: `${NEUTRAL} Ruhiges Schlafzimmer, von der Tür aus in Brusthöhe schräg durch den ganzen Raum fotografiert: das ganze Doppelbett mit glatt gemachter heller Bettwäsche in der Bildmitte, dahinter ein Fenster mit Tageslicht, schlichter Kleiderschrank an der Wand, Holzboden, viel Boden und zwei Wände im Bild, aufgeräumt.`,
  },
  garten: {
    standpunkt: "Zwei Bilder: einmal vom Haus in den Garten, einmal vom Ende des Gartens zum Haus.",
    hoehe: "Brusthöhe, gerade halten.",
    tageszeit: "Bei Sonne am Vormittag oder späten Nachmittag, nicht in der grellen Mittagssonne.",
    format: QUER,
    wegraeumen: "Gartengeräte, Schlauch, Spielzeug, Wäscheständer, Mülltonnen. Rasen vorher mähen.",
    beispiel: `${AUSSEN} Gepflegter Garten mit frisch gemähtem Rasen, vom Ende des Gartens aus in Brusthöhe zum Haus hin fotografiert, im Hintergrund ein schlichtes, gepflegtes helles Einfamilienhaus mit sauberer Fassade, Hecke am Rand, leerer Rasen ohne Gegenstände, weiches Nachmittagslicht.`,
  },
  terrasse: {
    standpunkt: "Vom Rand der Terrasse oder des Balkons schräg über die Fläche, mit einem Stück Ausblick.",
    hoehe: "Brusthöhe, gerade halten.",
    tageszeit: "Bei Sonne, wenn die Fläche im Licht liegt.",
    format: QUER,
    wegraeumen: "Abdeckplanen, Grill, leere Blumentöpfe, Putzzeug. Tisch und zwei Stühle stehen lassen: Sie zeigen die Größe.",
    beispiel: `${AUSSEN} Aufgeräumte Terrasse mit einem schlichten Tisch und zwei Stühlen, schräg über die Fläche fotografiert, Blick in einen grünen Garten, Sonne.`,
  },
  garage: {
    standpunkt: "Schräg vor der Garage oder dem Stellplatz, mit der Zufahrt im Bild.",
    hoehe: "Brusthöhe, gerade halten.",
    tageszeit: "Bei Tageslicht.",
    format: QUER,
    wegraeumen: "Auto, Fahrräder, Mülltonnen. Tor offen oder Platz leer.",
    beispiel: `${AUSSEN} Schlichte Einzelgarage mit geöffnetem Tor und leerem Stellplatz davor, schräg von vorn bei Tageslicht fotografiert, saubere Zufahrt.`,
  },
  treppenhaus: {
    standpunkt: "Vom Eingang aus, so dass Tür, Briefkästen und der Anfang der Treppe zu sehen sind.",
    hoehe: "Brusthöhe, gerade halten.",
    tageszeit: "Tagsüber, Licht im Treppenhaus an.",
    format: QUER,
    wegraeumen: "Schuhe, Kinderwagen, Werbung auf den Briefkästen. Vorher kurz durchkehren.",
    beispiel: `${NEUTRAL} Gepflegtes, helles Treppenhaus eines Mehrparteienhauses, vom Eingang aus fotografiert, saubere Stufen, Briefkästen an der Wand, Licht an.`,
  },
  grundriss: {
    standpunkt: "Kein Foto vom Papier an der Wand: den Plan flach hinlegen und senkrecht von oben aufnehmen, besser scannen.",
    hoehe: "Senkrecht über der Mitte des Plans, so dass die Ränder gerade sind.",
    tageszeit: "Bei gleichmäßigem Licht ohne Schatten des Handys.",
    format: "Als Scan oder PDF, sonst ein gerades Foto. Jedes Geschoss einzeln, mit Maßen und Raumbezeichnungen lesbar.",
    wegraeumen: "Namen, Unterschriften und Aktenzeichen abdecken.",
    beispiel: null,
  },
};

/** Für Motive ohne eigenen Eintrag. Kommt ein Motiv neu auf die Foto-Liste, steht hier wenigstens etwas Brauchbares. */
export const ALLGEMEINE_ANLEITUNG: MotivAnleitung = {
  standpunkt: "Aus einer Ecke schräg in den Raum, so dass möglichst viel zu sehen ist.",
  hoehe: "Brusthöhe, das Handy gerade halten.",
  tageszeit: "Tagsüber bei Tageslicht, Licht an.",
  format: QUER,
  wegraeumen: "Alles Persönliche und alles, was lose herumliegt.",
  beispiel: null,
};

export const anleitungFuer = (kennung: string): MotivAnleitung => ANLEITUNGEN[kennung] ?? ALLGEMEINE_ANLEITUNG;

/** Motive, zu denen der Leitfaden etwas sagt: was fehlt und was neu aufgenommen werden soll. */
export const brauchtAnleitung = (f: Pick<FotoMotiv, "stand">): boolean => f.stand === "fehlt" || f.stand === "schwach";

export interface LeitfadenVergleich {
  /** Nummer des Fotos in der Anzeige. */
  nummer: number;
  motiv: string;
  /** Beide Bilder als data-Adresse: Das Druckdokument lädt nichts nach. */
  vorher: string;
  nachher: string;
  modell: string;
  /** true = nur heller und kontrastreicher, ohne KI. Dann steht am Bild kein KI-Vermerk. */
  nurAufgehellt?: boolean;
}

/** Ist und Soll eines Raums (0.9.0): das Foto, wie es in der Galerie steht, und der Einrichtungsvorschlag dazu. */
export interface LeitfadenEinrichtung {
  nummer: number;
  motiv: string;
  ist: string;
  soll: string;
  modell: string;
}

export interface LeitfadenMotiv {
  kennung: string;
  name: string;
  stand: FotoStand;
  tipp: string;
  anleitung: Anleitung;
  /** Das Beispielbild als data-Adresse mit dem Modell, das es erzeugt hat. null = keines. */
  beispiel: { bild: string; modell: string } | null;
}

export interface FotoLeitfaden {
  vergleiche: LeitfadenVergleich[];
  einrichtungen: LeitfadenEinrichtung[];
  motive: LeitfadenMotiv[];
  /** true = Im Leitfaden steht mindestens ein KI-Bild. */
  mitKi: boolean;
}

/** Der Leitfaden ohne Bilder: nur die Anleitungen zu den Motiven, die fehlen oder neu aufzunehmen sind. */
export function baueLeitfaden(
  fotos: FotoMotiv[],
  bilder: { vergleiche: LeitfadenVergleich[]; beispiele: Map<string, { bild: string; modell: string }>; einrichtungen?: LeitfadenEinrichtung[] } = { vergleiche: [], beispiele: new Map() },
): FotoLeitfaden {
  const motive = fotos.filter(brauchtAnleitung).map((f) => {
    const { beispiel: _beschreibung, ...anleitung } = anleitungFuer(f.kennung);
    return { kennung: f.kennung, name: f.name, stand: f.stand, tipp: f.tipp, anleitung, beispiel: bilder.beispiele.get(f.kennung) ?? null };
  });
  const einrichtungen = bilder.einrichtungen ?? [];
  return {
    vergleiche: bilder.vergleiche,
    einrichtungen,
    motive,
    mitKi: bilder.vergleiche.some((v) => !v.nurAufgehellt) || einrichtungen.length > 0 || motive.some((m) => m.beispiel !== null),
  };
}
