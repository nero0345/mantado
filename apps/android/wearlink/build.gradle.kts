// Messages between the phone app and the Wear OS app (D-080). Plain Kotlin, used by :app and :wear.
plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.serialization)
}

android {
    namespace = "org.familytasks.wearlink"
    compileSdk = 37
    // Compose from BOM 2026.12 needs the API 37.1 stubs.
    compileSdkMinor = 1

    defaultConfig {
        minSdk = 29
    }

    // Translations shared with web and server (D-115), read as a Java resource.
    sourceSets.getByName("main").resources.srcDir(rootProject.file("../../packages/shared/i18n"))

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    api(libs.kotlinx.serialization.json)

    testImplementation(libs.junit)
}
