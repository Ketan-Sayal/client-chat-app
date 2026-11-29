import { useEffect, useRef } from 'react';
import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Scene,
  WebGLRenderer,
} from 'three';

/**
 * Lightweight, GPU-friendly Three.js ambient scene for Auth and Empty Chat states.
 * Respects prefers-reduced-motion, caps DPR, and disposes WebGL resources cleanly.
 */
const AmbientThreeCanvas = ({ variant = 'auth', className = '' }) => {
  const containerRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let renderer;
    try {
      renderer = new WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
      });
    } catch {
      return;
    }

    const scene = new Scene();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const camera = new PerspectiveCamera(50, width / height, 0.1, 100);
    camera.position.z = variant === 'empty' ? 6.5 : 5.5;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    container.appendChild(canvas);

    const rootGroup = new Group();
    scene.add(rootGroup);

    // Particle starfield / signal nodes
    const particleCount = variant === 'empty' ? 110 : 160;
    const positions = new Float32Array(particleCount * 3);
    const colors = new Float32Array(particleCount * 3);
    const palette = [
      new Color('#6366f1'),
      new Color('#8b5cf6'),
      new Color('#06b6d4'),
      new Color('#38bdf8'),
    ];

    for (let i = 0; i < particleCount; i++) {
      const i3 = i * 3;
      const radius = variant === 'empty' ? 2.2 + Math.random() * 2.8 : 2.0 + Math.random() * 3.4;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);

      positions[i3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i3 + 1] = radius * Math.sin(phi) * Math.sin(theta) * 0.78;
      positions[i3 + 2] = radius * Math.cos(phi);

      const c = palette[i % palette.length];
      colors[i3] = c.r;
      colors[i3 + 1] = c.g;
      colors[i3 + 2] = c.b;
    }

    const particlesGeometry = new BufferGeometry();
    particlesGeometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    particlesGeometry.setAttribute('color', new Float32BufferAttribute(colors, 3));

    const particlesMaterial = new PointsMaterial({
      size: variant === 'empty' ? 0.045 : 0.055,
      vertexColors: true,
      transparent: true,
      opacity: variant === 'empty' ? 0.55 : 0.75,
      blending: AdditiveBlending,
      depthWrite: false,
    });

    const particles = new Points(particlesGeometry, particlesMaterial);
    rootGroup.add(particles);

    // Subtle geometric wireframe core
    const icoRadius = variant === 'empty' ? 1.55 : 1.75;
    const icoGeo = new IcosahedronGeometry(icoRadius, 1);
    const icoMat = new MeshBasicMaterial({
      color: variant === 'empty' ? '#4f46e5' : '#6366f1',
      wireframe: true,
      transparent: true,
      opacity: variant === 'empty' ? 0.14 : 0.18,
    });
    const icoMesh = new Mesh(icoGeo, icoMat);
    rootGroup.add(icoMesh);

    // Secondary outer halo wireframe
    const outerGeo = new IcosahedronGeometry(icoRadius * 1.38, 1);
    const outerMat = new MeshBasicMaterial({
      color: '#06b6d4',
      wireframe: true,
      transparent: true,
      opacity: variant === 'empty' ? 0.07 : 0.09,
    });
    const outerMesh = new Mesh(outerGeo, outerMat);
    rootGroup.add(outerMesh);

    const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
    const handlePointerMove = (e) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.targetX = ((e.clientX - rect.left) / rect.width - 0.5) * 0.45;
      pointer.targetY = ((e.clientY - rect.top) / rect.height - 0.5) * 0.45;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        const h = entry.contentRect.height;
        if (w > 0 && h > 0) {
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        }
      }
    });
    resizeObserver.observe(container);

    let animFrameId = null;
    let lastTime = performance.now();

    const renderFrame = (now) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      if (!prefersReducedMotion) {
        pointer.x += (pointer.targetX - pointer.x) * 0.05;
        pointer.y += (pointer.targetY - pointer.y) * 0.05;

        icoMesh.rotation.y += dt * 0.14;
        icoMesh.rotation.x += dt * 0.08;
        outerMesh.rotation.y -= dt * 0.09;
        outerMesh.rotation.z += dt * 0.06;
        particles.rotation.y += dt * 0.045;

        rootGroup.rotation.y = pointer.x;
        rootGroup.rotation.x = -pointer.y;
      }

      renderer.render(scene, camera);
      if (!prefersReducedMotion) {
        animFrameId = requestAnimationFrame(renderFrame);
      }
    };

    if (prefersReducedMotion) {
      renderer.render(scene, camera);
    } else {
      animFrameId = requestAnimationFrame(renderFrame);
    }

    return () => {
      if (animFrameId !== null) cancelAnimationFrame(animFrameId);
      window.removeEventListener('pointermove', handlePointerMove);
      resizeObserver.disconnect();
      particlesGeometry.dispose();
      particlesMaterial.dispose();
      icoGeo.dispose();
      icoMat.dispose();
      outerGeo.dispose();
      outerMat.dispose();
      renderer.dispose();
      if (canvas.parentNode === container) {
        container.removeChild(canvas);
      }
    };
  }, [variant]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden ${className}`}
    />
  );
};

export default AmbientThreeCanvas;
