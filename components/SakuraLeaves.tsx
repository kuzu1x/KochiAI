import type { CSSProperties } from "react";

const sakuraLeaves = [
  { left: 6, delay: 0, duration: 13, drift: 4, size: 0.72, rotate: 16 },
  { left: 13, delay: 3.1, duration: 16, drift: -3, size: 0.54, rotate: -22 },
  { left: 20, delay: 1.4, duration: 14, drift: 5, size: 0.62, rotate: 36 },
  { left: 31, delay: 4.8, duration: 18, drift: -4, size: 0.5, rotate: 12 },
  { left: 42, delay: 0.8, duration: 15, drift: 3, size: 0.68, rotate: -30 },
  { left: 54, delay: 5.6, duration: 19, drift: -5, size: 0.56, rotate: 25 },
  { left: 63, delay: 2.2, duration: 13, drift: 4, size: 0.74, rotate: -18 },
  { left: 72, delay: 6.5, duration: 17, drift: -3, size: 0.52, rotate: 40 },
  { left: 82, delay: 1.1, duration: 16, drift: 5, size: 0.64, rotate: -8 },
  { left: 91, delay: 4.2, duration: 18, drift: -4, size: 0.58, rotate: 24 },
];

export default function SakuraLeaves() {
  return (
    <div className="sakura-field" aria-hidden="true">
      {sakuraLeaves.map((leaf, index) => (
        <span
          className="sakura-leaf"
          key={`sakura-leaf-${index}`}
          style={
            {
              "--leaf-delay": `${leaf.delay}s`,
              "--leaf-drift": `${leaf.drift}rem`,
              "--leaf-drift-end": `${leaf.drift * -1}rem`,
              "--leaf-duration": `${leaf.duration}s`,
              "--leaf-left": `${leaf.left}%`,
              "--leaf-rotate": `${leaf.rotate}deg`,
              "--leaf-size": `${leaf.size}rem`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
