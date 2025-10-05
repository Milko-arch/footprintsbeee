export const availableVoices = [
  { name: 'English (US) - Joanna (Female)', value: 'Joanna', lang: 'en-US', gender: 'female' },
  { name: 'English (US) - Matthew (Male)', value: 'Matthew', lang: 'en-US', gender: 'male' },
  { name: 'English (US) - Ivy (Child)', value: 'Ivy', lang: 'en-US', gender: 'female' },
  { name: 'English (UK) - Amy (Female)', value: 'Amy', lang: 'en-GB', gender: 'female' },
  { name: 'English (UK) - Brian (Male)', value: 'Brian', lang: 'en-GB', gender: 'male' },
  { name: 'English (AU) - Nicole (Female)', value: 'Nicole', lang: 'en-AU', gender: 'female' },
] as const;

/**
 * Generates audio from text using the stable StreamElements TTS API.
 * @param text The text to convert to speech.
 * @param voice The voice name (e.g., 'Salli').
 * @returns A promise that resolves with an audio Blob.
 */
export const generateAudio = async (text: string, voice: string): Promise<Blob> => {
  if (!text.trim()) {
    return Promise.reject(new Error("Text cannot be empty."));
  }

  const url = `https://api.streamelements.com/kappa/v2/speech?voice=${voice}&text=${encodeURIComponent(text)}`;

  try {
    const response = await fetch(url);
    
    if (!response.ok) {
      const errorText = await response.text();
      const error = new Error(`Audio service error: ${response.status} ${response.statusText}. ${errorText}`);
      (error as any).status = response.status;
      throw error;
    }

    const blob = await response.blob();

    if (!blob.type.startsWith('audio/')) {
       throw new Error('The audio service did not return a valid audio file. It might be temporarily unavailable.');
    }

    return blob;
  } catch (error) {
    console.error("TTS Service Error:", error);
    // Ensure what's thrown is always an Error object
    if (error instanceof Error) {
      throw error;
    }
    throw new Error(String(error));
  }
};