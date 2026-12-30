import SwiftUI

struct Example: View {
    let onNavigate: (String) -> Void
    private let routes = ["/docs", "/docs/components"]

    var body: some View {
        NuBreadcrumbs(items: ["Dokumentasi", "Komponen", "Breadcrumbs"]) { index in
            onNavigate(routes[index])
        }
    }
}
