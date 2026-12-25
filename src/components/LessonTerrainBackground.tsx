import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useTheme } from "@/hooks/useTheme";
import { cn } from "@/lib/utils";

type LessonTerrainBackgroundProps = {
  className?: string;
  paused?: boolean;
};

function terrainHeight(x: number, y: number) {
  return (
    Math.sin(x * 0.55) * 0.8 +
    Math.cos(y * 0.65) * 0.7 +
    Math.sin((x + y) * 0.32) * 0.9 +
    Math.cos(Math.sqrt(x * x + y * y) * 0.9) * 0.45
  );
}

export function LessonTerrainBackground({ className, paused = false }: LessonTerrainBackgroundProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const resumeRef = useRef<(() => void) | null>(null);
  const { theme } = useTheme();
  const palette = useMemo(() => {
    if (theme === "dark") return { fog: 0x05070f, colors: [0xffffff] };
    if (theme === "light") return { fog: 0xf8fbff, colors: [0x00ff66] };
    if (theme === "retro") return { fog: 0x030c03, colors: [0x22ff44, 0xd4ff00] };
    if (theme === "futuristic") return { fog: 0x0d061c, colors: [0xa855f7, 0x3b82f6, 0xfacc15, 0x22c55e] };
    if (theme === "meta") return { fog: 0x0b141a, colors: [0x25d366, 0x0866ff, 0xe1306c] };
    if (theme === "doom") return { fog: 0x120505, colors: [0xff2414, 0xff7b00] };
    if (theme === "paper") return { fog: 0xf3ead8, colors: [0x9e5023, 0x5c3a21] };
    return { fog: 0x05070f, colors: [0xff2038, 0x00a6ff] };
  }, [theme]);

  useEffect(() => {
    const mount = mountRef.current;

    if (!mount) return;

    let frameId = 0;
    let lastTimeMsec: number | null = null;

    const w = Math.max(1, mount.clientWidth);
    const h = Math.max(1, mount.clientHeight);
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: "low-power" });
    renderer.setClearColor?.(palette.fog, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.setSize(w, h, false);
    renderer.domElement.className = "h-full w-full";
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(palette.fog, 0, 45);

    const camera = new THREE.PerspectiveCamera(
      25,
      w / h,
      0.01,
      1000,
    );
    camera.position.z = 15;
    camera.position.y = 2;
    camera.lookAt(new THREE.Vector3(0, 0, 0));

    scene.add(new THREE.AmbientLight(0x202020));

    const keyLight = new THREE.DirectionalLight(0xffffff, 5);
    keyLight.position.set(0.5, 0, 2);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xffffff, 1.5);
    fillLight.position.set(-0.5, -0.5, -2);
    scene.add(fillLight);

    const geometry = new THREE.PlaneGeometry(20, 20, 36, 36);
    const positionAttribute = geometry.attributes.position as THREE.BufferAttribute;
    const lookTarget = new THREE.Vector3(0, 1, 0);

    for (let i = 0; i < positionAttribute.count; i += 1) {
      const x = positionAttribute.getX(i);
      const y = positionAttribute.getY(i);
      positionAttribute.setZ(i, terrainHeight(x, y));
    }

    geometry.computeVertexNormals();

    const meshes = palette.colors.map((color, index) => {
      const material = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: theme === "light" ? 0.55 : theme === "futuristic" ? 0.28 : theme === "meta" ? 0.32 : 0.42,
        wireframe: true,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.lookAt(lookTarget);
      mesh.scale.y = 3.5;
      mesh.scale.x = 3;
      mesh.scale.z = 0.2;
      mesh.scale.multiplyScalar(10);
      mesh.position.x = index * 0.18;
      mesh.position.y = index * -0.12;
      scene.add(mesh);
      return { mesh, material };
    });

    const handleResize = () => {
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      renderer.render(scene, camera);
    };

    const animate = (nowMsec: number) => {
      if (document.hidden || pausedRef.current) {
        frameId = 0;
        return;
      }

      frameId = requestAnimationFrame(animate);
      lastTimeMsec = lastTimeMsec || nowMsec - 1000 / 30;
      const deltaMsec = nowMsec - lastTimeMsec;
      if (deltaMsec < 33) return;
      const clampedDelta = Math.min(200, deltaMsec);
      lastTimeMsec = nowMsec;

      meshes.forEach(({ mesh }, index) => {
        mesh.rotation.z += (index === 0 ? 0.2 : -0.14) * (clampedDelta / 1000);
      });

      renderer.render(scene, camera);
    };

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) {
        cancelAnimationFrame(frameId);
        frameId = 0;
      } else if (!document.hidden && !pausedRef.current && !frameId) {
        frameId = requestAnimationFrame(animate);
      }
    });
    observer.observe(mount);
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(mount);

    const handleVisibilityChange = () => {
      if (document.hidden) {
        cancelAnimationFrame(frameId);
        frameId = 0;
      } else if (!document.hidden && !pausedRef.current && !frameId) {
        frameId = requestAnimationFrame(animate);
      }
    };

    window.addEventListener("resize", handleResize);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    resumeRef.current = () => {
      if (!document.hidden && !pausedRef.current && !frameId) {
        lastTimeMsec = null;
        frameId = requestAnimationFrame(animate);
      }
    };
    renderer.render(scene, camera);
    if (!pausedRef.current) frameId = requestAnimationFrame(animate);

    return () => {
      resumeRef.current = null;
      resizeObserver.disconnect();
      observer.disconnect();
      cancelAnimationFrame(frameId);
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);

      meshes.forEach(({ material }) => {
        if (typeof material.dispose === "function") material.dispose();
      });

      if (typeof geometry.dispose === "function") geometry.dispose();

      if (typeof renderer.dispose === "function") {
        renderer.dispose();
      } else {
        const gl = renderer.getContext?.();
        gl?.getExtension?.("WEBGL_lose_context")?.loseContext?.();
      }

      renderer.domElement.parentNode?.removeChild(renderer.domElement);
    };
  }, [palette, theme]);

  useEffect(() => {
    if (!paused) resumeRef.current?.();
  }, [paused]);

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className={cn("pointer-events-none fixed inset-0 z-0 overflow-hidden", className)}
    />
  );
}
