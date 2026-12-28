package id.nu.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

enum class NuHeroLayout { Centered, Split, Reverse, Showcase, Banner }

@Composable
fun NuHeroSection(
    title: String,
    modifier: Modifier = Modifier,
    eyebrow: String? = null,
    description: String? = null,
    layout: NuHeroLayout = NuHeroLayout.Centered,
    media: (@Composable () -> Unit)? = null,
    actions: (@Composable () -> Unit)? = null
) {
    val banner = layout == NuHeroLayout.Banner
    val centered = layout == NuHeroLayout.Centered || layout == NuHeroLayout.Showcase
    val alignment = if (centered) Alignment.CenterHorizontally else Alignment.Start
    val textAlign = if (centered) TextAlign.Center else TextAlign.Start
    val background = if (banner || layout == NuHeroLayout.Showcase) Nu.Brand50 else Nu.Canvas
    val copy: @Composable () -> Unit = {
        Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp), alignment) {
            if (eyebrow != null) {
                Text(eyebrow.uppercase(), color = Nu.Brand800, textAlign = textAlign,
                    fontSize = 12.sp, fontFamily = FontFamily.Monospace, letterSpacing = 1.5.sp)
            }
            Text(title, Modifier.semantics { heading() }, color = Nu.Ink, textAlign = textAlign,
                fontSize = if (banner) 24.sp else 34.sp, lineHeight = if (banner) 29.sp else 40.sp,
                fontWeight = FontWeight.Bold)
            if (description != null) {
                Text(description, color = Nu.InkSoft, fontSize = 16.sp, textAlign = textAlign)
            }
            if (!banner) actions?.invoke()
        }
    }
    BoxWithConstraints(modifier.fillMaxWidth().background(background)) {
        if (!centered && maxWidth >= 600.dp) {
            Row(Modifier.fillMaxWidth().padding(24.dp), Arrangement.spacedBy(24.dp), Alignment.CenterVertically) {
                if (layout == NuHeroLayout.Reverse && media != null) Box(Modifier.weight(1f)) { media() }
                Box(Modifier.weight(1f)) { copy() }
                if (layout != NuHeroLayout.Reverse && media != null) Box(Modifier.weight(1f)) { media() }
                if (banner) actions?.invoke()
            }
        } else {
            Column(Modifier.fillMaxWidth().padding(24.dp), Arrangement.spacedBy(20.dp), alignment) {
                if (layout == NuHeroLayout.Centered) media?.invoke()
                copy()
                if (layout != NuHeroLayout.Centered) media?.invoke()
                if (banner) actions?.invoke()
            }
        }
    }
}
