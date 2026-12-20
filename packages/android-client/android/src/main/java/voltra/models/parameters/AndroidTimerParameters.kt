//
//  AndroidTimerParameters.kt
//
//  AUTO-GENERATED from data/components.json
//  DO NOT EDIT MANUALLY - Changes will be overwritten
//  Schema version: 1.0.0

package voltra.models.parameters

import kotlinx.serialization.Serializable

/**
 * Parameters for AndroidTimer component
 * Android countdown or stopwatch text, ticked by the launcher through a framework Chronometer
 */
@Serializable
data class AndroidTimerParameters(
    /** End time in milliseconds since epoch */
    val endAtMs: Double? = null,
    /** Start time in milliseconds since epoch */
    val startAtMs: Double? = null,
    /** Duration in milliseconds, from startAtMs (or now) when endAtMs is not set */
    val durationMs: Double? = null,
    /** Count direction */
    val direction: String? = null,
    /** Text color */
    val color: String? = null,
    /** Font size */
    val fontSize: Double? = null,
)
