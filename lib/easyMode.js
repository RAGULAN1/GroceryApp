// Easy mode for older customers (PLAN.md): bigger text and buttons, Tamil only, and a
// "call the shop" button on every screen. Saved on this phone (localStorage "kv_easy").
import { useEffect, useState } from "react";

const KEY = "kv_easy";
const listeners = new Set();

export function isEasy() {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setEasy(on) {
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // private mode: only for this visit
  }
  listeners.forEach((fn) => fn(!!on));
}

/** [easy, setEasy] - every screen updates when it changes. */
export function useEasyMode() {
  const [easy, setState] = useState(false);
  useEffect(() => {
    setState(isEasy());
    listeners.add(setState);
    return () => listeners.delete(setState);
  }, []);
  return [easy, setEasy];
}
