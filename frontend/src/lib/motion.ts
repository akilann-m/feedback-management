import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP);

/**
 * Staggers children matching `selector` with a restrained 180ms-240ms fade-up,
 * automatically respecting prefers-reduced-motion.
 */
export function useStaggerEntrance(selector: string, deps: unknown[] = []) {
  const containerRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const targets = containerRef.current?.querySelectorAll(selector);
        if (!targets || targets.length === 0) return;
        gsap.fromTo(
          targets,
          { y: 10, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.24,
            stagger: 0.04,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
          }
        );
      });
    },
    { scope: containerRef, dependencies: deps }
  );

  return containerRef;
}

/**
 * Subtle modal/drawer entrance animation.
 */
export function useModalEntrance() {
  const modalRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        if (!modalRef.current) return;
        gsap.fromTo(
          modalRef.current,
          { y: 12, scale: 0.985, opacity: 0 },
          {
            y: 0,
            scale: 1,
            opacity: 1,
            duration: 0.2,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
          }
        );
      });
    },
    { scope: modalRef }
  );

  return modalRef;
}

/**
 * Subtle slide-up reveal for sticky bulk action toolbars or dynamic schema sections.
 */
export function useSlideReveal(trigger: unknown) {
  const ref = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (!trigger || !ref.current) return;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.fromTo(
          ref.current,
          { y: 10, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.18, ease: 'power2.out', clearProps: 'transform,opacity' }
        );
      });
    },
    { scope: ref, dependencies: [Boolean(trigger)] }
  );

  return ref;
}
