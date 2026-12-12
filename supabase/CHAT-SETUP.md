# Chat client-livreur CALI29 ↔ TOURNEO

Cette intégration utilise les comptes Cali 29 pour les clients et les comptes TOURNEO pour l’administration et les livreurs. Le chat est enregistré dans Supabase CALI29 ; les appels des livreurs et de l’administration passent par la fonction Edge `cali29-chat-bridge`, qui vérifie leur session TOURNEO. Aucun message ne passe par Telegram.

## Mise en service

1. Appliquer `migrations/202612100001_order_chat.sql` au projet Supabase CALI29 `vexntpftkynijqssqwro`.
   Pour activer les photos et leur conservation limitée, appliquer ensuite `migrations/202612120003_chat_attachments_retention.sql`. Elle crée le bucket privé, ses règles d’accès, les RPC d’envoi et le nettoyage quotidien à 90 jours.
2. Appliquer dans Supabase TOURNEO les migrations `202612100008_link_manual_cali29_orders.sql` puis `202612100009_use_linked_cali29_reference.sql`, après les migrations 003 et 006. La migration 009 retire la colonne redondante de `orders` et conserve l’association sur `cali29_confirmed_orders.linked_tourneo_order_id`.
3. Définir les secrets de la fonction sur le projet CALI29 :
   - `TOURNEO_SUPABASE_URL=https://btrzviszmgqeirijyjaw.supabase.co`
   - `TOURNEO_SUPABASE_ANON_KEY=<clé publishable/anon publique du projet TOURNEO>`
   La clé `SUPABASE_SERVICE_ROLE_KEY` est fournie par Supabase à la fonction ; ne pas la copier dans le navigateur ou dans Git.
4. Déployer `cali29-chat-bridge` depuis le dossier CALI29 avec la vérification JWT de la passerelle désactivée (`verify_jwt=false`, option CLI `--no-verify-jwt`). La fonction vérifie elle-même le jeton TOURNEO et le rôle actif de l’utilisateur.
5. Publier les dossiers TOURNEO et CALI29 concernés.

## Commandes PowerShell

Depuis un terminal PowerShell, après connexion au compte Supabase :

```powershell
Set-Location 'C:\Users\Memel\Desktop\TOURNEO'
npx supabase link --project-ref btrzviszmgqeirijyjaw
npx supabase migration list --project-ref btrzviszmgqeirijyjaw
npx supabase db push --project-ref btrzviszmgqeirijyjaw

Set-Location 'C:\Users\Memel\Desktop\SITE CALI29'
npx supabase link --project-ref vexntpftkynijqssqwro
npx supabase secrets set `
  'TOURNEO_SUPABASE_URL=https://btrzviszmgqeirijyjaw.supabase.co' `
  'TOURNEO_SUPABASE_ANON_KEY=COLLER_ICI_LA_CLE_PUBLISHABLE_TOURNEO' `
  --project-ref vexntpftkynijqssqwro
npx supabase secrets list --project-ref vexntpftkynijqssqwro
npx supabase functions deploy cali29-chat-bridge `
  --project-ref vexntpftkynijqssqwro --no-verify-jwt
```

`db push` applique uniquement les migrations TOURNEO encore absentes, dans l’ordre; vérifie la liste juste avant. Les variables `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` sont fournies par Supabase à la fonction Edge. Ne les ajoute pas aux secrets personnalisés, au navigateur ou au dépôt. La liste des secrets affiche leurs noms, jamais leurs valeurs.

La configuration navigateur de TOURNEO contient seulement les URL et clés publishable, prévues pour être publiques. Les clients lisent leurs propres discussions via RLS et envoient les messages avec `send_order_chat_message`. L’Edge Function effectue les opérations du livreur et de l’admin après vérification de leur compte actif et de l’affectation de la commande.

## Fonctionnement

- Dans **Commandes CALI29** de TOURNEO, l’admin relie la commande reçue à la commande qu’il a ressaisie dans TOURNEO. Cette liaison conserve la référence de la commande CALI29, jamais le jeton de session du client.
- Dans **Commandes** de TOURNEO, l’admin choisit **Valider et ouvrir le chat** sur la commande reliée. Le pont retrouve la commande CALI29 d’origine et son compte client.
- Le client connecté voit la discussion dans l’historique de son compte CALI29 ; le livreur assigné la voit dans **Discussions clients** de son espace TOURNEO.
- L’admin peut consulter et répondre depuis l’onglet **Discussions** de TOURNEO.
- La livraison ou l’annulation ferme la discussion ; les trois parties peuvent encore lire l’historique.
- Les participants peuvent joindre des photos JPG, PNG ou WEBP. Elles sont redimensionnées à 1600 px maximum et compressées à 1 Mo maximum, dans un bucket privé.
- Après la clôture, le client et l’équipe gardent l’historique et les photos pendant 90 jours. Un job quotidien Supabase supprime les fichiers via l’API Storage puis efface la discussion ; l’accès est également bloqué dès que la période est dépassée.
- Le pont est une API directe entre les deux projets Supabase. Il pourra être conservé quand l’envoi des commandes depuis CALI29 vers TOURNEO remplacera entièrement Telegram.
