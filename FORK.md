# Paimon — fork personnel de TwinDesk

Ce dépôt est un fork de [InukaAsith/TwinDesk](https://github.com/InukaAsith/TwinDesk), publié sous licence GNU GPL-3.0 (voir `LICENSE`).

## À quoi il sert

Usage personnel : adapter TwinDesk à mon propre PC et à mon téléphone (nom « Paimon », manette, confort d'usage), et compiler l'édition Professional pour un usage privé. Pas de distribution publique pour l'instant.

## Dépôts distants

| remote | URL |
| --- | --- |
| `origin` | https://github.com/N-kyfra/paimon.git |
| `upstream` | https://github.com/InukaAsith/TwinDesk.git |

`upstream` est en lecture seule : on récupère les mises à jour de l'amont sans jamais y pousser.

## Récupérer les mises à jour de l'amont

```bash
git fetch upstream
git merge upstream/main      # ou : git rebase upstream/main
```

## Compiler

```bash
cd windows
npm install

# Édition Standard
npm run dist

# Édition Professional (login/UAC, déverrouillage biométrique, mesh)
# cmd :
set TWINDESK_EDITION=full-kvm && npm run dist
# PowerShell :
$env:TWINDESK_EDITION="full-kvm"; npm run dist
```

L'édition n'est qu'un drapeau de build : il n'y a aucune vérification de licence, aucun compte et rien à payer. Résultat dans `windows/dist/`.

## Licence

Tout le code reste sous GPL-3.0. Si une version modifiée est un jour distribuée à quelqu'un d'autre, les sources correspondantes doivent être fournies dans les mêmes conditions.
