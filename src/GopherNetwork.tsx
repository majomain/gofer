import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Float, Line, Sparkles, Trail } from "@react-three/drei";
import { Bloom, EffectComposer, Noise, Vignette } from "@react-three/postprocessing";
import type { MotionValue } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { Line2 } from "three-stdlib";

type NetworkProps = {
  scrollY: MotionValue<number>;
};

/* Editorial palette — matches the page's ink/porcelain/single-blue system */
const INK = "#030303";
const PORCELAIN = "#e8e6e1";
const ACCENT = "#0099ff";
const ACCENT_SOFT = "#aee2ff";

const CAMERA_Z = 10;
const FOV = 48;
/* World height visible at z=0 — lets us map document pixels 1:1 to world units */
const VIEW_HEIGHT = 2 * CAMERA_Z * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const ROUTE_SEGMENTS = 240;
/* The "reading line": where the gopher sits relative to the viewport */
const READ_RATIO = 0.45;

type DocNode = { x: number; y: number };

type Layout = {
  curve: THREE.CatmullRomCurve3;
  nodePoints: THREE.Vector3[];
  docYs: number[];
  wpp: number;
};

/* Shared docking state: written by the gopher each frame, read by the nodes
   so the seated station can hide its ring under the character */
const STATION = { index: -1, mix: 0 };

/* Deterministic scatter for decorative satellite nodes: [t, dx, dy, dz] */
const SATELLITES: [number, number, number, number][] = [
  [0.04, 3.1, 1.2, -1.6], [0.1, -2.6, -0.8, -2.2], [0.18, 3.8, 0.4, -2.8],
  [0.26, -3.3, 1.5, -1.4], [0.34, 2.4, -1.3, -2.5], [0.42, -3.9, 0.2, -1.8],
  [0.5, 3.4, 1.1, -2.9], [0.58, -2.2, -1.5, -1.5], [0.66, 3.9, 0.6, -2.1],
  [0.74, -3.5, 1.3, -2.6], [0.82, 2.8, -0.9, -1.7], [0.9, -3, 0.8, -2.3],
  [0.96, 3.5, -1.2, -1.9], [0.14, 1.8, 2.2, -3], [0.62, -1.6, 2.4, -3.1],
];

/* offsetTop chain ignores in-flight entrance transforms (translateY on headings),
   unlike getBoundingClientRect — nodes must pin to the settled layout position */
function docTopOf(el: HTMLElement) {
  let y = 0;
  let node: HTMLElement | null = el;
  while (node) {
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return y;
}

function useDocNodes() {
  const [nodes, setNodes] = useState<DocNode[]>([]);

  useEffect(() => {
    const measure = () => {
      const els = Array.from(
        document.querySelectorAll<HTMLElement>("[data-network-node]"),
      );
      const narrow = window.innerWidth < 900;
      setNodes(
        els.map((el) => {
          const rect = el.getBoundingClientRect();
          const docTop = docTopOf(el);
          // Origin marker is an explicit left-rail dock — use its exact point
          if (el.hasAttribute("data-network-origin")) {
            return {
              x: rect.left + rect.width / 2,
              y: docTop + rect.height / 2,
            };
          }
          return narrow
            ? { x: rect.left + 16, y: docTop - 52 }
            : {
                x: Math.max(rect.left - 64, 28),
                y: docTop + Math.min(el.offsetHeight / 2, 56),
              };
        }),
      );
    };

    measure();
    const settle = setTimeout(measure, 400);
    document.fonts?.ready.then(measure).catch(() => {});
    window.addEventListener("resize", measure);
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    return () => {
      clearTimeout(settle);
      window.removeEventListener("resize", measure);
      observer.disconnect();
    };
  }, []);

  return nodes;
}

/* Maps the document reading position to a curve parameter. Nodes sit at
   t = i/(n-1), so the gopher arrives at node i exactly as its section does. */
function tFromScroll(docYs: number[], readY: number) {
  const n = docYs.length;
  if (readY <= docYs[0]) return 0;
  if (readY >= docYs[n - 1]) return 1;
  let i = 0;
  while (i < n - 2 && readY > docYs[i + 1]) i++;
  const f = (readY - docYs[i]) / Math.max(docYs[i + 1] - docYs[i], 1);
  return (i + f) / (n - 1);
}

function NetworkNode({
  position,
  docY,
  index,
  scrollY,
}: {
  position: THREE.Vector3;
  docY: number;
  index: number;
  scrollY: MotionValue<number>;
}) {
  const core = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const ripple = useRef<THREE.Mesh>(null);
  const ripple2 = useRef<THREE.Mesh>(null);
  const light = useRef<THREE.PointLight>(null);
  const wasActive = useRef(false);
  const rippleClock = useRef(10);

  useFrame(({ clock }, delta) => {
    const readY = scrollY.get() + window.innerHeight * READ_RATIO;
    const a = THREE.MathUtils.smoothstep(readY, docY - 160, docY + 40);
    const active = a > 0.5;
    const t = clock.elapsedTime;
    // The whole station yields while the gopher is seated on it
    const seated = STATION.index === index ? STATION.mix : 0;

    if (active !== wasActive.current) {
      wasActive.current = active;
      if (active) {
        rippleClock.current = 0;
        // Arrival flash: spike bright, then the damp below settles it
        if (core.current) {
          (core.current.material as THREE.MeshStandardMaterial).emissiveIntensity = 9;
          core.current.scale.setScalar(1.6);
        }
      }
    }

    if (core.current) {
      const material = core.current.material as THREE.MeshStandardMaterial;
      material.emissiveIntensity = THREE.MathUtils.damp(
        material.emissiveIntensity,
        (0.2 + a * 3.4) * (1 - seated),
        6,
        delta,
      );
      material.opacity = THREE.MathUtils.damp(material.opacity, 1 - seated, 6, delta);
      material.transparent = true;
      material.depthWrite = seated < 0.5;
      const breathe = active ? 1 + Math.sin(t * 2.4 + index) * 0.06 : 0.8;
      core.current.scale.setScalar(
        THREE.MathUtils.damp(core.current.scale.x, breathe * (1 - seated), 6, delta),
      );
      core.current.visible = seated < 0.95;
    }

    if (ring.current) {
      const target = (0.72 + a * (0.42 + Math.sin(t * 1.8 + index) * 0.05)) * (1 - seated);
      ring.current.scale.setScalar(
        THREE.MathUtils.damp(ring.current.scale.x, target, 5, delta),
      );
      const mat = ring.current.material as THREE.MeshBasicMaterial;
      mat.opacity = THREE.MathUtils.damp(
        mat.opacity,
        (0.1 + a * 0.5) * (1 - seated),
        5,
        delta,
      );
      mat.depthWrite = false;
      ring.current.rotation.z = t * (index % 2 ? -0.3 : 0.3);
      ring.current.visible = seated < 0.95;
    }

    if (ripple.current && ripple2.current) {
      rippleClock.current += delta;
      const animateWave = (mesh: THREE.Mesh, life: number, strength: number) => {
        const mat = mesh.material as THREE.MeshBasicMaterial;
        if (active && life > 0 && life < 1.4) {
          const k = life / 1.4;
          mesh.scale.setScalar(0.5 + k * 2.8);
          mat.opacity = (1 - k) * strength;
        } else {
          mat.opacity = 0;
        }
      };
      animateWave(ripple.current, rippleClock.current, 0.55);
      animateWave(ripple2.current, rippleClock.current - 0.28, 0.32);
    }

    if (light.current) {
      light.current.intensity = THREE.MathUtils.damp(
        light.current.intensity,
        (0.1 + a * 0.9) * (1 - seated),
        6,
        delta,
      );
    }
  });

  return (
    <group position={position}>
      <mesh ref={ring}>
        <torusGeometry args={[0.34, 0.009, 8, 48]} />
        <meshBasicMaterial color={ACCENT_SOFT} transparent opacity={0.1} />
      </mesh>
      <mesh ref={ripple}>
        <torusGeometry args={[0.34, 0.006, 8, 48]} />
        <meshBasicMaterial color={ACCENT} transparent opacity={0} toneMapped={false} />
      </mesh>
      <mesh ref={ripple2}>
        <torusGeometry args={[0.34, 0.004, 8, 48]} />
        <meshBasicMaterial
          color={ACCENT_SOFT}
          transparent
          opacity={0}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={core}>
        <icosahedronGeometry args={[0.11, 2]} />
        <meshStandardMaterial
          color={PORCELAIN}
          emissive={ACCENT}
          emissiveIntensity={0.2}
          roughness={0.2}
          metalness={0.5}
        />
      </mesh>
      <pointLight ref={light} color={ACCENT} intensity={0.1} distance={2.4} />
    </group>
  );
}

/* Faceted teardrop silhouette: nose at +y of the profile, rotated to face -Z */
const BODY_PROFILE = [
  [0, -1.02],
  [0.34, -0.94],
  [0.56, -0.72],
  [0.66, -0.38],
  [0.64, 0],
  [0.52, 0.38],
  [0.36, 0.68],
  [0.18, 0.92],
  [0, 1.06],
].map(([x, y]) => new THREE.Vector2(x, y));

/* Holographic wireframe gopher: glowing edge lines over a smoked-glass fill —
   the agent rendered as living blueprint, navigating its own schematic */
function Gopher({ layout, scrollY }: { layout: Layout; scrollY: MotionValue<number> }) {
  const { camera } = useThree();
  const root = useRef<THREE.Group>(null);
  const model = useRef<THREE.Group>(null);
  const frontLeft = useRef<THREE.Group>(null);
  const frontRight = useRef<THREE.Group>(null);
  const backLeft = useRef<THREE.Group>(null);
  const backRight = useRef<THREE.Group>(null);
  const heart = useRef<THREE.Mesh>(null);
  const dockBurst = useRef<THREE.Mesh>(null);
  const point = useMemo(() => new THREE.Vector3(), []);
  const tangent = useMemo(() => new THREE.Vector3(), []);
  const worldPos = useMemo(() => new THREE.Vector3(), []);
  const lookTarget = useMemo(() => new THREE.Vector3(), []);
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const yAxis = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const zAxis = useMemo(() => new THREE.Vector3(0, 0, 1), []);
  const qYaw = useMemo(() => new THREE.Quaternion(), []);
  const qTilt = useMemo(() => new THREE.Quaternion(), []);
  const qRun = useMemo(() => new THREE.Quaternion(), []);
  const qFace = useMemo(() => new THREE.Quaternion(), []);
  const qTarget = useMemo(() => new THREE.Quaternion(), []);
  const lookMatrix = useMemo(() => new THREE.Matrix4(), []);
  const inkColor = useMemo(() => new THREE.Color(INK), []);
  const porcelainColor = useMemo(() => new THREE.Color(PORCELAIN), []);
  const phase = useRef(0);
  const lastT = useRef(-1);
  const lastScrollY = useRef(-1);
  const pace = useRef(0);
  const scrollPace = useRef(0);
  const facing = useRef(1);
  const stationMix = useRef(0);
  const tDisplay = useRef(-1);
  const wasDocking = useRef(false);
  const burstClock = useRef(10);

  const bodyGeom = useMemo(() => {
    const geom = new THREE.LatheGeometry(BODY_PROFILE, 16);
    geom.rotateX(-Math.PI / 2);
    return geom;
  }, []);
  const bodyEdges = useMemo(() => new THREE.EdgesGeometry(bodyGeom, 8), [bodyGeom]);
  const frontPawGeom = useMemo(() => new THREE.CapsuleGeometry(0.1, 0.26, 2, 6), []);
  const frontPawEdges = useMemo(
    () => new THREE.EdgesGeometry(frontPawGeom, 14),
    [frontPawGeom],
  );
  const backPawGeom = useMemo(() => new THREE.CapsuleGeometry(0.13, 0.3, 2, 6), []);
  const backPawEdges = useMemo(
    () => new THREE.EdgesGeometry(backPawGeom, 14),
    [backPawGeom],
  );
  const earGeom = useMemo(() => new THREE.CylinderGeometry(0.1, 0.13, 0.06, 6), []);
  const earEdges = useMemo(() => new THREE.EdgesGeometry(earGeom, 14), [earGeom]);
  const tailGeom = useMemo(() => new THREE.IcosahedronGeometry(0.15, 0), []);
  const tailEdges = useMemo(() => new THREE.EdgesGeometry(tailGeom, 14), [tailGeom]);

  /* Shared materials: smoked-glass fill occludes the far-side lines,
     one line material drives the whole hologram's shimmer */
  const fillMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: INK,
        transparent: true,
        opacity: 0.72,
        roughness: 0.5,
        metalness: 0.05,
        flatShading: true,
        polygonOffset: true,
        polygonOffsetFactor: 2,
        polygonOffsetUnits: 2,
      }),
    [],
  );
  const lineMat = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: ACCENT,
        transparent: true,
        opacity: 0.85,
        toneMapped: false,
      }),
    [],
  );

  useFrame(({ clock }, delta) => {
    if (!root.current || !model.current) return;

    const readY = scrollY.get() + window.innerHeight * READ_RATIO;
    const t = tFromScroll(layout.docYs, readY);
    if (lastT.current < 0) lastT.current = t;

    // Stride phase accumulates so limbs never snap; scroll velocity sets the pace.
    const velocity = Math.abs(t - lastT.current) / Math.max(delta, 1e-4);
    lastT.current = t;
    pace.current = THREE.MathUtils.damp(pace.current, velocity, 3, delta);

    const sy = scrollY.get();
    if (lastScrollY.current < 0) lastScrollY.current = sy;
    const scrollVel = Math.abs(sy - lastScrollY.current) / Math.max(delta, 1e-4);
    lastScrollY.current = sy;
    scrollPace.current = THREE.MathUtils.damp(scrollPace.current, scrollVel, 4, delta);

    const strideRate = 5 + Math.min(pace.current * 110, 16);
    phase.current += delta * strideRate;
    const stride = phase.current;

    /* Station behavior: dock at the nearest node when the reader has settled
       near a heading. Use document scroll pace (not curve-t) so the hero and
       every other stop land the same way. */
    let nearIdx = 0;
    let nearDist = Infinity;
    for (let i = 0; i < layout.docYs.length; i++) {
      const d = Math.abs(readY - layout.docYs[i]);
      if (d < nearDist) {
        nearDist = d;
        nearIdx = i;
      }
    }
    // At the top of the page the reading-line math can miss the hero heading;
    // treat the origin as a hard station so the first stop always lands front-facing.
    const atTop = sy < 120;
    if (atTop) {
      nearIdx = 0;
      nearDist = 0;
    }
    const tNode = nearIdx / (layout.docYs.length - 1);
    const atNode = nearDist < 320;
    const settled = scrollPace.current < 80;
    const shouldStation = atTop || (atNode && settled);

    // Arrive a touch slower than leave so the dock turn still reads
    stationMix.current = THREE.MathUtils.damp(
      stationMix.current,
      shouldStation ? 1 : 0,
      shouldStation ? 3.8 : 7,
      delta,
    );
    const mix = stationMix.current;
    STATION.index = nearIdx;
    STATION.mix = mix;

    // Rising edge: kick the dock burst when a settle begins
    const docking = mix > 0.2;
    if (docking && !wasDocking.current) burstClock.current = 0;
    wasDocking.current = docking;
    burstClock.current += delta;

    const tTarget = THREE.MathUtils.lerp(t, tNode, mix);
    if (tDisplay.current < 0) tDisplay.current = tTarget;
    tDisplay.current = THREE.MathUtils.damp(tDisplay.current, tTarget, 5, delta);

    layout.curve.getPoint(tDisplay.current, point);
    layout.curve.getTangent(tDisplay.current, tangent);

    /* orientMix shapes the run → station turn; matMix holds the wireframe
       a beat longer, then materializes in the second half of the dock. */
    const orientMix = THREE.MathUtils.smoothstep(mix, 0.02, 0.72);
    const turn = orientMix * orientMix * (3 - 2 * orientMix); // smoothstep curve
    const matMix = THREE.MathUtils.smoothstep(mix, 0.18, 0.78);
    const flourish = Math.sin(turn * Math.PI); // peaks mid-transition

    const gait = Math.min(pace.current * 36 + 0.35, 1) * (1 - turn);

    // Soft hop into the station during the turn
    root.current.position.copy(point);
    root.current.position.y +=
      Math.abs(Math.sin(stride)) * 0.09 * gait + 0.1 + flourish * 0.22;

    if (facing.current === 1 && tangent.x < -0.12) facing.current = -1;
    else if (facing.current === -1 && tangent.x > 0.12) facing.current = 1;

    // --- Runner quaternion (parallel to path) ---
    const alongX = Math.max(facing.current === 1 ? tangent.x : -tangent.x, 0.001);
    const tilt = THREE.MathUtils.clamp(
      Math.atan2(facing.current === 1 ? tangent.y : -tangent.y, alongX),
      -1.1,
      1.1,
    );
    qYaw.setFromAxisAngle(yAxis, facing.current === 1 ? -Math.PI / 2 : Math.PI / 2);
    qTilt.setFromAxisAngle(zAxis, tilt);
    qRun.copy(qTilt).multiply(qYaw);

    // --- Station quaternion (head-on to camera). Camera-style lookAt aims
    // local -Z at the target — and our nose is built on -Z. ---
    root.current.getWorldPosition(worldPos);
    lookTarget.set(camera.position.x, worldPos.y, camera.position.z);
    lookMatrix.lookAt(worldPos, lookTarget, up);
    qFace.setFromRotationMatrix(lookMatrix);

    // Blend run → face with a slight yaw overshoot mid-turn
    qTarget.slerpQuaternions(qRun, qFace, turn);
    if (flourish > 0.01) {
      qYaw.setFromAxisAngle(yAxis, flourish * 0.55 * facing.current);
      qTarget.multiply(qYaw);
    }
    root.current.quaternion.slerp(qTarget, 1 - Math.exp(-10 * delta));

    // Model stays upright in local space; gait fades as we turn to camera
    model.current.rotation.set(
      Math.sin(stride * 2) * 0.03 * gait,
      0,
      Math.sin(stride) * 0.045 * gait,
    );
    if (frontLeft.current) frontLeft.current.rotation.x = Math.sin(stride) * 0.75 * gait;
    if (frontRight.current) frontRight.current.rotation.x = -Math.sin(stride) * 0.75 * gait;
    if (backLeft.current) backLeft.current.rotation.x = -Math.sin(stride) * 0.85 * gait;
    if (backRight.current) backRight.current.rotation.x = Math.sin(stride) * 0.85 * gait;

    // Materialize: wireframe holds, then porcelain fills through the turn
    const time = clock.elapsedTime;
    fillMat.color.copy(inkColor).lerp(porcelainColor, matMix);
    fillMat.opacity = THREE.MathUtils.lerp(0.72, 1, matMix);
    // Brief brightness spike at the crest of the dock
    const shimmer =
      (0.78 + Math.sin(time * 22) * 0.06 + Math.sin(time * 3.7) * 0.05) *
        (1 - matMix * 0.9) +
      flourish * 0.35;
    lineMat.opacity = shimmer;
    if (heart.current) {
      const pulse = 1 + Math.sin(time * 4.2) * 0.16 * (1 - matMix);
      heart.current.scale.setScalar(pulse + flourish * 0.35);
      (heart.current.material as THREE.MeshBasicMaterial).opacity =
        0.9 * (1 - matMix) + flourish * 0.4;
    }

    // Scale: squash into the land, then calm breathing once seated
    const landSquash = 1 + flourish * 0.14;
    const breath = 1 + Math.sin(time * 1.9) * 0.02 * matMix;
    model.current.scale.set(0.5 * landSquash, 0.5 * breath * (1 - flourish * 0.08), 0.5 * landSquash);

    // Expanding dock ring — fires once per arrival
    if (dockBurst.current) {
      const life = burstClock.current;
      const mat = dockBurst.current.material as THREE.MeshBasicMaterial;
      if (life < 0.55) {
        const k = life / 0.55;
        dockBurst.current.scale.setScalar(0.4 + k * 2.4);
        mat.opacity = (1 - k) * 0.7;
        dockBurst.current.visible = true;
      } else {
        mat.opacity = 0;
        dockBurst.current.visible = false;
      }
    }
  });

  return (
    // Trail wraps an inner group so it can't interfere with root orientation
    <group ref={root}>
      {/* One-shot ring that expands when the gopher docks */}
      <mesh ref={dockBurst} rotation={[Math.PI / 2, 0, 0]} visible={false}>
        <torusGeometry args={[0.45, 0.012, 8, 48]} />
        <meshBasicMaterial
          color={ACCENT}
          transparent
          opacity={0}
          toneMapped={false}
          depthWrite={false}
        />
      </mesh>
      <Trail width={0.85} length={5} color={ACCENT} attenuation={(w) => w * w}>
        <group ref={model} scale={0.5}>
          {/* Unified body, nose toward -Z */}
          <mesh geometry={bodyGeom} material={fillMat} renderOrder={1} />
          <lineSegments geometry={bodyEdges} material={lineMat} renderOrder={2} />

          {/* Pulsing core — visible through the smoked fill. depthWrite off so
              it can't punch a hole through the solid body when faded out */}
          <mesh ref={heart} position={[0, 0.05, -0.05]}>
            <sphereGeometry args={[0.13, 12, 10]} />
            <meshBasicMaterial
              color={ACCENT}
              transparent
              opacity={0.9}
              toneMapped={false}
              depthWrite={false}
            />
          </mesh>

          {/* Nose */}
          <mesh position={[0, 0.05, -1.08]}>
            <octahedronGeometry args={[0.07, 0]} />
            <meshBasicMaterial color={ACCENT_SOFT} toneMapped={false} />
          </mesh>

          {/* Incisors — the one playful signature, kept small */}
          {[-0.05, 0.05].map((x) => (
            <mesh key={x} position={[x, -0.14, -1]} rotation={[0.08, 0, 0]}>
              <boxGeometry args={[0.08, 0.16, 0.04]} />
              <meshBasicMaterial color="#f4f9ff" toneMapped={false} />
            </mesh>
          ))}

          {/* Eyes — sclera + pupil on the snout (-Z). Circles default to +Z,
              so they are flipped to face outward. */}
          {[-0.2, 0.2].map((x) => (
            <group key={x} position={[x, 0.32, -0.88]} rotation={[0, Math.PI, 0]}>
              <mesh renderOrder={3}>
                <circleGeometry args={[0.09, 16]} />
                <meshBasicMaterial color="#f4f9ff" toneMapped={false} />
              </mesh>
              <mesh position={[0, 0, 0.01]} renderOrder={4}>
                <circleGeometry args={[0.045, 12]} />
                <meshBasicMaterial color={INK} toneMapped={false} />
              </mesh>
              <mesh position={[-0.015, 0.015, 0.015]} renderOrder={5}>
                <circleGeometry args={[0.014, 8]} />
                <meshBasicMaterial color="#ffffff" toneMapped={false} />
              </mesh>
            </group>
          ))}

          {/* Ears */}
          {[-0.24, 0.24].map((x) => (
            <group key={x} position={[x, 0.5, -0.35]} rotation={[0.35, 0, x * 1.2]}>
              <mesh geometry={earGeom} material={fillMat} renderOrder={1} />
              <lineSegments geometry={earEdges} material={lineMat} renderOrder={2} />
            </group>
          ))}

          {/* Paws on animated pivots */}
          <group ref={frontLeft} position={[-0.34, -0.42, -0.5]}>
            <group position={[0, -0.22, 0]}>
              <mesh geometry={frontPawGeom} material={fillMat} renderOrder={1} />
              <lineSegments geometry={frontPawEdges} material={lineMat} renderOrder={2} />
            </group>
          </group>
          <group ref={frontRight} position={[0.34, -0.42, -0.5]}>
            <group position={[0, -0.22, 0]}>
              <mesh geometry={frontPawGeom} material={fillMat} renderOrder={1} />
              <lineSegments geometry={frontPawEdges} material={lineMat} renderOrder={2} />
            </group>
          </group>
          <group ref={backLeft} position={[-0.4, -0.42, 0.42]}>
            <group position={[0, -0.24, 0]}>
              <mesh geometry={backPawGeom} material={fillMat} renderOrder={1} />
              <lineSegments geometry={backPawEdges} material={lineMat} renderOrder={2} />
            </group>
          </group>
          <group ref={backRight} position={[0.4, -0.42, 0.42]}>
            <group position={[0, -0.24, 0]}>
              <mesh geometry={backPawGeom} material={fillMat} renderOrder={1} />
              <lineSegments geometry={backPawEdges} material={lineMat} renderOrder={2} />
            </group>
          </group>

          {/* Tail nub */}
          <group position={[0, 0.12, 1.02]}>
            <mesh geometry={tailGeom} material={fillMat} renderOrder={1} />
            <lineSegments geometry={tailEdges} material={lineMat} renderOrder={2} />
          </group>
        </group>
      </Trail>
    </group>
  );
}

/* Subtle dolly-out when the reader scrolls fast — depth breathes with momentum */
function CameraRig({ scrollY }: NetworkProps) {
  const { camera } = useThree();
  const last = useRef(-1);
  const pace = useRef(0);

  useFrame((_, delta) => {
    const y = scrollY.get();
    if (last.current < 0) last.current = y;
    const velocity = Math.abs(y - last.current) / Math.max(delta, 1e-4);
    last.current = y;
    pace.current = THREE.MathUtils.damp(pace.current, velocity, 2.5, delta);
    const targetZ = CAMERA_Z + Math.min(pace.current * 0.0005, 0.8);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, targetZ, 3, delta);
  });

  return null;
}

/* The traversed portion of the route draws itself in behind the gopher */
function RouteTrace({ layout, scrollY }: { layout: Layout; scrollY: MotionValue<number> }) {
  const traced = useRef<Line2>(null);
  const points = useMemo(() => layout.curve.getPoints(ROUTE_SEGMENTS), [layout]);

  useFrame(() => {
    if (!traced.current) return;
    const readY = scrollY.get() + window.innerHeight * READ_RATIO;
    const t = tFromScroll(layout.docYs, readY);
    traced.current.geometry.instanceCount = Math.max(1, Math.floor(t * ROUTE_SEGMENTS));
  });

  return (
    <>
      <Line
        points={points}
        color="#1c2c38"
        lineWidth={0.7}
        transparent
        opacity={0.5}
        dashed
        dashSize={0.12}
        gapSize={0.1}
      />
      <Line
        ref={traced}
        points={points}
        color={ACCENT}
        lineWidth={1.4}
        transparent
        opacity={0.9}
        toneMapped={false}
      />
    </>
  );
}

function Signal({
  offset,
  layout,
  scrollY,
}: {
  offset: number;
  layout: Layout;
  scrollY: MotionValue<number>;
}) {
  const ref = useRef<THREE.Mesh>(null);
  const scratch = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    const readY = scrollY.get() + window.innerHeight * READ_RATIO;
    const head = Math.max(tFromScroll(layout.docYs, readY), 0.02);
    // Signals only travel the already-traced portion of the route
    const p = ((offset + clock.elapsedTime * 0.045) % 1) * head;
    ref.current.position.copy(layout.curve.getPoint(p, scratch));
  });

  return (
    <mesh ref={ref}>
      <sphereGeometry args={[0.038, 10, 8]} />
      <meshBasicMaterial color={ACCENT_SOFT} toneMapped={false} />
    </mesh>
  );
}

/* Translates the whole graph with the document so nodes stay pinned to their headings */
function ScrollGroup({
  layout,
  scrollY,
  children,
}: {
  layout: Layout;
  scrollY: MotionValue<number>;
  children: React.ReactNode;
}) {
  const group = useRef<THREE.Group>(null);

  useFrame(() => {
    if (group.current) group.current.position.y = scrollY.get() * layout.wpp;
  });

  return <group ref={group}>{children}</group>;
}

/* Depth-only pointer parallax: decorative layers drift, the graph stays pinned */
function ParallaxGroup({
  pointerRef,
  factor,
  children,
}: {
  pointerRef: React.RefObject<{ x: number; y: number }>;
  factor: number;
  children: React.ReactNode;
}) {
  const group = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (!group.current || !pointerRef.current) return;
    group.current.position.x = THREE.MathUtils.damp(
      group.current.position.x,
      pointerRef.current.x * factor,
      3,
      delta,
    );
    group.current.position.y = THREE.MathUtils.damp(
      group.current.position.y,
      pointerRef.current.y * factor * 0.6,
      3,
      delta,
    );
  });

  return <group ref={group}>{children}</group>;
}

function Scene({
  scrollY,
  docNodes,
  pointerRef,
}: NetworkProps & {
  docNodes: DocNode[];
  pointerRef: React.RefObject<{ x: number; y: number }>;
}) {
  const { size } = useThree();

  const layout = useMemo<Layout | null>(() => {
    if (docNodes.length < 2) return null;
    const wpp = VIEW_HEIGHT / size.height;
    const nodePoints = docNodes.map(
      (n) =>
        new THREE.Vector3(
          (n.x - size.width / 2) * wpp,
          VIEW_HEIGHT / 2 - n.y * wpp,
          0,
        ),
    );

    // Serpentine midpoints between sections give the route sweep and depth,
    // while keeping node params at exactly t = i/(n-1).
    const points: THREE.Vector3[] = [];
    nodePoints.forEach((p, i) => {
      points.push(p);
      const next = nodePoints[i + 1];
      if (next) {
        const mid = p.clone().add(next).multiplyScalar(0.5);
        mid.x += (i % 2 ? -1 : 1) * Math.min(2.4, Math.abs(p.x - next.x) * 0.35 + 1.2);
        mid.z = -0.9;
        points.push(mid);
      }
    });

    return {
      curve: new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.4),
      nodePoints,
      docYs: docNodes.map((n) => n.y),
      wpp,
    };
  }, [docNodes, size.width, size.height]);

  const satellites = useMemo(() => {
    if (!layout) return [];
    return SATELLITES.map(([t, dx, dy, dz]) => {
      const p = layout.curve.getPoint(t);
      return new THREE.Vector3(p.x + dx, p.y + dy, dz);
    });
  }, [layout]);

  return (
    <>
      <color attach="background" args={[INK]} />
      <fog attach="fog" args={[INK, 12, 26]} />
      <ambientLight intensity={0.5} />
      <directionalLight position={[2, 6, 8]} intensity={2.2} color="#eef4f8" />
      <directionalLight position={[-4, -2, 5]} intensity={0.5} color="#5f707c" />

      <ParallaxGroup pointerRef={pointerRef} factor={0.5}>
        <Sparkles
          count={80}
          scale={[16, 10, 4]}
          size={1.1}
          speed={0.16}
          opacity={0.24}
          color={ACCENT_SOFT}
        />
        <gridHelper
          args={[70, 70, "#0d141b", "#080d12"]}
          rotation={[Math.PI / 2, 0, 0]}
          position={[0, 0, -4.5]}
        />
      </ParallaxGroup>

      {layout && (
        <ScrollGroup layout={layout} scrollY={scrollY}>
          <RouteTrace layout={layout} scrollY={scrollY} />

          <ParallaxGroup pointerRef={pointerRef} factor={0.4}>
            {satellites.map((position, index) => (
              <Float
                key={index}
                speed={0.55}
                rotationIntensity={0.08}
                floatIntensity={0.18}
              >
                <mesh position={position}>
                  <octahedronGeometry args={[0.05, 0]} />
                  <meshBasicMaterial color="#31505f" />
                </mesh>
              </Float>
            ))}
          </ParallaxGroup>

          {layout.nodePoints.map((position, index) => (
            <NetworkNode
              key={index}
              position={position}
              docY={layout.docYs[index]}
              index={index}
              scrollY={scrollY}
            />
          ))}

          <Signal offset={0.16} layout={layout} scrollY={scrollY} />
          <Signal offset={0.5} layout={layout} scrollY={scrollY} />
          <Signal offset={0.82} layout={layout} scrollY={scrollY} />
          <Gopher layout={layout} scrollY={scrollY} />
        </ScrollGroup>
      )}

      <CameraRig scrollY={scrollY} />

      <EffectComposer multisampling={4}>
        <Bloom
          intensity={0.5}
          luminanceThreshold={0.62}
          luminanceSmoothing={0.3}
          mipmapBlur
        />
        <Noise opacity={0.045} />
        <Vignette offset={0.22} darkness={0.68} />
      </EffectComposer>
    </>
  );
}

export function GopherNetwork({ scrollY }: NetworkProps) {
  const docNodes = useDocNodes();
  const pointerRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      pointerRef.current.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointerRef.current.y = -((event.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener("pointermove", onMove);
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  return (
    <div className="network-canvas" aria-hidden="true">
      <Canvas
        dpr={[1, 1.75]}
        camera={{ position: [0, 0, CAMERA_Z], fov: FOV, near: 0.1, far: 32 }}
        gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
      >
        <Scene scrollY={scrollY} docNodes={docNodes} pointerRef={pointerRef} />
      </Canvas>
    </div>
  );
}
