package fr.mgdiv

import android.app.admin.DeviceAdminReceiver

/** Administrateur d'appareil, limité à une seule règle : verrouiller l'écran (« éteindre » depuis MG Remote). */
class AdminReceiver : DeviceAdminReceiver()
