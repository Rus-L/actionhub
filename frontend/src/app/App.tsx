import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";

import { me } from "../api/auth";
import { ApiError } from "../api/client";
import type { Profile } from "../api/types";
import { LoginScreen, RegisterScreen } from "../features/auth/AuthScreens";
import { Shell } from "../features/shell/Shell";
import { bindView } from "../store/viewState";
import { palette } from "../theme/tokens";

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<Guest screen="login" />} />
      <Route path="/register" element={<Guest screen="register" />} />
      <Route path="/*" element={<Home />} />
    </Routes>
  );
}

function Guest({ screen }: { screen: "login" | "register" }) {
  const navigate = useNavigate();
  if (screen === "login") {
    return <LoginScreen onSuccess={() => navigate("/")} onSwitch={() => navigate("/register")} />;
  }
  return <RegisterScreen onSuccess={() => navigate("/")} onSwitch={() => navigate("/login")} />;
}

function Home() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    me()
      .then((next) => {
        if (active) setProfile(next);
      })
      .catch((caught) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 401) {
          navigate("/login");
          return;
        }
        setError(caught instanceof ApiError ? caught.message : "Не удалось открыть профиль");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [navigate]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: palette("light").background, padding: 16 }}>
        <Text style={{ fontFamily: "Roboto, sans-serif" }}>Загрузка</Text>
      </View>
    );
  }
  if (error) {
    return (
      <View style={{ flex: 1, backgroundColor: palette("light").background, padding: 16 }}>
        <Text style={{ fontFamily: "Roboto, sans-serif", marginBottom: 12 }}>{error}</Text>
        <Pressable accessibilityRole="button" onPress={() => window.location.reload()}>
          <Text style={{ fontFamily: "Roboto, sans-serif" }}>Повторить</Text>
        </Pressable>
      </View>
    );
  }
  if (!profile) return <Navigate to="/login" replace />;
  bindView(profile.email);
  return (
    <Shell
      profile={profile}
      onProfile={setProfile}
      onLogout={() => {
        setProfile(null);
        navigate("/login");
      }}
    />
  );
}
