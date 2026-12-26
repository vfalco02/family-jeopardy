plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val boardUrl: String =
    (project.findProperty("BOARD_URL") as String?)
        ?: "https://family-jeopardy-production-791423a3.up.railway.app/board"

android {
    namespace = "com.familyjeopardy.tv"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.familyjeopardy.tv"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
        buildConfigField("String", "DEFAULT_BOARD_URL", "\"$boardUrl\"")
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}
