import { Word } from '../types';

// Loaded from CDN in index.html
declare const JSZip: any;

/**
 * Creates a ZIP file containing the generated MP3s and triggers a download.
 * @param words The list of word objects containing the audio blobs.
 * @param courseName The name for the ZIP file.
 */
export const createZip = async (words: Word[], courseName: string): Promise<void> => {
    const zip = new JSZip();
    
    const successfulWords = words.filter(word => word.audioBlob);

    if (successfulWords.length === 0) {
        alert("No audio files were successfully generated to download.");
        return;
    }
    
    successfulWords.forEach(word => {
        // Sanitize filename
        const filename = `${word.text.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.mp3`;
        zip.file(filename, word.audioBlob as Blob);
    });

    try {
        const content = await zip.generateAsync({ type: "blob" });
        const safeCourseName = courseName.replace(/[^a-z0-9]/gi, '_') || 'course_words';
        const link = document.createElement("a");
        link.href = URL.createObjectURL(content);
        link.download = `${safeCourseName}.zip`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(link.href);
    } catch(err) {
        console.error("Failed to generate ZIP file", err);
        alert("An error occurred while creating the ZIP file.");
    }
};