import { useEffect, useState } from "react";

import {
  getCurrentRoute,
  navigate,
  practicePath,
  subscribeToNavigation,
  type AppRoute,
} from "./app/router";
import { SessionProvider, useSession } from "./app/SessionProvider";
import { AppShell } from "./components/AppShell";
import { FoundationPage } from "./pages/FoundationPage";
import { LibraryPage } from "./pages/LibraryPage";
import { LoginPage } from "./pages/LoginPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { PracticePage } from "./pages/PracticePage";
import { AttemptReviewPage } from "./pages/review/AttemptReviewPage";
import { ReviewHistoryPage } from "./pages/review/ReviewHistoryPage";
import { ReviewIndexPage } from "./pages/review/ReviewIndexPage";
import { ReviewMistakesPage } from "./pages/review/ReviewMistakesPage";
import { TodayPage } from "./pages/TodayPage";
import { VocabularyPage } from "./pages/VocabularyPage";
import { LibraryPracticePage } from "./pages/library/LibraryPracticePage";
import { LibrarySourcesPage } from "./pages/library/LibrarySourcesPage";
import { EditorialLibraryPage } from "./pages/EditorialLibraryPage";
import { EditorialReaderPage } from "./pages/EditorialReaderPage";

function useCurrentRoute(): AppRoute {
  const [route, setRoute] = useState<AppRoute>(() => getCurrentRoute());

  useEffect(() => subscribeToNavigation(setRoute), []);

  return route;
}

function CurrentPage({
  route,
  onLogout,
  sessionError,
}: {
  route: AppRoute;
  onLogout: () => Promise<void>;
  sessionError: string | null;
}) {
  switch (route.id) {
    case "today":
      return (
        <TodayPage
          onOpenPractice={(contentId) => navigate(practicePath(contentId))}
        />
      );
    case "practice-landing":
      return <PracticePage contentId={null} />;
    case "practice-content":
      return <PracticePage contentId={route.params.contentId ?? null} />;
    case "review-index":
      return <ReviewIndexPage />;
    case "review-mistakes":
      return <ReviewMistakesPage />;
    case "review-vocabulary":
      return <VocabularyPage />;
    case "review-history":
      return <ReviewHistoryPage />;
    case "review-history-attempt":
      return <AttemptReviewPage attemptId={route.params.attemptId ?? ""} />;
    case "library-saved":
      return <LibraryPage />;
    case "library-practice":
      return (
        <LibraryPracticePage initialSkill={route.searchParams.get("skill")} />
      );
    case "library-editorial":
      return <EditorialLibraryPage />;
    case "editorial-reader":
      return <EditorialReaderPage slug={route.params.articleSlug ?? ""} />;
    case "library-sources":
      return <LibrarySourcesPage />;
    case "settings":
      return (
        <FoundationPage
          kind="settings"
          onLogout={onLogout}
          sessionError={sessionError}
        />
      );
    case "not-found":
      return <NotFoundPage />;
  }
}

function AuthenticatedApplication() {
  const route = useCurrentRoute();
  const { error, logout } = useSession();

  useEffect(() => {
    const main = document.getElementById("main-content");
    if (main !== null) {
      main.scrollTop = 0;
      main.focus({ preventScroll: true });
    }
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [route.pathname]);

  return (
    <AppShell currentRoute={route}>
      <CurrentPage route={route} onLogout={logout} sessionError={error} />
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
