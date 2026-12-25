export const saveSecret = async (key: string, value: string): Promise<void> => {
  // Private browsing can refuse storage. The show still works until the tab closes.
  try { localStorage.setItem(key, value); } catch { memory.set(key, value); }
};
export const readSecret = async (key: string): Promise<string | null> => {
  try { return localStorage.getItem(key) ?? memory.get(key) ?? null; } catch { return memory.get(key) ?? null; }
};
const memory = new Map<string, string>();
export const dropSecret = async (key: string): Promise<void> => {
  memory.delete(key);
  try { localStorage.removeItem(key); } catch { /* Nothing was stored. */ }
};
