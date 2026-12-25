import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useTheme, type ThemeName } from "@/hooks/useTheme";

const DEFAULT_SPHERE_PALETTE = [
  "#0ea5e9", // sky blue
  "#6366f1", // indigo
  "#8b5cf6", // violet
  "#10b981", // emerald
  "#f59e0b", // amber
  "#ec4899", // pink
];

const FUTURISTIC_SPHERE_PALETTE = [
  "#b45eff", // violet
  "#3b82f6", // blue
  "#facc15", // yellow
  "#22c55e", // green
];

const META_SPHERE_PALETTE = [
  "#25d366", // WhatsApp emerald
  "#00a884", // WhatsApp teal
  "#0866ff", // Facebook blue
  "#833ab4", // Instagram purple
  "#e1306c", // Instagram magenta
  "#fcaf45", // Instagram amber
];

function getSpherePalette(theme: ThemeName) {
  const hexes =
    theme === "futuristic"
      ? FUTURISTIC_SPHERE_PALETTE
      : theme === "meta"
        ? META_SPHERE_PALETTE
        : DEFAULT_SPHERE_PALETTE;
  return hexes.map((hex) => new THREE.Color(hex));
}

function createLinePoints(x1: number, y1: number, x2: number, y2: number, count: number) {
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    points.push({ x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t });
  }
  return points;
}

function createArcPoints(cx: number, cy: number, radius: number, start: number, end: number, count: number) {
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const angle = start + (end - start) * t;
    points.push({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius });
  }
  return points;
}

function centerPoints(rawPoints: { x: number; y: number }[]) {
  if (!rawPoints.length) return rawPoints;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of rawPoints) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return rawPoints.map((p) => ({ x: p.x - cx, y: p.y - cy }));
}

function buildAIPoints(radius: number, total: number) {
  const aLeft = createLinePoints(-8, -8, 0, 10, 52);
  const aRight = createLinePoints(8, -8, 0, 10, 52);
  const aBar = createLinePoints(-4, 0, 4, 0, 32);

  const iStem = createLinePoints(12, -8, 12, 10, 62);
  const iTop = createLinePoints(8, 10, 16, 10, 24);
  const iBottom = createLinePoints(8, -8, 16, -8, 24);

  const rawPoints = centerPoints([...aLeft, ...aRight, ...aBar, ...iStem, ...iTop, ...iBottom]);
  const count = rawPoints.length;
  const points: THREE.Vector3[] = [];

  for (let i = 0; i < total; i += 1) {
    const base = rawPoints[i % count];
    const z = ((i % 5) - 2) * 0.25;
    points.push(new THREE.Vector3(base.x * 0.9, base.y * 0.9, z));
  }

  const scale = (radius * 0.85) / 14;
  return points.map((point) => point.multiplyScalar(scale));
}

function buildSOHELPoints(radius: number, total: number) {
  // Clean, balanced "sohel" / "SOHEL" letterforms centered around (0, 0)
  const s = [
    ...createArcPoints(0, 4.5, 4.2, Math.PI * 0.2, Math.PI * 1.5, 26),
    ...createLinePoints(-0.8, 0.3, 0.8, -0.3, 8),
    ...createArcPoints(0, -4.2, 4.2, Math.PI * 0.5, -Math.PI * 0.8, 26),
  ];

  const o = [
    ...createArcPoints(12.5, 0, 5.2, 0, Math.PI * 2, 46),
  ];

  const h = [
    ...createLinePoints(22, -8.5, 22, 8.5, 24),
    ...createLinePoints(30, -8.5, 30, 8.5, 24),
    ...createLinePoints(22, 0, 30, 0, 18),
  ];

  const e = [
    ...createLinePoints(35, -8.5, 35, 8.5, 24),
    ...createLinePoints(35, 8.5, 43, 8.5, 18),
    ...createLinePoints(35, 0, 41.5, 0, 16),
    ...createLinePoints(35, -8.5, 43, -8.5, 18),
  ];

  const l = [
    ...createLinePoints(48, -8.5, 48, 8.5, 24),
    ...createLinePoints(48, -8.5, 56, -8.5, 18),
  ];

  const rawPoints = centerPoints([...s, ...o, ...h, ...e, ...l]);
  const count = rawPoints.length;
  const points: THREE.Vector3[] = [];

  for (let i = 0; i < total; i += 1) {
    const base = rawPoints[i % count];
    const z = ((i % 5) - 2) * 0.2;
    points.push(new THREE.Vector3(base.x, base.y, z));
  }

  const scale = (radius * 1.15) / 30;
  return points.map((point) => point.multiplyScalar(scale));
}

const ThreeSphereHome = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { theme } = useTheme();
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const particleMeshRef = useRef<{ mesh: THREE.InstancedMesh; count: number } | null>(null);

  useEffect(() => {
    const entry = particleMeshRef.current;
    if (!entry) return;
    const palette = getSpherePalette(theme);
    for (let i = 0; i < entry.count; i += 1) {
      entry.mesh.setColorAt(i, palette[i % palette.length]);
    }
    if (entry.mesh.instanceColor) entry.mesh.instanceColor.needsUpdate = true;
  }, [theme]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const mousePos = { x: 0.5, y: 0.5 };
    let phase = 0;
    let frame = 0;
    let visible = true;
    const tempVec = new THREE.Vector3();

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(95, 1, 0.1, 1000);
    camera.position.z = 30;

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: false,
      powerPreference: "low-power",
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.4));
    container.appendChild(renderer.domElement);

    const boxSize = 0.22;
    const geometry = new THREE.BoxGeometry(boxSize, boxSize, boxSize);
    const material = new THREE.MeshBasicMaterial({
      transparent: true,
      color: 0xffffff,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const palette = getSpherePalette(themeRef.current);

    const compact = window.matchMedia("(max-width: 1023px)").matches;
    const pitchSegments = compact ? 36 : 60;
    const elevationSegments = Math.max(12, Math.floor(pitchSegments / 2));
    const particles = pitchSegments * elevationSegments;
    const side = Math.pow(particles, 1 / 3);
    const radius = compact ? 10 : 16;
    const aiTargets = buildAIPoints(radius, particles);
    const sohelTargets = buildSOHELPoints(radius, particles);

    const parentContainer = new THREE.Object3D();
    const particleMesh = new THREE.InstancedMesh(geometry, material, particles);
    const dummy = new THREE.Object3D();
    const positions: THREE.Vector3[] = [];
    const dests: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [];
    const speeds: THREE.Vector3[] = [];

    scene.add(parentContainer);
    parentContainer.add(particleMesh);

    function posInBox(place: number) {
      return (place / side - 0.5) * radius * 1.2;
    }

    let index = 0;
    for (let p = 0; p < pitchSegments; p += 1) {
      const pitch = (Math.PI * 2 * p) / pitchSegments;

      for (let e = 0; e < elevationSegments; e += 1) {
        const elevation = Math.PI * (e / elevationSegments - 0.5);
        const sphereDest = new THREE.Vector3(
          Math.cos(pitch) * Math.cos(elevation) * radius,
          Math.sin(elevation) * radius,
          Math.sin(pitch) * Math.cos(elevation) * radius,
        );

        const boxPosition = new THREE.Vector3(
          posInBox(index % side),
          posInBox(Math.floor(index / side) % side),
          posInBox(Math.floor(index / Math.pow(side, 2)) % side),
        );

        const diamondDest = new THREE.Vector3(
          Math.cos(pitch) * radius * Math.abs(Math.cos(elevation)),
          Math.sin(elevation) * radius * 0.7,
          Math.sin(pitch) * radius * Math.abs(Math.cos(elevation)),
        );

        const aiDest = aiTargets[index];
        positions[index] = sphereDest.clone();
        dests[index] = [sphereDest.clone(), boxPosition.clone(), diamondDest.clone(), aiDest.clone(), sohelTargets[index].clone()];
        speeds[index] = new THREE.Vector3();

        dummy.position.copy(positions[index]);
        dummy.lookAt(dests[index][0]);
        dummy.updateMatrix();
        particleMesh.setMatrixAt(index, dummy.matrix);
        particleMesh.setColorAt(index, palette[index % palette.length]);
        index += 1;
      }
    }
    particleMesh.instanceMatrix.needsUpdate = true;
    if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;
    particleMeshRef.current = { mesh: particleMesh, count: particles };

    const resize = () => {
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      const aspect = width / height;
      camera.aspect = aspect;
      // Keep the full sphere & centered text inside narrow phone viewports.
      camera.position.z = aspect < 1 ? Math.min(48, 30 / Math.max(aspect, 0.62)) : 30;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };

    const onMouseMove = (event: MouseEvent) => {
      mousePos.x = event.clientX / window.innerWidth;
      mousePos.y = event.clientY / window.innerHeight;
    };

    const render = () => {
      if (!visible || document.hidden) return;

      phase += 0.008;
      const phaseIndex = Math.floor(phase) % 5;

      for (let i = 0; i < particles; i += 1) {
        const particle = positions[i];
        const dest = dests[i][phaseIndex];
        const diff = tempVec.copy(dest).sub(particle);
        speeds[i].multiplyScalar(0.92);
        speeds[i].add(diff.multiplyScalar(0.032));
        particle.add(speeds[i]);

        dummy.position.copy(particle);
        dummy.lookAt(dest);
        dummy.updateMatrix();
        particleMesh.setMatrixAt(i, dummy.matrix);
      }

      particleMesh.instanceMatrix.needsUpdate = true;
      parentContainer.rotation.y = phase * 0.85;
      parentContainer.rotation.x = (mousePos.y - 0.5) * Math.PI * 0.12;
      parentContainer.rotation.z = (mousePos.x - 0.5) * Math.PI * 0.06;

      renderer.render(scene, camera);
      frame = requestAnimationFrame(render);
    };

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      cancelAnimationFrame(frame);
      if (visible) frame = requestAnimationFrame(render);
    });

    const resizeObserver = new ResizeObserver(resize);
    const onVisibilityChange = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden && visible) frame = requestAnimationFrame(render);
    };

    window.addEventListener("mousemove", onMouseMove);
    document.addEventListener("visibilitychange", onVisibilityChange);
    observer.observe(container);
    resizeObserver.observe(container);
    resize();
    render();

    return () => {
      particleMeshRef.current = null;
      cancelAnimationFrame(frame);
      window.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      observer.disconnect();
      resizeObserver.disconnect();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={containerRef} className="three-home-canvas" aria-hidden="true" />;
};

export default ThreeSphereHome;
