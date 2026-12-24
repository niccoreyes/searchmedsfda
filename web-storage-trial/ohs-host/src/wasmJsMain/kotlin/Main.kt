@file:OptIn(ExperimentalWasmJsInterop::class, kotlin.js.ExperimentalJsExport::class)

import dev.ohs.fhir.engine.FhirEngineConfiguration
import dev.ohs.fhir.engine.FhirEngineProvider
import dev.ohs.fhir.engine.delete
import dev.ohs.fhir.engine.get
import dev.ohs.fhir.engine.search.StringClientParam
import dev.ohs.fhir.engine.search.count
import dev.ohs.fhir.engine.search.search
import dev.ohs.fhir.model.r4.Patient
import dev.ohs.fhir.model.r4.Resource
import kotlin.js.Promise
import kotlinx.coroutines.DelicateCoroutinesApi
import kotlinx.coroutines.GlobalScope
import kotlinx.coroutines.promise
import kotlinx.serialization.json.Json

// A thin page API over the real engine, so browser tests can drive it. Encryption is not visible here:
// the engine believes it runs unencrypted, and the worker encrypts underneath it.

private val json = Json {
  explicitNulls = false
  encodeDefaults = false
}
private val engine by lazy {
  FhirEngineProvider.init(FhirEngineConfiguration())
  FhirEngineProvider.getInstance()
}

@OptIn(DelicateCoroutinesApi::class)
private fun call(block: suspend () -> String): Promise<JsAny?> =
  GlobalScope.promise {
    // A Kotlin exception reaches the page as an opaque object, so send its text instead.
    (try { block() } catch (e: Throwable) { "!${e::class.simpleName}: ${e.message}" }).toJsString()
  }

/** [ndjson]: one Patient per line, all created in one call. */
@JsExport
fun createPatients(ndjson: String): Promise<JsAny?> = call {
  val patients = ndjson.lines().map { json.decodeFromString<Resource>(it) as Patient }
  engine.create(*patients.toTypedArray()).size.toString()
}

@JsExport
fun getPatient(id: String): Promise<JsAny?> = call { json.encodeToString<Resource>(engine.get<Patient>(id)) }

@JsExport
fun updatePatient(patient: String): Promise<JsAny?> = call {
  engine.update(json.decodeFromString<Resource>(patient) as Patient)
  "ok"
}

@JsExport
fun deletePatient(id: String): Promise<JsAny?> = call {
  engine.delete<Patient>(id)
  "ok"
}

/** Ids of patients whose [param], such as `name` or `family`, starts with [text]. */
@JsExport
fun searchPatients(param: String, text: String): Promise<JsAny?> = call {
  engine
    .search<Patient> { filter(StringClientParam(param), { value = text }) }
    .joinToString(",") { it.resource.id.orEmpty() }
}

@JsExport fun countPatients(): Promise<JsAny?> = call { engine.count<Patient> {}.toString() }

fun main() {}
