import Capacitor
import UIKit
import UserNotifications

@objc(AppUtilitiesPlugin)
final class AppUtilitiesPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "AppUtilitiesPlugin"
    let jsName = "AppUtilities"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "updateNotifications", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getVersion", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finishLaunch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "completeOnboarding", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pickDeadline", returnType: CAPPluginReturnPromise)
    ]

    @objc func finishLaunch(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            (self.bridge?.viewController as? BothPlsViewController)?.finishLaunch()
            call.resolve()
        }
    }

    @objc func completeOnboarding(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            (self.bridge?.viewController as? BothPlsViewController)?.completeOnboarding()
            call.resolve()
        }
    }

    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else {
                call.reject("App settings are unavailable")
                return
            }
            UIApplication.shared.open(url, options: [:]) { opened in
                if opened { call.resolve() } else { call.reject("Could not open app settings") }
            }
        }
    }

    @objc func updateNotifications(_ call: CAPPluginCall) {
        guard let enabled = call.getBool("enabled") else {
            call.reject("Notification preference is missing")
            return
        }

        let center = UNUserNotificationCenter.current()
        guard enabled else {
            center.removeAllPendingNotificationRequests()
            call.resolve()
            return
        }

        center.requestAuthorization(options: [.alert, .sound, .badge]) { authorized, error in
            if error != nil {
                call.reject("Could not request notification authorization")
                return
            }
            call.resolve(["authorized": authorized])
        }
    }

    @objc func getVersion(_ call: CAPPluginCall) {
        guard let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String,
              let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String else {
            call.reject("App version is unavailable")
            return
        }
        call.resolve(["version": version, "build": build])
    }

    @objc func pickDeadline(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let presenter = self.bridge?.viewController,
                  presenter.viewIfLoaded?.window != nil, presenter.presentedViewController == nil else {
                call.reject("Deadline picker is unavailable")
                return
            }
            let picker = DeadlinePickerViewController(call: call)
            let navigation = UINavigationController(rootViewController: picker)
            navigation.isModalInPresentation = true
            presenter.present(navigation, animated: true)
        }
    }
}

private final class DeadlinePickerViewController: UIViewController {
    private let call: CAPPluginCall
    private let calendar = Calendar.current
    private let datePicker = UIDatePicker()
    private let timePicker = UIDatePicker()

    init(call: CAPPluginCall) {
        self.call = call
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { return nil }

    override func viewDidLoad() {
        super.viewDidLoad()
        title = call.getString("title")
        view.backgroundColor = .systemBackground
        navigationItem.leftBarButtonItem = UIBarButtonItem(title: call.getString("cancelLabel"),
            style: .plain, target: self, action: #selector(cancel))
        navigationItem.rightBarButtonItem = UIBarButtonItem(title: call.getString("doneLabel"),
            style: .done, target: self, action: #selector(confirm))

        let now = Date()
        let suggested = now.addingTimeInterval(3600)
        let initial = call.getDouble("value").map { Date(timeIntervalSince1970: $0 / 1000) } ?? suggested
        let selected = initial > now ? initial : suggested
        let locale = Locale(identifier: call.getString("locale") ?? Locale.current.identifier)

        datePicker.locale = locale
        datePicker.calendar = calendar
        datePicker.datePickerMode = .date
        datePicker.preferredDatePickerStyle = .inline
        datePicker.minimumDate = calendar.startOfDay(for: now)
        datePicker.date = selected
        datePicker.accessibilityLabel = call.getString("dateLabel")

        timePicker.locale = locale
        timePicker.calendar = calendar
        timePicker.datePickerMode = .time
        timePicker.preferredDatePickerStyle = .wheels
        timePicker.date = selected
        timePicker.accessibilityLabel = call.getString("timeLabel")

        datePicker.addTarget(self, action: #selector(refresh), for: .valueChanged)
        timePicker.addTarget(self, action: #selector(refresh), for: .valueChanged)
        refresh()

        let scroll = UIScrollView()
        let stack = UIStackView(arrangedSubviews: [datePicker, timePicker])
        stack.axis = .vertical
        stack.spacing = 12
        scroll.translatesAutoresizingMaskIntoConstraints = false
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(scroll)
        scroll.addSubview(stack)
        NSLayoutConstraint.activate([
            scroll.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            scroll.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
            scroll.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            scroll.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor),
            stack.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor, constant: 16),
            stack.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor, constant: -16),
            stack.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor, constant: 16),
            stack.trailingAnchor.constraint(equalTo: scroll.contentLayoutGuide.trailingAnchor, constant: -16),
            stack.widthAnchor.constraint(equalTo: scroll.frameLayoutGuide.widthAnchor, constant: -32)
        ])
    }

    private func selectedDeadline() -> Date? {
        let time = calendar.dateComponents([.hour, .minute], from: timePicker.date)
        guard let hour = time.hour, let minute = time.minute,
              let value = calendar.date(bySettingHour: hour, minute: minute, second: 0,
                of: datePicker.date, matchingPolicy: .strict),
              calendar.isDate(value, inSameDayAs: datePicker.date), value > Date() else { return nil }
        return value
    }

    @objc private func refresh() {
        navigationItem.rightBarButtonItem?.isEnabled = selectedDeadline() != nil
    }

    @objc private func cancel() {
        dismiss(animated: true) { self.call.resolve() }
    }

    @objc private func confirm() {
        guard let value = selectedDeadline() else { refresh(); return }
        dismiss(animated: true) { self.call.resolve(["value": value.timeIntervalSince1970 * 1000]) }
    }
}
