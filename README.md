# Morpho — Amazonian tree morphospecies

Atlas collaboratif des morphoespèces d’arbres : arborescence famille › genre › espèce, fiches illustrées et comparaison de photos.

[Français](#français) · [Português](#português) · [Español](#español) · [English](#english)

> Les fiches et correspondances `demo` fournies sont **fictives** et les photos générées. Elles servent à montrer l’application et sont à supprimer avant publication : fichiers `data/species/demo-*.json` et `data/links/*-demo*.json`, et dossiers `photos/demo-*` et `data/comments/demo-*`.

## Français

### Essayer en local
Double-cliquez sur `lancer.bat` (Windows, rien à installer). L’application s’ouvre sur <http://localhost:8123>.

### Utiliser Morpho au quotidien (aucune connaissance de GitHub nécessaire)
1. Ouvrez Morpho (`lancer.bat`, ou le raccourci du Bureau). Les nouveautés des autres sont récupérées.
2. Commentez les photos, ajoutez ou modifiez des fiches : **tout s’enregistre tout seul**, même sans Internet.
3. Quand vous avez fini, cliquez sur **Publier**, en haut. C’est tout.

Si deux personnes ont modifié la même fiche, la seconde version est envoyée dans une branche `a-verifier/…` que le responsable relit sur GitHub. Les commentaires, eux, sont toujours publiés.

### Ajouter une espèce
- **Dans Morpho** : page *Contribuer*, puis *Enregistrer la fiche*.
- **Depuis le site public, sans installer** : la même page prépare une archive à déposer sur GitHub.
- **À la main** : copiez `docs/modele.json` dans `data/species/<id>.json`, déposez les photos dans `photos/<id>/`, puis lancez `pwsh tools/build.ps1` pour vérifier.

| Élément | Emplacement |
|---|---|
| Une espèce | `data/species/<id>.json` (un fichier par espèce, pour éviter les conflits entre contributeurs) |
| Un référentiel | `data/referentials/<id>.json` ; chaque fiche indique le sien dans `referential` |
| Une correspondance entre deux référentiels | `data/links/<correspondance>.json` (un fichier par correspondance) |
| Photos | `photos/<id>/`, 2400 px maximum conseillés |
| Un commentaire de photo | `data/comments/<id>/<commentaire>.json` (un fichier par commentaire) |
| Caractères, organes, habitats et leurs traductions | `data/vocabulary.json` |
| Ordres des familles, notes sur les familles et genres | `data/taxa.json` |
| Textes de l’interface | `assets/js/lang/{fr,pt,es,en}.js` |
| Description complète du format | `schema/species.schema.json` |

Seuls `id`, `family`, `genus`, `species` et `status` sont obligatoires. Les caractères codés (`traits`) s’affichent automatiquement dans les 4 langues ; les textes libres acceptent une ou plusieurs langues. `px_per_cm` (pixels par centimètre réel) active l’échelle et la comparaison à taille réelle.

### Référentiels et correspondances
Chaque référentiel (Guyafor, Manaus…) a sa propre arborescence. Le choix se fait en haut de la page *Explorer* ; *Nouveau référentiel* en crée un.

Sur une fiche, section *Correspondances*, **Relier à une espèce d’un autre référentiel** indique que deux fiches désignent la même espèce (« même espèce » ou « probablement la même »). Le nom des espèces reliées change de couleur partout. Un lien peut être retiré ; l’historique Git le conserve. Formats : `schema/referential.schema.json` et `schema/link.schema.json`. Une fiche sans `referential` appartient à `defaultReferential` (`data/config.json`).

Each reference list has its own tree; linked species are shown in another colour · Cada lista de referência tem sua própria árvore; as espécies associadas aparecem em outra cor · Cada lista de referencia tiene su propio árbol; las especies vinculadas aparecen en otro color.

### Commenter une photo
Ouvrez une photo, puis *Commentaires*, écrivez et cliquez sur *Enregistrer*. Depuis le site public, *Publier via GitHub* ouvre GitHub avec le fichier déjà rempli. Pour modérer, modifiez ou supprimez le fichier. `x` et `y` (de 0 à 1) situent le repère sur l’image. Format : `schema/comment.schema.json`.

Photos open with a *Comments* panel · Cada foto tem um painel *Comentários* · Cada foto tiene un panel *Comentarios*.

`data/bundle.json` est généré : ne pas le modifier ni le commiter.

## Português

Abra o Morpho (`lancer.bat`): comentários e fichas são salvos automaticamente. Ao terminar, clique em **Publicar**.

Dê dois cliques em `lancer.bat` para testar localmente. Para adicionar uma espécie, use a página *Contribuir* do site: ela prepara a ficha JSON e as fotos para enviar ao GitHub. Também é possível copiar `docs/modele.json` para `data/species/<id>.json` e colocar as fotos em `photos/<id>/`. Cada proposta é verificada automaticamente. As fichas `demo` incluídas são **fictícias**.

## Español

Abra Morpho (`lancer.bat`): los comentarios y las fichas se guardan automáticamente. Al terminar, haga clic en **Publicar**.

Haga doble clic en `lancer.bat` para probar en local. Para añadir una especie, use la página *Contribuir* del sitio: prepara la ficha JSON y las fotos para subirlas a GitHub. También puede copiar `docs/modele.json` en `data/species/<id>.json` y poner las fotos en `photos/<id>/`. Cada propuesta se verifica automáticamente. Las fichas `demo` incluidas son **ficticias**.

## English

Open Morpho (`lancer.bat`): comments and records are saved automatically. When you are done, click **Publish**.

Double-click `lancer.bat` to try it locally. To add a species, use the site’s *Contribute* page: it prepares the JSON record and photos to upload to GitHub. Or copy `docs/modele.json` to `data/species/<id>.json` and put the photos in `photos/<id>/`. Every proposal is checked automatically. The `demo` records included are **fictitious**.

First time: create an empty GitHub repository, click **Publish** and paste its address, then set *Settings > Pages > Source* to **GitHub Actions**.

## Licence

Données (`data/`) et photos (`photos/`) · Dados e fotos · Datos y fotos · Data and photos: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) ([texte complet](LICENSE-DATA.txt)).
Une photo dont la fiche indique une autre licence garde la sienne. Les illustrations `photos/demo-*` sont en CC0 1.0.
A photo whose record states another license keeps its own.

---

[OpenSeadragon](https://openseadragon.github.io/) (BSD-3-Clause) · [Leaflet](https://leafletjs.com/) (BSD-2-Clause) · © [OpenStreetMap](https://www.openstreetmap.org/copyright) · IBM Plex, Spectral (OFL 1.1)
