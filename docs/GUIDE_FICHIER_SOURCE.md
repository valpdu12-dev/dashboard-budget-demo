# Préparer votre fichier — guide

Ce guide s'adresse à vous si vous voulez essayer le tableau de bord avec **vos
chiffres**. Aucune connaissance technique n'est nécessaire : il s'agit de
remplir un classeur Excel.

La description complète et exacte du format vit dans
`FORMAT_FICHIER_SOURCE.md`. Ce guide-ci est la version courte, dans l'ordre où
on s'en sert.

---

## 1. En trois minutes

1. Ouvrez le tableau de bord, cliquez sur **Importer .xlsx**.
2. Cliquez sur **Télécharger le modèle**. Vous obtenez un classeur
   `Budget_modele.xlsx` : deux ans d'exemple, des listes déroulantes, des
   formules, une feuille `Patrimoine` pour vos soldes, une feuille
   `Visualisation` et un mode d'emploi en première feuille.
3. Remplacez les lignes d'exemple par les vôtres. Dans le modèle, vous ne
   remplissez que les colonnes à **en-tête bleu** ; les colonnes à en-tête gris
   se calculent. Gardez les en-têtes tels quels.
4. Glissez votre fichier dans la fenêtre d'import.
5. **Lisez l'aperçu avant de cliquer sur Appliquer.** Il dit combien de lignes
   ont été lues, combien ont été refusées et pourquoi, feuille et ligne à
   l'appui.

Rien n'est chargé tant que vous n'avez pas cliqué sur « Appliquer ».

### Le modèle, en cinq points

**Deux couleurs.** Jaune pâle sous un en-tête bleu nuit : à remplir. Gris sous
un en-tête gris : calculé, n'écrivez rien. Chaque feuille le rappelle en haut,
à droite de ses colonnes. Passez la souris sur un en-tête : une note dit quoi
écrire.

**Des listes.** `Compte`, `Type`, `Sens` et `Prévisionnel` se choisissent dans
une liste ; dans `Paie`, le `Mois` et l'`Employeur` aussi ; dans `Patrimoine`,
la colonne `Epargne/Liquidité`. Les comptes et les
types viennent de vos tableaux de `Paramètres` : déclarez d'abord, choisissez
ensuite. Une valeur hors liste est refusée, avec un message qui dit quoi faire.
Seul un employeur non déclaré est accepté, avec un avertissement. Les dates
vont de 2000 à 2099, et un montant brut est toujours positif.

La liste des mois de `Paie` couvre les dix ans qui finissent à votre
`Fin de relevé`. Sans cette date, la liste est vide.

⚠️ **Pas de ligne vide au milieu d'un tableau de `Paramètres`.** Les listes
comptent les lignes remplies depuis le haut du tableau. Un trou, et la
dernière entrée disparaît de la liste.

**Un verrou, sans mot de passe.** Les cellules grises sont verrouillées : une
formule effacée par erreur fausserait tout sans bruit. Vous pouvez
sélectionner, filtrer, élargir une colonne. Vous pouvez aussi **trier**
`Transactions` et `Paie` : flèche d'un en-tête bleu nuit, puis Croissant ou
Décroissant. Les colonnes grises suivent chaque ligne. Vous ne pouvez pas
insérer ni supprimer une ligne. Pour vider les lignes d'exemple, sélectionnez
les colonnes à remplir et appuyez sur la touche Suppr.

Pour lever le verrou d'une feuille : onglet **Révision**, **Ôter la
protection de la feuille**. Aucun mot de passe n'est demandé.

**Les en-têtes bleu nuit ne sont pas verrouillés** — sinon Excel refuse de
trier. **Ne les renommez pas** : l'outil trouve chaque colonne par son nom.
Renommer `Date`, `Compte` ou `Type` fait refuser la feuille, avec un message.
Mais renommer une colonne facultative — `Libellé`, `Enseigne`,
`Événement`, `Ville`, `Prévisionnel` — la fait **ignorer sans message**.
Seule exception : les anciens noms `Sous-catégorie` et `Détail` restent
lus comme `Enseigne` et `Événement` (un ancien modèle continue de marcher). Pour
`Prévisionnel`, c'est grave : vos lignes à venir compteraient comme passées.

**Essayé dans Excel pour Mac.** LibreOffice et Numbers n'ont pas été essayés :
les formules devraient suivre ; les listes et le verrou, peut-être pas.

---

## 2. La feuille `Transactions` — la seule obligatoire

Une ligne par mouvement. L'en-tête est en ligne 1 ; l'**ordre des colonnes est
libre**, seuls les noms comptent.

**Les cinq colonnes indispensables**

| Colonne | Exemple | Remarque |
|---|---|---|
| `Date` | `12/03/2026` | ou une vraie date Excel, ou `2026-03-12` |
| `Compte` | `Banque A - Courant` | le nom que vous voulez |
| `Type` | `Courses` | la nature du mouvement, texte libre |
| `Montant` | `42,15` | **toujours positif** |
| `Sens` | `Débit` ou `Crédit` | c'est lui qui donne le signe |

**Une sixième, pour vos dépenses** : `Classe`, qui vaut `Dépense Fixe`,
`Dépense Courante` ou `Dépense Occasionnelle`. C'est ce qui alimente la
répartition des dépenses.

Laissez `Classe` **vide** pour ce qui sort de l'argent sans être une dépense à
arbitrer : un virement vers votre livret, un transfert entre vos comptes, le
capital remboursé d'un prêt. Vide est une réponse, pas un oubli.

**Une septième, si vous partagez des dépenses** : `Montant brut`. Écrivez-y
ce que la dépense a coûté **en entier**, et déclarez le taux de votre compte
dans la feuille `Paramètres` : l'outil fait la division. Une course de 192,60 €
sur un compte partagé à 50 % s'écrit `192,60` dans `Montant brut`, et l'outil
retient 96,30 €.

Laissée vide, c'est `Montant` qui est lu, tel quel — comme avant. Vous n'avez
donc rien à changer à un fichier existant.

Dans le classeur modèle, c'est `Montant brut` que vous saisissez, et la
colonne `Montant` se calcule toute seule avec le taux du compte.

**Les autres colonnes sont facultatives** : `Catégorie`, `Enseigne`,
`Événement`, `Libellé`, `Ville`, `Prévisionnel`. `Enseigne` et `Événement`
alimentent les deux listes de la page Dépenses.

Un exemple complet :

| Date | Compte | Type | Montant | Sens | Classe | Catégorie |
|---|---|---|---|---|---|---|
| 03/01/2026 | Banque A - Courant | Courses | 42,15 | Débit | Dépense Courante | Alimentation |
| 05/01/2026 | Banque A - Courant | Salaire | 2 538,00 | Crédit |  |  |
| 05/01/2026 | Banque A - Courant | Virement épargne | 300,00 | Débit |  |  |

---

## 3. Les quatre erreurs les plus fréquentes

**Un montant négatif.** Écrivez `80`, pas `-80`, et mettez `Débit` dans `Sens`.
Un montant négatif fait refuser la ligne — il ne devient jamais 0 en silence.

**`D` ou `C` au lieu de `Débit` / `Crédit`.** Refusé, avec un message qui dit
quoi écrire. Les accents et les majuscules, eux, sont sans importance.

**Un taux changé sans recalcul.** Quand `Montant brut` et `Montant` sont
remplis tous les deux (c'est le cas du modèle), l'outil calcule lui-même le
montant depuis le brut et le compare au vôtre. S'ils diffèrent, l'aperçu vous
le dit, chiffré : en général, un taux modifié dans `Paramètres` alors que le
fichier n'a pas été recalculé. Et un compte déclaré avec un taux, mais sans
aucun `Montant brut` rempli, est signalé : son taux ne s'applique nulle part.

**Deux lignes rigoureusement identiques.** Même date, même compte, même type,
même montant, même libellé : la seconde est refusée comme doublon. Deux achats
identiques le même jour, ça existe — distinguez-les par le libellé.

Vous pouvez aussi garder plusieurs feuilles annuelles : `Transactions 2025`,
`Transactions 2026`. Elles sont additionnées.

Pour une ligne à venir — une échéance, un prélèvement prévu —, mettez `x`
dans la colonne `Prévisionnel`. Elle est mise de côté tant que sa date est
après votre `Fin de relevé` ; dès que la date est passée, elle compte. L'aperçu
vous dit combien de lignes ont été mises de côté.

**Un remboursement** s'écrit sur le type de la dépense qu'il annule, avec
`Crédit` : 40 € de courses, 15 € remboursés → 25 € d'Alimentation. Ce n'est
pas une recette.

---

## 4. La feuille `Paie` — facultative

Une ligne par mois : `Mois` (`2026-01`), `Employeur`, `Brut`,
`Cotisations salariales`, et si vous voulez `Indemnités`, `Autres retenues`,
`Net`.

Le net est **calculé** : brut − cotisations + indemnités − autres retenues. Si
vous remplissez `Net`, il sert de contrôle : un écart de plus d'un euro vous
est signalé, sans rien refuser.

**Sans cette feuille, les écrans Salaire disparaissent de la navigation.** Ils
ne s'affichent pas vides.

À savoir : le détail des cotisations, ligne à ligne, n'entre pas dans ce
format. Les deux graphiques qui en dépendent vous diront pourquoi ils sont
vides plutôt que d'afficher des tirets.

---

## 4 bis. La feuille `Patrimoine` — facultative

Le **solde** de chaque compte en fin de mois : une ligne par compte et par
mois. Colonnes : `Ordre` (facultatif, l'ordre d'affichage), `Transaction` (le
nom du compte), `Epargne/Liquidité` (à choisir dans la liste : `Epargne`,
`Liquidité` ou `Immobilier`), `Banque`, `Date` (fin de mois, ex. 31/03/2026) et
`Montant` (le solde, négatif possible). Une septième colonne est facultative :
`Catégorie` (voir plus bas).

- **Montant vide = pas encore saisi.** La ligne attend ; elle ne compte jamais
  pour 0.
- **Seules les dates dépassées comptent.** Un échéancier de prêt rempli à
  l'avance reste de côté jusqu'à sa date. ⚠️ C'est la **seule** règle de
  l'outil qui dépend de la date du jour : le 28/10/2026, un solde daté du
  31/10/2026 n'est pas encore pris ; il le sera dès le 01/11/2026.
- **Un relevé par compte et par mois.** Un compte clôturé : un dernier relevé
  à 0.
- « 1 234,56 » tapé en texte est lu. « mille » ne l'est pas : la ligne est
  écartée, et l'aperçu d'import vous le dit.
- **`Catégorie`, pour séparer votre épargne** (facultative, depuis la v2.4).
  Sur un compte d'épargne, choisissez dans la liste : `PER`, `Assurance vie`,
  `Bourse (CTO, PEA)`, `Livret d'épargne` ou `Autre épargne`. Le graphique
  « Par nature » montre alors chaque catégorie, puis Liquidité et Immobilier.
  Une case vide = `Autre épargne`. Une catégorie ne change pas d'un mois à
  l'autre : remplissez-la une fois, ou chaque mois, pareil. Sans cette
  colonne, le graphique montre « Épargne », comme avant. Les chiffres du haut
  de la page ne changent pas.

Cette feuille ne bloque **jamais** l'import : un problème y est un simple
avertissement. **Sans cette feuille, le sous-onglet Patrimoine n'apparaît
pas** ; le reste du fichier marche pareil. Un classeur importé avant l'arrivée
de ce sous-onglet doit être **importé de nouveau** pour le faire apparaître :
l'ancien import mémorisé ne contient pas les soldes. Dans
le modèle, elle porte un filtre mais ne se trie pas : la colonne `Ordre` range
vos comptes.

---

## 5. La feuille `Paramètres` — facultative, mais elle change beaucoup

Plusieurs petits tableaux, où vous voulez sur la feuille. Ils sont retrouvés
par leurs en-têtes.

**`Paramètre` / `Valeur`**

| Paramètre | Ce que ça fait |
|---|---|
| `Début de relevé`, `Fin de relevé` | déclarent la période que votre fichier couvre vraiment |
| `Prêt — montant`, `Prêt — date de début`, `Prêt — taux annuel`, `Prêt — durée (mois)` | forme « taux » (recommandée) : l'échéancier complet se calcule |
| `Prêt — montant`, `Prêt — mensualité`, `Prêt — nombre d'échéances` | forme « mensualité » (ancienne) : taux retrouvé, position estimée |

Les deux dates de relevé vont ensemble : déclarer l'une sans l'autre est
refusé. Sans elles, l'outil devine la période couverte, prudemment — il écarte
les mois de bord dont il n'est pas sûr qu'ils soient complets.

Le bloc Prêt existe en deux formes — « taux » (montant, date de début, taux
annuel, durée) ou « mensualité » (montant, mensualité, nombre d'échéances).
Chacune est **tout ou rien** : ses champs vont ensemble, sinon le bloc est
ignoré. La **date de début** est le mois de votre première échéance ; elle est
obligatoire pour la forme « taux » (`Prêt — première échéance` est acceptée à
sa place).

L'outil compare ensuite vos transactions à l'échéancier déclaré. Si les
intérêts ou la mensualité ne concordent pas, l'aperçu et l'écran Prêt vous le
disent, chiffré — souvent une date de début décalée, et l'outil propose alors
la bonne. Un remboursement anticipé ou une modulation font aussi diverger les
deux : ce n'est pas bloquant.

Avec la forme « mensualité », sans date, la position dans l'échéancier est
**estimée** depuis vos intérêts, et l'écran Prêt le dit. Sans bloc, l'écran
Prêt montre le seul historique réel de vos échéances et n'invente aucune
projection. Un montant réel accolé à une mensualité inventée produirait un
échéancier crédible et faux.

**Le tableau de vos comptes**

C'est le plus important de la feuille : c'est lui qui apprend vos comptes à
l'outil. Une ligne par compte. Seule la colonne `Compte` est obligatoire.

| Colonne | Exemple | Ce que ça fait |
|---|---|---|
| `Compte` | `Caisse de bord` | le nom, exactement comme dans vos transactions |
| `Solde de départ` | `1 200` | votre solde à la date de début de relevé |
| `Organisme` | `Ma banque` | regroupe vos comptes dans les graphiques |
| `Participation` | `50 %` | le taux appliqué au `Montant brut` |
| `Compte lié` | `Caisse de bord` | le compte d'où l'argent sort réellement |
| `Sens répercuté` | `Débit` | obligatoire dès que `Compte lié` est rempli |
| `Porte un solde` | `oui` / `non` | `non` pour une sous-poche sans solde propre |
| `Couleur` | `#3b82f6` | sinon une couleur vous est attribuée |

Un compte que vous ne déclarez pas ici garde ses transactions et son solde,
mais n'a ni taux, ni compte lié, ni solde de départ — et l'aperçu vous le
nomme. Un solde de départ non déclaré est « **non initialisé** » : jamais 0.
Les deux ne se ressemblent pas à l'écran, et c'est voulu.

**Le compte lié**, en un mot : certains comptes ne sont qu'un passage, et
l'argent sort en réalité d'un autre. Déclarez-le, et dites dans quel sens :
`Débit` si ce sont les dépenses du compte qui vident l'autre, `Crédit` si ce
sont ses recettes qui le vident. `Sens répercuté` est obligatoire — deviner
les deux sens fausserait votre solde sans que rien ne le signale.

Un compte lié ne peut pas en désigner un autre à son tour : la chaîne est
refusée, en nommant les trois comptes.

**Le tableau de vos types**

| Colonne | Exemple | Ce que ça fait |
|---|---|---|
| `Type` | `Mise de côté` | le nom, exactement comme dans vos transactions |
| `Nature` | `epargne` | ce que ce type FAIT aux calculs |
| `Classe par défaut` | `Dépense Fixe` | la classe des lignes de ce type qui n'en ont pas |

Les natures reconnues, séparées par une virgule si un type en porte plusieurs :

| Nature | Ce qu'elle déclenche |
|---|---|
| `epargne` | entre dans l'écran Épargne |
| `sortie-epargne` | en sort ; le compte crédité se déclare ci-dessous |
| `transfert-interne` | exclu des recettes et des dépenses |
| `apport-exterieur` | neutralise le compte lié : l'argent vient du dehors |
| `pret-capital` | fait apparaître l'écran Prêt |
| `pret-interets` | la part intérêts de vos échéances |
| `remboursement` | un crédit qui réduit une dépense (voir aussi la section 3) |

Un même type peut en porter deux — un remboursement de capital est à la fois
une échéance de prêt et une forme d'épargne : `pret-capital, epargne`.

Un type que vous ne déclarez pas est un mouvement ordinaire. C'est le cas
normal pour vos dépenses ; l'aperçu vous dit combien de types sont dans ce
cas, pour que vous vérifiiez qu'aucun n'est en fait un virement.

**Deux tableaux de plus, tout simples** : `Catégorie` / `Couleur` pour colorer
vos postes de budget, et `Employeur` pour lister vos employeurs.

⚠️ **Chaque tableau occupe ses propres colonnes.** Laissez une colonne vide
entre deux tableaux voisins : c'est ce blanc qui dit à l'outil où l'un
s'arrête.

**Une ligne de plus dans `Paramètre` / `Valeur`** : `Compte crédité par les
sorties d'épargne`, qui dit sur quel compte atterrit l'argent repris à votre
épargne. Sans elle, vos reprises ne sont créditées nulle part — et l'écran
vous le dit, chiffré.

Vous pouvez aussi écrire la reprise **sur le compte où l'argent arrive**, comme
sur votre relevé (sens `Crédit`). Si ce compte porte un solde, il est crédité,
une seule fois. La ligne ci-dessus ne sert alors qu'aux reprises écrites sur un
compte sans solde.

Si votre ancien fichier déclare aussi ce type de reprise **comme un compte**
dans le tableau des comptes, cette ligne est ignorée et l'aperçu vous le dit :
déclarez plutôt un compte sans solde propre (`Porte un solde` = `non`) et
utilisez-le dans vos transactions.

---

## 6. Ce que vous verrez, et ce que vous ne verrez pas

**Vos comptes sont les vôtres.** C'était la limite de la version précédente :
l'application connaissait une liste fixe de comptes, et les vôtres n'avaient
pas de solde. C'est fini — vos comptes, vos types, vos catégories et vos
couleurs viennent de votre fichier. Ce que vous ne déclarez pas, l'outil ne
l'invente pas : il vous le dit.

**Un écran qui n'a rien à montrer disparaît** plutôt que de s'afficher vide :
sans type d'épargne déclaré, pas d'écran Épargne ; sans aucune échéance de
prêt, pas d'écran Prêt ; sans feuille `Paie`, pas d'écran Salaire.

**Ce que l'outil ne sait toujours pas faire** : deviner qu'une ligne est un
virement entre vos comptes. Il n'y a qu'une ligne, sans contrepartie à
apparier — seule votre déclaration le lui apprend. Sans elle, le virement
compte une fois en recette et une fois en dépense, et l'aperçu vous prévient.

**Une dépense sans `Catégorie`** compte dans les dépenses et dans les totaux,
mais n'apparaît pas dans l'écran Budget mensuel : les objectifs se posent à ce
niveau-là, et il n'y a rien à comparer. L'aperçu vous dit combien de lignes
sont concernées.

---

## 7. Vos données restent chez vous

Le classeur est lu **dans votre navigateur**. Il n'est envoyé à aucun serveur —
le site n'a d'ailleurs aucune adresse de destination : le navigateur lui-même
refuse toute sortie.

Avant d'appliquer, une case vous demande si vous voulez **garder ces données
sur cet appareil**. Elle est cochée par défaut :

- **cochée** : vous retrouvez votre tableau de bord à la prochaine ouverture ;
- **décochée** : rien n'est écrit, et tout disparaît à la fermeture de
  l'onglet. À préférer sur un ordinateur partagé.

Ensuite, la pastille en haut à droite dit ce qui est affiché — **Démo** ou
**Mes données** — et bascule de l'un à l'autre. Revenir à la démonstration
n'efface rien.

Pour tout retirer de l'appareil, ouvrez la fenêtre d'import et cliquez sur
**Effacer mes données**. On vous demande confirmation, et ce qui part est
nommé : le fichier importé, les objectifs de budget que vous avez modifiés, et
le choix d'affichage. Votre classeur, lui, n'est pas touché.

---

## 8. Si quelque chose ne passe pas

L'aperçu d'import est fait pour ça : chaque ligne refusée est située — feuille,
ligne, colonne — avec la raison. Corrigez dans votre classeur, réimportez.

Et si un écran reste vide, il devrait vous dire pourquoi. Si ce n'est pas le
cas, c'est un défaut de l'outil, pas de votre fichier.
