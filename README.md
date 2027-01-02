# Het mysterie van Dan Cooper

Een interactief scrollverhaal over de verdwijning van D.B. Cooper, gemaakt met Vue en Three.js (TSL).
De [API](https://github.com/r1047785/Build-Eindopdracht---Build-Digital-Products-Backend) staat in een aparte repository.

## Lokaal starten

Je hebt Node.js 22.12 of nieuwer nodig.

1. Installeer de packages: `npm install`
2. Start de site: `npm run dev`
3. Open <http://localhost:5173>

De site gebruikt standaard de API op `http://localhost:3000/api/v1`. Wil je een ander adres? Kopieer `.env.example` naar `.env` en pas `VITE_API_URL` aan.

## Bouwen

- `npm run build` maakt de online versie in de map `dist`
- `npm run preview` toont die versie op <http://localhost:4173>

## Online zetten

De site staat op Vercel: <https://mysterie-dan-cooper.vercel.app>. Elke merge naar `main` komt vanzelf online.

1. Importeer deze repository op Vercel. Vite wordt automatisch herkend.
2. Zet bij Environment Variables `VITE_API_URL` op het adres van de online API, met `/api/v1` erachter.
3. Voeg het adres van de site toe aan `CLIENT_ORIGIN` van de API. Anders weigert de browser de antwoorden.

`VITE_API_URL` wordt ingebouwd tijdens het bouwen: zet de site opnieuw online als je het adres verandert.
Iedereen kan `VITE_`-variabelen in de browser lezen, dus zet er nooit geheimen in.
