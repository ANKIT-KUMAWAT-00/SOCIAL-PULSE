"use client";

import React, { Suspense, useState, useEffect, useRef, Component, ErrorInfo } from "react";
import { Canvas } from "@react-three/fiber";
import { Environment, Lightformer, PerformanceMonitor } from "@react-three/drei";
import { EffectComposer, Bloom, Vignette, SMAA } from "@react-three/postprocessing";

class WebGLErrorBoundary extends Component<
  { fallback?: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("[SceneShell] WebGL Error caught:", error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        this.props.fallback || (
          <div className="w-full h-full flex flex-col items-center justify-center bg-surface border border-hairline p-8 text-center rounded-xl font-mono">
            <span className="w-2.5 h-2.5 rounded-full bg-rose mb-3 animate-ping" />
            <p className="text-xs uppercase tracking-[0.2em] text-rose">
              3D ACCELERATION UNAVAILABLE
            </p>
            <p className="text-[11px] text-content-muted mt-2 max-w-sm">
              Your hardware or browser context has disabled WebGL. The application remains fully functional in 2D.
            </p>
          </div>
        )
      );
    }
    return this.props.children;
  }
}

export function ProceduralLighting() {
  return (
    <>
      <ambientLight intensity={0.4} />
      <directionalLight position={[10, 20, 15]} intensity={0.8} color="#E8EEF6" />
      <directionalLight position={[-15, -10, -10]} intensity={0.3} color="#4FA3E0" />
      <Environment resolution={256}>
        <group rotation={[-Math.PI / 4, -0.6, 0]}>
          <Lightformer
            form="ring"
            intensity={2}
            color="#4FA3E0"
            scale={10}
            position={[-5, 5, -5]}
            target={[0, 0, 0]}
          />
          <Lightformer
            form="rect"
            intensity={1.5}
            color="#E8A33D"
            scale={[12, 3, 1]}
            position={[10, 4, 8]}
            target={[0, 0, 0]}
          />
          <Lightformer
            form="rect"
            intensity={0.8}
            color="#9B8AE0"
            scale={[8, 8, 1]}
            position={[0, -8, 5]}
            target={[0, 0, 0]}
          />
        </group>
      </Environment>
    </>
  );
}

export function PostProcessingEffects({ enableBloom = true }: { enableBloom?: boolean }) {
  return (
    <EffectComposer multisampling={0}>
      {enableBloom ? (
        <Bloom
          luminanceThreshold={0.75}
          luminanceSmoothing={0.4}
          intensity={0.35}
          mipmapBlur
        />
      ) : (
        <></>
      )}
      <Vignette eskil={false} offset={0.25} darkness={0.65} />
      <SMAA />
    </EffectComposer>
  );
}

interface SceneShellProps {
  children: React.ReactNode;
  className?: string;
  camera?: any;
  enablePostprocessing?: boolean;
  enableFog?: boolean;
  background?: string;
}

export function SceneShell({
  children,
  className = "w-full h-full",
  camera = { position: [0, 0, 45], fov: 45, near: 0.1, far: 1000 },
  enablePostprocessing = true,
  enableFog = true,
  background = "#07090D",
}: SceneShellProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dpr, setDpr] = useState<number>(1.5);
  const [isVisible, setIsVisible] = useState(true);
  const [webglSupported, setWebglSupported] = useState<boolean | null>(null);

  // Check WebGL availability
  useEffect(() => {
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
      setWebglSupported(!!gl);
    } catch {
      setWebglSupported(false);
    }
  }, []);

  // Pause rendering when offscreen or tab is hidden
  useEffect(() => {
    const handleVisibility = () => {
      setIsVisible(document.visibilityState === "visible");
    };
    document.addEventListener("visibilitychange", handleVisibility);

    let observer: IntersectionObserver | null = null;
    if (containerRef.current && "IntersectionObserver" in window) {
      observer = new IntersectionObserver(
        ([entry]) => {
          setIsVisible(entry.isIntersecting && document.visibilityState === "visible");
        },
        { threshold: 0.05 }
      );
      observer.observe(containerRef.current);
    }

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      if (observer) observer.disconnect();
    };
  }, []);

  if (webglSupported === false) {
    return (
      <div className={`flex flex-col items-center justify-center bg-surface border border-hairline p-8 text-center rounded-xl font-mono ${className}`}>
        <p className="text-xs uppercase tracking-[0.2em] text-amber">
          WEBGL NOT DETECTED
        </p>
        <p className="text-[11px] text-content-muted mt-2">
          3D accelerated rendering is disabled on this device/environment.
        </p>
      </div>
    );
  }

  return (
    <WebGLErrorBoundary>
      <div ref={containerRef} className={`relative overflow-hidden ${className}`}>
        <Canvas
          camera={camera}
          dpr={dpr}
          frameloop={isVisible ? "always" : "never"}
          gl={{
            antialias: false,
            powerPreference: "high-performance",
            alpha: false,
            stencil: false,
            depth: true,
          }}
          onCreated={({ gl, scene }) => {
            gl.setClearColor(background);
          }}
        >
          <PerformanceMonitor
            onIncline={() => setDpr(2)}
            onDecline={() => setDpr(1)}
          />

          {enableFog && <fog attach="fog" args={[background, 35, 160]} />}

          <ProceduralLighting />

          <Suspense fallback={null}>
            {children}
            {enablePostprocessing && <PostProcessingEffects />}
          </Suspense>
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
