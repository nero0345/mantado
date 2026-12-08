import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
}

// Release signing: keystore.properties next to this file (not in git, see keystore.properties.example).
val keystoreFile = rootProject.file("keystore.properties")
val keystore = Properties().apply { if (keystoreFile.exists()) keystoreFile.inputStream().use { load(it) } }

// A release from a tag (release.yml) passes -PmantadoVersion=1.2.3 (D-134): phone and watch then carry the
// tag's version, and the version code follows from it, so every release is newer than the one before.
// Without the property (local builds) the values in defaultConfig below apply.
val releaseVersion: String? = providers.gradleProperty("mantadoVersion").orNull
fun releaseCode(version: String, offset: Int): Int {
    val parts = Regex("""^(\d{1,3})\.(\d{1,3})\.(\d{1,3})$""").matchEntire(version)?.destructured
        ?: error("mantadoVersion must look like 1.2.3, not $version")
    val (major, minor, patch) = parts.toList().map(String::toInt)
    // 1.2.3 -> 10020030 for the phone, 10020031 for the watch (distinct codes, as the Play Store wants them).
    return ((major * 1000 + minor) * 1000 + patch) * 10 + offset
}

android {
    namespace = "org.familytasks.app"
    compileSdk = 37
    // Compose from BOM 2026.12 needs the API 37.1 stubs.
    compileSdkMinor = 1

    defaultConfig {
        // Renamed from org.familytasks.app (D-132): a new app on the devices, the old one has to go.
        applicationId = "org.mantado.app"
        minSdk = 29
        targetSdk = 37
        versionCode = releaseVersion?.let { releaseCode(it, 0) } ?: 20
        versionName = releaseVersion ?: "0.9.6"
    }

    signingConfigs {
        if (keystoreFile.exists()) {
            create("release") {
                storeFile = rootProject.file(keystore.getProperty("storeFile"))
                storePassword = keystore.getProperty("storePassword")
                keyAlias = keystore.getProperty("keyAlias")
                keyPassword = keystore.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfigs.findByName("release")?.let { signingConfig = it }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures { compose = true }

    // The manta of the easter egg (D-117), shared with the web client, read as a Java resource.
    sourceSets.getByName("main").resources.srcDir(rootProject.file("../../packages/shared/manta"))
    // The colour schemes (D-118), likewise.
    sourceSets.getByName("main").resources.srcDir(rootProject.file("../../packages/shared/themes"))
    // In-app help (D-139), shared with the web client.
    sourceSets.getByName("main").resources.srcDir(rootProject.file("../../packages/shared/help"))
    // Shopping departments (D-157), shared with the web client.
    sourceSets.getByName("main").resources.srcDir(rootProject.file("../../packages/shared/shopping"))

    testOptions {
        unitTests.isIncludeAndroidResources = true
        unitTests.all {
            // Shared test cases with the TypeScript code (packages/shared/fixtures).
            it.systemProperty("fixtures.dir", rootProject.file("../../packages/shared/fixtures").absolutePath)
            for (name in listOf("MANTADO_TEST_SERVER", "MANTADO_TEST_ADMIN_PASSWORD")) System.getenv(name)?.let { v -> it.environment(name, v) }
        }
    }
}

ksp {
    arg("room.schemaLocation", "$projectDir/schemas")
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.ui.tooling.preview)
    implementation(libs.compose.material3)
    implementation(libs.compose.material.icons)
    implementation(libs.lifecycle.runtime.compose)
    implementation(libs.lifecycle.viewmodel.compose)
    implementation(libs.lifecycle.process)
    implementation(libs.navigation.compose)
    implementation(libs.room.runtime)
    implementation(libs.room.ktx)
    ksp(libs.room.compiler)
    implementation(libs.work.runtime)
    // Home screen widget "Heute" (D-122).
    implementation(libs.glance.appwidget)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.okhttp)
    implementation(project(":wearlink"))
    implementation(libs.play.services.wearable)
    implementation(libs.fragment)
    implementation(libs.kotlinx.coroutines.play.services)
    debugImplementation(libs.compose.ui.tooling)

    testImplementation(libs.junit)
    testImplementation(libs.robolectric)
    testImplementation(libs.androidx.test.core)
    testImplementation(libs.room.testing)
    testImplementation(libs.work.testing)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.okhttp.mockwebserver)
}
