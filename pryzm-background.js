/*
 * Background by Pryzm — https://pryzm.design
 * Vanilla JS runtime extracted from:
 * https://framer.com/m/PryzmBackground-o5wYCh.js@fuvET9xNhqEw6N71KGD9
 *
 * Yours to use on your own and your clients' sites, and in templates or products
 * you sell. Don't sell this file on its own as a product, or use it to build a
 * competing background generator. Full terms: https://pryzm.design/terms
 */

/**
 * Paste your exported Pryzm look string here:
 * pryzm.design → Export → Embed as code → Framer → Copy look
 */
export const PRYZM_LOOK = "";

export const PRYZM_CONFIG = {
  speed: 1,
  paused: false,
  fps: 0, // 0 = smooth (60fps+), 30 = battery saver
};

const EMBED_FORMAT_VERSION = 1;
const MAX_ANIMATED_INSTANCES = 3;
let animatingCount = 0;

function parseEmbedPayload(raw) {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object") return null;
  if (value.v !== EMBED_FORMAT_VERSION) return null;
  if (typeof value.frag !== "string" || value.frag.length === 0) return null;
  if (!Array.isArray(value.uniforms)) return null;
  if (!Array.isArray(value.palette)) return null;
  if (typeof value.aspect !== "number" || !Number.isFinite(value.aspect)) return null;
  const anim = value.anim;
  if (
    !anim ||
    typeof anim.playing !== "boolean" ||
    typeof anim.speed !== "number" ||
    typeof anim.fps !== "number"
  ) {
    return null;
  }
  return value;
}

export async function decodeEmbedPayload(data) {
  const trimmed = String(data || "").trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{")) return parseEmbedPayload(trimmed);
  try {
    const binary = atob(trimmed);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
    return parseEmbedPayload(await new Response(stream).text());
  } catch {
    return null;
  }
}

export function createEmbedBackground(container, payload, options = {}) {
  const TAU = Math.PI * 2;
  const MAX_DELTA = 0.1;
  const ASCII_CHARSET =
    " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$";
  const ASCII_CHAR_SIZE = 32;

  let speed = options.speed ?? payload.anim.speed;
  let paused = options.paused ?? !payload.anim.playing;
  let fps = options.fps ?? payload.anim.fps;

  container.style.background =
    payload.palette.length > 1
      ? `linear-gradient(135deg, ${payload.palette.join(", ")})`
      : (payload.palette[0] ?? "#000");

  const canvas = document.createElement("canvas");
  canvas.style.display = "block";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  container.appendChild(canvas);

  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
    preserveDrawingBuffer: false,
  });

  function warn(message) {
    try {
      console.warn(`[pryzm-embed] ${message}`);
    } catch {
      // ignore
    }
  }

  if (!gl) {
    canvas.remove();
    return {
      destroy() {},
      setSpeed() {},
      setPaused() {},
      setFps() {},
      rendering: false,
    };
  }

  const context = gl;
  let program = null;
  let buffer = null;
  let atlas = null;
  let attrib = -1;
  let uTime = null;
  let uRes = null;
  let frameHandle = 0;
  let resizeHandle = 0;
  let clock = 0;
  let accumulator = 0;
  let last = 0;
  let onScreen = true;
  let tabVisible = true;
  let contextLost = false;
  let disposed = false;
  let holdsAnimationSlot = false;

  const motionQuery =
    typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  let reduceMotion = motionQuery ? motionQuery.matches : false;

  function compile(type, source) {
    const shader = context.createShader(type);
    if (!shader) return null;
    context.shaderSource(shader, source);
    context.compileShader(shader);
    if (!context.getShaderParameter(shader, context.COMPILE_STATUS)) {
      warn(`shader compile failed: ${context.getShaderInfoLog(shader)}`);
      context.deleteShader(shader);
      return null;
    }
    return shader;
  }

  function buildAtlas() {
    const source = document.createElement("canvas");
    source.width = ASCII_CHARSET.length * ASCII_CHAR_SIZE;
    source.height = ASCII_CHAR_SIZE;
    const ctx = source.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, source.width, source.height);
    ctx.fillStyle = "#ffffff";
    ctx.font = `500 ${Math.round(ASCII_CHAR_SIZE * 0.82)}px "Courier New", Courier, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < ASCII_CHARSET.length; i++) {
      ctx.fillText(ASCII_CHARSET.charAt(i), (i + 0.5) * ASCII_CHAR_SIZE, ASCII_CHAR_SIZE * 0.52);
    }
    const texture = context.createTexture();
    if (!texture) return null;
    context.activeTexture(context.TEXTURE1);
    context.bindTexture(context.TEXTURE_2D, texture);
    context.pixelStorei(context.UNPACK_FLIP_Y_WEBGL, true);
    context.texImage2D(context.TEXTURE_2D, 0, context.RGBA, context.RGBA, context.UNSIGNED_BYTE, source);
    context.pixelStorei(context.UNPACK_FLIP_Y_WEBGL, false);
    context.texParameteri(context.TEXTURE_2D, context.TEXTURE_WRAP_S, context.CLAMP_TO_EDGE);
    context.texParameteri(context.TEXTURE_2D, context.TEXTURE_WRAP_T, context.CLAMP_TO_EDGE);
    context.texParameteri(context.TEXTURE_2D, context.TEXTURE_MIN_FILTER, context.NEAREST);
    context.texParameteri(context.TEXTURE_2D, context.TEXTURE_MAG_FILTER, context.NEAREST);
    return texture;
  }

  function replayUniforms() {
    if (!program) return;
    for (let i = 0; i < payload.uniforms.length; i++) {
      const call = payload.uniforms[i];
      const method = context[call[0]];
      if (typeof method !== "function") continue;
      const location = context.getUniformLocation(program, call[1]);
      if (!location) continue;
      method.call(context, location, ...call.slice(2));
    }
  }

  function setup() {
    const vertex = compile(
      context.VERTEX_SHADER,
      "#version 300 es\nin vec2 p;\nvoid main(){ gl_Position = vec4(p, 0.0, 1.0); }\n"
    );
    const fragment = compile(context.FRAGMENT_SHADER, payload.frag);
    if (!vertex || !fragment) return false;

    const linked = context.createProgram();
    if (!linked) return false;
    context.attachShader(linked, vertex);
    context.attachShader(linked, fragment);
    context.linkProgram(linked);
    context.deleteShader(vertex);
    context.deleteShader(fragment);

    if (!context.getProgramParameter(linked, context.LINK_STATUS)) {
      warn(`program link failed: ${context.getProgramInfoLog(linked)}`);
      context.deleteProgram(linked);
      return false;
    }

    program = linked;
    context.useProgram(program);

    buffer = context.createBuffer();
    context.bindBuffer(context.ARRAY_BUFFER, buffer);
    context.bufferData(context.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), context.STATIC_DRAW);

    attrib = context.getAttribLocation(program, "p");
    if (attrib < 0) return false;
    context.enableVertexAttribArray(attrib);
    context.vertexAttribPointer(attrib, 2, context.FLOAT, false, 0, 0);

    context.enable(context.BLEND);
    context.blendFunc(context.SRC_ALPHA, context.ONE_MINUS_SRC_ALPHA);

    let needsAtlas = false;
    for (let i = 0; i < payload.uniforms.length; i++) {
      if (payload.uniforms[i][1] === "u_asciiAtlas") needsAtlas = true;
    }
    if (needsAtlas) atlas = buildAtlas();

    uTime = context.getUniformLocation(program, "u_time");
    uRes = context.getUniformLocation(program, "u_res");
    replayUniforms();
    return true;
  }

  function draw() {
    if (!program || contextLost) return;
    if (uTime) context.uniform1f(uTime, clock);
    context.drawArrays(context.TRIANGLES, 0, 3);
  }

  function applySize() {
    resizeHandle = 0;
    if (disposed) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(container.clientWidth * ratio));
    const height = Math.max(1, Math.round(container.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    context.viewport(0, 0, width, height);
    if (program) {
      context.useProgram(program);
      if (uRes) context.uniform2f(uRes, width, height);
    }
    draw();
  }

  function requestResize() {
    if (resizeHandle || disposed) return;
    resizeHandle = requestAnimationFrame(applySize);
  }

  function shouldAnimate() {
    return payload.anim.playing && !paused && !reduceMotion && onScreen && tabVisible && !contextLost && !disposed;
  }

  function frame(now) {
    if (!shouldAnimate()) {
      frameHandle = 0;
      return;
    }
    frameHandle = requestAnimationFrame(frame);
    const delta = Math.min((now - last) / 1e3, MAX_DELTA);
    last = now;
    accumulator += delta;
    if (fps > 0 && accumulator < 1 / fps) return;
    clock = (clock + accumulator * speed) % TAU;
    accumulator = 0;
    draw();
  }

  function start() {
    if (frameHandle || !shouldAnimate()) return;
    if (!holdsAnimationSlot) {
      if (animatingCount >= MAX_ANIMATED_INSTANCES) return;
      animatingCount++;
      holdsAnimationSlot = true;
    }
    last = performance.now();
    accumulator = 0;
    frameHandle = requestAnimationFrame(frame);
  }

  function stop() {
    if (holdsAnimationSlot) {
      animatingCount--;
      holdsAnimationSlot = false;
    }
    if (!frameHandle) return;
    cancelAnimationFrame(frameHandle);
    frameHandle = 0;
  }

  const ready = setup();
  applySize();

  const intersection =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver((entries) => {
          onScreen = entries.some((entry) => entry.isIntersecting);
          if (onScreen) start();
          else stop();
        })
      : null;
  intersection?.observe(container);

  const resizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(requestResize) : null;
  resizeObserver?.observe(container);

  function onVisibility() {
    tabVisible = document.visibilityState !== "hidden";
    if (tabVisible) start();
    else stop();
  }

  function onMotionChange() {
    reduceMotion = motionQuery ? motionQuery.matches : false;
    if (reduceMotion) {
      stop();
      draw();
    } else {
      start();
    }
  }

  function onLost(event) {
    event.preventDefault();
    contextLost = true;
    stop();
  }

  function onRestored() {
    contextLost = false;
    program = null;
    if (setup()) {
      applySize();
      start();
    } else {
      warn("context restore failed; leaving the CSS fallback in place");
    }
  }

  document.addEventListener("visibilitychange", onVisibility);
  motionQuery?.addEventListener("change", onMotionChange);
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);

  if (ready) start();

  return {
    destroy() {
      disposed = true;
      stop();
      if (resizeHandle) cancelAnimationFrame(resizeHandle);
      intersection?.disconnect();
      resizeObserver?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      motionQuery?.removeEventListener("change", onMotionChange);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      if (program) context.deleteProgram(program);
      if (buffer) context.deleteBuffer(buffer);
      if (atlas) context.deleteTexture(atlas);
      context.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
    },
    setSpeed(next) {
      speed = next;
    },
    setPaused(next) {
      paused = next;
      if (paused) stop();
      else start();
    },
    setFps(next) {
      fps = next;
    },
    rendering: ready,
  };
}

let activeHandle = null;

export async function mountPryzmBackground(container, look = PRYZM_LOOK, options = PRYZM_CONFIG) {
  if (!container) return null;
  if (activeHandle) {
    activeHandle.destroy();
    activeHandle = null;
  }
  const source = (look || "").trim();
  if (!source) {
    document.body.classList.remove("has-pryzm-bg");
    return null;
  }
  const payload = await decodeEmbedPayload(source);
  if (!payload) {
    console.warn("[pryzm-embed] That look could not be read. Copy it again from pryzm.design.");
    document.body.classList.remove("has-pryzm-bg");
    return null;
  }
  activeHandle = createEmbedBackground(container, payload, options);
  document.body.classList.add("has-pryzm-bg");
  return activeHandle;
}

function init() {
  const container = document.getElementById("pryzm-bg");
  if (!container) return;
  const look = window.PRYZM_LOOK || PRYZM_LOOK;
  mountPryzmBackground(container, look, PRYZM_CONFIG);
  window.PryzmBG = {
    mount: (nextLook, opts) => mountPryzmBackground(container, nextLook, { ...PRYZM_CONFIG, ...opts }),
    destroy: () => {
      activeHandle?.destroy();
      activeHandle = null;
      document.body.classList.remove("has-pryzm-bg");
    },
  };
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
