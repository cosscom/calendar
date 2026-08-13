// swift-tools-version: 5.10
// KloqSwift — a SwiftUI replica of the kloq calendar UI.
// Library target only: add the package to an Xcode app target and render
// `KloqCalendarView()`. SwiftUI requires Apple platforms; this does not
// build on Linux.

import PackageDescription

let package = Package(
    name: "KloqSwift",
    platforms: [
        .iOS(.v17),
        .macOS(.v14),
    ],
    products: [
        .library(name: "KloqSwift", targets: ["KloqSwift"])
    ],
    targets: [
        .target(name: "KloqSwift", path: "Sources/KloqSwift")
    ]
)
