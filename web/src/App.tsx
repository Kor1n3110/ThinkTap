import { AnimatePresence } from "framer-motion";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import ProtectedRoute from "./auth/ProtectedRoute";
import RoleRoute from "./auth/RoleRoute";
import DashboardPage from "./pages/DashboardPage";
import HomePage from "./pages/HomePage";
import LoginPage from "./pages/LoginPage";
import ProfilePage from "./pages/ProfilePage";
import RegisterPage from "./pages/RegisterPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import VerifyCodePage from "./pages/VerifyCodePage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import HistoryPage from "./pages/HistoryPage";
import QuizEditorPage from "./pages/QuizEditorPage";
import MyQuizzesPage from "./pages/MyQuizzesPage";
import SettingsPage from "./pages/SettingsPage";
import DemoQuizPage from "./pages/DemoQuizPage";
import JoinRoomPage from "./pages/JoinRoomPage";
import LiveHostPage from "./pages/LiveHostPage";
import LiveParticipantPage from "./pages/LiveParticipantPage";
import ParticipantDashboardPage from "./pages/ParticipantDashboardPage";
import ParticipantHistoryPage from "./pages/ParticipantHistoryPage";
import PeoplePage from "./pages/PeoplePage";
import NotificationsPage from "./pages/NotificationsPage";
import QuizCatalogPage from "./pages/QuizCatalogPage";

export default function App() {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        <Route path="/" element={<HomePage />} />
        <Route path="/auth/login" element={<LoginPage />} />
        <Route path="/auth/register" element={<RegisterPage />} />
        <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/auth/verify-code" element={<VerifyCodePage />} />
        <Route path="/auth/reset-password" element={<ResetPasswordPage />} />
        <Route path="/join" element={<JoinRoomPage />} />
        <Route path="/live/:code/play" element={<LiveParticipantPage />} />
        <Route element={<ProtectedRoute />}>
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/people" element={<PeoplePage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/catalog" element={<QuizCatalogPage />} />
          <Route element={<RoleRoute role="organizer" />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/quizzes/new" element={<QuizEditorPage />} />
            <Route path="/quizzes" element={<MyQuizzesPage />} />
            <Route path="/quizzes/:id/edit" element={<QuizEditorPage />} />
            <Route path="/quizzes/:id/play" element={<DemoQuizPage />} />
            <Route path="/quizzes/demo" element={<DemoQuizPage />} />
            <Route path="/live/:code/host" element={<LiveHostPage />} />
          </Route>
          <Route element={<RoleRoute role="participant" />}>
            <Route path="/participant" element={<ParticipantDashboardPage />} />
            <Route path="/participant/history" element={<ParticipantHistoryPage />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AnimatePresence>
  );
}
