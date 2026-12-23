import { useEffect, useRef } from "react";
import * as THREE from "three";
import { cn } from "@/lib/utils";

type ThreeParticleBackgroundProps = {
  className?: string;
  paused?: boolean;
};

export function ThreeParticleBackground({ className, paused = false }: ThreeParticleBackgroundProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const resumeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let mousePos = { x: 0.5, y: 0.5 };
    let phase = 0;
    let frameId = 0;
    let visible = true;
    let lastFrameTime = 0;

    const w = Math.max(1, mount.clientWidth);
    const h = Math.max(1, mount.clientHeight);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      95,
      w / h,
      0.1,
      1000,
    );
    camera.position.z = 30;

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.setSize(w, h, false);
    renderer.domElement.className = "h-full w-full";
    mount.appendChild(renderer.domElement);

    const boxSize = 0.22;
    const geometry = new THREE.BoxGeometry(boxSize, boxSize, boxSize);
    const material = new THREE.MeshBasicMaterial({
      transparent: true,
      color: 0xff0000,
      opacity: 0.4,
      side: THREE.DoubleSide,
    });

    const pitchSegments = 32;
    const elevationSegments = 14;
    const total = pitchSegments * elevationSegments;
    const side = Math.pow(total, 1 / 3);
    const radius = 16;

    const instanced = new THREE.InstancedMesh(geometry, material, total);
    instanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(instanced);

    const posInBox = (place: number) => ((place / side) - 0.5) * radius * 1.2;
    const positions = new Float32Array(total * 3);
    const velocities = new Float32Array(total * 3);
    const destA = new Float32Array(total * 3);
    const destB = new Float32Array(total * 3);

    let idx = 0;
    for (let p = 0; p < pitchSegments; p += 1) {
      const pitch = (Math.PI * 2 * p) / pitchSegments;
      for (let e = 0; e < elevationSegments; e += 1) {
        const elevation = Math.PI * (e / elevationSegments - 0.5);
        const i3 = idx * 3;
        destA[i3] = Math.cos(pitch) * Math.cos(elevation) * radius;
        destA[i3 + 1] = Math.sin(elevation) * radius;
        destA[i3 + 2] = Math.sin(pitch) * Math.cos(elevation) * radius;

        const bx = posInBox(idx % side);
        const by = posInBox(Math.floor(idx / side) % side);
        const bz = posInBox(Math.floor(idx / (side * side)) % side);
        destB[i3] = bx;
        destB[i3 + 1] = by;
        destB[i3 + 2] = bz;
        positions[i3] = bx;
        positions[i3 + 1] = by;
        positions[i3 + 2] = bz;
        idx += 1;
      }
    }

    const dummy = new THREE.Object3D();
    for (let i = 0; i < total; i += 1) {
      const i3 = i * 3;
      dummy.position.set(destA[i3], destA[i3 + 1], destA[i3 + 2]);
      dummy.updateMatrix();
      instanced.setMatrixAt(i, dummy.matrix);
      positions[i3] = destA[i3];
      positions[i3 + 1] = destA[i3 + 1];
      positions[i3 + 2] = destA[i3 + 2];
    }
    instanced.instanceMatrix.needsUpdate = true;

    const handleMouseMove = (event: MouseEvent) => {
      mousePos.x = event.clientX / window.innerWidth;
      mousePos.y = event.clientY / window.innerHeight;
    };

    const handleResize = () => {
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      renderer.render(scene, camera);
    };

    const render = (now = 0) => {
      if (!visible || document.hidden || pausedRef.current) {
        frameId = 0;
        return;
      }
      frameId = requestAnimationFrame(render);
      if (now - lastFrameTime < 33) return;
      lastFrameTime = now;

      phase += 0.004;
      const useA = Math.floor(phase) % 2 === 0;
      const dest = useA ? destA : destB;

      for (let i = 0; i < total; i += 1) {
        const i3 = i * 3;
        const dx = dest[i3] - positions[i3];
        const dy = dest[i3 + 1] - positions[i3 + 1];
        const dz = dest[i3 + 2] - positions[i3 + 2];

        velocities[i3] = velocities[i3] / 1.04 + dx / 220;
        velocities[i3 + 1] = velocities[i3 + 1] / 1.04 + dy / 220;
        velocities[i3 + 2] = velocities[i3 + 2] / 1.04 + dz / 220;

        positions[i3] += velocities[i3];
        positions[i3 + 1] += velocities[i3 + 1];
        positions[i3 + 2] += velocities[i3 + 2];

        dummy.position.set(positions[i3], positions[i3 + 1], positions[i3 + 2]);
        dummy.updateMatrix();
        instanced.setMatrixAt(i, dummy.matrix);
      }
      instanced.instanceMatrix.needsUpdate = true;

      instanced.rotation.y = phase * 3;
      instanced.rotation.x = (mousePos.y - 0.5) * Math.PI * 0.65;
      instanced.rotation.z = (mousePos.x - 0.5) * Math.PI * 0.65;

      renderer.render(scene, camera);
    };

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !document.hidden && !pausedRef.current && !frameId) {
        frameId = requestAnimationFrame(render);
      } else if (!visible) {
        cancelAnimationFrame(frameId);
        frameId = 0;
      }
    });
    observer.observe(mount);
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(mount);

    const handleVisibilityChange = () => {
      if (document.hidden) {
        cancelAnimationFrame(frameId);
        frameId = 0;
      } else if (visible && !pausedRef.current && !frameId) {
        frameId = requestAnimationFrame(render);
      }
    };

    document.addEventListener("mousemove", handleMouseMove, { passive: true });
    window.addEventListener("resize", handleResize);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    resumeRef.current = () => {
      if (visible && !document.hidden && !pausedRef.current && !frameId) {
        frameId = requestAnimationFrame(render);
      }
    };
    renderer.render(scene, camera);
    if (!pausedRef.current) frameId = requestAnimationFrame(render);

    return () => {
      resumeRef.current = null;
      resizeObserver.disconnect();
      observer.disconnect();
      cancelAnimationFrame(frameId);
      document.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);

      geometry.dispose();
      material.dispose();
      instanced.dispose();
      renderer.dispose();
      renderer.domElement.parentNode?.removeChild(renderer.domElement);
    };
  }, []);

  useEffect(() => {
    if (!paused) resumeRef.current?.();
  }, [paused]);

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 z-0 overflow-hidden opacity-70",
        className,
      )}
    />
  );
}
