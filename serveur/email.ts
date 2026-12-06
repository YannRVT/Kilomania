// E-mails sortants (consentement parental) par l'API de Resend.
// Sans clé (développement), l'e-mail est écrit dans le journal du serveur au lieu d'être envoyé.

export interface Email {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export type EnvoyerEmail = (e: Email) => Promise<void>;

export const URL_RESEND = "https://api.resend.com/emails";

export function envoyeurResend(o: { url: string; cle: string | undefined; expediteur: string }): EnvoyerEmail {
  return async (e) => {
    if (!o.cle) {
      console.warn(`E-mail non envoyé (RESEND_API_KEY absente) → ${e.to} : ${e.subject}\n${e.text}`);
      return;
    }
    const r = await fetch(o.url, {
      method: "POST",
      headers: { authorization: `Bearer ${o.cle}`, "content-type": "application/json" },
      body: JSON.stringify({ from: o.expediteur, to: [e.to], subject: e.subject, html: e.html, text: e.text }),
    });
    if (!r.ok) throw new Error(`Resend : HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  };
}
