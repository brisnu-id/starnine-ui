package id.nu.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

/**
 * Same values as styles/tokens.css. The kit is light only.
 * shortcut: system fonts; add Sora and Geist to res/font and set a Typography when the brand fonts are needed.
 */
object Nu {
    val Brand50 = Color(0xFFE9FBF3)
    val Brand100 = Color(0xFFD0F6E4)
    val Brand200 = Color(0xFFA3ECCB)
    val Brand400 = Color(0xFF3DCA8F)
    val Brand500 = Color(0xFF19B378)
    val Brand600 = Color(0xFF149E69)
    val Brand800 = Color(0xFF0C6E49)
    val Accent50 = Color(0xFFF3EEFF)
    val Accent100 = Color(0xFFE7DCFF)
    val Accent500 = Color(0xFF7C4DFC)
    val Accent800 = Color(0xFF4A22A6)

    val Primary = Brand500
    val Accent = Accent500
    val Ink = Color(0xFF0A0A0A)
    val InkSoft = Color(0xFF404040)
    val Muted = Color(0xFF737373)
    val Faint = Color(0xFFA3A3A3)
    val Canvas = Color(0xFFFFFFFF)
    val Stone = Color(0xFFF4F4F4)
    val Line = Ink.copy(alpha = 0.08f)
    val LineStrong = Ink.copy(alpha = 0.16f)

    val InfoBg = Color(0xFFF0F9FF)
    val InfoLine = Color(0xFFBAE6FD)
    val InfoText = Color(0xFF075985)
    val CyanBg = Color(0xFFECFEFF)
    val CyanLine = Color(0xFFA5F3FC)
    val CyanText = Color(0xFF155E75)
    val WarningBg = Color(0xFFFFFBEB)
    val WarningLine = Color(0xFFFDE68A)
    val WarningText = Color(0xFF92400E)
    val DangerBg = Color(0xFFFEF2F2)
    val DangerLine = Color(0xFFFECACA)
    val DangerText = Color(0xFFB91C1C)
    val Danger = Color(0xFFDC2626)

    val RadiusCard = 12.dp
    val RadiusControl = 8.dp
}

enum class NuTone(val background: Color, val line: Color, val text: Color) {
    Neutral(Color.Transparent, Nu.LineStrong, Nu.InkSoft),
    Success(Nu.Brand50, Nu.Brand200, Nu.Brand800),
    Info(Nu.InfoBg, Nu.InfoLine, Nu.InfoText),
    Cyan(Nu.CyanBg, Nu.CyanLine, Nu.CyanText),
    Warning(Nu.WarningBg, Nu.WarningLine, Nu.WarningText),
    Danger(Nu.DangerBg, Nu.DangerLine, Nu.DangerText),
    Accent(Nu.Accent50, Nu.Accent100, Nu.Accent800)
}
