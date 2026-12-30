package id.nu.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

@Composable
fun NuBreadcrumbs(
    items: List<String>,
    modifier: Modifier = Modifier,
    onSelect: (Int) -> Unit
) {
    if (items.isEmpty()) return
    Row(
        modifier.horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        items.forEachIndexed { index, item ->
            if (index > 0) {
                Text("›", modifier = Modifier.clearAndSetSemantics {}, color = Nu.Muted)
            }
            if (index == items.lastIndex) {
                Text(item, modifier = Modifier.semantics { selected = true },
                    color = Nu.Ink, fontWeight = FontWeight.SemiBold)
            } else {
                Text(item, color = Nu.Brand800, modifier = Modifier
                    .clickable(role = Role.Button) { onSelect(index) }
                    .padding(vertical = 14.dp))
            }
        }
    }
}
