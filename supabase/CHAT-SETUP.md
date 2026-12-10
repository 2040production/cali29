# Chat client-livreur CALI29 ↔ TOURNEO

Cette intégration utilise les comptes Cali 29 pour les clients et les comptes TOURNEO pour l’administration et les livreurs. Le chat est enregistré dans Supabase CALI29 ; les appels des livreurs et de l’administration passent par la fonction Edge `cali29-chat-bridge`, qui vérifie leur session TOURNEO. Aucun message ne passe par Telegram.

## Mise en service

1. Appliquer `migrations/202612100001_order_chat.sql` au projet Supabase CALI29 `vexntpftkynijqssqwro`.
2. Définir les secrets de la fonction sur ce projet :
   - `TOURNEO_SUPABASE_URL=https://btrzviszmgqeirijyjaw.supabase.co`
   - `TOURNEO_SUPABASE_ANON_KEY=<clé publishable/anon publique du projet TOURNEO>`
3. Déployer la fonction `cali29-chat-bridge` sur le projet CALI29. La clé `SUPABASE_SERVICE_ROLE_KEY` est fournie par Supabase à la fonction ; ne pas la copier dans le navigateur ou dans Git.
4. Publier les dossiers TOURNEO et CALI29 concernés.

La configuration navigateur de TOURNEO contient seulement les URL et clés publishable, prévues pour être publiques. Les clients lisent leurs propres discussions via RLS et envoient les messages avec `send_order_chat_message`. L’Edge Function effectue les opérations du livreur et de l’admin après vérification de leur compte actif et de l’affectation de la commande.

## Fonctionnement

- Dans TOURNEO, l’admin choisit **Valider et ouvrir le chat** sur une commande CALI29 associée à un compte client.
- Le client connecté voit la discussion dans l’historique de son compte CALI29 ; le livreur assigné la voit dans **Discussions clients** de son espace TOURNEO.
- L’admin peut consulter et répondre depuis l’onglet **Discussions** de TOURNEO.
- La livraison ou l’annulation ferme la discussion ; les trois parties peuvent encore lire l’historique.
- Le pont est une API directe entre les deux projets Supabase. Il pourra être conservé quand l’envoi des commandes depuis CALI29 vers TOURNEO remplacera entièrement Telegram.
