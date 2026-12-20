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
        versionCode = 11
        versionName = "1.9.1"

        // >>> ADRESSE DE L'APPLICATION WEB <<<
        // Par défaut : l'application hébergée sur GitHub Pages (mise à jour automatique).
        // Pour la servir depuis la tablette : https://192.168.43.1:8443/
        buildConfigField("String", "START_URL", "\"https://lahbib-colab.github.io/MG_M/\"")
    }

    // Clé de signature FIXE, fournie par la CI via les secrets GitHub (MG_KEYSTORE_PATH, MG_KEY_PASSWORD).
    // Sans elle, chaque compilation a une signature différente et Android refuse la mise à jour
    // par-dessus l'ancienne version (il faudrait désinstaller = perdre le contenu).
    val ksPath = System.getenv("MG_KEYSTORE_PATH")
    val ksPass = System.getenv("MG_KEY_PASSWORD")
    val fixedKey = !ksPath.isNullOrBlank() && !ksPass.isNullOrBlank() && file(ksPath).exists()
    if (fixedKey) {
        signingConfigs {
            create("mg") {
                storeFile = file(ksPath!!)
                storePassword = ksPass
                keyAlias = "mg"
                keyPassword = ksPass
            }
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            // Sans clé fournie : signature debug automatique (installable, mais non fixe).
            signingConfig = if (fixedKey) signingConfigs.getByName("mg") else signingConfigs.getByName("debug")
        }
    }
    buildFeatures { buildConfig = true }
    // targetSdk 30 volontaire (Android 11) : la vérification Play Store ne doit pas bloquer la compilation.
    lint { checkReleaseBuilds = false; abortOnError = false }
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
