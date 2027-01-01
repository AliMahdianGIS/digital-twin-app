import { allWallStyles, type WallStyle } from '../../data/wallStyles'
import { hazeSource, lightSource } from '../light/lightShader'
import { createProgram } from '../webgl'
import { BLANK_WALL, DOOR_WALL, FACE_STEP, FACE_VALUES, ROOF, STEPPED_WALL } from './faceTable'
import { FLAT_SLOPE } from './findRoofs'
import { HEIGHT_STEP } from './readTile'
import { PHOTO_LEVELS, PHOTO_PIXELS, PHOTO_SPAN } from './roofPhotos'

/** In the texture with walls and roofs */
export const FACES_PER_ROW = 1024

const STYLES = allWallStyles.length
const WALLS_PER_STYLE = 4

const perStyle = (values: (style: WallStyle) => number[]) => new Float32Array(allWallStyles.flatMap(values))

/** The styles as the shader wants them: four numbers at a time. */
export const wallStyleUniforms = {
  u_wall_colours: perStyle(({ walls }) => walls.flatMap(({ colour, brickwork }) => [...colour, brickwork])),
  u_windows: perStyle(({ bay, window }) => [bay, window.width, window.height, window.sill]),
  u_frames: perStyle(({ frame, cornice }) => [...frame, cornice]),
  u_doors: perStyle(({ door }) => [...door, 0]),
  u_panes: perStyle(({ panes }) => [panes.columns, panes.rows, 0, 0]),
}

/** What both levels of detail need to read the photo. */
const photoSource = `
uniform mediump sampler2DArray u_photos;
uniform vec2 u_photo_starts[${PHOTO_LEVELS}]; // first tile of the square per level
const float SPAN = ${PHOTO_SPAN}.0;
const float EDGE = 1.0 / ${PHOTO_PIXELS}.0;
const vec3 PLAIN_ROOF = vec3(0.55, 0.53, 0.5);

/** The photo at a place, in photo tiles of the coarsest level; alpha 0 where it is not loaded. */
vec4 photoAt(vec2 place, int level) {
  vec2 tile = place * exp2(float(level));
  vec2 inside = tile - u_photo_starts[level];
  if (min(inside.x, inside.y) < EDGE || max(inside.x, inside.y) > SPAN - EDGE) return vec4(0.0);
  vec4 photo = textureLod(u_photos, vec3(tile / SPAN, float(level)), 0.0);
  return photo.a > 0.5 ? vec4(photo.rgb / photo.a, 1.0) : vec4(0.0);
}`

/** Colours and light; shared, so that near and far buildings look alike. */
const colourSource = `
${lightSource}
uniform highp float u_lit; // share of the windows with a lamp on
uniform vec3 u_tint; // saturation, hue turn (radians) and brightness, as for the ground
const float METAL_FROM = 22.0; // metres; larger sloped roofs are halls
const float GRAVEL_FROM = 0.55; // random number of the building; below it, flat roofs are bitumen

/** The same sums as MapLibre's raster layer, so that roofs and ground change alike. */
vec3 tint(vec3 colour) {
  float s = sin(u_tint.y);
  float c = cos(u_tint.y);
  vec3 turn = vec3(2.0 * c + 1.0, -sqrt(3.0) * s - c + 1.0, sqrt(3.0) * s - c + 1.0) / 3.0;
  colour = vec3(dot(colour, turn.xyz), dot(colour, turn.zxy), dot(colour, turn.yzx));
  float grey = (colour.r + colour.g + colour.b) / 3.0;
  colour += (grey - colour) * (u_tint.x > 0.0 ? 1.0 - 1.0 / (1.001 - u_tint.x) : -u_tint.x);
  return colour * u_tint.z;
}

/** Snow slides off steep roofs, and lets a little of them through. */
vec3 withSnow(vec3 roof, float facesUp) {
  return mix(roof, SNOW, u_snow * 0.88 * smoothstep(0.25, 0.65, facesUp));
}

float roofLight(float sunlight) {
  return 0.5 + 0.56 * sunlight;
}

vec3 litWall(vec3 wall, float sunlight, float height) {
  // Walls follow the season half as much as the photo.
  wall = mix(wall, tint(wall), 0.5);
  // Streets get less light than upper floors.
  return wall * (0.55 + 0.7 * sunlight) * mix(0.75, 1.0, smoothstep(0.0, 9.0, height));
}

/** A wall from so far away that its windows, which cover this share of it, blend in. */
vec3 withAverageWindows(vec3 wall, float share) {
  return mix(wall, vec3(0.24, 0.27, 0.29), share * 0.85);
}

/** The same for the light from windows. */
vec3 averageGlow(float share) {
  return vec3(1.0, 0.71, 0.4) * share * u_lit * 0.55;
}

float lightness(vec3 colour) {
  return max(dot(colour, vec3(0.3, 0.59, 0.11)), 0.05);
}

/** In the shade a red roof turns purple in the photo, hence the comparison with green as well. */
float redness(vec3 photo) {
  return smoothstep(0.03, 0.26, max(photo.r - photo.g, 0.6 * (photo.r - photo.b)) / lightness(photo));
}

/** The photo is hazy, and blue in the shade. So it only tells how light and how red a roof is. */
vec3 slopeColour(vec3 photo, float red) {
  float evenLight = mix(clamp(lightness(photo), 0.18, 0.62), 0.36, 0.4);
  vec3 clear = evenLight * mix(vec3(0.99, 1.0, 1.03), vec3(1.42, 0.91, 0.72), red);
  return mix(clear, photo / lightness(photo) * evenLight, 0.2);
}

vec3 flatColour(vec3 photo, bool isGravel) {
  vec3 material = isGravel ? vec3(0.53, 0.52, 0.485) : vec3(0.335, 0.34, 0.345);
  // Without the blue of shadows
  return mix(material * (0.72 + 0.7 * lightness(photo)), min(photo, vec3(photo.r * 1.06 + 0.01)), 0.35);
}

/** How much of the photo itself shows on a roof of this size. */
float photoShare(float size, bool isFlat) {
  return isFlat ? mix(0.12, 0.65, smoothstep(7.0, 24.0, size)) : size > METAL_FROM ? 0.5 : 0.0;
}`

/** For the vertex shaders */
const wallSource = `
uniform vec4 u_wall_colours[${STYLES * WALLS_PER_STYLE}]; // colour, brickwork

/** No two houses are quite the same colour. */
vec4 ownWall(int style, int random) {
  vec4 colour = u_wall_colours[style * ${WALLS_PER_STYLE} + (random & 3)];
  return vec4(colour.rgb * mix(0.88, 1.12, float((random >> 2) & 63) / 63.0), colour.a);
}
`

const vertexSource = `#version 300 es
uniform mat4 u_matrix;
uniform float u_rise; // 0 flat, 1 full height
uniform vec4 u_photo_area; // where the mesh lies, in photo tiles of the coarsest level
uniform vec2 u_metres; // per position step
uniform highp usampler2D u_faces; // two pixels per wall or roof face, see faceTable.ts
uniform vec4 u_windows[${STYLES}]; // distance between windows, width, height, height above the floor
uniform vec4 u_frames[${STYLES}]; // colour, cornice
uniform vec4 u_doors[${STYLES}]; // colour
uniform vec4 u_panes[${STYLES}]; // columns, rows
in vec3 a_position; // x and y in position steps
in float a_along;
in vec3 a_normal;
in uint a_face;
out vec2 v_photo;
out vec2 v_wall; // metres along the wall and above the ground
out vec3 v_normal;
flat out vec4 v_size; // width, height at the start, height at the end, base
flat out vec4 v_build; // peak, storey height, random number, 1 blank or 2 door
flat out vec4 v_colour;
flat out vec4 v_window;
flat out vec4 v_frame;
flat out vec3 v_door;
flat out vec2 v_panes;
out vec3 v_roof; // metres from the sample point, and from the outside of a raised edge
flat out vec4 v_roof_face; // lowest, highest, size, direction
flat out vec4 v_sample; // sample point in photo tiles, and photo tiles per metre
flat out highp int v_tops; // where the heights per column of a stepped wall start, or -1
flat out int v_kind; // 0 other, 1 wall, 2 roof, 3 raised edge of a flat roof
${wallSource}
void main() {
  float height = a_position.z * ${HEIGHT_STEP};
  gl_Position = u_matrix * vec4(a_position.xy, height * u_rise, 1.0);
  // Far away, the small step up is not enough to keep the edge above its roof.
  if (a_face >= 0x80000000u) gl_Position.z -= 0.00002 * gl_Position.w;
  v_photo = u_photo_area.xy + a_position.xy * u_photo_area.zw;
  v_wall = vec2(a_along * ${HEIGHT_STEP}, height);
  v_normal = a_normal;

  bool isEdge = a_face >= 0x80000000u;
  int face = int(a_face & 0x7fffffffu);
  ivec2 pixel = ivec2((face % ${FACES_PER_ROW}) * 2, face / ${FACES_PER_ROW});
  uvec4 size = texelFetch(u_faces, pixel, 0);
  uvec4 build = texelFetch(u_faces, pixel + ivec2(1, 0), 0);
  int flags = int(build.y);
  int style = flags & 15;
  int random = int(build.w);
  v_kind = face == 0 ? 0 : (flags & ${ROOF}) == 0 ? 1 : isEdge ? 3 : 2;
  vec2 samplePoint = vec2(size.xy);
  v_roof = vec3((a_position.xy - samplePoint) * u_metres, a_along * ${HEIGHT_STEP});
  v_roof_face = vec4(
    vec2(size.zw) * ${FACE_STEP},
    float(build.x) * ${FACE_STEP},
    float(build.z) / 65536.0 * 6.2831853
  );
  v_sample = vec4(u_photo_area.xy + samplePoint * u_photo_area.zw, u_photo_area.zw / u_metres);
  v_size = vec4(size) * ${FACE_STEP};
  v_tops = (flags & ${STEPPED_WALL}) != 0 ? int(size.y | (size.z << 16)) : -1;
  v_build = vec4(
    float(build.x) * ${FACE_STEP},
    float(build.z) * ${FACE_STEP},
    float(random) / 65536.0,
    (flags & ${BLANK_WALL}) != 0 ? 1.0 : (flags & ${DOOR_WALL}) != 0 ? 2.0 : 0.0
  );
  v_colour = ownWall(style, random);
  v_window = u_windows[style];
  v_frame = u_frames[style];
  v_door = u_doors[style].rgb;
  v_panes = u_panes[style].xy;
}`

const fragmentSource = `#version 300 es
precision highp float;
in vec2 v_photo;
in vec2 v_wall;
in vec3 v_normal;
flat in vec4 v_size;
flat in vec4 v_build;
flat in vec4 v_colour;
flat in vec4 v_window;
flat in vec4 v_frame;
flat in vec3 v_door;
flat in vec2 v_panes;
in vec3 v_roof;
flat in vec4 v_roof_face;
flat in vec4 v_sample;
flat in highp int v_tops;
flat in int v_kind;
uniform highp usampler2D u_faces;
out vec4 fragColor;

${photoSource}
${colourSource}
${hazeSource}
/** The sharpest photo that is loaded here, up to this level. */
vec4 sharpestPhoto(vec2 place, int best) {
  for (int level = ${PHOTO_LEVELS - 1}; level >= 0; level--) {
    if (level > best) continue;
    vec4 photo = photoAt(place, level);
    if (photo.a > 0.0) return photo;
  }
  return vec4(0.0);
}

/** One colour for a whole roof face, from five places on it. */
vec3 faceColour() {
  vec2 down = vec2(cos(v_roof_face.w), sin(v_roof_face.w));
  float reach = v_roof_face.z * 0.2;
  vec2 sideways = vec2(-down.y, down.x) * reach * v_sample.zw;
  vec2 along = down * reach * 0.6 * v_sample.zw;
  vec3 sum = vec3(0.0);
  vec3 darkest = vec3(9.0);
  vec3 lightest = vec3(-1.0);
  for (int i = 0; i < 5; i++) {
    vec2 offset = i == 0 ? vec2(0.0) : i == 1 ? sideways : i == 2 ? -sideways : i == 3 ? along : -along;
    vec4 photo = sharpestPhoto(v_sample.xy + offset, 2);
    vec3 colour = photo.a > 0.0 ? photo.rgb : PLAIN_ROOF;
    sum += colour;
    if (colour.g < darkest.g) darkest = colour;
    if (colour.g > lightest.g) lightest = colour;
  }
  // Without the extremes: those are shadows, windows and chimneys.
  return (sum - darkest - lightest) / 3.0;
}

float random(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1137) + v_build.z);
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 7.13);
}

/** How much of the pixel lies in a rectangle around 0; soft over the width of one pixel. */
float box(vec2 p, vec2 halfSize, vec2 pixel) {
  vec2 cover = clamp((halfSize - abs(p)) / pixel + 0.5, 0.0, 1.0);
  return cover.x * cover.y;
}

/** Thin lines at every whole number, where half is half their width. */
float lines(float x, float halfWidth, float pixel) {
  return clamp((halfWidth - abs(fract(x + 0.5) - 0.5)) / pixel + 0.5, 0.0, 1.0);
}

vec3 brickwork(vec2 p, vec2 pixel) {
  // Large, soft patches, so that a wall is not one flat colour.
  vec2 patchy = sin(p * vec2(0.9, 1.3) + v_build.z * 40.0) * sin(p.yx * vec2(0.37, 0.53) + v_build.z * 90.0);
  vec3 colour = v_colour.rgb * (1.0 + 0.04 * (patchy.x + patchy.y));
  // Single bricks only from close by.
  float near = v_colour.a * smoothstep(0.045, 0.012, max(pixel.x, pixel.y));
  if (near > 0.0) {
    vec2 bricks = p / vec2(0.22, 0.065);
    bricks.x += 0.5 * mod(floor(bricks.y), 2.0);
    float joint = max(lines(bricks.x, 0.03, pixel.x / 0.22), lines(bricks.y, 0.09, pixel.y / 0.065));
    vec3 brick = colour * (0.86 + 0.28 * random(floor(bricks)));
    colour = mix(colour, mix(brick, vec3(0.62, 0.59, 0.54), joint * 0.45), near);
  }
  return colour;
}

/** Height of a stepped wall at one of its columns. */
float topOf(int column) {
  highp int value = v_tops + column;
  highp int texel = value / 4;
  const highp int WIDTH = ${(FACES_PER_ROW * FACE_VALUES) / 4};
  return float(texelFetch(u_faces, ivec2(texel % WIDTH, texel / WIDTH), 0)[value % 4]) * ${FACE_STEP};
}

vec3 glow = vec3(0.0); // light from the window at this pixel, filled in by wallColour

/** Brick or plaster with windows and doors, before sunlight. */
vec3 wallColour(vec2 p, vec2 pixel) {
  float width = v_size.x;
  float base = v_size.w;
  float peak = v_build.x;
  float storey = v_build.y;
  vec3 wall = brickwork(p, pixel);

  // A darker foot, and a light band under the roof of a level wall.
  float lowestEave = min(v_size.y, v_size.z);
  float foot = base < 1.0 ? clamp((0.45 - p.y) / pixel.y + 0.5, 0.0, 1.0) : 0.0;
  wall *= 1.0 - 0.28 * foot;
  bool isBlank = v_build.w == 1.0;
  if (isBlank || width < 1.5) return wall;
  float band = box(vec2(0.0, p.y - lowestEave + 0.16), vec2(1e3, 0.16), pixel);
  bool isStepped = v_tops >= 0;
  bool isLevel = !isStepped && peak - lowestEave < 0.5 && lowestEave - base > 2.6;
  if (isLevel) wall = mix(wall, v_frame.rgb * 0.92, band * v_frame.a);

  // Whole windows, spread evenly over the wall; topsPerColumn in findWalls.ts counts them the same way.
  float bays = max(1.0, floor((width - 0.2) / v_window.x + 0.35));
  float bay = width / bays;
  vec2 size = vec2(min(v_window.y, bay - 0.5), min(v_window.z, storey - v_window.w - 0.35));
  float sill = v_window.w;
  float column = clamp(floor(p.x / bay), 0.0, bays - 1.0);
  float row = max(0.0, floor(p.y / storey));
  float floorHeight = row * storey;
  float eave = isStepped ? topOf(int(column)) : mix(v_size.y, v_size.z, (column + 0.5) / bays);
  vec2 cell = vec2(bay, storey);
  vec2 at = vec2(p.x - (column + 0.5) * bay, p.y - floorHeight);
  bool fits = floorHeight + sill + size.y + 0.12 < eave && floorHeight + sill > base && size.x > 0.45;

  // One small window in the top of a gable.
  float highestEave = max(v_size.y, v_size.z);
  bool isGable = !isStepped && peak - highestEave > 2.2 && highestEave - lowestEave < 1.0 && width > 3.2;
  if (!fits && isGable && p.y > highestEave) {
    fits = true;
    at = vec2(p.x - width * 0.5, p.y - highestEave);
    size = vec2(0.8, 1.05);
    sill = 0.3;
    cell = vec2(1e3); // never repeats, so there is no average to fade to
  }

  // Long buildings have a door every few windows.
  float doorStep = min(bays, 5.0);
  bool isDoor = v_build.w == 2.0 && row == 0.0 && base < 1.0 && bay > 1.3 && eave > 2.2 &&
    mod(column, doorStep) == floor(v_build.z * doorStep);
  if (isDoor) {
    fits = true;
    sill = 0.08;
    size = vec2(1.0, min(2.5, min(storey, eave) - 0.25));
  }
  if (!fits) return wall;

  vec2 middle = at - vec2(0.0, sill + size.y * 0.5);
  float opening = box(middle, size * 0.5, pixel);
  float surround = box(middle, size * 0.5 + 0.09, pixel);
  // Stone under the window, and a row of upright bricks above it.
  float ledge = box(at - vec2(0.0, sill - 0.13), vec2(size.x * 0.5 + 0.14, 0.05), pixel);
  float lintel = box(at - vec2(0.0, sill + size.y + 0.19), vec2(size.x * 0.5 + 0.14, 0.1), pixel);

  float chance = random(vec2(column, row) + 3.0);
  vec2 inside = middle / size + 0.5; // 0 to 1 across the opening
  // Panes mirror more sky towards the top; some have curtains.
  vec3 glass = mix(vec3(0.11, 0.13, 0.15), vec3(0.36, 0.42, 0.47), 0.15 + 0.5 * inside.y * chance + 0.2 * chance);
  float curtain = step(0.62, chance) * step(0.5 + 0.35 * random(vec2(row, column)), inside.y);
  glass = mix(glass, vec3(0.6, 0.57, 0.51), 0.55 * curtain);
  vec2 bars = inside * v_panes;
  vec2 barWidth = 0.025 * v_panes / size;
  vec2 barPixel = pixel * v_panes / size;
  float bar = max(lines(bars.x, barWidth.x, barPixel.x), lines(bars.y, barWidth.y, barPixel.y));
  // From far away thin bars only make the glass a little lighter.
  bar = mix(bar, 0.12, smoothstep(0.25, 0.6, max(barPixel.x, barPixel.y)));
  vec3 filled = mix(glass, v_frame.rgb, bar);
  // Each window has its own moment to go on, and its own kind of lamp.
  float lit = clamp((u_lit - random(vec2(column, row) + 17.0)) * 20.0, 0.0, 1.0);
  float lamp = random(vec2(row, column) + 29.0);
  glow = mix(vec3(1.0, 0.6, 0.26), vec3(1.0, 0.84, 0.6), lamp) * (0.5 + 0.5 * fract(lamp * 7.0));
  glow *= lit * (1.0 - bar) * (1.0 - 0.45 * curtain) * (0.7 + 0.3 * inside.y);

  if (isDoor) {
    // A window above the door lets light into the hall.
    float fanlight = clamp((at.y - 2.05) / pixel.y + 0.5, 0.0, 1.0);
    vec2 panel = vec2(abs(at.x) - 0.25, mod(at.y - 0.25, 0.9) - 0.4);
    float relief = box(panel, vec2(0.15, 0.32), pixel);
    filled = mix(v_door * (1.0 - 0.25 * relief), glass, fanlight);
    glow *= fanlight;
    ledge = 0.0;
  }

  vec3 result = mix(wall, wall * 0.8, lintel * v_colour.a);
  result = mix(result, vec3(0.66, 0.64, 0.6), ledge * 0.8);
  // The glass lies back in the wall, so the top edge throws a shadow on it.
  float shade = 1.0 - 0.35 * smoothstep(0.2, 0.0, size.y * 0.5 - middle.y);
  result = mix(mix(result, v_frame.rgb, surround), filled * shade, opening);

  // Where windows get smaller than pixels, show their average instead of flicker.
  vec2 detail = pixel / cell;
  float far = smoothstep(0.35, 0.9, max(detail.x, detail.y));
  float share = size.x * size.y / (cell.x * cell.y);
  glow = mix(glow * opening, averageGlow(share), far);
  return mix(result, withAverageWindows(wall, share), far);
}

/** Soft, irregular patches, from 0 to 1. */
float patches(vec2 p) {
  vec2 cell = floor(p);
  vec2 t = fract(p);
  t = t * t * (3.0 - 2.0 * t);
  return mix(
    mix(random(cell), random(cell + vec2(1.0, 0.0)), t.x),
    mix(random(cell + vec2(0.0, 1.0)), random(cell + vec2(1.0, 1.0)), t.x),
    t.y
  );
}

/** Rows of tiles or slates from gutter to ridge; metal on large halls. */
vec3 slopedRoof(vec3 colour, vec3 photo, vec3 normal, vec2 p, vec2 pixel) {
  float size = v_roof_face.z;
  float red = redness(colour);
  vec3 clear = slopeColour(colour, red);
  float wide = max(pixel.x, pixel.y);

  if (size > METAL_FROM) {
    float seam = lines(p.x / 0.6, 0.04, pixel.x / 0.6) * smoothstep(0.35, 0.1, pixel.x);
    return mix(clear, photo, photoShare(size, false)) * (1.0 - 0.2 * seam);
  }

  // Steep grey roofs in the old city are mostly slate, the others have clay tiles.
  bool isSlate = normal.z < 0.55 && red < 0.3;
  vec2 tileSize = isSlate ? vec2(0.26, 0.2) : vec2(0.24, 0.33);
  vec2 tile = p / tileSize;
  if (isSlate) tile.x += 0.5 * mod(floor(tile.y), 2.0);
  vec2 inside = fract(tile);
  vec2 tilePixel = pixel / tileSize;
  float near = 1.0 - smoothstep(0.25, 0.8, max(tilePixel.x, tilePixel.y));
  vec3 result = clear * (0.93 + 0.14 * patches(p * vec2(0.5, 0.35)));
  if (near > 0.0) {
    float relief = 0.16 * (random(floor(tile)) - 0.5);
    // Each row lies over the one below and throws a shadow on it.
    relief -= 0.32 * smoothstep(0.8, 1.0, inside.y) - 0.05;
    relief += isSlate ? -0.2 * lines(tile.x, 0.03, tilePixel.x) : 0.13 * cos(6.2831853 * inside.x);
    result *= 1.0 + near * relief;
  }

  float slopeLength = (v_roof_face.y - v_roof_face.x) / max(length(normal.xy), 0.05);
  float moss = smoothstep(0.55, 0.85, patches(p * 0.9 + 7.0)) * smoothstep(2.5, 0.3, p.y);
  result *= mix(vec3(1.0), vec3(0.82, 0.88, 0.74), 0.5 * moss);
  if (slopeLength > 1.5 && size > 2.0) {
    float ridge = clamp((p.y - slopeLength + 0.2) / pixel.y + 0.5, 0.0, 1.0);
    float gutter = clamp((0.13 - p.y) / pixel.y + 0.5, 0.0, 1.0);
    float visible = 1.0 - smoothstep(0.2, 0.7, wide);
    result = mix(result, clear * (0.84 - 0.2 * lines(p.x / 0.4, 0.05, pixel.x / 0.4)), ridge * visible);
    result = mix(result, vec3(0.47, 0.48, 0.49), gutter * visible);
  }
  return result;
}

/** Gravel or bitumen; large roofs keep more of the photo, which shows what stands on them. */
vec3 flatRoof(vec3 colour, vec3 photo, vec2 p, vec2 pixel) {
  float size = v_roof_face.z;
  float wide = max(pixel.x, pixel.y);
  bool isGravel = v_build.z > GRAVEL_FROM;
  vec3 result = flatColour(colour, isGravel);
  result *= 0.93 + 0.14 * patches(p * 0.5);
  if (isGravel) {
    result *= 1.0 + 0.22 * (random(floor(p / 0.05)) - 0.5) * smoothstep(0.05, 0.015, wide);
  } else {
    result *= 1.0 - 0.16 * lines(p.x, 0.02, pixel.x) * smoothstep(0.35, 0.1, wide);
  }
  // Places where water stood
  result *= 1.0 - 0.1 * smoothstep(0.6, 0.8, patches(p * 0.23 + 3.0));
  return mix(result, photo, photoShare(size, true));
}

/** Zinc or concrete around a flat roof, with a dark line on the inside. */
vec3 roofEdge(float across, float pixel) {
  vec3 colour = v_build.z * 7.0 - floor(v_build.z * 7.0) > 0.5 ? vec3(0.58, 0.58, 0.57) : vec3(0.42, 0.43, 0.44);
  return colour * (1.0 - 0.5 * clamp((across - 0.25) / pixel + 0.5, 0.0, 1.0));
}

void main() {
  // The GPU can only compare with the next pixel outside branches.
  vec2 photoPixel = v_photo * ${PHOTO_PIXELS}.0;
  float stretch = sqrt(length(dFdx(photoPixel)) * length(dFdy(photoPixel)));
  vec2 wallPixel = max(fwidth(v_wall), 1e-4);
  float acrossPixel = max(fwidth(v_roof.z), 1e-4);
  vec3 normal = normalize(v_normal);
  // On a roof: metres sideways, and up from the gutter along the slope.
  vec2 down = vec2(cos(v_roof_face.w), sin(v_roof_face.w));
  bool isFlat = normal.z > ${FLAT_SLOPE};
  vec2 onRoof = vec2(
    dot(v_roof.xy, vec2(-down.y, down.x)),
    isFlat ? dot(v_roof.xy, down) : (v_wall.y - v_roof_face.x) / max(length(normal.xy), 0.05)
  );
  vec2 roofPixel = max(fwidth(onRoof), 1e-4);

  float sunlight = sunlightOn(normal);

  vec3 colour;
  if (v_kind == 1) {
    vec3 wall = wallColour(v_wall, wallPixel);
    colour = litWall(wall, sunlight, v_wall.y);
  } else if (v_kind == 2) {
    vec3 even = faceColour();
    // Only large roofs show the photo itself.
    vec4 photo = vec4(0.0);
    if (v_roof_face.z > 7.0) {
      photo = sharpestPhoto(v_photo, clamp(int(floor(0.5 - log2(max(stretch, 1e-6)))), 0, ${PHOTO_LEVELS - 1}));
    }
    vec3 detail = photo.a > 0.0 ? photo.rgb : even;
    vec3 roof = isFlat ? flatRoof(even, detail, onRoof, roofPixel) : slopedRoof(even, detail, normal, onRoof, roofPixel);
    colour = withSnow(tint(roof), normal.z) * roofLight(sunlight);
  } else if (v_kind == 3) {
    colour = withSnow(roofEdge(v_roof.z, acrossPixel), 1.0) * roofLight(sunlight);
  } else {
    colour = withSnow(PLAIN_ROOF, normal.z) * roofLight(sunlight);
  }
  fragColor = vec4(inHaze(colour * lightAt(v_photo, v_wall.y) + glow), 1.0);
}`

// In the distance: one colour per wall or roof, worked out per corner. Passing little on to the
// fragment shader matters most, as there are more triangles than the GPU has time for.
const farVertexSource = `#version 300 es
precision highp float;
uniform mat4 u_matrix;
uniform float u_rise;
uniform vec4 u_photo_area;
uniform highp usampler2D u_faces;
uniform vec4 u_windows[${STYLES}];
in vec3 a_position;
in vec3 a_normal;
in uint a_face;
out vec4 v_colour; // and the share of the photo
out vec3 v_photo; // place in the photo and light
${photoSource}
${colourSource}
${wallSource}
void main() {
  float height = a_position.z * ${HEIGHT_STEP};
  gl_Position = u_matrix * vec4(a_position.xy, height * u_rise, 1.0);
  vec3 normal = normalize(a_normal);
  float sunlight = sunlightOn(normal);

  int face = int(a_face & 0x7fffffffu);
  ivec2 pixel = ivec2((face % ${FACES_PER_ROW}) * 2, face / ${FACES_PER_ROW});
  uvec4 size = texelFetch(u_faces, pixel, 0);
  uvec4 build = texelFetch(u_faces, pixel + ivec2(1, 0), 0);
  int flags = int(build.y);
  int random = int(build.w);
  bool isRoof = face == 0 || (flags & ${ROOF}) != 0;

  vec3 colour;
  vec3 glow = vec3(0.0);
  float share = 0.0;
  if (isRoof) {
    vec2 place = u_photo_area.xy + vec2(size.xy) * u_photo_area.zw;
    vec4 sharp = photoAt(place, 1);
    vec4 photo = sharp.a > 0.0 ? sharp : photoAt(place, 0);
    vec3 seen = photo.a > 0.0 && face != 0 ? photo.rgb : PLAIN_ROOF;
    float metres = float(build.x) * ${FACE_STEP};
    bool isFlat = normal.z > ${FLAT_SLOPE};
    colour = isFlat ? flatColour(seen, float(random) / 65536.0 > GRAVEL_FROM) : slopeColour(seen, redness(seen));
    colour = withSnow(tint(colour), normal.z) * roofLight(sunlight);
    share = photo.a > 0.0 && face != 0 ? photoShare(metres, isFlat) : 0.0;
  } else {
    int style = flags & 15;
    vec4 window = u_windows[style];
    float storey = float(build.z) * ${FACE_STEP};
    bool hasWindows = (flags & ${BLANK_WALL}) == 0 && size.x > uint(${1.5 / FACE_STEP});
    float windows = hasWindows ? window.y * window.z / (window.x * storey) : 0.0;
    glow = averageGlow(windows);
    colour = litWall(withAverageWindows(ownWall(style, random).rgb, windows), sunlight, height);
  }
  v_photo = vec3(u_photo_area.xy + a_position.xy * u_photo_area.zw, roofLight(sunlight));
  v_colour = vec4(colour * lightAt(v_photo.xy, height) + glow, share);
}`

const farFragmentSource = `#version 300 es
precision highp float;
in vec4 v_colour;
in vec3 v_photo;
out vec4 fragColor;
${photoSource}
${colourSource}
${hazeSource}
void main() {
  vec3 colour = v_colour.rgb;
  if (v_colour.a > 0.2) {
    vec4 sharp = photoAt(v_photo.xy, 1);
    vec4 photo = sharp.a > 0.0 ? sharp : photoAt(v_photo.xy, 0);
    if (photo.a > 0.0) colour = mix(colour, withSnow(tint(photo.rgb), 1.0) * v_photo.z * u_light, v_colour.a);
  }
  fragColor = vec4(inHaze(colour), 1.0);
}`

/** Both programs use the same attributes at the same places, so that they can share vertex arrays. */
export const ATTRIBUTES = { a_position: 0, a_along: 1, a_normal: 2, a_face: 3 }

export const createNearProgram = (gl: WebGL2RenderingContext) =>
  createProgram(gl, 'Building', vertexSource, fragmentSource, ATTRIBUTES)

export const createFarProgram = (gl: WebGL2RenderingContext) =>
  createProgram(gl, 'Far building', farVertexSource, farFragmentSource, ATTRIBUTES)
