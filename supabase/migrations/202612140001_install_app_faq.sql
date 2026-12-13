begin;

insert into public.faq_entries(shop_id, question, answer, keywords, sort_order, is_active)
values (
  '5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid,
  'Comment installer l’application CALI29 ?',
  'Connecte-toi à ton compte CALI29, ouvre l’accueil de ton espace client et appuie sur « Installer CALI29 ». Sur iPhone, ouvre le site dans Safari, touche Partager, choisis « Sur l’écran d’accueil », puis Ajouter. Sur Android, utilise le bouton d’installation s’il est proposé ; sinon ouvre le menu du navigateur et choisis « Installer l’application » ou « Ajouter à l’écran d’accueil ». L’installation ajoute CALI29 à l’écran d’accueil sans passer par un magasin d’applications. Une connexion Internet reste nécessaire pour commander et consulter les données synchronisées.',
  array['application','app','installer','installation','télécharger','telecharger','écran d’accueil','icone','icône','iphone','safari','android','compte'],
  50,
  true
)
on conflict (shop_id, question) do update set
  answer = excluded.answer,
  keywords = excluded.keywords,
  sort_order = excluded.sort_order,
  is_active = true,
  updated_at = now();

commit;