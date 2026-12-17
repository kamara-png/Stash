import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Analytics } from "@vercel/analytics/react";
import { Header } from "./components/Header";
import { Footer } from "./components/Footer";
import { PageSkeleton, SkeletonHandoff } from "./components/anim/ui";
import { Home } from "./pages/Home";
import { DocArticlePage, DocsHome } from "./pages/Docs";

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!window.location.hash) window.scrollTo({ top: 0 });
  }, [pathname]);
  return null;
}

/** Skeleton handoff: each route change shows a brief skeleton, then hands off to real content. */
function RoutedContent() {
  const { pathname } = useLocation();
  const variant = pathname === "/" ? "home" : "docs";
  return (
    <SkeletonHandoff key={pathname} delay={420} skeleton={<PageSkeleton variant={variant} />}>
      <div>
        <Routes location={pathname}>
          <Route path="/" element={<Home />} />
          <Route path="/docs" element={<DocsHome />} />
          <Route path="/docs/:slug" element={<DocArticlePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </SkeletonHandoff>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <Header />
      <RoutedContent />
      <Footer />
      <Analytics />
    </BrowserRouter>
  );
}
