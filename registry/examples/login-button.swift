import SwiftUI

struct Example: View {
    let login: () -> Void

    var body: some View {
        VStack(spacing: 12) {
            NuLoginButton(action: login)
            NuLoginButton(variant: .primary, action: login)
            NuLoginButton(variant: .accent, action: login)
            NuLoginButton(variant: .ghost, action: login)
        }
    }
}
