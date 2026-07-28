import { useEffect, useState } from "react";

import {
  getCurrentPath,
  navigate,
  subscribeToNavigation,
  type AppPath,
} from "./app/router";
import { SessionProvider, useSession } from "./app/SessionProvider";
import { AppShell } from "./components/AppShell";
import { FoundationPage } from "./pages/FoundationPage";
import { LibraryPage } from "./pages/LibraryPage";
import { LoginPage } from "./pages/LoginPage";
import { PracticePage } from "./pages/PracticePage";
import { ProgressPage } from "./pages/ProgressPage";
import { TodayPage } from "./pages/TodayPage";
import { VocabularyPage } from "./pages/VocabularyPage";

function useCurrentPath(): AppPath {
  const [path, setPath] = useState<AppPath>(() => getCurrentPath());

  useEffect(() => subscribeToNavigation(setPath), []);

  return path;
}

function CurrentPage({
  path,
  onLogout,
  sessionError,
}: {
  path: AppPath;
  onLogout: () => Promise<void>;
  sessionError: string | null;
}) {
  switch (path) {
    case "/":
      return <TodayPage onOpenPractice={() => navigate("/practice")} />;
    case "/practice":
      return <PracticePage />;
    case "/library":
      return <LibraryPage />;
    case "/progress":
      return <ProgressPage />;
    case "/vocabulary":
      return <VocabularyPage />;
    case "/settings":
      return (
        <FoundationPage
          kind="settings"
          onLogout={onLogout}
          sessionError={sessionError}
        />
      );
  }
}

function AuthenticatedApplication() {
  const path = useCurrentPath();
  const { error, logout } = useSession();

  useEffect(() => {
    const main = document.getElementById("main-content");
    if (main !== null) {
      main.scrollTop = 0;
      main.focus({ preventScroll: true });
    }
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [path]);

  return (
    <AppShell currentPath={path}>
      <CurrentPage path={path} onLogout={logout} sessionError={error} />
    </AppShell>
  );
}

function ApplicationBoundary() {
  const { status } = useSession();

  if (status !== "authenticated") {
    return <LoginPage />;
  }

  return <AuthenticatedApplication />;
}

export function App() {
  return (
    <SessionProvider>
      <ApplicationBoundary />
    </SessionProvider>
  );
}
