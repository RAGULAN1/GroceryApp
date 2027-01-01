// Small stand-ins for the phone / browser parts, so the app's own lib files run in plain Node.
// Used only by the tests (tests/setup/register.mjs).
const store = new Map();
const AsyncStorage = {
  getItem: async (k) => store.get(k) ?? null,
  setItem: async (k, v) => void store.set(k, String(v)),
  removeItem: async (k) => void store.delete(k),
};
export default AsyncStorage;

// react-native
export const Platform = { OS: "test" };
export const Alert = { alert() {} };
// react (the tests never draw a screen)
export const useEffect = () => {};
export const useMemo = (fn) => fn();
export const useState = (v) => [typeof v === "function" ? v() : v, () => {}];
// lib/productImages.js (a list of picture files)
export const productImage = () => null;
