import UIKit
import Capacitor
import WebKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = BothPlsViewController()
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

final class BothPlsViewController: CAPBridgeViewController {
    private let onboardingKey = "bothpls.didCompleteOnboarding"
    private let minimumLaunchDuration: TimeInterval = 1
    private let maximumLaunchDuration: TimeInterval = 4
    private var launchCover: UIViewController?
    private var minimumElapsed = false
    private var webAppReady = false
    private var launchTimersStarted = false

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

    override func viewDidLoad() {
        super.viewDidLoad()
        // iOS controls the system launch screen. Reuse its storyboard for the brief in-app handoff.
        guard let cover = UIStoryboard(name: "LaunchScreen", bundle: .main).instantiateInitialViewController()
        else { return }
        addChild(cover)
        cover.view.frame = view.bounds
        cover.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        cover.view.accessibilityViewIsModal = true
        view.addSubview(cover.view)
        cover.didMove(toParent: self)
        launchCover = cover
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard launchCover != nil, !launchTimersStarted else { return }
        launchTimersStarted = true
        DispatchQueue.main.asyncAfter(deadline: .now() + minimumLaunchDuration) { [weak self] in
            guard let self else { return }
            self.minimumElapsed = true
            if self.webAppReady { self.removeLaunchCover() }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + maximumLaunchDuration) { [weak self] in
            self?.removeLaunchCover()
        }
    }

    func finishLaunch() {
        webAppReady = true
        if minimumElapsed { removeLaunchCover() }
    }

    func completeOnboarding() {
        UserDefaults.standard.set(true, forKey: onboardingKey)
    }

    private func removeLaunchCover() {
        guard let cover = launchCover else { return }
        launchCover = nil
        cover.willMove(toParent: nil)
        cover.view.removeFromSuperview()
        cover.removeFromParent()
    }
}
