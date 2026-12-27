# Moteur de plans — guide technique et recette

Ce document décrit le moteur qui génère les plans 2D/3D de BTP Devis Manager, ce qu'il garantit, ce qu'il ne garantit pas, et comment le vérifier.

**Statut : aide à la conception.** Un plan produit n'est pas un plan d'exécution. Structure (murs porteurs, fondations, ferraillage, charges), escalier (marches, trémie, garde-corps), réseaux, ventilation, sécurité incendie et règles locales doivent être validés par un architecte ou un ingénieur.

## 1. Principe

- Toute la logique est dans `frontend/src/lib/`, en **logique pure** (ni React ni DOM), **déterministe** (mêmes entrées, même moteur = mêmes plans) et en **millimètres entiers**.
- Le rendu (éditeur 2D, export, maquette 3D) lit la même géométrie : `PlanDocument` (murs, ouvertures, pièces). Il n'y a pas de second plan.
- Le serveur Laravel refait le calcul du métré à l'enregistrement et fait foi ; le navigateur n'en donne qu'un aperçu.

## 2. Modules

| Module (`src/lib/`) | Rôle |
|---|---|
| `plan.ts` | Modèle `PlanDocument`, validation, métré, rangement simple (plan de départ de repli) |
| `planGenerator.ts` | Variantes d'un niveau : disposition, graphe d'accès, portes, fenêtres, contraintes dures, note sur 100 explicable |
| `planHouse.ts` | Maison R+1 coordonnée : emprise, couloir et cage d'escalier communs, balcon, fenêtres alignées |
| `planStart.ts` | Plan de départ d'un niveau neuf ; détection du niveau d'étage par son nom ; emprise hors tout |
| `planFurniture.ts` | Mobilier indicatif (jamais stocké, jamais compté au métré) |
| `planDrawing.ts` | Dessin à l'échelle en SVG : cotes, cartouche, nord, échelle graphique ; page d'impression |
| `plan3d.ts` | Géométrie 3D : murs percés, vitrages, sols, dalles, toit, escalier en U, maison complète |
| `planQuantities.ts` | Quantités nettes d'ouvrage (sols, maçonnerie, enduits, peinture, menuiseries…) |
| `planMetreSync.ts` | Envoi des quantités vers le métré, idempotent, brouillon |
| `planWorkSuggestions.ts` | Aide au choix de l'ouvrage (jamais « Mortier » pour un volume de maçonnerie) |

Interface : `src/features/plan/` (`PlanEditor`, `PlanCanvas`, `PlanVariants`, `HouseWizard`, `Plan3D`, `PlanQuantities`).

## 3. Règles du moteur

**Contraintes dures** (une variante qui en viole une est rejetée, quelle que soit sa note) : pas de chevauchement, pièces fermées, chaque pièce accessible, fenêtre exigée pour séjour, cuisine, chambre et bureau, fenêtres et portes d'entrée seulement sur un mur qui donne vraiment sur l'extérieur, emprise respectée si elle est imposée.

**Préférences** (note sur 100) : circulation courte, relations entre pièces, formes utilisables, lumière, intimité, compacité, structure simple, façade simple. Les poids sont dans `DEFAULT_PROFILE` et modifiables. Les seuils (largeurs de porte, côtés minimaux…) sont **indicatifs** : à valider localement.

**Dimensions saisies.** Par défaut, « Conserver exactement mes dimensions » est coché : seules les variantes aux dimensions exactes sont proposées. Les variantes à couloir central et compactes **gardent les surfaces mais ajustent les côtés** ; la variante le dit.

**Niveau d'étage** (déduit du nom : « 1er étage », « R+1 », « Combles »…) : pas de porte d'entrée sur la façade, accès par le palier.

**Aucune fausse réussite.** Quand le programme ne tient pas (emprise trop petite, pas de chambre pour organiser une bande nuit…), le moteur renvoie des rejets et un diagnostic chiffré, jamais un plan présenté comme bon.

## 4. Limites connues

- Les plans de deux niveaux ne sont coordonnés que par l'assistant « Maison R+1 » : emprise, couloir, cage d'escalier et façades sont alors communs, mais les cloisons peuvent différer. La descente de charges n'est pas vérifiée.
- L'escalier est une cage réservée (en U, 2,40 × 2,70 m) : marches, trémie structurelle et garde-corps sont à dimensionner.
- Le nord est supposé en haut du plan ; le soleil n'est pas évalué.
- Toit à deux pentes ou plat uniquement ; les terrasses sous le toit sont traitées comme des loggias en 3D hors balcon.
- Mobilier : pièces rectangulaires seulement, indicatif.
- Export : SVG et PDF (impression du navigateur). Pas de DXF.
- Structure, fondations et ferraillage ne sont pas calculés : estimations d'avant-projet.

## 5. Vérifications automatiques

```bash
npx tsx verification/run-all.ts          # tout : types + chaque verification/checkN.ts
npx tsx verification/run-all.ts plan     # seulement les contrôles du plan (17 et suivants)
```

Chaque `checkN.ts` est décrit dans `verification/README.md`. Une modification du moteur doit garder `TOUT EST OK`.
Côté serveur : `php artisan test` (non exécuté avec les derniers changements du plan : à lancer avant livraison).

## 6. Recette manuelle (à faire dans un navigateur)

Les vérifications automatiques ne remplacent pas un essai à l'écran. Mode démonstration : `mv .env.local .env.local.off`, puis `npm run dev`, compte `admin@exemple.mg` / `demo1234`.

1. **Plan de départ** : un niveau neuf avec chambres et séjour ouvre un plan à couloir central, portes et fenêtres posées, rien d'enregistré.
2. **Variantes** : tick « Conserver… » retiré, Générer : carte « Couloir central », note ≥ 80, alertes dépliables.
3. **Étage** : « 1er étage » coche « Niveau d'étage » ; aucune porte d'entrée sur la façade.
4. **Maison R+1** (deux niveaux avec pièces) : couples avec deux miniatures, facteur de surface, Appliquer aux deux niveaux (confirmation, Historique conserve l'ancien plan).
5. **3D** : Maquette, Dessus, Extérieur ; « Maison complète » : escalier visible dans la cage, dalle percée, toit à deux pentes, case par niveau.
6. **Export** : SVG ouvert dans un navigateur ; PDF : boîte d'impression, échelle 100 %, feuille A3 paysage.
7. **Quantités** : Quantités du plan, ouvrages « suggéré », envoi au métré, second envoi sans doublon ; devis « Préremplir depuis le métré » après validation des lignes.
8. **Responsive** : 320, 390 et 768 px : barre d'outils défilante, barre Enregistrer au-dessus de la navigation, pincement au doigt sur le plan, pas de défilement horizontal de la page.
9. **Droits** : un rôle sans droit d'écriture au métré ne peut pas envoyer les quantités.