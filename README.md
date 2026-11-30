# Portail H1Y

Le « Wave maison » de Studio H1Y inc. : devis, factures, dépenses, notes de frais, pigistes, comptes des associés et rapports TPS/TVQ.

Cahier des charges : projet Claude « Studio H1Y » → `portail-h1y-cahier-des-charges.md`.

## Pile

- **Interface** : React (Vite) + shadcn/ui sur Base UI + Tailwind CSS. Le thème est dans `src/index.css` (variables CSS).
- **Serveur** : Cloudflare Workers, avec l'API sous `/api` (`worker/index.ts`, Hono).
- **Base de données** : Cloudflare D1, avec le schéma dans `migrations/`. Montants en cents.

## Déploiement

Cloudflare (Workers Builds) déploie chaque envoi sur `main`. La commande de déploiement est `npm run deploy` : elle construit l'app, applique les migrations D1, puis déploie.

## En local (optionnel)

```bash
npm install
npm run db:migrate:local
npm run dev
```
