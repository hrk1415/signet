import { useMemo } from "react";
import { keccak256, toUtf8Bytes } from "ethers";

interface IdentitySealProps {
  address: string;
  size?: number;
  className?: string;
}

/**
 * A deterministic "passport stamp" generated from a holder address: a 5×5
 * mirror-symmetric identicon ringed like a wax seal.
 */
export function IdentitySeal({ address, size = 96, className = "" }: IdentitySealProps) {
  const { cells, accentIndex } = useMemo(() => {
    let hex = "";
    try {
      hex = keccak256(toUtf8Bytes(address.toLowerCase())).slice(2);
    } catch {
      hex = "00".repeat(32);
    }
    const bytes: number[] = [];
    for (let i = 0; i < 32; i += 1) {
      bytes.push(parseInt(hex.slice(i * 2, i * 2 + 2), 16));
    }
    const result: Array<{ row: number; col: number; on: boolean; accent: boolean }> = [];
    for (let row = 0; row < 5; row += 1) {
      for (let col = 0; col < 5; col += 1) {
        const sourceCol = col <= 2 ? col : 4 - col;
        const byte = bytes[row * 3 + sourceCol];
        const on = row === 2 && col === 2 ? true : (byte & 1) === 1;
        result.push({ row, col, on, accent: false });
      }
    }
    const accentByte = bytes[16];
    const accentRow = accentByte % 5;
    const accentCol = (accentByte >> 2) % 5;
    return { cells: result, accentIndex: accentRow * 5 + accentCol };
  }, [address]);

  const cell = 9.2;
  const gap = 2.6;
  const grid = cell * 5 + gap * 4;
  const origin = (100 - grid) / 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      className={`identity-seal ${className}`.trim()}
      role="img"
      aria-label={`Passport stamp for ${address}`}
    >
      <circle cx="50" cy="50" r="47" fill="#12211b" stroke="#12211b" strokeWidth="1.5" />
      <circle cx="50" cy="50" r="42.5" fill="none" stroke="#f6f0e2" strokeOpacity="0.4" strokeWidth="0.9" strokeDasharray="1.4 3.6" />
      <g>
        {cells.map((c, index) => {
          if (!c.on) return null;
          const isAccent = index === accentIndex;
          return (
            <rect
              key={index}
              x={origin + c.col * (cell + gap)}
              y={origin + c.row * (cell + gap)}
              width={cell}
              height={cell}
              rx="2"
              fill={isAccent ? "#e2765f" : "#f3ead8"}
            />
          );
        })}
      </g>
      <circle cx="50" cy="50" r="48.6" fill="none" stroke="#e4b76a" strokeOpacity="0.55" strokeWidth="0.8" />
    </svg>
  );
}
