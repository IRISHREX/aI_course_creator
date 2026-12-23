import { useEffect, useRef } from "react";
import * as THREE from "three";
import { cn } from "@/lib/utils";

export type PlayThreePreset = "molecules" | "explosion" | "dna" | "shapeshift";

interface PlayModeThreeBackgroundProps {
  preset: PlayThreePreset;
  className?: string;
}

export function PlayModeThreeBackground({ preset, className }: PlayModeThreeBackgroundProps) {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let frameId = 0;
    let visible = true;
    let lastFrame = 0;
    let t = 0;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      52,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.1,
      200,
    );
    camera.position.set(0, 0, preset === "dna" ? 19 : preset === "shapeshift" ? 12 : 17);

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: "low-power" });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.domElement.className = "h-full w-full";
    mount.appendChild(renderer.domElement);

    const disposables: Array<{ dispose: () => void }> = [];
    const root = new THREE.Group();
    scene.add(root);

    let stepScene: (elapsed: number) => void = () => {};

    if (preset === "molecules") {
      const nodeCount = 34;
      const sphereGeo = new THREE.SphereGeometry(0.24, 10, 10);
      const sphereMat = new THREE.MeshBasicMaterial({ color: 0x38e8ff, transparent: true, opacity: 0.85 });
      const nodes = new THREE.InstancedMesh(sphereGeo, sphereMat, nodeCount);
      nodes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      root.add(nodes);

      const maxEdges = (nodeCount * (nodeCount - 1)) / 2;
      const linePositions = new Float32Array(maxEdges * 6);
      const lineGeo = new THREE.BufferGeometry();
      const lineAttr = new THREE.BufferAttribute(linePositions, 3);
      lineAttr.setUsage(THREE.DynamicDrawUsage);
      lineGeo.setAttribute("position", lineAttr);
      const lineMat = new THREE.LineBasicMaterial({ color: 0x818cf8, transparent: true, opacity: 0.42 });
      const lines = new THREE.LineSegments(lineGeo, lineMat);
      root.add(lines);

      disposables.push(sphereGeo, sphereMat, nodes, lineGeo, lineMat);

      const baseDirs = Array.from({ length: nodeCount }, (_, i) => {
        const phi = Math.acos(1 - (2 * (i + 0.5)) / nodeCount);
        const theta = Math.PI * (1 + Math.sqrt(5)) * i;
        return {
          x: Math.sin(phi) * Math.cos(theta),
          y: Math.sin(phi) * Math.sin(theta),
          z: Math.cos(phi),
          phase: i * 0.47,
          radius: 2.8 + (i % 5) * 0.9,
        };
      });

      const coords = new Float32Array(nodeCount * 3);
      const dummy = new THREE.Object3D();

      stepScene = (elapsed) => {
        const breathe = 0.65 + 0.55 * Math.sin(elapsed * 0.75);
        for (let i = 0; i < nodeCount; i += 1) {
          const b = baseDirs[i];
          const r = b.radius * breathe + Math.sin(elapsed * 1.1 + b.phase) * 0.65;
          const x = b.x * r;
          const y = b.y * r * 0.82;
          const z = b.z * r;
          coords[i * 3] = x;
          coords[i * 3 + 1] = y;
          coords[i * 3 + 2] = z;
          dummy.position.set(x, y, z);
          const s = 0.8 + 0.35 * Math.sin(elapsed * 1.8 + b.phase);
          dummy.scale.setScalar(s);
          dummy.updateMatrix();
          nodes.setMatrixAt(i, dummy.matrix);
        }
        nodes.instanceMatrix.needsUpdate = true;

        let lineIdx = 0;
        const thresholdSq = 4.6 * 4.6;
        for (let i = 0; i < nodeCount; i += 1) {
          const ix = coords[i * 3];
          const iy = coords[i * 3 + 1];
          const iz = coords[i * 3 + 2];
          for (let j = i + 1; j < nodeCount; j += 1) {
            const dx = ix - coords[j * 3];
            const dy = iy - coords[j * 3 + 1];
            const dz = iz - coords[j * 3 + 2];
            const dSq = dx * dx + dy * dy + dz * dz;
            if (dSq < thresholdSq) {
              const p = lineIdx * 6;
              linePositions[p] = ix;
              linePositions[p + 1] = iy;
              linePositions[p + 2] = iz;
              linePositions[p + 3] = coords[j * 3];
              linePositions[p + 4] = coords[j * 3 + 1];
              linePositions[p + 5] = coords[j * 3 + 2];
              lineIdx += 1;
            }
          }
        }
        lineGeo.setDrawRange(0, lineIdx * 2);
        lineAttr.needsUpdate = true;
        root.rotation.y = elapsed * 0.18;
        root.rotation.x = Math.sin(elapsed * 0.25) * 0.22;
      };
    } else if (preset === "explosion") {
      const count = 260;
      const geo = new THREE.OctahedronGeometry(0.14, 0);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88 });
      const mesh = new THREE.InstancedMesh(geo, mat, count);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      root.add(mesh);

      const palette = [new THREE.Color(0x22d3ee), new THREE.Color(0xf472b6), new THREE.Color(0xfbbf24), new THREE.Color(0xa78bfa)];
      const dirs = Array.from({ length: count }, (_, i) => {
        const u = Math.random() * 2 - 1;
        const theta = Math.random() * Math.PI * 2;
        const sq = Math.sqrt(1 - u * u);
        mesh.setColorAt(i, palette[i % palette.length]);
        return {
          x: sq * Math.cos(theta),
          y: sq * Math.sin(theta),
          z: u,
          speed: 3.5 + (i % 7) * 0.9,
          spin: (i % 2 === 0 ? 1 : -1) * (0.5 + (i % 4) * 0.25),
        };
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      disposables.push(geo, mat, mesh);

      const dummy = new THREE.Object3D();
      stepScene = (elapsed) => {
        const cycle = (elapsed * 0.34) % 1; // 0..1 burst & implode
        const burst = cycle < 0.72
          ? Math.pow(cycle / 0.72, 0.45)
          : 1 - Math.pow((cycle - 0.72) / 0.28, 2);
        const scale = 0.45 + Math.sin(cycle * Math.PI) * 0.95;

        for (let i = 0; i < count; i += 1) {
          const d = dirs[i];
          const r = d.speed * burst;
          dummy.position.set(d.x * r, d.y * r, d.z * r);
          dummy.rotation.set(elapsed * d.spin, elapsed * d.spin * 0.7, 0);
          dummy.scale.setScalar(scale);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
        root.rotation.y = elapsed * 0.22;
        root.rotation.z = elapsed * 0.08;
      };
    } else if (preset === "dna") {
      const pairs = 26;
      const sphereGeo = new THREE.SphereGeometry(0.22, 10, 10);
      const matA = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.9 });
      const matB = new THREE.MeshBasicMaterial({ color: 0xf472b6, transparent: true, opacity: 0.9 });
      const strandA = new THREE.InstancedMesh(sphereGeo, matA, pairs);
      const strandB = new THREE.InstancedMesh(sphereGeo, matB, pairs);
      strandA.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      strandB.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      root.add(strandA, strandB);

      const rungPositions = new Float32Array(pairs * 6);
      const rungGeo = new THREE.BufferGeometry();
      const rungAttr = new THREE.BufferAttribute(rungPositions, 3);
      rungAttr.setUsage(THREE.DynamicDrawUsage);
      rungGeo.setAttribute("position", rungAttr);
      const rungMat = new THREE.LineBasicMaterial({ color: 0xa5f3fc, transparent: true, opacity: 0.38 });
      const rungs = new THREE.LineSegments(rungGeo, rungMat);
      root.add(rungs);

      disposables.push(sphereGeo, matA, matB, strandA, strandB, rungGeo, rungMat);

      const dummy = new THREE.Object3D();
      stepScene = (elapsed) => {
        const radius = 2.6;
        const height = 13.5;
        for (let i = 0; i < pairs; i += 1) {
          const frac = i / (pairs - 1) - 0.5;
          const y = frac * height;
          const angle = frac * Math.PI * 3.4 + elapsed * 1.15;
          const ax = Math.cos(angle) * radius;
          const az = Math.sin(angle) * radius;
          const bx = Math.cos(angle + Math.PI) * radius;
          const bz = Math.sin(angle + Math.PI) * radius;

          dummy.position.set(ax, y, az);
          dummy.scale.setScalar(0.95 + 0.15 * Math.sin(elapsed * 2 + i * 0.4));
          dummy.updateMatrix();
          strandA.setMatrixAt(i, dummy.matrix);

          dummy.position.set(bx, y, bz);
          dummy.updateMatrix();
          strandB.setMatrixAt(i, dummy.matrix);

          const p = i * 6;
          rungPositions[p] = ax;
          rungPositions[p + 1] = y;
          rungPositions[p + 2] = az;
          rungPositions[p + 3] = bx;
          rungPositions[p + 4] = y;
          rungPositions[p + 5] = bz;
        }
        strandA.instanceMatrix.needsUpdate = true;
        strandB.instanceMatrix.needsUpdate = true;
        rungAttr.needsUpdate = true;
        root.rotation.z = 0.28;
        root.rotation.x = Math.sin(elapsed * 0.4) * 0.18;
      };
    } else {
      // shapeshift
      const outerGeo = new THREE.IcosahedronGeometry(3.4, 2);
      const posAttr = outerGeo.attributes.position as THREE.BufferAttribute;
      const basePos = new Float32Array(posAttr.array.length);
      basePos.set(posAttr.array as Float32Array);

      const outerMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        wireframe: true,
        transparent: true,
        opacity: 0.45,
      });
      const outerMesh = new THREE.Mesh(outerGeo, outerMat);

      const innerGeo = new THREE.OctahedronGeometry(1.75, 1);
      const innerMat = new THREE.MeshBasicMaterial({
        color: 0xc084fc,
        wireframe: true,
        transparent: true,
        opacity: 0.55,
      });
      const innerMesh = new THREE.Mesh(innerGeo, innerMat);
      root.add(outerMesh, innerMesh);
      disposables.push(outerGeo, outerMat, innerGeo, innerMat);

      stepScene = (elapsed) => {
        const arr = posAttr.array as Float32Array;
        const morphA = Math.sin(elapsed * 0.7) * 0.5 + 0.5;
        const morphB = Math.cos(elapsed * 0.45) * 0.5 + 0.5;
        for (let i = 0; i < posAttr.count; i += 1) {
          const i3 = i * 3;
          const bx = basePos[i3];
          const by = basePos[i3 + 1];
          const bz = basePos[i3 + 2];
          const wave = Math.sin(bx * 1.4 + elapsed * 1.5) * Math.cos(by * 1.4 - elapsed * 1.2);
          const spike = 1 + morphA * 0.42 * wave + morphB * 0.25 * Math.sin(bz * 1.8 + elapsed);
          arr[i3] = bx * spike;
          arr[i3 + 1] = by * spike;
          arr[i3 + 2] = bz * spike;
        }
        posAttr.needsUpdate = true;
        outerMat.color.setHSL((elapsed * 0.05) % 1, 0.8, 0.62);
        outerMesh.rotation.y = elapsed * 0.35;
        outerMesh.rotation.x = elapsed * 0.2;
        innerMesh.rotation.y = -elapsed * 0.5;
        innerMesh.rotation.z = elapsed * 0.3;
        const innerScale = 0.8 + 0.25 * Math.sin(elapsed * 1.3);
        innerMesh.scale.setScalar(innerScale);
      };
    }

    const handleResize = () => {
      if (!mount.clientWidth || !mount.clientHeight) return;
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };

    const render = (now = 0) => {
      if (!visible || document.hidden) {
        frameId = 0;
        return;
      }
      frameId = requestAnimationFrame(render);
      if (now - lastFrame < 33) return;
      lastFrame = now;
      t += 0.033;
      stepScene(t);
      renderer.render(scene, camera);
    };

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !document.hidden && !frameId) {
        frameId = requestAnimationFrame(render);
      } else if (!visible) {
        cancelAnimationFrame(frameId);
        frameId = 0;
      }
    });
    observer.observe(mount);

    const handleVisibilityChange = () => {
      if (document.hidden) {
        cancelAnimationFrame(frameId);
        frameId = 0;
      } else if (visible && !frameId) {
        frameId = requestAnimationFrame(render);
      }
    };

    window.addEventListener("resize", handleResize);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    render();

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frameId);
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      renderer.domElement.parentNode?.removeChild(renderer.domElement);
    };
  }, [preset]);

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className={cn("pointer-events-none fixed inset-0 z-0 overflow-hidden", className)}
    />
  );
}
