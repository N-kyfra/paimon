# Paimon

Version personnelle de TwinDesk, pour mon usage. Une seule souris et un seul clavier pour mon PC Windows, mon téléphone Android et ma tablette.

Ce dépôt est un fork de [InukaAsith/TwinDesk](https://github.com/InukaAsith/TwinDesk), sous licence GPL-3.0. Tout le mérite du travail d'origine revient à ses auteurs. Ici, je renomme, je corrige et j'ajoute ce dont j'ai besoin.

## À quoi ça sert

- Contrôler le PC depuis le téléphone, et le téléphone depuis le PC.
- Écran, clavier, souris, presse-papiers et fichiers partagés.
- Une bibliothèque de profils de manettes : un profil par jeu, avec ses boutons, sa disposition et son aperçu.
- Fonctionne sans compte et sans cloud. Sur le réseau local ou par Tailscale.

## Télécharger

Les versions prêtes à installer sont dans les [Releases](../../releases).

- Android : fichier `paimon-full-release.apk`, à installer sur le téléphone.
- Windows : installeur `Paimon-FullKVM-Setup-x.y.z.exe`, avec le service FullKVM.

Une version n'est complète que quand les deux applications sont sorties : le code de la manette est partagé, mais chaque application se compile séparément.

## Versions

- 3.4.2 : bibliothèque de manettes parlante (aperçu réel de chaque manette), recherche, filtres Toutes / Personnelles / Modèles, pastilles de mode, banc d'essai depuis la liste, Modifier direct dans le menu d'une fiche.
- 3.3.7 : la section Gamepad ouvre directement la bibliothèque de profils, un bouton d'aide redonne l'accès au texte d'aide et à la manette Bluetooth, un profil vierge est réellement vide.
- 3.3.6 : bibliothèque de profils par jeu, une tuile par profil, création depuis un modèle ou depuis rien.
- 3.3.5 : Deck visible sans PC, entrée Gamepad dans le menu More.

## Compiler soi-même

Prérequis : Node.js, le SDK Android, et les outils de build Windows pour l'installeur.

```
npm install
```

- Android : `cd android && ./gradlew assembleFullRelease`
- Windows : voir `windows/README.md`

Les étiquettes de version déclenchent la construction automatique : GitHub Actions produit l'APK et l'installeur, puis les publie dans la Release.

## Licence

GPL-3.0, comme le projet d'origine. Voir [LICENSE](LICENSE).
