import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { prepareCommunityAudio, type PreparedCommunityAudio } from "./community-audio";
import { subscribeCommunitySession } from "./community-session";

/** Only used by the signed-in Community screens; public original players stay unchanged. */
export function useCommunityAudio() {
  const web = useRef<HTMLAudioElement | null>(null);
  const native = useRef<any>(null);
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);
  const deadline = useRef<ReturnType<typeof setTimeout> | null>(null);
  const epoch = useRef(0);
  const active = useRef<{ reference: string; source: PreparedCommunityAudio; generation: number; resuming: boolean } | null>(null);
  const playing = useRef(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentUrl, setCurrentUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const stop = useCallback(() => {
    epoch.current++;
    active.current = null; playing.current = false;
    if (web.current) {
      web.current.onended = null; web.current.onerror = null; web.current.onloadedmetadata = null;
      web.current.pause(); web.current.removeAttribute("src"); web.current.load(); web.current = null;
    }
    if (native.current) { try { native.current.pause(); native.current.remove(); } catch { /* already removed */ } native.current = null; }
    if (poll.current) clearInterval(poll.current);
    if (deadline.current) clearTimeout(deadline.current);
    poll.current = null; deadline.current = null;
    setIsPlaying(false); setLoading(false); setCurrentUrl(null); setCurrentTime(0); setDuration(0);
  }, []);
  const play = useCallback(async (reference: string) => {
    const existing = active.current;
    if (existing?.reference === reference) {
      if (playing.current) {
        (web.current || native.current)?.pause();
        playing.current = false; setIsPlaying(false);
        return; // Keep the same player, position, source URL and absolute deadline.
      }
      if (existing.resuming) return;
      existing.resuming = true; setLoading(true);
      try {
        await existing.source.checkSession();
        if (existing.generation !== epoch.current) return;
        if (existing.source.expiresAt && existing.source.expiresAt <= Date.now()) { stop(); return; }
        const player = web.current || native.current;
        if (!player) { stop(); return; }
        await player.play();
        if (existing.generation !== epoch.current) return;
        playing.current = true; setIsPlaying(true); setLoading(false);
      } catch { if (existing.generation === epoch.current) stop(); }
      finally { existing.resuming = false; }
      return;
    }
    stop();
    const generation = epoch.current;
    setLoading(true); setCurrentUrl(reference);
    try {
      const source = await prepareCommunityAudio(reference);
      if (generation !== epoch.current) return;
      if (source.expiresAt && source.expiresAt <= Date.now()) { stop(); return; }
      active.current = { reference, source, generation, resuming: false };
      // Stop even buffered playback at the absolute bound, including while paused/loading.
      if (source.expiresAt) deadline.current = setTimeout(() => { if (generation === epoch.current) stop(); }, source.expiresAt - Date.now());
      if (Platform.OS === "web") {
        const player = new Audio();
        player.preload = "none";
        web.current = player;
        player.onloadedmetadata = () => { if (generation === epoch.current) setDuration(player.duration || 0); };
        player.onended = () => { if (generation === epoch.current) stop(); };
        player.onerror = () => { if (generation === epoch.current) stop(); };
        player.src = source.uri;
        await player.play();
      } else {
        const { createAudioPlayer, setAudioModeAsync } = require("expo-audio");
        await setAudioModeAsync({ playsInSilentMode: true });
        if (generation !== epoch.current) return;
        if (source.expiresAt && source.expiresAt <= Date.now()) { stop(); return; }
        const player = createAudioPlayer({ uri: source.uri });
        native.current = player;
        player.addListener("playbackStatusUpdate", (status: any) => {
          if (generation !== epoch.current) return;
          if (status.isLoaded) { setDuration(status.duration || 0); setCurrentTime(status.currentTime || 0); }
          if (status.didJustFinish || status.error || status.playbackState === "error") stop();
        });
        player.play();
      }
      if (generation !== epoch.current) return;
      playing.current = true; setIsPlaying(true); setLoading(false);
      let ticks = 0;
      let checking = false;
      poll.current = setInterval(() => {
        if (generation !== epoch.current) return;
        if (source.expiresAt && source.expiresAt <= Date.now()) { stop(); return; }
        const player = web.current || native.current;
        if (player) { setCurrentTime(player.currentTime || 0); if (player.duration) setDuration(player.duration); }
        if (++ticks % 30 === 0 && !checking) {
          checking = true;
          void source.checkSession().catch(() => { if (generation === epoch.current) stop(); }).finally(() => { checking = false; });
        }
      }, 500);
    } catch { if (generation === epoch.current) stop(); }
  }, [stop]);
  const seek = useCallback(async (seconds: number) => {
    const current = active.current;
    if (!current || !Number.isFinite(seconds) || seconds < 0) return;
    try {
      await current.source.checkSession();
      if (current.generation !== epoch.current) return;
      if (current.source.expiresAt && current.source.expiresAt <= Date.now()) { stop(); return; }
      const player = web.current || native.current;
      if (!player || !Number.isFinite(player.duration) || seconds > player.duration) return;
      if (web.current) web.current.currentTime = seconds;
      else await native.current.seekTo(seconds);
      if (current.generation === epoch.current) setCurrentTime(seconds);
    } catch { if (current.generation === epoch.current) stop(); }
  }, [stop]);
  useEffect(() => {
    const unsubscribe = subscribeCommunitySession(stop);
    const subscription = AppState.addEventListener("change", state => { if (state !== "active") stop(); });
    return () => { unsubscribe(); subscription.remove(); stop(); };
  }, [stop]);
  return { play, seek, stop, isPlaying, currentUrl, loading, currentTime, duration, progress: duration > 0 ? currentTime / duration : 0 };
}
