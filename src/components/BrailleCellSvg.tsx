interface BrailleCellSvgProps {
  dots: number[];
  size?: "sm" | "md" | "lg";
  activeColor?: string;
  label?: string;
}

export function BrailleCellSvg({
  dots,
  size = "md",
  activeColor = "#047857",
  label,
}: BrailleCellSvgProps) {
  const dimensions =
    size === "sm"
      ? { w: 22, h: 32, r: 2.8, x1: 6, x2: 16, y1: 6, y2: 16, y3: 26 }
      : size === "lg"
        ? { w: 38, h: 54, r: 4.8, x1: 11, x2: 27, y1: 10, y2: 27, y3: 44 }
        : { w: 28, h: 40, r: 3.5, x1: 8, x2: 20, y1: 8, y2: 20, y3: 32 };

  const coords: Array<[number, number]> = [
    [dimensions.x1, dimensions.y1],
    [dimensions.x1, dimensions.y2],
    [dimensions.x1, dimensions.y3],
    [dimensions.x2, dimensions.y1],
    [dimensions.x2, dimensions.y2],
    [dimensions.x2, dimensions.y3],
  ];

  return (
    <svg
      width={dimensions.w}
      height={dimensions.h}
      viewBox={`0 0 ${dimensions.w} ${dimensions.h}`}
      role="img"
      aria-label={label ?? `Braille cell dots ${dots.join(",")}`}
      className="shrink-0"
    >
      {coords.map(([cx, cy], idx) => {
        const raised = dots[idx] === 1;
        return (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r={raised ? dimensions.r : dimensions.r * 0.65}
            fill={raised ? activeColor : "#D1FAE5"}
            opacity={raised ? 1 : 0.75}
          />
        );
      })}
    </svg>
  );
}
