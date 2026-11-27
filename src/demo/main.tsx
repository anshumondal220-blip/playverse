import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter, Route, Routes } from "react-router-dom";
import "./../index.css";
import DemoShell from "./DemoShell";
import DemoLanding from "./DemoLanding";
import DemoChess from "./DemoChess";
import DemoLudo from "./DemoLudo";
import DemoSnake from "./DemoSnake";
import ProfilePage from "./ProfilePage";
import { AuthProvider } from "./auth";
import { ThemeProvider } from "./../lib/theme";
import { ToastProvider } from "./../lib/toast";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <HashRouter>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <Routes>
              <Route path="/" element={<DemoShell />}>
                <Route index element={<DemoLanding />} />
                <Route path="chess" element={<DemoChess />} />
                <Route path="ludo" element={<DemoLudo />} />
                <Route path="snake" element={<DemoSnake />} />
                <Route path="profile" element={<ProfilePage />} />
              </Route>
            </Routes>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </HashRouter>
  </StrictMode>,
);
