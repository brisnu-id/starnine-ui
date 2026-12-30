import androidx.compose.runtime.Composable
import id.nu.ui.NuBreadcrumbs

@Composable
fun Example(onNavigate: (String) -> Unit) {
    val routes = listOf("/docs", "/docs/components")
    NuBreadcrumbs(listOf("Dokumentasi", "Komponen", "Breadcrumbs")) { index ->
        onNavigate(routes[index])
    }
}
