<script module lang="ts">
	type Options = {
		surfaceRef: HTMLElement | null | undefined;
		beamPosition: number;
		surfaceLevel: number;
		color: string;
		intensity: number;
		beamWidth: number;
		flare: number;
		spread: number;
		spill: number;
		fog: number;
		dust: number;
		streaks: number;
		dots: number;
		pulse: number;
		speed: number;
		seed: number;
		mouseInteraction: boolean;
		revealImage: string | undefined;
		revealRadius: number;
		revealOpacity: number;
		intro: boolean;
		theme: 'dark' | 'light';
		paused: boolean;
		dpr: number | undefined;
	};

	/** The box the beam lands on, in pixels relative to the effect; `real` is false for the invisible floor. */
	type Surface = {
		left: number;
		top: number;
		right: number;
		bottom: number;
		radius: number;
		real: boolean;
	};

	type Rgb = [number, number, number];

	const vertexSource = /* glsl */ `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

	const fragmentSource = /* glsl */ `#version 300 es
precision highp float;
out vec4 outColor;
uniform vec2 uBox;
uniform float uPixelRatio;
uniform float uZoom;
uniform float uClock;
uniform float uBeam;
uniform vec4 uPanel;
uniform float uCorner;
uniform vec3 uDrop;
uniform vec4 uSpillRun;
uniform vec2 uSplash;
uniform vec4 uGlowSpot;
uniform sampler2D uRevealTex;
uniform vec4 uRevealFit;
uniform vec2 uRevealLook;
uniform float uAir;
uniform vec4 uGain;
uniform vec4 uForm;
uniform vec4 uMisc;
uniform float uInk;
uniform vec3 uTones[16];

#define BEAM uTones[0]
#define SIDE_L uTones[1]
#define SIDE_R uTones[2]
#define FAN_A uTones[3]
#define FAN_B uTones[4]
#define FAN_C uTones[5]
#define FAN_D uTones[6]
#define FAN_E uTones[7]
#define FAN_F uTones[8]
#define MIST uTones[9]
#define NAVY uTones[10]
#define WARM uTones[11]
#define EMBER uTones[12]
#define WHITE uTones[13]
#define HAZE uTones[14]
#define SIDE_MID uTones[15]

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fractalNoise(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) {
    v += a * valueNoise(p);
    p = m * p;
    a *= 0.5;
  }
  return v;
}

float square(float x) {
  return x * x;
}

float boxDistance(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec3 pourLight(float e, float fall, float strength, float front, float t, out vec3 glow) {
  glow = vec3(0.0);
  if (strength < 0.0005) return vec3(0.0);
  float f = max(fall, 0.0);
  float d = max(e, 0.0);
  float u = d / (6.0 + 0.28 * f);
  float start = smoothstep(-6.0, 12.0, fall);
  float fade = exp(-square(max(f - 125.0, 0.0) / 40.0));
  float streak = 0.88 + 0.24 * valueNoise(vec2(u * 6.0, f / 22.0 - t * 1.7));
  float bright = pow(strength, 1.5);
  float soft = sqrt(strength);
  float warmth = smoothstep(90.0, 130.0, f);
  vec3 coreK = mix(WHITE, WARM, warmth * exp(-d / 9.0));
  float core = mix(9.0, 2.6, warmth) * exp(-square(d / (3.5 + 0.04 * f))) * exp(-square(max(f - 130.0, 0.0) / 38.0));
  float wall = 24.0 * exp(-square(d / 1.1)) * exp(-square(max(f - 100.0, 0.0) / 30.0));
  float bandCenter = 0.7 - 0.3 * smoothstep(30.0, 110.0, f);
  float offset = u - bandCenter;
  float decay = (1.05 - bandCenter) / 1.31;
  float profile = offset < 0.0 ? exp(-square(offset / 0.3)) : exp(-offset / decay);
  profile *= 1.0 - smoothstep(1.0, 1.4, u);
  vec3 bandA = mix(FAN_A, FAN_B, smoothstep(50.0, 75.0, f));
  bandA = mix(bandA, FAN_C, smoothstep(100.0, 125.0, f));
  vec3 bandB = mix(FAN_D, FAN_E, smoothstep(50.0, 75.0, f));
  vec3 fanK = mix(bandA, bandB, smoothstep(0.06, 0.18, offset));
  fanK = mix(fanK, FAN_F, smoothstep(0.22, 0.42, offset));
  vec3 thread = WHITE * wall * bright + coreK * core * streak * bright;
  glow += fanK * 4.5 * profile * fade * streak * bright;
  glow += MIST * 0.7 * exp(-max(u - 1.0, 0.0) / 0.9) * smoothstep(0.7, 1.2, u) * fade * soft;
  glow += EMBER * 0.35 * exp(-square((f - 165.0) / 22.0)) * exp(-d / 25.0) * bright;
  float lag = u * (6.0 + 0.28 * f) * 0.35;
  float reveal = 1.0 - smoothstep(front - 70.0, front + 8.0, f + lag);
  glow *= start * reveal;
  return thread * start * reveal;
}

vec3 softLight(vec3 light, float amount) {
  return -log(max(1.0 - amount * (1.0 - exp(-light)), vec3(0.0001)));
}

void main() {
  vec2 frag = vec2(gl_FragCoord.x, uBox.y * uPixelRatio - gl_FragCoord.y) / uPixelRatio;
  vec2 p = frag / uZoom;
  float t = uClock;
  float bx = uBeam / uZoom;
  float sl = uPanel.x / uZoom;
  float sy = uPanel.y / uZoom;
  float sr = uPanel.z / uZoom;
  float sb = uPanel.w / uZoom;
  float radius = uCorner / uZoom;
  float dx = p.x - bx;
  float adx = abs(dx);
  float h = sy - p.y;
  float hp = max(h, 0.0);
  float above = smoothstep(-0.5, 0.5, h);
  float side = smoothstep(-24.0, 24.0, dx);
  vec3 sideK = mix(mix(SIDE_MID, SIDE_L, smoothstep(40.0, 140.0, adx)), SIDE_R, side);
  float beamWidth = uForm.x;
  float flare = uForm.y;
  float spread = 250.0 * uForm.z;
  float reachL = max(bx - sl, 1.0);
  float reachR = max(sr - bx, 1.0);
  float reach = dx < 0.0 ? reachL : reachR;
  float layerLen = clamp(0.29 * reach, 20.0, 100.0) * sqrt(uForm.z);
  float run = uSplash.x;
  float runMask = 1.0 - smoothstep(run - 34.0, run + 6.0, adx);
  float bead = exp(-square((adx - run + 16.0) / (18.0 + 0.04 * run))) * uSplash.y;
  float flowMask = (1.0 - smoothstep(0.75 * spread, 1.1 * spread, adx)) * runMask;
  float edgeMask = (1.0 - smoothstep(0.8 * spread, 1.25 * spread, adx)) * runMask;
  float bloom = uDrop.y;
  vec2 center = vec2((sl + sr) * 0.5, (sy + sb) * 0.5);
  vec2 halfSize = vec2((sr - sl) * 0.5, (sb - sy) * 0.5);
  float sd = boxDistance(p - center, halfSize, radius);
  float outline = max(sd, 0.0);
  float below = max(p.y - sy - radius, 0.0);
  float hug = smoothstep(-0.5, 0.5, sd) * exp(-square(below / 14.0));
  float hugWide = smoothstep(-0.5, 0.5, sd) * exp(-square(below / 40.0));

  vec3 col = vec3(0.0);

  float breathe = 1.0 + uMisc.x * (0.12 * sin(t * 1.5708) + 0.08 * (valueNoise(vec2(t * 0.5, 3.0)) - 0.5));

  float front = uDrop.x / uZoom;
  float drop = smoothstep(front + 10.0, front - 110.0, p.y);
  float falling = 1.0 - smoothstep(sy - 24.0, sy, front);
  float top = mix(0.3, 1.0, smoothstep(0.0, 0.3 * sy, p.y));
  float beamCore = 24.0 * exp(-adx / (2.0 * beamWidth));
  float beamHalo = 1.3 * exp(-adx / (6.0 * beamWidth)) + 0.3 * exp(-adx / (22.0 * beamWidth));
  vec3 haloK = mix(BEAM, sideK, exp(-hp / 80.0));
  col += (BEAM * beamCore + haloK * beamHalo) * top * above * drop;
  float head = exp(-square((p.y - front) / 24.0)) * falling;
  col += mix(WHITE, BEAM, 0.35) * head * (7.0 * exp(-adx / (2.6 * beamWidth)) + 1.0 * exp(-adx / (14.0 * beamWidth)));

  float psi = adx * (outline + 1.0);
  float rise = max(hp - 17.9 * flare, 0.0);
  float skirtAmp = 16.6 * (exp(-square(rise / (11.8 * flare))) + 0.3 * exp(-rise / (60.0 * flare)));
  float skirtSpread = mix(134.0, 155.0, side) * breathe * flare * flare * mix(0.35, 1.0, min(bloom, 1.0)) * max(bloom, 1.0);
  float skirt = skirtAmp * exp(-psi / skirtSpread) * exp(-square(adx / (max(layerLen, 60.0 * sqrt(uForm.z)) * 1.48))) * hug;
  col += sideK * skirt * flowMask * min(bloom, 1.0);

  float layer = 12.0 * exp(-adx / layerLen) * exp(-outline / (0.19 * layerLen)) * (1.0 + 0.4 * bead);
  col += sideK * layer * hug * flowMask * min(bloom, 1.0);
  float washMask = smoothstep(sl - 60.0, sl + 6.0, p.x) * (1.0 - smoothstep(sr - 6.0, sr + 45.0, p.x));
  float wash = 1.4 * exp(-adx / 100.0) * exp(-outline / 30.0);
  col += mix(BEAM, sideK, 0.25) * wash * hugWide * washMask * flowMask * min(bloom, 1.0);
  float highWash = 0.7 * exp(-adx / 140.0) * exp(-outline / 60.0);
  col += mix(BEAM, NAVY, 0.5) * highWash * hugWide * washMask * runMask * min(bloom, 1.0);

  float sideSign = dx < 0.0 ? 0.0 : 1.0;
  float along = 0.5 * log((hp + 1.0) / (adx + 1.0));
  float lineScale = 6.0;
  float lp = log(max(psi, 1.0) / (120.0 * flare * flare)) * lineScale;
  float lineIndex = floor(lp) + sideSign * 97.0;
  float wobble = 0.22 * (valueNoise(vec2(lineIndex * 3.7, t * 0.4 + along)) - 0.5);
  float lf = fract(lp + wobble) - 0.5;
  float gradient = lineScale * length(vec2(hp + 1.0, adx)) / max(psi, 1.0) / uZoom;
  float halfWidth = max(0.35 * gradient, 0.0001);
  float drawWidth = max(halfWidth, 0.6 * gradient);
  float lineShape = exp(-lf * lf / (drawWidth * drawWidth)) * (halfWidth / drawWidth);
  float lineOn = step(0.3, hash21(vec2(lineIndex, 1.3)));
  float lineFlow = smoothstep(0.25, 0.85, valueNoise(vec2(lineIndex * 5.3 + 2.0, along * 3.0 + t * 1.1)));
  float flareArea = 120.0 * flare * flare;
  float lineEnvelope = smoothstep(0.85 * flareArea, 1.4 * flareArea, psi) * (1.0 - smoothstep(3.2 * flareArea, 7.5 * flareArea, psi));
  lineEnvelope *= exp(-adx / (layerLen * 1.5)) * hug * flowMask * (1.0 - smoothstep(35.0 * flare, 80.0 * flare, hp));
  float lineBright = mix(0.35, 1.0, hash21(vec2(lineIndex, 4.0)));
  col += mix(sideK, WHITE, 0.6) * lineShape * lineOn * lineFlow * lineEnvelope * lineBright * 2.6 * uGain.w * min(bloom, 1.0);

  float edgeGlow = 22.8 * exp(-square(adx / (150.0 * uForm.z))) * edgeMask * (1.0 + 0.9 * bead);
  float onTop = 1.0 - smoothstep(sy + radius, sy + radius + 10.0, p.y);
  float edgeLine = (exp(-square(max(sd, 0.0) / 0.9)) + 0.12 * exp(-max(sd, 0.0) / 3.0)) * edgeGlow * onTop;
  col += mix(sideK, WHITE, 0.6) * edgeLine * min(bloom, 1.0);

  float pour = uForm.w;
  float baseline = exp(-square(130.0 / 150.0));
  float strengthR = exp(-square(reachR / (150.0 * uForm.z))) * (1.0 - smoothstep(0.8 * spread, 1.25 * spread, reachR)) / baseline * pour;
  float strengthL = exp(-square(reachL / (150.0 * uForm.z))) * (1.0 - smoothstep(0.8 * spread, 1.25 * spread, reachL)) / baseline * pour;
  float fallY = p.y - sy - 0.3 * radius;
  float rightHalf = smoothstep(center.x - 4.0, center.x + 4.0, p.x);
  float haloR = exp(-length(p - vec2(sr - 0.3 * radius, sy + 0.3 * radius)) / 40.0) * sqrt(strengthR);
  float haloL = exp(-length(p - vec2(sl + 0.3 * radius, sy + 0.3 * radius)) / 40.0) * sqrt(strengthL);
  vec3 glowR;
  vec3 glowL;
  col += pourLight(sd, fallY, strengthR, uSpillRun.y, t, glowR) * rightHalf;
  col += pourLight(sd, fallY, strengthL, uSpillRun.x, t, glowL) * (1.0 - rightHalf);
  col += softLight(glowR * rightHalf + NAVY * 0.9 * haloR, uSpillRun.w);
  col += softLight(glowL * (1.0 - rightHalf) + NAVY * 0.9 * haloL, uSpillRun.z);

  vec2 toLens = frag - uGlowSpot.xy;
  float lens = exp(-dot(toLens, toLens) / square(uGlowSpot.z)) * uGlowSpot.w;
  col *= 1.0 + 0.35 * lens * hug;
  float fogAmount = uGain.y * uAir;
  float near = exp(-adx / 150.0);
  float envelope = near * (0.3 + 0.4 * exp(-hp / 50.0) + 1.2 * exp(-p.y / 120.0));
  if (fogAmount > 0.001 && h > -2.0 && envelope * max(0.25, 6.0 * exp(-adx / 50.0)) > 0.002) {
    vec2 fq = vec2(dx / 1.7, h) / 85.0 + vec2(t * 0.012, -t * 0.03) + uMisc.zw;
    vec2 fw = vec2(fractalNoise(fq * 1.3 + vec2(1.7, 9.2) + t * 0.03), fractalNoise(fq * 1.3 + vec2(8.3, 2.8) - t * 0.025));
    float cloud = fractalNoise(fq + 1.4 * fw);
    float density = smoothstep(0.5, 0.78, cloud);
    float lit = exp(-adx / 50.0);
    float fogMask = smoothstep(-2.0, 20.0, h);
    float reached = smoothstep(front + 80.0, front - 40.0, p.y);
    vec3 fog = (HAZE * 0.45 + BEAM * 6.0 * lit * reached) * density * envelope * fogMask;
    float surfaceLit = exp(-adx / (layerLen * 1.3)) * exp(-outline / 28.0) * hugWide * flowMask * washMask * min(bloom, 1.0);
    fog += sideK * 2.2 * surfaceLit * (smoothstep(0.38, 0.72, cloud) - 0.35) * fogMask;
    float smoke = smoothstep(0.3, 0.75, cloud);
    fog += BEAM * 0.35 * exp(-adx / (22.0 * beamWidth)) * (0.35 + 0.9 * smoke) * fogMask * top * drop;
    col += fog * fogAmount * (1.0 + 1.2 * lens) * mix(1.0, 0.45, uInk);
  }

  if (uRevealLook.y > 0.001 && uGlowSpot.w > 0.002) {
    vec2 toReveal = frag - uGlowSpot.xy;
    float reveal = exp(-dot(toReveal, toReveal) / square(uRevealLook.x)) * uGlowSpot.w;
    vec2 uv = frag * uRevealFit.xy + uRevealFit.zw;
    float onImage = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
    vec4 ui = texture(uRevealTex, uv);
    float ink = max(ui.r, max(ui.g, ui.b)) * onImage;
    float lit = clamp(col.b * 0.9, 0.0, 1.0) * (1.0 - smoothstep(0.9, 2.2, col.b));
    float clearance = smoothstep(60.0 * sqrt(beamWidth), 150.0 * sqrt(beamWidth), adx);
    col += mix(BEAM, WHITE, 0.4) * ink * reveal * lit * clearance * uRevealLook.y * 2.2;
  }

  float haze = col.b;
  float dotGrid = 1.0 - smoothstep(0.16, 0.32, length(fract(frag / 3.0) - 0.5));
  col += BEAM * dotGrid * clamp(haze, 0.0, 1.5) * (1.0 - smoothstep(1.5, 4.0, haze)) * (0.18 + 0.3 * lens) * uMisc.y;
  if (lens > 0.002) {
    vec2 drift = frag - vec2(0.0, t * 14.0);
    vec2 sparkCell = floor(drift / 7.0);
    vec2 sparkPos = (sparkCell + 0.2 + 0.6 * vec2(hash21(sparkCell + 5.1), hash21(sparkCell + 2.3))) * 7.0;
    float sparkDist = length(drift - sparkPos);
    float sparkOn = step(0.8, hash21(sparkCell + 8.8));
    float sparkTwinkle = 0.5 + 0.5 * sin(t * 5.0 + hash21(sparkCell + 3.7) * 6.283);
    col += WHITE * exp(-sparkDist * sparkDist / 0.35) * sparkOn * sparkTwinkle * lens * clamp(haze * 1.5, 0.0, 1.0) * 1.6 * uGain.z;
  }

  float dustAmount = uGain.z;
  if (dustAmount > 0.001) {
    float dustLp = log(max(psi, 1.0) / (120.0 * flare * flare)) * 2.2;
    vec2 flowCell = vec2(dustLp / 1.1, (along + t * 0.22) / 0.06);
    vec2 cellId = floor(flowCell) + vec2(sideSign * 131.0, 0.0);
    vec2 cellJitter = vec2(hash21(cellId + 1.7), hash21(cellId + 8.3));
    vec2 particleFlow = (floor(flowCell) + 0.1 + cellJitter * 0.8) * vec2(1.1, 0.06);
    float particlePsi = 120.0 * flare * flare * exp(particleFlow.x / 2.2);
    float particleAlong = particleFlow.y - t * 0.22;
    float particleX = sqrt(particlePsi * exp(-2.0 * particleAlong)) - 1.0;
    float particleH = sqrt(particlePsi * exp(2.0 * particleAlong)) - 1.0;
    float particleDist = length(vec2(adx - particleX, hp - particleH)) * uZoom;
    float particleOn = step(0.62, hash21(cellId + 3.1));
    float particleTwinkle = 0.5 + 0.5 * sin(t * 5.0 + hash21(cellId + 9.2) * 6.283);
    float dustZone = exp(-square(log(max(psi, 1.0) / (200.0 * flare * flare)) / 0.55)) * hug * flowMask * smoothstep(0.0, 6.0, outline);
    col += WHITE * exp(-particleDist * particleDist / 0.3) * particleOn * particleTwinkle * dustZone * 3.0 * dustAmount * min(bloom, 1.0);

    vec2 glitterCell = vec2(dx / 3.0, (p.y - t * 26.0) / 9.0);
    vec2 glitterId = floor(glitterCell);
    vec2 glitterJitter = vec2(hash21(glitterId + 4.4), hash21(glitterId + 2.9));
    vec2 glitterPos = (glitterId + 0.15 + glitterJitter * 0.7) * vec2(3.0, 9.0);
    float glitterDist = length(vec2(dx, p.y - t * 26.0) - glitterPos) * uZoom;
    float glitterOn = step(0.7, hash21(glitterId + 6.6));
    float glitterTwinkle = 0.5 + 0.5 * sin(t * 6.0 + hash21(glitterId + 1.1) * 6.283);
    float glitterZone = exp(-adx / (5.0 * beamWidth)) * smoothstep(1.5, 4.0, adx / beamWidth) * above * smoothstep(25.0, 70.0, hp) * top * drop;
    col += WHITE * exp(-glitterDist * glitterDist / 0.25) * glitterOn * glitterTwinkle * glitterZone * 2.2 * dustAmount * uAir;
  }

  col *= uGain.x * (1.0 + uDrop.z * 0.9 * exp(-length(vec2(dx, h * 1.6)) / 70.0));
  col *= smoothstep(-0.75, 0.25, sd * uZoom);

  vec3 emit = 1.0 - exp(-col * mix(1.0, 0.6, uInk));
  float peak = max(emit.r, max(emit.g, emit.b));
  if (uInk > 0.5) {
    float low = min(emit.r, min(emit.g, emit.b));
    float chroma = peak - low;
    vec3 hue = (emit - low) / max(chroma, 0.0001);
    float alpha = clamp(pow(chroma, 1.35) * 1.3, 0.0, 1.0) * 0.9;
    outColor = vec4((hue * 0.82 + 0.06) * alpha, alpha);
  } else {
    outColor = vec4(emit, peak);
  }
}`;

	// Hue shift in degrees and saturation scale of each of the 16 tones the shader mixes (uTones[i]),
	// relative to the base colour.
	const TINTS = [
		[0, 1],
		[-11.5, 0.77],
		[9.5, 0.95],
		[-53.5, 0.79],
		[39.5, 0.77],
		[16, 0.81],
		[-16.3, 0.92],
		[13.3, 0.96],
		[3, 1.01],
		[1, 0.68],
		[1, 1.15],
		[142.5, 0.51],
		[113.6, 0.28],
		[-7.5, 0.13],
		[-2.7, 0.32],
		[7.5, 0.81]
	];

	const FALLBACK: Rgb = [0.098, 0.702, 0.471];
	const BASE_SATURATION = 0.78;
	/** Longest side of the canvas in pixels; the pixel ratio drops to stay under it. */
	const MAX_RENDER_DIM = 2048;
	/** Seconds the beam takes to fall onto the surface, and the time after which the intro is over. */
	const INTRO_DROP = 1.25;
	const INTRO_END = 5;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
	const easeOut = (x: number) => 1 - (1 - clamp(x, 0, 1)) ** 3;

	/** Damped spring (zeta 0.62) from 0 to 1, with a little overshoot. */
	function spring(time: number) {
		const omega = 8;
		const zeta = 0.62;
		const damped = omega * Math.sqrt(1 - zeta * zeta);
		return (
			1 -
			Math.exp(-zeta * omega * time) *
				(Math.cos(damped * time) + ((zeta * omega) / damped) * Math.sin(damped * time))
		);
	}

	function toHueSaturation([r, g, b]: number[]): [number, number] {
		const max = Math.max(r, g, b);
		const delta = max - Math.min(r, g, b);
		let hue = 0;
		if (delta > 0) {
			if (max === r) hue = ((g - b) / delta) % 6;
			else if (max === g) hue = (b - r) / delta + 2;
			else hue = (r - g) / delta + 4;
		}
		return [(hue * 60 + 360) % 360, max > 0 ? delta / max : 0];
	}

	/** HSV with full value: `saturation` blends white into the pure hue. */
	function fromHueSaturation(hue: number, saturation: number) {
		const sector = (((hue % 360) + 360) % 360) / 60;
		const mid = saturation * (1 - Math.abs((sector % 2) - 1));
		const [r, g, b] =
			sector < 1
				? [saturation, mid, 0]
				: sector < 2
					? [mid, saturation, 0]
					: sector < 3
						? [0, saturation, mid]
						: sector < 4
							? [0, mid, saturation]
							: sector < 5
								? [mid, 0, saturation]
								: [saturation, 0, mid];
		const white = 1 - saturation;
		return [r + white, g + white, b + white];
	}

	/** Spreads one colour into the 16 related tones the shader paints with, as a flat Float32Array. */
	function buildTints(rgb: number[]) {
		const [hue, saturation] = toHueSaturation(rgb);
		const strength = saturation / BASE_SATURATION;
		const data = new Float32Array(TINTS.length * 3);
		TINTS.forEach(([shift, scale], index) => {
			data.set(
				fromHueSaturation(hue + shift, clamp(BASE_SATURATION * scale * strength, 0, 1)),
				index * 3
			);
		});
		return data;
	}

	let probe: CanvasRenderingContext2D | null | undefined;

	/** Resolves any CSS colour through a 1px canvas; unparsable input gives the fallback. */
	function parseColor(value: string): Rgb {
		probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		if (!probe) return FALLBACK;
		probe.fillStyle = '#010203';
		probe.fillStyle = value;
		if (probe.fillStyle === '#010203') return FALLBACK;
		probe.clearRect(0, 0, 1, 1);
		probe.fillRect(0, 0, 1, 1);
		const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
		return [r / 255, g / 255, b / 255];
	}

	function compileShader(gl: WebGL2RenderingContext, type: number, source: string) {
		const shader = gl.createShader(type);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		return shader;
	}

	/** Starts linking without waiting for the result, so the page does not block on a heavy shader. */
	function linkProgram(gl: WebGL2RenderingContext, vertexCode: string, fragmentCode: string) {
		const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexCode);
		const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentCode);
		const program = gl.createProgram();
		if (!vertex || !fragment || !program) return null;
		gl.attachShader(program, vertex);
		gl.attachShader(program, fragment);
		gl.linkProgram(program);
		gl.deleteShader(vertex);
		gl.deleteShader(fragment);
		return program;
	}

	/**
	 * The beam drops from above, splashes onto the surface, runs along it and then pours over its corners.
	 * Returns the animated shader inputs for `time` seconds into the intro; once it is over, everything
	 * sits at its resting value.
	 */
	function playIntro(
		time: number,
		surface: Surface,
		height: number,
		spread: number,
		beamX: number,
		scale: number
	) {
		const settled = time >= INTRO_END;
		const startY = -0.15 * height;
		const span = surface.top - startY + 0.3 * height;
		const front = settled
			? surface.top + 0.3 * height
			: startY + span * clamp(time / INTRO_DROP, 0, 1) ** 1.3;
		// time at which the beam reaches the surface
		const impact = INTRO_DROP * (Math.max(0, surface.top - startY) / span) ** (1 / 1.3);
		const since = time - impact;
		const landed = !settled && since > 0;
		const bloom = settled ? 1 : landed ? spring(since) : 0;
		const flash = landed ? Math.exp(-since / 0.35) * (1 - Math.exp(-since / 0.05)) : 0;
		const runRange = spread * 250 * 1.3 + 80;
		const run = settled ? 100000 : landed ? runRange * (1 - Math.exp(-1.15 * since)) : -40;
		const bead = landed ? Math.exp(-1.15 * since) * (1 - Math.exp(-since / 0.08)) : 0;

		// how far the light has poured over one corner, and how strongly, given the reach to that corner
		const pour = (reach: number): [number, number] => {
			if (settled) return [1000, 1];
			if (!landed) return [-reach, 0];
			const target = Math.min(reach, runRange * 0.97);
			const arrival = -Math.log(1 - target / runRange) / 1.15;
			const elapsed = since - arrival;
			const ease = clamp((elapsed + 0.15) / 0.8, 0, 1);
			const fill = ease * ease * ease * (ease * (ease * 6 - 15) + 10);
			if (elapsed <= 0) return [run - target, fill];
			return [1.15 * (runRange - target) * elapsed + 260 * elapsed * elapsed, fill];
		};
		const [frontLeft, fillLeft] = pour((beamX - surface.left) / scale);
		const [frontRight, fillRight] = pour((surface.right - beamX) / scale);
		const atmosphere = settled
			? 1
			: landed
				? 0.3 + 0.7 * (1 - Math.exp(-1.3 * since))
				: 0.3 * easeOut(time / INTRO_DROP);
		return {
			front,
			bloom,
			flash,
			run,
			bead,
			frontLeft,
			frontRight,
			fillLeft,
			fillRight,
			atmosphere
		};
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'class' | 'color'> {
		/** Element the beam lands on; the light spreads along its top edge and spills over its corners. */
		surfaceRef?: HTMLElement | null;
		/** Horizontal position of the beam, 0 at the left edge to 1 at the right. */
		beamPosition?: number;
		/** Where the beam lands when there is no surfaceRef, 0 at the top to 1 at the bottom. */
		surfaceLevel?: number;
		/** Colour of the light, any CSS colour; every other tone is derived from it. */
		color?: string;
		/** Overall brightness. */
		intensity?: number;
		/** Thickness of the beam and its glow. */
		beamWidth?: number;
		/** Size of the splash where the beam meets the surface. */
		flare?: number;
		/** How far the light travels along the surface. */
		spread?: number;
		/** How much light pours over the corners of the surface. */
		spill?: number;
		/** Amount of smoke lit by the beam, 0 to switch it off. */
		fog?: number;
		/** Amount of glittering dust flowing with the light. */
		dust?: number;
		/** Brightness of the fine lines flowing along the splash. */
		streaks?: number;
		/** Strength of the fine dot texture in the glow. */
		dots?: number;
		/** How much the splash breathes over time. */
		pulse?: number;
		/** Animation speed, 0 holds the light still. */
		speed?: number;
		/** Changes the shape of the smoke. */
		seed?: number;
		/** Brightens the light, smoke and dust softly around the pointer. */
		mouseInteraction?: boolean;
		/** Image shown through the light around the pointer, such as a screenshot of the interface. */
		revealImage?: string;
		/** Radius of the reveal around the pointer, in px. */
		revealRadius?: number;
		/** Strength of the revealed image, 0 hides it. */
		revealOpacity?: number;
		/** Drops the beam in and lets the light run along the surface on mount. */
		intro?: boolean;
		/** Use 'light' on light backgrounds. */
		theme?: 'dark' | 'light';
		/** Freezes the animation. */
		paused?: boolean;
		/** Highest device pixel ratio to render at, capped at 2. */
		dpr?: number;
		class?: string;
	}

	let {
		surfaceRef,
		beamPosition = 0.6,
		surfaceLevel = 1,
		color = '#19b378',
		intensity = 1.8,
		beamWidth = 1.5,
		flare = 1.5,
		spread = 1.5,
		spill = 1,
		fog = 0.2,
		dust = 1.6,
		streaks = 1.5,
		dots = 1,
		pulse = 1.5,
		speed = 1.5,
		seed = 3,
		mouseInteraction = true,
		revealImage,
		revealRadius = 220,
		revealOpacity = 0.6,
		intro = true,
		theme = 'dark',
		paused = false,
		dpr,
		class: className,
		...rest
	}: Props = $props();

	let host: HTMLDivElement;
	let redraw: (() => void) | undefined;

	const options: Options = $derived({
		surfaceRef,
		beamPosition: clamp(beamPosition, 0, 1),
		surfaceLevel: clamp(surfaceLevel, 0, 1),
		color: String(color),
		intensity: Math.max(0, intensity),
		beamWidth: clamp(beamWidth, 0.2, 5),
		flare: clamp(flare, 0.2, 4),
		spread: clamp(spread, 0.1, 4),
		spill: Math.max(0, spill),
		fog: Math.max(0, fog),
		dust: Math.max(0, dust),
		streaks: Math.max(0, streaks),
		dots: Math.max(0, dots),
		pulse: Math.max(0, pulse),
		speed,
		seed,
		mouseInteraction,
		revealImage,
		revealRadius: Math.max(1, revealRadius),
		revealOpacity: clamp(revealOpacity, 0, 1),
		intro,
		theme,
		paused,
		dpr
	});

	// A prop change must draw at least one frame, even when the animation is paused or settled.
	$effect(() => {
		void options;
		redraw?.();
	});

	$effect(() => {
		const canvas = document.createElement('canvas');
		const gl = canvas.getContext('webgl2', {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false
		});
		if (!gl) return; // no WebGL2: leave the box empty
		const loseContext = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
		const program = linkProgram(gl, vertexSource, fragmentSource);
		if (!program) {
			loseContext();
			return;
		}
		canvas.setAttribute('aria-hidden', 'true');
		host.append(canvas);

		const parallel = gl.getExtension('KHR_parallel_shader_compile');
		const vao = gl.createVertexArray();
		const quad = gl.createBuffer();
		const uniforms: Record<string, WebGLUniformLocation | null> = {};
		let ready = false;

		const compiled = () =>
			!parallel || (gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR) as boolean);

		/** Looks up the uniforms and sets up the full-screen triangle; false when linking failed. */
		const prepare = () => {
			if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
			const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
			for (let i = 0; i < count; i++) {
				const name = gl.getActiveUniform(program, i)!.name.replace('[0]', '');
				uniforms[name] = gl.getUniformLocation(program, name);
			}
			gl.bindVertexArray(vao);
			gl.bindBuffer(gl.ARRAY_BUFFER, quad);
			gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
			const position = gl.getAttribLocation(program, 'aPosition');
			gl.enableVertexAttribArray(position);
			gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
			gl.bindVertexArray(null);
			ready = true;
			return true;
		};

		// 1x1 transparent until a reveal image has loaded
		const revealTexture = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, revealTexture);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		let alive = true;
		let visible = true;
		let needsFit = true;
		let frameId = 0;
		let lastNow = 0;
		let width = 1;
		let height = 1;
		let pixelRatio = 1;
		let time = 0;
		let introTime = untrack(() => (intro && !reduced ? 0 : INTRO_END));
		let colorKey = '';
		let tints = buildTints(FALLBACK);
		let observedSurface: HTMLElement | null = null;
		const pointer = { x: 0, y: 0, inside: false };
		/** The glow around the pointer: a position on a spring, and how strongly it shows. */
		const lens = { x: 0, y: 0, vx: 0, vy: 0, strength: 0, placed: false };
		const reveal = {
			src: '',
			ready: false,
			width: 1,
			height: 1,
			image: null as HTMLImageElement | null
		};

		const fit = () => {
			needsFit = false;
			width = Math.max(1, host.clientWidth);
			height = Math.max(1, host.clientHeight);
			const wanted = Math.min(options.dpr || devicePixelRatio || 1, 2);
			const longest = Math.max(width, height) * wanted;
			const ratio = longest > MAX_RENDER_DIM ? (wanted * MAX_RENDER_DIM) / longest : wanted;
			const pixelWidth = Math.max(1, Math.round(width * ratio));
			const pixelHeight = Math.max(1, Math.round(height * ratio));
			if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
				canvas.width = pixelWidth;
				canvas.height = pixelHeight;
			}
			pixelRatio = canvas.width / width;
		};

		const loadReveal = (src: string | undefined) => {
			if ((src ?? '') === reveal.src) return;
			reveal.src = src ?? '';
			reveal.ready = false;
			if (reveal.image) reveal.image.onload = null;
			if (!src) return;
			const image = new Image();
			image.crossOrigin = 'anonymous';
			image.decoding = 'async';
			image.onload = () => {
				if (!alive || reveal.src !== src) return;
				const naturalWidth = image.naturalWidth || image.width || 1;
				const naturalHeight = image.naturalHeight || image.height || 1;
				const shrink = Math.min(1, 2048 / Math.max(naturalWidth, naturalHeight));
				const sheet = document.createElement('canvas');
				sheet.width = Math.max(1, Math.round(naturalWidth * shrink));
				sheet.height = Math.max(1, Math.round(naturalHeight * shrink));
				sheet.getContext('2d')?.drawImage(image, 0, 0, sheet.width, sheet.height);
				gl.bindTexture(gl.TEXTURE_2D, revealTexture);
				gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
				gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
				reveal.width = sheet.width;
				reveal.height = sheet.height;
				reveal.ready = true;
				wake();
			};
			image.src = src;
			reveal.image = image;
		};

		/** Where the beam lands: the element's box, or an invisible floor at `surfaceLevel`. */
		const measure = (s: Options): Surface => {
			const element = s.surfaceRef ?? null;
			if (element !== observedSurface) {
				if (observedSurface) resizeObserver.unobserve(observedSurface);
				if (element) resizeObserver.observe(element);
				observedSurface = element;
			}
			const rect = element?.getBoundingClientRect();
			if (element && rect && rect.width > 0) {
				const box = host.getBoundingClientRect();
				const style = getComputedStyle(element);
				const radius = Math.max(
					parseFloat(style.borderTopLeftRadius) || 0,
					parseFloat(style.borderTopRightRadius) || 0
				);
				return {
					left: rect.left - box.left,
					top: rect.top - box.top,
					right: rect.right - box.left,
					bottom: rect.bottom - box.top,
					radius: Math.min(radius, rect.width / 2, rect.height / 2),
					real: true
				};
			}
			return {
				left: -width * 2,
				top: s.surfaceLevel * height,
				right: width * 3,
				bottom: height * 3,
				radius: 0,
				real: false
			};
		};

		const draw = () => {
			if (!ready) return;
			const s = options;
			if (s.color !== colorKey) {
				colorKey = s.color;
				tints = buildTints(parseColor(s.color));
			}
			loadReveal(s.revealImage);

			const scale = Math.max(0.2, Math.min(width / 585, height / 507));
			let surface = measure(s);
			let beamX = s.beamPosition * width;
			if (surface.real) {
				const margin = surface.radius + 6;
				if (beamX >= surface.left && beamX <= surface.right) {
					beamX = clamp(beamX, surface.left + margin, surface.right - margin);
				} else {
					// the beam misses the element: let it land on the floor instead
					surface = {
						left: -width * 2,
						top: height,
						right: width * 3,
						bottom: height * 3,
						radius: 0,
						real: false
					};
				}
			}
			const light = playIntro(introTime, surface, height, s.spread, beamX, scale);

			// the reveal image covers the box like object-fit: cover
			const cover = Math.max(width / reveal.width, height / reveal.height);
			const coverWidth = reveal.width * cover;
			const coverHeight = reveal.height * cover;

			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.useProgram(program);
			gl.uniform2f(uniforms.uBox, width, height);
			gl.uniform1f(uniforms.uPixelRatio, pixelRatio);
			gl.uniform1f(uniforms.uZoom, scale);
			gl.uniform1f(uniforms.uClock, time);
			gl.uniform1f(uniforms.uBeam, beamX);
			gl.uniform4f(uniforms.uPanel, surface.left, surface.top, surface.right, surface.bottom);
			gl.uniform1f(uniforms.uCorner, surface.radius);
			gl.uniform3f(uniforms.uDrop, light.front, light.bloom, light.flash);
			gl.uniform4f(
				uniforms.uSpillRun,
				light.frontLeft,
				light.frontRight,
				light.fillLeft,
				light.fillRight
			);
			gl.uniform2f(uniforms.uSplash, light.run, light.bead);
			gl.uniform4f(uniforms.uGlowSpot, lens.x, lens.y, 95 * scale, lens.strength);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, revealTexture);
			gl.uniform1i(uniforms.uRevealTex, 0);
			gl.uniform4f(
				uniforms.uRevealFit,
				1 / coverWidth,
				1 / coverHeight,
				(coverWidth - width) / 2 / coverWidth,
				(coverHeight - height) / 2 / coverHeight
			);
			gl.uniform2f(uniforms.uRevealLook, s.revealRadius, reveal.ready ? s.revealOpacity : 0);
			gl.uniform1f(uniforms.uAir, light.atmosphere);
			gl.uniform4f(uniforms.uGain, s.intensity, s.fog, s.dust, s.streaks);
			gl.uniform4f(uniforms.uForm, s.beamWidth, s.flare, s.spread, s.spill);
			// the seed only shifts where the smoke noise is sampled
			gl.uniform4f(
				uniforms.uMisc,
				s.pulse,
				s.dots,
				34.34 + (Number(s.seed) || 0) * 7.31,
				11.58 + (Number(s.seed) || 0) * 3.17
			);
			gl.uniform1f(uniforms.uInk, s.theme === 'light' ? 1 : 0);
			gl.uniform3fv(uniforms.uTones, tints);
			gl.bindVertexArray(vao);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			gl.bindVertexArray(null);
		};

		const tick = (now: number) => {
			frameId = 0;
			if (!alive || !visible || document.hidden) return;
			if (!ready) {
				if (!gl.isContextLost() && !compiled()) {
					frameId = requestAnimationFrame(tick);
					return;
				}
				if (!prepare()) return; // the shader did not link: leave the box empty
			}
			if (needsFit) fit();
			const s = options;
			const dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 1 / 60;
			lastNow = now;
			const animating = !s.paused && !reduced;
			if (animating) time += dt * s.speed;
			const introducing = introTime < INTRO_END;
			if (introducing) introTime = Math.min(INTRO_END, introTime + dt);

			// the lens follows the pointer on a spring and fades in and out with it
			const active = s.mouseInteraction && pointer.inside && !reduced;
			if (active && !lens.placed)
				Object.assign(lens, { x: pointer.x, y: pointer.y, vx: 0, vy: 0, placed: true });
			lens.vx += (120 * (pointer.x - lens.x) - 19 * lens.vx) * dt;
			lens.vy += (120 * (pointer.y - lens.y) - 19 * lens.vy) * dt;
			lens.x += lens.vx * dt;
			lens.y += lens.vy * dt;
			const goal = active ? 1 : 0;
			lens.strength +=
				(goal - lens.strength) * (1 - Math.exp(-dt / (goal > lens.strength ? 0.3 : 0.55)));
			if (lens.strength < 0.001 && !active) lens.placed = false;

			draw();
			const settling =
				Math.abs(lens.strength - (s.mouseInteraction && pointer.inside ? 1 : 0)) > 0.002 ||
				Math.hypot(lens.vx, lens.vy) > 0.5;
			if (animating || introducing || settling) frameId = requestAnimationFrame(tick);
			else lastNow = 0;
		};

		const wake = () => {
			if (!frameId && alive && visible && !document.hidden) frameId = requestAnimationFrame(tick);
		};
		redraw = () => {
			if (!frameId) draw();
			wake();
		};

		const onMove = (event: PointerEvent) => {
			const rect = host.getBoundingClientRect();
			pointer.x = event.clientX - rect.left;
			pointer.y = event.clientY - rect.top;
			pointer.inside =
				pointer.x >= 0 && pointer.y >= 0 && pointer.x <= rect.width && pointer.y <= rect.height;
			wake();
		};
		const onLeave = () => {
			pointer.inside = false;
			wake();
		};
		const onVisibility = () => {
			lastNow = 0;
			wake();
		};

		const resizeObserver = new ResizeObserver(() => {
			fit();
			draw();
		});
		resizeObserver.observe(host);
		const intersection = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) {
				lastNow = 0;
				wake();
			}
		});
		intersection.observe(host);
		// window level, because the host does not take pointer events
		addEventListener('pointermove', onMove, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', onVisibility);

		// without the extension, link status can be read right away
		if (parallel || prepare()) wake();

		return () => {
			alive = false;
			redraw = undefined;
			cancelAnimationFrame(frameId);
			resizeObserver.disconnect();
			intersection.disconnect();
			removeEventListener('pointermove', onMove);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', onVisibility);
			canvas.remove();
			loseContext();
		};
	});
</script>

<div bind:this={host} class={['laser-flow', className]} {...rest}></div>

<style>
	.laser-flow {
		position: relative;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
	.laser-flow :global(canvas) {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
