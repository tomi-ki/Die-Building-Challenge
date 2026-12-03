/**
 * Wartet so viele Millisekunden oder bis zum Abbruch, je nachdem, was zuerst kommt.
 * Bei 0 gibt es keine Uhr: Tests warten dann gar nicht.
 */
export function warte(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) return Promise.resolve();
  return new Promise<void>((fertig) => {
    const ende = (): void => {
      clearTimeout(uhr);
      signal?.removeEventListener("abort", ende);
      fertig();
    };
    const uhr = setTimeout(ende, ms);
    signal?.addEventListener("abort", ende, { once: true });
  });
}
