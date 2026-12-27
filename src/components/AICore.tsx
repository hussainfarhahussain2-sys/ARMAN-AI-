import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import type { VoiceState } from "../lib/types";

interface AICoreProps {
  voiceState: VoiceState;
  getInputLevel: () => number;
  getOutputLevel: () => number;
  getFrequencyBins: () => Uint8Array | null;
  size?: "hero" | "compact";
  containerClassName?: string;
}

interface StatePalette {
  primary: THREE.Color;
  secondary: THREE.Color;
  accent: THREE.Color;
  spinBoost: number;
  bloomStrength: number;
}

const PALETTES: Record<VoiceState, StatePalette> = {
  idle: {
    primary: new THREE.Color("#00f0ff"),
    secondary: new THREE.Color("#3b82f6"),
    accent: new THREE.Color("#9333ea"),
    spinBoost: 0.85,
    bloomStrength: 0.52,
  },
  listening: {
    primary: new THREE.Color("#00ffd5"),
    secondary: new THREE.Color("#0ea5e9"),
    accent: new THREE.Color("#6366f1"),
    spinBoost: 1.35,
    bloomStrength: 0.65,
  },
  speaking: {
    primary: new THREE.Color("#22d3ee"),
    secondary: new THREE.Color("#60a5fa"),
    accent: new THREE.Color("#c084fc"),
    spinBoost: 1.75,
    bloomStrength: 0.78,
  },
  thinking: {
    primary: new THREE.Color("#a855f7"),
    secondary: new THREE.Color("#3b82f6"),
    accent: new THREE.Color("#00f0ff"),
    spinBoost: 2.15,
    bloomStrength: 0.72,
  },
  connecting: {
    primary: new THREE.Color("#38bdf8"),
    secondary: new THREE.Color("#818cf8"),
    accent: new THREE.Color("#c084fc"),
    spinBoost: 1.6,
    bloomStrength: 0.62,
  },
  muted: {
    primary: new THREE.Color("#64748b"),
    secondary: new THREE.Color("#475569"),
    accent: new THREE.Color("#7c3aed"),
    spinBoost: 0.45,
    bloomStrength: 0.3,
  },
  error: {
    primary: new THREE.Color("#f43f5e"),
    secondary: new THREE.Color("#c026d3"),
    accent: new THREE.Color("#fb923c"),
    spinBoost: 0.65,
    bloomStrength: 0.6,
  },
};

const BG_COLOR_HEX = 0x060913;

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function AICore({
  voiceState,
  getInputLevel,
  getOutputLevel,
  getFrequencyBins,
  size = "hero",
  containerClassName,
}: AICoreProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<VoiceState>(voiceState);
  const getInputRef = useRef(getInputLevel);
  const getOutputRef = useRef(getOutputLevel);
  const getBinsRef = useRef(getFrequencyBins);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    stateRef.current = voiceState;
  }, [voiceState]);

  useEffect(() => {
    getInputRef.current = getInputLevel;
    getOutputRef.current = getOutputLevel;
    getBinsRef.current = getFrequencyBins;
  }, [getInputLevel, getOutputLevel, getFrequencyBins]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const isSoftwareGl = detectSoftwareWebGL();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.22;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(BG_COLOR_HEX, 1);

    const canvasEl = renderer.domElement;
    canvasEl.style.display = "block";
    canvasEl.style.width = "100%";
    canvasEl.style.height = "100%";
    canvasEl.setAttribute("aria-label", "ARMAN AI high-definition 3D WebGL core");
    container.innerHTML = "";
    container.appendChild(canvasEl);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BG_COLOR_HEX);

    // Studio environment reflection for realistic metallic & crystal specular highlights
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    const initRect = container.getBoundingClientRect();
    const initW = Math.max(120, Math.floor(initRect.width || 320));
    const initH = Math.max(120, Math.floor(initRect.height || 320));

    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.1, 100);
    camera.position.set(0, 0, size === "hero" ? 4.45 : 4.1);
    camera.lookAt(0, 0, 0);

    // 3-Point Command Center Studio Lighting
    const hemiLight = new THREE.HemisphereLight(0x7dd3fc, 0x1e1b4b, 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 2.2);
    keyLight.position.set(4, 5, 5);
    scene.add(keyLight);

    const cyanPointLight = new THREE.PointLight(0x00f0ff, 3.2, 12);
    cyanPointLight.position.set(-2.8, 1.8, 2.6);
    scene.add(cyanPointLight);

    const purplePointLight = new THREE.PointLight(0xa855f7, 2.8, 12);
    purplePointLight.position.set(2.8, -1.8, 2.2);
    scene.add(purplePointLight);

    // Root hero assembly
    const coreAssembly = new THREE.Group();
    scene.add(coreAssembly);

    // Track disposable resources
    const disposables: Array<{ dispose: () => void }> = [envRT];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    // Volumetric atmospheric halo plane behind core
    const haloGeo = track(new THREE.PlaneGeometry(5.8, 5.8));
    const haloMat = track(
      new THREE.ShaderMaterial({
        uniforms: {
          uPrimary: { value: PALETTES.idle.primary.clone() },
          uAccent: { value: PALETTES.idle.accent.clone() },
          uEnergy: { value: 0.1 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uPrimary;
          uniform vec3 uAccent;
          uniform float uEnergy;
          varying vec2 vUv;
          void main() {
            vec2 d = vUv - 0.5;
            float dist = length(d) * 2.0;
            float inner = exp(-dist * dist * 3.8);
            float outer = exp(-dist * dist * 1.45);
            vec3 col = mix(uPrimary, uAccent, smoothstep(0.05, 0.85, dist));
            float alpha = (inner * (0.28 + uEnergy * 0.28) + outer * (0.12 + uEnergy * 0.12)) * smoothstep(1.0, 0.2, dist);
            gl_FragColor = vec4(col * alpha * 1.5, alpha);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.position.z = -1.6;
    scene.add(haloMesh);

    // 1. Inner Quantum Singularity Plasma Sphere (Custom GLSL Shader)
    const plasmaGeo = track(new THREE.IcosahedronGeometry(0.62, 5));
    const plasmaMat = track(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uEnergy: { value: 0.08 },
          uPrimary: { value: PALETTES.idle.primary.clone() },
          uSecondary: { value: PALETTES.idle.secondary.clone() },
          uAccent: { value: PALETTES.idle.accent.clone() },
        },
        vertexShader: `
          uniform float uTime;
          uniform float uEnergy;
          varying vec3 vNormal;
          varying vec3 vViewPos;
          varying float vWave;

          void main() {
            float wave = sin(position.x * 5.4 + uTime * 2.1)
                       * cos(position.y * 5.1 - uTime * 1.7)
                       * sin(position.z * 5.6 + uTime * 1.9);
            float ripple = sin(length(position.xy) * 9.0 - uTime * 3.4) * 0.35;
            vWave = wave + ripple;
            vec3 displaced = position + normal * (wave * (0.032 + uEnergy * 0.095));
            vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
            vViewPos = -mvPosition.xyz;
            vNormal = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uEnergy;
          uniform vec3 uPrimary;
          uniform vec3 uSecondary;
          uniform vec3 uAccent;
          varying vec3 vNormal;
          varying vec3 vViewPos;
          varying float vWave;

          void main() {
            vec3 viewDir = normalize(vViewPos);
            float fresnel = pow(1.0 - max(0.0, dot(viewDir, vNormal)), 2.4);
            float vein = smoothstep(-0.2, 0.55, vWave);
            vec3 deepCore = mix(vec3(0.02, 0.05, 0.14), uSecondary * 0.75, 0.55 + uEnergy * 0.35);
            vec3 plasma = mix(deepCore, uPrimary * 1.35, vein * (0.62 + uEnergy * 0.38));
            plasma = mix(plasma, uAccent * 1.4, fresnel * 0.55);
            plasma += vec3(0.85, 0.97, 1.0) * pow(fresnel, 3.6) * (0.6 + uEnergy * 0.8);
            gl_FragColor = vec4(plasma, 1.0);
          }
        `,
      })
    );
    const plasmaMesh = new THREE.Mesh(plasmaGeo, plasmaMat);
    coreAssembly.add(plasmaMesh);

    // 2. Outer Faceted Iridescent Crystal Shell + Neural Wireframe Lattice
    const shellGeo = track(new THREE.IcosahedronGeometry(0.84, 2));
    const shellMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xdbeafe,
        metalness: 0.12,
        roughness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        iridescence: 1.0,
        iridescenceIOR: 1.45,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      })
    );
    const shellMesh = new THREE.Mesh(shellGeo, shellMat);
    shellMesh.renderOrder = 2;
    coreAssembly.add(shellMesh);

    const cageEdgesGeo = track(new THREE.EdgesGeometry(shellGeo, 1));
    const cageEdgesMat = track(
      new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
      })
    );
    const cageLines = new THREE.LineSegments(cageEdgesGeo, cageEdgesMat);
    cageLines.scale.setScalar(1.012);
    coreAssembly.add(cageLines);

    // Unique vertices on shell for InstancedMesh neural nodes
    const posAttr = shellGeo.attributes.position;
    const uniqueVerts: THREE.Vector3[] = [];
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const vz = posAttr.getZ(i);
      let exists = false;
      for (let j = 0; j < uniqueVerts.length; j++) {
        if (
          Math.abs(uniqueVerts[j].x - vx) < 0.01 &&
          Math.abs(uniqueVerts[j].y - vy) < 0.01 &&
          Math.abs(uniqueVerts[j].z - vz) < 0.01
        ) {
          exists = true;
          break;
        }
      }
      if (!exists) {
        uniqueVerts.push(new THREE.Vector3(vx, vy, vz));
      }
    }

    const nodeGeo = track(new THREE.SphereGeometry(0.022, 12, 12));
    const nodeMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xe0f7ff,
      })
    );
    const nodesInstanced = new THREE.InstancedMesh(nodeGeo, nodeMat, uniqueVerts.length);
    const _dummy = new THREE.Object3D();
    for (let i = 0; i < uniqueVerts.length; i++) {
      _dummy.position.copy(uniqueVerts[i]).multiplyScalar(1.015);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      nodesInstanced.setMatrixAt(i, _dummy.matrix);
    }
    nodesInstanced.instanceMatrix.needsUpdate = true;
    nodesInstanced.computeBoundingSphere();
    shellMesh.add(nodesInstanced);

    // 3. Precision Machined Gyroscopic Gimbal Rings
    const gimbalGroup1 = new THREE.Group();
    const ring1Mat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0x1e293b,
        metalness: 0.94,
        roughness: 0.16,
        anisotropy: 0.85,
        clearcoat: 1.0,
        emissive: new THREE.Color(0x00f0ff),
        emissiveIntensity: 0.25,
      })
    );
    const ring1Geo = track(new THREE.TorusGeometry(1.18, 0.024, 24, 128));
    const ring1Mesh = new THREE.Mesh(ring1Geo, ring1Mat);
    gimbalGroup1.add(ring1Mesh);

    const filament1Mat = track(
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.9,
      })
    );
    const filament1Geo = track(new THREE.TorusGeometry(1.135, 0.006, 12, 128));
    gimbalGroup1.add(new THREE.Mesh(filament1Geo, filament1Mat));
    gimbalGroup1.rotation.set(0.55, 0.2, 0.3);
    coreAssembly.add(gimbalGroup1);

    // Gimbal 2: Secondary Electric-Blue Telemetry Ring + 48 Precision Notches
    const gimbalGroup2 = new THREE.Group();
    const ring2Mat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0x0f172a,
        metalness: 0.9,
        roughness: 0.2,
        clearcoat: 0.8,
        emissive: new THREE.Color(0x3b82f6),
        emissiveIntensity: 0.35,
      })
    );
    const ring2Geo = track(new THREE.TorusGeometry(1.36, 0.017, 20, 128));
    gimbalGroup2.add(new THREE.Mesh(ring2Geo, ring2Mat));

    const tickCount = 48;
    const tickGeo = track(new THREE.BoxGeometry(0.012, 0.048, 0.012));
    const tickMat = track(new THREE.MeshBasicMaterial({ color: 0x7dd3fc }));
    const tickInstanced = new THREE.InstancedMesh(tickGeo, tickMat, tickCount);
    for (let i = 0; i < tickCount; i++) {
      const a = (i / tickCount) * Math.PI * 2;
      _dummy.position.set(Math.cos(a) * 1.36, Math.sin(a) * 1.36, 0);
      _dummy.rotation.set(0, 0, a + Math.PI / 2);
      _dummy.scale.set(1, i % 4 === 0 ? 1.55 : 0.85, 1);
      _dummy.updateMatrix();
      tickInstanced.setMatrixAt(i, _dummy.matrix);
    }
    tickInstanced.instanceMatrix.needsUpdate = true;
    tickInstanced.computeBoundingSphere();
    gimbalGroup2.add(tickInstanced);
    gimbalGroup2.rotation.set(-0.68, -0.35, -0.45);
    coreAssembly.add(gimbalGroup2);

    // Gimbal 3: Outer Violet-Plasma Ring with Orbiting Energy Satellites
    const gimbalGroup3 = new THREE.Group();
    const ring3Mat = track(
      new THREE.MeshBasicMaterial({
        color: 0xa855f7,
        transparent: true,
        opacity: 0.72,
      })
    );
    const ring3Geo = track(new THREE.TorusGeometry(1.52, 0.009, 14, 128));
    gimbalGroup3.add(new THREE.Mesh(ring3Geo, ring3Mat));

    const satCount = 6;
    const satGeo = track(new THREE.OctahedronGeometry(0.036, 1));
    const satMat = track(new THREE.MeshBasicMaterial({ color: 0xe9d5ff }));
    const satInstanced = new THREE.InstancedMesh(satGeo, satMat, satCount);
    for (let i = 0; i < satCount; i++) {
      const a = (i / satCount) * Math.PI * 2;
      _dummy.position.set(Math.cos(a) * 1.52, Math.sin(a) * 1.52, 0);
      _dummy.rotation.set(a, a * 0.5, 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      satInstanced.setMatrixAt(i, _dummy.matrix);
    }
    satInstanced.instanceMatrix.needsUpdate = true;
    satInstanced.computeBoundingSphere();
    gimbalGroup3.add(satInstanced);
    gimbalGroup3.rotation.set(1.12, -0.4, 0.2);
    coreAssembly.add(gimbalGroup3);

    // 4. Audio-Reactive 3D Frequency Equalizer Crown (88 Crystal Prisms)
    const barCount = 88;
    const barGeo = track(new THREE.BoxGeometry(0.018, 1, 0.018));
    const barMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const eqBars = new THREE.InstancedMesh(barGeo, barMat, barCount);
    eqBars.frustumCulled = false;
    const _barColor = new THREE.Color();
    for (let i = 0; i < barCount; i++) {
      const t = i / barCount;
      _barColor.copy(PALETTES.idle.primary).lerp(PALETTES.idle.accent, Math.abs(t * 2 - 1));
      eqBars.setColorAt(i, _barColor);
    }
    if (eqBars.instanceColor) eqBars.instanceColor.needsUpdate = true;
    const eqGroup = new THREE.Group();
    eqGroup.add(eqBars);
    eqGroup.rotation.x = 0.22;
    coreAssembly.add(eqGroup);

    // 5. Volumetric Soft-Bokeh Particle Field (360 particles)
    const particleCount = 360;
    const pPositions = new Float32Array(particleCount * 3);
    const pRandoms = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const radius = 1.25 + Math.random() * 1.45;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      pPositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      pPositions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      pPositions[i * 3 + 2] = radius * Math.cos(phi);

      pRandoms[i * 3] = 0.5 + Math.random() * 1.3; // size
      pRandoms[i * 3 + 1] = Math.random() * Math.PI * 2; // phase
      pRandoms[i * 3 + 2] = Math.random(); // hue mix
    }
    const particleGeo = track(new THREE.BufferGeometry());
    particleGeo.setAttribute("position", new THREE.BufferAttribute(pPositions, 3));
    particleGeo.setAttribute("aRandom", new THREE.BufferAttribute(pRandoms, 3));

    const particleMat = track(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uEnergy: { value: 0.1 },
          uPixelRatio: { value: renderer.getPixelRatio() },
          uPrimary: { value: PALETTES.idle.primary.clone() },
          uAccent: { value: PALETTES.idle.accent.clone() },
        },
        vertexShader: `
          attribute vec3 aRandom;
          uniform float uTime;
          uniform float uEnergy;
          uniform float uPixelRatio;
          varying float vMix;
          varying float vAlpha;

          void main() {
            vMix = aRandom.z;
            vec3 pos = position;
            float angle = uTime * (0.08 + aRandom.x * 0.05) + aRandom.y;
            float c = cos(angle * 0.25);
            float s = sin(angle * 0.25);
            pos.xz = mat2(c, -s, s, c) * pos.xz;
            pos.y += sin(uTime * 0.8 + aRandom.y) * 0.08;
            vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
            gl_PointSize = (18.0 * aRandom.x * (1.0 + uEnergy * 0.45) * uPixelRatio) / max(1.0, -mvPosition.z);
            vAlpha = clamp(0.45 + uEnergy * 0.45, 0.25, 0.95);
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: `
          uniform vec3 uPrimary;
          uniform vec3 uAccent;
          varying float vMix;
          varying float vAlpha;

          void main() {
            float d = length(gl_PointCoord - 0.5) * 2.0;
            if (d > 1.0) discard;
            float soft = pow(1.0 - d, 2.2);
            vec3 col = mix(uPrimary, uAccent, vMix);
            gl_FragColor = vec4(col * 1.4, soft * vAlpha);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const particles = new THREE.Points(particleGeo, particleMat);
    coreAssembly.add(particles);

    // Post-processing HDR Bloom on hardware GPUs
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer);
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(initW, initH);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(initW, initH),
        0.52,
        0.42,
        0.42
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    // Pre-warm shaders cleanly on GPU
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Pointer parallax tracking
    const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
    const onPointerMove = (e: PointerEvent) => {
      const rect = canvasEl.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      pointer.targetX = Math.max(-1, Math.min(1, nx));
      pointer.targetY = Math.max(-1, Math.min(1, ny));
    };
    const onPointerLeave = () => {
      pointer.targetX = 0;
      pointer.targetY = 0;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    canvasEl.addEventListener("pointerleave", onPointerLeave);

    // WebGL context loss safety
    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    const onContextRestored = () => {
      setWebglFailed(false);
    };
    canvasEl.addEventListener("webglcontextlost", onContextLost);
    canvasEl.addEventListener("webglcontextrestored", onContextRestored);

    // ResizeObserver for crisp layout transitions (desktop <-> mobile <-> compact)
    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(96, Math.floor(rect.width));
      const h = Math.max(96, Math.floor(rect.height));
      const pr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(pr);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Scale distance slightly so hero sphere fits cleanly on both wide mobile and tall desktop frames
      const aspectAdjust = w / h > 1.75 ? 4.35 : size === "hero" ? 4.5 : 4.1;
      camera.position.z = aspectAdjust;
      camera.updateProjectionMatrix();
      if (composer) {
        composer.setPixelRatio(pr);
        composer.setSize(w, h);
      }
      if (bloomPass) {
        bloomPass.resolution.set(w, h);
      }
      particleMat.uniforms.uPixelRatio.value = pr;
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);

    // Reusable color & scalar state (Zero GC inside render loop)
    const currPrimary = PALETTES.idle.primary.clone();
    const currSecondary = PALETTES.idle.secondary.clone();
    const currAccent = PALETTES.idle.accent.clone();
    let smoothEnergy = 0.08;
    let smoothSpin = 0.85;
    let elapsed = 0;
    let lastTime = performance.now();
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === "function") {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 75);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (!document.hidden && !prefersReducedMotion) {
        elapsed += dt;
      }

      const mode = stateRef.current;
      const pal = PALETTES[mode] || PALETTES.idle;

      const inLevel = getInputRef.current();
      const outLevel = getOutputRef.current();
      const activeAudio = Math.max(inLevel, outLevel);
      const syntheticPulse =
        mode === "thinking"
          ? 0.28 + Math.sin(elapsed * 5.2) * 0.14
          : mode === "connecting"
          ? 0.22 + Math.sin(elapsed * 3.8) * 0.12
          : mode === "listening"
          ? 0.12 + Math.sin(elapsed * 2.4) * 0.05
          : 0.05 + Math.sin(elapsed * 1.4) * 0.025;

      const targetEnergy = Math.max(activeAudio, syntheticPulse);
      smoothEnergy = THREE.MathUtils.damp(smoothEnergy, targetEnergy, 10, dt);
      smoothSpin = THREE.MathUtils.damp(smoothSpin, pal.spinBoost, 5, dt);

      const colorDamp = 1 - Math.exp(-5.5 * dt);
      currPrimary.lerp(pal.primary, colorDamp);
      currSecondary.lerp(pal.secondary, colorDamp);
      currAccent.lerp(pal.accent, colorDamp);

      // Update shaders & lights
      plasmaMat.uniforms.uTime.value = elapsed;
      plasmaMat.uniforms.uEnergy.value = smoothEnergy;
      plasmaMat.uniforms.uPrimary.value.copy(currPrimary);
      plasmaMat.uniforms.uSecondary.value.copy(currSecondary);
      plasmaMat.uniforms.uAccent.value.copy(currAccent);

      haloMat.uniforms.uPrimary.value.copy(currPrimary);
      haloMat.uniforms.uAccent.value.copy(currAccent);
      haloMat.uniforms.uEnergy.value = smoothEnergy;

      particleMat.uniforms.uTime.value = elapsed;
      particleMat.uniforms.uEnergy.value = smoothEnergy;
      particleMat.uniforms.uPrimary.value.copy(currPrimary);
      particleMat.uniforms.uAccent.value.copy(currAccent);

      ring1Mat.emissive.copy(currPrimary);
      ring1Mat.emissiveIntensity = 0.28 + smoothEnergy * 0.7;
      filament1Mat.color.copy(currPrimary);
      ring2Mat.emissive.copy(currSecondary);
      ring2Mat.emissiveIntensity = 0.35 + smoothEnergy * 0.65;
      ring3Mat.color.copy(currAccent);
      cageEdgesMat.color.copy(currPrimary);
      cageEdgesMat.opacity = 0.35 + smoothEnergy * 0.35;
      cyanPointLight.color.copy(currPrimary);
      cyanPointLight.intensity = 2.6 + smoothEnergy * 3.0;
      purplePointLight.color.copy(currAccent);
      purplePointLight.intensity = 2.2 + smoothEnergy * 2.6;

      if (bloomPass) {
        bloomPass.strength = THREE.MathUtils.damp(
          bloomPass.strength,
          pal.bloomStrength + smoothEnergy * 0.25,
          6,
          dt
        );
      }

      // Smooth pointer parallax
      pointer.x = THREE.MathUtils.damp(pointer.x, pointer.targetX, 6, dt);
      pointer.y = THREE.MathUtils.damp(pointer.y, pointer.targetY, 6, dt);

      coreAssembly.rotation.y = pointer.x * 0.36;
      coreAssembly.rotation.x = pointer.y * 0.26;

      // Dynamic kinematic rotation
      const scaleBreath = 1 + smoothEnergy * 0.14;
      plasmaMesh.scale.setScalar(scaleBreath);
      shellMesh.rotation.y = elapsed * 0.24 * smoothSpin;
      shellMesh.rotation.x = elapsed * 0.14 * smoothSpin;
      cageLines.rotation.copy(shellMesh.rotation);

      gimbalGroup1.rotation.z = elapsed * 0.42 * smoothSpin;
      gimbalGroup1.rotation.y = 0.2 + Math.sin(elapsed * 0.35) * 0.25;
      gimbalGroup2.rotation.z = -elapsed * 0.34 * smoothSpin;
      gimbalGroup2.rotation.x = -0.68 + Math.cos(elapsed * 0.28) * 0.22;
      gimbalGroup3.rotation.z = elapsed * 0.26 * smoothSpin;
      gimbalGroup3.rotation.y = -0.4 + Math.sin(elapsed * 0.22) * 0.25;

      // Audio-reactive 3D Equalizer Crown
      const bins = getBinsRef.current();
      const eqRadius = 0.99 + smoothEnergy * 0.06;
      for (let i = 0; i < barCount; i++) {
        const angle = (i / barCount) * Math.PI * 2;
        let mag = 0;
        if (bins && bins.length > 0 && activeAudio > 0.02) {
          const idx = Math.floor((i / barCount) * (bins.length * 0.85));
          mag = (bins[idx] || 0) / 255;
        } else {
          mag =
            (Math.sin(angle * 4 + elapsed * 2.5) * 0.5 + 0.5) * smoothEnergy * 0.72 +
            (Math.cos(angle * 7 - elapsed * 1.9) * 0.5 + 0.5) * smoothEnergy * 0.35;
        }
        const barH = 0.04 + mag * 0.28;
        const r = eqRadius + barH * 0.5;
        _dummy.position.set(Math.cos(angle) * r, Math.sin(angle) * r, 0);
        _dummy.rotation.set(0, 0, angle + Math.PI / 2);
        _dummy.scale.set(1, barH, 1);
        _dummy.updateMatrix();
        eqBars.setMatrixAt(i, _dummy.matrix);

        const blend = Math.abs((i / barCount) * 2 - 1);
        _barColor.copy(currPrimary).lerp(currAccent, blend);
        eqBars.setColorAt(i, _barColor);
      }
      eqBars.instanceMatrix.needsUpdate = true;
      if (eqBars.instanceColor) eqBars.instanceColor.needsUpdate = true;
      eqGroup.rotation.z = elapsed * 0.12 * smoothSpin;

      if (composer && !isSoftwareGl) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      canvasEl.removeEventListener("pointerleave", onPointerLeave);
      canvasEl.removeEventListener("webglcontextlost", onContextLost);
      canvasEl.removeEventListener("webglcontextrestored", onContextRestored);

      for (const item of disposables) {
        try {
          item.dispose();
        } catch {
          // ignore
        }
      }
      if (composer) {
        composer.dispose();
      }
      renderer.dispose();
    };
  }, [size]);

  if (webglFailed) {
    return (
      <div
        className={`relative flex w-full select-none items-center justify-center overflow-hidden rounded-xl bg-[#060913] ${
          containerClassName ||
          (size === "hero" ? "h-[156px] sm:h-[230px] lg:h-[380px]" : "h-[180px]")
        }`}
      >
        <div className="h-28 w-28 rounded-full bg-gradient-to-tr from-cyan-400/50 via-blue-500/40 to-purple-600/50 shadow-[0_0_50px_rgba(0,240,255,0.45)]" />
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      className={`relative w-full select-none overflow-hidden rounded-xl bg-[#060913] ${
        containerClassName ||
        (size === "hero" ? "h-[156px] sm:h-[230px] lg:h-[380px]" : "h-[180px]")
      }`}
    />
  );
}
