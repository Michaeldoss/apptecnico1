import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { Box, ChevronLeft, ChevronRight, Hand, Pause, Play, RotateCcw } from 'lucide-react';
import './print-scene.css';

type Point = [number, number, number];
type Face = { points: Point[]; normal: Point; normals?: Point[]; color: string; film?: [number, number] };
type Camera = { yaw: number; tilt: number };
const initialCamera: Camera = { yaw: 0.54, tilt: 0.31 };
const teal = '#39ccbd';
const lightSteel = '#d5e4e0';
const navy = '#203642';
const graphite = '#304956';

function normal(a: Point, b: Point, c: Point): Point {
  const u = b.map((v, i) => v - a[i]);
  const v = c.map((n, i) => n - a[i]);
  const cross: Point = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const length = Math.hypot(...cross) || 1;
  return [cross[0] / length, cross[1] / length, cross[2] / length];
}

function face(mesh: Face[], points: Point[], color: string, film?: [number, number]) {
  mesh.push({ points, normal: normal(points[0], points[1], points[2]), color, film });
}

function box(
  mesh: Face[],
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: string,
) {
  const radius = Math.min(0.035, Math.min(w, h, d) * 0.19);
  if (Math.min(w, h, d) > 0.095) {
    const center: Point = [x, y, z],
      half: Point = [w / 2, h / 2, d / 2];
    for (const axis of [0, 1, 2]) {
      const u = (axis + 1) % 3,
        v = (axis + 2) % 3;
      const steps = (n: number) => [-half[n], -half[n] + radius, half[n] - radius, half[n]];
      const us = steps(u),
        vs = steps(v);
      for (const side of [-1, 1]) {
        const samples = us.map((p) =>
          vs.map((q) => {
            const raw: Point = [0, 0, 0];
            raw[axis] = half[axis] * side;
            raw[u] = p;
            raw[v] = q;
            const inset = raw.map((value, k) =>
              Math.max(-half[k] + radius, Math.min(half[k] - radius, value)),
            );
            const direction = raw.map((value, k) => value - inset[k]);
            const norm = Math.hypot(...direction);
            const surface = direction.map((value) => value / norm) as Point;
            const point = inset.map((value, k) => center[k] + value + radius * surface[k]) as Point;
            return { point, surface };
          }),
        );
        for (let i = 0; i < 3; i++)
          for (let j = 0; j < 3; j++) {
            const corners = [samples[i][j], samples[i + 1][j], samples[i + 1][j + 1], samples[i][j + 1]];
            mesh.push({
              points: corners.map((corner) => corner.point),
              normal: corners[0].surface,
              normals: corners.map((corner) => corner.surface),
              color,
            });
          }
      }
    }
    return;
  }
  const left = x - w / 2,
    right = x + w / 2,
    low = y - h / 2,
    high = y + h / 2,
    back = z - d / 2,
    front = z + d / 2;
  const a: Point = [left, low, back],
    b: Point = [right, low, back],
    c: Point = [right, high, back],
    e: Point = [left, high, back];
  const f: Point = [left, low, front],
    g: Point = [right, low, front],
    j: Point = [right, high, front],
    k: Point = [left, high, front];
  face(mesh, [a, e, c, b], color);
  face(mesh, [f, g, j, k], color);
  face(mesh, [a, f, k, e], color);
  face(mesh, [b, c, j, g], color);
  face(mesh, [e, k, j, c], color);
  face(mesh, [a, b, g, f], color);
}

// Extrude a metal end plate. Each [z, y] pair follows the silhouette of its folded shell.
function sideCover(mesh: Face[], x: number, width: number, profile: number[][], color: string) {
  const bevel = 0.032;
  const rim = (side: number, inset: boolean): Point[] =>
    profile.map(([z, y]) => [
      x + side * (width / 2 - (inset ? 0 : bevel)),
      inset ? 0.36 + (y - 0.36) * 0.9 : y,
      inset ? z * 0.94 : z,
    ]);
  const outerLeft = rim(-1, false),
    outerRight = rim(1, false);
  for (const side of [-1, 1]) {
    const inset = rim(side, true),
      outer = side === 1 ? outerRight : outerLeft;
    face(mesh, side === 1 ? inset : [...inset].reverse(), color);
    for (let i = 0; i < inset.length; i++) {
      const j = (i + 1) % inset.length;
      face(mesh, [inset[i], inset[j], outer[j], outer[i]], color);
    }
  }
  for (let i = 0; i < outerLeft.length; i++) {
    const j = (i + 1) % outerLeft.length;
    face(mesh, [outerLeft[i], outerLeft[j], outerRight[j], outerRight[i]], color);
  }
}

function roller(
  mesh: Face[],
  x: number,
  y: number,
  z: number,
  width: number,
  radius: number,
  color: string,
) {
  const count = 16;
  const points = (side: number): Point[] =>
    Array.from({ length: count }, (_, i) => {
      const angle = (2 * Math.PI * i) / count;
      return [x + (side * width) / 2, y + radius * Math.cos(angle), z + radius * Math.sin(angle)];
    });
  const a = points(-1),
    b = points(1);
  face(mesh, [...a].reverse(), color);
  face(mesh, b, color);
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    face(mesh, [a[i], a[next], b[next], b[i]], color);
    const radial = (point: Point): Point => [0, (point[1] - y) / radius, (point[2] - z) / radius];
    mesh[mesh.length - 1].normals = [radial(a[i]), radial(a[next]), radial(b[next]), radial(b[i])];
  }
}

function chassis() {
  const mesh: Face[] = [];
  for (const x of [-1.47, 1.47]) {
    box(mesh, x, -1.18, -0.02, 0.27, 0.14, 1.36, graphite);
    for (const z of [-0.5, 0.46]) roller(mesh, x, -1.27, z, 0.2, 0.105, '#202f34');
    box(mesh, x, -0.61, -0.1, 0.19, 1.1, 0.25, lightSteel);
    box(mesh, x + 0.01, -0.59, 0.048, 0.112, 0.89, 0.028, graphite);
  }
  box(mesh, 0, -0.97, -0.32, 2.93, 0.13, 0.12, graphite);
  box(mesh, 0, -0.15, -0.1, 3.85, 0.25, 0.95, '#678084');
  box(mesh, 0, 0.04, -0.12, 4.08, 0.18, 1.13, lightSteel);
  box(mesh, 0, 0.32, -0.46, 3.57, 0.42, 0.3, navy);
  box(mesh, 0, 0.6, -0.45, 3.6, 0.15, 0.33, lightSteel);
  box(mesh, 0, 0.28, -0.07, 3.51, 0.17, 0.28, '#52686c');
  box(mesh, 0, 0.44, -0.03, 3.56, 0.055, 0.055, '#bad3d3');
  box(mesh, 0, 0.535, -0.255, 3.53, 0.035, 0.035, '#62dcce');
  box(mesh, 0, 0.15, 0.2, 3.54, 0.06, 0.46, graphite);
  roller(mesh, 0, 0.118, 0.4, 3.5, 0.096, '#48616b');
  for (const x of [-1.35, -0.9, -0.45, 0, 0.45, 0.9, 1.35]) {
    box(mesh, x, 0.21, 0.19, 0.105, 0.11, 0.19, '#233c46');
    roller(mesh, x, 0.172, 0.275, 0.12, 0.04, '#9badad');
  }
  const section = [
    [-0.66, -0.08],
    [-0.67, 0.58],
    [-0.48, 0.82],
    [-0.13, 0.82],
    [0.28, 0.63],
    [0.58, 0.41],
    [0.59, 0.09],
    [0.41, -0.08],
  ];
  sideCover(mesh, -1.88, 0.36, section, lightSteel);
  sideCover(mesh, 1.88, 0.46, section, lightSteel);
  for (const x of [-2.073, 2.117]) {
    const side = x > 0 ? 1 : -1;
    box(mesh, x, 0.245, 0.0, 0.015, 0.36, 0.76, '#748b8b');
    for (let i = 0; i < 9; i++)
      box(mesh, x + 0.012 * side, 0.23, -0.29 + i * 0.072, 0.012, 0.16, 0.022, navy);
  }
  for (const x of [-1.82, -1.68, 1.69, 1.85]) box(mesh, x, -0.005, 0.53, 0.075, 0.035, 0.024, '#9dafac');
  box(mesh, -1.88, 0.252, 0.599, 0.23, 0.047, 0.011, '#415862');
  for (const x of [-1.96, -1.9, -1.84, -1.78]) box(mesh, x, 0.265, 0.607, 0.022, 0.02, 0.01, teal);
  box(mesh, 1.88, 0.277, 0.597, 0.32, 0.185, 0.027, navy);
  box(mesh, 1.88, 0.292, 0.616, 0.22, 0.075, 0.012, teal);
  box(mesh, 1.78, 0.218, 0.618, 0.025, 0.018, 0.012, '#edb96b');
  roller(mesh, 0, -0.027, -0.81, 2.15, 0.26, '#c8d4c9');
  roller(mesh, 0, -0.027, -0.81, 3.27, 0.049, graphite);
  return mesh;
}

function filmStrip(mesh: Face[]) {
  const edge: [number, number][] = [
    [0.165, 0.24],
    [0.15, 0.41],
    [0.105, 0.54],
    [0.008, 0.66],
    [-0.14, 0.73],
    [-0.38, 0.79],
    [-0.62, 0.85],
    [-0.84, 0.96],
    [-0.98, 1.11],
  ];
  const length = [0];
  for (let i = 1; i < edge.length; i++)
    length.push(length[i - 1] + Math.hypot(edge[i][0] - edge[i - 1][0], edge[i][1] - edge[i - 1][1]));
  for (let i = 0; i < edge.length - 1; i++) {
    const [a, b] = edge[i],
      [c, d] = edge[i + 1];
    face(
      mesh,
      [
        [-1.08, a, b],
        [1.08, a, b],
        [1.08, c, d],
        [-1.08, c, d],
      ],
      '#e2ede6',
      [length[i], length[i + 1]],
    );
    const tangent = (idx: number): Point => {
      const prev = edge[Math.max(0, idx - 1)],
        next = edge[Math.min(edge.length - 1, idx + 1)];
      const dy = next[0] - prev[0],
        dz = next[1] - prev[1],
        length = Math.hypot(dy, dz);
      return [0, dz / length, -dy / length];
    };
    mesh[mesh.length - 1].normals = [tangent(i), tangent(i), tangent(i + 1), tangent(i + 1)];
  }
  return length[length.length - 1];
}

function artwork() {
  const image = document.createElement('canvas');
  image.width = 720;
  image.height = 480;
  const ctx = image.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#d7f5dc';
  ctx.fillRect(0, 0, 720, 480);
  ctx.fillStyle = '#104e56';
  ctx.fillRect(24, 20, 672, 440);
  ctx.save();
  ctx.beginPath();
  ctx.rect(24, 20, 672, 440);
  ctx.clip();
  for (let i = 0; i < 7; i++) {
    ctx.strokeStyle = i % 2 ? '#ff944f' : '#ed6958';
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.ellipse(664, 83, 218 - i * 24, 170 - i * 17, -0.48, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#bbf7d6';
  ctx.font = 'bold 111px Arial, sans-serif';
  ctx.fillText('instalei', 58, 315);
  ctx.fillStyle = '#63dbc5';
  for (let i = 0; i < 4; i++) ctx.fillRect(64 + i * 23, 337, 15, 16);
  ctx.restore();
  return image;
}

const vertexShader = `
attribute vec3 position, normal, color;
attribute vec2 uv;
attribute float surface, moving;
uniform vec4 basis;
uniform vec2 scale;
uniform float carriage;
varying vec3 shadeColor, worldNormal, world;
varying vec2 mapped;
varying float kind;
void main() {
  world=position+vec3(moving*carriage,0.,0.);
  float nearZ=basis.y*world.x+basis.x*world.z;
  float depth=nearZ*basis.z+world.y*basis.w;
  float w=1.-depth/8.8;
  vec2 xy=vec2(basis.x*world.x-basis.y*world.z,world.y*basis.z-nearZ*basis.w);
  gl_Position=vec4(xy*scale+vec2(0.,.17*w),-depth*.105,w);
  worldNormal=normal;shadeColor=color;mapped=uv;kind=surface;
}`;
const fragmentShader = `
precision mediump float;
uniform sampler2D art;
uniform float progress;
uniform vec3 view;
varying vec3 shadeColor, worldNormal, world;
varying vec2 mapped;
varying float kind;
void main() {
  if(kind>1.5){
    float radius=length((mapped-.5)*2.);
    gl_FragColor=vec4(.003,.031,.039,.59*(1.-smoothstep(.16,1.,radius)));
    return;
  }
  vec3 n=normalize(worldNormal);
  if(dot(n,view)<0.)n=-n;
  vec3 p=shadeColor;
  if(kind>.5){
    float v=mapped.y-(1.-progress)*.63;
    p=v<0.?vec3(.86,.94,.86):texture2D(art,vec2(mapped.x,v)).rgb;
  }
  vec3 key=normalize(vec3(-.62,1.15,.77));
  vec3 fill=normalize(vec3(.78,.39,-.64));
  float diffuse=.47+.54*max(0.,dot(n,key))+.22*max(0.,dot(n,fill));
  float spec=pow(max(0.,dot(n,normalize(key+view))),20.);
  float rim=pow(1.-max(0.,dot(n,view)),3.);
  float bounce=.96+clamp((world.y+.66)*.045,-.035,.04);
  vec3 tone=p*diffuse*bounce+vec3(.15,.19,.18)*spec+vec3(.022,.040,.046)*rim;
  gl_FragColor=vec4(tone,1.);
}`;

function head() {
  const mesh: Face[] = [];
  box(mesh, 0, 0.48, 0.05, 0.48, 0.43, 0.44, graphite);
  box(mesh, 0, 0.52, 0.276, 0.41, 0.29, 0.058, teal);
  box(mesh, 0, 0.335, 0.24, 0.33, 0.075, 0.1, '#182e37');
  box(mesh, 0, 0.61, 0.309, 0.29, 0.024, 0.016, '#c1ffe3');
  for (const [i, color] of ['#4edabb', '#f08c7a', '#ffd37b', '#183339'].entries())
    box(mesh, -0.1 + i * 0.067, 0.526, 0.311, 0.039, 0.037, 0.012, color);
  return mesh;
}

function vertices(mesh: Face[], filmLength: number, moving = 0) {
  const buffer: number[] = [];
  for (const f of mesh) {
    const rgb = [1, 3, 5].map((i) => parseInt(f.color.slice(i, i + 2), 16) / 255);
    for (let i = 1; i < f.points.length - 1; i++) {
      for (const corner of [0, i, i + 1]) {
        const u = corner === 1 || corner === 2 ? 1 : 0;
        const v = corner > 1 ? 1 : 0;
        const mapped = f.film ? f.film[v] / filmLength : v;
        buffer.push(
          ...f.points[corner],
          ...(f.normals?.[corner] || f.normal),
          ...rgb,
          u,
          mapped,
          f.film ? 1 : 0,
          moving,
        );
      }
    }
  }
  return buffer;
}

// One static mesh and one texture. Only camera and process uniforms change while dragging or printing.
function createRenderer(node: HTMLCanvasElement) {
  const gl = node.getContext('webgl', {
    alpha: true,
    antialias: true,
    depth: true,
    premultipliedAlpha: false,
    powerPreference: 'low-power',
  });
  if (!gl) return null;
  const program = gl.createProgram();
  const buffer = gl.createBuffer(),
    texture = gl.createTexture();
  const release = () => {
    gl.deleteBuffer(buffer);
    gl.deleteTexture(texture);
    gl.deleteProgram(program);
  };
  if (!program || !buffer || !texture) {
    release();
    return null;
  }
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertexShader],
    [gl.FRAGMENT_SHADER, fragmentShader],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) {
      release();
      return null;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      release();
      return null;
    }
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    release();
    return null;
  }
  gl.useProgram(program);
  const mesh = chassis(),
    filmLength = filmStrip(mesh);
  const floor: number[] = [];
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, -1],
    [1, 1],
    [-1, 1],
  ])
    floor.push(x * 2.75, -1.39, z * 1.62, 0, 1, 0, 0, 0, 0, (x + 1) / 2, (z + 1) / 2, 2, 0);
  const data = new Float32Array(floor.concat(vertices(mesh, filmLength), vertices(head(), filmLength, 1)));
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const stride = 13 * Float32Array.BYTES_PER_ELEMENT;
  let offset = 0;
  for (const [name, size] of [
    ['position', 3],
    ['normal', 3],
    ['color', 3],
    ['uv', 2],
    ['surface', 1],
    ['moving', 1],
  ] as const) {
    const location = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset * 4);
    offset += size;
  }
  const image = artwork();
  if (!image) {
    release();
    return null;
  }
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.uniform1i(gl.getUniformLocation(program, 'art'), 0);
  const basis = gl.getUniformLocation(program, 'basis'),
    scale = gl.getUniformLocation(program, 'scale');
  const carriage = gl.getUniformLocation(program, 'carriage'),
    stage = gl.getUniformLocation(program, 'progress'),
    view = gl.getUniformLocation(program, 'view');
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  return {
    release,
    draw(width: number, height: number, camera: Camera, progress: number) {
      const cy = Math.cos(camera.yaw),
        sy = Math.sin(camera.yaw),
        ct = Math.cos(camera.tilt),
        st = Math.sin(camera.tilt);
      const units = Math.min(width / 5.5, height / 3.35);
      gl.viewport(0, 0, node.width, node.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(scale, (2 * units) / width, (2 * units) / height);
      gl.uniform4f(basis, cy, sy, ct, st);
      gl.uniform3f(view, sy * ct, st, cy * ct);
      gl.uniform1f(stage, progress);
      gl.uniform1f(carriage, 1.25 * Math.sin(progress * Math.PI * 4 + 0.22));
      gl.drawArrays(gl.TRIANGLES, 0, data.length / 13);
    },
  };
}

export default function PrintScene({ activate = false }: { activate?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const camera = useRef<Camera>({ ...initialCamera });
  const startPointer = useRef<{ x: number; y: number; angle: Camera; id: number } | null>(null);
  const redraw = useRef<() => void>(() => {});
  const play = useRef<() => void>(() => {});
  const [supported, setSupported] = useState(true);
  const [active, setActive] = useState(
    () => activate || (typeof window !== 'undefined' && window.matchMedia('(min-width: 761px)').matches),
  );
  const focusOnOpen = useRef(false);
  const [running, setRunning] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const help = useId();

  useEffect(() => {
    if (!active) return;
    const node = canvas.current;
    if (!node) return;
    let renderer: ReturnType<typeof createRenderer> = null;
    try {
      renderer = createRenderer(node);
    } catch {
      setSupported(false);
      return;
    }
    if (!renderer) {
      setSupported(false);
      return;
    }
    if (focusOnOpen.current) node.focus({ preventScroll: true });
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0,
      height = 0,
      frame = 0,
      progress = 1,
      previousTime = 0;
    let printing = false,
      inView = false,
      introduced = false;
    setReducedMotion(mq.matches);
    function requestFrame() {
      if (!frame) frame = window.requestAnimationFrame(render);
    }
    function render(time: number) {
      frame = 0;
      if (!renderer || !width || !height) return;
      if (printing && inView && !document.hidden) {
        if (previousTime) progress = Math.min(1, progress + Math.min(time - previousTime, 120) / 3950);
        previousTime = time;
      } else {
        previousTime = 0;
      }
      renderer.draw(width, height, camera.current, progress);
      if (printing && progress >= 1) {
        printing = false;
        setRunning(false);
      }
      if (printing && inView && !document.hidden) requestFrame();
    }
    function resize() {
      if (!node) return;
      const rect = node.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.7);
      node.width = Math.max(1, Math.round(width * ratio));
      node.height = Math.max(1, Math.round(height * ratio));
      requestFrame();
    }
    redraw.current = requestFrame;
    play.current = () => {
      if (mq.matches) return;
      if (!printing && progress >= 1) progress = 0;
      printing = !printing;
      previousTime = 0;
      setRunning(printing);
      requestFrame();
    };
    const onMotionChange = () => {
      setReducedMotion(mq.matches);
      if (mq.matches) {
        printing = false;
        progress = 1;
        setRunning(false);
        requestFrame();
      }
    };
    function visible(value: boolean) {
      inView = value;
      previousTime = 0;
      if (inView && !introduced) {
        introduced = true;
        if (!mq.matches) {
          progress = 0;
          printing = true;
          setRunning(true);
        }
      }
      requestFrame();
    }
    const observer =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver((entries) => visible(entries[0].isIntersecting), { threshold: 0.18 })
        : null;
    const sizer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
    observer?.observe(node);
    sizer?.observe(node);
    if (!observer) visible(true);
    resize();
    const onContextLost = () => {
      printing = false;
      setRunning(false);
      setSupported(false);
    };
    node.addEventListener('webglcontextlost', onContextLost);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', requestFrame);
    mq.addEventListener('change', onMotionChange);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      node.removeEventListener('webglcontextlost', onContextLost);
      renderer?.release();
      observer?.disconnect();
      sizer?.disconnect();
      mq.removeEventListener('change', onMotionChange);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', requestFrame);
      redraw.current = () => {};
      play.current = () => {};
    };
  }, [active]);

  function turn(step: number) {
    camera.current = { ...camera.current, yaw: camera.current.yaw + step };
    redraw.current();
  }
  function reset() {
    camera.current = { ...initialCamera };
    redraw.current();
  }
  function key(event: KeyboardEvent<HTMLCanvasElement>) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      turn(event.key === 'ArrowLeft' ? -Math.PI / 8 : Math.PI / 8);
    } else if (event.key === 'Home') {
      event.preventDefault();
      reset();
    }
  }
  function down(event: PointerEvent<HTMLCanvasElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    startPointer.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      angle: { ...camera.current },
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent<HTMLCanvasElement>) {
    const start = startPointer.current;
    if (!start || start.id !== event.pointerId) return;
    camera.current = {
      yaw: start.angle.yaw - (event.clientX - start.x) * 0.011,
      tilt: Math.max(0.12, Math.min(0.67, start.angle.tilt + (event.clientY - start.y) * 0.003)),
    };
    redraw.current();
  }
  return (
    <figure className="print-scene">
      <div className="print-scene__stage">
        {active && supported ? (
          <canvas
            ref={canvas}
            tabIndex={0}
            role="img"
            aria-label="Ilustração 3D de uma impressora com cabeçote, trilho e filme"
            aria-describedby={help}
            onKeyDown={key}
            onPointerDown={down}
            onPointerMove={move}
            onLostPointerCapture={() => {
              startPointer.current = null;
            }}
          />
        ) : (
          <img
            className="print-scene__fallback"
            src="/processo/impressao-em-filme.webp"
            width="1000"
            height="538"
            alt="Ilustração do cabeçote sobre o filme impresso"
          />
        )}
        {active && supported && (
          <span className="print-scene__hint" aria-hidden="true">
            <Hand size={13} /> Arraste para girar
          </span>
        )}
      </div>
      <figcaption className="print-scene__caption">
        <div>
          <small>Ilustração 3D do processo</small>
          <strong>Impressão em filme</strong>
        </div>
        {!active && supported && (
          <button
            type="button"
            className="print-scene__activate"
            onClick={() => {
              focusOnOpen.current = true;
              setActive(true);
            }}
          >
            <Box size={15} /> Explorar em 3D
          </button>
        )}
        {active && supported && (
          <div className="print-scene__controls" role="group" aria-label="Controles da ilustração">
            {!reducedMotion && (
              <button
                type="button"
                onClick={() => play.current()}
                title={running ? 'Pausar impressão' : 'Animar impressão'}
                aria-label={running ? 'Pausar impressão' : 'Animar impressão'}
              >
                {running ? <Pause /> : <Play />}
              </button>
            )}
            <button
              type="button"
              title="Girar para a esquerda"
              aria-label="Girar para a esquerda"
              onClick={() => turn(-Math.PI / 8)}
            >
              <ChevronLeft />
            </button>
            <button
              type="button"
              title="Girar para a direita"
              aria-label="Girar para a direita"
              onClick={() => turn(Math.PI / 8)}
            >
              <ChevronRight />
            </button>
            <button
              type="button"
              title="Restaurar ângulo inicial"
              aria-label="Restaurar ângulo inicial"
              onClick={reset}
            >
              <RotateCcw />
            </button>
          </div>
        )}
      </figcaption>
      <span className="print-scene__sr" id={help}>
        Use as setas esquerda e direita para girar e a tecla Home para restaurar o ângulo. Você também pode
        usar os botões abaixo.
      </span>
    </figure>
  );
}
