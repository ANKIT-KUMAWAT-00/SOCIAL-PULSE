"use client";

import React, { Suspense, useState, useEffect, useRef, Component, ErrorInfo } from "react";
import { Canvas } from "@react-three/fiber";
import { Environment, Lightformer, PerformanceMonitor, ContactShadows } from "@react-three/drei";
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
            <span className="w-2.5 h-2.5 rounded-full bg-rose mb-3" />
            <p className="text-xs uppercase tracking-[0.2em] text-rose">
              3D ACCELERATION UNAVAILABLE
            </p>
            <p className="text-[11px] text-content-muted mt-2 max-w-sm">
              WebGL context failed or is unavailable. Analytical 2D views remain accessible.
            </p>
          </div>
        )
      );
    }
    return this.props.children;
  }
}

export function ProceduralLighting({
  showShadows = true,
  shadowY = -4.2,
}: {
  showShadows?: boolean;
  shadowY?: number;
}) {
  return (
    <>
      <ambientLight intensity={0.42} />
      <directionalLight position={[12, 22, 16]} intensity={0.85} color="#E8EEF6" />
      <directionalLight position={[-15, -10, -10]} intensity={0.35} color="#4FA3E0" />
      {/* Procedural Environment Lighting — zero external HDR or CDN fetches */}
      <Environment resolution={256}>
        <group rotation={[-Math.PI / 4, -0.6, 0]}>
          <Lightformer
            form="ring"
            intensity={2.0}
            color="#4FA3E0"
            scale={10}
            position={[-5, 6, -5]}
            target={[0, 0, 0]}
          />
          <Lightformer
            form="rect"
            intensity={1.4}
            color="#E8A33D"
            scale={[12, 3, 1]}
            position={[10, 4, 8]}
            target={[0, 0, 0]}
          />
          <Lightformer
            form="rect"
            intensity={0.9}
            color="#9B8AE0"
            scale={[8, 8, 1]}
            position={[0, -8, 5]}
            target={[0, 0, 0]}
          />
        </group>
      </Environment>
      {showShadows && (
        <ContactShadows
          position={[0, shadowY, 0]}
          opacity={0.35}
          scale={40}
          blur={2.4}
          far={12}
          resolution={256}
          frames={1}
          color="#020408"
        />
      )}
    </>
  );
}

export function PostProcessingEffects({
  enableBloom = true,
  degraded = false,
}: {
  enableBloom?: boolean;
  degraded?: boolean;
}) {
  if (degraded) {
    return (
      <EffectComposer multisampling={0}>
        <Vignette eskil={false} offset={0.28} darkness={0.55} />
      </EffectComposer>
    );
  }
  return (
    <EffectComposer multisampling={0}>
      {enableBloom ? (
        <Bloom
          luminanceThreshold={0.78}
          luminanceSmoothing={0.45}
          intensity={0.32}
          mipmapBlur
        />
      ) : (
        <></>
      )}
      <Vignette eskil={false} offset={0.26} darkness={0.6} />
      <SMAA />
    </EffectComposer>
  );
}

function SceneReadySignal({ onReady }: { onReady: () => void }) {
  useEffect(() => {
    onReady();
  }, [onReady]);
  return null;
}

interface SceneShellProps {
  children: React.ReactNode;
  className?: string;
  camera?: any;
  enablePostprocessing?: boolean;
  enableFog?: boolean;
  showContactShadows?: boolean;
  shadowY?: number;
  background?: string;
  fogRange?: [number, number];
}

export function SceneShell({
  children,
  className = "w-full h-full",
  camera = { position: [0, 0, 45], fov: 45, near: 0.1, far: 1000 },
  enablePostprocessing = true,
  enableFog = true,
  showContactShadows = true,
  shadowY = -4.2,
  background = "#07090D",
  fogRange = [35, 160],
}: SceneShellProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dpr, setDpr] = useState<[number, number] | number>([1, 2]);
  const [degraded, setDegraded] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const [webglSupported, setWebglSupported] = useState<boolean | null>(null);
  const [sceneReady, setSceneReady] = useState(false);

  // Check WebGL availability cleanly
  useEffect(() => {
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
      setWebglSupported(!!gl);
    } catch {
      setWebglSupported(false);
    }
  }, []);

  // Pause rendering when offscreen or browser tab hidden
  useEffect(() => {
    const handleVisibility = () => {
      const visible = document.visibilityState === "visible";
      setIsVisible((prev) => (visible ? prev : false));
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
      <div
        role="status"
        className={`flex flex-col items-center justify-center bg-surface border border-hairline p-8 text-center rounded-xl font-mono ${className}`}
      >
        <p className="text-xs uppercase tracking-[0.2em] text-amber">
          WEBGL NOT DETECTED
        </p>
        <p className="text-[11px] text-content-muted mt-2 max-w-sm">
          3D WebGL acceleration is disabled on this environment. Switch to 2D Flat mode for interactive exploration.
        </p>
      </div>
    );
  }

  return (
    <WebGLErrorBoundary>
      <div ref={containerRef} className={`relative overflow-hidden ${className}`}>
        {/* Suspense / Initialization Skeleton */}
        {!sceneReady && (
          <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-base/90 backdrop-blur-sm">
            <div className="w-8 h-8 border-2 border-ion border-t-transparent rounded-full animate-spin mb-3" />
            <span className="font-mono text-[10px] tracking-[0.28em] uppercase text-content-muted">
              INITIALIZING 3D ENGINE...
            </span>
          </div>
        )}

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
          onCreated={({ gl }) => {
            gl.setClearColor(background);
          }}
        >
          <PerformanceMonitor
            onIncline={() => {
              setDpr([1, 2]);
              setDegraded(false);
            }}
            onDecline={() => {
              setDpr(1);
              setDegraded(true);
            }}
          />

          {enableFog && <fog attach="fog" args={[background, fogRange[0], fogRange[1]]} />}

          <ProceduralLighting showShadows={showContactShadows && !degraded} shadowY={shadowY} />

          <Suspense fallback={null}>
            {children}
            {enablePostprocessing && <PostProcessingEffects degraded={degraded} />}
            <SceneReadySignal onReady={() => setSceneReady(true)} />
          </Suspense>
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
