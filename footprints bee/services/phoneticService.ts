import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

/**
 * Generates a phonetic transcription for a given word using the Gemini API.
 * @param text The word to transcribe.
 * @returns A promise that resolves with the IPA transcription string.
 */
export const generatePhonetic = async (text: string): Promise<string> => {
  if (!text.trim()) {
    return Promise.reject(new Error("Text cannot be empty."));
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: `Provide the International Phonetic Alphabet (IPA) transcription for the word: "${text}". Return only the phonetic transcription itself, enclosed in slashes (e.g., /həˈloʊ/). Do not include any other explanatory text, labels, or quotation marks in your response.`,
    });
    
    const transcription = response.text.trim();

    if (!transcription) {
        throw new Error("Received an empty response from the phonetics service.");
    }

    // Return the clean transcription
    return transcription;
    
  } catch (error) {
    console.error("Phonetic Service Error:", error);
    throw new Error("Failed to generate phonetic transcription.");
  }
};