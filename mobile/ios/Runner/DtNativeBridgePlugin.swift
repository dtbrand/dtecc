import Flutter
import UIKit

/// Native iOS bridge for DT Brand's & Jai Hanuman Tex.
/// Launches verified server-issued upi://pay links only.
/// STRICT INVARIANT: Returning from a UPI app NEVER proves payment settlement.
final class DtNativeBridgePlugin: NSObject, FlutterPlugin {
    static func register(with registrar: FlutterPluginRegistrar) {
        let channel = FlutterMethodChannel(
            name: "com.jaihanumantex.dtbrands/native",
            binaryMessenger: registrar.messenger()
        )
        registrar.addMethodCallDelegate(DtNativeBridgePlugin(), channel: channel)
    }

    func handle(_ call: FlutterMethodCall, result: @escaping FlutterResult) {
        guard call.method == "launchUpiIntent",
              let args = call.arguments as? [String: Any],
              let raw = args["uri"] as? String,
              raw.hasPrefix("upi://pay"),
              let url = URL(string: raw) else {
            result(call.method == "launchUpiIntent" ? false : FlutterMethodNotImplemented)
            return
        }
        DispatchQueue.main.async {
            if UIApplication.shared.canOpenURL(url) {
                UIApplication.shared.open(url, options: [:]) { ok in
                    result(ok)
                }
            } else {
                result(false)
            }
        }
    }
}
