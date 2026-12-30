import java.util.Properties

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// ----------------------------------------------------------------------------------------------------------------
// Release signing
//
// The production (upload) key is never part of this repository:
//   - the keystore file lives outside the repository (see android/key.properties.example);
//   - its location and passwords are read from android/key.properties, which is git-ignored
//     (android/.gitignore: key.properties, **/*.jks, **/*.keystore) and never committed.
// Nothing secret is written in this file, and no value read from key.properties is ever printed.
//
// A release build (flutter build apk / appbundle, assembleRelease, bundleRelease, ...) fails here with a clear
// message when the key is missing or incomplete. It is never signed with the debug key instead.
// Debug and profile builds are unaffected and keep the standard debug key.
// ----------------------------------------------------------------------------------------------------------------
val releaseKeyPropertiesFile: File = rootProject.file("key.properties")
val releaseKeyProperties = Properties().apply {
    if (releaseKeyPropertiesFile.isFile) releaseKeyPropertiesFile.inputStream().use { load(it) }
}

fun releaseKeyValue(name: String): String? = releaseKeyProperties.getProperty(name)?.trim()?.takeIf { it.isNotEmpty() }

/** What is missing for release signing; names and reasons only, never a secret value. */
val releaseSigningProblems: List<String> = buildList {
    if (!releaseKeyPropertiesFile.isFile) {
        add("android/key.properties was not found (copy android/key.properties.example and fill it in)")
        return@buildList
    }
    for (name in listOf("storeFile", "storePassword", "keyAlias", "keyPassword")) {
        if (releaseKeyValue(name) == null) add("'$name' is missing or empty in android/key.properties")
    }
    val storeFile = releaseKeyValue("storeFile")?.let { rootProject.file(it) }
    if (storeFile != null && !storeFile.isFile) add("the keystore named by 'storeFile' does not exist")
    val debugKeystore = File(System.getProperty("user.home"), ".android/debug.keystore")
    if (storeFile != null && storeFile.isFile && debugKeystore.isFile &&
        storeFile.canonicalFile == debugKeystore.canonicalFile
    ) {
        add("'storeFile' points at the Android debug keystore, which must never sign a release")
    }
    if (releaseKeyValue("keyAlias").equals("androiddebugkey", ignoreCase = true)) {
        add("'keyAlias' is the debug key alias (androiddebugkey), which must never sign a release")
    }
}
val hasReleaseSigning: Boolean = releaseSigningProblems.isEmpty()

val releaseBuildRequested: Boolean = gradle.startParameter.taskNames.any { task ->
    val name = task.substringAfterLast(':')
    name.contains("release", ignoreCase = true) || name in setOf("assemble", "build", "bundle")
}
if (releaseBuildRequested && !hasReleaseSigning) {
    throw GradleException(
        "FINLEDIQ release signing is not configured, so no release APK/AAB is built " +
            "(it is never signed with the debug key):\n  - " + releaseSigningProblems.joinToString("\n  - ") +
            "\nSee android/key.properties.example."
    )
}

android {
    namespace = "tj.finlediq.finlediq_mobile"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        // TODO: Specify your own unique Application ID (https://developer.android.com/studio/build/application-id.html).
        applicationId = "tj.finlediq.finlediq_mobile"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        // Created only when android/key.properties is complete (see "Release signing" above).
        if (hasReleaseSigning) {
            create("release") {
                storeFile = rootProject.file(releaseKeyValue("storeFile")!!)
                storePassword = releaseKeyValue("storePassword")
                keyAlias = releaseKeyValue("keyAlias")
                keyPassword = releaseKeyValue("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            // The dedicated production key only. Without it the release build stops above; there is no debug-key
            // fallback. R8 minification and resource shrinking for release are applied by the Flutter Gradle plugin
            // (flutter_proguard_rules.pro), unchanged.
            signingConfig = if (hasReleaseSigning) signingConfigs.getByName("release") else null
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
