import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Logo } from "../components/Layout";

export default function NotFound() {
  return (
    <div className="relative z-10 grid min-h-screen place-items-center px-5">
      <div className="text-center">
        <Logo />
        <p className="mt-8 font-display text-6xl font-extrabold" style={{ color: "var(--accent-2)" }}>404</p>
        <h1 className="mt-2 font-display text-2xl font-bold">This arena doesn't exist</h1>
        <p className="mt-2 text-sm muted">The page may have moved, or the link is wrong.</p>
        <Link to="/" className="btn btn-primary mt-6">
          <ArrowLeft size={15} /> Back to PLAYVERSE
        </Link>
      </div>
    </div>
  );
}
