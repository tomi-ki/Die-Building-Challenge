// Texte der Mails. Reiner Text, damit das Postfach genau zeigt, was ein Mailprogramm zeigen würde.

const GRUSS = `ImmoBoost
Demo für die Building Challenge #5`;

export interface MailText {
  betreff: string;
  text: string;
}

export function bestaetigungsMail(p: { basisUrl: string; token: string; titel: string | null }): MailText {
  const worum = p.titel ? ` („${p.titel}“)` : "";
  return {
    betreff: "Bitte bestätigen Sie Ihre E-Mail-Adresse für den ImmoBoost-Report",
    text: `Guten Tag,

Sie haben bei ImmoBoost den Report zu Ihrer Anzeige angefordert${worum}.

Bitte bestätigen Sie Ihre E-Mail-Adresse mit einem Klick:
${p.basisUrl}/bestaetigen/${p.token}

Der Link gilt 24 Stunden. Ohne Bestätigung löschen wir Ihre Angaben danach.

Sie haben nichts angefordert? Dann ignorieren Sie diese Mail. Sie bekommen keine weitere Nachricht von uns.

${GRUSS}`,
  };
}

export function reportMail(p: {
  basisUrl: string;
  id: string;
  score: number;
  preisAnzeigeEur: number;
  abmeldeLink: string;
}): MailText {
  const seite = `${p.basisUrl}/v/${p.id}`;
  return {
    betreff: `Ihr ImmoBoost-Report: ${p.score} von 100 Punkten`,
    text: `Guten Tag,

Ihr Report ist fertig. Ihre Anzeige erreicht ${p.score} von 100 Punkten.

Report ansehen:
${seite}/report

Report als PDF:
${seite}/report.pdf

Unser Angebot: Ihre ganze Anzeige neu für ${p.preisAnzeigeEur} €
Wir schreiben Titel und Beschreibung neu, ordnen Ihre Bilder und zeigen Ihnen, welche Fotos und Angaben noch fehlen. Sie sehen Ihren Score vorher und nachher.
${seite}/angebot

Wir versprechen eine bessere Anzeige, keine Verkaufsgarantie.

Sie möchten keine Mails mehr von uns? Hier widerrufen Sie Ihre Einwilligung:
${p.abmeldeLink}

${GRUSS}`,
  };
}

/** Bestätigung der Einwilligung zur Weitergabe an den Makler, mit dem Weg zum Widerruf. */
export function weitergabeMail(p: { makler: { name: string; firma: string }; text: string; widerrufLink: string }): MailText {
  return {
    betreff: `Ihre Einwilligung: Kontakt an ${p.makler.name}`,
    text: `Guten Tag,

Sie haben eingewilligt, dass ImmoBoost Ihren Kontakt an ${p.makler.name}, ${p.makler.firma}, weitergibt.

Der Wortlaut Ihrer Einwilligung:
„${p.text}“

Die Einwilligung war freiwillig. Report und Hausdossier hängen nicht davon ab.

Sie möchten das nicht mehr? Hier widerrufen Sie die Weitergabe. Ihr Kontakt verschwindet dann beim Makler:
${p.widerrufLink}

${GRUSS}`,
  };
}

/** Das freigegebene Hausdossier geht an den Verkäufer. */
export function dossierMail(p: {
  basisUrl: string;
  id: string;
  titel: string | null;
  abmeldeLink: string;
  /** Nur gesetzt, wenn der Verkäufer der Weitergabe an den Makler zugestimmt hat. */
  weitergabeLink: string | null;
}): MailText {
  const seite = `${p.basisUrl}/v/${p.id}`;
  const worum = p.titel ? ` („${p.titel}“)` : "";
  const weitergabe = p.weitergabeLink
    ? `
Sie haben der Weitergabe Ihres Kontakts an Ihren Makler zugestimmt. Hier widerrufen Sie das:
${p.weitergabeLink}
`
    : "";
  return {
    betreff: "Ihr ImmoBoost-Hausdossier ist fertig",
    text: `Guten Tag,

Ihr Hausdossier${worum} ist fertig. Ein Mensch aus unserem Team hat es geprüft und freigegeben.

Hausdossier als PDF:
${seite}/hausdossier.pdf

Ihre Seite zum Hausdossier:
${seite}/dossier

Das Hausdossier ist die Einschätzung, die sonst ein Makler macht. Es besteht aus zwei Teilen:
- Teil 1: die Marktwertschätzung.
- Teil 2, unsere Einschätzung: Preisempfehlung, Unterlagen-Checkliste, Vermarktungsplan, der Befund in allen 8 Bereichen und alle Annahmen.
- Teil 3: der Foto-Leitfaden. Er zeigt, welche Fotos Ihrer Anzeige fehlen und wie Sie sie selbst aufnehmen.

Es ist eine Marktwertschätzung, kein Verkehrswertgutachten.
${weitergabe}
Sie möchten keine Mails mehr von uns? Hier widerrufen Sie Ihre Einwilligung:
${p.abmeldeLink}

${GRUSS}`,
  };
}
