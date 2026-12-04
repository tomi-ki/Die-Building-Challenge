import { datumDeutsch, type Block, type TextTeil, type VersionsStand } from "../version.js";
import { Seite } from "./layout.js";

/** Gibt die Teile einer Zeile aus. Der Text kommt aus einer Datei und wird von JSX maskiert. */
function Zeile(p: { teile: TextTeil[] }) {
  return (
    <>
      {p.teile.map((t) => (t.art === "fett" ? <strong>{t.text}</strong> : t.art === "code" ? <code>{t.text}</code> : t.text))}
    </>
  );
}

/** tiefer: Überschriften der Datei rücken um so viele Stufen nach unten, damit die Seite eine h1 behält. */
function Bloecke(p: { bloecke: Block[]; tiefer: number }) {
  return (
    <>
      {p.bloecke.map((b) => {
        if (b.art === "liste") {
          return (
            <ul>
              {b.punkte.map((x) => (
                <li>
                  <Zeile teile={x} />
                </li>
              ))}
            </ul>
          );
        }
        if (b.art === "absatz") {
          return (
            <p>
              <Zeile teile={b.teile} />
            </p>
          );
        }
        return b.stufe + p.tiefer <= 2 ? (
          <h2>
            <Zeile teile={b.teile} />
          </h2>
        ) : (
          <h3>
            <Zeile teile={b.teile} />
          </h3>
        );
      })}
    </>
  );
}

export function VersionSeite(p: { stand: VersionsStand }) {
  const { stand } = p;
  return (
    <Seite titel="ImmoBoost: Versionen und Änderungen" art="nuechtern">
      <main class="blatt">
        <section class="held">
          <p class="ueber">Stand dieser Demo</p>
          <h1>Versionen und Änderungen</h1>
          <p class="vorspann">
            Hier läuft Version {stand.version}
            {stand.datum ? ` vom ${stand.datum}` : ""}, Commit <code>{stand.commit}</code>. Die neueste Version steht oben.
          </p>
        </section>
        {stand.versionen.length === 0 ? (
          <p class="leer">Zu dieser Demo liegt kein Changelog vor.</p>
        ) : (
          stand.versionen.map((v) => (
            <article class={`karte version${v.version === stand.version ? " version-jetzt" : ""}`} id={`v${v.version}`}>
              <h2>Version {v.version}</h2>
              <p class="version-zeile">
                {[v.datum ? datumDeutsch(v.datum) : null, v.zusatz || null, v.version === stand.version ? "läuft gerade" : null]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <Bloecke bloecke={v.bloecke} tiefer={1} />
            </article>
          ))
        )}
        <p class="zurueck">
          <a href="/">Zur Startseite</a>
        </p>
      </main>
    </Seite>
  );
}

/** Eine eigene Markdown-Datei als Seite, zum Beispiel die Bildnachweise. */
export function Textseite(p: { titel: string; bloecke: Block[] }) {
  // Die erste Überschrift der Datei ist der Titel der Seite.
  const erste = p.bloecke[0];
  const kopf = erste?.art === "ueberschrift" && erste.stufe === 1 ? erste : null;
  return (
    <Seite titel={`ImmoBoost: ${p.titel}`} art="nuechtern">
      <main class="blatt textseite">
        <section class="held">
          <h1>{kopf ? <Zeile teile={kopf.teile} /> : p.titel}</h1>
        </section>
        <Bloecke bloecke={kopf ? p.bloecke.slice(1) : p.bloecke} tiefer={0} />
        <p class="zurueck">
          <a href="/">Zur Startseite</a>
        </p>
      </main>
    </Seite>
  );
}
