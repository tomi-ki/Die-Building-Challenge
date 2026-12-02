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
