// Mantado for Android (technical name family-tasks). Phase 3, see docs/ENTSCHEIDUNGEN.md D-059 ff.
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "family-tasks-android"
include(":app")
// Wear OS app (Phase 5) and the message format it shares with the phone app.
include(":wear")
include(":wearlink")
