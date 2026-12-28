export const ASSET_ROOT = `${import.meta.env.BASE_URL}assets`;

export async function fetchYamlText(path: string): Promise<string> {
  const response = await fetch(`${ASSET_ROOT}/${path}`);
  if (!response.ok) throw new Error(`Unable to load ${path}: ${response.status}`);
  return response.text();
}

export function assetUrl(path: string): string {
  return `${ASSET_ROOT}/${path}`;
}
