package id.nu.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

enum class NuAvatarStatus(val label: String, val color: Color) {
    Online("Online", Nu.Brand600), Away("Pergi", Color(0xFFE89B09)),
    Busy("Sibuk", Nu.Danger), Offline("Offline", Nu.Muted)
}

@Composable
fun NuAvatar(
    name: String = "",
    modifier: Modifier = Modifier,
    photo: Painter? = null,
    size: Dp = 40.dp,
    status: NuAvatarStatus? = null,
    square: Boolean = false
) {
    val shape = if (square) RoundedCornerShape(Nu.RadiusControl) else CircleShape
    val words = name.trim().split(Regex("\\s+"))
    val initials = (words.first().take(1) + if (words.size > 1) words.last().take(1) else "").uppercase()
    Box(
        modifier.size(size).background(Nu.Brand100, shape).clearAndSetSemantics {
            contentDescription = name.ifBlank { "Pengguna" } + (status?.let { ", " + it.label } ?: "")
        },
        contentAlignment = Alignment.Center
    ) {
        if (photo != null) {
            Image(photo, null, Modifier.matchParentSize().clip(shape), contentScale = ContentScale.Crop)
        } else {
            Text(initials.ifBlank { "?" }, color = Nu.Brand800, fontSize = (size.value * 0.36f).sp)
        }
        if (status != null) {
            Box(Modifier.align(Alignment.BottomEnd).background(Nu.Canvas, CircleShape)
                .padding(2.dp).size(size * 0.26f).background(status.color, CircleShape))
        }
    }
}
