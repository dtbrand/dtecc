package `in`.jaihanumantex.dtbrands

import android.content.Context
import android.content.Intent
import android.net.Uri
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel

/**
 * Native Android bridge for DT Brand's & Jai Hanuman Tex.
 * Launches verified server-issued upi://pay intents only.
 * STRICT INVARIANT: Launching a UPI app NEVER proves payment settlement.
 */
class DtNativeBridgePlugin(private val context: Context) : MethodChannel.MethodCallHandler {
    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        when (call.method) {
            "launchUpiIntent" -> {
                val rawUri = call.argument<String>("uri")?.trim().orEmpty()
                if (!rawUri.startsWith("upi://pay")) {
                    result.success(false)
                    return
                }
                try {
                    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(rawUri)).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    if (intent.resolveActivity(context.packageManager) != null) {
                        context.startActivity(intent)
                        result.success(true)
                    } else {
                        result.success(false)
                    }
                } catch (_: Exception) {
                    result.success(false)
                }
            }
            else -> result.notImplemented()
        }
    }
}
