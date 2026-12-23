// Public values only (the Google client id and the API address are not secrets).
export const EXTENSION_URL = 'https://github.com/viet142002/flashcard/releases/latest/download/flashcard-extension.zip';
export const config = {
  apiBase: (import.meta.env.VITE_API_BASE as string | undefined) ?? '',
  googleClientId: (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '',
};
