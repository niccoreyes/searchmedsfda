import org.jetbrains.kotlin.gradle.ExperimentalWasmDsl

plugins { kotlin("multiplatform") version "2.3.21" }

// -Pworker=stock builds against the engine's own unencrypted worker, for comparison only.
val stock = providers.gradleProperty("worker").orNull == "stock"

kotlin {
  @OptIn(ExperimentalWasmDsl::class)
  wasmJs {
    outputModuleName = "host"
    browser { commonWebpackConfig { outputFileName = "host.js" } }
    binaries.executable()
  }
  sourceSets {
    wasmJsMain {
      dependencies {
        implementation("dev.ohs.fhir:fhir-engine:2.0.0-alpha05")
        implementation("dev.ohs.fhir:fhir-model-r4:1.0.0-rc03")
        implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.10.2")
        implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.9.0")
        // The one line that decides what the engine stores with: which module answers to this name.
        implementation(npm("sqlite-wasm-worker", file(if (stock) "stock-worker" else "../ohs-worker")))
      }
    }
  }
}
