require "xcodeproj"

path = "ios/App/App.xcodeproj"
project = Xcodeproj::Project.open(path)
app = project.targets.find { |target| target.name == "App" }
test = project.new_target(:ui_test_bundle, "OnboardingVerification", :ios, "15.0")
test.add_dependency(app)
test.build_configurations.each do |configuration|
  configuration.build_settings.merge!({
    "PRODUCT_BUNDLE_IDENTIFIER" => "org.sd5913.bothpls.verification",
    "PRODUCT_NAME" => "OnboardingVerification",
    "PRODUCT_MODULE_NAME" => "OnboardingVerification",
    "GENERATE_INFOPLIST_FILE" => "YES",
    "SWIFT_VERSION" => "5.0",
    "TEST_TARGET_NAME" => "App",
    "TARGETED_DEVICE_FAMILY" => "1"
  })
end
project.root_object.attributes["TargetAttributes"][test.uuid] = { "TestTargetID" => app.uuid }
source = project.main_group.new_file("../../.github/pr-91-acceptance/OnboardingTests.swift")
test.add_file_references([source])
project.save

scheme = Xcodeproj::XCScheme.new
scheme.configure_with_targets(app, test, launch_target: true)
scheme.test_action.xml_element.attributes["preferredScreenCaptureFormat"] = "screenshots"
scheme.test_action.xml_element.attributes["systemAttachmentLifetime"] = "keepNever"
scheme.save_as(path, "OnboardingVerification", true)
