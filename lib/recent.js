// "Recently viewed" products, kept on the customer's own device (last 12).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";

const KEY = "kadai_recent";
const MAX = 12;
const listeners = new Set();
let ids = null;

async function load() {
  if (ids) return ids;
  try {
    ids = JSON.parse((await AsyncStorage.getItem(KEY)) || "[]");
  } catch {
    ids = [];
  }
  return ids;
}

export async function addRecent(id) {
  if (!id) return;
  const list = await load();
  ids = [id, ...list.filter((x) => x !== id)].slice(0, MAX);
  AsyncStorage.setItem(KEY, JSON.stringify(ids)).catch(() => {});
  listeners.forEach((fn) => fn(ids));
}

export function useRecentIds() {
  const [list, setList] = useState(ids || []);
  useEffect(() => {
    listeners.add(setList);
    load().then(setList);
    return () => listeners.delete(setList);
  }, []);
  return list;
}
