import { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const DEFAULT_SETTINGS = {
  masterVolume: 0.9, musicVolume: 0.7, sfxVolume: 0.8, muteMusic: false,
  screenShake: true, damageFlash: true, fullscreen: false, pixelPerfect: true,
};

function getClientId() {
  let id = localStorage.getItem("tah_client_id");
  if (!id) {
    id = "guest_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem("tah_client_id", id);
  }
  return id;
}

export function useProfile() {
  const clientId = useRef(getClientId()).current;
  const [profile, setProfile] = useState(null);
  const [settings, setSettings] = useState(() => {
    try {
      const local = localStorage.getItem("tah_settings");
      if (local) return { ...DEFAULT_SETTINGS, ...JSON.parse(local) };
    } catch (e) {}
    return DEFAULT_SETTINGS;
  });
  const saveTimer = useRef(null);

  useEffect(() => {
    let cancelled = false;
    axios.get(`${API}/profile/${clientId}`)
      .then((r) => {
        if (cancelled) return;
        setProfile(r.data);
        if (r.data.settings) {
          setSettings((prev) => ({ ...prev, ...r.data.settings }));
        }
      })
      .catch(() => { /* offline: use local defaults */ });
    return () => { cancelled = true; };
  }, [clientId]);

  const updateSettings = useCallback((patch) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try { localStorage.setItem("tah_settings", JSON.stringify(next)); } catch (e) {}
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        axios.put(`${API}/profile/${clientId}/settings`, next)
          .then((r) => setProfile(r.data)).catch(() => {});
      }, 600);
      return next;
    });
  }, [clientId]);

  const submitRun = useCallback(async (result) => {
    try {
      const r = await axios.post(`${API}/profile/${clientId}/run-result`, result);
      setProfile(r.data);
      return r.data;
    } catch (e) {
      return null;
    }
  }, [clientId]);

  return { clientId, profile, settings, updateSettings, submitRun };
}
