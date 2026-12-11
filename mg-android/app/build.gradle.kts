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
        versionCode = 2
        versionName = "1.1"

        // >>> ADRESSE DE L'APPLICATION WEB <<<
        // Par défaut : l'application hébergée sur GitHub Pages (mise à jour automatique).
        // Pour la servir depuis la tablette : https://192.168.43.1:8443/
        buildConfigField("String", "START_URL", "\"https://lahbib-colab.github.io/MG_M/\"")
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
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.1")
}
