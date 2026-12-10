# Synchronisation Cali 29 → TOURNEO

Les commandes CALI29 validées depuis le panier sont d’abord enregistrées côté CALI29, puis envoyées à TOURNEO par une Edge Function serveur. Les commandes apparaissent dans le tableau de bord TOURNEO avec l’adresse, les lignes, les quantités et le montant. Une référence externe rend les renvois idempotents.

## Mise en service

1. Appliquer `supabase/migrations/202612100003_cali29_order_bridge.sql` au projet Supabase TOURNEO après les migrations 001 et 002.
2. Déployer `supabase/functions/import-cali29-order` sur TOURNEO.
3. Configurer `CALI29_WEBHOOK_TOKEN` sur TOURNEO.
4. Sur CALI29, configurer `TOURNEO_ORDER_WEBHOOK_URL` avec l’URL complète de cette Edge Function et `TOURNEO_WEBHOOK_TOKEN` avec le même secret.
5. Déployer la fonction `enregistrer-commande` de CALI29.

Le secret reste côté serveur et n’est jamais inclus dans le site public.
