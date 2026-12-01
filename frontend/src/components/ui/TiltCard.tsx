"use client";

import React, { useRef, useState, useCallback } from "react";
import { motion, useMotionValue, useSpring, useReducedMotion } from "framer-motion";

interface TiltCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
  maxTilt?: number;
  highlight?: boolean;
}

export function TiltCard({
  children,
  className = "",
  maxTilt = 6,
  highlight = true,
  ...props
}: TiltCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const shouldReduceMotion = useReducedMotion();
  const [isHovered, setIsHovered] = useState(false);

  const x = useMotionValue(0);
  const y = useMotionValue(0);

  // Smooth physical spring physics
  const springX = useSpring(x, { stiffness: 260, damping: 20 });
  const springY = useSpring(y, { stiffness: 260, damping: 20 });

  const [mousePos, setMousePos] = useState({ x: 50, y: 50 });

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (shouldReduceMotion || !ref.current) return;
      const rect = ref.current.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      const pctX = (mouseX / rect.width) * 100;
      const pctY = (mouseY / rect.height) * 100;
      setMousePos({ x: pctX, y: pctY });

      // Rotate: maxTilt degrees
      const xPct = (mouseX / rect.width - 0.5) * 2;
      const yPct = (mouseY / rect.height - 0.5) * 2;
      x.set(-yPct * maxTilt);
      y.set(xPct * maxTilt);
    },
    [maxTilt, shouldReduceMotion, x, y]
  );

  const handleMouseEnter = () => setIsHovered(true);
  const handleMouseLeave = () => {
    setIsHovered(false);
    x.set(0);
    y.set(0);
  };

  return (
    <div style={{ perspective: 1000 }} className="relative h-full">
      <motion.div
        ref={ref}
        onMouseMove={handleMouseMove}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        style={{
          rotateX: shouldReduceMotion ? 0 : springX,
          rotateY: shouldReduceMotion ? 0 : springY,
          transformStyle: "preserve-3d",
        }}
        className={`relative overflow-hidden rounded-xl border border-hairline bg-surface/85 backdrop-blur-md shadow-glass transition-colors duration-200 hover:border-ion/40 ${className}`}
        {...(props as any)}
      >
        {/* Specular highlight */}
        {highlight && !shouldReduceMotion && isHovered && (
          <div
            className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-300"
            style={{
              background: `radial-gradient(circle 240px at ${mousePos.x}% ${mousePos.y}%, rgba(255, 255, 255, 0.08), transparent 80%)`,
            }}
          />
        )}
        {/* Subtle surface grain texture */}
        <div
          className="pointer-events-none absolute inset-0 z-0 opacity-[0.03]"
          style={{
            backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`,
          }}
        />
        {/* 1px inner top specular highlight */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
        <div className="relative z-0 h-full">{children}</div>
      </motion.div>
    </div>
  );
}
