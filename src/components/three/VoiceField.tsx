"use client";

/**
 * "Voice field": a plane of dots in perspective. Every few seconds a call goes
 * out and sends a ripple across the field, lifting and tinting the dots it
 * passes. Clicking or tapping the area sends your own ripple, and the camera
 * drifts gently with the pointer.
 *
 * Built to stay light:
 * - one draw call (THREE.Points with a small shader), a few thousand points;
 * - pauses when scrolled off-screen or when the tab is hidden;
 * - with "reduce motion" on, draws a single still frame;
 * - without WebGL it renders nothing and the page looks as before.
 */

import { useEffect, useRef, useState } from "react";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  PerspectiveCamera,
  Plane,
  Points,
  Raycaster,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
} from "three";

type Tone = "neutral" | "accent";

const RIPPLES = 5;

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform vec4 uRipples[${RIPPLES}];
  uniform float uSize;
  uniform float uPixelRatio;
  attribute float aSeed;
  varying float vLift;
  varying float vDepth;

  void main() {
    vec3 p = position;

    // A slow, quiet swell so the field never looks frozen.
    float swell = sin(p.x * 0.32 + uTime * 0.55 + aSeed) * 0.10
                + cos(p.z * 0.38 + uTime * 0.42) * 0.10;

    // Ripples: a travelling ring that fades as it spreads.
    float lift = 0.0;
    for (int i = 0; i < ${RIPPLES}; i++) {
      vec4 r = uRipples[i];
      float age = uTime - r.z;
      if (r.w <= 0.0 || age < 0.0) continue;
      float d = distance(p.xz, r.xy);
      float band = d - age * 2.4;
      float ring = exp(-band * band * 1.6) * cos(band * 2.6);
      lift += ring * exp(-age * 0.42) * r.w;
    }

    p.y += swell + lift * 0.85;
    vLift = clamp(lift, 0.0, 1.0);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * uPixelRatio * (1.0 + vLift * 1.1) * (10.0 / -mv.z);
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uBase;
  uniform vec3 uAccent;
  uniform float uOpacity;
  varying float vLift;
  varying float vDepth;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    if (dot(c, c) > 0.25) discard;          // round dots
    float t = smoothstep(0.04, 0.55, vLift);
    vec3 col = mix(uBase, uAccent, t);
    float fog = smoothstep(30.0, 9.0, vDepth); // fade into the distance
    gl_FragColor = vec4(col, (0.32 + t * 0.68) * fog * uOpacity);
  }
`;

function readColors(tone: Tone) {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return tone === "accent"
    ? { base: v("--accent-ink", "#0f6b63"), accent: v("--accent", "#0f766e"), opacity: 0.9 }
    : { base: v("--ink-3", "#8a8883"), accent: v("--accent", "#0f766e"), opacity: 0.85 };
}

export default function VoiceField({
  tone = "neutral",
  className,
  interactive = true,
}: {
  tone?: Tone;
  className?: string;
  /** Pointer parallax and click/tap ripples. */
  interactive?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const small = window.matchMedia("(max-width: 640px)").matches;

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: false, alpha: true, powerPreference: "low-power" });
    } catch {
      return; // No WebGL: leave the area empty.
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75));
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    host.appendChild(renderer.domElement);

    const scene = new Scene();
    const camera = new PerspectiveCamera(42, 1, 0.1, 60);
    const baseCam = new Vector3(0, 3.1, 9.5);
    camera.position.copy(baseCam);
    const lookAt = new Vector3(0, 0, -3);
    camera.lookAt(lookAt);

    // Grid of points on the ground plane.
    const cols = small ? 64 : 120;
    const rows = small ? 40 : 64;
    const width = small ? 18 : 30;
    const depth = 22;
    const positions = new Float32Array(cols * rows * 3);
    const seeds = new Float32Array(cols * rows);
    let i = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        positions[i * 3] = (c / (cols - 1) - 0.5) * width;
        positions[i * 3 + 1] = 0;
        positions[i * 3 + 2] = 5 - (r / (rows - 1)) * depth;
        seeds[i] = Math.random() * Math.PI * 2;
        i++;
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setAttribute("aSeed", new BufferAttribute(seeds, 1));

    const colors = readColors(tone);
    const ripples = Array.from({ length: RIPPLES }, () => new Vector4(0, 0, -100, 0));
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uRipples: { value: ripples },
        uSize: { value: small ? 2.6 : 2.4 },
        uPixelRatio: { value: renderer.getPixelRatio() },
        uBase: { value: new Color(colors.base) },
        uAccent: { value: new Color(colors.accent) },
        uOpacity: { value: colors.opacity },
      },
    });
    scene.add(new Points(geometry, material));

    // Loop state (the loop itself is set up further down).
    let running = false;
    let onScreen = true;
    let raf = 0;

    // Ripple bookkeeping.
    let time = 0;
    let nextSlot = 0;
    const addRipple = (x: number, z: number, strength = 1) => {
      ripples[nextSlot].set(x, z, time, strength);
      nextSlot = (nextSlot + 1) % RIPPLES;
    };
    const randomRipple = () => {
      // Keep automatic calls in the visible middle band of the field.
      addRipple((Math.random() - 0.5) * width * 0.7, -1 - Math.random() * 9, 0.75 + Math.random() * 0.35);
    };

    // Sizing.
    const resize = () => {
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    // Colours follow light/dark mode.
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    const recolor = () => {
      const c = readColors(tone);
      material.uniforms.uBase.value.set(c.base);
      material.uniforms.uAccent.value.set(c.accent);
      if (!running) renderer.render(scene, camera);
    };
    scheme.addEventListener("change", recolor);

    // Pointer: gentle parallax, and tap/click to send a ripple.
    const pointer = new Vector2(0, 0);
    const target = host.parentElement ?? host;
    const raycaster = new Raycaster();
    const ground = new Plane(new Vector3(0, 1, 0), 0);
    const hit = new Vector3();
    const onMove = (e: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -(((e.clientY - rect.top) / rect.height) * 2 - 1));
    };
    const onDown = (e: PointerEvent) => {
      // Ignore clicks on links, buttons and other controls.
      if ((e.target as HTMLElement).closest("a,button,input,select,textarea,label,img")) return;
      const rect = host.getBoundingClientRect();
      const ndc = new Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -(((e.clientY - rect.top) / rect.height) * 2 - 1));
      raycaster.setFromCamera(ndc, camera);
      if (raycaster.ray.intersectPlane(ground, hit)) addRipple(hit.x, hit.z, 1.2);
      if (!running) renderer.render(scene, camera);
    };
    if (interactive && !reduceMotion) {
      window.addEventListener("pointermove", onMove, { passive: true });
      target.addEventListener("pointerdown", onDown);
    }

    // Loop: runs only while visible on screen and the tab is in front.
    let last = performance.now();
    let sinceRipple = 0;
    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      time += dt;
      sinceRipple += dt;
      if (sinceRipple > 1.7) {
        sinceRipple = 0;
        randomRipple();
      }
      material.uniforms.uTime.value = time;

      // Ease the camera toward the pointer.
      camera.position.x += (baseCam.x + pointer.x * 0.9 - camera.position.x) * 0.04;
      camera.position.y += (baseCam.y + pointer.y * 0.35 - camera.position.y) * 0.04;
      camera.lookAt(lookAt);

      renderer.render(scene, camera);
      raf = requestAnimationFrame(frame);
    };
    const start = () => {
      if (running || reduceMotion || !onScreen || document.hidden) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    const io = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      if (onScreen) start();
      else stop();
    });
    io.observe(host);
    const onVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVisibility);

    // First frame: a few ripples already under way, so even a still frame has shape.
    time = 6;
    ripples[0].set(-width * 0.18, -4, 3.2, 1);
    ripples[1].set(width * 0.2, -7, 4.6, 0.9);
    ripples[2].set(0, -2, 5.4, 0.8);
    nextSlot = 3;
    material.uniforms.uTime.value = time;
    renderer.render(scene, camera);
    // Reveal on the next frame so the fade-in transition runs.
    const reveal = requestAnimationFrame(() => setReady(true));
    start();

    return () => {
      stop();
      cancelAnimationFrame(reveal);
      io.disconnect();
      ro.disconnect();
      scheme.removeEventListener("change", recolor);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerdown", onDown);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [tone, interactive]);

  return (
    <div
      ref={hostRef}
      aria-hidden
      className={className}
      style={{ opacity: ready ? 1 : 0, transition: "opacity 900ms ease-out" }}
    />
  );
}
