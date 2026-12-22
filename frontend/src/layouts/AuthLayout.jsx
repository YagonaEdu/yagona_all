import { useState } from "react";
import { Outlet } from "react-router-dom";
import LivingMark from "@/components/LivingMark";
import "@/styles/login.css";

/* The living mark on the left, the form on the right. */
export default function AuthLayout() {
  /* Text under the mark: only the centre picker (after sign-in) sets one. */
  const [hero, setHero] = useState(null);
  const [mood, setMood] = useState("");

  return (
    <div className={`lg-screen${mood === "enter" ? " is-entering" : ""}`}>
      <aside className="lg-brand">
        <p className="lg-name">Yagona</p>
        <div className="lg-stage">
          <LivingMark mood={mood} />
        </div>
        {hero ? (
          <div className="lg-hero">
            <h1>{hero.title}</h1>
            <p>{hero.lead}</p>
          </div>
        ) : null}
      </aside>

      <main className="lg-panel">
        <Outlet context={{ setHero, setMood }} />
      </main>
    </div>
  );
}
