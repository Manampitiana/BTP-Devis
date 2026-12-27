# Vérifications

Scripts de contrôle de la logique métier avec les vrais services de démonstration (sans navigateur).

```bash
npm install -D tsx          # une seule fois
npx tsx verification/run-all.ts           # TOUT d'un coup : types + tous les contrôles ci-dessous (« plan » : seulement ceux du plan)
npx tsx verification/check2.ts   # devis, factures, suivi réel
npx tsx verification/check3.ts   # tableau de bord et rapports
npx tsx verification/check4.ts   # comparaison des fournisseurs
npx tsx verification/check6.ts   # connexion, droits, isolation du portail client, audit
npx tsx verification/check7.ts   # règle « entrée active » de la barre mobile
npx tsx verification/check8.ts   # services branchés sur l'API Laravel (faux serveur, sans réseau)
npx tsx verification/check9.ts   # services Projets et niveaux/pièces branchés sur l'API Laravel
npx tsx verification/check10.ts  # services Fournisseurs et Matériaux/prix branchés sur l'API Laravel
npx tsx verification/check11.ts  # services Lots, ouvrages, recettes et Main-d'œuvre branchés sur l'API Laravel
npx tsx verification/check12.ts  # service Métré branché sur l'API Laravel + aperçu du navigateur = calcul du serveur

npx tsx verification/check13.ts  # service Devis branché sur l'API Laravel + totaux de référence du devis de démonstration
npx tsx verification/check14.ts  # service Factures et paiements branché sur l'API Laravel
npx tsx verification/check15.ts  # service Dépenses branché sur l'API Laravel
npx tsx verification/check16.ts  # service Organisation branché sur l'API Laravel
npx tsx verification/check17.ts  # plan schématique d'un niveau (rangement, ouvertures, SVG)
npx tsx verification/check18.ts  # modèle de plan : géométrie, validation, métré, plan de départ
npx tsx verification/check19.ts  # logique de l'éditeur de plan : actions, historique, aimantation, ouvertures
npx tsx verification/check20.ts  # service Plans branché sur l'API Laravel
npx tsx verification/check21.ts  # générateur de variantes de plan : contraintes dures, portes, fenêtres, score explicable, déterminisme
npx tsx verification/check22.ts  # dimensions strictes, mobilier indicatif, dessin 2D à l'échelle (SVG/PDF)
npx tsx verification/check23.ts  # géométrie 3D : murs percés, vitrages, sols = métré (maquette Three.js)
npx tsx verification/check24.ts  # disposition à couloir central : accès, fenêtres, surfaces gardées, emprise et diagnostics
npx tsx verification/check25.ts  # quantités tirées du plan (sols, maçonnerie, enduits, menuiseries) : mur 10 × 3 m = 26 m² nets
npx tsx verification/check26.ts  # envoi vers le métré : idempotent, validé avant écriture, en brouillon
npx tsx verification/check27.ts  # plan de départ (couloir central) et suggestions d'ouvrages (jamais « Mortier » pour une maçonnerie)
npx tsx verification/check28.ts  # niveau d'étage (pas de porte d'entrée sur façade), détection par le nom, garde-corps des terrasses en 3D
npx tsx verification/check29.ts  # maison complète en 3D : niveaux superposés, dalles, toit à deux pentes, masquage des niveaux
npx tsx verification/check30.ts  # remplir exactement l'emprise du niveau du dessous (étage aligné sur le rez-de-chaussée)
npx tsx verification/check31.ts  # maison R+1 coordonnée : emprise, couloir et escalier communs, balcon, fenêtres alignées, escalier 3D
```

Chaque script affiche `TOUT EST OK` ou la liste des échecs. Les valeurs attendues dépendent des données de démonstration
et de la date : les scripts qui touchent aux dates (alertes « prix ancien », « facture échue ») passent explicitement `2026-11-21`.