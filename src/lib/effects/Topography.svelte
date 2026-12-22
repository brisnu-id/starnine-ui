<script module lang="ts">
	export type TopographyDirection = 'forward' | 'backward' | 'left' | 'right';
	export type TopographyHoverEffect = 'lift' | 'trace' | 'light';
	export type TopographyClickEffect = 'pulse' | 'peak' | 'none';
	export type TopographyMarkers = 'none' | 'plus' | 'dots';

	// camera: vertical half-angle (tan), orbit distance, clip planes
	const FOV = 0.32;
	const ORBIT = 9;
	const NEAR = 0.05;
	const FAR = 160;
	// terrain: peak height and base noise frequency, in world units
	const HEIGHT = 1.7;
	const FREQUENCY = 0.45;
	const INTRO_SECONDS = 2.8;
	const MAX_PULSES = 4;
	const BLOOM_LEVELS = 4;
	// the pointer sculpts into a wrapping texture covering SCULPT_SPAN world units
	const SCULPT_SIZE = 256;
	const SCULPT_SPAN = 48;
	const MAX_CELLS = 200000;
	const MARKER_SPACING = 1.25;
	const SUN = [-0.81, 0.58, -0.02];

	const DIRECTIONS: Record<TopographyDirection, number[]> = {
		forward: [0, 1],
		backward: [0, -1],
		left: [-1, 0],
		right: [1, 0]
	};
	const HOVER_EFFECTS: TopographyHoverEffect[] = ['lift', 'trace', 'light'];
	const MARKER_STYLES: Partial<Record<TopographyMarkers, number>> = { plus: 0, dots: 1 };

	type Pass = { program: WebGLProgram; uniform: Record<string, WebGLUniformLocation | null> };
	type Target = {
		texture: WebGLTexture | null;
		framebuffer: WebGLFramebuffer | null;
		depth: WebGLRenderbuffer | null;
		width: number;
		height: number;
	};
	type Camera = { f: number[]; r: number[]; u: number[]; eye: number[]; distance: number };
	type Hit = { x: number; y: number; z: number; depth: number };
	type Box = { minX: number; maxX: number; minZ: number; maxZ: number; near: number };
	type Pulse = { x: number; z: number; age: number };

	// shared by every pass that reads the terrain height
	const common = /* glsl */ `
precision highp float;
precision highp int;

uniform float uFrequency;
uniform vec2 uMorph;
uniform sampler2D uSculpt;
uniform float uSculptOn;
uniform vec4 uPulses[${MAX_PULSES}];
uniform vec3 uEye;
uniform vec3 uForward;
uniform vec3 uNear;

uint lattice(ivec2 p) {
  uvec2 q = uvec2(p + 1073741824);
  uint h = q.x * 2654435761u + q.y * 2246822519u;
  h = (h ^ (h >> 15u)) * 739982445u;
  h = (h ^ (h >> 12u)) * 695872825u;
  return h ^ (h >> 15u);
}

float corner(ivec2 c, vec2 f) {
  uint h = lattice(c);
  vec2 g = vec2(float(h & 65535u), float(h >> 16u)) / 32767.5 - 1.0;
  return dot(g, f);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  ivec2 c = ivec2(i);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = corner(c, f);
  float b = corner(c + ivec2(1, 0), f - vec2(1.0, 0.0));
  float d = corner(c + ivec2(0, 1), f - vec2(0.0, 1.0));
  float e = corner(c + ivec2(1, 1), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(d, e, u.x), u.y);
}

vec2 octave(vec2 p, vec2 shift) {
  return vec2(1.6 * p.x - 1.2 * p.y, 1.2 * p.x + 1.6 * p.y) + shift;
}

// domain-warped noise, pushed through a softplus so valleys flatten and peaks stand up
float relief(vec2 t) {
  vec2 p = t * uFrequency;
  vec2 w = vec2(noise(p * 0.42 + uMorph), noise(p * 0.42 - uMorph.yx + vec2(5.2, 1.3)));
  p += w * 0.8;
  float n = noise(p) * 0.55;
  p = octave(p, vec2(7.1, 3.7));
  n += noise(p) * 0.15;
  p = octave(p, vec2(1.9, 8.3));
  n += noise(p) * 0.04;
  float s = log(1.0 + exp(7.0 * (3.0 * n + 0.05))) / 7.0;
  return s * s * 1.4 + 0.1 * n;
}

// rings of lift travelling out from each click
float swell(vec2 t) {
  float lift = 0.0;
  for (int i = 0; i < ${MAX_PULSES}; i++) {
    vec4 p = uPulses[i];
    if (p.w <= 0.0) continue;
    float x = (length(t - p.xy) - p.z) / (0.28 + p.z * 0.05);
    lift += exp(-x * x) * p.w;
  }
  return lift;
}

vec4 sculpted(vec2 t) {
  return uSculptOn > 0.5 ? textureLod(uSculpt, t / ${SCULPT_SPAN}.0, 0.0) : vec4(0.0);
}

// flattens the ground nearest the camera to the foreground share
float settle(vec2 world) {
  float depth = dot(vec3(world.x, 0.0, world.y) - uEye, uForward);
  float x = clamp((depth - uNear.x) / max(uNear.y - uNear.x, 1e-3), 0.0, 1.0);
  return mix(uNear.z, 1.0, x * x * x * (x * (x * 6.0 - 15.0) + 10.0));
}
`;

	// bakes ground height (and its detail) for every grid vertex into float textures
	const fieldFragment = /* glsl */ `#version 300 es
${common}
uniform ivec2 uBase;
uniform float uCell;
uniform float uDetail;
layout(location = 0) out vec4 outField;
layout(location = 1) out vec4 outHeight;

void main() {
  vec2 t = vec2(uBase + ivec2(gl_FragCoord.xy)) * uCell;
  vec4 carved = sculpted(t);
  float ring = swell(t);
  float ground = relief(t) + carved.r + ring * 0.14;
  vec2 dp = t * uFrequency * 5.0 + vec2(13.1, 4.7);
  float fine = noise(dp) * 0.6 + noise(octave(dp, vec2(2.3, 6.1))) * 0.3;
  outField = vec4(carved.g, ring, ground, carved.r);
  outHeight = vec4(ground + uDetail * 0.1 * fine, 0.0, 0.0, 1.0);
}`;

	const terrainVertex = (baked: boolean) => /* glsl */ `#version 300 es
#define BAKED ${baked ? 1 : 0}
${common}
uniform sampler2D uField;
uniform ivec2 uOrigin;
uniform ivec2 uCamCell;
uniform vec2 uCamFrac;
uniform float uCell;
uniform int uStride;
uniform float uHeight;
uniform mat4 uViewProj;
out vec2 vTexel;
out vec2 vTerrain;
out float vDepth;
out float vLift;
out vec3 vNormal;

float ground(vec2 t) {
  return relief(t) + swell(t) * 0.14;
}

void main() {
  // one triangle strip per grid row, one instance per row
  ivec2 step = ivec2(gl_VertexID >> 1, gl_InstanceID + (gl_VertexID & 1)) * uStride;
  ivec2 local = uOrigin + step;
  vec2 terrain = vec2(local + uCamCell) * uCell;
  vec2 world = vec2(local) * uCell - uCamFrac;
  float k = settle(world);
#if BAKED
  ivec2 texel = step + 2;
  vec4 c = texelFetch(uField, texel, 0);
  vec4 l = texelFetch(uField, texel - ivec2(1, 0), 0);
  vec4 r = texelFetch(uField, texel + ivec2(1, 0), 0);
  vec4 d = texelFetch(uField, texel - ivec2(0, 1), 0);
  vec4 u = texelFetch(uField, texel + ivec2(0, 1), 0);
  float h = (c.b - c.a) * k + c.a;
  float dx = (l.b - l.a - r.b + r.a) * k + l.a - r.a;
  float dz = (d.b - d.a - u.b + u.a) * k + d.a - u.a;
  vNormal = vec3(dx * uHeight / (2.0 * uCell), 1.0, dz * uHeight / (2.0 * uCell));
  vTexel = vec2(texel) + 0.5;
#else
  float h = ground(terrain) * k;
  float hx = ground(terrain + vec2(0.04, 0.0)) * k;
  float hz = ground(terrain + vec2(0.0, 0.04)) * k;
  vNormal = vec3((h - hx) * uHeight / 0.04, 1.0, (h - hz) * uHeight / 0.04);
  vTexel = vec2(0.0);
#endif
  vec4 clip = uViewProj * vec4(world.x, h * uHeight, world.y, 1.0);
  gl_Position = clip;
  vTerrain = terrain;
  vDepth = clip.w;
  vLift = h * uHeight;
}`;

	const terrainFragment = (baked: boolean) => /* glsl */ `#version 300 es
#define BAKED ${baked ? 1 : 0}
${common}
uniform sampler2D uField;
uniform highp sampler2D uHeightField;
uniform float uDetail;
uniform float uLines;
uniform float uLineWidth;
uniform float uMajor;
uniform vec3 uColor;
uniform float uBrightness;
uniform vec2 uFade;
uniform vec3 uFocus;
uniform vec4 uHeat;
uniform vec4 uLamp;
uniform vec4 uTrace;
uniform vec3 uSun;
uniform float uRefDepth;
uniform float uReveal;
uniform float uLightMode;
uniform float uOpacity;
uniform vec4 uGlitch[3];
uniform float uGlitchSeed;
uniform float uPixel;
in vec2 vTexel;
in vec2 vTerrain;
in float vDepth;
in float vLift;
in vec3 vNormal;
out vec4 outColor;

float smoother(float x) {
  x = clamp(x, 0.0, 1.0);
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

// coverage of a line of the given pixel width; dense lines fade to an even tone
float stroke(float dist, float width, float soft, float density, float crowd) {
  float cover = max(0.0, min(min(width, soft), 0.5 * (width + soft) - dist)) / soft;
  return mix(cover, min(width * density, 1.0) * 0.6, crowd);
}

// quadratic B-spline height and slope from the baked heights
float sampleHeight(vec2 coord, out vec2 slope) {
  vec2 u = coord - 0.5;
  vec2 i = floor(u + 0.5);
  vec2 f = u - i;
  vec3 wx = vec3(0.5 * (0.5 - f.x) * (0.5 - f.x), 0.75 - f.x * f.x, 0.5 * (0.5 + f.x) * (0.5 + f.x));
  vec3 wy = vec3(0.5 * (0.5 - f.y) * (0.5 - f.y), 0.75 - f.y * f.y, 0.5 * (0.5 + f.y) * (0.5 + f.y));
  vec3 dx = vec3(f.x - 0.5, -2.0 * f.x, 0.5 + f.x);
  vec3 dy = vec3(f.y - 0.5, -2.0 * f.y, 0.5 + f.y);
  ivec2 base = ivec2(i) - 1;
  float total = 0.0;
  slope = vec2(0.0);
  for (int y = 0; y < 3; y++) {
    float a = texelFetch(uHeightField, base + ivec2(0, y), 0).r;
    float b = texelFetch(uHeightField, base + ivec2(1, y), 0).r;
    float c = texelFetch(uHeightField, base + ivec2(2, y), 0).r;
    float row = a * wx.x + b * wx.y + c * wx.z;
    total += row * wy[y];
    slope += vec2((a * dx.x + b * dx.y + c * dx.z) * wy[y], row * dy[y]);
  }
  return total;
}

void main() {
  float py = gl_FragCoord.y / uPixel;
  float shift = 0.0;
  float split = 0.0;
  for (int i = 0; i < 3; i++) {
    if (py >= uGlitch[i].x && py < uGlitch[i].y) {
      shift = uGlitch[i].z * uPixel;
      split = uGlitch[i].w * uPixel;
    }
  }
  vec2 spot = vTerrain - dFdx(vTerrain) * shift;
#if BAKED
  vec2 ex = dFdx(vTexel);
  vec2 ey = dFdy(vTexel);
  vec2 coord = vTexel - ex * shift;
  vec2 slope;
  float h = sampleHeight(coord, slope);
  vec4 field = texture(uField, coord / vec2(textureSize(uField, 0)));
  float trail = field.r;
  float ring = field.g;
  float gx = dot(slope, ex) * uLines;
  float gy = dot(slope, ey) * uLines;
#else
  vec2 dp = spot * uFrequency * 5.0 + vec2(13.1, 4.7);
  float ring = swell(spot);
  float h = relief(spot) + ring * 0.14 + uDetail * 0.1 * (noise(dp) * 0.6 + noise(octave(dp, vec2(2.3, 6.1))) * 0.3);
  float trail = 0.0;
  float gx = dFdx(h) * uLines;
  float gy = dFdy(h) * uLines;
#endif

  // contour lines are the level sets of height; every fifth one is a major line
  float lc = h * uLines + 0.5;
  float density = max(sqrt(gx * gx + gy * gy), 1e-5);
  float dist = abs(fract(lc + 0.5) - 0.5) / density;
  float major = uMajor * (1.0 - step(0.5, mod(floor(lc + 0.5), 5.0)));

  vec2 hd = spot - uHeat.xy;
  float heat = exp(-dot(hd, hd) / (uHeat.z * uHeat.z)) * uHeat.w + trail * 0.6;
  float energy = heat + ring;

  float depth = max(vDepth, 0.01);
  float persp = clamp(sqrt(uRefDepth / depth), 0.6, 1.6);
  float width = uLineWidth * persp * (1.0 + 0.6 * major) * (1.0 + 0.45 * min(energy, 1.5));
  float soft = 1.0 + min(uFocus.y * abs(1.0 - uFocus.x / depth), uFocus.z);
  float crowd = smoothstep(0.3, 0.75, density * max(width, soft));
  float cover = stroke(dist, width, soft, density, crowd);
  vec3 cover3 = vec3(cover);
  if (split > 0.0) {
    float offset = split * density;
    cover3.r = stroke(abs(fract(lc + offset + 0.5) - 0.5) / density, width, soft, density, crowd);
    cover3.b = stroke(abs(fract(lc - offset + 0.5) - 0.5) / density, width, soft, density, crowd);
    vec2 block = floor(vec2(gl_FragCoord.x / (uPixel * 26.0), py / 5.0)) + uGlitchSeed * 71.0;
    float drop = fract(sin(dot(block, vec2(12.9898, 78.233))) * 43758.5453);
    cover3 *= drop > 0.82 ? 0.1 : 1.2;
  }

  vec3 normal = normalize(vNormal);
  float sun = clamp(dot(normal, uSun), 0.0, 1.0);
  vec3 toLamp = uLamp.xyz - vec3(vTerrain.x, vLift, vTerrain.y);
  float lampDistance = length(toLamp);
  float lamp = clamp(dot(normal, toLamp / max(lampDistance, 1e-3)), 0.0, 1.0) * uLamp.w / (1.0 + lampDistance * lampDistance * 0.9);
  float level = mix(0.45, 1.05, smoothstep(0.0, 1.1, h)) * mix(0.35, 1.25, sun * sun) * (1.0 + 0.6 * major);
  level += heat * 1.4 + ring * 3.0 + lamp * 1.2;

  float fade = 1.0 - smoother((depth - uFade.x) / max(uFade.y - uFade.x, 1e-3));
  vec3 light = cover3 * level;

  if (uTrace.y > 0.0) {
    float traceWidth = uLineWidth * persp * 1.8;
    float trace = stroke(abs(h - uTrace.x) * uLines / density, traceWidth, soft, density, crowd);
    vec2 td = spot - uTrace.zw;
    light += trace * uTrace.y * mix(0.35, 1.0, exp(-dot(td, td) / 20.0)) * 2.6;
  }
  light *= fade * uBrightness * uReveal;

  if (uLightMode > 0.5) {
    float ink = (1.0 - exp(-max(max(light.r, light.g), light.b) * 1.8)) * 0.92 * uOpacity;
    outColor = vec4(uColor * ink, ink);
    return;
  }

  vec3 color = 1.0 - exp(-uColor * light * 1.8);
  float top = max(max(color.r, color.g), color.b);
  float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  color = max(color + dither / 255.0 * step(0.002, top), 0.0);
  outColor = vec4(color, max(max(color.r, color.g), color.b)) * uOpacity;
}`;

	const markerVertex = /* glsl */ `#version 300 es
${common}
uniform ivec2 uOrigin;
uniform ivec2 uCamCell;
uniform vec2 uCamFrac;
uniform float uSpacing;
uniform int uColumns;
uniform float uHeight;
uniform mat4 uViewProj;
uniform vec2 uView;
uniform float uSize;
uniform float uRefDepth;
uniform vec4 uHeat;
uniform float uTime;
uniform vec4 uGlitch[3];
uniform float uPixel;
out vec2 vCorner;
out float vSize;
out float vGlow;
out float vFrame;
out float vDepth;

void main() {
  ivec2 local = uOrigin + ivec2(gl_InstanceID % uColumns, gl_InstanceID / uColumns);
  ivec2 id = local + uCamCell;
  vec2 terrain = vec2(id) * uSpacing;
  vec2 world = vec2(local) * uSpacing - uCamFrac;
  float ring = swell(terrain);
  float h = (relief(terrain) + ring * 0.14) * settle(world) + sculpted(terrain).r;
  vec4 clip = uViewProj * vec4(world.x, h * uHeight + 0.05, world.y, 1.0);
  uint seed = lattice(id + ivec2(911, 377));
  float a = float(seed & 1023u) / 1023.0;
  float b = float((seed >> 10u) & 1023u) / 1023.0;
  vec2 hd = terrain - uHeat.xy;
  float heat = exp(-dot(hd, hd) / (uHeat.z * uHeat.z)) * uHeat.w;
  float blink = step(0.92, a) * (0.5 + 0.5 * sin(uTime * (1.4 + b * 2.2) + b * 40.0));
  float size = uSize * clamp(sqrt(uRefDepth / max(clip.w, 0.01)), 0.6, 1.3) * (1.0 + 0.4 * heat + 0.35 * blink);
  float frame = max(smoothstep(0.55, 0.95, blink), smoothstep(0.3, 0.8, heat));
  vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vec2 offset = corner * (size * (frame > 0.001 ? 2.6 : 1.0) + 1.5);
  float py = (clip.y / clip.w * 0.5 + 0.5) * uView.y / uPixel;
  float shift = 0.0;
  for (int i = 0; i < 3; i++) {
    if (py >= uGlitch[i].x && py < uGlitch[i].y) shift = uGlitch[i].z;
  }
  clip.xy += (offset + vec2(shift * uPixel, 0.0)) / uView * 2.0 * clip.w;
  gl_Position = clip;
  vCorner = offset;
  vSize = size;
  vFrame = frame;
  vGlow = 0.5 + 0.4 * b + blink * 0.9 + heat * 1.8 + ring * 3.0;
  vDepth = clip.w;
}`;

	const markerFragment = /* glsl */ `#version 300 es
precision highp float;
uniform vec3 uColor;
uniform vec2 uFade;
uniform float uReveal;
uniform float uBrightness;
uniform float uLightMode;
uniform float uOpacity;
uniform float uStyle;
uniform float uPixel;
in vec2 vCorner;
in float vSize;
in float vGlow;
in float vFrame;
in float vDepth;
out vec4 outColor;

float smoother(float x) {
  x = clamp(x, 0.0, 1.0);
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

void main() {
  vec2 a = abs(vCorner);
  float cover;
  if (uStyle < 0.5) {
    float thick = max(0.6 * uPixel, 0.5);
    float across = clamp(vSize - a.x + 0.5, 0.0, 1.0) * clamp(thick - a.y + 0.5, 0.0, 1.0);
    float down = clamp(vSize - a.y + 0.5, 0.0, 1.0) * clamp(thick - a.x + 0.5, 0.0, 1.0);
    cover = max(across, down);
  } else {
    cover = clamp(vSize * 0.42 - length(vCorner) + 0.5, 0.0, 1.0);
  }
  // corner brackets around blinking or heated markers
  if (vFrame > 0.001) {
    float edge = vSize * 2.3;
    float reach = edge * 0.45;
    float line = max(0.5 * uPixel, 0.5);
    float sides = clamp(line - abs(a.x - edge) + 0.5, 0.0, 1.0) * clamp(a.y - edge + reach + 0.5, 0.0, 1.0) * clamp(edge + line - a.y + 0.5, 0.0, 1.0);
    float caps = clamp(line - abs(a.y - edge) + 0.5, 0.0, 1.0) * clamp(a.x - edge + reach + 0.5, 0.0, 1.0) * clamp(edge + line - a.x + 0.5, 0.0, 1.0);
    cover = max(cover, max(sides, caps) * vFrame * 0.8);
  }
  float fade = 1.0 - smoother((vDepth - uFade.x) / max(uFade.y - uFade.x, 1e-3));
  float light = cover * vGlow * fade * fade * uReveal * uBrightness;
  if (uLightMode > 0.5) {
    float ink = (1.0 - exp(-light * 1.8)) * 0.92 * uOpacity;
    outColor = vec4(uColor * ink, ink);
    return;
  }
  vec3 color = 1.0 - exp(-uColor * light * 1.8);
  outColor = vec4(color, max(max(color.r, color.g), color.b)) * uOpacity;
}`;

	const fullscreenVertex = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

	// r: height pressed up by the pointer, g: heat of its trail; both decay
	const sculptFragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uPrevious;
uniform vec4 uSegment;
uniform vec4 uBrush;
uniform vec4 uBurst;
uniform vec2 uDecay;
out vec4 outColor;

vec2 wrapped(vec2 d) {
  return d - ${SCULPT_SPAN}.0 * floor(d / ${SCULPT_SPAN}.0 + 0.5);
}

void main() {
  vec4 previous = texelFetch(uPrevious, ivec2(gl_FragCoord.xy), 0);
  vec2 t = gl_FragCoord.xy / ${SCULPT_SIZE}.0 * ${SCULPT_SPAN}.0;
  vec2 a = wrapped(t - uSegment.xy);
  vec2 ab = uSegment.zw - uSegment.xy;
  float k = clamp(dot(a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
  vec2 d = a - ab * k;
  float g = exp(-dot(d, d) / (uBrush.x * uBrush.x)) * uBrush.w;
  float height = previous.r * uDecay.x;
  height += (uBrush.y - height) * g * uBrush.z;
  float heat = previous.g * uDecay.y;
  heat += (1.0 - heat) * g * uBrush.z;
  vec2 b = wrapped(t - uBurst.xy);
  height += uBurst.w * exp(-dot(b, b) / (uBurst.z * uBurst.z));
  outColor = vec4(height, heat, 0.0, 1.0);
}`;

	const downsampleFragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform vec2 uTarget;
uniform vec2 uTexel;
out vec4 outColor;

void main() {
  vec2 uv = gl_FragCoord.xy / uTarget;
  vec4 color = texture(uSource, uv - uTexel);
  color += texture(uSource, uv + uTexel);
  color += texture(uSource, uv + vec2(uTexel.x, -uTexel.y));
  color += texture(uSource, uv + vec2(-uTexel.x, uTexel.y));
  outColor = min(color * 0.25, vec4(1.0));
}`;

	// separable 9-tap gaussian, taps merged into bilinear reads
	const blurFragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform vec2 uTarget;
uniform vec2 uStep;
out vec4 outColor;

void main() {
  vec2 uv = gl_FragCoord.xy / uTarget;
  vec4 color = texture(uSource, uv) * 0.181862;
  color += (texture(uSource, uv + uStep * 1.423135) + texture(uSource, uv - uStep * 1.423135)) * 0.284316;
  color += (texture(uSource, uv + uStep * 3.326702) + texture(uSource, uv - uStep * 3.326702)) * 0.106598;
  color += (texture(uSource, uv + uStep * 5.242989) + texture(uSource, uv - uStep * 5.242989)) * 0.018156;
  outColor = color;
}`;

	const compositeFragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uBloom0;
uniform sampler2D uBloom1;
uniform sampler2D uBloom2;
uniform sampler2D uBloom3;
uniform vec2 uView;
uniform float uGlow;
uniform float uLightMode;
out vec4 outColor;

void main() {
  vec2 uv = gl_FragCoord.xy / uView;
  vec4 halo = texture(uBloom0, uv) * 0.4;
  halo += texture(uBloom1, uv) * 0.3;
  halo += texture(uBloom2, uv) * 0.2;
  halo += texture(uBloom3, uv) * 0.1;
  if (uLightMode > 0.5) {
    outColor = halo * uGlow * 0.35;
    return;
  }
  vec3 color = halo.rgb * uGlow * 1.6;
  color = color / (1.0 + color);
  outColor = vec4(color, max(max(color.r, color.g), color.b));
}`;

	const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

	const smoother = (x: number) => {
		const t = clamp(x, 0, 1);
		return t * t * t * (t * (t * 6 - 15) + 10);
	};

	// the CPU twin of the shader noise, for picking the ground under the pointer
	const lattice = (x: number, y: number) => {
		let h = (Math.imul(x + 1073741824, 2654435761) + Math.imul(y + 1073741824, 2246822519)) >>> 0;
		h = Math.imul(h ^ (h >>> 15), 739982445) >>> 0;
		h = Math.imul(h ^ (h >>> 12), 695872825) >>> 0;
		return (h ^ (h >>> 15)) >>> 0;
	};

	const corner = (cx: number, cy: number, fx: number, fy: number) => {
		const h = lattice(cx, cy);
		return ((h & 65535) / 32767.5 - 1) * fx + ((h >>> 16) / 32767.5 - 1) * fy;
	};

	const noise = (x: number, y: number) => {
		const [ix, iy] = [Math.floor(x), Math.floor(y)];
		const [fx, fy] = [x - ix, y - iy];
		const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
		const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
		const a = corner(ix, iy, fx, fy);
		const b = corner(ix + 1, iy, fx - 1, fy);
		const d = corner(ix, iy + 1, fx, fy - 1);
		const e = corner(ix + 1, iy + 1, fx - 1, fy - 1);
		const top = a + (b - a) * ux;
		return top + (d + (e - d) * ux - top) * uy;
	};

	const relief = (tx: number, tz: number, frequency: number, morphX: number, morphZ: number) => {
		let px = tx * frequency;
		let pz = tz * frequency;
		const wx = noise(px * 0.42 + morphX, pz * 0.42 + morphZ);
		const wz = noise(px * 0.42 - morphZ + 5.2, pz * 0.42 - morphX + 1.3);
		px += wx * 0.8;
		pz += wz * 0.8;
		let n = noise(px, pz) * 0.55;
		const qx = 1.6 * px - 1.2 * pz + 7.1;
		const qz = 1.2 * px + 1.6 * pz + 3.7;
		n += noise(qx, qz) * 0.15;
		n += noise(1.6 * qx - 1.2 * qz + 1.9, 1.2 * qx + 1.6 * qz + 8.3) * 0.04;
		const s = Math.log(1 + Math.exp(7 * (3 * n + 0.05))) / 7;
		return s * s * 1.4 + 0.1 * n;
	};

	const fineDetail = (tx: number, tz: number, frequency: number) => {
		const px = tx * frequency * 5 + 13.1;
		const pz = tz * frequency * 5 + 4.7;
		return noise(px, pz) * 0.6 + noise(1.6 * px - 1.2 * pz + 2.3, 1.2 * px + 1.6 * pz + 6.1) * 0.3;
	};

	const toRgb = (hex: string) => {
		let h = String(hex || '#ffffff')
			.replace('#', '')
			.trim();
		if (h.length === 3 || h.length === 4) h = [...h.slice(0, 3)].map((c) => c + c).join('');
		const value = parseInt(h.slice(0, 6), 16);
		if (Number.isNaN(value)) return [1, 1, 1];
		return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
	};

	// camera basis from yaw and pitch: forward, right, up
	const orient = (yaw: number, pitch: number) => {
		const cp = Math.cos(pitch);
		const f = [Math.sin(yaw) * cp, -Math.sin(pitch), Math.cos(yaw) * cp];
		const r = [Math.cos(yaw), 0, -Math.sin(yaw)];
		const u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
		return { f, r, u };
	};

	// narrow screens get a wider lens so the terrain still fills them
	const lens = (aspect: number) => clamp(0.4877 / aspect, FOV, 0.6);

	const viewProjection = ({ eye, f, r, u }: Camera, aspect: number, out: Float32Array) => {
		const t = 1 / lens(aspect);
		const nf = 1 / (NEAR - FAR);
		const dot = (a: number[]) => a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2];
		// column-major view and projection
		const view = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r), -dot(u), dot(f), 1];
		const projection = [t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (FAR + NEAR) * nf, -1, 0, 0, 2 * FAR * NEAR * nf, 0];
		for (let column = 0; column < 4; column++)
			for (let row = 0; row < 4; row++) {
				let sum = 0;
				for (let k = 0; k < 4; k++) sum += projection[k * 4 + row] * view[column * 4 + k];
				out[column * 4 + row] = sum;
			}
		return out;
	};

	function link(gl: WebGL2RenderingContext, vertexSource: string, fragmentSource: string): Pass | null {
		const program = gl.createProgram();
		for (const [type, source] of [
			[gl.VERTEX_SHADER, vertexSource],
			[gl.FRAGMENT_SHADER, fragmentSource]
		] as const) {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			gl.deleteProgram(program);
			return null;
		}
		const uniform: Pass['uniform'] = {};
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < count; i++) {
			const { name } = gl.getActiveUniform(program, i)!;
			uniform[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, name);
		}
		return { program, uniform };
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	interface Props {
		/** Line colour, as hex. */
		color?: string;
		/** Contour lines per unit of height, 2 to 80. */
		lineCount?: number;
		/** In px. */
		lineWidth?: number;
		/** Draw every fifth line brighter and thicker. */
		majorLines?: boolean;
		/** Height of the terrain, 0 to 3. */
		elevation?: number;
		/** Share of the height kept nearest the camera, 0 (flat) to 1. */
		foreground?: number;
		/** Size of the hills; higher is broader. */
		scale?: number;
		/** Fine ripples on top of the hills, 0 to 1. */
		detail?: number;
		/** Camera angle above the horizon, 12 to 90 degrees. */
		tilt?: number;
		/** Travel speed over the terrain. */
		speed?: number;
		direction?: TopographyDirection;
		/** How fast the hills reshape themselves. */
		morph?: number;
		/** Bloom around the lines; 0 switches it off. */
		glow?: number;
		/** Blur away from the focus under the pointer, 0 to 1. */
		depthOfField?: number;
		/** How soon the distance fades out, 0 to 1. */
		fog?: number;
		brightness?: number;
		opacity?: number;
		mouseInteraction?: boolean;
		/** Raise the ground under the pointer, trace its contour, or light it. */
		hoverEffect?: TopographyHoverEffect;
		/** In world units; 1 is about a hill's width. */
		mouseRadius?: number;
		mouseStrength?: number;
		/** How long the raised ground takes to settle back, 0 to 1. */
		trail?: number;
		/** How far the camera leans toward the pointer, 0 to 1. */
		parallax?: number;
		/** Send a ring of light out, or push a peak up, where clicked. */
		clickEffect?: TopographyClickEffect;
		/** Survey markers on a grid across the ground. */
		markers?: TopographyMarkers;
		/** Occasional glitch bursts, 0 to 1. */
		glitch?: number;
		/** Raise the terrain out of the ground on mount. */
		intro?: boolean;
		/** Dark lines for light pages. */
		lightMode?: boolean;
		/** Device pixel ratio to render at; the screen's, up to 2, by default. */
		dpr?: number;
		class?: string;
		style?: string;
	}

	let {
		color = '#19b378',
		lineCount = 22,
		lineWidth = 1.2,
		majorLines = true,
		elevation = 1,
		foreground = 0.2,
		scale = 1,
		detail = 0.35,
		tilt = 32,
		speed = 0.25,
		direction = 'forward',
		morph = 0.2,
		glow = 0.6,
		depthOfField = 0.4,
		fog = 0.35,
		brightness = 1,
		opacity = 1,
		mouseInteraction = true,
		hoverEffect = 'lift',
		mouseRadius = 1,
		mouseStrength = 0.6,
		trail = 0.3,
		parallax = 0.5,
		clickEffect = 'pulse',
		markers = 'none',
		glitch = 0,
		intro = true,
		lightMode = false,
		dpr,
		class: className,
		style
	}: Props = $props();

	let host: HTMLDivElement;
	// bumped when a lost context comes back, to build everything again
	let generation = $state(0);
	let wake: (() => void) | undefined;

	const look = $derived({
		color,
		lineCount: clamp(lineCount, 2, 80),
		lineWidth: Math.max(0.2, lineWidth),
		majorLines,
		elevation: clamp(elevation, 0, 3),
		foreground: clamp(foreground, 0, 1),
		scale: clamp(scale, 0.2, 5),
		detail: clamp(detail, 0, 1),
		tilt: clamp(tilt, 12, 90),
		speed,
		direction: DIRECTIONS[direction] ?? DIRECTIONS.forward,
		morph: Math.max(0, morph),
		glow: Math.max(0, glow),
		depthOfField: clamp(depthOfField, 0, 1),
		fog: clamp(fog, 0, 1),
		brightness: Math.max(0, brightness),
		opacity: clamp(opacity, 0, 1),
		mouseInteraction,
		hoverEffect: HOVER_EFFECTS.includes(hoverEffect) ? hoverEffect : 'lift',
		mouseRadius: Math.max(0.1, mouseRadius),
		mouseStrength: Math.max(0, mouseStrength),
		trail: clamp(trail, 0, 1),
		parallax: clamp(parallax, 0, 1),
		clickEffect,
		markers: MARKER_STYLES[markers] ?? -1,
		glitch: clamp(glitch, 0, 1),
		intro,
		lightMode,
		dpr
	});

	$effect(() => {
		void generation;
		return untrack(mount);
	});

	// a sleeping loop has to pick up a prop change
	$effect(() => {
		void look;
		wake?.();
	});

	function mount() {
		const canvas = document.createElement('canvas');
		const pixelRatio = Math.min(look.dpr || devicePixelRatio || 1, 2);
		const gl = canvas.getContext('webgl2', {
			premultipliedAlpha: true,
			antialias: pixelRatio < 1.5,
			depth: true,
			stencil: false,
			powerPreference: 'high-performance'
		});
		if (!gl) return; // no WebGL2: leave the box empty

		// with float targets the heights are baked once per frame instead of per pixel
		const baked = Boolean(gl.getExtension('EXT_color_buffer_float'));
		const terrain = link(gl, terrainVertex(baked), terrainFragment(baked));
		const down = link(gl, fullscreenVertex, downsampleFragment);
		const blur = link(gl, fullscreenVertex, blurFragment);
		const composite = link(gl, fullscreenVertex, compositeFragment);
		const marker = link(gl, markerVertex, markerFragment);
		const fieldPass = baked ? link(gl, fullscreenVertex, fieldFragment) : null;
		const sculptPass = baked ? link(gl, fullscreenVertex, sculptFragment) : null;
		const passes = [terrain, down, blur, composite, marker, fieldPass, sculptPass];
		if (!terrain || !down || !blur || !composite || !marker) {
			for (const pass of passes) if (pass) gl.deleteProgram(pass.program);
			return;
		}
		canvas.setAttribute('aria-hidden', 'true');
		host.append(canvas);

		const vao = gl.createVertexArray();
		const format = baked ? gl.RGBA16F : gl.RGBA8;

		const createTexture = (width: number, height: number, internal: number, wrap: number) => {
			const texture = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texStorage2D(gl.TEXTURE_2D, 1, internal, width, height);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
			return texture;
		};

		const createTarget = (): Target => ({
			texture: null,
			framebuffer: gl.createFramebuffer(),
			depth: null,
			width: 0,
			height: 0
		});

		const allocate = (target: Target, width: number, height: number, withDepth: boolean) => {
			if (target.texture && target.width === width && target.height === height) return;
			if (target.texture) gl.deleteTexture(target.texture);
			target.texture = createTexture(width, height, format, gl.CLAMP_TO_EDGE);
			target.width = width;
			target.height = height;
			gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0);
			if (!withDepth) return;
			target.depth ??= gl.createRenderbuffer();
			gl.bindRenderbuffer(gl.RENDERBUFFER, target.depth);
			gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
			gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, target.depth);
		};

		// half-size copy for the bloom, then a pyramid of blurred levels
		const source = createTarget();
		const levels = Array.from({ length: BLOOM_LEVELS }, () => [createTarget(), createTarget()]);
		const sculpt = sculptPass
			? [0, 1].map(() => {
					const texture = createTexture(SCULPT_SIZE, SCULPT_SIZE, gl.RG16F, gl.REPEAT);
					const framebuffer = gl.createFramebuffer();
					gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
					gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
					gl.clearColor(0, 0, 0, 0);
					gl.clear(gl.COLOR_BUFFER_BIT);
					return { texture, framebuffer };
				})
			: null;
		let sculptIndex = 0;
		const blank = createTexture(1, 1, gl.RGBA8, gl.REPEAT);
		const field = {
			texture: null as WebGLTexture | null,
			heights: null as WebGLTexture | null,
			framebuffer: gl.createFramebuffer(),
			width: 0,
			height: 0
		};

		// grows (never shrinks) so panning does not reallocate every frame
		const reserveField = (width: number, height: number) => {
			if (field.texture && width <= field.width && height <= field.height) return;
			if (field.texture) gl.deleteTexture(field.texture);
			if (field.heights) gl.deleteTexture(field.heights);
			field.width = Math.max(width, Math.ceil(field.width * 1.25), 64);
			field.height = Math.max(height, Math.ceil(field.height * 1.25), 64);
			field.texture = createTexture(field.width, field.height, gl.RGBA16F, gl.CLAMP_TO_EDGE);
			field.heights = createTexture(field.width, field.height, gl.R32F, gl.CLAMP_TO_EDGE);
			gl.bindTexture(gl.TEXTURE_2D, field.heights);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
			gl.bindFramebuffer(gl.FRAMEBUFFER, field.framebuffer);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, field.texture, 0);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, field.heights, 0);
			gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
		};

		const bind = (unit: number, texture: WebGLTexture | null) => {
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.bindTexture(gl.TEXTURE_2D, texture);
		};

		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const matrix = new Float32Array(16);
		const pulseData = new Float32Array(MAX_PULSES * 4);
		const glitchData = new Float32Array(12);
		const glitchClock = { until: 0, next: 1.5, roll: 0, seed: 0 };
		// a seeded generator keeps the glitch pattern the same on every visit
		let entropy = 7919;
		const random = () => {
			entropy = (entropy * 16807) % 2147483647;
			return (entropy - 1) / 2147483646;
		};
		const pulses: Pulse[] = [];
		const pointer = { x: 0, y: 0, inside: false };
		const view = { width: 1, height: 1, ratio: 1, cell: 0.05, cellKey: '' };
		const scene = {
			intro: look.intro && !reduce ? 0 : 1,
			rise: 1,
			travelX: 0,
			travelZ: 0,
			morph: 0,
			yaw: 0,
			pitch: 0,
			yawSpeed: 0,
			pitchSpeed: 0,
			presence: 0,
			focus: ORBIT,
			hit: null as Hit | null,
			brushFrom: null as { x: number; z: number } | null,
			sculptLife: 0,
			burst: null as Pulse | null,
			level: 0,
			trace: 0,
			clock: 0,
			tilt: look.tilt,
			elevation: look.elevation,
			scale: look.scale
		};
		scene.rise = smoother(scene.intro);
		let raf = 0;
		let last = 0;
		let visible = true;
		let quiet = 0;
		let sizedDpr = look.dpr;

		// the camera orbits the origin and backs off until it clears the tallest peaks
		const camera = (): Camera => {
			const pitch = Math.min((scene.tilt * Math.PI) / 180 + scene.pitch, Math.PI / 2 - 1e-4);
			const frame = orient(scene.yaw, pitch);
			const lift = scene.elevation * HEIGHT * scene.rise * 0.18;
			const clearance = scene.elevation * HEIGHT * scene.rise * 1.3 + 0.9;
			const distance = Math.max(ORBIT, (clearance - lift) / Math.sin(pitch));
			return {
				...frame,
				distance,
				eye: [-frame.f[0] * distance, lift - frame.f[1] * distance, -frame.f[2] * distance]
			};
		};

		const rayDirection = (cam: Camera, nx: number, ny: number) => {
			const aspect = view.width / view.height;
			const t = lens(aspect);
			const d = [0, 1, 2].map((i) => cam.f[i] + cam.r[i] * nx * t * aspect + cam.u[i] * ny * t);
			const length = Math.hypot(d[0], d[1], d[2]);
			return d.map((v) => v / length);
		};

		const along = (cam: Camera, d: number[]) => d[0] * cam.f[0] + d[1] * cam.f[1] + d[2] * cam.f[2];

		// view depth where a screen row meets the ground plane
		const groundDepth = (cam: Camera, ny: number) => {
			const d = rayDirection(cam, 0, ny);
			if (d[1] > -1e-3) return Infinity;
			return (cam.eye[1] / -d[1]) * along(cam, d);
		};

		const nearRange = (cam: Camera) => [groundDepth(cam, -1) * 0.9, cam.distance, look.foreground];

		const settleAt = (cam: Camera, near: number[], x: number, z: number) => {
			const depth = (x - cam.eye[0]) * cam.f[0] - cam.eye[1] * cam.f[1] + (z - cam.eye[2]) * cam.f[2];
			return near[2] + (1 - near[2]) * smoother((depth - near[0]) / Math.max(near[1] - near[0], 1e-3));
		};

		// march a ray from the pointer until it dips under the ground, then bisect
		const pick = (cam: Camera, nx: number, ny: number): Hit | null => {
			const d = rayDirection(cam, nx, ny);
			const height = scene.elevation * HEIGHT * scene.rise;
			const frequency = FREQUENCY / scene.scale;
			const near = nearRange(cam);
			const above = (distance: number) => {
				const x = cam.eye[0] + d[0] * distance;
				const z = cam.eye[2] + d[2] * distance;
				const ground = relief(scene.travelX + x, scene.travelZ + z, frequency, scene.morph * 0.37, scene.morph * 0.23);
				return cam.eye[1] + d[1] * distance - ground * height * settleAt(cam, near, x, z);
			};
			let distance = NEAR;
			let gap = above(distance);
			for (let i = 0; i < 200 && distance < FAR * 0.5; i++) {
				const next = distance + Math.max(0.02, gap * 0.4);
				const value = above(next);
				if (value < 0) {
					let [lo, hi] = [distance, next];
					for (let k = 0; k < 10; k++) {
						const mid = (lo + hi) * 0.5;
						if (above(mid) < 0) hi = mid;
						else lo = mid;
					}
					return {
						x: scene.travelX + cam.eye[0] + d[0] * hi,
						y: cam.eye[1] + d[1] * hi,
						z: scene.travelZ + cam.eye[2] + d[2] * hi,
						depth: hi * along(cam, d)
					};
				}
				distance = next;
				gap = value;
			}
			return null;
		};

		// the patch of ground the view can see, so only that much grid is drawn
		const footprint = (cam: Camera, fadeEnd: number) => {
			const ceiling = scene.elevation * HEIGHT * scene.rise * 1.7 + 0.2 + look.mouseStrength;
			const box: Box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, near: Infinity };
			const add = (d: number[], distance: number) => {
				const x = cam.eye[0] + d[0] * distance;
				const z = cam.eye[2] + d[2] * distance;
				box.minX = Math.min(box.minX, x);
				box.maxX = Math.max(box.maxX, x);
				box.minZ = Math.min(box.minZ, z);
				box.maxZ = Math.max(box.maxZ, z);
			};
			for (const nx of [-1.08, 0, 1.08])
				for (const ny of [-1.08, 1.08]) {
					const d = rayDirection(cam, nx, ny);
					const forward = Math.max(along(cam, d), 1e-3);
					let near = NEAR;
					let far = (fadeEnd * 1.05) / forward;
					if (d[1] < -1e-4) {
						near = Math.max(NEAR, (cam.eye[1] - ceiling) / -d[1]);
						far = Math.min(far, cam.eye[1] / -d[1]);
					}
					near = Math.min(near, far);
					add(d, near);
					add(d, far);
					box.near = Math.min(box.near, near * forward);
				}
			return box;
		};

		// the grid is anchored to whole cells of travelled ground so it does not swim
		const grid = (box: Box, cell: number) => {
			const camX = Math.floor(scene.travelX / cell);
			const camZ = Math.floor(scene.travelZ / cell);
			const fracX = scene.travelX - camX * cell;
			const fracZ = scene.travelZ - camZ * cell;
			const k0 = Math.floor((box.minX + fracX) / cell) - 2;
			const m0 = Math.floor((box.minZ + fracZ) / cell) - 2;
			const columns = clamp(Math.ceil((box.maxX + fracX) / cell) + 2 - k0, 1, 4000);
			const rows = clamp(Math.ceil((box.maxZ + fracZ) / cell) + 2 - m0, 1, Math.floor((MAX_CELLS * 1.5) / columns));
			return { cell, camX, camZ, fracX, fracZ, k0, m0, columns, rows };
		};

		const render = () => {
			const cam = camera();
			viewProjection(cam, view.width / view.height, matrix);

			const bottom = groundDepth(cam, -1);
			const top = Math.min(groundDepth(cam, 1), cam.distance * 3.2);
			const horizon = Math.max(top, bottom * 1.6, cam.distance * 1.4);
			const fadeEnd = horizon + (bottom * 1.8 - horizon) * look.fog;
			const fadeStart = fadeEnd * 0.7 + (bottom * 0.7 - fadeEnd * 0.7) * look.fog;
			const box = footprint(cam, fadeEnd);

			// grid cell about 14 px at the nearest ground, within the vertex budget
			const cellKey = `${view.width}x${view.height}@${view.ratio}|${Math.round(scene.tilt / 4)}|${Math.round(scene.elevation * 5)}|${look.fog}`;
			if (cellKey !== view.cellKey) {
				view.cellKey = cellKey;
				const focal = (view.height * view.ratio * 0.5) / lens(view.width / view.height);
				let cell = clamp((14 * Math.max(box.near, 0.5)) / focal, 0.02, 0.4);
				const cells = ((box.maxX - box.minX) * (box.maxZ - box.minZ)) / (cell * cell);
				if (cells > MAX_CELLS) cell *= Math.sqrt(cells / MAX_CELLS);
				view.cell = cell;
			}

			const color = toRgb(look.color);
			const height = scene.elevation * HEIGHT * scene.rise;
			const layout = grid(box, view.cell);
			const near = nearRange(cam);
			const dots = look.markers >= 0 ? grid(box, MARKER_SPACING) : null;
			const touch = scene.hit && look.mouseInteraction ? scene.presence : 0;
			const heatStrength = touch * (0.35 + 0.5 * look.mouseStrength);
			const focusScale = look.depthOfField * view.height * 0.016;
			const reveal = smoother(scene.intro / 0.35);
			const hitX = scene.hit?.x ?? 0;
			const hitZ = scene.hit?.z ?? 0;
			const frequency = FREQUENCY / scene.scale;
			const [morphX, morphZ] = [scene.morph * 0.37, scene.morph * 0.23];

			pulseData.fill(0);
			pulses.forEach((p, i) => {
				pulseData.set([p.x, p.z, p.age * 4.2, Math.exp(-p.age * 1.1) * smoother(p.age / 0.08)], i * 4);
			});

			gl.bindVertexArray(vao);
			if (fieldPass) {
				const width = layout.columns + 7;
				const rows = layout.rows + 7;
				reserveField(width, rows);
				gl.bindFramebuffer(gl.FRAMEBUFFER, field.framebuffer);
				gl.viewport(0, 0, width, rows);
				gl.useProgram(fieldPass.program);
				const f = fieldPass.uniform;
				bind(0, sculpt ? sculpt[sculptIndex].texture : blank);
				gl.uniform1i(f.uSculpt, 0);
				gl.uniform1f(f.uSculptOn, sculpt ? 1 : 0);
				gl.uniform1f(f.uFrequency, frequency);
				gl.uniform2f(f.uMorph, morphX, morphZ);
				gl.uniform4fv(f.uPulses, pulseData);
				gl.uniform2i(f.uBase, layout.k0 - 2 + layout.camX, layout.m0 - 2 + layout.camZ);
				gl.uniform1f(f.uCell, layout.cell);
				gl.uniform1f(f.uDetail, look.detail);
				gl.disable(gl.DEPTH_TEST);
				gl.disable(gl.BLEND);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
			}

			const drawTerrain = (pixel: number, width: number, targetHeight: number, stride: number) => {
				gl.viewport(0, 0, width, targetHeight);
				gl.useProgram(terrain.program);
				const u = terrain.uniform;
				bind(0, fieldPass ? field.texture : blank);
				gl.uniform1i(u.uField, 0);
				bind(1, fieldPass ? field.heights : blank);
				gl.uniform1i(u.uHeightField, 1);
				gl.uniform1f(u.uFrequency, frequency);
				gl.uniform2f(u.uMorph, morphX, morphZ);
				gl.uniform4fv(u.uPulses, pulseData);
				gl.uniform2i(u.uOrigin, layout.k0, layout.m0);
				gl.uniform2i(u.uCamCell, layout.camX, layout.camZ);
				gl.uniform2f(u.uCamFrac, layout.fracX, layout.fracZ);
				gl.uniform1f(u.uCell, layout.cell);
				gl.uniform1i(u.uStride, stride);
				gl.uniform1f(u.uHeight, height);
				gl.uniform3fv(u.uEye, cam.eye);
				gl.uniform3fv(u.uForward, cam.f);
				gl.uniform3fv(u.uNear, near);
				gl.uniform1f(u.uRefDepth, cam.distance);
				gl.uniformMatrix4fv(u.uViewProj, false, matrix);
				gl.uniform1f(u.uDetail, look.detail);
				gl.uniform1f(u.uLines, look.lineCount);
				gl.uniform1f(u.uLineWidth, look.lineWidth * pixel);
				gl.uniform1f(u.uMajor, look.majorLines ? 1 : 0);
				gl.uniform3fv(u.uColor, color);
				gl.uniform1f(u.uBrightness, look.brightness);
				gl.uniform2f(u.uFade, fadeStart, fadeEnd);
				gl.uniform3f(u.uFocus, scene.focus, focusScale * pixel, view.height * 0.03 * pixel);
				gl.uniform4f(u.uHeat, hitX, hitZ, 0.9 * look.mouseRadius, heatStrength);
				gl.uniform4f(u.uLamp, hitX, scene.hit ? scene.hit.y + 1.4 : 0, hitZ, heatStrength);
				gl.uniform4f(u.uTrace, scene.level, scene.trace, hitX, hitZ);
				gl.uniform3fv(u.uSun, SUN);
				gl.uniform1f(u.uReveal, reveal);
				gl.uniform1f(u.uLightMode, look.lightMode ? 1 : 0);
				gl.uniform1f(u.uOpacity, look.opacity);
				gl.uniform4fv(u.uGlitch, glitchData);
				gl.uniform1f(u.uGlitchSeed, glitchClock.seed);
				gl.uniform1f(u.uPixel, pixel);
				gl.enable(gl.DEPTH_TEST);
				gl.depthFunc(gl.LESS);
				gl.disable(gl.BLEND);
				gl.clearColor(0, 0, 0, 0);
				gl.clearDepth(1);
				gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
				gl.drawArraysInstanced(
					gl.TRIANGLE_STRIP,
					0,
					2 * (Math.ceil(layout.columns / stride) + 1),
					Math.ceil(layout.rows / stride)
				);
				if (dots) {
					gl.useProgram(marker.program);
					const m = marker.uniform;
					bind(2, sculpt ? sculpt[sculptIndex].texture : blank);
					gl.uniform1i(m.uSculpt, 2);
					gl.uniform1f(m.uSculptOn, sculpt ? 1 : 0);
					gl.uniform1f(m.uFrequency, frequency);
					gl.uniform2f(m.uMorph, morphX, morphZ);
					gl.uniform4fv(m.uPulses, pulseData);
					gl.uniform3fv(m.uEye, cam.eye);
					gl.uniform3fv(m.uForward, cam.f);
					gl.uniform3fv(m.uNear, near);
					gl.uniform2i(m.uOrigin, dots.k0, dots.m0);
					gl.uniform2i(m.uCamCell, dots.camX, dots.camZ);
					gl.uniform2f(m.uCamFrac, dots.fracX, dots.fracZ);
					gl.uniform1f(m.uSpacing, dots.cell);
					gl.uniform1i(m.uColumns, dots.columns + 1);
					gl.uniform1f(m.uHeight, height);
					gl.uniformMatrix4fv(m.uViewProj, false, matrix);
					gl.uniform2f(m.uView, width, targetHeight);
					gl.uniform1f(m.uSize, 4 * pixel);
					gl.uniform1f(m.uRefDepth, cam.distance);
					gl.uniform4f(m.uHeat, hitX, hitZ, 1.2 * look.mouseRadius, heatStrength);
					gl.uniform1f(m.uTime, scene.clock);
					gl.uniform4fv(m.uGlitch, glitchData);
					gl.uniform1f(m.uPixel, pixel);
					gl.uniform3fv(m.uColor, color);
					gl.uniform2f(m.uFade, fadeStart, fadeEnd);
					gl.uniform1f(m.uReveal, reveal);
					gl.uniform1f(m.uBrightness, look.brightness);
					gl.uniform1f(m.uLightMode, look.lightMode ? 1 : 0);
					gl.uniform1f(m.uOpacity, look.opacity);
					gl.uniform1f(m.uStyle, look.markers);
					gl.depthFunc(gl.LEQUAL);
					gl.depthMask(false);
					gl.enable(gl.BLEND);
					gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
					gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, (dots.columns + 1) * (dots.rows + 1));
					gl.disable(gl.BLEND);
					gl.depthMask(true);
				}
				gl.disable(gl.DEPTH_TEST);
			};

			// bloom: a coarse half-size pass, downsampled and blurred into each level
			const bloom = look.glow > 0.001;
			if (bloom) {
				const width = Math.max(1, Math.round(view.width / 2));
				const targetHeight = Math.max(1, Math.round(view.height / 2));
				allocate(source, width, targetHeight, true);
				levels.forEach((pair, index) => {
					const w = Math.max(1, Math.round(view.width / 2 ** (index + 2)));
					const h = Math.max(1, Math.round(view.height / 2 ** (index + 2)));
					allocate(pair[0], w, h, false);
					allocate(pair[1], w, h, false);
				});
				gl.bindFramebuffer(gl.FRAMEBUFFER, source.framebuffer);
				drawTerrain(0.5, width, targetHeight, 2);
				let from = source;
				for (const [front, back] of levels) {
					gl.bindFramebuffer(gl.FRAMEBUFFER, front.framebuffer);
					gl.viewport(0, 0, front.width, front.height);
					gl.useProgram(down.program);
					bind(0, from.texture);
					gl.uniform1i(down.uniform.uSource, 0);
					gl.uniform2f(down.uniform.uTarget, front.width, front.height);
					gl.uniform2f(down.uniform.uTexel, 1 / from.width, 1 / from.height);
					gl.drawArrays(gl.TRIANGLES, 0, 3);
					gl.useProgram(blur.program);
					gl.uniform1i(blur.uniform.uSource, 0);
					gl.uniform2f(blur.uniform.uTarget, back.width, back.height);
					gl.bindFramebuffer(gl.FRAMEBUFFER, back.framebuffer);
					bind(0, front.texture);
					gl.uniform2f(blur.uniform.uStep, 1 / front.width, 0);
					gl.drawArrays(gl.TRIANGLES, 0, 3);
					gl.bindFramebuffer(gl.FRAMEBUFFER, front.framebuffer);
					bind(0, back.texture);
					gl.uniform2f(blur.uniform.uStep, 0, 1 / back.height);
					gl.drawArrays(gl.TRIANGLES, 0, 3);
					from = front;
				}
			}

			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			drawTerrain(view.ratio, canvas.width, canvas.height, 1);

			if (bloom) {
				gl.viewport(0, 0, canvas.width, canvas.height);
				gl.useProgram(composite.program);
				const c = composite.uniform;
				levels.forEach(([front], index) => {
					bind(index, front.texture);
					gl.uniform1i(c[`uBloom${index}`], index);
				});
				gl.uniform2f(c.uView, canvas.width, canvas.height);
				gl.uniform1f(c.uGlow, look.glow * reveal);
				gl.uniform1f(c.uLightMode, look.lightMode ? 1 : 0);
				gl.enable(gl.BLEND);
				if (look.lightMode) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
				else gl.blendFunc(gl.ONE, gl.ONE);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
				gl.disable(gl.BLEND);
			}
			// unbind so no texture is both read and rendered into next frame
			for (let unit = BLOOM_LEVELS; unit >= 0; unit--) bind(unit, null);
		};

		// ping-pong the sculpt texture: the pointer presses ground up, a peak click bursts it
		const updateSculpt = (dt: number) => {
			if (!sculpt || !sculptPass) return false;
			const brush =
				look.mouseInteraction && look.hoverEffect === 'lift' && scene.presence > 0.001 ? scene.hit : null;
			const burst = scene.burst;
			if (!brush && !burst && scene.sculptLife <= 0) return false;
			const from = scene.brushFrom || brush;
			const read = sculpt[sculptIndex];
			const write = sculpt[1 - sculptIndex];
			gl.bindFramebuffer(gl.FRAMEBUFFER, write.framebuffer);
			gl.viewport(0, 0, SCULPT_SIZE, SCULPT_SIZE);
			gl.useProgram(sculptPass.program);
			const u = sculptPass.uniform;
			bind(0, read.texture);
			gl.uniform1i(u.uPrevious, 0);
			if (brush && from) gl.uniform4f(u.uSegment, from.x, from.z, brush.x, brush.z);
			else gl.uniform4f(u.uSegment, 0, 0, 0, 0);
			gl.uniform4f(
				u.uBrush,
				1.1 * look.mouseRadius,
				0.9 * look.mouseStrength,
				1 - Math.exp(-dt * 7),
				brush ? scene.presence : 0
			);
			if (burst) {
				const before = smoother(burst.age / 0.7);
				burst.age += dt;
				const amount = (smoother(burst.age / 0.7) - before) * 0.9 * Math.max(look.mouseStrength, 0.3);
				gl.uniform4f(u.uBurst, burst.x, burst.z, 1.6 * look.mouseRadius, amount);
				if (burst.age >= 0.7) scene.burst = null;
			} else gl.uniform4f(u.uBurst, 0, 0, 1, 0);
			const tau = 0.25 + 3 * look.trail * look.trail;
			gl.uniform2f(u.uDecay, Math.exp(-dt / tau), Math.exp(-dt / 0.7));
			gl.disable(gl.BLEND);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			sculptIndex = 1 - sculptIndex;
			scene.brushFrom = brush ? { x: brush.x, z: brush.z } : null;
			if (brush || burst) scene.sculptLife = tau * 6;
			else scene.sculptLife -= dt;
			return true;
		};

		const updateGlitch = () => {
			const strength = reduce ? 0 : look.glitch;
			if (strength <= 0) return glitchData.fill(0);
			const clock = scene.clock;
			if (clock >= glitchClock.next && clock >= glitchClock.until) {
				glitchClock.until = clock + 0.1 + random() * 0.22 * (0.5 + strength);
				glitchClock.next = glitchClock.until + (9 - 7.4 * strength) * (0.45 + random() * 1.1);
				glitchClock.roll = 0;
			}
			if (clock >= glitchClock.until) return glitchData.fill(0);
			if (clock < glitchClock.roll) return;
			// up to three horizontal bands, shifted and colour-split
			glitchData.fill(0);
			const count = 1 + Math.floor(random() * 3);
			for (let i = 0; i < count; i++) {
				const band = 3 + random() * random() * view.height * 0.14;
				const y = random() * view.height;
				const shift = (random() - 0.5) * 2 * (10 + 46 * strength);
				glitchData.set([y, y + band, shift, 1 + random() * 3 * strength], i * 4);
			}
			glitchClock.seed = random();
			glitchClock.roll = clock + 0.04 + random() * 0.05;
		};

		const resize = () => {
			sizedDpr = look.dpr;
			view.width = Math.max(1, host.clientWidth);
			view.height = Math.max(1, host.clientHeight);
			view.ratio = Math.min(look.dpr || devicePixelRatio || 1, 2);
			canvas.width = Math.max(1, Math.round(view.width * view.ratio));
			canvas.height = Math.max(1, Math.round(view.height * view.ratio));
			render();
			start();
		};

		const frame = (now: number) => {
			raf = 0;
			if (!visible || document.hidden || gl.isContextLost()) return;
			if (look.dpr !== sizedDpr) resize();
			const dt = last ? clamp((now - last) / 1000, 0, 1 / 20) : 1 / 60;
			last = now;

			if (!look.intro || reduce) scene.intro = 1;
			else if (scene.intro < 1) scene.intro = Math.min(1, scene.intro + dt / INTRO_SECONDS);
			scene.rise = smoother(scene.intro);
			const ease = reduce ? 1 : 1 - Math.exp(-dt / 0.4);
			scene.tilt += (look.tilt - scene.tilt) * ease;
			scene.elevation += (look.elevation - scene.elevation) * ease;
			scene.scale = look.scale;
			scene.clock += dt;
			updateGlitch();

			if (!reduce) {
				scene.travelX += look.direction[0] * look.speed * 0.8 * dt;
				scene.travelZ += look.direction[1] * look.speed * 0.8 * dt;
				scene.morph += look.morph * 0.12 * dt;
			}

			const engaged = pointer.inside && look.mouseInteraction;
			scene.presence +=
				((engaged ? 1 : 0) - scene.presence) * (1 - Math.exp(-dt / (engaged ? 0.18 : 0.45)));

			// the camera leans toward the pointer on a damped spring
			const nx = (pointer.x / view.width) * 2 - 1;
			const ny = 1 - (pointer.y / view.height) * 2;
			const lean = reduce || !engaged ? 0 : look.parallax;
			const targetYaw = nx * lean * 0.09;
			const targetPitch = -ny * lean * 0.045;
			scene.yawSpeed += (38 * (targetYaw - scene.yaw) - 11 * scene.yawSpeed) * dt;
			scene.pitchSpeed += (38 * (targetPitch - scene.pitch) - 11 * scene.pitchSpeed) * dt;
			scene.yaw += scene.yawSpeed * dt;
			scene.pitch += scene.pitchSpeed * dt;

			const cam = camera();
			if (engaged) {
				scene.hit = pick(cam, nx, ny);
				// a jump across the terrain starts a new stroke instead of dragging a ridge
				if (scene.hit && scene.brushFrom) {
					const jump = Math.hypot(scene.hit.x - scene.brushFrom.x, scene.hit.z - scene.brushFrom.z);
					if (jump > 3 * look.mouseRadius) scene.brushFrom = null;
				}
			} else if (scene.presence < 0.002) {
				scene.hit = null;
				scene.brushFrom = null;
			}

			const tracing = scene.hit && look.mouseInteraction && look.hoverEffect === 'trace' ? scene.presence : 0;
			if (scene.hit) {
				const frequency = FREQUENCY / scene.scale;
				const target =
					relief(scene.hit.x, scene.hit.z, frequency, scene.morph * 0.37, scene.morph * 0.23) +
					look.detail * 0.1 * fineDetail(scene.hit.x, scene.hit.z, frequency);
				scene.level =
					scene.trace < 0.01 ? target : scene.level + (target - scene.level) * (1 - Math.exp(-dt / 0.09));
			}
			scene.trace += (tracing - scene.trace) * (1 - Math.exp(-dt / 0.2));

			const focusTarget = scene.hit && look.depthOfField > 0 ? scene.hit.depth : cam.distance;
			scene.focus += (focusTarget - scene.focus) * (1 - Math.exp(-dt / 0.35));

			for (let i = pulses.length - 1; i >= 0; i--) if ((pulses[i].age += dt) > 4) pulses.splice(i, 1);

			const sculpting = updateSculpt(dt);
			render();

			const settling =
				Math.abs(look.tilt - scene.tilt) > 0.01 ||
				Math.abs(look.elevation - scene.elevation) > 1e-4 ||
				Math.abs(scene.yaw - targetYaw) > 1e-4 ||
				Math.abs(scene.pitch - targetPitch) > 1e-4 ||
				Math.abs(scene.yawSpeed) > 1e-4 ||
				Math.abs(scene.pitchSpeed) > 1e-4 ||
				Math.abs(focusTarget - scene.focus) > 1e-3 ||
				Math.abs(tracing - scene.trace) > 1e-3;
			const busy =
				(!reduce && (look.speed !== 0 || look.morph !== 0 || look.glitch > 0 || look.markers >= 0)) ||
				scene.intro < 1 ||
				pulses.length > 0 ||
				sculpting ||
				settling ||
				(scene.presence > 0.001 && scene.presence < 0.999);
			quiet = busy ? 0 : quiet + dt;
			// keep drawing half a second past the last change, then sleep until woken
			if (quiet < 0.5) raf = requestAnimationFrame(frame);
		};

		const start = () => {
			quiet = 0;
			if (raf || !visible || document.hidden) return;
			last = 0;
			raf = requestAnimationFrame(frame);
		};
		wake = start;

		const locate = (event: PointerEvent) => {
			const rect = host.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			return { x, y, inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height };
		};

		// listen on the window so content layered over the background does not block the pointer
		const onMove = (event: PointerEvent) => {
			const { x, y, inside } = locate(event);
			const was = pointer.inside;
			pointer.inside = inside;
			if (inside) Object.assign(pointer, { x, y });
			if (inside || was) start();
		};
		const onDown = (event: PointerEvent) => {
			const { x, y, inside } = locate(event);
			if (!inside) return;
			Object.assign(pointer, { x, y, inside });
			start();
			if (look.glitch > 0 && !reduce) {
				glitchClock.until = scene.clock + 0.16;
				glitchClock.roll = 0;
			}
			if (!look.mouseInteraction || look.clickEffect === 'none') return;
			const hit = pick(camera(), (x / view.width) * 2 - 1, 1 - (y / view.height) * 2);
			if (!hit) return;
			if (look.clickEffect === 'peak' && sculpt) scene.burst = { x: hit.x, z: hit.z, age: 0 };
			else if (look.clickEffect === 'pulse') {
				if (pulses.length >= MAX_PULSES) pulses.shift();
				pulses.push({ x: hit.x, z: hit.z, age: 0 });
			}
		};
		// a lifted finger leaves the terrain
		const onUp = (event: PointerEvent) => {
			if (event.pointerType !== 'touch') return;
			pointer.inside = false;
			start();
		};
		const onLeave = () => {
			pointer.inside = false;
			start();
		};
		const onLost = (event: Event) => event.preventDefault();
		const onRestored = () => generation++;

		const sizes = new ResizeObserver(resize);
		sizes.observe(host);
		const sight = new IntersectionObserver((entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) start();
		});
		sight.observe(host);
		addEventListener('pointermove', onMove, { passive: true });
		addEventListener('pointerdown', onDown, { passive: true });
		addEventListener('pointerup', onUp, { passive: true });
		addEventListener('pointercancel', onUp, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('visibilitychange', start);
		canvas.addEventListener('webglcontextlost', onLost);
		canvas.addEventListener('webglcontextrestored', onRestored);
		resize();

		return () => {
			cancelAnimationFrame(raf);
			wake = undefined;
			sizes.disconnect();
			sight.disconnect();
			removeEventListener('pointermove', onMove);
			removeEventListener('pointerdown', onDown);
			removeEventListener('pointerup', onUp);
			removeEventListener('pointercancel', onUp);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('visibilitychange', start);
			canvas.removeEventListener('webglcontextlost', onLost);
			canvas.removeEventListener('webglcontextrestored', onRestored);
			if (!gl.isContextLost()) {
				for (const target of [source, ...levels.flat()]) {
					gl.deleteTexture(target.texture);
					gl.deleteRenderbuffer(target.depth);
					gl.deleteFramebuffer(target.framebuffer);
				}
				for (const target of sculpt ?? []) {
					gl.deleteTexture(target.texture);
					gl.deleteFramebuffer(target.framebuffer);
				}
				gl.deleteTexture(blank);
				gl.deleteTexture(field.texture);
				gl.deleteTexture(field.heights);
				gl.deleteFramebuffer(field.framebuffer);
				gl.deleteVertexArray(vao);
				for (const pass of passes) if (pass) gl.deleteProgram(pass.program);
				gl.getExtension('WEBGL_lose_context')?.loseContext();
			}
			canvas.remove();
		};
	}
</script>

<div bind:this={host} class={['topography', className]} {style}></div>

<style>
	.topography {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.topography :global(canvas) {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
