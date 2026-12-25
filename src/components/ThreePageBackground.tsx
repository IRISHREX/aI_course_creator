import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useTheme, type ThemeName } from "@/hooks/useTheme";
import { cn } from "@/lib/utils";

function getBackgroundColors(theme: ThemeName) {
  if (theme === "futuristic") {
    return {
      rings: [0xb45eff, 0x3b82f6, 0x22c55e],
      dots: 0xfacc15,
    };
  }
  if (theme === "meta") {
    return {
      rings: [0x25d366, 0x0866ff, 0xe1306c],
      dots: 0xfcaf45,
    };
  }
  return {
    rings: [0x38e8ff, 0x38e8ff, 0x38e8ff],
    dots: 0x9b5cff,
  };
}

const ThreePageBackground = ({ className, paused = false }: { className?: string; paused?: boolean }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const resumeRef = useRef<(() => void) | null>(null);
  const { theme } = useTheme();
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const materialsRef = useRef<{ ringMaterials: THREE.LineBasicMaterial[]; dotMaterial: THREE.PointsMaterial } | null>(null);

  useEffect(() => {
    const mats = materialsRef.current;
    if (!mats) return;
    const colors = getBackgroundColors(theme);
    mats.ringMaterials.forEach((mat, index) => {
      mat.color.setHex(colors.rings[index % colors.rings.length]);
    });
    mats.dotMaterial.color.setHex(colors.dots);
  }, [theme]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let frame = 0;
    let visible = true;
    let lastFrame = 0;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
    camera.position.z = 16;

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: "low-power" });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    container.appendChild(renderer.domElement);

    const group = new THREE.Group();
    scene.add(group);

    const initialColors = getBackgroundColors(themeRef.current);
    const ringMaterials: THREE.LineBasicMaterial[] = [];

    const rings = [4.5, 7, 10].map((radius, index) => {
      const material = new THREE.LineBasicMaterial({
        color: initialColors.rings[index % initialColors.rings.length],
        transparent: true,
        opacity: 0.2,
      });
      ringMaterials.push(material);
      const points = new THREE.EllipseCurve(0, 0, radius, radius * 0.55, 0, Math.PI * 2, false, 0)
        .getPoints(160);
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const ring = new THREE.LineLoop(geometry, material);
      ring.rotation.x = Math.PI / (2.7 + index * 0.3);
      ring.rotation.y = index * 0.6;
      group.add(ring);
      return ring;
    });

    const dotGeometry = new THREE.BufferGeometry();
    const dotCount = 110;
    const positions = new Float32Array(dotCount * 3);
    for (let i = 0; i < dotCount; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * 34;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 20;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 12;
    }
    dotGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const dotMaterial = new THREE.PointsMaterial({
      color: initialColors.dots,
      size: 0.035,
      transparent: true,
      opacity: 0.5,
    });
    const dots = new THREE.Points(dotGeometry, dotMaterial);
    scene.add(dots);
    materialsRef.current = { ringMaterials, dotMaterial };

    const resize = () => {
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };

    const render = (now = 0) => {
      if (!visible || document.hidden || pausedRef.current) {
        frame = 0;
        return;
      }
      frame = requestAnimationFrame(render);
      if (now - lastFrame < 33) return;
      lastFrame = now;
      group.rotation.y += 0.0032;
      group.rotation.z += 0.0014;
      rings.forEach((ring, index) => {
        ring.rotation.z += 0.0018 * (index + 1);
      });
      dots.rotation.y -= 0.0016;
      renderer.render(scene, camera);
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

    resizeObserver.observe(container);
    observer.observe(container);
    document.addEventListener("visibilitychange", onVisibilityChange);
    resize();
    resumeRef.current = () => {
      if (visible && !document.hidden && !pausedRef.current && !frame) {
        frame = requestAnimationFrame(render);
      }
    };
    renderer.render(scene, camera);
    if (!pausedRef.current) frame = requestAnimationFrame(render);

    return () => {
      materialsRef.current = null;
      resumeRef.current = null;
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      resizeObserver.disconnect();
      observer.disconnect();
      rings.forEach((ring) => ring.geometry.dispose());
      dotGeometry.dispose();
      ringMaterials.forEach((mat) => mat.dispose());
      dotMaterial.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, []);

  useEffect(() => {
    if (!paused) resumeRef.current?.();
  }, [paused]);

  return <div ref={containerRef} className={cn("pointer-events-none absolute inset-0 z-0 overflow-hidden", className)} aria-hidden="true" />;
};

export default ThreePageBackground;
