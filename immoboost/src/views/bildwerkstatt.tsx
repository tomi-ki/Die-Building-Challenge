import type { DeckelStand } from "../domain/bilddeckel.js";
import { VERMERK, type GalerieEintrag } from "../domain/galerie.js";
import { EIGNUNG_TEXT, type Bildauftrag } from "../dossier/bildauftrag.js";
import { FOTO_STAND_TEXT } from "../dossier/vermarktung.js";
import type { Konto } from "../konto/anmeldung.js";
import type { KiBildAnsicht } from "../vorgang/bildwerkstatt.js";
import type { VorgangAnsicht } from "../vorgang/dienst.js";
import type { DossierAnsicht } from "../vorgang/dossier.js";
import { KontoLeiste } from "./konto.js";
import { datumZeit, Seite } from "./layout.js";

// Prüfer-Seite der Bildwerkstatt (AK35, ADR 0010): Original und aufgewertete Fassung nebeneinander,
// annehmen oder verwerfen, Reihenfolge der Galerie, Vorlagen, Hand-Upload, Abschluss. Nüchterne Seite,
// keine Inline-Stile. Bei 390 px stehen die Bilder untereinander.

const zahl = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });
const credits = (n: number): string => `${zahl.format(n)} ${n === 1 ? "Credit" : "Credits"}`;

const STATUS_TEXT: Record<KiBildAnsicht["status"], string> = { offen: "noch nicht entschieden", angenommen: "angenommen", verworfen: "verworfen" };
const STATUS_KLASSE: Record<KiBildAnsicht["status"], string> = { offen: "status-offen", angenommen: "status-gut", verworfen: "status-schlecht" };
const HERKUNFT_TEXT: Record<KiBildAnsicht["herkunft"], string> = { sitzung: "Claude-Session", hand: "von Hand hochgeladen", demo: "Demo-Satz aus dem Repo" };

export const REGEL_GALERIE =
  "In die Galerie und zu PriceHubble gehen nur Fotos der Anzeige und angenommene aufgewertete Fassungen genau dieser Fotos. Beispielbilder stehen nur im Foto-Leitfaden.";

export interface BildwerkstattProps {
  v: VorgangAnsicht;
  dossier: DossierAnsicht;
  auftrag: Bildauftrag;
  kiBilder: KiBildAnsicht[];
  galerie: GalerieEintrag[];
  /** Nummern der Fotos, die der Prüfer aus der Galerie genommen hat. */
  herausgenommen: number[];
  deckel: DeckelStand;
  /** Namen der Modelle für die Anzeige. */
  modelle: Record<string, { name: string; credits: number }>;
  /** true = Für diese Anzeige liegt ein fester Satz Beispiel-Bilder im Repo, der noch nicht geladen ist. */
  demoSatz: boolean;
  konto: Konto;
  token: string;
  meldung?: string;
}

function KiBild(p: { id: string; k: KiBildAnsicht; modelle: BildwerkstattProps["modelle"]; token: string; offen: boolean }) {
  const { k } = p;
  const modell = p.modelle[k.modell]?.name ?? k.modell;
  return (
    <figure class={`bw-bild bw-${k.status}`}>
      <div class="bw-rahmen">
        <img src={`/pruefer/${p.id}/bilder/ki/${k.id}`} alt={`${VERMERK[k.art]}, ${modell}`} loading="lazy" width={k.breite} height={k.hoehe} />
        <span class="bw-vermerk">{VERMERK[k.art]}</span>
      </div>
      <figcaption>
        <strong>{modell}</strong> · {credits(k.credits)} · {HERKUNFT_TEXT[k.herkunft]}
        <br />
        <span class={`status ${STATUS_KLASSE[k.status]}`}>{STATUS_TEXT[k.status]}</span>
        {k.entschiedenDurch && k.entschiedenAm ? <span class="klein"> durch {k.entschiedenDurch}, {datumZeit(k.entschiedenAm)}</span> : null}
      </figcaption>
      {p.offen && (
        <form class="bw-knoepfe" method="post" action={`/pruefer/${p.id}/bilder/${k.id}/entscheiden`}>
          <input type="hidden" name="_t" value={p.token} />
          <button type="submit" name="entscheidung" value="angenommen" class="bw-knopf bw-ja" disabled={k.status === "angenommen"}>
            Annehmen
          </button>
          <button type="submit" name="entscheidung" value="verworfen" class="bw-knopf" disabled={k.status === "verworfen"}>
            Verwerfen
          </button>
        </form>
      )}
    </figure>
  );
}

export function BildwerkstattSeite(p: BildwerkstattProps) {
  const { v, dossier, auftrag, deckel } = p;
  const offen = v.zustand === "dossier_bezahlt";
  const unentschieden = p.kiBilder.filter((k) => k.status === "offen").length;
  const motivName = new Map(auftrag.vorlagen.map((x) => [x.kennung, x.motiv]));
  const fotoMotiv = new Map(auftrag.aufwerten.map((x) => [x.nummer, x.motiv]));
  // Vorlagen zu einem Motiv, das (inzwischen) nicht mehr im Auftrag steht, gehen nicht verloren.
  const fremdeVorlagen = p.kiBilder.filter((k) => k.art === "vorlage" && !motivName.has(k.motiv ?? ""));
  return (
    <Seite titel={`ImmoBoost Prüfer: Bildwerkstatt ${dossier.titel}`} art="nuechtern">
      <main class="blatt">
        <KontoLeiste konto={p.konto} token={p.token} />
        <p class="zurueck">
          <a href={`/pruefer/${v.id}`}>Zurück zum Dossier</a>
        </p>
        <section class="held">
          <p class="ueber">Prüfer · Bildwerkstatt</p>
          <h1>{dossier.titel}</h1>
          <p class="vorspann">{v.eckdaten?.titel ?? "Anzeige ohne Titel"}</p>
          <p class="banner banner-leise" role="note">
            {REGEL_GALERIE}
          </p>
          {!offen && (
            <p class="hinweisbox" role="status">
              {dossier.bilderStand === "offen"
                ? "Dieser Vorgang ist älter als die Bildwerkstatt. In seiner Galerie stehen nur die Fotos der Anzeige."
                : `Abgeschlossen${dossier.bilderAm ? ` am ${datumZeit(dossier.bilderAm)}` : ""}${dossier.bilderDurch ? ` durch ${dossier.bilderDurch}` : ""}: ${
                    dossier.bilderStand === "freigegeben" ? "mit den angenommenen KI-Bildern" : "ohne KI-Bilder"
                  }. Die Auswahl steht fest.`}
            </p>
          )}
          {p.meldung && (
            <p class="meldung" role="alert">
              {p.meldung}
            </p>
          )}
        </section>

        <section class="karte bw-deckel">
          <h2 class="ohne-abstand">Deckel</h2>
          <dl class="bw-zahlen">
            <div>
              <dt>Heute verbraucht</dt>
              <dd>
                {zahl.format(deckel.verbrauchtHeute)} von {credits(deckel.deckelTag)}
              </dd>
            </div>
            <div>
              <dt>KI-Bilder in diesem Dossier</dt>
              <dd>
                {deckel.imDossier} von {deckel.maxJeDossier}
              </dd>
            </div>
          </dl>
          <p class="hilfe">
            Jede Erzeugung wird vorher gebucht. Über dem Deckel bucht die App nichts, und ohne Buchung liest sie nichts ein.
            Preise: {Object.values(p.modelle).map((m) => `${m.name} ${credits(m.credits)}`).join(", ")}.
          </p>
        </section>

        <section>
          <h2>Fotos der Anzeige</h2>
          {auftrag.aufwerten.length === 0 && <p class="leer">Zu dieser Anzeige gibt es keine Fotos. Aufwerten lässt sich nichts.</p>}
          {auftrag.aufwerten.map((f) => {
            const fassungen = p.kiBilder.filter((k) => k.art === "aufgewertet" && k.bezugBild === f.nummer);
            return (
              <article class="karte bw-foto">
                <h3 class="ohne-abstand">
                  Foto {f.nummer} · {f.motiv}
                </h3>
                <p>
                  <span class={`status bw-eignung-${f.eignung}`}>{EIGNUNG_TEXT[f.eignung]}</span> {f.grund}
                  {f.hinweis ? <span class="klein"> Im Check notiert: „{f.hinweis}“</span> : null}
                </p>
                <div class="bw-paar">
                  <figure class="bw-bild">
                    <div class="bw-rahmen">
                      <img src={`/v/${v.id}/bild/${f.nummer}`} alt={`Foto ${f.nummer} der Anzeige: ${f.motiv}`} loading="lazy" width={f.breite} height={f.hoehe} />
                    </div>
                    <figcaption>
                      <strong>Original</strong> · Foto der Anzeige
                    </figcaption>
                  </figure>
                  {fassungen.map((k) => (
                    <KiBild id={v.id} k={k} modelle={p.modelle} token={p.token} offen={offen} />
                  ))}
                </div>
                {fassungen.length === 0 && f.eignung === "aufwerten" && <p class="hilfe">Noch keine aufgewertete Fassung eingelesen.</p>}
                {f.anweisung && (
                  <details class="selbst">
                    <summary>Anweisung für die Claude-Session</summary>
                    <p class="bw-anweisung">{f.anweisung}</p>
                    <p class="klein">
                      Seitenverhältnis {f.seitenverhaeltnis} ({f.breite} × {f.hoehe} px)
                    </p>
                  </details>
                )}
              </article>
            );
          })}
        </section>

        <section>
          <h2>Galerie für PriceHubble</h2>
          <p>
            In dieser Reihenfolge lädt das Skript die Bilder hoch, eines nach dem anderen. Das erste ist das Titelbild.
            {p.galerie.length === 0 ? " Gerade steht kein Bild in der Galerie: Der Lauf geht dann ohne Fotos." : ""}
          </p>
          <ol class="bw-galerie">
            {p.galerie.map((e, i) => (
              <li class="karte">
                <img
                  src={e.quelle === "aufgewertet" ? `/pruefer/${v.id}/bilder/ki/${e.kiId}` : `/v/${v.id}/bild/${e.nummer}`}
                  alt={`Foto ${e.nummer}${e.quelle === "aufgewertet" ? `, ${VERMERK.aufgewertet}` : ""}`}
                  loading="lazy"
                  width="160"
                  height="107"
                />
                <div>
                  <p class="bw-galerie-name">
                    <strong>
                      {i + 1}. Foto {e.nummer}
                    </strong>{" "}
                    {fotoMotiv.get(e.nummer) ?? ""}
                    {i === 0 && <span class="status status-gut bw-titel">Titelbild</span>}
                  </p>
                  <p class="klein">{e.quelle === "aufgewertet" ? `${VERMERK.aufgewertet}: Der Vermerk steht im hochgeladenen Bild.` : "Original der Anzeige"}</p>
                  {offen && (
                    <form class="bw-knoepfe" method="post" action={`/pruefer/${v.id}/bilder/galerie`}>
                      <input type="hidden" name="_t" value={p.token} />
                      <input type="hidden" name="nummer" value={String(e.nummer)} />
                      <button type="submit" name="aktion" value="titel" class="bw-knopf" disabled={i === 0}>
                        Als Titelbild
                      </button>
                      <button type="submit" name="aktion" value="hoch" class="bw-knopf" disabled={i === 0} aria-label={`Foto ${e.nummer} nach oben`}>
                        ↑
                      </button>
                      <button type="submit" name="aktion" value="runter" class="bw-knopf" disabled={i === p.galerie.length - 1} aria-label={`Foto ${e.nummer} nach unten`}>
                        ↓
                      </button>
                      <button type="submit" name="aktion" value="raus" class="bw-knopf">
                        Aus der Galerie nehmen
                      </button>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ol>
          {p.herausgenommen.length > 0 && (
            <div class="bw-raus">
              <p class="klein">Nicht in der Galerie:</p>
              {p.herausgenommen.map((n) => (
                <form class="bw-knoepfe" method="post" action={`/pruefer/${v.id}/bilder/galerie`}>
                  <input type="hidden" name="_t" value={p.token} />
                  <input type="hidden" name="nummer" value={String(n)} />
                  <span>
                    Foto {n} {fotoMotiv.get(n) ?? ""}
                  </span>
                  {offen && (
                    <button type="submit" name="aktion" value="rein" class="bw-knopf">
                      Wieder aufnehmen
                    </button>
                  )}
                </form>
              ))}
            </div>
          )}
        </section>

        <section>
          <h2>Vorlagen für fehlende Motive</h2>
          <p>
            Diese Motive fehlen laut Foto-Liste oder sollen neu aufgenommen werden. Ein Beispielbild zeigt dem Verkäufer, wie
            das Foto aussehen soll. Es zeigt nie sein Haus und geht nie in die Galerie.
          </p>
          {auftrag.vorlagen.length === 0 && <p class="leer">Laut Foto-Liste fehlt kein Motiv.</p>}
          {auftrag.vorlagen.map((m) => {
            const bilder = p.kiBilder.filter((k) => k.art === "vorlage" && k.motiv === m.kennung);
            return (
              <article class="karte bw-foto">
                <h3 class="ohne-abstand">{m.motiv}</h3>
                <p>
                  <span class={`status f-${m.stand}`}>{FOTO_STAND_TEXT[m.stand]}</span>
                  <span class="klein"> Kennung für das Einlesen: {m.kennung}</span>
                </p>
                {bilder.length > 0 && (
                  <div class="bw-paar">
                    {bilder.map((k) => (
                      <KiBild id={v.id} k={k} modelle={p.modelle} token={p.token} offen={offen} />
                    ))}
                  </div>
                )}
                {bilder.length === 0 && <p class="hilfe">{m.beispiel ? "Noch kein Beispielbild eingelesen." : "Für dieses Motiv gibt es kein Beispielbild: Es ist kein Foto."}</p>}
                <dl class="bw-anleitung">
                  <dt>Standpunkt</dt>
                  <dd>{m.anleitung.standpunkt}</dd>
                  <dt>Höhe</dt>
                  <dd>{m.anleitung.hoehe}</dd>
                  <dt>Tageszeit</dt>
                  <dd>{m.anleitung.tageszeit}</dd>
                  <dt>Format</dt>
                  <dd>{m.anleitung.format}</dd>
                  <dt>Vorher wegräumen</dt>
                  <dd>{m.anleitung.wegraeumen}</dd>
                </dl>
                {m.beispiel && (
                  <details class="selbst">
                    <summary>Beschreibung des Beispielbilds für die Claude-Session</summary>
                    <p class="bw-anweisung">{m.beispiel}</p>
                  </details>
                )}
              </article>
            );
          })}
          {fremdeVorlagen.length > 0 && (
            <article class="karte bw-foto">
              <h3 class="ohne-abstand">Weitere Beispielbilder</h3>
              <div class="bw-paar">
                {fremdeVorlagen.map((k) => (
                  <KiBild id={v.id} k={k} modelle={p.modelle} token={p.token} offen={offen} />
                ))}
              </div>
            </article>
          )}
        </section>

        {offen && (
          <>
            {p.demoSatz && (
              <section class="karte">
                <h2 class="ohne-abstand">Beispiel-Bilder der Demo</h2>
                <p>
                  Für die Beispiel-Anzeige liegt ein fester Satz erzeugter Bilder im Repo. Der Knopf lädt ihn, ohne etwas zu
                  erzeugen und ohne Credits. Über jedes Bild entscheiden Sie danach wie sonst auch.
                </p>
                <form method="post" action={`/pruefer/${v.id}/bilder/demo`} data-wartet>
                  <input type="hidden" name="_t" value={p.token} />
                  <button type="submit" class="leise">
                    Beispiel-Bilder der Demo laden
                  </button>
                </form>
              </section>
            )}

            <section class="karte">
              <details class="bw-hand">
                <summary>Ausweg: ein KI-Bild von Hand hochladen</summary>
                <form class="formular" method="post" action={`/pruefer/${v.id}/bilder/hand-upload`} enctype="multipart/form-data" data-wartet>
                  <input type="hidden" name="_t" value={p.token} />
                  <p class="hilfe">
                    Für den Fall, dass keine Claude-Session zur Hand ist: Bild selbst erzeugen, hier hochladen. Es zählt wie
                    jedes KI-Bild gegen den Deckel und trägt im Dossier denselben Vermerk.
                  </p>
                  <label for="bw-art">Art</label>
                  <select id="bw-art" name="art">
                    <option value="aufgewertet">Aufgewertete Fassung eines Fotos der Anzeige</option>
                    <option value="vorlage">Beispielbild für ein fehlendes Motiv</option>
                  </select>
                  <label for="bw-bezug">Bei „aufgewertet“: Nummer des Fotos</label>
                  <select id="bw-bezug" name="bezug">
                    <option value="">keines</option>
                    {auftrag.aufwerten.map((f) => (
                      <option value={String(f.nummer)}>
                        Foto {f.nummer} · {f.motiv}
                      </option>
                    ))}
                  </select>
                  <label for="bw-motiv">Bei „Beispielbild“: Motiv</label>
                  <select id="bw-motiv" name="motiv">
                    <option value="">keines</option>
                    {auftrag.vorlagen
                      .filter((m) => m.beispiel)
                      .map((m) => (
                        <option value={m.kennung}>{m.motiv}</option>
                      ))}
                  </select>
                  <label for="bw-modell">Modell</label>
                  <input type="text" id="bw-modell" name="modell" maxlength={60} placeholder="z. B. Nano Banana Pro" />
                  <label for="bw-credits">Verbrauchte Credits</label>
                  <input type="text" id="bw-credits" name="credits" inputmode="decimal" maxlength={6} value="0" />
                  <label for="bw-datei">Bild (JPG, PNG oder WebP, höchstens 25 MB)</label>
                  <input type="file" id="bw-datei" name="bild" accept="image/jpeg,image/png,image/webp" required />
                  <button type="submit" class="leise">
                    Bild hochladen
                  </button>
                </form>
              </details>
            </section>

            <section class="karte angebot" id="abschluss">
              <h2 class="ohne-abstand">Abschluss</h2>
              <p>
                Mit dem Abschluss steht die Auswahl fest, und der PriceHubble-Lauf startet. Angenommene aufgewertete Fotos
                gehen mit Vermerk in die Galerie, angenommene Beispielbilder in den Foto-Leitfaden.
              </p>
              {unentschieden > 0 && (
                <p class="meldung" role="note">
                  Über {unentschieden} {unentschieden === 1 ? "Bild ist" : "Bilder ist"} noch nicht entschieden. Bitte erst annehmen oder verwerfen.
                </p>
              )}
              <form method="post" action={`/pruefer/${v.id}/bilder/abschliessen`} data-wartet>
                <input type="hidden" name="_t" value={p.token} />
                <button type="submit" name="modus" value="freigegeben" class="haupt" disabled={unentschieden > 0}>
                  Bilder freigeben und Lauf starten
                </button>
                <button type="submit" name="modus" value="ohne_ki" class="leise">
                  Ohne KI-Bilder fortfahren
                </button>
                <p class="hilfe">„Ohne KI-Bilder“ heißt: In die Galerie gehen nur die Fotos der Anzeige, der Leitfaden zeigt nur die Anleitungen.</p>
              </form>
            </section>
          </>
        )}
      </main>
    </Seite>
  );
}
