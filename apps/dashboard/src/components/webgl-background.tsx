import { useEffect, useRef } from "react";

/**
 * Signature backdrop: a mouse-reactive aurora/nebula field rendered with raw
 * WebGL2 (no dependencies). Deep-space navy base with drifting emerald/purple
 * fbm clouds and a faint starfield. Pauses when the tab is hidden and renders
 * a single static frame under prefers-reduced-motion.
 */

const VERT = `#version 300 es
in vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`;

const FRAG = `#version 300 es
precision highp float;

uniform vec2  u_res;
uniform float u_time;
uniform vec2  u_mouse;   // -1..1, smoothed
uniform float u_pointer; // 0..1 pointer activity envelope
out vec4 outColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0, amp = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += amp * noise(p);
    p = rot * p * 2.03 + vec2(11.7, 5.1);
    amp *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 p = (gl_FragCoord.xy - 0.5 * u_res) / u_res.y;

  // Mouse parallax — subtle, weighted toward pointer activity
  vec2 mp = u_mouse * 0.08 * (0.4 + 0.6 * u_pointer);
  p += mp;

  // Aurora bands: domain-warped fbm, two color fields
  vec2 q = vec2(fbm(p * 1.4 + vec2(u_time * 0.015, 0.0)),
                fbm(p * 1.4 + vec2(5.2, 1.3) - vec2(u_time * 0.012, 0.0)));
  vec2 r = vec2(fbm(p * 1.4 + 2.2 * q + vec2(1.7, 9.2) + u_time * 0.02),
                fbm(p * 1.4 + 2.2 * q + vec2(8.3, 2.8) - u_time * 0.018));
  float f = fbm(p * 1.4 + 2.5 * r);

  // Vertical falloff so the field concentrates mid-frame
  float band = smoothstep(1.15, 0.15, abs(p.y - 0.08 - 0.18 * sin(p.x * 2.2 + u_time * 0.05)));
  float aurora = pow(clamp(f * band * 1.6, 0.0, 1.0), 1.6);

  // Palette: deep navy base -> emerald + purple aurora
  vec3 base   = vec3(0.008, 0.012, 0.035);
  vec3 green  = vec3(0.05, 0.85, 0.55);
  vec3 purple = vec3(0.42, 0.20, 0.95);
  vec3 col = base;
  col += green  * aurora * (0.55 + 0.45 * r.x);
  col += purple * aurora * (0.35 + 0.65 * (1.0 - r.y)) * 0.8;

  // Faint vignette to keep UI contrast
  col *= 1.0 - 0.35 * dot(p * p, vec2(0.55, 1.0));

  // Starfield — hashed cells, twinkle via time
  vec2 sp = gl_FragCoord.xy / u_res * vec2(u_res.x / u_res.y, 1.0) * 60.0;
  vec2 cell = floor(sp);
  vec2 fpos = fract(sp) - 0.5;
  float star = step(0.992, hash(cell));
  float tw = 0.6 + 0.4 * sin(u_time * 1.7 + hash(cell + 7.0) * 6.2831);
  float d = length(fpos);
  col += vec3(0.8, 0.95, 1.0) * star * tw * smoothstep(0.09, 0.0, d) * 0.5;

  outColor = vec4(col, 1.0);
}
`;

export default function WebGLBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl2", {
      antialias: false,
      alpha: false,
      powerPreference: "low-power",
    });
    if (!gl) {
      canvas.style.display = "none";
      return;
    }

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.warn("WebGL shader:", gl.getShaderInfoLog(sh));
        return null;
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) {
      canvas.style.display = "none";
      return;
    }
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      canvas.style.display = "none";
      return;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    const loc = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, "u_res");
    const uTime = gl.getUniformLocation(prog, "u_time");
    const uMouse = gl.getUniformLocation(prog, "u_mouse");
    const uPointer = gl.getUniformLocation(prog, "u_pointer");

    let mx = 0,
      my = 0,
      tmx = 0,
      tmy = 0,
      pointer = 0,
      tPointer = 0,
      lastMove = 0;
    let raf = 0;
    let running = true;
    let start = performance.now();
    let last = start;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.floor(canvas.clientWidth * dpr);
      const h = Math.floor(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const onMove = (e: PointerEvent) => {
      tmx = (e.clientX / window.innerWidth) * 2 - 1;
      tmy = -((e.clientY / window.innerHeight) * 2 - 1);
      tPointer = 1;
      lastMove = performance.now();
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    const draw = (now: number) => {
      if (!running) return;
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      const t = (now - start) / 1000;

      // Smooth mouse + pointer-activity envelope (decays after 4s idle)
      const k = 1 - Math.exp(-dt * 4);
      mx += (tmx - mx) * k;
      my += (tmy - my) * k;
      const target = now - lastMove > 4000 ? 0 : 1;
      tPointer += (target - tPointer) * (1 - Math.exp(-dt * 1.5));
      pointer += (tPointer - pointer) * (1 - Math.exp(-dt * 2));

      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, t);
      gl.uniform2f(uMouse, mx, my);
      gl.uniform1f(uPointer, pointer);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      raf = requestAnimationFrame(draw);
    };

    const onVis = () => {
      if (document.hidden) {
        running = false;
        cancelAnimationFrame(raf);
      } else if (!running) {
        running = true;
        last = performance.now();
        raf = requestAnimationFrame(draw);
      }
    };
    document.addEventListener("visibilitychange", onVis);

    if (reduced) {
      // One static frame, no loop
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, 4.2);
      gl.uniform2f(uMouse, 0, 0);
      gl.uniform1f(uPointer, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else {
      raf = requestAnimationFrame(draw);
    }

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVis);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteBuffer(buf);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 w-full h-full pointer-events-none"
      style={{ zIndex: 0 }}
    />
  );
}
