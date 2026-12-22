import SwiftUI

extension View {
    /// A modal dialog in a system sheet: focus and dismissal come from the platform.
    public func nuDialog<Content: View, Actions: View>(
        isPresented: Binding<Bool>,
        title: String,
        @ViewBuilder content: @escaping () -> Content,
        @ViewBuilder actions: @escaping () -> Actions
    ) -> some View {
        sheet(isPresented: isPresented) {
            VStack(alignment: .leading, spacing: 8) {
                Text(title)
                    .font(.system(size: 18, weight: .semibold))
                    .accessibilityAddTraits(.isHeader)
                content().font(.system(size: 14))
                HStack(spacing: 8) {
                    Spacer()
                    actions()
                }
                .padding(.top, 16)
            }
            .foregroundColor(Nu.ink)
            .padding(24)
            .frame(minWidth: 280, maxWidth: 448, maxHeight: .infinity, alignment: .top)
            .background(Nu.canvas)
            .nuSheetHeight()
        }
    }

    @ViewBuilder fileprivate func nuSheetHeight() -> some View {
        #if os(iOS)
        presentationDetents([.medium, .large])
        #else
        fixedSize(horizontal: false, vertical: true)
        #endif
    }
}
