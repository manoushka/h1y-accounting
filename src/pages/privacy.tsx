/** Page publique exigée par Google pour publier l'app OAuth. */
export function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16 text-sm leading-relaxed">
      <h1 className="mb-2 text-2xl font-semibold">Règles de confidentialité — Portail H1Y</h1>
      <p className="mb-8 text-muted-foreground">Studio H1Y inc. · 3032, rue Dandurand, Montréal (Québec) H1Y 1T8 · manon.mialet@gmail.com</p>
      <div className="flex flex-col gap-5">
        <p>
          Le Portail H1Y est l’outil de gestion interne de Studio H1Y inc. (devis, factures, dépenses). Seuls les associés du studio,
          dont l’adresse courriel est autorisée, peuvent s’y connecter.
        </p>
        <section>
          <h2 className="mb-1 font-semibold">Données Google utilisées</h2>
          <ul className="list-disc pl-5">
            <li>Connexion : votre nom et votre adresse courriel, uniquement pour vérifier que vous êtes autorisé à accéder au portail.</li>
            <li>
              Google Drive (facultatif) : accès limité aux fichiers créés par le portail (autorisation « drive.file »). Le portail y range
              les reçus et factures joints aux dépenses, dans le dossier choisi par le studio. Il ne lit ni ne modifie aucun autre fichier.
            </li>
          </ul>
        </section>
        <section>
          <h2 className="mb-1 font-semibold">Conservation et partage</h2>
          <p>
            Les données sont hébergées chez Cloudflare et ne servent qu’à la gestion du studio. Elles ne sont ni vendues, ni partagées,
            ni utilisées à des fins publicitaires. L’accès à Google Drive peut être retiré à tout moment depuis le portail
            (Paramètres → Google Drive) ou depuis votre compte Google.
          </p>
        </section>
        <section>
          <h2 className="mb-1 font-semibold">Contact</h2>
          <p>Pour toute question : manon.mialet@gmail.com.</p>
        </section>
      </div>
    </main>
  )
}
