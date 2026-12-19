# Serveur de synchronisation intégré à l'APK (sans Termux)

Le serveur WebSocket est dans l'APK (`SyncWebSocketServer.kt`, hébergé par `SyncService.kt`, port **8080**, toutes interfaces).
Il démarre avec l'application. Une notification discrète indique `Serveur actif : IP:8080`.

> **État de validation** : écrit sans pouvoir compiler ni exécuter sur Android (pas de SDK ni d'accès à Maven dans l'environnement de rédaction).
> La compilation est vérifiée par GitHub Actions (`apk.yml`). Le comportement réseau doit être testé sur les vraies tablettes.

## Branchement

| Appareil | Connexion |
|---|---|
| Tablette 1 (héberge le serveur) | pas de WebSocket : pont natif `window.onMGCommand(json)` (reçoit) et `MGNative.broadcast(json)` (envoie) |
| Tablette 2 | `ws://IP_TABLETTE_1:8080`, rôle `tablet2` |
| iPhone | `ws://IP_TABLETTE_1:8080`, rôle `remote` |

IP et code : `JSON.parse(MGNative.serverInfo())` → `{running, port, ip, ips, url, code, requireCode, clients, error}`.

## Protocole (JSON texte)

```
→ {"type":"hello","role":"remote|tablet1|tablet2","name":"iPhone","code":"123456"}      premier message, 5 s max
← {"type":"welcome","id":"c3","role":"remote","clients":[…],"state":{…}|null,"playback":{…}|null,"serverTime":…}
← {"type":"presence","clients":[{"id","role","name","addr","local"}]}                  à chaque arrivée/départ
→ {"type":"playback","action":"play|pause|seek","positionMs":93000,"to":"all","id":"m1"}
← {"type":"ack","ref":"m1","delivered":2}                                              si le message a un "id"
→ {"type":"alert","kind":"seatbelt"}   {"type":"alert","kind":"announce","text":"Pause dans 10 min"}
→ {"type":"permission","grant":true}
→ {"type":"state", …}                  mémorisé, renvoyé dans "welcome" aux nouveaux arrivants
→ {"type":"ping"}  ← {"type":"pong"}
```

Les messages relayés reçoivent `"from"` (rôle de l'expéditeur) et `"ts"` (ms, horloge de la tablette 1).
`"to"` (facultatif) : `all` (défaut), `tablet1`, `tablet2`, `tablets`, `remote`, `host`. `host` et `tablet1` atteignent la WebView de la tablette 1.

Codes de fermeture : `4001` pas de hello, `4002` rôle inconnu, `4003` code faux, `4004` 4 télécommandes max, `4029` trop d'essais, `4000` remplacé par une nouvelle connexion du même rôle, `1009` message > 64 Ko.

## Sécurité (à ne pas retirer sans y penser)

* Le port 8080 est **en clair** (`ws://`) : n'utilisez que le Wi-Fi de la voiture / le point d'accès de la tablette. Ne jamais l'ouvrir vers Internet.
* Un **code à 6 chiffres** est exigé de tout appareil du réseau (sans lui, une page web ouverte sur n'importe quel téléphone du même Wi-Fi pourrait piloter la tablette). La WebView de la tablette 1 en est dispensée (boucle locale). 5 erreurs = blocage 1 minute. `MGNative.regenerateCode()` en génère un nouveau, `MGNative.setRequireCode(false)` supprime l'exigence (déconseillé).
* Trames limitées à 64 Ko, une connexion sans `hello` est fermée après 5 s.
* Pour autoriser `ws://` depuis la page https, la WebView est passée en `MIXED_CONTENT_ALWAYS_ALLOW` (les liens externes restent ouverts hors de l'application).

## iPhone (Swift) — connexion minimale

Info.plist : `NSLocalNetworkUsageDescription` (texte au choix) et `NSAppTransportSecurity → NSAllowsLocalNetworking = YES` (autorise `ws://` vers une IP locale).

```swift
let task = URLSession.shared.webSocketTask(with: URL(string: "ws://192.168.43.1:8080")!)
task.resume()
func send(_ obj: [String: Any]) {
    let data = try! JSONSerialization.data(withJSONObject: obj)
    task.send(.string(String(data: data, encoding: .utf8)!)) { _ in }
}
func listen() { task.receive { r in if case .success(.string(let s)) = r { print(s) }; listen() } }
send(["type": "hello", "role": "remote", "name": "iPhone", "code": "123456"])
listen()
send(["type": "playback", "action": "seek", "positionMs": 93000, "id": "m1"])
```

Test rapide depuis un ordinateur du même réseau : `npx wscat -c ws://IP:8080` puis coller le `hello`.

## Plus de Termux

Termux n'est plus utilisé par l'APK : la permission `RUN_COMMAND`, le lancement de scripts et les méthodes `termux*` / `startServer()` du pont ont été supprimés (pont v4). Vous pouvez désinstaller Termux.

* Si un ancien serveur Node tourne encore sur 8080, le serveur intégré ne peut pas démarrer : le journal indique « Impossible d'ouvrir le port 8080 » et `serverInfo().error` le signale. Redémarrez la tablette ou arrêtez Termux.
* **Protocole différent** : l'ancienne synchronisation QR de l'application (serveur Node, appairage entre tablettes) n'est pas utilisée dans l'APK ; la carte Synchronisation affiche à la place l'adresse et le code pour MG Remote.

## Points à vérifier sur les tablettes

1. Notification « Serveur actif » après lancement ; `MGNative.serverInfo().running === true`.
2. Connexion d'un client avec le bon code, puis avec un faux code (refus 4003).
3. Tablette 2 : `new WebSocket("ws://IP:8080")` depuis la WebView https accepté (sinon : voir `MIXED_CONTENT_ALWAYS_ALLOW`).
4. Écran éteint 10 minutes puis commande : le service est-il toujours joignable ? (économie d'énergie : désactiver l'optimisation de batterie pour MG).
5. Retour de l'application depuis les applications récentes, puis `playback/pause`.

## Ajout de liens depuis la remote (build 68)

`{"type":"library","action":"addLinks","urls":["https://…"],"reqId":"a1","to":"tablet1"}` (20 liens max, http/https) → la tablette répond `{"type":"library","action":"addProgress","reqId","text"}` pendant l'analyse puis `{"type":"library","action":"added","reqId","ok","n","dup","total","titles":[…],"bad":[…],"check","error"}`. Refusé si le contenu est bloqué (`REMLOCK`) ou si un ajout est déjà en cours.

## Commandes ajoutées (build 75)
- `{"type":"playback","action":"fullscreen"}` : bascule le plein écran du lecteur (TV ou vidéo).
- `{"type":"playback","action":"next"|"prev"}` : si une chaîne TV est en cours, change de chaîne (zapping) ; sinon piste suivante/précédente.
- `{"type":"profile","action":"kids","reqId":"k1","to":"tablet1"}` : bascule la tablette sur le profil enfant. `{"action":"adult","pin":"1234"}` : retour au profil adulte, le code est vérifié par la tablette (5 erreurs = blocage 60 s). Réponse `{"type":"profile","action":"result","ok":true|false,"error":"…","kids":bool}`.
- Le message `state` contient en plus `kids` (profil enfant), `tv` (chaîne en cours) et `fs` (plein écran TV).
- Les éléments `library` de la catégorie `films` portent `g` (genre) quand il est connu.
- `{"type":"playback","action":"skip","deltaMs":10000}` : avance (positif) ou recule (négatif) par rapport à la position réelle de la tablette. Suivant / précédent sur un film : film suivant / précédent de la liste (build 76).
