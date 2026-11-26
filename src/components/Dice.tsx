const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 25], [72, 25], [28, 50], [72, 50], [28, 75], [72, 75]],
};

export function Dice({ value, rolling, size = 64 }: { value: number | null; rolling?: boolean; size?: number }) {
  return (
    <div
      className={`relative rounded-2xl ${rolling ? "animate-dice" : ""}`}
      style={{
        width: size,
        height: size,
        background: "linear-gradient(145deg, #ffffff, #dbe3f7)",
        boxShadow: "0 10px 20px -8px rgba(0,0,0,0.6), inset 0 1px 0 #fff",
        border: "1px solid rgba(15,23,42,0.15)",
      }}
    >
      {value == null && !rolling && (
        <div className="grid h-full place-items-center text-xs font-bold" style={{ color: "#64748b" }}>
          ?
        </div>
      )}
      {(value != null ? PIPS[value] : []).map(([left, top], i) => (
        <span
          key={i}
          className="absolute rounded-full"
          style={{
            width: size * 0.19,
            height: size * 0.19,
            left: `${left}%`,
            top: `${top}%`,
            transform: "translate(-50%, -50%)",
            background: "#1e293b",
          }}
        />
      ))}
    </div>
  );
}
