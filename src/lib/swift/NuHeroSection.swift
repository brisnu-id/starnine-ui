import SwiftUI

public enum NuHeroLayout: CaseIterable {
    case centered, split, reverse, showcase, banner
}

public struct NuHeroSection<Media: View, Actions: View>: View {
    private let title: String
    private let eyebrow: String?
    private let description: String?
    private let layout: NuHeroLayout
    private let media: Media
    private let actions: Actions

    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.dynamicTypeSize) private var typeSize

    public init(
        title: String,
        eyebrow: String? = nil,
        description: String? = nil,
        layout: NuHeroLayout = .centered,
        @ViewBuilder media: () -> Media = { EmptyView() },
        @ViewBuilder actions: () -> Actions = { EmptyView() }
    ) {
        self.title = title
        self.eyebrow = eyebrow
        self.description = description
        self.layout = layout
        self.media = media()
        self.actions = actions()
    }

    private var centered: Bool { layout == .centered || layout == .showcase }
    private var wide: Bool { !centered && sizeClass != .compact && !typeSize.isAccessibilitySize }

    private var copy: some View {
        VStack(alignment: centered ? .center : .leading, spacing: 12) {
            if let eyebrow {
                Text(eyebrow.uppercased())
                    .font(.system(.caption, design: .monospaced))
                    .tracking(1.5)
                    .foregroundColor(Nu.brand800)
            }
            Text(title)
                .font(layout == .banner ? .title2.bold() : .largeTitle.bold())
                .foregroundColor(Nu.ink)
                .accessibilityAddTraits(.isHeader)
            if let description {
                Text(description).font(.body).foregroundColor(Nu.inkSoft)
            }
            if layout != .banner { actions }
        }
        .multilineTextAlignment(centered ? .center : .leading)
        .frame(maxWidth: .infinity, alignment: centered ? .center : .leading)
    }

    public var body: some View {
        let stack = wide
            ? AnyLayout(HStackLayout(spacing: 24))
            : AnyLayout(VStackLayout(alignment: centered ? .center : .leading, spacing: 20))
        let mediaFirst = layout == .centered || (wide && layout == .reverse)
        stack {
            if mediaFirst { media }
            copy
            if !mediaFirst { media }
            if layout == .banner { actions }
        }
        .padding(24)
        .background(layout == .banner || layout == .showcase ? Nu.brand50 : Nu.canvas)
    }
}
