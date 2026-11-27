import { useState } from "react";
import { Trophy } from "lucide-react";
import { SnakeGame } from "../components/SnakeGame";
import { Segmented } from "../components/ui";
import type { Difficulty } from "../../shared/constants";
import { useAuth } from "./auth";

export default function DemoSnake() {
  const { profile, recordMatch } = useAuth();
  const [mode, setMode] = useState<"solo">("solo");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [best, setBest] = useState<number>(() => {
    const stored = localStorage.getItem("pv_demo_snake_best");
    return stored ? Number(stored) : 0;
  });

  const handleGameOver = (score: number) => {
    if (score > best) {
      setBest(score);
      localStorage.setItem("pv_demo_snake_best", String(score));
    }
    if (profile) recordMatch({ game: "snake", mode: "solo", outcome: "score", score });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold">Snake</h2>
          <p className="mt-1 text-sm muted">
            A solo high-score run — eat, grow, and don't hit the walls or yourself.
          </p>
        </div>
        <Segmented
          value={difficulty}
          onChange={(v) => setDifficulty(v as Difficulty)}
          options={[
            { value: "easy", label: "Easy" },
            { value: "medium", label: "Medium" },
            { value: "hard", label: "Hard" },
          ]}
        />
      </div>

      <div className="card card-pad">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="chip" style={{ color: "var(--accent-2)" }}>{difficulty[0].toUpperCase() + difficulty.slice(1)}</span>
            <div className="rounded-xl border px-3 py-2" style={{ borderColor: "var(--border)" }}>
              <p className="text-[10px] uppercase tracking-wider muted">Best</p>
              <p className="font-display text-lg font-bold">{best}</p>
            </div>
          </div>
          <div className="grid w-40 grid-cols-3 gap-1.5 sm:hidden">
            <span />
            <button className="btn btn-outline !p-3" onClick={() => {}} aria-label="Up" />
            <span />
            <button className="btn btn-outline !p-3" onClick={() => {}} aria-label="Left" />
            <button className="btn btn-outline !p-3" onClick={() => {}} aria-label="Down" />
            <button className="btn btn-outline !p-3" onClick={() => {}} aria-label="Right" />
          </div>
        </div>
        <SnakeGame key={difficulty} difficulty={difficulty} bestScore={best} onGameOver={handleGameOver} />
      </div>

      <div className="card card-pad text-sm muted">
        <p className="font-display font-semibold mb-1">How it plays</p>
        <ul className="list-inside list-disc space-y-1">
          <li>Arrow keys / WASD or swipe to steer.</li>
          <li>Space or P to pause, R to restart.</li>
          <li>Eat the red food to grow and speed up.</li>
          <li>Your best run per difficulty is remembered in this browser.</li>
        </ul>
      </div>
    </div>
  );
}