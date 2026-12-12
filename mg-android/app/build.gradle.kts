plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "fr.mgdiv"
    compileSdk = 34

    defaultConfig {
        applicationId = "fr.mgdiv.divertissement"
        minSdk = 24
        targetSdk = 30   // Android 11
        versionCode = 3
        versionName = "1.2"

        // >>> ADRESSE DE L'APPLICATION WEB <<<
        // Par défaut : l'application hébergée sur GitHub Pages (mise à jour automatique).
        // Pour la servir depuis la tablette : https://192.168.43.1:8443/
        buildConfigField("String", "START_URL", "\"https://lahbib-colab.github.io/MG_M/\"")

        // true  : le serveur WebSocket intégré (SyncService, port 8080) démarre avec l'application, sans Termux.
        // false : comportement précédent (serveur Node.js lancé dans Termux).
        buildConfigField("boolean", "NATIVE_SYNC", "true")
    }

    buildTypes {
        release { isMinifyEnabled = false }
    }
    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    packaging {
        // Évite les conflits de fichiers de licence entre bibliothèques (Java-WebSocket, AndroidX…).
        resources.excludes += setOf("/META-INF/{AL2.0,LGPL2.1}", "META-INF/DEPENDENCIES", "META-INF/LICENSE*", "META-INF/NOTICE*")
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.1")
    // Serveur WebSocket intégré (Java pur, ~150 Ko, sans dépendance native). Disponible sur Maven Central.
    implementation("org.java-websocket:Java-WebSocket:1.5.7")
}
