import UIKit
import Capacitor
import WebKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = LaunchViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

private final class LaunchViewController: UIViewController {
    private let app = BothPlsViewController()
    private var launchCover: UIViewController?
    private var dismissalScheduled = false

    override func viewDidLoad() {
        super.viewDidLoad()
        addFullscreenChild(app)

        // Keep the launch artwork above the entire Capacitor view while the WebView loads.
        guard let cover = UIStoryboard(name: "LaunchScreen", bundle: .main).instantiateInitialViewController()
        else { return }
        cover.view.accessibilityViewIsModal = true
        app.view.accessibilityElementsHidden = true
        addFullscreenChild(cover)
        launchCover = cover
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard let cover = launchCover, !dismissalScheduled else { return }
        dismissalScheduled = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self, weak cover] in
            guard let self, let cover else { return }
            cover.willMove(toParent: nil)
            cover.view.removeFromSuperview()
            cover.removeFromParent()
            self.launchCover = nil
            self.app.view.accessibilityElementsHidden = false
        }
    }

    private func addFullscreenChild(_ controller: UIViewController) {
        addChild(controller)
        controller.view.frame = view.bounds
        controller.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(controller.view)
        controller.didMove(toParent: self)
    }
}

final class BothPlsViewController: CAPBridgeViewController {
    private let onboardingKey = "bothpls.didCompleteOnboarding"

    override func capacitorDidLoad() {
        let localization = Bundle.main.preferredLocalizations.first ?? "en"
        let needsOnboarding = !UserDefaults.standard.bool(forKey: onboardingKey)
        if let data = try? JSONEncoder().encode(localization),
           let literal = String(data: data, encoding: .utf8) {
            let script = WKUserScript(
                source: """
                window.bothPlsBundleLocalization = \(literal);
                window.bothPlsNeedsOnboarding = \(needsOnboarding);
                """,
                injectionTime: .atDocumentStart, forMainFrameOnly: true
            )
            webView?.configuration.userContentController.addUserScript(script)
        }

        bridge?.registerPluginInstance(AppleSignInPlugin())
        bridge?.registerPluginInstance(PollSharingPlugin())
        bridge?.registerPluginInstance(AppUtilitiesPlugin())
    }

    func completeOnboarding() {
        UserDefaults.standard.set(true, forKey: onboardingKey)
    }
}
