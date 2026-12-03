from pathlib import Path

path = Path("ios/App/App/SceneDelegate.swift")
source = path.read_text()
needle = "        window?.rootViewController = BothPlsViewController()"
if source.count(needle) != 1:
    raise RuntimeError("Could not locate the original SceneDelegate root")
source = source.replace(needle, """        if ProcessInfo.processInfo.environment["BOTHPLS_LAUNCH_EVIDENCE"] == "1" {
            window?.rootViewController = LaunchEvidenceViewController()
            window?.makeKeyAndVisible()
            return
        }
        window?.rootViewController = BothPlsViewController()""")
source += """
private final class LaunchEvidenceViewController: UIViewController {
    override var prefersStatusBarHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        let launch = UIStoryboard(name: "LaunchScreen", bundle: .main).instantiateInitialViewController()!
        addChild(launch)
        launch.view.frame = view.bounds
        launch.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(launch.view)
        launch.didMove(toParent: self)

        let slogan = launch.view.subviews.compactMap { ($0 as? UILabel)?.text }.first ?? ""
        let evidence = ["bundleLanguage": Bundle.main.preferredLocalizations.first ?? "", "slogan": slogan]
        if let data = try? JSONSerialization.data(withJSONObject: evidence),
           let directory = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first {
            try? data.write(to: directory.appendingPathComponent("launch-evidence.json"))
        }
    }
}
"""
path.write_text(source)
