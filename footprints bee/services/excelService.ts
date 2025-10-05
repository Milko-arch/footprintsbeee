
// These are loaded from CDN in index.html
declare const XLSX: any;

/**
 * Parses an Excel file and extracts words from the first column of the first sheet.
 * @param file The Excel file to parse.
 * @returns A promise that resolves with an array of words (strings).
 */
export const parseExcelFile = (file: File): Promise<string[]> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (event: ProgressEvent<FileReader>) => {
      try {
        if (!event.target?.result) {
          return reject(new Error("Failed to read file."));
        }
        const data = new Uint8Array(event.target.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const json = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
        
        const words = json
          .map((row: any) => row[0])
          .filter(cell => cell !== null && cell !== undefined && String(cell).trim() !== '');

        resolve(words.map(String));
      } catch (error) {
        reject(error);
      }
    };

    reader.onerror = (error) => {
      reject(error);
    };

    reader.readAsArrayBuffer(file);
  });
};
