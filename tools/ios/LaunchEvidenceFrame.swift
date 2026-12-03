import AppKit
import AVFoundation
import Vision

let arguments = CommandLine.arguments
let asset = AVURLAsset(url: URL(fileURLWithPath: arguments[1]))
let output = URL(fileURLWithPath: arguments[2])
let language = arguments[3]
let fragment = try NSRegularExpression(pattern: arguments[4], options: .caseInsensitive)
let generator = AVAssetImageGenerator(asset: asset)
generator.appliesPreferredTrackTransform = true
generator.maximumSize = CGSize(width: 280, height: 610)
generator.requestedTimeToleranceBefore = .zero
generator.requestedTimeToleranceAfter = CMTime(value: 1, timescale: 24)
let seconds = try await asset.load(.duration).seconds

func observations(for image: CGImage) throws -> [VNRecognizedTextObservation] {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    let available = try request.supportedRecognitionLanguages()
    request.recognitionLanguages = available.filter { $0 == "en-US" || $0 == language }
    try VNImageRequestHandler(cgImage: image).perform([request])
    return request.results ?? []
}

let exporter = AVAssetImageGenerator(asset: asset)
exporter.appliesPreferredTrackTransform = true
exporter.requestedTimeToleranceBefore = .zero
exporter.requestedTimeToleranceAfter = CMTime(value: 1, timescale: 30)

for point in 0..<Int(min(seconds * 6, 330)) {
    let time = CMTime(value: Int64(point), timescale: 6)
    var actual = CMTime.zero
    guard let image = try? generator.copyCGImage(at: time, actualTime: &actual) else { continue }
    let lines = (try? observations(for: image)) ?? []
    let slogan = lines.filter { (0.59...0.74).contains($0.boundingBox.midY) }
        .compactMap { $0.topCandidates(1).first?.string }.joined(separator: " ")
    let wordmark = lines.filter { (0.09...0.19).contains($0.boundingBox.midY) }
        .compactMap { $0.topCandidates(1).first?.string }.joined(separator: " ")
    guard fragment.firstMatch(in: slogan, range: NSRange(slogan.startIndex..., in: slogan)) != nil,
          wordmark.lowercased().replacingOccurrences(of: " ", with: "").contains("bothpls") else { continue }
    let full = try exporter.copyCGImage(at: actual, actualTime: nil)
    let png = NSBitmapImageRep(cgImage: full).representation(using: .png, properties: [:])!
    try png.write(to: output)
    print("Matched the system launch screen at \(actual.seconds)s: \(slogan) / \(wordmark)")
    exit(0)
}
print("No complete matching launch-screen frame was found in the recording.")
exit(1)
