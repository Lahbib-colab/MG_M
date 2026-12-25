# MG Divertissement : connecter la tablette et l'iPhone

## À faire une seule fois
1. **Tablette 1** : installer l'APK « MG Multimédia » (GitHub → Actions → `MG-Multimedia-apk`). Désinstaller Termux, il ne sert plus.
2. **iPhone** : installer « MG Remote » (GitHub → Actions → `MG-Remote-ipa`) avec AltStore ou Sideloadly. L'IPA n'est pas signé : avec un Apple ID gratuit, il faut le réinstaller tous les 7 jours.

## À chaque trajet : 3 étapes
1. **Réseau commun** : activer le point d'accès Wi-Fi de la tablette 1 (ou utiliser le Wi-Fi de la voiture), puis connecter l'iPhone à ce Wi-Fi.
2. **Tablette 1** : ouvrir MG Multimédia, puis Réglages → Synchronisation. Le point vert « Télécommande iPhone » affiche une **adresse** (ex. `192.168.43.1:8080`) et un **code à 6 chiffres**.
3. **iPhone** : ouvrir MG Remote, saisir l'adresse et le code, toucher **Se connecter**. Au premier lancement, accepter « réseau local ».

Les fois suivantes, MG Remote se reconnecte tout seul : il suffit d'ouvrir les deux applications sur le même Wi-Fi.

Une fois connecté, la tablette 1 affiche « iPhone » dans la liste des appareils. Sur l'iPhone, les deux voyants (Tablette 1, Tablette 2) indiquent ce qui est joignable.

## Pour que les commandes agissent
* Sur la tablette, **charger un film ou un morceau** (sinon « rien à lire »).
* « Autoriser » / « Bloquer » commande l'accès au contenu.
* **Volume** : le curseur règle le volume système de la tablette (celui des haut-parleurs ou de la sortie audio). Le bouton haut-parleur coupe et rétablit le son.
* **Batterie, contenu bloqué ou autorisé, morceau en cours** s'affichent dans la carte « La tablette » (mise à jour toutes les 2 s). Pastille rouge sous 15 % hors charge.
* **Annonces prêtes à l'emploi** : ceinture, interdit de manger, pas de boissons, interdit de fumer, pieds sur les sièges, portes et vitres, moins de bruit, arrêt bientôt, bientôt arrivés. Un message personnalisé peut être enregistré comme raccourci (8 maximum, appui long pour supprimer). Le bouton Carillon joue un son sans voix.
* **Menu de la tablette** : le bouton « Films, musique et chaînes » ouvre la liste de ce qui est sur la tablette (recherche, catégories Films, Musique, Chaînes TV). Toucher un titre le lance sur la tablette ; le titre en cours est repéré. Des raccourcis ouvrent Accueil, Films, Musique, Chaînes TV, Jeux, Photos, et « Arrêter la lecture » ferme le lecteur. Si le contenu est bloqué, la lecture est refusée avec un message.
* **Piste suivante / précédente** : fonctionne pour la musique (barre du bas de la tablette).
* Les annonces sont prononcées par la voix Android : il faut un moteur de synthèse vocale installé sur la tablette.

## En cas de problème
| Symptôme | Solution |
|---|---|
| MG Remote reste sur « Connexion… » ou affiche une cause en orange | Lire la cause affichée. Vérifier : même Wi-Fi que la tablette, adresse exacte (celle de la carte, qui change selon le réseau : `192.168.1.x` à la maison, `192.168.43.1` en point d'accès), Réglages iPhone → MG Remote → **Réseau local** activé, et « isolation des clients » désactivée sur la box. |
| « Code d'appairage incorrect » | Relire le code sur la tablette (il change avec « Nouveau code »). 5 erreurs = attendre 1 minute. |
| « Port 8080 indisponible » (carte de la tablette) | Redémarrer la tablette, puis « Redémarrer le serveur ». |
| Connecté mais rien ne bouge | Charger un média sur la tablette ; vérifier que le contenu n'est pas bloqué. |
| iPhone coupé après veille | Rouvrir MG Remote : il se reconnecte. |
| L'application iPhone ne s'ouvre plus après 7 jours | Réinstaller l'IPA avec AltStore / Sideloadly (Apple ID gratuit). |

## Sécurité
Le serveur n'est accessible que sur le Wi-Fi local, protégé par le code. Ne jamais l'ouvrir vers Internet.

## Tablette 2
Pas encore de bouton de connexion dédié sur la tablette 2 (le serveur l'accepte, mais l'interface reste à écrire).

*Testé en simulation seulement ; à valider sur les vraies tablettes et l'iPhone.*

## Importer une liste M3U / M3U8 depuis une adresse http

Films → **Ajouter** → **Depuis un lien**, puis collez l'adresse de la liste.

- **Noms propres** : « |FR| Avatar.2009.1080p.BluRay.x264-GRP » devient « Avatar (2009) » ; « Breaking_Bad_S02E03_MULTI_720p » devient « Breaking Bad – S02E03 ». Vous pouvez toujours corriger un titre avant d'enregistrer.
- **Listes liées** : si la liste renvoie vers d'autres listes (.m3u, get.php), elles sont lues aussi (2 niveaux, 25 listes au plus).
- **Jaquettes** : l'image de la liste est utilisée en premier. Pour les films sans image, l'application cherche une affiche sur Wikipédia (case à décocher dans la fenêtre). Le résultat n'est gardé que si le titre de l'article correspond.
- **Adresses qui refusent la page** (erreur « CORS ») : avec l'APK 1.7 ou plus récent, la tablette télécharge elle-même la liste (redirections http/https suivies, 24 Mo maximum). Avec Chrome seul, l'ancien comportement reste (relais ou serveur MG).

**Page d'accueil d'un site (catalogue)** : si vous collez l'adresse d'une page d'accueil (sans flux vidéo mais avec des fiches affiche + titre), l'application liste les fiches. À l'ajout, la page de chaque fiche est lue pour trouver sa vidéo (lecteur intégré compris) ; les fiches sans vidéo sont ignorées. Si le titre n'est pas trouvé, saisissez-le : l'affiche est alors cherchée d'après ce titre.

**Analyse complète d'un site** : collez l'adresse d'un site (page d'accueil ou de catalogue). L'application lit la page, suit les pages suivantes (4 au maximum), ouvre chaque fiche (120 au maximum) et en tire le flux m3u8, y compris dans un lecteur intégré. Le titre et l'affiche sont ceux de la fiche, nettoyés. Seules les fiches où un flux a été trouvé sont proposées ; les autres sont comptées à part. L'analyse peut durer une à deux minutes sur un gros catalogue.

**Remonter jusqu'au serveur de la vidéo** : à partir d'une page, l'application suit les lecteurs intégrés (jusqu'à 3 niveaux, 8 pages), lit les lecteurs dont l'adresse du flux est cachée (JavaScript « packé », base64) et indique le serveur trouvé. Le titre et l'affiche sont pris sur la page d'origine, puis sur le lecteur. Avec l'APK 1.8, chaque niveau est demandé avec la page précédente comme référent, ce qu'exigent beaucoup de serveurs vidéo.

## Ajouter des films depuis l'iPhone

Dans MG Remote, carte « Menu de la tablette » → **Ajouter des films par lien**. Collez un ou plusieurs liens (un par ligne : page de film, site, liste M3U, flux m3u8), puis **Envoyer à la tablette**. La tablette analyse les liens elle-même (serveur vidéo, titre propre, jaquette), les ajoute à Films & Séries et renvoie un bilan à l'iPhone. Les films sont ensuite dans la liste « Films » de la remote, prêts à lancer. Il faut que la tablette soit allumée, connectée et que le contenu ne soit pas bloqué. 20 liens au maximum par envoi. Page de la tablette en build 68 ou plus ; l'application iPhone (IPA) est à réinstaller pour voir ce nouvel écran.

Plusieurs liens se collent aussi directement sur la tablette : Films → Ajouter → Depuis un lien, un lien par ligne.

## Jeu « Qui est-ce ? »

Accueil → Jeux → **Qui est-ce ?** : 24 personnages dessinés dans l'application, 15 questions oui/non (cheveux, lunettes, chapeau, barbe…). Trois façons de jouer :
- **Seul** : l'ordinateur choisit un personnage mystère, vous posez des questions, les personnages écartés se grisent (touchez-en un pour le remettre), puis vous devinez. Le nombre de questions est gardé comme record.
- **Contre l'ordinateur** (3 niveaux) : chacun choisit un personnage secret ; à tour de rôle on pose une question ou on devine. Quand l'ordinateur demande, vous répondez Oui ou Non (une mauvaise réponse est refusée). Deviner faux fait perdre.
- **Autre tablette** : même partie en direct via la synchronisation ; la réponse à chaque question est donnée automatiquement et honnêtement.

## Mode enfant
- Un profil enfant n'a accès qu'à **Films, Livres et Jeux**. Chaînes TV, Musique, Photos, Applications et **Réglages** sont masqués/bloqués.
- Pour revenir en mode adulte : bouton cadenas en haut → code PIN adulte (5 erreurs = blocage 60 s).
- Le remote iPhone (adulte) peut toujours naviguer partout.

## Chaînes TV : plein écran et panneau latéral
- Bouton **plein écran** du lecteur : vrai plein écran si disponible, sinon plein écran de secours (fonctionne dans l'APK). Retour Android ou Échap = sortie.
- La liste des chaînes se **replie seule** après quelques secondes (6 s, 5 s en plein écran). Pour la rouvrir : poignée à gauche, balayage vers la droite depuis le bord, bouton ☰ ou touche ←. Elle ne se replie pas pendant la saisie.
- Zapping : boutons ‹ › du lecteur, ou flèches ↑ ↓ du clavier. La chaîne en cours est repérée par un indicateur animé.

## Films rangés par genre
- Dans **Films**, une barre de puces affiche les genres (avec le nombre de films) : touchez un genre pour filtrer, « Sans genre » pour ceux à classer.
- **Par genre** (activé par défaut) range les films par genre, avec un titre de section en grille et en liste.
- Le genre est repris du groupe de la playlist à l'import (ex. « Films d'action »). **✨ Détecter les genres** le cherche sur Wikipédia pour les autres (nécessite Internet ; si le film n'est pas trouvé, il reste sans genre).
- Choix manuel : menu ⋯ d'un film › **Genre**.

## Casse-briques : niveaux et bonus
- **12 niveaux** aux dessins différents (puis ils recommencent, un peu plus durs). Briques colorées (1 coup), argentées (2 coups), dorées (3 coups) et grises **indestructibles**.
- Les briques cassées lâchent parfois un bonus : attrapez-le avec la raquette. ●●● **billes en plus** (jusqu'à 7), ⚡ **laser** 12 s (tir automatique), ↔ **raquette élargie** 14 s, ♥ **vie en plus**.
- On perd une vie seulement quand **toutes** les billes sont tombées.

## Jeux : menu en plein jeu
- En jeu, plus de bouton « Nouvelle partie » ni de niveaux à portée du pouce : tout est dans le bouton **Menu** (en haut à droite, loin de la zone de jeu).
- Le menu met la partie en **pause** (jeux solo) et propose : Reprendre, Nouvelle partie (à confirmer par un 2ᵉ appui), Comment jouer, Changer de mode, Difficulté (à appliquer), Retour aux jeux.
- En fin de partie, un gros bouton « Nouvelle partie » apparaît. Le chrono du Démineur et du Taquin continue pendant la pause.

## MG Remote (iPhone) : nouvelle interface
Quatre onglets : **Lecture** (titre en cours, commandes, volume, plein écran, zapping des chaînes TV), **Bibliothèque** (films par genre, musique, chaînes ; recherche ; « + » pour ajouter des films par lien), **Annonces** (ceinture, annonces prêtes à l'emploi, message libre, raccourcis, carillon) et **Tablette** (batterie, accès à tous les menus dont Livres et Apps, blocage du contenu, mode enfant avec code adulte, diagnostic). Nécessite la page de la tablette en build 75 ou plus.

### Remote iOS : « Aller à » et barre de progression (build 77)
- Une commande « Aller à » pendant un film ferme d'abord le lecteur, puis ouvre la section ; la section affichée est renvoyée à l'iPhone (bouton entouré).
- Avance/recul/seek visent la vidéo réellement affichée (et non une vignette cachée).
- Diagnostic : chaque commande envoyée et le nombre d'appareils qui l'ont reçue sont journalisés ; une erreur s'affiche sous « Aller à ».

### Éteindre la tablette depuis MG Remote (build 78)
- Tablette › Alimentation › « Éteindre l'écran » : arrête la lecture et verrouille l'écran (veille). Android ne permet pas à une application d'éteindre complètement la tablette ; pour la rallumer, appuyez sur son bouton.
- Première fois : la tablette affiche l'écran Android « Administrateur de l'appareil » ; acceptez-le une fois (seule règle demandée : verrouiller l'écran), puis relancez la commande.
- Nécessite la nouvelle APK (build 78) ; réinstaller l'APK depuis la CI.

### APK : signature fixe (APK 1.9)
Pour mettre à jour l'APK par-dessus l'ancienne sans perdre le contenu, ajoutez dans GitHub › Settings › Secrets and variables › Actions les secrets `MG_KEYSTORE_B64` (contenu de mg_keystore_b64.txt) et `MG_KEY_PASSWORD`. Fichier produit : `app-release.apk`. Gardez une copie de la clé : la perdre oblige à désinstaller l'application.

### Sauvegarde / restauration (build 79)
Réglages › Stockage : « Sauvegarder » produit un texte (copier, fichier ou partage) contenant les liens de films/chaînes, playlists, profils et réglages. « Restaurer » le recolle ou charge le fichier ; les liens déjà présents ne sont pas dupliqués. Les fichiers importés depuis la tablette (films, livres, photos) ne sont pas inclus : à réimporter.

### Lecteur : ouverture en fondu (build 80, APK 1.9.1)
Le lecteur s'ouvre en fondu et la vidéo apparaît progressivement dès que l'image est prête. Le grand triangle « lecture » par défaut d'Android (affiché avant la première image) est supprimé : affiche transparente côté page (effet immédiat) et `getDefaultVideoPoster` côté APK.

### Adresses de flux masquées (build 81)
Les adresses/serveurs des flux en ligne ne sont plus affichés dans la section Films, ni dans le lecteur (sous-titre, messages d'erreur, menu « Copier l'adresse », liste des chaînes). La copie de l'adresse reste possible dans le menu du lecteur.

### Jaquette et titre automatiques (build 82)
Tout film en ligne sans jaquette (ou au titre trop vague : « HD », etc.) est complété en arrière-plan, au démarrage et à l'ouverture de la bibliothèque : page d'origine, liste M3U, Wikipédia, puis image tirée de la vidéo. Un échec n'est retenté qu'après 24 h ; une jaquette choisie à la main n'est jamais remplacée. Le menu ⋯ › « Récupérer jaquette et titre » reste disponible pour forcer.

Build 83 : la vérification automatique concerne tous les films en ligne pas encore vérifiés (même avec une jaquette et un titre d'apparence correcte), avec la même méthode que « Récupérer jaquette et titre ». Une jaquette choisie à la main est conservée.

### Toujours un profil adulte (build 85)
Si aucun profil adulte n'existe (profils tous en mode enfant, sauvegarde restaurée…), un profil « Adulte » est recréé automatiquement au démarrage, sans être activé : le bouton cadenas (ou la remote) le déverrouille avec le code adulte. Il est aussi impossible de passer le dernier profil adulte en mode enfant.

### Envoyer musique, livres et photos depuis MG Remote (build 86)
Bibliothèque › bouton d'envoi (flèche vers le haut) : musique (mp3, m4a, aac, ogg, flac, wav), livres ePub sans DRM, photos jpeg/jpg/png (HEIC converti en jpeg), 80 Mo maximum par fichier, un envoi à la fois par morceaux de 192 Ko avec confirmation de la tablette. Liens directs vers un fichier audio : la tablette télécharge le fichier et l'ajoute à Musique. Aucune conversion en mp3 n'est faite (les pages YouTube, Spotify… ne sont pas prises en charge). Protocole : `upload {begin|chunk|end}` → `upload {ready|ack|done|error}` ; `library addAudioLinks`.

### Conversion en mp3 (build 87)
Dans l'envoi de musique de MG Remote, « Convertir en mp3 » (activé par défaut, 128 à 320 kb/s) : la tablette décode le fichier (m4a, aac, flac, wav, ogg…) puis l'encode en mp3 avec l'encodeur LAME (lamejs, licence LGPL, voir LICENSE-lamejs.txt), avec barre de progression sur l'iPhone. Titre, artiste et pochette sont repris du fichier d'origine. Les mp3 ne sont pas ré-encodés. Limites : 20 minutes par morceau, 80 Mo par fichier. Vaut aussi pour les liens directs vers un fichier audio. Les pages web (YouTube, Spotify…) ne sont pas converties.

### Disque vinyle (build 88)
Dans le lecteur de musique plein écran (paysage), un disque vinyle sort de derrière la pochette et tourne pendant la lecture ; en pause il s'arrête et se rentre à moitié. L'étiquette centrale reprend la pochette. Désactivé en portrait, en mode économie et si l'animation réduite est demandée au système.

### Pochettes de musique automatiques (build 89)
Comme pour les films, toute musique sans pochette intégrée au fichier voit sa pochette cherchée en arrière-plan à partir du titre et de l'artiste (étiquettes du fichier, sinon le nom « Artiste - Titre »), via iTunes puis Deezer. Une pochette n'est acceptée que si le titre (et l'artiste connu) correspondent. Une pochette déjà dans le fichier n'est jamais remplacée ; un échec n'est retenté qu'après 24 h. Menu ⋯ d'un morceau › « Récupérer la pochette » pour forcer.

### SoundCloud (build 90)
Musique › Ajouter › « Depuis SoundCloud » (ou liens SoundCloud envoyés depuis MG Remote, onglet Musique › Liens) : titre, artiste et pochette sont lus via l'oEmbed public de SoundCloud ; le morceau est ajouté à Musique et lu dans le lecteur officiel SoundCloud (iframe), qui s'affiche en plein écran. Sans compte ni clé d'API ; connexion Internet nécessaire, publicités possibles. Limites : pas de recherche ni de connexion à un compte SoundCloud (l'API est fermée aux nouvelles applications), pas de téléchargement ni de conversion mp3 des titres SoundCloud, pas de contrôle depuis MG Remote pendant la lecture SoundCloud ni de file de lecture avec les autres morceaux.

## Guide des programmes TV (EPG)
- Dans le lecteur TV, un bandeau « En ce moment / Ensuite » apparaît en haut à gauche : titre, horaires, barre de progression, résumé, et le bouton « Tout le programme ». Les lignes de la liste des chaînes affichent aussi le programme en cours. Rien ne s’affiche si aucun guide n’existe pour la chaîne.
- Playlist M3U : le guide XMLTV est lu automatiquement via l’adresse `url-tvg` / `x-tvg-url` de la playlist (fichiers `.xml` ou `.xml.gz`), puis réduit aux chaînes de la playlist (association par `tvg-id`, sinon par nom). Il est gardé sur la tablette et relu toutes les 6 h. Pour une playlist sans guide : Playlists › bouton **EPG** › collez l’adresse XMLTV.
- Playlist Xtream : les programmes de la chaîne sont demandés au serveur à chaque sélection (rafraîchis toutes les 5 min).
- Testé uniquement en simulation (guides factices, gzip compris), jamais avec de vrais serveurs de guide ni sur la tablette.

## Écran de démarrage (splash) – correctifs
- L'image remplit maintenant tout l'écran quelle que soit la tablette ou l'orientation (plus de bandes noires en haut ou à droite) ; le cadrage reste centré sur le visage.
- Consigne vocale : un appui sur l'écran ne provoque plus de répétition de l'annonce (les phrases programmées sont annulées dès que la voix est lancée à la main), et l'invitation « Touchez l'écran pour activer la voix » disparaît dès que la voix démarre.
- Testé en simulation (Chromium, synthèse vocale simulée) ; pas sur la vraie tablette.

## Changement de chaîne
- Les flèches de changement de chaîne sont regroupées dans une petite barre verticale à droite du lecteur TV (flèche haut = chaîne précédente, flèche bas = suivante). Elle s'estompe avec les autres commandes.

## Chargement des vidéos et chaînes
- Le cercle de chargement (démarrage, mise en mémoire, reconnexion) est remplacé par le logo MG qui pulse doucement, entouré d'un anneau bleu-vert qui tourne. Il ralentit en mode économie d'énergie ou « réduire les animations ».

## Radios web françaises (Musique)
- Musique › bouton **Radios** (ou Ajouter › Radios web françaises) : liste des radios de Radio France (France Inter, franceinfo, France Culture, France Musique, FIP et ses webradios, Mouv') puis, en dessous, les radios françaises les plus écoutées de l'annuaire libre radio-browser.info. La recherche interroge l'annuaire (NRJ, RTL, Skyrock…).
- Un appui lance la radio dans le mini-lecteur (mode « Radio en direct », sans barre de progression). Internet est nécessaire. Si l'annuaire est injoignable, seules les radios Radio France intégrées restent listées.
- Les radios ne sont pas ajoutées à la bibliothèque et ne se mettent pas en file avec les titres.
- Testé en simulation (annuaire factice) ; flux réels et annuaire jamais joints depuis l'environnement de test.

## Radios : affichage comme la musique, suppression des exemples
- Musique › **Radios** ouvre une vue en grille ou en liste (même présentation que la musique) : chaque radio a sa pochette (le logo fourni par l'annuaire, sinon une pastille de couleur avec ses initiales). Le bouton « Ma musique » ramène à la bibliothèque.
- Pendant une radio, les boutons **Suivant / Précédent** du lecteur (mini-lecteur, plein écran, télécommande) passent à la radio suivante / précédente de la liste affichée.
- Le bouton « Charger des exemples » (écrans vides et Réglages) est supprimé, et les contenus « Démo – … » déjà créés (photos, musique, livres, film de test, chaînes de démonstration) sont supprimés automatiquement une seule fois.

## Radios : pochettes, lecteur plein écran, fondu
- Chaque radio a une pochette soignée aux couleurs de la station (dégradé, ondes, initiales). Si l'annuaire fournit un logo, il est posé sur une pastille blanche au centre de la pochette.
- Le lecteur plein écran affiche la radio comme un titre : pochette, disque vinyle qui tourne avec la pochette en étiquette, fond coloré, mention « EN DIRECT » à la place de la barre de progression (pas de paroles, d'avance rapide ni de vitesse). Suivant / Précédent y changent de radio.
- Fondu enchaîné : le passage radio → radio, radio → musique ou musique → radio baisse le son (0,25 s), change de source puis remonte le son progressivement ; la pochette et le titre du mini-lecteur apparaissent avec une animation. Le passage musique → musique est inchangé.

## Pochettes de radio personnalisées
- Les pochettes fournies sont dans `icons/radio/` : France Inter, franceinfo, RTL, NRJ, Radio Nova, Europe 1, Fun Radio, Skyrock, RFM, Nostalgie, RMC, France Culture, Radio Orient, Jazz Radio, M Radio, Chérie FM, FIP, Génération 88.2, Mouv', Virgin Radio, Oui FM, Sud Radio. Elles sont associées par le nom de la station (France Inter, franceinfo, RTL, NRJ, Nova / Radio Nova, Europe 1, Fun Radio, Skyrock) et remplacent le logo de l'annuaire et la pochette générée, dans la grille, le mini-lecteur et le lecteur plein écran (avec le vinyle). Les autres radios gardent la pochette générée.

## Icônes des jeux
- Les 12 jeux (Morpion, Memory, Puissance 4, Pierre-feuille-ciseaux, Plus ou moins, 2048, Snake, Casse-briques, Démineur, Simon, Taquin, Qui est-ce ?) utilisent maintenant les icônes fournies (`icons/jeux/`), dans la grille et la liste des jeux, la fiche de choix de l'adversaire et la barre de jeu. Tout jeu sans icône fournie garde l'ancien pictogramme.

## Menu des jeux (nouvelle présentation)
- Bandeau en haut : le dernier jeu joué (« Reprendre »), ou un jeu mis en avant chaque jour (« À la une »), avec un gros bouton Jouer.
- Filtres : Tous, Seul ou contre l'ordinateur, À deux ici, Autre tablette (avec le nombre de jeux).
- Tuiles : icône, titre, description, pictogrammes des modes de jeu disponibles et meilleur score quand il existe. La grille s'adapte à l'écran (4 colonnes en paysage, 3 en portrait, 2 sur téléphone). Les vues Liste et Flux restent disponibles avec le sélecteur en haut à droite.

- Menu des jeux (ajustement) : en paysage, le bandeau est réduit et les tuiles sont plus compactes pour afficher 2 rangées complètes d'un coup ; la troisième apparaît en estompé en bas pour indiquer qu'on peut faire défiler. Toutes les tuiles sont atteignables en faisant défiler et sélectionnables au toucher.

## Casse-briques : menu pause et améliorations
- **Menu pause** (bouton ⏸ sur le jeu, bouton « Menu » de la barre, touche P ou Échap, ou automatique si l'application passe en arrière-plan) : panneau sur le jeu avec score, niveau, vies (cœurs), record, bonus actifs (laser, raquette), bouton **Reprendre** (compte à rebours 3-2-1), Nouvelle partie, Son oui/non, légende des Bonus, Retour aux jeux et choix de la difficulté (relance une partie).
- **Fin de partie** : panneau « Perdu ! » ou « Nouveau record ! » avec score, niveau, combo max, briques cassées, temps de jeu, et bouton Rejouer.
- **Combo** : enchaîner les briques sans toucher la raquette augmente le multiplicateur de points (jusqu'à ×5, affiché en haut à droite). Une traînée lumineuse suit la bille (désactivée en mode économie d'énergie).
- Les règles du jeu, les niveaux et les bonus ne changent pas ; seuls le combo (points) et la traînée sont nouveaux.

## Casse-briques : affichage tablette et menu pause premium

- Zone de jeu agrandie (format 16:10, jusqu'à ~1280 px de large) : la barre de titre du jeu est supprimée, le score, les vies, le niveau, les billes et le record sont en pastilles flottantes dans le jeu, le bouton ⏸ est en haut à gauche.
- Menu pause redessiné : en-tête avec pastille de difficulté, 4 tuiles de stats, bouton « Reprendre » dégradé, tuiles Recommencer / Bonus / Retour aux jeux, sélecteur de difficulté animé, vrais interrupteurs « Effets sonores » et « Vibrations ».
- Testé uniquement en simulation (Chromium 1280×800 et 1024×600), pas sur une vraie tablette.

## Tous les jeux : plateau agrandi et menu pause premium

- Barre de jeu en verre dépoli sur toute la largeur (jusqu'à 1280 px), bouton « Menu » en pilule dégradée.
- Plateaux plus grands sur tablette (plafonds relevés pour morpion, memory, puissance 4, 2048, snake, démineur, simon, taquin, pierre-feuille-ciseaux).
- Menu pause commun redessiné comme celui du casse-briques : tuiles de stats (score, record, mode), « Reprendre », Recommencer / Règles / Changer de mode / Retour aux jeux, difficulté en sélecteur animé quand elle existe, interrupteurs Effets sonores et Vibrations. « Recommencer » et « Changer de mode » demandent toujours une confirmation en cours de partie.
- Testé uniquement en simulation (Chromium 1280×800 et 1024×600), pas sur une vraie tablette.

## Lecteur Chaînes TV : bandeau titre, boutons en verre, liste Liquid Glass

- Le titre de la chaîne (et le programme en cours) est dans un bandeau semi-transparent flouté en bas du lecteur, avec la pastille DIRECT.
- Boutons en bas à droite, dans le bandeau : sous-titres, réglages, agrandir (plein écran) ; en plein écran, le bouton « liste des chaînes » prend la place d'« agrandir ».
- Le guide « En ce moment / Ensuite » remonte en haut du lecteur ; les messages d'état s'affichent au-dessus du bandeau.
- Liste des chaînes : panneau en verre dépoli (flou + saturation, reflets, bordure lumineuse), cartes arrondies, chaîne en cours en bleu lumineux, recherche et filtres en pilules.
- Testé uniquement en simulation (Chromium 1280×800, 1024×600, 390×800), avec des flux factices, pas sur une vraie tablette.

## Lecteur de films : même style que les chaînes TV

- Titre (et année / durée) dans un bandeau semi-transparent flouté en bas, au-dessus de la barre de lecture.
- Boutons sous-titres et réglages en verre, en bas à droite du bandeau ; messages d'état au-dessus du bandeau.
- Testé uniquement en simulation (Chromium 1280×800, 1024×600, 390×800), flux factice.

## Lecteur de films : barre de progression dans le bandeau

- La barre de lecture native est remplacée (films et vidéos à durée connue) par une barre intégrée sous le titre : reculer 10 s, lecture/pause, temps écoulé, curseur de position avec zone déjà chargée, durée, avancer 10 s.
- Toucher la vidéo met en pause / relance (si l'interface est masquée, le premier toucher la ré-affiche seulement). Le plein écran n'a plus de bouton dédié dans les films : l'application est déjà en plein écran.
- Chaînes TV et flux en direct : inchangés (barre native conservée).
- Testé uniquement en simulation (Chromium, vidéo de test avec serveur à plages d'octets) : lecture/pause, ±10 s, déplacement sur la barre. Pas testé sur une vraie tablette.

## Habillage Liquid Glass commun

- Fenêtres et menus (ajout, options, centre de contrôle) : verre dépoli avec reflet en haut, bordure lumineuse et ombre profonde ; lignes de menu en capsules de verre avec icônes en tuiles.
- Boutons : principal en dégradé de la couleur d'accent avec reflet, secondaire en verre ; sélecteurs (segments) en verre avec pastille active lumineuse ; champs de saisie en creux avec halo à la sélection.
- Réglages : groupes en cartes de verre, entrée active du menu latéral en verre avec icône lumineuse.
- Listes (.item), pastilles, barre du bas, mini-lecteur, notifications et tuiles d'accueil : même matière. Thème clair adapté.
- Aucune fonction modifiée : uniquement du style. Testé en simulation (Chromium 1280×800, thèmes sombre et clair), pas sur une vraie tablette.

## Lecteur de films : boutons alignés dans le bandeau

- Le bandeau a maintenant une hauteur fixe (avec ou sans sous-titre sous le titre) et les boutons sous-titres / réglages sont centrés sur la ligne du titre, à l'intérieur du bandeau. Fond du bandeau plus sombre pour rester lisible sur les scènes claires.

## Chaînes TV : fin du double chargement

- Cause : après une coupure brève, le lecteur programmait un rechargement du flux ; si l'image reprenait d'elle-même entre-temps, il rechargeait quand même, d'où un second chargement.
- Correctif (player.js) : le rechargement programmé est annulé si la lecture reprend, et il est ignoré si le flux est déjà en train de jouer. Un flux réellement coupé est toujours rechargé.
- Affichage : un seul indicateur, le logo MG animé avec le message « Connexion perdue… » en pilule de verre juste dessous ; l'image derrière est assombrie et floutée pendant le chargement.
- Testé en simulation (flux de test local : coupure simulée sur flux sain = aucun rechargement ; flux en pause = rechargement) ; jamais sur de vrais flux TV.

## Chaînes TV : sans bouton play, catégories sur plusieurs lignes, liste qui reste ouverte

- La barre native du lecteur (et son gros bouton play au centre) est retirée pour les chaînes : un toucher sur l'image met en pause / relance (si l'interface est masquée, le premier toucher la ré-affiche seulement). Le bandeau descend tout en bas.
- Catégories : les pastilles passent à la ligne (plusieurs lignes, défilement vertical si besoin) au lieu d'être coupées sur la droite.
- La liste des chaînes reste ouverte tant que le lecteur n'est pas en plein écran ; elle se replie seule uniquement en plein écran (et en mode téléphone, où elle est un tiroir).
- Testé en simulation seulement (Chromium 1280×800), pas sur une vraie tablette.

## Lecteurs film et TV : bandeau fiabilisé

- Les boutons sous-titres / réglages (et agrandir / liste des chaînes en TV) sont maintenant rangés à l'intérieur du bandeau, en haut à droite : ils suivent toujours le bandeau, quelle que soit la taille de l'écran.
- Film : le titre occupe toujours sa propre ligne (même s'il est court, comme « Dasher »), la barre de progression est toujours sur la ligne du dessous, avec la durée totale visible.
- Testé en simulation (1280×800, 960×600, 390×800 ; titre court, titre long ; film et chaîne), pas sur la tablette.

## Chaînes TV : liste simplifiée

- Plus de pastilles de catégories : seul reste un sélecteur compact Toutes / Favoris / Récentes (masqué s'il n'y a ni favori ni chaîne récente). La liste gagne toute la hauteur. La recherche et les playlists permettent toujours de retrouver une chaîne.
- Un seul bouton de repli : le bouton rond « < » à côté de la recherche (plus grand, en verre, avec reflet). Le doublon ☰ sur l'image n'apparaît plus tant que la liste est ouverte ; il revient quand la liste est repliée (et en plein écran / petit écran) pour la rouvrir.
- Testé en simulation seulement (Chromium 1280×800).

## Enchaîner les films avec fondu et passer le générique

- Réglages → Lecture : « Enchaîner les films » (désactivé par défaut) et « Passer le générique de fin » (Non / 30 s / 1 min / 2 min / 3 min).
- Quand il reste 10 s avant le moment de bascule, une carte « Film suivant » en verre apparaît (titre, compte à rebours, « Lancer maintenant », « Annuler »).
- Le film suivant est celui qui suit dans la bibliothèque Films (ordre alphabétique). Au dernier film, rien ne se lance.
- Transition : fondu de l'image et du son (≈1 s) puis le film suivant démarre avec un fondu entrant.
- « Annuler » désactive l'enchaînement pour le film en cours. Non actif pour les chaînes TV.
- Testé en simulation seulement (Chromium, 2 vidéos générées), pas sur la tablette.

## Thème clair amélioré

- Accueil : tuiles et carte « Reprendre » en verre blanc avec textes sombres et teinte douce par catégorie (au lieu du verre fumé sombre).
- Jeux : bandeau « À la une » et cartes en verre clair teinté à la couleur du jeu ; boutons « Jouer » bleus.
- Sélecteurs (segments) et champs de recherche allégés, plus lisibles ; panneaux Chaînes TV en verre blanc ; fond des fenêtres plus clair.
- Le thème sombre n'est pas modifié. Vérifié en simulation (Chromium 1280×800), pas sur la tablette.

## Catégories de l'onglet Films en Liquid Glass

- Les catégories (genres) sont dans une barre de verre en pilule : puces transparentes, catégorie active en bleu brillant, compteur en pastille, bouton « Par genre » violet, « Détecter les genres » en pointillés.
- Défilement horizontal avec fondu aux bords ; adapté aux thèmes sombre et clair. Fonctionnement inchangé.
- Vérifié en simulation seulement.

## Sélection des jaquettes (radios, musique, films)

- Le cadre bleu épais (coupé par endroits) est remplacé par : liseré blanc de verre à l'intérieur de la jaquette, halo bleu doux, dégradé bleu en bas, petit badge de verre avec barres animées « en lecture », titre en couleur d'accent, légère élévation.
- Animation coupée en mode économie / animations réduites. Vérifié en simulation seulement.

## Égaliseur en courbe sur la jaquette

- Le badge à barres est remplacé par une courbe lisse en temps réel (32 bandes de fréquences) tracée en bas de la jaquette en cours de lecture.
- La courbe analyse une copie du flux (captureStream) : le son et la lecture ne sont pas modifiés.
- Si le navigateur ne fournit pas de signal exploitable (certains flux sans autorisation CORS), une courbe animée de secours s'affiche : elle ne reflète alors pas le son réel.
- Test en simulation avec un fichier audio local : la courbe suit bien le spectre. Non vérifié sur la tablette ni avec les vraies radios.

## Égaliseur : synchronisation avec le son des radios

- Cause : les flux radio sont d'un autre site ; sans autorisation CORS le navigateur interdit d'analyser le son, et la courbe était alors une animation de secours non synchronisée.
- Correction : les radios sont d'abord lancées avec CORS. Si la radio l'accepte, la courbe suit réellement le son. Si elle refuse, la radio est relancée automatiquement sans CORS (lecture identique à avant, sans message d'erreur).
- Dans ce cas, la courbe devient une ligne calme et plate (plus de fausse animation).
- Testé en simulation avec un serveur avec CORS (courbe réelle) et un sans CORS (lecture OK, ligne calme). Pas vérifié avec les vraies radios sur la tablette.

## Égaliseur retiré

- L'égaliseur en courbe sur la jaquette est supprimé, ainsi que le lancement des radios avec CORS qu'il nécessitait. La lecture des radios est identique à avant.
- La sélection de jaquette (liseré de verre, halo, titre en accent) est conservée.

## Logo de la chaîne dans le bandeau TV

- Le logo de la chaîne (celui de la playlist) s'affiche dans une tuile de verre blanche à gauche du nom, dans le bandeau du lecteur TV. S'il n'y a pas de logo ou s'il ne charge pas, la tuile est masquée. Rien pour les films.
- Testé en simulation avec un logo local ; pas vérifié avec de vrais logos de playlists sur la tablette.

## Guide des programmes (EPG) dans le bandeau TV

- Quand le guide est disponible pour la chaîne, le bandeau affiche sous le nom : « En ce moment » (titre, horaires, minutes restantes, barre de progression) puis « Ensuite » (heure, titre), et un bouton « Programme » qui ouvre le guide complet.
- Le panneau EPG qui était en haut de l'image est masqué pour la TV (le contenu est repris dans le bandeau). Sans guide pour la chaîne, rien ne s'affiche de plus.
- Testé en simulation avec de fausses données de programme ; pas vérifié avec un vrai guide XMLTV / Xtream sur la tablette.

## Bouton « Programme » et menu du guide (premium)

- Le bouton « Programme » devient un bouton rond en verre (icône calendrier) rangé avec les boutons sous-titres / réglages / plein écran, en haut à droite du bandeau TV. Il n'apparaît que si le guide est disponible pour la chaîne.
- La pastille « DIRECT » est alignée sur cette rangée de boutons.
- Le menu du guide est une fenêtre de verre : logo et nom de la chaîne, « En ce moment » en surbrillance avec barre de progression, séparateurs « Aujourd'hui / Demain », heure, titre, description (2 lignes) et durée de chaque programme.
- Testé en simulation avec de fausses données ; pas avec le vrai guide sur la tablette.

## Ranger les chaînes TV dans l'ordre souhaité

- Chaînes TV → bouton ⇅ à côté de la recherche : mode « rangement ». Chaque chaîne a une poignée ⋮⋮ (glisser-déposer) et des boutons ▲ ▼. « Terminé » quitte le mode ; « Ordre d'origine » efface l'ordre personnalisé.
- L'ordre est mémorisé à part : il survit à la mise à jour des playlists ; les nouvelles chaînes arrivent en fin de liste.
- Le zapping (chaîne précédente / suivante) suit cet ordre. Quand une catégorie ou une recherche est affichée, seul l'ordre des chaînes visibles change entre elles.
- La vue « Récentes » reste triée par dernière lecture.
- Testé en simulation (souris), pas au doigt sur la tablette.

## Barre des catégories de films modernisée

- Chaque catégorie a une icône (Action, Aventure, Animation, Comédie, Drame, Fantastique, Science-fiction, Horreur, Thriller, Policier, Romance, Guerre, Western, Documentaire, Famille, Musical, Historique, Biopic, Tous, Sans genre) et sa puce de verre individuelle ; la catégorie active est en bleu brillant avec son compteur.
- « Par genre » est un bouton rond (icône calques). « Revérifier » est un bouton rond avec une icône d'actualisation (plus d'émoji) ; s'il reste des films sans genre, un bouton « Détecter » avec le nombre s'affiche à la place.
- Thèmes sombre et clair. Fonctionnement des filtres inchangé. Testé en simulation.

## Ordre des chaînes de Free

- Mode rangement des chaînes TV (bouton ⇅) → bouton « Ordre Free » : classe les chaînes reconnues selon la numérotation de Free (liste officielle du 25 août 2026 : 1 TF1, 2 France 2, 3 France 3, 4 France 4, 5 France 5, 6 M6, 7 Arte, 8 LCP, 9 W9, 10 TMC, 11 TFX, 12 Gulli, 13 BFM TV, 14 CNews, 15 LCI, 16 franceinfo, 17 CStar, 18 T18, 19 NOVO19, 20 TF1 Séries Films, 21 L'Équipe, 22 6ter, 23 RMC Story, 24 RMC Découverte, 25 RMC Life, 27 TV5 Monde, 28 Paris Première, 29 RTL9, puis Free Ciné, HBO Max, Eurosport, beIN SPORTS, Ligue 1+, CANAL+ et déclinaisons, Disney Channel, Boomerang, AB1, Téva, TV Breizh, TLC, National Geographic).
- Reconnaissance par le nom, sans tenir compte des accents ni de HD / FHD / 1080p / « FR: » : « BFM TV (1080p) » est reconnue comme BFM TV. Les chaînes non reconnues (régionales France 3, NRJ 12, C8, radios…) restent à la suite, dans leur ordre actuel.
- Ensuite on peut encore ajuster à la main ; « Ordre d'origine » revient à l'ordre de la playlist.
- Source : liste des chaînes Free du 25 août 2026. Testé en simulation avec des noms de chaînes fictifs ; la reconnaissance dépend du nom exact dans votre playlist.

## Chaînes en double regroupées et qualité adaptée

- Les chaînes qui portent le même nom à la qualité près (TF1, TF1 HD, TF1 FHD, « FR: TF1 4K »…) n'apparaissent qu'une fois dans la liste, avec une pastille « HD · 3 versions ». Réglages → Lecture → « Regrouper les chaînes en double » (activé par défaut) pour désactiver.
- Qualité (Réglages → Lecture → « Qualité des chaînes TV ») : **Auto** (choisie selon la connexion : 4K si ≥ 25 Mbit/s, Full HD ≥ 8, HD ≥ 3, SD en dessous, SD si économiseur de données), **Max**, 1080p, 720p ou SD.
- En lecture, si le flux se reconnecte 2 fois ou tombe en erreur, l'application passe seule à la version juste en dessous (« Connexion faible : passage en HD »), puis essaie les autres versions. Pas de passage automatique si vous avez choisi une version à la main.
- Choix manuel chaîne par chaîne : bouton réglages du bandeau TV → « Version de la chaîne » (Automatique ou une version précise), mémorisé pour cette chaîne.
- La qualité détectée vient du nom de la chaîne (4K/UHD, FHD/1080, HD/720, SD/576/480) ; un nom sans mention est considéré comme SD standard. La mesure de connexion utilise l'API du navigateur (peut être absente selon l'appareil : alors Full HD par défaut).
- Testé en simulation (connexion simulée à 5 Mbit/s, erreurs simulées) ; pas vérifié avec de vraies playlists ni sur la tablette.

## Correction : affichage cassé après une chaîne TV puis retour / accueil

- Cause : fermer le lecteur TV (retour, flèche, ✕…) démontait toute la partie Chaînes TV tout en laissant l'écran « Chaînes TV » ouvert ; il réapparaissait alors avec le contenu périmé de la bibliothèque Films (comme sur la photo).
- Correction : depuis l'onglet Chaînes TV, fermer le lecteur arrête seulement la chaîne et laisse la liste des chaînes affichée. La partie TV n'est démontée que lorsqu'on quitte réellement l'onglet (accueil ou autre onglet), et son contenu périmé est effacé.
- Vérifié en simulation pour : bouton « Accueil » de l'en-tête, flèche retour, retour système (historique) et bouton Accueil de la barre ; un film lancé ensuite depuis l'accueil s'affiche bien. Pas vérifié sur la tablette.

## Liste et lecteur TV plus hauts

- La liste des chaînes et le lecteur TV (hors plein écran) s'étendent jusqu'à environ 28 px au-dessus de la barre de navigation du bas (au lieu d'environ 110 px de marge). Mesure en simulation à 1280×800 ; le rendu sur la tablette dépend de sa taille d'écran.

## Liste des chaînes épurée

- Les trois petits points sont supprimés de la liste ; il ne reste que l'étoile des favoris.
- Pour modifier ou supprimer une chaîne : appui long (environ 0,6 s) sur sa ligne.
- La mention de qualité est masquée dans les noms affichés (« TF1 (1080p) » → « TF1 », « M6 HD » → « M6 », « Arte [FHD] » → « Arte ») : liste, bandeau, sélecteur de chaînes, guide et bouton « Reprendre ». Le nom d'origine est conservé (recherche, regroupement des versions, modification). La pastille « HD · 3 versions » reste affichée quand une chaîne existe en plusieurs qualités.
- Testé en simulation (clic souris maintenu pour l'appui long) ; pas au doigt sur la tablette.

## Correction : sens des flèches de changement de chaîne

- Flèche du haut = chaîne suivante, flèche du bas = chaîne précédente (comme sur une télécommande). Même sens pour les touches clavier / télécommande : ↑, Page haut, « Chaîne + » = suivante ; ↓, Page bas, « Chaîne − » = précédente.
- Testé en simulation (clics sur les deux flèches).

## La liste défile avec le zapping

- Quand on change de chaîne (flèches du lecteur, touches, choix), la liste des chaînes défile en douceur pour garder la chaîne en cours visible, centrée dès qu'elle approche du bord. Si la chaîne est très loin dans la liste, la liste se complète automatiquement pour l'atteindre.
- Testé en simulation avec 60 chaînes (12 changements vers le haut, 3 vers le bas, saut à la dernière) ; pas sur la tablette.

## Barre du bas adaptée à la lecture

- La barre suit la source en cours : chaîne TV (logo, nom, programme en cours avec barre de progression, pastille « En direct »), film (titre, position) ou musique/radio. Les boutons ⏮ ▶/⏸ ⏭ agissent sur cette source : chaîne précédente/suivante pour la TV, −10 s/+10 s pour un film, piste précédente/suivante pour la musique.
- Une seule lecture à la fois : lancer de la musique arrête la chaîne ou le film en cours, et lancer une chaîne ou un film met la musique en pause.
- Le bouton « Écran arrière » est masqué (le maintien de l'écran allumé reste inchangé).
- Le bouton « Applications » est mis en évidence quand l'écran Applications est ouvert ; un second appui revient à l'écran précédent.
- Testé en simulation (chaîne, zapping, pause, musique pendant la TV, film, bascule Applications) ; pas sur la tablette.

## Bouton Accueil en double supprimé

- Le bouton « Accueil » de l'en-tête des écrans (Films, Chaînes TV, Jeux, Applications, Réglages) est masqué : le bouton Accueil de la barre du bas fait le même travail. Testé en simulation ; pas sur la tablette.

## Applications : affichage harmonisé et icônes premium

- Barre de catégories reprise du style Liquid Glass des genres de films : puces vitrées avec icône par catégorie (Tout, Vidéo, Musique, Navigation, Radio et podcasts, Autres) et compteur ; la catégorie active est en bleu.
- Icônes d'application plus grandes (96 px, coins « squircle », reflet glossy, ombre profonde) posées sur des tuiles vitrées ; titres plus lisibles, pastille d'état agrandie, bandeau d'information et intitulés de sections harmonisés. Thèmes sombre et clair.
- Testé en simulation ; pas sur la tablette.

## Bouton « Reprendre » adapté à la dernière lecture

- Le bouton de l'accueil retient la dernière source lue et s'adapte :
  - **Chaîne TV** : logo de la chaîne, « Reprendre : nom », « Chaîne TV · programme en cours (si guide disponible) ou En direct » ; un appui ouvre Chaînes TV et relance la chaîne.
  - **Radio** : logo ou pochette de la radio, « Radio · en direct » ; un appui relance la radio.
  - **Film / Musique** : pochette quand elle existe, titre et position de reprise (comme avant).
- Pendant une lecture audio, le bouton affiche toujours « En lecture » avec pause.
- Testé en simulation (chaîne puis radio) ; pas sur la tablette.

- Reprise vérifiée : un film reprend à sa position (barre de progression visible sur le bouton), la musique reprend ou se met en pause, la chaîne TV et la radio se relancent. Le mode enfant ne propose pas la reprise d'une chaîne ou d'une radio. Testé en simulation ; pas sur la tablette.

## « Profitez du voyage » reste fixe

- La zone du bouton « Reprendre » garde sa place même quand elle est masquée pendant une lecture : le titre de l'accueil ne descend plus quand une musique ou une radio démarre. Position du titre mesurée en simulation (4 tailles d'écran, avant/après affichage du bouton, changement de source, lecture) : aucun déplacement. Pas testé sur la tablette.

## Reprise des films fiabilisée

- La position d'un film est maintenant enregistrée toutes les 2,5 s environ, à la mise en pause, à la fermeture du lecteur et quand l'application passe en arrière-plan (avant : seulement quand la seconde tombait pile sur un multiple de 5, donc souvent 0 à 5 s de retard ou rien).
- À la reprise, la position est rétablie dès les métadonnées, puis revérifiée au démarrage de la lecture (certains lecteurs Android ignorent le premier repositionnement). Le bouton « Reprendre » de l'accueil reprend toujours à la position, même si l'option de reprise automatique est désactivée.
- Testé en simulation (lecture, saut, fermeture, bouton Reprendre, mise en arrière-plan) ; pas sur la tablette avec de vrais films.

- **Films ajoutés par lien (m3u8, flux)** : le bouton « Reprendre » de l'accueil ne les relançait pas (il n'ouvrait que les fichiers de la tablette). Il ouvre maintenant aussi les films par lien, et la position est transmise au lecteur dès le chargement. Testé en simulation avec un film par lien (lecture, fermeture, bouton Reprendre, réouverture depuis la liste) ; pas sur la tablette avec vos vrais films.

## Sauvegarde automatique sur la tablette

- Les liens des films, les chaînes TV et playlists, les profils, les applications et tous les réglages sont copiés automatiquement (quelques secondes après chaque modification, puis toutes les 2 minutes et quand l'application passe en arrière-plan) dans une seconde base locale. 5 copies récentes sont conservées.
- Si les données principales disparaissent (stockage vidé ou corrompu), la dernière copie est restaurée toute seule au démarrage, avec un message. Une copie quasi vide ne remplace jamais une bonne copie.
- Réglages > Données > « Sauvegarde automatique » > Copies : liste des 5 copies (date, nombre de liens, de chaînes), restauration d'une copie au choix et « Sauvegarder maintenant ».
- Le stockage persistant est demandé au système pour limiter l'effacement par Android.
- Limite : la copie est dans la même application que les données. Si on vide les données de l'application depuis les réglages Android, tout est effacé, copies comprises : pour ce cas, utilisez « Sauvegarder » (fichier) de temps en temps. Les fichiers importés (films, musiques) ne sont pas dans la copie.
- Testé en simulation (copie automatique, perte totale du stockage, restauration au redémarrage, installation vierge) ; pas sur la tablette.

## Écran de démarrage vidéo

- Votre vidéo (10 s, MG EHS de nuit avec rubans lumineux, logo MG à la fin) devient l'écran de démarrage : elle est lue en plein écran à l'ouverture, puis l'application apparaît en fondu à la fin. « Passer » reste disponible. Fichiers : `splash.mp4` (H.264, 1280×720, 2,2 Mo, son AAC) et `splash-poster.jpg` (image affichée avant le début).
- Le son de la vidéo suit l'option « Sons » des réglages ; si le système refuse le son au démarrage automatique, la vidéo démarre muette et le son s'active au premier toucher. La voix de la consigne de sécurité et le carillon sont remplacés par la vidéo.
- Réglages > Vidéo de démarrage : interrupteur pour revenir à l'animation classique. Si la vidéo ne démarre pas en 3 s (fichier absent, format non lu), l'animation classique prend automatiquement le relais. « Revoir » rejoue l'écran de démarrage choisi.
- La vidéo est mise en cache avec l'application pour fonctionner sans réseau.
- Testé en simulation (lecture complète, fermeture automatique, option coupée, fichier absent) ; pas sur la tablette.

## Jeux : graphisme et interface premium

- **Menu des jeux** : tuiles Liquid Glass (dégradé à la couleur du jeu, reflet brillant, icônes plus grandes avec liseré), bandeau « À la une » avec reflet qui passe, bouton Jouer en relief, filtres en puces de verre, record en pastille dorée.
- **Dans les jeux** : barre du jeu corrigée (l'icône et le bouton Menu ne sont plus coupés sur les bords) et en verre ; scores en pastilles de verre lumineuses ; plateau sur fond lumineux.
- **Plateaux** : Morpion, Memory et Pierre-feuille-ciseaux en cases de verre en relief (cases gagnantes et paires qui brillent) ; Puissance 4 avec plateau brillant et jetons rouges/jaunes en relief ; 2048 et Taquin avec tuiles brillantes ; Démineur en cases biseautées ; Simon avec touches lumineuses en relief ; cadre lumineux autour de Snake et du Casse-briques.
- Aucune règle de jeu modifiée (CSS uniquement). Testé en simulation (parties de Morpion, Puissance 4, 2048, Memory, Simon, rendu des 12 jeux) ; pas sur la tablette.

## Pierre-feuille-ciseaux et Qui est-ce ? : plateaux premium

- **Pierre-feuille-ciseaux** : nouvelles illustrations (pierre taillée en facettes, feuille avec coin plié et lignes, ciseaux métalliques à anneaux rouges) ; arène avec deux joueurs (avatar, nom, score en grand), emplacements de choix face à face avec « VS » ; la manche gagnée s'illumine en vert, la perdue s'estompe, l'égalité en doré ; boutons de choix en verre avec légende (Pierre, Feuille, Ciseaux) et choix sélectionné lumineux. Règles et score inchangés.
- **Qui est-ce ?** : plateau en verre, cartes en relief avec le nom sur un bandeau ; un personnage éliminé se retourne en carte « ? » (dos à motif) au lieu de simplement se griser, et se remet face visible en le touchant ; votre personnage porte l'étiquette « ★ Votre personnage » ; questions en pastilles de verre, historique Oui/Non coloré, panneau de droite en verre.
- Testé en simulation (manches, scores, remise à zéro, élimination de personnages) ; pas sur la tablette.

## Puissance 4 réaliste et Memory à thèmes

- **Puissance 4** : jetons rouges et jaunes réalistes (rebord, rainure intérieure, reflet brillant, ombre dans l'alvéole) ; les quatre jetons gagnants clignotent en lumière à la fin de la partie.
- **Memory** : 5 thèmes au choix au-dessus du plateau — Classique, Animaux (chat, chien, renard, panda, lapin, grenouille, lion, cochon), Planètes (Mercure à Neptune, dont Saturne avec ses anneaux), Chiffres (1 à 8) et Lettres (A à H). Le thème se change en cours de partie sans perdre sa progression et est retenu pour la prochaine fois ; en partie à deux tablettes, il suit le choix de l'hôte et un changement est transmis à l'autre tablette.
- Cartes : dos de carte à motif, retournement animé, paires trouvées gardées visibles avec une coche verte (avant : remplacées par une coche).
- Testé en simulation (thèmes, partie, victoire à Puissance 4) ; le changement de thème entre deux tablettes n'a pas pu être essayé.

## Menus des jeux : refonte premium

- **Écran de choix** (adversaire / difficulté) : carte en verre compacte, options en tuiles discrètes avec pastille de sélection, niveaux de difficulté avec petites icônes à barres, gros bouton remplacé par un bouton « Jouer » arrondi avec icône. Tout tient à l'écran sans défilement.
- **Barre de jeu** : le bouton « Menu » est devenu un bouton en verre discret (icône ⋯). Les boutons « Nouvelle partie » / « Mélanger » ont une icône de rotation.
- **Menu pause** : même style (bouton Reprendre arrondi aux couleurs du jeu, tuiles harmonisées).
- **Fonds illustrés** : chaque jeu a sa propre ambiance (couleur du jeu + motifs : grille et croix du Morpion, cartes du Memory, grille de jetons de Puissance 4, tuiles 2048, serpent, briques, etc.), visible derrière l'écran de choix, la partie et le menu pause.
- **Plus de glissement vers le bas en partie** : le défilement et le « tirer pour rafraîchir » sont bloqués pendant la partie ; le titre de la page est masqué (déjà dans la barre du jeu) pour que tout le jeu tienne à l'écran. Seul « Qui est-ce ? » peut encore défiler sur un petit écran (le bouton « Je devine » serait sinon inaccessible).
- Testé en simulation (écran 1280×800, 1180×820, 1024×600) ; le geste tactile réel sur la tablette n'a pas pu être essayé.

## Snake : grand plateau, skins, évolution, mode Néon

- **Plateau plus grand** : 24 × 15 cases (avant 18 × 18), en format large qui occupe tout l'écran de jeu.
- **Jouabilité** : mouvement fluide entre les cases (plus de saccades), glissement du doigt n'importe où sur la carte, plusieurs virages enchaînés dans un même geste, toucher pour démarrer, mémorisation de 3 virages d'avance, pommes dorées ★ (3 points, grandit de 2 cases, disparaissent après 7 s) toutes les 5 pommes.
- **Skins en dégradé à débloquer** (selon le total de pommes mangées, toutes parties confondues) : Classique, Océan (10), Feu (30), Arc-en-ciel animé (60), Plasma (100), Or royal (160), Galaxie (250). Bouton « Skins » au-dessus du plateau.
- **Évolution** : Larve → Serpent (8 points) → Cobra (20) → Dragon (35). Chaque stade grossit le serpent et ajoute langue, cornes puis aura ; barre de progression au-dessus du plateau.
- **Mode Néon** : bouton « Néon » (retenu pour la prochaine fois) — fond noir à grille lumineuse, bords roses, serpent et pommes qui brillent.
- Testé en simulation (clavier, évolution jusqu'à Cobra, skins, néon). Le geste tactile et la fluidité sur la tablette n'ont pas pu être essayés.

## Qui est-ce ? : nouveaux personnages, voix, questions — et jeux centrés

- **Personnages redessinés** : visages avec dégradés de peau et de cheveux, yeux avec iris et reflet, sourcils, nez, joues, lèvres, ombres, cols de chemise, lunettes, chapeaux et boucles d'oreilles plus soignés (mêmes 24 personnages et mêmes caractéristiques, le jeu ne change pas).
- **Voix** (bouton haut-parleur du panneau, activé par défaut) : l'ordinateur lit ses questions à voix haute, annonce « Oui » / « Non » à vos questions, et lit le résultat de la partie. En partie à deux tablettes, la question de l'autre joueur est lue et sa réponse annoncée.
- **Questions à voix haute** (bouton « Parler ») : dites par exemple « a-t-il des lunettes ? », « cheveux blonds », « une femme » ; dites « oui » ou « non » pour répondre à l'ordinateur ; dites « c'est Alice » (ou le prénom en choisissant « Je devine ») pour deviner. La reconnaissance vocale dépend de la tablette : elle fonctionne dans Chrome, mais pas dans l'application Android (le navigateur intégré ne la fournit pas) ; le bouton l'indique alors.
- **Panneau de questions** : questions rangées par catégories (Genre, Cheveux, Visage et accessoires), compteur de suspects restants, grand bandeau Oui/Non pour la dernière réponse, boutons Oui/Non avec icônes.
- **Jeux centrés** : tous les jeux sont maintenant centrés horizontalement et verticalement (la carte de jeu ne dépasse plus à droite).
- Testé en simulation avec une fausse reconnaissance vocale ; ni le micro ni la voix réels de la tablette n'ont pu être essayés.

## Nouveaux jeux : Mots mêlés, Pendu, Uno

- **Mots mêlés** : 6 thèmes (Animaux, Fruits et légumes, Pays, Nature, Cuisine, Transports) et 3 niveaux — Facile (grille 9×9, 6 mots, horizontal/vertical), Moyen (11×11, 8 mots, + diagonale), Difficile (13×13, 10 mots, 8 directions dont à l'envers). Glissez le doigt de la première à la dernière lettre, ou touchez la première puis la dernière. Chronomètre, bouton Indice (+15 s), record de temps par niveau.
- **Pendu** : mêmes thèmes ; Facile (9 erreurs, mots courts), Moyen (7), Difficile (6, mots longs). Clavier AZERTY à l'écran (le clavier physique fonctionne aussi), potence dessinée progressivement, bouton Indice (révèle une lettre, coûte une erreur), série de mots gagnés et record.
- **Uno** : règles classiques à 4 joueurs (vous + Léo, Maya, Sam), 108 cartes : Passer, Inversion, +2, Joker, Joker +4. Touchez une carte surlignée pour la jouer, ou la pioche ; après une pioche jouable, jouez-la ou « Passer ». Dites « UNO ! » (bouton) avant de poser votre avant-dernière carte, sinon +2 cartes. Trois niveaux d'ordinateur. Simplifications : pas d'empilement de +2/+4 et pas de contestation du +4.
- Les trois jeux ont leur icône, leur fond illustré et leurs règles dans le menu pause.
- Testé en simulation : grille de mots mêlés résolue en entier, pendu joué jusqu'à la défaite, manche d'Uno jouée jusqu'au bout par un robot (défaite). La victoire du joueur à Uno et le geste tactile réel n'ont pas pu être essayés.

## Pendu : personnage articulé — Uno : effets de cartes

- **Pendu** : le pendu est maintenant un petit personnage coloré (bonnet vert, pull rayé, bras et jambes à deux articulations coude/genou). Il apparaît morceau par morceau, se balance au bout de sa corde de plus en plus fort, et son visage change : sourire, inquiet, effrayé (bras et jambes qui s'agitent, goutte de sueur), puis yeux en croix et langue quand c'est perdu. Quand vous gagnez, la corde lâche : il retombe sur ses pieds, bras en l'air, avec des étoiles.
- **Uno** : cartes de la main en éventail ; chaque carte jouée ou piochée voyage visiblement (de la main ou du joueur vers la défausse, de la pioche vers la main ou le joueur) avec étincelles ; grandes annonces animées « SAUTE ! », « INVERSION ! », « +2 », « +4 » (l'écran tremble), « JOKER », « UNO ! », « VICTOIRE ! » avec un son propre à chaque carte ; éclair de la couleur choisie, halo de la table à la couleur en cours, anneau tournant autour de la défausse dans le sens du jeu, joueur qui pioche ou subit un +2 qui tremble, reflet brillant sur les cartes jouables, joker aux couleurs arc-en-ciel.
- Testé en simulation (captures de chaque effet pendant une manche complète) ; l'effet réel sur la tablette n'a pas pu être vu.

## Uno : annonce « UNO ! » améliorée et Mots mêlés refondu

**Uno.** Quand il vous reste 2 cartes, le bouton « UNO ! » pulse : appuyez dessus (ou dites « Uno » avec le bouton micro, si disponible) avant de poser l'avant-dernière carte. Si vous arrivez à 1 carte sans l'avoir dit, vous avez 2,6 s pour appuyer sur « UNO ! Vite ! » ; sinon, +2 cartes. L'annonce est affichée (bannière + bulle) et dite à voix haute (bouton haut-parleur pour couper la voix). Les adversaires peuvent oublier de dire UNO (facile 30 %, moyen 15 %, difficile 5 %) : un bouton « Contre-UNO ! » apparaît 2,8 s, et l'adversaire pioche 2 cartes.

**Mots mêlés.** Plateau épuré : lettres sans cases, mots trouvés et sélection en cours entourés d'une capsule colorée, panneau latéral avec chrono, barre de progression, liste des mots en deux colonnes (puce colorée une fois trouvé), boutons Indice / Nouvelle. La grille tient maintenant dans l'écran (plus de défilement ni de bouton caché derrière la barre du lecteur).

## Pendu : plateau épuré

Le potence est toujours visible dans un cadre dédié (le pendu apparaît erreur après erreur), le mot s'affiche en lettres soulignées, les erreurs sont des pastilles rouges, le clavier est plus discret et centré, le fond du jeu est assombri pour ne plus gêner la lecture.

## Radio pilotable depuis la remote iPhone

Nouvelle carte « Radio » dans l'application MG Remote : radio précédente / arrêt / suivante, 16 stations en un toucher (France Inter, franceinfo, France Culture, France Musique, FIP, Mouv', RTL, NRJ, RFM, Skyrock, Europe 1, RMC, Fun Radio, Nostalgie, Chérie FM, Virgin Radio) et un champ « Autre radio (nom) ». La station en écoute est surlignée (retour d'état de la tablette). La commande vise la tablette choisie (1, 2 ou les deux).

La tablette retrouve la station par son nom : liste Radio France intégrée, sinon annuaire radio-browser (Internet requis). Refusée si le contenu est bloqué ou si une vidéo est ouverte.

**Important : mettre à jour le serveur Termux** (bouton « Copier la commande » dans les réglages de synchro, ou `mettre-a-jour.sh`), sinon il répondra « commande inconnue ». Rouvrez aussi la remote (nouvelle version du cache).

## Radio dans l'application iPhone MG Remote (IPA)

Nouvel onglet « Radio » dans l'application native iPhone (IPA) : station en écoute, précédente / arrêt / suivante, 16 stations en un toucher et champ « Autre radio ». La tablette retrouve la station par son nom (commande `radio` ajoutée à `native.js`, retour d'état `radio`). Il faut **recompiler l'IPA** (workflow GitHub « IPA MG Remote », lancé automatiquement par ce changement) ; le code Swift n'a pas pu être compilé ici (pas de macOS), seule la compilation GitHub le validera.
