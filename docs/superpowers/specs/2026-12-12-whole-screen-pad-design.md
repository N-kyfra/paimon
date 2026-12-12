# Design — « Toute la surface = pavé tactile » en mode manette

Date : 2026-12-12 · Statut : en attente d'approbation · Cible : 3.4.4 (lot en attente de release)

## Intention / pourquoi

Sur l'ancien Paimon, l'option « toute la surface » d'un Playbouton transformait **tout l'écran en
pavé tactile** pendant que les contrôles posés dessus gardaient la priorité (référence §13). Dans
notre version, la même option fait actuellement **enfoncer A** quand on touche hors d'un contrôle.
FRANKYB attend le sens de l'ancien : tout l'écran = trackpad, **plus** les boutons.

## Objectifs

- L'option par profil « Whole screen » (menu ⋯ de l'éditeur) : le fond de l'écran de manette
  devient un pavé tactile **complet**, avec les gestes du mode Keyboard & mouse existant
  (glisser = souris, tape = clic, appui long = clic droit, 2 doigts = défilement,
  double-tape 2 doigts = clic droit).
- Les contrôles gardent la priorité : un doigt sur un bouton/stick = ce bouton, toujours.
- Inactif pendant l'édition (comme l'ancien) — l'édition ne change pas d'un pixel.
- Le widget **Trackpad** reste un contrôle indépendant (zone rectangulaire redimensionnable,
  ajouté avec le `+`) ; les deux coexistent.

## Non-objectifs / anti-goals

- Aucun changement au mode Keyboard & mouse, au widget Trackpad, à la bibliothèque ou à
  l'appairage (déjà validés).
- Aucun nouveau jeu de gestes — on réutilise le moteur existant.
- L'appui-hors-contrôle qui enfonçait **A** disparaît (remplacé par le pavé).
- Pas de recopie des textes ni du style de l'ancien app (référence privée) : nos libellés i18n
  existants sont conservés.

## Contraintes

- Ne rien casser hors de ce périmètre ; vérification sur le vrai téléphone (POCO X2, ADB).
- Pas d'emoji ; icônes en SVG accessible (aucune nouvelle icône n'est prévue ici).

## Approches considérées

1. **Couche `#pad` derrière les contrôles** (choisie) : le moteur de pavé complet du mode
   Keyboard & mouse apparaît en calque plein écran sous `#game`, qui laisse passer les doigts
   hors contrôle. Zéro code de gestes nouveau, priorité des contrôles naturelle, mode pavé
   validé non touché.
2. Rejouer les touches du fond vers la logique du widget Trackpad — écartée : gestes incomplets
   (pas d'appui long ni de 2 doigts) et duplication de code.
3. Extraire le moteur en fonction partagée — écartée : refactor à risque sur le mode pavé
   validé, sans gain sur l'approche 1.

## Comment (décisions)

- `layout.surface === true` (option du profil) ajoute une classe au corps qui, en mode manette,
  affiche `#pad` en calque fixe plein écran **sous** `#game` ; les textes d'aide centrés du
  pavé sont masqués dans ce contexte.
- `#game` passe en `pointer-events: none` en lecture (les contrôles, enfants, restent en
  `auto` : ils captent leurs touches) ; **en édition, `auto` partout** → comportement actuel
  inchangé (appui au fond = désélection, poignées, glisser-déposer).
- Le gestionnaire « surface = A » de `remote.js` (≈ lignes 2300-2315, `surfaceHeld`) est
  supprimé ; `#edit-surface` et `surfaceLabel()` pilotent la nouvelle classe CSS.
- Aucun message superflu à l'écran : l'état de l'option est visible dans le menu (bouton `.on`),
  comme aujourd'hui.

## Reste au builder

- Vérifier les gardes du moteur de `#pad` (classe/visibilité, `touch-action`) une fois la
  classe posée ; ajuster les sélecteurs CSS exacts.
- Tester sur le POCO X2 : option ON (fond = pavé, boutons prioritaires, 2 doigts), option OFF
  (rien ne bouge au fond), édition intacte.
- Livraison : joint au lot 3.4.4 en attente (nudge flottant + barre haute + titre), même
  prerelease de test.
