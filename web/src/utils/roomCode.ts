export function extractRoomCode(value: string): string | null {
  const text = value.trim();
  if (/^\d{6}$/.test(text)) return text;

  try {
    const url = new URL(text, window.location.origin);
    const parameter = [...url.searchParams.entries()].find(([key]) => key.toLowerCase() === "code")?.[1] || "";
    if (/^\d{6}$/.test(parameter)) return parameter;
  } catch {
    // The value can also be ordinary text containing a room code.
  }

  const explicit = text.match(/[?&#]code=(\d{6})(?!\d)/i);
  if (explicit) return explicit[1];
  const standalone = text.match(/(?:^|\s)(\d{6})(?:\s|$)/);
  return standalone?.[1] || null;
}

export function normalizeRoomCodeInput(value: string): string {
  return /^\d*$/.test(value) ? value.slice(0, 6) : extractRoomCode(value) || "";
}

export async function readRoomCodeFromClipboard(): Promise<string> {
  if (!navigator.clipboard?.readText) {
    throw new Error("Буфер обмена недоступен. Используйте Ctrl+V.");
  }
  const code = extractRoomCode(await navigator.clipboard.readText());
  if (!code) throw new Error("В буфере обмена нет ссылки или шестизначного кода комнаты.");
  return code;
}
