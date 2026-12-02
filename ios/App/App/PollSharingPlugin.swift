import Capacitor
import Photos
import UIKit

@objc(PollSharingPlugin)
final class PollSharingPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "PollSharingPlugin"
    let jsName = "PollSharing"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "detectLink", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readLink", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "copyLink", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveTicket", returnType: CAPPluginReturnPromise)
    ]
    private var copiedRevision: Int?

    override func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(sceneDidActivate(_:)),
                                               name: UIScene.didActivateNotification, object: nil)
    }

    @objc private func sceneDidActivate(_ notification: Notification) {
        notifyListeners("foreground", data: nil)
    }

    @objc func detectLink(_ call: CAPPluginCall) {
        Task { @MainActor in
            let board = UIPasteboard.general
            let revision = board.changeCount
            guard revision != self.copiedRevision else {
                call.resolve(["hasLink": false, "revision": revision])
                return
            }
            // The pattern API reveals only whether there is a URL, not its contents.
            let pattern = \UIPasteboard.DetectedValues.probableWebURL
            let detected = (try? await board.detectedPatterns(for: [pattern]))?.contains(pattern) ?? false
            call.resolve(["hasLink": revision == board.changeCount && (detected || board.hasURLs),
                          "revision": revision])
        }
    }

    @objc func readLink(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let board = UIPasteboard.general
            let revision = board.changeCount
            guard call.getInt("revision") == revision else {
                call.resolve(["changed": true])
                return
            }

            func read() {
                guard revision == board.changeCount else {
                    call.resolve(["changed": true])
                    return
                }
                let value = board.hasURLs ? board.url?.absoluteString : board.string
                guard revision == board.changeCount else {
                    call.resolve(["changed": true])
                    return
                }
                call.resolve(value.map { ["value": $0] } ?? [:])
            }

            // iOS 16 and later manage paste permission when the app reads the value.
            if #available(iOS 16.0, *) {
                read()
                return
            }
            guard let presenter = self.bridge?.viewController,
                  presenter.viewIfLoaded?.window != nil, presenter.presentedViewController == nil,
                  let message = call.getString("message"),
                  let openLabel = call.getString("openLabel"),
                  let cancelLabel = call.getString("cancelLabel") else {
                call.resolve()
                return
            }
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: cancelLabel, style: .cancel) { _ in call.resolve() })
            alert.addAction(UIAlertAction(title: openLabel, style: .default) { _ in read() })
            presenter.present(alert, animated: true)
        }
    }

    @objc func saveTicket(_ call: CAPPluginCall) {
        guard let png = call.getString("png"), let data = Data(base64Encoded: png),
              UIImage(data: data) != nil else {
            call.reject("No valid ticket image")
            return
        }

        Task { @MainActor in
            let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
            guard status == .authorized || status == .limited else {
                call.resolve(["status": "denied"])
                return
            }

            do {
                try await PHPhotoLibrary.shared().performChanges {
                    PHAssetCreationRequest.forAsset().addResource(with: .photo, data: data, options: nil)
                }
                call.resolve(["status": "saved"])
            } catch {
                call.reject("Could not save ticket to Photos")
            }
        }
    }

    @objc func copyLink(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let link = call.getString("url"), let url = URL(string: link),
                  url.scheme == "https", url.host != nil, url.user == nil, url.password == nil else {
                call.reject("No valid poll link")
                return
            }
            let board = UIPasteboard.general
            board.url = url
            self.copiedRevision = board.changeCount
            call.resolve()
        }
    }
}
