export type FileEntry = { path: string; folder: boolean }

/** Text from the vault or a template is data: quoted and cut. */
export const quote = (value: unknown, limit = 120): string => {
  const text = String(value)
  return JSON.stringify(text.length > limit ? `${text.slice(0, limit)}…` : text)
}

/** "/" is the whole vault; an empty folder setting means none. */
export const isInside = (path: string, folder: string | undefined): boolean => {
  if (!folder) return false
  const root = folder.replace(/^\/+|\/+$/g, '')
  return root === '' || path.startsWith(`${root}/`)
}

export const cleanPath = (raw: string): string => raw.trim().replace(/\\/g, '/').replace(/^(?:\.?\/)+|\/+$/g, '')
