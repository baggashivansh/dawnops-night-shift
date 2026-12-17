export function chatgptAuthenticated(text: string): boolean {
  return text.split('\n').some(line => {
    const tokens = line.trim().split(/\s+/u);
    return tokens[0] === 'chatgpt' && tokens.includes('ok');
  });
}

export function noProviders(text: string): boolean {
  return text.includes('No model providers configured');
}

export function vortexPhase(text: string): string | undefined {
  try {
    const obj: unknown = JSON.parse(text);
    if (!obj || typeof obj !== 'object' || !('data' in obj)) return undefined;
    const data = obj.data;
    if (!data || typeof data !== 'object' || !('phase' in data)) return undefined;
    const phase = data.phase;
    return typeof phase === 'string' && /^[a-z][a-z0-9_-]{0,31}$/u.test(phase) ? phase : undefined;
  } catch {
    return undefined;
  }
}

export function supportedNode(version: string): boolean {
  const match = /^v?22\.(\d+)\.\d+$/u.exec(version);
  return match !== null && Number(match[1]) >= 18;
}

export function toolVersion(text: string): string | undefined {
  return /^(?:(?:git version|gh version|omega|tirion)\s+)?v?(\d+\.\d+\.\d+(?:\.\d+)?)(?=\s|$|[-+])/iu.exec(text.trim())?.[1];
}
